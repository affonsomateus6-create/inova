// CICLOS DE COBRANÇA (Mensal / Semestral / Anual, Semestral 9% e Anual 16% de desconto): tela de planos, tela de confirmação com as 3 opções, checkout do ciclo escolhido,
// liberação automática pelo webhook REAL, Meu Plano com o ciclo, upgrade pela mesma tela de planos e painel do administrador. Cakto e banco de verdade NÃO participam.
const { chromium } = require('playwright'); const fs = require('fs');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_ciclos.html';
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor(); servidor.configurar({ testeGratis: true });
const campo = (p, rotulo) => p.locator(`div:has(> label:text-is("${rotulo}")) > input`).first();
const btn = (p, n) => p.getByRole('button', { name: n, exact: true }); const corpo = (p) => p.locator('body').innerText(); const tid = (p, id) => p.getByTestId(id);
const DIA = 86400000;
const FOTOS = process.env.FOTOS_ASSINATURAS || ''; const foto = async (p, nome) => { if (FOTOS) { await p.waitForTimeout(500); await p.screenshot({ path: FOTOS + '/assin-' + nome + '.png' }); } };
async function aparelho(browser, { query = '', jaEntrou = false } = {}) {
  const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: 420, height: 950 } }); const page = await ctx.newPage(); page.setDefaultTimeout(9000); page.__erros = []; page.__popups = [];
  if (jaEntrou) await ctx.addInitScript(() => { try { localStorage.setItem('inova-ja-entrou', '1'); } catch (e) { /* nada */ } });
  await ctx.route('https://pay.cakto.com.br/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>checkout simulado</body></html>' }));
  ctx.on('page', (pg) => page.__popups.push(pg));
  page.on('pageerror', (e) => { page.__erros.push(e.message); if (process.env.DEBUG_E2E) console.log('PAGEERROR', e.message); });
  await page.exposeFunction('__sb', (op, p) => servidor.rpc(op, p)); await page.addInitScript(require('./auxiliar_conta_salva.cjs')); await page.goto('file://' + HTML + query); return { ctx, page };
}
async function esperarApp(p) { await p.locator('.nav-scroll').or(p.getByText('Pular por enquanto')).first().waitFor({ timeout: 16000 }); if (!(await p.locator('.nav-scroll').count())) { await btn(p, 'Pular por enquanto').click(); await p.waitForSelector('.nav-scroll'); } }
async function cadastrar(p, { nome, tel, email, senha = 'senha123' }) {
  await p.getByTestId('cad-nome').waitFor(); await p.getByTestId('cad-nome').fill(nome); 
  await p.getByTestId('auth-email').fill(email); await p.getByTestId('cad-senha').fill(senha); await p.getByTestId('cad-confirmar').fill(senha); await btn(p, 'Criar conta').click();
}
// payload no formato do webhook da Cakto (V2: data é objeto/lista)
let seq = 0;
const pedido = (o) => { seq++; return { id: o.id || 'ord-' + seq, status: 'paid', amount: o.valor, paymentMethod: o.metodo || 'pix', customer: { email: o.email, name: o.nome || 'Cliente', phone: '11988887766' }, offer: { id: o.oferta }, product: { id: 'prod-inova', short_id: 'p1', type: 'subscription' },
  subscription: { id: o.sub, status: 'active' }, ...(o.periodo ? { subscription_period: o.periodo } : {}), ...(o.token ? { sck: o.token } : {}), paidAt: new Date().toISOString(), createdAt: new Date().toISOString() }; };
const OFERTA = { inicial: ['wizg3pv_1323520', 47], avancado: ['39gcapd', 137] };
async function whk(event, o, opc) { const r = await servidor.cakto.webhook({ event, data: pedido(o) }, opc); return r; }
const perfil = (email) => servidor.linhas('perfis').find((x) => x.email === email);
const fimDe = (email) => Date.parse(perfil(email).assinante_ate);
const verificarJa = (p) => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
const abrirConfig = async (p) => { if (await p.getByTestId('config-hub').count()) return; await p.locator('button:has([data-icon="Menu"])').click(); await tid(p, 'config-hub').waitFor(); };
const abrirMeuPlano = async (p) => { await abrirConfig(p); await tid(p, 'config-meu-plano').click(); await tid(p, 'meu-plano-sb').waitFor(); };


