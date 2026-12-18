// APP REAL + SUPABASE SIMULADO: CADASTRO PARA LEAD DE ANÚNCIO. Só nome, loja, e-mail e senha; subtítulo e garantia falando em 7 dias; o teste começa sozinho;
// a 1ª tela guia (produto, cliente, 1ª venda) e pergunta o ramo; DURANTE O TESTE nenhuma tela fica com cadeado (só a assinatura Inicial/Médio tranca telas).
const { chromium } = require('playwright'); const fs = require('fs');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const SAIDA = '/tmp/cb/cadastro'; fs.mkdirSync(SAIDA, { recursive: true });
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_cad.html';
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor(); servidor.configurar({ testeGratis: true });
const btn = (p, n) => p.getByRole('button', { name: n, exact: true }); const corpo = (p) => p.locator('body').innerText();
const tid = (p, id) => p.locator(`[data-testid="${id}"]`);
async function aparelho(browser) { const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: 420, height: 950 } }); const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.__erros = []; page.on('pageerror', (e) => page.__erros.push(e.message)); await page.exposeFunction('__sb', (op, p) => servidor.rpc(op, p)); await page.addInitScript(require('./auxiliar_conta_salva.cjs')); await page.goto('file://' + HTML); return { ctx, page }; }
const irParaEntrar = async (p) => { await p.getByText('Entrar no INOVA').or(p.getByText('Crie sua conta agora')).first().waitFor(); if (await p.getByText('Crie sua conta agora').count()) { await p.getByRole('button', { name: 'Entrar', exact: true }).first().click(); await p.waitForSelector('text=Entrar no INOVA'); } };
async function cadastrar(p, email, senha) { await p.getByRole('button', { name: 'Cadastrar', exact: true }).click({ timeout: 2500 }).catch(() => {}); await p.getByTestId('cad-nome').fill('Teste da Silva'); await p.getByTestId('auth-email').fill(email); await p.getByTestId('cad-senha').fill(senha); await btn(p, 'Criar conta').click(); }
async function entrar(p, email, senha) { await p.locator('input[type="email"]').fill(email); await p.locator('input[type="password"]').fill(senha); await btn(p, 'Entrar').last().click(); }
async function esperarApp(p) { await p.locator('.nav-scroll').or(p.getByText('Pular por enquanto')).first().waitFor({ timeout: 9000 }); if (!(await p.locator('.nav-scroll').count())) { await btn(p, 'Pular por enquanto').click(); await p.waitForSelector('.nav-scroll'); } }

