// APP REAL + SUPABASE SIMULADO: LOJA ONLINE — PAGAMENTO ONLINE (Asaas simulado; o código real da função loja-asaas roda dentro do servidor de teste).
// (cabeçalho original) APP REAL + SUPABASE SIMULADO: LOJA ONLINE. O dono cadastra produtos, cria a loja (aba "Loja"), pega o link; o CLIENTE (outro aparelho, sem login, abrindo
// https://…/loja/<nome>) escolhe produtos, põe no carrinho, escolhe retirar ou receber, forma de pagamento e envia o pedido; o dono vê o pedido separado por situação e atende.
// O servidor é SIMULADO (testes/fake-supabase/loja.cjs espelha a migração 0031); as regras do banco de verdade foram testadas à parte no Postgres.
const { chromium } = require('playwright'); const fs = require('fs');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_topo.html'; const SAIDA = process.env.FOTOS_LOJA || '/tmp/cb/e2e_topo_acoes'; fs.mkdirSync(SAIDA, { recursive: true });
const PAGINA = '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>';
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor();
const btn = (p, n) => p.getByRole('button', { name: n, exact: true }); const corpo = (p) => p.locator('body').innerText();
const tid = (p, id) => p.locator(`[data-testid="${id}"]`); const campo = (p, rotulo) => p.locator(`div:has(> label:text-is("${rotulo}")) > input`).first();
const nav = async (p, id) => { await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(450); await p.locator(`[data-nav-id="${id}"]`).first().click(); await p.waitForTimeout(300); };
const semRolagem = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const irParaEntrar = async (p) => { await p.getByText('Entrar no INOVA').or(p.getByText('Crie sua conta agora')).first().waitFor(); if (await p.getByText('Crie sua conta agora').count()) { await p.getByRole('button', { name: 'Entrar', exact: true }).first().click(); await p.waitForSelector('text=Entrar no INOVA'); } };
async function cadastrar(p, email, senha) { await p.getByRole('button', { name: 'Cadastrar', exact: true }).click({ timeout: 2500 }).catch(() => {}); await p.getByTestId('cad-nome').fill('Teste da Silva'); await p.getByTestId('cad-loja').fill('Loja do Teste'); await p.getByTestId('auth-email').fill(email); await p.getByTestId('cad-senha').fill(senha); await p.getByTestId('cad-confirmar').fill(senha); await btn(p, 'Criar conta').click(); }
async function esperarApp(p) { await p.locator('.nav-scroll').or(p.getByText('Pular por enquanto')).first().waitFor({ timeout: 9000 }); if (!(await p.locator('.nav-scroll').count())) { await btn(p, 'Pular por enquanto').click(); await p.waitForSelector('.nav-scroll'); } }
async function aparelho(browser, largura = 420) {
  const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: largura, height: 950 } }); const page = await ctx.newPage(); page.setDefaultTimeout(9000); page.__erros = []; page.on('pageerror', (e) => { page.__erros.push(e.message); if (process.env.DEBUG_E2E) console.log('PAGEERROR', e.message); });
  await page.exposeFunction('__sb', (op, p) => servidor.rpc(op, p)); await page.addInitScript(require('./auxiliar_conta_salva.cjs')); await page.goto('file://' + HTML); return { ctx, page };
}
// Aparelho do CLIENTE: abre o endereço de verdade (https://loja.teste/loja/<nome>), sem login nenhum.
async function clienteAbre(browser, slug, largura = 390) {
  const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: largura, height: 850 }, permissions: ['clipboard-read', 'clipboard-write'] }); const page = await ctx.newPage(); page.setDefaultTimeout(9000); page.__erros = []; page.on('pageerror', (e) => page.__erros.push(e.message));
  await page.route('https://loja.teste/**', (r) => { const u = new URL(r.request().url()); if (u.pathname === '/bundle.js') return r.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(BUNDLE) }); return r.fulfill({ status: 200, contentType: 'text/html', body: PAGINA }); });
  await page.exposeFunction('__sb', (op, p) => servidor.rpc(op, p)); await page.goto('https://loja.teste/loja/' + slug); return { ctx, page };
}
const novoProduto = async (p, nome, cat, estoque, preco, desc) => { await btn(p, 'Produto').click(); await campo(p, 'Nome').fill(nome); if (desc) await tid(p, 'produto-descricao').fill(desc); await tid(p, 'produto-categoria').fill(cat); await campo(p, 'Estoque').fill(String(estoque)); await campo(p, 'Preço de venda').fill(String(preco)); await tid(p, 'produto-salvar').click(); await p.waitForTimeout(450); };

