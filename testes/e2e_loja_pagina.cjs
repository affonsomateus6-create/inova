// APP REAL + SUPABASE SIMULADO: "PERSONALIZAR LOJA" no formato organizado: lista de telas, página inicial por seções (ligar/desligar/reordenar), cards, cabeçalho/rodapé, faixa promocional.
// O dono mexe vendo a prévia; salva; o CLIENTE (sem login) vê a loja exatamente assim.
const { chromium } = require('playwright'); const fs = require('fs');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_loja_pag.html'; const SAIDA = process.env.FOTOS_LOJA || '/tmp/cb/e2e_loja_pag'; fs.mkdirSync(SAIDA, { recursive: true });
const PAGINA = '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>';
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor();
const btn = (p, n) => p.getByRole('button', { name: n, exact: true }); const corpo = (p) => p.locator('body').innerText();
const tid = (p, id) => p.locator(`[data-testid="${id}"]`); const campo = (p, rotulo) => p.locator(`div:has(> label:text-is("${rotulo}")) > input`).first();
const nav = async (p, id) => { await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(450); await p.locator(`[data-nav-id="${id}"]`).first().click(); await p.waitForTimeout(300); };
const tela = async (p, id) => { if ((await tid(p, 'loja-hub').count()) === 0) await tid(p, 'loja-tela-voltar').click(); await tid(p, 'loja-tela-abrir-' + id).click(); };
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




