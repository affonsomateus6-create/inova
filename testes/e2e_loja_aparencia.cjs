// APP REAL + SUPABASE SIMULADO: PERSONALIZAÇÃO DA LOJA. O dono abre "Aparência da loja", escolhe cores, capa, banners, fonte, layout, estilo dos produtos, textos, Instagram,
// endereço e horário vendo a PRÉVIA AO VIVO; salva; o CLIENTE (sem login) abre o link e vê exatamente isso.
const { chromium } = require('playwright'); const fs = require('fs');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_loja_apar.html'; const SAIDA = process.env.FOTOS_LOJA || '/tmp/cb/e2e_loja_apar'; fs.mkdirSync(SAIDA, { recursive: true });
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
  const browser = await chromium.launch();
  const d1 = await aparelho(browser); const p = d1.page; await irParaEntrar(p); await cadastrar(p, 'dono@teste.com', 'senhaA123'); await esperarApp(p);
  const uid = servidor.uidPorEmail('dono@teste.com');
  await nav(p, 'produtos'); await novoProduto(p, 'Água 500ml', 'Bebidas', 10, 3); await novoProduto(p, 'Coca-Cola 2L', 'Bebidas', 5, 10.5); await p.waitForTimeout(2200);
  await nav(p, 'loja'); await tid(p, 'loja-config-form').waitFor();
  await tid(p, 'loja-cfg-slug').fill('mercadinho-ze'); await tid(p, 'loja-cfg-entrega').check();
  check((await tid(p, 'loja-aparencia').count()) === 1 && (await tid(p, 'loja-previa').count()) === 0, 'a seção "Aparência da loja" existe e começa recolhida');
  await tid(p, 'loja-aparencia-abrir').click(); await tid(p, 'loja-previa').waitFor();
  const previa = tid(p, 'loja-previa');
  check((await previa.locator('[data-testid="loja-nome"]').innerText()) === 'Loja do Teste', 'prévia mostra o nome da loja');
  check((await previa.locator('[data-testid^="loja-produto-"]').count()) === 2, 'prévia mostra os produtos reais do dono');
  // cor
  await tela(p, 'marca');
  await tid(p, 'loja-cor-pronta-verde').click();
  const corPrev = () => previa.locator('.lj').evaluate((el) => getComputedStyle(el).getPropertyValue('--lj-cor').trim());
  check((await corPrev()) === '#059669', 'cor pronta (verde) muda a prévia na hora', await corPrev());
  await tid(p, 'loja-cfg-cor-botao').fill('#112233'); check((await previa.locator('.lj').evaluate((el) => getComputedStyle(el).getPropertyValue('--lj-btn').trim())) === '#112233', 'cor dos botões muda a prévia');
  await tid(p, 'loja-cfg-cor-fundo').fill('#FFF8E1'); check((await previa.locator('.lj').evaluate((el) => getComputedStyle(el).getPropertyValue('--lj-fundo').trim())) === '#FFF8E1', 'cor de fundo muda a prévia');
  // textos
  await tela(p, 'faixa');
  await tid(p, 'loja-cfg-texto-cabecalho').fill('Entrega grátis acima de R$ 50');
  await tela(p, 'cabecalho');
  await tid(p, 'loja-cfg-texto-rodape').fill('Obrigado pela preferência!');
  await tid(p, 'loja-cfg-instagram').fill('@Mercadinho.Ze');
  await tid(p, 'loja-cfg-endereco-loja').fill('Rua das Flores, 120 - Centro'); await tid(p, 'loja-cfg-horario').fill('Seg a sáb, 8h às 20h');
  check(/Entrega grátis/.test(await previa.locator('[data-testid="loja-aviso-topo"]').innerText()) && /Obrigado/.test(await previa.locator('[data-testid="loja-rodape-texto"]').innerText()), 'prévia mostra aviso do topo e rodapé');
  check(/mercadinho\.ze/i.test(await previa.locator('[data-testid="loja-rodape-instagram"]').innerText()) && /Seg a sáb/.test(await previa.locator('[data-testid="loja-rodape-horario"]').innerText()), 'prévia mostra Instagram e horário');
  // layout / estilo / fonte
  await tela(p, 'cabecalho');
  await tid(p, 'loja-cfg-layout-centralizado').click(); check((await previa.locator('header').getAttribute('data-layout')) === 'centralizado', 'layout centralizado na prévia');
  await tela(p, 'cards');
  await tid(p, 'loja-cfg-estilo-lista').click(); check((await previa.locator('[data-testid^="loja-produto-"]').first().getAttribute('data-estilo')) === 'lista', 'estilo lista na prévia');
  await tela(p, 'fonte');
  await tid(p, 'loja-cfg-fonte-serifada').click(); check(/Georgia/.test(await previa.locator('.lj').evaluate((el) => getComputedStyle(el).getPropertyValue('--lj-fonte'))), 'fonte serifada na prévia');
  // imagens: capa e banner (PNG 40x20 de verdade)
  const png = '/tmp/sb/capa_teste.png';
  { const { execSync } = require('child_process'); try { execSync(`python3 -c "import zlib,struct;w,h=60,30;raw=b''.join(b'\\x00'+bytes([200,120,40])*w for _ in range(h));c=lambda t,d:struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d)&0xffffffff);open('${png}','wb').write(b'\\x89PNG\\r\\n\\x1a\\n'+c(b'IHDR',struct.pack('>IIBBBBB',w,h,8,2,0,0,0))+c(b'IDAT',zlib.compress(raw))+c(b'IEND',b''))"`); } catch (e) { fs.writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')); } }
  await tela(p, 'marca');
  await tid(p, 'loja-cfg-capa-arquivo').setInputFiles(png); await tid(p, 'loja-cfg-capa-previa').waitFor({ timeout: 5000 });
  check((await previa.locator('[data-testid="loja-capa"] img').count()) === 1, 'capa aparece na prévia');
  await tela(p, 'banners');
  await tid(p, 'loja-cfg-banner-novo').click(); await tid(p, 'loja-cfg-banner-0-arquivo').setInputFiles(png); await tid(p, 'loja-cfg-banner-0-titulo').fill('Promoção da semana'); await tid(p, 'loja-cfg-banner-0-texto').fill('Leve 3 pague 2');
  await previa.locator('[data-testid="loja-banner-0"] img').waitFor({ timeout: 5000 });
  check(/Promoção da semana/.test(await previa.locator('[data-testid="loja-banner-0"]').innerText()), 'banner com título aparece na prévia');
  await tid(p, 'loja-cfg-banner-novo').click(); check((await tid(p, 'loja-cfg-banner-1').count()) === 1 && (await previa.locator('[data-testid="loja-banner-1"]').count()) === 0, 'banner sem imagem não aparece na prévia');
  await tid(p, 'loja-cfg-banner-1-remover').click(); check((await tid(p, 'loja-cfg-banner-1').count()) === 0, 'remover banner');
  await p.screenshot({ path: SAIDA + '/aparencia-dono.png', fullPage: true });
  // cor inválida é recusada
  await tela(p, 'marca');
  await tid(p, 'loja-cfg-cor-principal').fill('verde'); await tid(p, 'loja-cfg-salvar').click(); await tid(p, 'loja-cfg-erro-cor').waitFor({ timeout: 3000 }); check(true, 'cor inválida mostra aviso e não salva');
  check(!servidor.S.loja.lojas.length, 'nada foi gravado com cor inválida');
  await tid(p, 'loja-cor-pronta-verde').click();
  await tid(p, 'loja-cfg-salvar').click(); await tid(p, 'loja-link-card').waitFor();
  const linha = servidor.S.loja.lojas.find((x) => x.user_id === uid);
  check(linha && linha.cor_principal === '#059669' && linha.cor_botao === '#059669' && linha.cor_fundo === '#FFF8E1' && linha.fonte === 'serifada' && linha.layout === 'centralizado' && linha.estilo_produtos === 'lista', 'tema gravado no banco', JSON.stringify(linha && [linha.cor_principal, linha.cor_botao, linha.cor_fundo, linha.fonte, linha.layout, linha.estilo_produtos]));
  check(linha.instagram === 'Mercadinho.Ze' && linha.endereco_loja === 'Rua das Flores, 120 - Centro' && linha.horario === 'Seg a sáb, 8h às 20h' && linha.texto_cabecalho === 'Entrega grátis acima de R$ 50' && /^data:image\/jpeg/.test(linha.capa) && linha.banners.length === 1 && linha.banners[0].titulo === 'Promoção da semana', 'textos, capa e banner gravados (Instagram sem @)');
  // cliente
  const c1 = await clienteAbre(browser, 'mercadinho-ze'); const c = c1.page; await tid(c, 'loja-nome').waitFor();
  await tid(c, 'loja-capa').locator('img').waitFor({ timeout: 6000 }); await tid(c, 'loja-banner-0').waitFor({ timeout: 6000 });
  check((await c.locator('.lj').evaluate((el) => getComputedStyle(el).getPropertyValue('--lj-cor').trim())) === '#059669', 'cliente vê a cor principal da loja');
  check(/Entrega grátis/.test(await tid(c, 'loja-aviso-topo').innerText()) && /Obrigado/.test(await tid(c, 'loja-rodape-texto').innerText()) && /Rua das Flores/.test(await tid(c, 'loja-rodape-endereco').innerText()), 'cliente vê aviso do topo, rodapé e endereço');
  check((await tid(c, 'loja-rodape-instagram').getAttribute('href')) === 'https://instagram.com/Mercadinho.Ze', 'link do Instagram correto');
  check((await c.locator('header').getAttribute('data-layout')) === 'centralizado' && (await c.locator('[data-testid^="loja-produto-"]').first().getAttribute('data-estilo')) === 'lista', 'cliente vê layout e estilo escolhidos');
  check(/Promoção da semana/.test(await tid(c, 'loja-banner-0').innerText()), 'cliente vê o banner');
  check((await c.evaluate(() => getComputedStyle(document.querySelector('.lj')).backgroundColor)) === 'rgb(255, 248, 225)', 'cliente vê o fundo escolhido');
  await tid(c, 'loja-info-abrir').click(); check(/Seg a sáb/.test(await tid(c, 'loja-info-horario').innerText()) && /Rua das Flores/.test(await tid(c, 'loja-info-endereco').innerText()), 'informações da loja mostram endereço e horário');
  await tid(c, 'loja-fechar-painel').click();
  await c.screenshot({ path: SAIDA + '/aparencia-cliente.png', fullPage: true });
  check(await semRolagem(c), 'cliente: sem rolagem horizontal');
  // carrinho com o tema aplicado
  const idAgua = servidor.linhas('produtos', uid).find((x) => x.dados.nome === 'Água 500ml').id;
  await tid(c, `loja-add-${idAgua}`).click(); await tid(c, 'loja-ver-carrinho').click(); await tid(c, 'loja-continuar').click().catch(() => {});
  check(c.__erros.length === 0 && p.__erros.length === 0, 'nenhum erro de JavaScript (dono e cliente)', JSON.stringify([...c.__erros, ...p.__erros]));
  await browser.close();
  console.log(`\ne2e_loja_aparencia: ${ok} OK, ${falhas} falhas`); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
