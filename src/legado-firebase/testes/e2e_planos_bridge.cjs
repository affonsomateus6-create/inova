// A PONTE REAL (src/planosBridge.js) + app REAL + Firebase SIMULADO. Prova: o app lê o plano do Firestore (somente leitura),
// o bloqueio liga/desliga com config/geral, o app não escreve plano, e os erros das Cloud Functions viram códigos do app.
const { chromium } = require('playwright'); const fs = require('fs');
const BUNDLE = process.env.BUNDLE || '/tmp/auth/bundle.js'; const HTML = '/tmp/auth/idx_pb.html';
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const btn = (p, n) => p.getByRole('button', { name: n, exact: true }); const corpo = (p) => p.locator('body').innerText();
const J = JSON.stringify; const DIA = 86400e3; const so = (l) => Object.fromEntries(['dashboard', 'clientes', 'produtos', 'cobranca', 'financeiro', 'investimentos', 'contas', 'fornecedores', 'equipe', 'cartao_tap', 'etiquetas', 'exportar_dados', 'protecao_senha'].map(i => [i, l === 'todos' || l.includes(i)]));
const INI = { id: 'inicial', nome: 'Inicial', ordem: 1, ativo: true, periodos: { mensal: { precoCentavos: 7990, ofertaId: 'A', checkoutUrl: 'https://pay.cakto.com.br/A', upgradeDe: {} } }, recursos: so(['dashboard', 'clientes', 'produtos', 'cobranca', 'financeiro']) };
const ADV = { id: 'avancado', nome: 'Avançado', ordem: 2, ativo: true, destaque: true, periodos: { mensal: { precoCentavos: 25500, ofertaId: 'B', checkoutUrl: 'https://pay.cakto.com.br/B', upgradeDe: {} } }, recursos: so('todos') };
const fsSet = (p, path, v) => p.evaluate(([a, b]) => localStorage.setItem('fake:fs:' + a, JSON.stringify(b)), [path, v]);
async function esperarApp(p) { await p.locator('.nav-scroll').or(p.getByText('Pular por enquanto')).first().waitFor({ timeout: 8000 }); if (!(await p.locator('.nav-scroll').count())) { await btn(p, 'Pular por enquanto').click(); await p.waitForSelector('.nav-scroll'); } }
(async () => {
  const browser = await chromium.launch(); const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: 420, height: 950 } }); const page = await ctx.newPage(); page.setDefaultTimeout(6000); page.__erros = []; page.on('pageerror', (e) => page.__erros.push(e.message));
  await page.goto('file://' + HTML); await page.waitForSelector('[data-testid="onboarding"]'); await btn(page, 'Já tenho uma conta').click(); await page.waitForSelector('text=Entrar no INOVA');
  await page.getByRole('button', { name: 'Cadastrar', exact: true }).click(); await page.locator('input[type="email"]').fill('dona@loja.com'); await page.locator('input[type="password"]').fill('senha1234'); await btn(page, 'Criar conta').click(); await esperarApp(page);
  const uid = await page.evaluate(() => JSON.parse(localStorage.getItem('fake:auth:usuarios'))['dona@loja.com'].uid);
  check(await page.evaluate(() => !!window.NOVIX_PLANOS && window.NOVIX_PLANOS.ativo === true), 'a ponte real foi instalada (window.NOVIX_PLANOS)');
  check((await corpo(page)).includes('Olá'), 'sem config gravada o fake usa "lançamento" (exigirAssinatura=false): app abre');
  // 1) o servidor liga a exigência e não há assinatura => bloqueia (a ponte leu config/geral e assinaturas do Firestore)
  await fsSet(page, 'config/geral', { exigirAssinatura: true, diasCarencia: 3, toleranciaRenovacaoHoras: 24 }); await fsSet(page, 'planos/inicial', INI); await fsSet(page, 'planos/avancado', ADV);
  await page.reload(); await page.waitForSelector('[data-testid="app-shell"]'); await page.waitForTimeout(900);
  check(await page.getByTestId('tela-sem-plano').count() === 1 && (await page.getByTestId('tela-sem-plano').getAttribute('data-estado')) === 'bloqueado:sem_assinatura', 'config/geral exige assinatura + sem assinatura gravada => bloqueado (lido do Firestore pela ponte)');
  await page.getByTestId('plano-ver-planos').click(); await page.waitForTimeout(300); const c = await corpo(page); check(c.includes('R$ 79,90 / mês') && c.includes('R$ 255,00 / mês'), 'planos e preços vêm da coleção "planos" do Firestore'); await page.locator('button:has([data-icon="X"])').last().click();
  // 2) o app NÃO consegue gravar plano/assinatura (espelho das regras)
  const tentativa = await page.evaluate(async (uid) => { try { const m = await import('data:text/javascript,'); } catch (e) {} const fsx = JSON.parse(localStorage.getItem('fake:fs:assinaturas/' + uid) || 'null'); return fsx; }, uid);
  check(tentativa === null, 'o app nunca gravou assinatura: nada em assinaturas/{uid} depois de usar o app');
  // 3) o servidor grava a assinatura => libera conforme o plano
  await fsSet(page, 'assinaturas/' + uid, { uid, planoId: 'inicial', periodo: 'mensal', status: 'ativa', statusPagamento: 'pago', valorCentavos: 7990, acessoAte: new Date(Date.now() + 20 * DIA).toISOString(), proximaCobranca: new Date(Date.now() + 20 * DIA).toISOString(), provedorAssinaturaId: 's1', checkoutPendente: null, upgradeDe: null });
  await page.reload(); await page.waitForSelector('[data-testid="app-shell"]'); await page.waitForTimeout(900);
  check(await page.getByTestId('tela-sem-plano').count() === 0, 'assinatura ativa gravada pelo servidor => libera');
  await page.locator('[data-nav-id="equipe"]').first().click(); await page.waitForTimeout(250); check(await page.getByTestId('tela-recurso-exclusivo').count() === 1, 'Equipe fora do plano Inicial => pede upgrade');
  // 4) adulterar o armazenamento local do app não muda nada (o plano vem do Firestore)
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.includes('novix-account') || k.includes('plano')) { try { const v = JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify({ ...v, planoId: 'avancado', assinaturaAtiva: true })); } catch (e) {} } });
  await page.reload(); await page.waitForSelector('[data-testid="app-shell"]'); await page.waitForTimeout(900); await page.locator('[data-nav-id="equipe"]').first().click(); await page.waitForTimeout(250); check(await page.getByTestId('tela-recurso-exclusivo').count() === 1, 'adulterar dados locais continua NÃO liberando o Avançado');
  // 5) Cloud Functions: sucesso e traduções de erro
  const r1 = await page.evaluate(async () => { window.__fbFuncoes = { criarCheckoutPlano: { url: 'https://pay.cakto.com.br/B?callback=tok', tipo: 'upgrade' } }; return window.NOVIX_PLANOS.criarCheckout({ planoId: 'avancado', periodo: 'mensal' }); });
  check(r1.ok === true && r1.dados.url.startsWith('https://pay.cakto.com.br/B?callback=') && J((await page.evaluate(() => window.__fbCalls)).pop()) === J(['criarCheckoutPlano', { planoId: 'avancado', periodo: 'mensal' }]), 'criarCheckout chama a função "criarCheckoutPlano" com plano e período');
  for (const [code, message, esperado] of [['functions/already-exists', 'ja_assinante', 'ja_assinante'], ['functions/failed-precondition', 'oferta_nao_configurada', 'oferta_nao_configurada'], ['functions/unavailable', 'x', 'rede'], ['functions/permission-denied', 'Acesso restrito.', 'permission-denied'], ['functions/internal', 'erro_interno', 'erro_interno']]) {
    const r = await page.evaluate(async ([code, message]) => { window.__fbFuncoes = { criarCheckoutPlano: { __erro: { code, message } } }; return window.NOVIX_PLANOS.criarCheckout({ planoId: 'x', periodo: 'mensal' }); }, [code, message]); check(r.ok === false && r.erro === esperado, `erro "${code}" vira "${esperado}"`, J(r)); }
  const ad = await page.evaluate(async () => { window.__fbFuncoes = { adminSalvarPlano: { __erro: { code: 'functions/invalid-argument', message: 'dados_invalidos', details: { erros: ['preco_invalido:mensal'] } } } }; return window.NOVIX_PLANOS.admin.salvarPlano({ plano: {} }); }); check(ad.ok === false && ad.erro === 'dados_invalidos' && ad.detalhes.erros[0] === 'preco_invalido:mensal', 'erros de validação do servidor chegam com os detalhes');
  check(await page.evaluate(() => { const n = (window.__fbCalls || []).map(c => c[0]); return n.every(x => ['criarCheckoutPlano', 'adminSalvarPlano'].includes(x)); }), 'a ponte só chamou as funções esperadas');
  // 6) selo de admin: vem do token (claims), não de dado local
  const adm = await page.evaluate(() => { localStorage.setItem('fake:auth:claims', JSON.stringify({ admin: true })); }); await page.reload(); await page.waitForSelector('[data-testid="app-shell"]'); await page.waitForTimeout(900);
  await page.locator('button:has([data-icon="Settings"])').first().click(); await page.waitForTimeout(250); check((await corpo(page)).includes('Administração de planos'), 'claim admin=true no TOKEN => aparece a administração');
  await page.evaluate(() => { localStorage.removeItem('fake:auth:claims'); }); await page.reload(); await page.waitForSelector('[data-testid="app-shell"]'); await page.waitForTimeout(900); await page.locator('button:has([data-icon="Settings"])').first().click(); await page.waitForTimeout(250); check(!(await corpo(page)).includes('Administração de planos'), 'sem a claim no token => não aparece');
  check(page.__erros.length === 0, 'sem erros de JavaScript', J(page.__erros));
  console.log(`\n${ok} verificações OK, ${falhas} falhas`); await browser.close(); process.exit(falhas ? 1 : 0);
})().catch(e => { console.error('ERRO NO TESTE:', e.message.split('\n').slice(0, 8).join('\n')); process.exit(2); });