(async () => {
  const png = SAIDA + '/foto.png'; fs.mkdirSync(SAIDA, { recursive: true }); fs.writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
  const browser = await chromium.launch();
  const d1 = await aparelho(browser); const p = d1.page; await irParaEntrar(p); await cadastrar(p, 'dono@teste.com', 'senhaA123'); await esperarApp(p);
  const uid = servidor.uidPorEmail('dono@teste.com');
  await nav(p, 'produtos'); await novoProduto(p, 'Água 500ml', 'Bebidas', 10, 3); await novoProduto(p, 'Coca-Cola 2L', 'Bebidas', 5, 10.5); await novoProduto(p, 'Arroz 5kg', 'Mercearia', 8, 24); await p.waitForTimeout(2200);
  const prods = servidor.S.tabelas.produtos.filter((x) => x.user_id === uid); const idDe = (n) => prods.find((x) => x.dados.nome === n).id;
  check(prods.length === 3, 'três produtos cadastrados', String(prods.length));
  // vendas: a Coca-Cola vende mais que a Água; o Arroz nunca vendeu
  const venda = (pid, q, n) => servidor.S.tabelas.vendas.push({ user_id: uid, id: 'v' + n, produto_id: pid, dados: { id: 'v' + n, produtoId: pid, quantidade: q, valorTotal: 10, formaPagamento: 'Pix' }, criado_em: new Date().toISOString(), atualizado_em: new Date().toISOString() });
  venda(idDe('Coca-Cola 2L'), 5, 1); venda(idDe('Água 500ml'), 2, 2);

  await nav(p, 'loja'); await tid(p, 'loja-config-form').waitFor();
  await tid(p, 'loja-cfg-slug').fill('mercadinho-ze'); await tid(p, 'loja-cfg-entrega').check();
  await tid(p, 'loja-aparencia-abrir').click(); await tid(p, 'loja-hub').waitFor(); const previa = tid(p, 'loja-previa');
  const itens = await p.locator('[data-testid^="loja-tela-abrir-"]').count();
  check(itens === 7, 'a lista de telas tem 7 itens: página inicial, cards, logo e cor, cabeçalho e rodapé, fonte, faixa e banners', String(itens));
  const txtHub = await tid(p, 'loja-hub').innerText(); check(/Página inicial/.test(txtHub) && /Cards dos produtos/.test(txtHub) && /Logo e cor/.test(txtHub) && /Cabeçalho e rodapé/.test(txtHub) && /Faixa promocional/.test(txtHub) && /Banners/.test(txtHub), 'os nomes das telas são os do modelo');
  check((await previa.count()) === 1, 'a prévia ao vivo fica visível na lista de telas');

  // ---------- página inicial ----------
  await tid(p, 'loja-tela-abrir-pagina').click();
  check((await tid(p, 'loja-pag-modo-personalizada').getAttribute('aria-checked')) === 'true' && (await tid(p, 'loja-pag-secoes').count()) === 1, 'loja nova já vem no formato por seções (Personalizada)');
  await tid(p, 'loja-pag-modo-todos').click(); check((await tid(p, 'loja-pag-secoes').count()) === 0 && (await previa.locator('[data-testid^="loja-sec-"]').count()) === 0, '"Todos os produtos" tira as seções (a lista de sempre)');
  await tid(p, 'loja-pag-modo-personalizada').click(); await tid(p, 'loja-pag-secoes').waitFor();
  const ordem = async () => p.locator('[data-testid^="loja-pag-secao-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid').replace('loja-pag-secao-', '') + ':' + e.getAttribute('data-ativo')));
  check(JSON.stringify(await ordem()) === JSON.stringify(['categorias:sim', 'vantagens:nao', 'novidades:sim', 'mais_vendidos:sim', 'produtos:sim']), 'seções na ordem do modelo, com "Vantagens" desligada', JSON.stringify(await ordem()));
  const idsPrevia = async () => previa.locator('[data-testid^="loja-sec-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid').replace('loja-sec-', '')).filter((x) => !x.startsWith('cat-')));
  check(JSON.stringify(await idsPrevia()) === JSON.stringify(['categorias', 'novidades', 'mais_vendidos', 'produtos']), 'a prévia já mostra as seções ligadas', JSON.stringify(await idsPrevia()));
  await tid(p, 'loja-pag-ligar-vantagens').click(); check((await tid(p, 'loja-pag-secao-vantagens').getAttribute('data-ativo')) === 'sim', 'ligar a seção "Vantagens"');
  await tid(p, 'loja-pag-subir-mais_vendidos').click(); await tid(p, 'loja-pag-subir-mais_vendidos').click();
  check(JSON.stringify((await ordem()).map((x) => x.split(':')[0])) === JSON.stringify(['categorias', 'mais_vendidos', 'vantagens', 'novidades', 'produtos']), 'mover "Mais vendidos" duas posições para cima', JSON.stringify(await ordem()));
  check((await tid(p, 'loja-pag-subir-categorias').isDisabled()) && (await tid(p, 'loja-pag-descer-produtos').isDisabled()), 'a primeira não sobe e a última não desce');
  check(JSON.stringify(await idsPrevia()) === JSON.stringify(['categorias', 'mais_vendidos', 'vantagens', 'novidades', 'produtos']), 'a prévia segue a nova ordem', JSON.stringify(await idsPrevia()));
  check((await previa.locator('[data-testid^="loja-vantagem-"]').count()) === 3, 'sem texto próprio, a loja mostra 3 vantagens de exemplo');
  await tid(p, 'loja-pag-vantagem-nova').click(); await tid(p, 'loja-pag-vantagem-0-titulo').fill('Envio com cuidado'); await tid(p, 'loja-pag-vantagem-0-texto').fill('Embalagem reforçada');
  check((await previa.locator('[data-testid^="loja-vantagem-"]').count()) === 1 && /Envio com cuidado/.test(await previa.locator('[data-testid="loja-vantagem-0"]').innerText()), 'o texto das vantagens aparece na prévia');
  await tid(p, 'loja-pag-vantagem-nova').click(); check((await tid(p, 'loja-pag-vantagem-1-titulo').count()) === 1 && (await previa.locator('[data-testid^="loja-vantagem-"]').count()) === 1, 'vantagem em branco não aparece na prévia (dá para digitar sem sumir)');
  await tid(p, 'loja-pag-vantagem-1-remover').click();
  await tid(p, 'loja-pag-ligar-novidades').click(); check((await previa.locator('[data-testid="loja-sec-novidades"]').count()) === 0, 'desligar "Novidades" tira da prévia');
  await tid(p, 'loja-pag-ligar-novidades').click();
  await p.screenshot({ path: SAIDA + '/01-pagina-inicial.png' });

  // ---------- cards ----------
  await tid(p, 'loja-tela-voltar').click(); await tid(p, 'loja-tela-abrir-cards').click();
  const imgCard = () => previa.locator('[data-testid="loja-sec-produtos"] [data-testid^="loja-produto-"]').first();
  await tid(p, 'loja-card-formato-vertical').click(); await tid(p, 'loja-card-cantos-retos').click();
  const rad = await imgCard().evaluate((e) => getComputedStyle(e).borderTopLeftRadius); check(rad === '0px', 'cantos retos na prévia', rad);
  const asp = await imgCard().locator('div[style*="aspect-ratio"]').first().evaluate((e) => getComputedStyle(e).aspectRatio); check(/3\s*\/\s*4/.test(asp), 'formato vertical (3:4) na prévia', asp);
  await tid(p, 'loja-card-ajuste-recortar').click();
  await tid(p, 'loja-card-ajuste-inteira').click(); await tid(p, 'loja-card-ajuste-recortar').click();
  await tid(p, 'loja-cfg-estilo-grade').click();

  // ---------- cabeçalho e rodapé ----------
  await tid(p, 'loja-tela-voltar').click(); await tid(p, 'loja-tela-abrir-cabecalho').click();
  await tid(p, 'loja-cab-estilo-escuro').click(); await tid(p, 'loja-rod-estilo-marca').click(); await tid(p, 'loja-cfg-texto-rodape').fill('Obrigado pela preferência!');
  const bgCab = await previa.locator('header').evaluate((e) => getComputedStyle(e).backgroundColor); check(bgCab === 'rgb(31, 27, 51)', 'cabeçalho escuro na prévia', bgCab);
  const bgRod = await previa.locator('[data-testid="loja-rodape"]').evaluate((e) => getComputedStyle(e).backgroundColor); check(bgRod === 'rgb(124, 58, 237)', 'rodapé na cor da marca na prévia', bgRod);

  // ---------- faixa promocional ----------
  await tid(p, 'loja-tela-voltar').click(); await tid(p, 'loja-tela-abrir-faixa').click();
  await tid(p, 'loja-cfg-texto-cabecalho').fill('Frete grátis hoje'); await tid(p, 'loja-faixa-cor').fill('#B91C1C');
  const bgFaixa = await previa.locator('[data-testid="loja-aviso-topo"]').evaluate((e) => getComputedStyle(e).backgroundColor); check(bgFaixa === 'rgb(185, 28, 28)', 'faixa promocional na cor escolhida', bgFaixa);
  check((await tid(p, 'loja-tela-faixa').count()) === 1, 'tela da faixa aberta');
  await tid(p, 'loja-tela-voltar').click(); check(/Frete grátis hoje/.test(await tid(p, 'loja-tela-abrir-faixa').innerText()) && /Personalizada/.test(await tid(p, 'loja-tela-abrir-pagina').innerText()) && /Escuro/.test(await tid(p, 'loja-tela-abrir-cabecalho').innerText()), 'a lista mostra o resumo de cada ajuste');

  // ---------- salvar ----------
  await tid(p, 'loja-cfg-salvar').click(); await tid(p, 'loja-link-card').waitFor();
  const linha = servidor.S.loja.lojas.find((x) => x.user_id === uid); const pg = linha && linha.pagina;
  check(pg && pg.modo === 'personalizada' && JSON.stringify(pg.secoes.map((x) => x.id)) === JSON.stringify(['categorias', 'mais_vendidos', 'vantagens', 'novidades', 'produtos']) && pg.secoes.find((x) => x.id === 'vantagens').ativo === true, 'seções, ordem e modo gravados no banco', JSON.stringify(pg));
  check(pg.cards.formato === 'vertical' && pg.cards.ajuste === 'recortar' && pg.cards.cantos === 'retos' && pg.cabecalho === 'escuro' && pg.rodape === 'marca' && pg.faixa_cor === '#B91C1C' && pg.vantagens.length === 1 && pg.vantagens[0].titulo === 'Envio com cuidado', 'cards, cabeçalho, rodapé, faixa e vantagens gravados', JSON.stringify(pg));

  // ---------- o cliente vê ----------
  const c1 = await clienteAbre(browser, 'mercadinho-ze'); const c = c1.page; await tid(c, 'loja-nome').waitFor(); await tid(c, 'loja-sec-produtos').waitFor();
  const idsC = await c.locator('[data-testid^="loja-sec-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid').replace('loja-sec-', '')).filter((x) => !x.startsWith('cat-')));
  check(JSON.stringify(idsC) === JSON.stringify(['categorias', 'mais_vendidos', 'vantagens', 'novidades', 'produtos']), 'o cliente vê as seções na ordem escolhida', JSON.stringify(idsC));
  const topo = await tid(c, 'loja-sec-mais_vendidos').locator('[data-testid^="loja-dest-abrir-"]').allInnerTexts();
  check(topo[0] === 'Coca-Cola 2L' && topo[1] === 'Água 500ml' && topo.length === 2, 'Mais vendidos: só o que já vendeu, do que mais vendeu para o que menos', JSON.stringify(topo));
  const nov = await tid(c, 'loja-sec-novidades').locator('[data-testid^="loja-dest-abrir-"]').allInnerTexts();
  check(nov.length === 3 && nov[0] === 'Arroz 5kg', 'Novidades: os últimos cadastrados primeiro', JSON.stringify(nov));
  check(/Envio com cuidado/.test(await tid(c, 'loja-sec-vantagens').innerText()), 'o cliente vê as vantagens');
  check((await c.locator('header').evaluate((e) => getComputedStyle(e).backgroundColor)) === 'rgb(31, 27, 51)' && (await tid(c, 'loja-rodape').evaluate((e) => getComputedStyle(e).backgroundColor)) === 'rgb(124, 58, 237)' && (await tid(c, 'loja-aviso-topo').evaluate((e) => getComputedStyle(e).backgroundColor)) === 'rgb(185, 28, 28)', 'cliente vê cabeçalho escuro, rodapé na cor da marca e faixa vermelha');
  const asC = await tid(c, 'loja-sec-produtos').locator('div[style*="aspect-ratio"]').first().evaluate((e) => getComputedStyle(e).aspectRatio); check(/3\s*\/\s*4/.test(asC), 'cliente vê os cards no formato vertical', asC);
  await c.screenshot({ path: SAIDA + '/02-cliente-secoes.png', fullPage: true });
  check(await semRolagem(c), 'cliente: sem rolagem horizontal (390 px)');
  // categoria: toca no cartão e a loja mostra só aquela categoria
  await tid(c, 'loja-sec-cat-Mercearia').click(); await c.waitForTimeout(300);
  check((await c.locator('[data-testid^="loja-sec-"]').count()) === 0 && (await c.locator('[data-testid^="loja-produto-"]').count()) === 1 && /Arroz/.test(await c.locator('[data-testid^="loja-abrir-"]').first().innerText()), 'tocar numa categoria mostra só os produtos dela');
  await tid(c, 'loja-cat-todas').click(); await tid(c, 'loja-sec-produtos').waitFor(); check((await tid(c, 'loja-sec-mais_vendidos').count()) === 1, 'voltar em "Todos" traz as seções de volta');
  // buscar também mostra só a lista filtrada
  await tid(c, 'loja-busca').fill('água'); await c.waitForTimeout(300); check((await c.locator('[data-testid^="loja-sec-"]').count()) === 0 && (await c.locator('[data-testid^="loja-produto-"]').count()) === 1, 'buscando, aparece só o resultado');
  await tid(c, 'loja-busca').fill('');
  // comprar continua funcionando a partir de uma seção
  check(c.__erros.length === 0, 'cliente: nenhum erro de JavaScript', JSON.stringify(c.__erros));

  // ---------- voltar ao modo "Todos os produtos": a loja volta ao normal, sem perder o resto ----------
  await p.screenshot({ path: SAIDA + '/04-botao-personalizar.png' });
  await tid(p, 'loja-personalizar').click(); await tid(p, 'loja-hub').waitFor(); await p.screenshot({ path: SAIDA + '/05-hub.png' });
  check((await tid(p, 'loja-cfg-slug').isVisible()) === false && (await tid(p, 'loja-cfg-salvar').isVisible()), 'o botão "Personalizar loja" abre direto as telas (sem o resto do formulário) e deixa o Salvar');
  await tid(p, 'loja-tela-abrir-pagina').click(); await tid(p, 'loja-pag-modo-todos').click(); await tid(p, 'loja-cfg-salvar').click(); await p.waitForTimeout(900);
  const l2 = servidor.S.loja.lojas.find((x) => x.user_id === uid); check(l2.pagina.modo === 'todos' && l2.pagina.cabecalho === 'escuro' && l2.pagina.secoes.length === 5, 'trocar para "Todos os produtos" guarda o resto das escolhas', JSON.stringify(l2.pagina));
  await c.reload(); await tid(c, 'loja-nome').waitFor(); await tid(c, 'loja-secao-Bebidas').waitFor(); check((await c.locator('[data-testid^="loja-sec-"]:not([data-testid^="loja-secao-"])').count()) === 0, 'no modo "Todos os produtos" a loja é a lista de sempre');
  // celular e computador do dono
  check(await semRolagem(p), 'dono (420 px): sem rolagem horizontal'); await p.screenshot({ path: SAIDA + '/03-dono.png' });
  check(p.__erros.length === 0, 'nenhum erro de JavaScript no app', (p.__erros || []).join(' | '));
  await browser.close(); console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error('ERRO', e); process.exit(1); });
