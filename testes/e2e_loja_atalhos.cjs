// APP REAL + SUPABASE SIMULADO: LOJA ONLINE — PAGAMENTO ONLINE (Asaas simulado; o código real da função loja-asaas roda dentro do servidor de teste).
// (cabeçalho original) APP REAL + SUPABASE SIMULADO: LOJA ONLINE. O dono cadastra produtos, cria a loja (aba "Loja"), pega o link; o CLIENTE (outro aparelho, sem login, abrindo
// https://…/loja/<nome>) escolhe produtos, põe no carrinho, escolhe retirar ou receber, forma de pagamento e envia o pedido; o dono vê o pedido separado por situação e atende.
// O servidor é SIMULADO (testes/fake-supabase/loja.cjs espelha a migração 0031); as regras do banco de verdade foram testadas à parte no Postgres.
const { chromium } = require('playwright'); const fs = require('fs');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_loja_atalhos.html'; const SAIDA = process.env.FOTOS_LOJA || '/tmp/cb/e2e_loja_atalhos'; fs.mkdirSync(SAIDA, { recursive: true });
const PAGINA = '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>';
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor();
const btn = (p, n) => p.getByRole('button', { name: n, exact: true }); const corpo = (p) => p.locator('body').innerText();
const tid = (p, id) => p.locator(`[data-testid="${id}"]`); const campo = (p, rotulo) => p.locator(`div:has(> label:text-is("${rotulo}")) > input`).first();
const nav = async (p, id) => { for (let k = 0; k < 4; k++) { await p.evaluate(() => { window.scrollTo(0, 0); document.querySelectorAll('*').forEach((e) => { if (e.scrollTop > 0) e.scrollTop = 0; }); }); await p.waitForTimeout(450); if ((await p.evaluate(() => window.scrollY)) < 2) break; } await p.locator(`[data-nav-id="${id}"]`).first().click(); await p.waitForTimeout(300); };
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
(async () => {
  const browser = await chromium.launch();
  const d1 = await aparelho(browser); const p = d1.page; await irParaEntrar(p); await cadastrar(p, 'dono@teste.com', 'senhaA123'); await esperarApp(p);
  const uidDono = servidor.uidPorEmail('dono@teste.com'); const L = servidor.S.loja;
  // sem loja ainda: o Início convida a criar (sem quebrar nada)
  await tid(p, 'inicio-cartao-loja-criar').waitFor({ timeout: 6000 }); check(/Crie sua loja online/.test(await tid(p, 'inicio-cartao-loja-criar').innerText()), 'Início sem loja: cartão convida "Crie sua loja online"');
  await nav(p, 'produtos'); await novoProduto(p, 'Água 500ml', 'Bebidas', 10, 3, 'Água mineral sem gás.'); await novoProduto(p, 'Coca-Cola 2L', 'Bebidas', 5, 10);
  await tid(p, 'produtos-cartao-loja-criar').waitFor(); check(true, 'Produtos sem loja: cartão convida a criar a loja');
  await tid(p, 'produtos-cartao-loja-criar-botao').click(); await tid(p, 'loja-config-form').waitFor(); check(true, 'o botão "Criar minha loja" leva ao formulário da loja');
  await tid(p, 'loja-cfg-minimo').fill('1'); await tid(p, 'loja-cfg-slug').fill('mercadinho-ze'); await tid(p, 'loja-cfg-salvar').click(); await tid(p, 'loja-link-card').waitFor();
  const prods = servidor.linhas('produtos', uidDono); const idAgua = prods.find((x) => x.dados.nome === 'Água 500ml').id;
  await p.evaluate(() => { window.__copiado = null; window.__compart = null; window.__abertos = []; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__copiado = t; } }, configurable: true }); navigator.share = async (d) => { window.__compart = d; }; window.open = (u) => { window.__abertos.push(String(u)); return {}; }; });
  const url = (await tid(p, 'loja-url').innerText()).trim();

  // ---- Início ----
  await nav(p, 'dashboard'); await tid(p, 'inicio-cartao-loja').waitFor();
  check(/Compartilhe com seus clientes/.test(await tid(p, 'inicio-cartao-loja').innerText()) && /Esse é o link da sua loja/.test(await tid(p, 'inicio-cartao-loja').innerText()), 'Início: cartão "Compartilhe com seus clientes"');
  check((await tid(p, 'inicio-cartao-loja-url').innerText()).trim() === url.replace(/^https:\/\//, ''), 'mostra o link da loja');
  await tid(p, 'inicio-cartao-loja-copiar').click(); await p.waitForTimeout(200); check((await p.evaluate(() => window.__copiado)) === url && /Copiado/.test(await tid(p, 'inicio-cartao-loja').innerText()), 'copiar: copia o link e confirma');
  await tid(p, 'inicio-cartao-loja-compartilhar').click(); await p.waitForTimeout(200); { const d = await p.evaluate(() => window.__compart); check(d && d.url === url && d.text.includes(url), 'Compartilhar abre o menu do aparelho com o link'); }
  await tid(p, 'inicio-cartao-loja-qr').click(); await tid(p, 'loja-qr-svg').waitFor();
  { const arq = '/tmp/sb/qr_atalho.png'; await tid(p, 'loja-qr-svg').screenshot({ path: arq }); const lido = require('child_process').execFileSync('python3', ['-I', '-c', 'import cv2,sys; t,_,_=cv2.QRCodeDetector().detectAndDecode(cv2.imread(sys.argv[1])); print(t)', arq]).toString().trim(); check(lido === url, 'QR Code do Início é lido e leva ao link da loja', lido); }
  await p.locator('.inova-modal h3:has-text("QR Code da loja") + button').click(); await p.waitForTimeout(250);
  await p.screenshot({ path: SAIDA + '/20-inicio-cartao.png', fullPage: false });
  check(await semRolagem(p), 'Início: sem rolagem horizontal');

  // ---- Produtos ----
  await nav(p, 'produtos'); await tid(p, 'produtos-cartao-loja').waitFor(); check((await tid(p, 'produtos-cartao-loja-url').innerText()).trim() === url.replace(/^https:\/\//, '') && (await tid(p, 'produtos-atalho-loja').count()) === 1, 'Produtos: cartão com o link e o atalho para a loja');
  await p.screenshot({ path: SAIDA + '/21-produtos-cartao.png' });
  // ---- produto: ações da loja ----
  await editarProduto(p, 'Água 500ml'); await tid(p, 'produto-loja-acoes').waitFor();
  check((await tid(p, 'produto-loja-ver').count()) === 1 && (await tid(p, 'produto-loja-compartilhar').count()) === 1 && (await tid(p, 'produto-loja-imagem').count()) === 1, 'produto: "Ver na loja", "Compartilhar" e "Compartilhar como imagem"');
  await tid(p, 'produto-loja-ver').click(); await p.waitForTimeout(200); check((await p.evaluate(() => window.__abertos))[0] === `${url}?p=${idAgua}`, 'Ver na loja abre a loja já no produto');
  await tid(p, 'produto-loja-compartilhar').click(); await p.waitForTimeout(200); { const d = await p.evaluate(() => window.__compart); check(d && d.url === `${url}?p=${idAgua}` && /Água 500ml/.test(d.text) && /R\$\s?3,00/.test(d.text), 'Compartilhar manda nome, preço e o link do produto', JSON.stringify(d)); }
  { const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 8000 }).catch(() => null), (async () => { await p.evaluate(() => { navigator.canShare = undefined; }); await tid(p, 'produto-loja-imagem').click(); })()]);
    if (dl) { const arq = '/tmp/sb/produto_img.png'; await dl.saveAs(arq); const b = fs.readFileSync(arq); check(b.slice(1, 4).toString() === 'PNG' && b.length > 5000, 'Compartilhar como imagem gera um PNG de verdade (' + b.length + ' bytes)');
      const dim = require('child_process').execFileSync('python3', ['-I', '-c', 'import cv2,sys; i=cv2.imread(sys.argv[1]); print(i.shape[1],i.shape[0]); t,_,_=cv2.QRCodeDetector().detectAndDecode(i); print(t)', arq]).toString().trim().split('\n');
      check(dim[0] === '1080 1350' && dim[1] === `${url}?p=${idAgua}`, 'a imagem tem 1080×1350 e o QR dela leva ao produto', dim.join(' | ')); }
    else check(false, 'Compartilhar como imagem: nenhum arquivo foi gerado'); }
  await p.screenshot({ path: SAIDA + '/22-produto-acoes.png' });
  // produto escondido: ações desligadas
  await tid(p, 'produto-loja-mostrar').uncheck(); await tid(p, 'produto-salvar').click(); await p.waitForTimeout(1500);
  await editarProduto(p, 'Água 500ml'); check((await tid(p, 'produto-loja-escondido').count()) === 1 && (await tid(p, 'produto-loja-ver').isDisabled()) && (await tid(p, 'produto-loja-imagem').isDisabled()), 'produto escondido da loja: avisa e desliga as ações');
  await tid(p, 'produto-loja-mostrar').check(); await tid(p, 'produto-salvar').click(); await p.waitForTimeout(1500);
  // produto novo já nasce na loja
  await novoProduto(p, 'Biscoito', 'Mercearia', 7, 4.5); await p.waitForTimeout(1500);
  { const pub = (await servidor.rpc('rpc', { token: null, nome: 'loja_publica', args: { p_slug: 'mercadinho-ze' } })).data; check(pub.produtos.some((x) => x.nome === 'Biscoito' && x.estoque === 7 && x.preco === 450), 'produto recém-cadastrado já aparece na loja, sem nenhum passo extra'); }

  // ---- cliente abre o link do produto ----
  const c1 = await clienteAbre(browser, 'mercadinho-ze'); const c = c1.page; await tid(c, 'loja-nome').waitFor();
  await c.goto(`https://loja.teste/loja/mercadinho-ze?p=${idAgua}`); await tid(c, 'loja-nome').waitFor(); await c.waitForTimeout(900);
  check((await tid(c, 'loja-produto-pagina').count()) === 1, 'link do produto: abre a PÁGINA do produto (não só a loja com destaque)'); await c.screenshot({ path: SAIDA + '/23-cliente-produto.png' });
  check(/Água 500ml/.test(await tid(c, 'loja-produto-nome').innerText()) && /R\$\s?3,00/.test(await tid(c, 'loja-produto-preco').innerText()), 'página do produto: nome e preço grande');
  check(/Em estoque/.test(await tid(c, 'loja-produto-estoque').innerText()), 'página do produto: mostra "Em estoque"');
  check((await tid(c, 'loja-busca').count()) === 0 && (await c.locator('[data-testid^="loja-cat-"]').count()) === 0, 'página do produto: sem busca nem categorias');
  check((await tid(c, 'loja-produto-zap').count()) === 1 && (await tid(c, 'loja-produto-facebook').count()) === 1 && (await tid(c, 'loja-produto-copiar').count()) === 1, 'página do produto: linha Compartilhar (WhatsApp, Facebook, copiar link)');
  check((await tid(c, 'loja-produto-zap').getAttribute('href')).includes(encodeURIComponent(`?p=${idAgua}`)), 'o link compartilhado leva de volta ao produto');
  check(/Formas de pagamento/.test(await tid(c, 'loja-produto-loja').innerText()) && /Loja do Teste/.test(await tid(c, 'loja-produto-loja').innerText()) && (await tid(c, 'loja-produto-pagamentos').count()) === 1 && /Conexão segura/.test(await tid(c, 'loja-produto-loja').innerText()), 'página do produto: nome da loja, Formas de pagamento e Conexão segura (sem WhatsApp cadastrado, sem bloco Atendimento)');
  check((await c.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)), 'página do produto: sem rolagem horizontal');
  await tid(c, 'loja-produto-mais').click(); await tid(c, 'loja-produto-mais').click(); check((await tid(c, 'loja-produto-qtd').innerText()).trim() === '3', 'quantidade: + soma');
  await tid(c, 'loja-produto-menos').click(); check((await tid(c, 'loja-produto-qtd').innerText()).trim() === '2', 'quantidade: − tira');
  await tid(c, 'loja-produto-adicionar').click(); await c.waitForTimeout(150);
  check((await tid(c, 'loja-produto-adicionado').count()) === 1, 'Adicionar ao carrinho: confirma "Adicionado"');
  check(/2/.test(await tid(c, 'loja-ver-carrinho').innerText()), 'a barra do carrinho mostra os 2 itens adicionados');
  await tid(c, 'loja-produto-voltar').click(); await c.waitForTimeout(200);
  check((await tid(c, 'loja-produto-pagina').count()) === 0 && (await tid(c, 'loja-busca').count()) === 1 && (await tid(c, 'loja-produto-' + idAgua).count()) === 1, '"Produtos" volta para a loja');
  check(!/\?p=/.test(c.url()), 'voltar à loja limpa o ?p= do endereço');
  await tid(c, 'loja-abrir-' + idAgua).click(); await c.waitForTimeout(200);
  check((await tid(c, 'loja-produto-pagina').count()) === 1 && /\?p=/.test(c.url()), 'tocar no produto na loja abre a página dele');
  await c.goBack(); await c.waitForTimeout(250);
  check((await tid(c, 'loja-produto-pagina').count()) === 0, 'botão voltar do navegador fecha a página do produto');
  await c.goto('https://loja.teste/loja/mercadinho-ze?p=nao-existe'); await tid(c, 'loja-nome').waitFor(); check((await tid(c, 'loja-produto-pagina').count()) === 0 && (await tid(c, 'loja-busca').count()) === 1, 'link com produto inexistente: abre a loja normal');

  // ---- topo: aviso piscando de pedido novo ----
  await p.waitForTimeout(1200); await nav(p, 'dashboard'); check((await tid(p, 'topo-loja').count()) === 1 && (await tid(p, 'topo-loja-pisca').count()) === 0, 'topo: ícone da loja, sem aviso quando não há pedido novo');
  await servidor.rpc('rpc', { token: null, nome: 'loja_criar_pedido', args: { p_slug: 'mercadinho-ze', p_cliente: { nome: 'Ana', telefone: '21988887777' }, p_itens: [{ id: idAgua, qtd: 2 }], p_tipo: 'retirada', p_endereco: null, p_pagamento: 'dinheiro', p_troco_para: null, p_obs: '' } });
  await tid(p, 'topo-loja-pisca').waitFor({ timeout: 30000 }); check((await tid(p, 'topo-loja-pisca').innerText()).trim() === '1' && /infinite/.test(await tid(p, 'topo-loja-pisca').evaluate((e) => getComputedStyle(e).animation)), 'chegou pedido: o ícone da loja pisca com o número 1');
  await p.waitForTimeout(5200); await p.screenshot({ path: SAIDA + '/24-topo-pisca.png', clip: { x: 0, y: 0, width: 420, height: 260 } });
  await tid(p, 'topo-loja').click(); await tid(p, 'loja-dono').waitFor(); check(true, 'tocar no ícone abre a loja (pedidos)');

  for (const [nome, pg] of [['dono', p], ['cliente', c]]) check(pg.__erros.length === 0, `${nome}: nenhum erro de JavaScript na página`, pg.__erros.join(' | '));
  await browser.close(); console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error('ERRO NO TESTE', e); process.exit(2); });
