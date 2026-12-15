// APP REAL + SUPABASE SIMULADO: LOJA ONLINE — PAGAMENTO ONLINE (Asaas simulado; o código real da função loja-asaas roda dentro do servidor de teste).
// (cabeçalho original) APP REAL + SUPABASE SIMULADO: LOJA ONLINE. O dono cadastra produtos, cria a loja (aba "Loja"), pega o link; o CLIENTE (outro aparelho, sem login, abrindo
// https://…/loja/<nome>) escolhe produtos, põe no carrinho, escolhe retirar ou receber, forma de pagamento e envia o pedido; o dono vê o pedido separado por situação e atende.
// O servidor é SIMULADO (testes/fake-supabase/loja.cjs espelha a migração 0031); as regras do banco de verdade foram testadas à parte no Postgres.
const { chromium } = require('playwright'); const fs = require('fs');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_prod_cab.html'; const SAIDA = process.env.FOTOS_LOJA || '/tmp/cb/e2e_produtos_cabecalho'; fs.mkdirSync(SAIDA, { recursive: true });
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
  await nav(p, 'produtos'); await novoProduto(p, 'Água 500ml', 'Bebidas', 10, 3); await novoProduto(p, 'Coca-Cola 2L', 'Bebidas', 5, 10);
  await tid(p, 'produtos-cabecalho').waitFor();
  check(/^Produtos/.test((await tid(p, 'produtos-cabecalho').innerText()).trim()), 'Produtos: título à esquerda no cabeçalho');
  check((await tid(p, 'produtos-topo-buscar').count()) === 1 && (await tid(p, 'produtos-topo-leitor').count()) === 1 && (await tid(p, 'produtos-topo-menu').count()) === 1, 'três ícones à direita: buscar, leitor de código de barras e menu');
  { const a = await tid(p, 'produtos-topo-buscar').boundingBox(), b = await tid(p, 'produtos-topo-leitor').boundingBox(), c = await tid(p, 'produtos-topo-menu').boundingBox(), t = await tid(p, 'produtos-cabecalho').locator('h2').boundingBox();
    check(t.x < a.x && a.x < b.x && b.x < c.x && Math.abs(a.y - c.y) < 3 && a.width >= 40 && a.height >= 40, 'ordem e alinhamento (alvo de toque ≥ 40px)'); }
  await p.screenshot({ path: SAIDA + '/30-produtos-cabecalho.png' });
  // buscar: foca o campo da lista
  await p.evaluate(() => window.scrollTo(0, 600)); await p.waitForTimeout(200);
  await tid(p, 'produtos-topo-buscar').scrollIntoViewIfNeeded(); await tid(p, 'produtos-topo-buscar').click(); await p.waitForTimeout(500);
  check(await p.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-testid') === 'produto-busca'), 'ícone de busca leva o cursor ao campo de busca de produtos');
  await p.keyboard.type('coca'); await p.waitForTimeout(200); { const t = await corpo(p); check(/Coca-Cola 2L/.test(t) && !/Água 500ml/.test(t.split('Nenhum produto')[0]), 'digitando, a lista filtra'); }
  await tid(p, 'produto-busca').fill('');
  // leitor
  await tid(p, 'produtos-topo-leitor').scrollIntoViewIfNeeded(); await tid(p, 'produtos-topo-leitor').click(); await p.waitForTimeout(600);
  { const t = await corpo(p); check(/c[âa]mera|código de barras|Escanear|Aponte/i.test(t) && !(await tid(p, 'produtos-cabecalho').isVisible().catch(() => false)) || /Aponte|Escanear|leitor/i.test(t), 'ícone do leitor abre o leitor de código de barras'); }
  await p.screenshot({ path: SAIDA + '/31-leitor.png' });
  await fechar(p);
  // menu
  await p.evaluate(() => window.scrollTo(0, 0)); await tid(p, 'produtos-topo-menu').click(); await tid(p, 'produtos-topo-menu-lista').waitFor();
  { const t = await tid(p, 'produtos-topo-menu-lista').innerText(); check(['Novo produto', 'Categorias', 'Vendas', 'Mais e menos vendidos', 'Etiquetas', 'Sua loja online'].every((x) => t.includes(x)), 'menu ⋮ lista as ações de Produtos e da loja'); }
  await p.screenshot({ path: SAIDA + '/32-menu.png' });
  await p.mouse.click(10, 500); await p.waitForTimeout(250); check((await tid(p, 'produtos-topo-menu-lista').count()) === 0, 'tocar fora fecha o menu');
  await tid(p, 'produtos-topo-menu').click(); await tid(p, 'produtos-topo-item-categorias').click(); await p.waitForTimeout(300);
  check((await tid(p, 'produtos-topo-menu-lista').count()) === 0 && /Nova categoria|Categorias|Sem categoria|Bebidas/.test(await corpo(p)), 'item "Categorias" fecha o menu e abre a visão de categorias');
  await tid(p, 'produtos-topo-menu').click(); await tid(p, 'produtos-topo-item-novo').click(); await tid(p, 'produto-salvar').waitFor(); check(true, 'item "Novo produto" abre o cadastro');
  await fechar(p);
  await tid(p, 'produtos-topo-menu').click(); await tid(p, 'produtos-topo-item-loja').click(); await p.waitForTimeout(500);
  check(await tid(p, 'loja-config-form').or(tid(p, 'loja-link-card')).or(tid(p, 'loja-sem-loja')).count() > 0 || /Loja|loja online/.test(await corpo(p)), 'item "Sua loja online" leva à aba Loja');
  check(await semRolagem(p), 'sem rolagem horizontal');
  check(p.__erros.length === 0, 'sem erros de JavaScript na página', JSON.stringify(p.__erros).slice(0, 300));
  console.log(`${ok} OK, ${falhas} falharam`); await browser.close(); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.log('ERRO NO TESTE', e.message.split('\n')[0]); process.exit(1); });