(async () => {
  const browser = await chromium.launch({}); const A = 'lead@loja.com';
  const nav = async (p, id) => { await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(350); await p.locator(`[data-nav-id="${id}"]`).first().click(); await p.waitForTimeout(350); };
  const campo = (p, rotulo) => p.locator(`div:has(> label:text-is("${rotulo}")) > input`).first();
  const d1 = await aparelho(browser); const p = d1.page; await irParaEntrar(p);
  await p.getByRole('button', { name: 'Cadastrar', exact: true }).click({ timeout: 2500 }).catch(() => {});
  await tid(p, 'cad-nome').waitFor();
  // ---------- 1) a tela de cadastro ----------
  const campos = await p.locator('[data-testid="cad-nome"], [data-testid="cad-loja"], [data-testid="auth-email"], [data-testid="cad-senha"]').count();
  const visiveis = await p.locator('input:visible, select:visible').count();
  check(campos === 4 && visiveis === 4, 'cadastro tem só 4 campos (nome, loja, e-mail e senha)', campos + '/' + visiveis);
  check((await tid(p, 'cad-ramo').count()) === 0 && (await tid(p, 'cad-confirmar').count()) === 0 && (await tid(p, 'cad-whatsapp').count()) === 0, 'sem "ramo de atividade", sem "repetir senha" e sem WhatsApp');
  check((await corpo(p)).includes('Teste 7 dias grátis, sem cartão. Crie sua conta para começar.'), 'subtítulo: "Teste 7 dias grátis, sem cartão. Crie sua conta para começar."');
  check((await tid(p, 'cad-garantia').innerText()) === 'Sem cartão. Você só paga se quiser continuar depois dos 7 dias.' && await tid(p, 'cad-garantia').isVisible(), 'embaixo do botão: "Sem cartão. Você só paga se quiser continuar depois dos 7 dias."');
  check(!(await corpo(p)).includes('Teste grátis, sem cartão. Preencha'), 'o texto antigo (sem "7 dias") saiu');
  await p.screenshot({ path: SAIDA + '/01-cadastro.png' });
  check(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'cadastro: sem rolagem horizontal (420 px)');
  // ---------- 2) cria a conta só com o obrigatório; Enter na senha envia ----------
  await tid(p, 'cad-nome').fill('Rita Lead'); await tid(p, 'cad-loja').fill('Rita Modas'); await tid(p, 'auth-email').fill(A); await tid(p, 'cad-senha').fill('senhaLead123'); await tid(p, 'cad-senha').press('Enter');
  await esperarApp(p); const uid = servidor.uidPorEmail(A);
  check(!!uid, 'conta criada (Enter no campo de senha também envia)');
  check((await tid(p, 'tela-acesso').count()) === 0, 'sem passo extra: não aparece a tela "Como você quer começar?"');
  const pf = servidor.linhas('perfis', uid)[0];
  check(!!pf.teste_inicio && Date.parse(pf.teste_ate) - Date.parse(pf.teste_inicio) === 7 * 86400000, 'o teste de 7 dias já está rodando no banco');
  check((await tid(p, 'faixa-teste').innerText()).includes('faltam 7 dias'), 'faixa "Teste grátis: faltam 7 dias" dentro do app');
  check(pf.dados && pf.dados.nomeLoja === 'Rita Modas' && !pf.dados.ramoAtividade, 'perfil: nome da loja guardado; ramo vazio (é perguntado depois, dentro do app)', JSON.stringify(pf.dados));
  // ---------- 3) a primeira tela guia ----------
  const guia = tid(p, 'primeiros-passos'); await guia.waitFor();
  check((await guia.getAttribute('data-feitos')) === '0' && /Comece por aqui, Rita/.test(await guia.innerText()), 'a 1ª tela mostra "Comece por aqui, Rita" com 0/3');
  check((await tid(p, 'passo-produto').count()) === 1 && (await tid(p, 'passo-cliente').count()) === 1 && (await tid(p, 'passo-venda').count()) === 1, 'os 3 passos: produto, cliente e 1ª venda');
  check((await tid(p, 'passos-ramo').count()) === 1 && (await tid(p, 'passo-ramo-0').count()) === 1, 'o guia pergunta o ramo da loja (opcional)');
  await p.screenshot({ path: SAIDA + '/02-primeira-tela.png' });
  // ramo: um toque e guarda no perfil
  await tid(p, 'passo-ramo-2').click(); await p.waitForTimeout(1200);
  check((await tid(p, 'passos-ramo').count()) === 0 && servidor.linhas('perfis', uid)[0].dados.ramoAtividade === 'Vestuário e moda', 'tocar no ramo guarda "Vestuário e moda" no perfil e a pergunta some');
  // passo 1: produto
  await tid(p, 'passo-produto-abrir').click(); await campo(p, 'Nome').waitFor(); await campo(p, 'Nome').fill('Camiseta Básica'); await campo(p, 'Estoque').fill('10'); await campo(p, 'Preço de venda').fill('39.9'); await tid(p, 'produto-salvar').click(); await p.waitForTimeout(700);
  await nav(p, 'dashboard'); await tid(p, 'passo-produto').waitFor();
  check((await tid(p, 'passo-produto').getAttribute('data-feito')) === '1' && (await guia.getAttribute('data-feitos')) === '1', 'passo 1 marcado como feito (1/3)');
  // passo 2: cliente
  await tid(p, 'passo-cliente-abrir').click(); await campo(p, 'Nome').waitFor(); await campo(p, 'Nome').fill('Maria Cliente'); await campo(p, 'Telefone').fill('21999990001'); await tid(p, 'cliente-salvar').click(); await p.waitForTimeout(900);
  await nav(p, 'dashboard'); await tid(p, 'passo-venda').waitFor();
  check((await tid(p, 'passo-cliente').getAttribute('data-feito')) === '1' && (await tid(p, 'primeiros-passos').getAttribute('data-feitos')) === '2', 'passo 2 marcado como feito (2/3)');
  // passo 3: primeira venda
  await tid(p, 'passo-venda-abrir').click(); await tid(p, 'venda-busca').fill('camiseta'); await p.locator('[data-testid^="venda-item-"]').first().click(); await tid(p, 'venda-cliente').selectOption({ label: 'Maria Cliente' }); await tid(p, 'venda-forma').selectOption('Dinheiro'); await tid(p, 'venda-registrar').click(); await p.waitForTimeout(1200);
  await nav(p, 'dashboard'); await p.waitForTimeout(500);
  check((await tid(p, 'primeiros-passos').count()) === 0, 'com os 3 passos feitos (inclusive a 1ª venda) o guia some sozinho', String(servidor.linhas('vendas', uid).length));
  // ---------- 4) ocultar o guia ----------
  const d2 = await aparelho(browser); const p2 = d2.page; await irParaEntrar(p2); await cadastrar(p2, 'outro@loja.com', 'senhaOutro1'); await esperarApp(p2);
  await tid(p2, 'primeiros-passos').waitFor(); await tid(p2, 'passos-ocultar').click(); check((await tid(p2, 'primeiros-passos').count()) === 0, '"Ocultar este guia" esconde o cartão');
  await p2.reload(); await esperarApp(p2); await p2.waitForTimeout(600); check((await tid(p2, 'primeiros-passos').count()) === 0, 'e ele continua escondido depois de recarregar');
  // ---------- 5) DURANTE O TESTE NADA TEM CADEADO ----------
  check((await p.locator('[data-testid="cadeado-plano"]').count()) === 0, 'durante o teste: nenhum cadeado de plano no menu');
  const ids = await p.locator('[data-nav-id]').evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute('data-nav-id')))]);
  const travadas = [];
  for (const id of ids) { await nav(p, id).catch(() => {}); if ((await tid(p, 'recurso-upgrade').count()) || (await p.locator('[data-testid="cadeado-plano"]').count())) travadas.push(id); }
  check(ids.length >= 5 && travadas.length === 0, `todas as ${ids.length} áreas do menu (${ids.join(', ')}) abrem durante o teste, sem pedir plano`, 'travadas: ' + travadas.join(','));
  // controle: o MESMO app com a assinatura do plano Inicial tranca telas (prova que a checagem acima enxerga cadeados)
  const pl = servidor.S.tabelas.perfis.find((r) => r.user_id === uid); pl.assinante_ate = new Date(Date.now() + 30 * 86400000).toISOString(); pl.plano = 'inicial';
  await p.reload(); await esperarApp(p); await p.waitForTimeout(800);
  const comCadeado = await p.locator('[data-testid="cadeado-plano"]').count();
  check(comCadeado > 0, `controle: no plano Inicial (assinante) aparecem ${comCadeado} cadeados no menu — o teste grátis NÃO tem esses cadeados`, String(comCadeado));
  // ---------- 6) A LOJA ONLINE SÓ A PARTIR DO MÉDIO (R$ 89) ----------
  const lojaTrancada = async () => (await p.locator('[data-nav-id="loja"]').first().locator('[data-testid="cadeado-plano"]').count()) + (await p.locator('[data-nav-id="loja"] [data-testid="cadeado-plano"]').count());
  check((await lojaTrancada()) > 0, 'plano Inicial (R$ 47): a Loja online aparece com cadeado');
  await nav(p, 'loja'); await p.waitForTimeout(500);
  check((await tid(p, 'recurso-upgrade').count()) === 1 && (await corpo(p)).includes('Médio'), 'Inicial: abrir a Loja mostra o convite para o plano Médio (não a loja)');
  for (const [plano, nome] of [['medio', 'Médio (R$ 89)'], ['avancado', 'Avançado (R$ 137)']]) {
    pl.plano = plano; await p.reload(); await esperarApp(p); await p.waitForTimeout(600);
    check((await lojaTrancada()) === 0, 'plano ' + nome + ': a Loja online abre sem cadeado');
    await nav(p, 'loja'); await p.waitForTimeout(500);
    check((await tid(p, 'recurso-upgrade').count()) === 0, plano + ': a tela da Loja abre (sem pedir upgrade)');
  }
  const erros = [...p.__erros, ...p2.__erros]; check(erros.length === 0, 'nenhum erro de JavaScript', erros.join(' | '));
  await browser.close(); console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error('ERRO', e); process.exit(1); });