(async () => {
  const browser = await chromium.launch(); await servidor.iniciar();
  const d1 = await aparelho(browser); const p1 = d1.page; const ANA = 'ana@loja.com';
  await p1.getByRole('button', { name: 'Cadastrar', exact: true }).click({ timeout: 2500 }).catch(() => {});
  await cadastrar(p1, { nome: 'Ana Souza', tel: '(11) 98888-7766', email: ANA }); await tid(p1, 'tela-acesso').waitFor(); const uidAna = servidor.uidPorEmail(ANA);
  check((await tid(p1, 'acesso-desconto-medio').innerText()).includes('16% de desconto'), 'a coluna de cada plano avisa que o plano anual tem 16% de desconto');
  // ---- confirmação do Médio com as 3 opções
  await tid(p1, 'acesso-recorrencia').waitFor(); check((await tid(p1, 'acesso-aguardando').count()) === 0, 'a escolha de Mensal / Semestral / Anual fica na própria tela de planos');
  const cic = async (pl, parte) => (await tid(p1, 'acesso-' + parte + '-' + pl).innerText()).replace(/\s+/g, ' ');
  check((await cic('medio', 'permes')).includes('R$ 89,00') && (await tid(p1, 'acesso-ciclo-mensal').getAttribute('data-selecionado')) === '1', 'MENSAL já vem marcado: R$ 89,00/mês');
  await tid(p1, 'acesso-ciclo-semestral').click();
  check((await cic('medio', 'total')).includes('R$ 485,94 no total') && (await cic('medio', 'permes')).includes('R$ 80,99') && (await cic('medio', 'economia')).includes('R$ 48,06') && (await tid(p1, 'acesso-off-semestral').innerText()).includes('9% OFF'), 'SEMESTRAL: 9% OFF, R$ 80,99/mês, R$ 485,94 no total, economiza R$ 48,06');
  await tid(p1, 'acesso-ciclo-anual').click();
  check((await cic('medio', 'total')).includes('R$ 897,12 no total') && (await cic('medio', 'permes')).includes('R$ 74,76') && (await cic('medio', 'economia')).includes('R$ 170,88') && (await tid(p1, 'acesso-off-anual').innerText()).includes('16% OFF'), 'ANUAL: 16% OFF, R$ 74,76/mês, R$ 897,12 no total, economiza R$ 170,88');
  check(485.94 === Math.round(89 * 6 * 0.91 * 100) / 100 && 897.12 === Math.round(89 * 12 * 0.84 * 100) / 100, 'conta do desconto: semestral x 0,91 e anual x 0,84 (16%)');
  await foto(p1, 'ciclos-medio');
  await tid(p1, 'acesso-ciclo-anual').click(); check((await tid(p1, 'acesso-ciclo-anual').getAttribute('data-selecionado')) === '1' && (await tid(p1, 'acesso-ciclo-mensal').getAttribute('data-selecionado')) === '0', 'tocar em Anual marca só o Anual');
  await tid(p1, 'acesso-assinar-medio').click(); await tid(p1, 'acesso-aguardando').waitFor();
  const popup = p1.__popups.at(-1); await popup.waitForURL(/pay\.cakto\.com\.br/); const u = new URL(popup.url()); const tok = u.searchParams.get('sck');
  check(u.pathname === '/anumedio', 'o checkout aberto é o do plano Médio ANUAL');
  const chk = servidor.cakto.w.checkouts[tok]; check(!!chk && chk.plano === 'medio' && chk.ciclo === 'anual' && chk.user_id === uidAna, 'o banco guardou o checkout com plano Médio e ciclo anual');
  check(perfil(ANA).assinante_ate == null && (await tid(p1, 'tela-acesso').count()) === 1, 'antes do pagamento confirmado nada é liberado');
  // ---- webhook real: pagamento anual aprovado
  let r = await whk('purchase_approved', { id: 'ord-ana-1', email: ANA, valor: 897.12, oferta: 'anumedio', sub: 'sub-ana', token: tok });
  check(r.status === 200 && r.corpo.resultado === 'aplicado', 'webhook: pagamento anual aprovado e aplicado');
  const sa = servidor.cakto.w.assinaturas.find((x) => x.user_id === uidAna);
  check(sa.plano === 'medio' && sa.ciclo === 'anual' && sa.valor_centavos === 89712, 'assinatura gravada: Médio, anual, R$ 897,12');
  const meses = (Date.parse(sa.acesso_ate) - Date.now()) / DIA; check(meses > 360 && meses < 370 && perfil(ANA).plano === 'medio', 'acesso liberado por 12 meses no plano Médio (' + Math.round(meses) + ' dias)');
  await verificarJa(p1); await esperarApp(p1); check(true, 'a tela de espera abre o app sozinha quando o pagamento é confirmado');
  // ---- Meu Plano mostra o ciclo
  await abrirMeuPlano(p1);
  const mp = await tid(p1, 'meu-plano-sb').innerText(); check((await tid(p1, 'meu-plano-nome').innerText()) === 'Médio' && (await tid(p1, 'meu-plano-valor').innerText()).includes('897,12') && (await tid(p1, 'meu-plano-valor').innerText()).includes('/ano') && mp.includes('Automática todo ano'), 'MEU PLANO: Médio, R$ 897,12/ano, renovação automática todo ano');
  // ---- upgrade: o botão abre a MESMA tela cheia de planos
  await tid(p1, 'meu-plano-upgrade').click(); await tid(p1, 'tela-planos').waitFor();
  check((await tid(p1, 'acesso-atual-medio').count()) === 1 && (await tid(p1, 'acesso-assinar-medio').count()) === 0 && (await tid(p1, 'acesso-assinar-avancado').count()) === 1 && (await tid(p1, 'acesso-assinar-inicial').count()) === 1, 'upgrade abre a tela de planos com o Médio marcado como plano atual');
  await tid(p1, 'acesso-ciclo-anual').click(); const anAv = [await cic('avancado', 'total'), await cic('avancado', 'permes')]; await tid(p1, 'acesso-ciclo-semestral').click();
  check((await cic('avancado', 'total')).includes('R$ 748,02 no total') && anAv[0].includes('R$ 1.380,96 no total') && anAv[1].includes('R$ 115,08'), 'Avançado: semestral R$ 748,02 e anual R$ 1.380,96 (R$ 115,08/mês)');
  await tid(p1, 'acesso-assinar-avancado').click(); await tid(p1, 'acesso-aguardando').waitFor();
  const popup2 = p1.__popups.at(-1); await popup2.waitForURL(/pay\.cakto\.com\.br/); const u2 = new URL(popup2.url()); const tok2 = u2.searchParams.get('sck');
  check(u2.pathname === '/semavancado' && servidor.cakto.w.checkouts[tok2].ciclo === 'semestral' && servidor.cakto.w.checkouts[tok2].plano === 'avancado', 'o checkout é o do Avançado SEMESTRAL');
  r = await whk('purchase_approved', { id: 'ord-ana-2', email: ANA, valor: 748.02, oferta: 'semavancado', sub: 'sub-ana-2', token: tok2 });
  check(r.corpo.resultado === 'aplicado' && servidor.cakto.w.assinaturas.find((x) => x.cakto_assinatura_id === 'sub-ana-2').ciclo === 'semestral', 'webhook: Avançado semestral aplicado');
  await verificarJa(p1); await tid(p1, 'tela-planos').waitFor({ state: 'detached' }); check(true, 'quando o pagamento do upgrade é confirmado a tela de planos fecha sozinha');
  check(perfil(ANA).plano === 'avancado', 'o plano da conta passou para Avançado');
  // ---- ciclo sem link configurado na Cakto: mensagem clara, ninguém é cobrado
  servidor.configurar({ ciclosSemLink: true }); const nChk = Object.keys(servidor.cakto.w.checkouts).length;
  await abrirMeuPlano(p1); await tid(p1, 'meu-plano-upgrade').click(); await tid(p1, 'tela-planos').waitFor();
  await tid(p1, 'acesso-ciclo-semestral').click(); await tid(p1, 'acesso-assinar-inicial').click(); await tid(p1, 'acesso-aviso').waitFor();
  check((await tid(p1, 'acesso-aviso').innerText()).includes('ainda não foi configurado') && Object.keys(servidor.cakto.w.checkouts).length === nChk, 'ciclo sem link na Cakto: avisa que o pagamento não foi configurado e NÃO abre cobrança');
  const sem = servidor.cakto.w.planos.find((x) => x.plano === 'inicial' && x.ciclo === 'semestral'); check(sem.valor_centavos === 25662, 'Inicial semestral custa R$ 256,62 no banco');
  const erros = [...p1.__erros]; check(erros.length === 0, 'nenhum erro de JavaScript na página', erros.join(' | '));
  await browser.close(); console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error('ERRO NO TESTE', e); process.exit(1); });