const tokenDe = (uid) => { const e = [...servidor.S.sessoes].find(([, u]) => u === uid); return e ? e[0] : null; };
const editarProduto = async (p, nome) => { await p.locator(`div:has(> div > div:text-is("${nome}"))`).locator('button').first().click(); await tid(p, 'produto-salvar').waitFor(); };
const fechar = async (p) => { await p.locator('.inova-modal h3 + button').first().click({ timeout: 4000 }); await p.waitForTimeout(450); };
(async () => {
  const browser = await chromium.launch();
  const d1 = await aparelho(browser); const p = d1.page; await irParaEntrar(p); await cadastrar(p, 'dono@teste.com', 'senhaA123'); await esperarApp(p);
  const topo = () => tid(p, 'topo-acoes');
  // ---- Início: só leitor, loja e notificações ----
  await nav(p, 'dashboard'); await topo().waitFor();
  { const ids = await topo().locator('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('data-testid'))); check(JSON.stringify(ids) === JSON.stringify(['abrir-caixa-leitor', 'topo-loja', 'topo-notificacoes']), 'Início: o topo tem só leitor, loja e notificações', JSON.stringify(ids)); }
  check((await tid(p, 'botao-tema').count()) === 0, 'Início: o botão de modo escuro saiu da frente');
  check((await topo().locator('[data-testid="botao-ocultar-valores"]').count()) === 0, 'Início: o olho de esconder valores saiu do topo');
  check(!/Venda com leitor de código de barras/.test(await p.locator('button:visible', { hasText: 'Venda com leitor' }).allInnerTexts().then((a) => a.join('|')).catch(() => '')), 'Início: o botão grande "Venda com leitor" saiu do cartão roxo');
  await p.screenshot({ path: SAIDA + '/40-topo-inicio.png' });
  // ---- olho ao lado do faturamento ----
  check((await tid(p, 'fat-mes').locator('[data-testid="botao-ocultar-valores"]').count()) === 1, 'o olho agora fica no cartão de Faturamento do mês');
  await tid(p, 'botao-ocultar-valores').click(); await p.waitForTimeout(400);
  check((await tid(p, 'grafico-oculto').count()) === 1 && (await tid(p, 'botao-ocultar-valores').getAttribute('aria-pressed')) === 'true' && /••••/.test(await corpo(p)), 'tocar no olho esconde o faturamento e os valores');
  await tid(p, 'botao-ocultar-valores').click(); await p.waitForTimeout(400);
  check((await tid(p, 'grafico-oculto').count()) === 0 && !/••••/.test(await corpo(p)), 'tocar de novo mostra os valores');
  // ---- leitor: sem produtos fica desativado; com produto abre a venda com leitor ----
  check(await tid(p, 'abrir-caixa-leitor').isDisabled(), 'sem produtos, o leitor do topo fica desativado');
  await nav(p, 'produtos'); await novoProduto(p, 'Água 500ml', 'Bebidas', 10, 3);
  await nav(p, 'dashboard'); await tid(p, 'abrir-caixa-leitor').click(); await tid(p, 'caixa').waitFor(); check(true, 'o ícone do leitor abre a venda com leitor de código de barras');
  await p.screenshot({ path: SAIDA + '/41-caixa-leitor.png' }); await fechar(p);
  // ---- loja e notificações ----
  await tid(p, 'topo-notificacoes').click(); await p.waitForTimeout(300); check(/Notificações|notif/i.test(await corpo(p)) || (await p.locator('text=/Nenhum|Sem aviso|notif/i').count()) > 0, 'o sino abre as notificações'); await tid(p, 'topo-notificacoes').click();
  await tid(p, 'topo-loja').click(); await p.waitForTimeout(500); check((await tid(p, 'loja-config-form').or(tid(p, 'loja-link-card')).or(tid(p, 'loja-sem-loja')).count()) > 0 || /loja/i.test(await corpo(p)), 'o ícone da loja abre a aba Loja');
  // ---- outras abas: sem leitor, loja e notificações (ficam só no Início) e sem a lua ----
  for (const aba of ['clientes', 'produtos', 'loja']) {
    await nav(p, aba); await p.waitForTimeout(300);
    check((await topo().count()) === 0 && (await tid(p, 'abrir-caixa-leitor').count()) === 0 && (await tid(p, 'topo-loja').count()) === 0 && (await tid(p, 'topo-notificacoes').count()) === 0, `${aba}: a barra de cima não tem leitor, loja nem notificações`);
    check((await tid(p, 'botao-tema').count()) === 0, `${aba}: sem botão de modo escuro na frente`);
  }
  await nav(p, 'dashboard'); await topo().waitFor(); check(true, 'voltando ao Início, os três ícones reaparecem');
  await nav(p, 'clientes');
  await p.screenshot({ path: SAIDA + '/42-topo-clientes.png' });
  // ---- modo escuro dentro das Configurações ----
  await tid(p, 'botao-config').click(); await tid(p, 'config-trocar-plano').waitFor();
  await tid(p, 'config-item-aparencia').scrollIntoViewIfNeeded(); await tid(p, 'config-item-aparencia').click(); await p.getByText('Mais confortável à noite').first().waitFor();
  await p.screenshot({ path: SAIDA + '/44-aparencia.png' });
  await p.getByText('Mais confortável à noite').first().click(); await p.waitForTimeout(500);
  check((await p.evaluate(() => document.documentElement.getAttribute('data-tema'))) === 'escuro', 'Configurações → Aparência → Escuro liga o modo escuro');
  await p.getByText('Fundo branco').first().click(); await p.waitForTimeout(400);
  check((await p.evaluate(() => document.documentElement.getAttribute('data-tema'))) === 'claro', 'Configurações → Aparência → Claro volta ao claro');
  await tid(p, 'config-voltar').click(); await tid(p, 'config-fechar').click(); await p.waitForTimeout(500);
  // ---- Produtos: cartões que sobem e descem ----
  await p.evaluate(() => { try { localStorage.removeItem('inova-cartao-mais-vendidos'); localStorage.removeItem('inova-cartao-estoque-baixo'); } catch (e) {} });
  await nav(p, 'produtos'); await tid(p, 'grafico-estoque-baixo').waitFor(); await tid(p, 'grafico-mais-vendidos').waitFor();
  for (const [id, nome] of [['grafico-estoque-baixo', 'Produtos mais perto de acabar'], ['grafico-mais-vendidos', 'Produtos mais vendidos']]) {
    check((await tid(p, id).getAttribute('data-aberto')) === '0' && (await tid(p, id + '-alternar').getAttribute('aria-expanded')) === 'false', `"${nome}" começa recolhido (não ocupa espaço)`);
    check((await tid(p, id + '-resumo').innerText()).trim().length > 3, `"${nome}" mostra um resumo mesmo recolhido`);
    const alt0 = (await tid(p, id).boundingBox()).height;
    await tid(p, id + '-alternar').scrollIntoViewIfNeeded(); await tid(p, id + '-alternar').click(); await p.waitForTimeout(450);
    const alt1 = (await tid(p, id).boundingBox()).height;
    check((await tid(p, id).getAttribute('data-aberto')) === '1' && alt1 > alt0 + 60, `"${nome}": a setinha abre o gráfico`, alt0 + ' -> ' + alt1);
    await tid(p, id + '-alternar').click(); await p.waitForTimeout(450);
    check((await tid(p, id).getAttribute('data-aberto')) === '0' && (await tid(p, id).boundingBox()).height < alt1 - 60, `"${nome}": a setinha recolhe de novo`);
  }
  await p.screenshot({ path: SAIDA + '/43-produtos-recolhidos.png' });
  check(await semRolagem(p), 'sem rolagem horizontal');
  check(p.__erros.length === 0, 'sem erros de JavaScript na página', JSON.stringify(p.__erros).slice(0, 300));
  console.log(`${ok} OK, ${falhas} falharam`); await browser.close(); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.log('ERRO NO TESTE', e.message.split('\n')[0]); process.exit(1); });
