// APP REAL + SUPABASE SIMULADO: módulo de códigos de barras, etiquetas e caixa com leitor.
// O que é REAL aqui: o app inteiro rodando num Chromium, o leitor de teclado (eventos de teclado reais), a impressão em PDF do próprio Chromium
// (tamanho de página e posição das etiquetas medidos de verdade) e a releitura dos códigos impressos por decodificadores independentes.
// O que é SIMULADO: o Supabase (servidor de teste com as regras da migração 0006) e a câmera (câmera falsa do Chromium + BarcodeDetector de mentira).
const { chromium } = require('playwright'); const fs = require('fs'); const { execFileSync } = require('child_process');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_cb.html'; const SAIDA = '/tmp/cb/e2e'; fs.mkdirSync(SAIDA, { recursive: true });
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor(); const J = JSON.stringify;
const btn = (p, n) => p.getByRole('button', { name: n, exact: true }); const corpo = (p) => p.locator('body').innerText();
const tid = (p, id) => p.locator(`[data-testid="${id}"]`); const campo = (p, rotulo) => p.locator(`div:has(> label:text-is("${rotulo}")) > input`).first();
const nav = async (p, id) => { await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(450); await p.locator(`[data-nav-id="${id}"]`).first().click(); await p.waitForTimeout(250); };
const espera = (p, ms = 1800) => p.waitForTimeout(ms);
const fechar = async (p) => { while (await p.locator('.inova-modal-fundo').count()) { await p.locator('.inova-modal-fundo').last().click({ position: { x: 3, y: 3 } }); await p.waitForTimeout(250); } };
const FAKE_DETECTOR = () => { window.__lidos = []; window.BarcodeDetector = class { constructor(o) { this.o = o; } static async getSupportedFormats() { return ['ean_13', 'ean_8', 'upc_a', 'code_128']; } async detect() { const c = window.__proximoCodigo; if (!c) return []; window.__proximoCodigo = null; return [{ rawValue: c, format: 'code_128' }]; } }; };
async function aparelho(browser, { largura = 420, camera = false, detector = false, nome = 'a' } = {}) {
  const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: largura, height: 950 }, permissions: camera ? ['camera'] : [] });
  const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.__erros = []; page.on('pageerror', (e) => { page.__erros.push(e.message); if (process.env.DEBUG_E2E) console.log('PAGEERROR', e.message); });
  await page.exposeFunction('__sb', (op, p) => servidor.rpc(op, p)); await page.addInitScript(require('./auxiliar_conta_salva.cjs')); if (detector) await page.addInitScript(FAKE_DETECTOR);
  await page.goto('file://' + HTML); return { ctx, page };
}
const irParaEntrar = async (p) => { await p.getByText('Entrar no INOVA').or(p.getByText('Crie sua conta agora')).first().waitFor(); if (await p.getByText('Crie sua conta agora').count()) { await p.getByRole('button', { name: 'Entrar', exact: true }).first().click(); await p.waitForSelector('text=Entrar no INOVA'); } };
async function cadastrar(p, email, senha) { await p.getByRole('button', { name: 'Cadastrar', exact: true }).click({ timeout: 2500 }).catch(() => {}); await p.getByTestId('cad-nome').fill('Teste da Silva'); await p.getByTestId('cad-loja').fill('Loja do Teste'); await p.getByTestId('auth-email').fill(email); await p.getByTestId('cad-senha').fill(senha); await p.getByTestId('cad-confirmar').fill(senha); await btn(p, 'Criar conta').click(); }
async function esperarApp(p) { await p.locator('.nav-scroll').or(p.getByText('Pular por enquanto')).first().waitFor({ timeout: 9000 }); if (!(await p.locator('.nav-scroll').count())) { await btn(p, 'Pular por enquanto').click(); await p.waitForSelector('.nav-scroll'); } }
// o leitor USB/Bluetooth: digita o código bem rápido (poucos ms entre as teclas) e termina com Enter, SEM nenhum campo em foco
async function leitorFisico(p, codigo) { await p.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur()); for (const ch of codigo) await p.keyboard.type(ch, { delay: 0 }); await p.keyboard.press('Enter'); await p.waitForTimeout(250); }
const dadosProdutos = (uid) => servidor.linhas('produtos', uid).map(r => ({ id: r.id, ...r.dados, _col: { barcode: r.barcode, tipo: r.barcode_type, interno: r.internal_code, etiqueta: r.label_enabled } }));
const abrirProdutos = async (p) => { await nav(p, 'produtos'); await tid(p, 'codigos-hub').waitFor(); };
async function novoProduto(p, nome, { estoque = '10', venda = '5', codigo = '', gerar = false } = {}) {
  await abrirProdutos(p); await btn(p, 'Produto').click(); await campo(p, 'Nome').fill(nome); await campo(p, 'Estoque').fill(estoque); await campo(p, 'Preço de venda').fill(venda);
  if (codigo) await tid(p, 'produto-barcode').fill(codigo); if (gerar) await tid(p, 'produto-gerar-codigo').click();
  await tid(p, 'produto-salvar').click(); await p.waitForTimeout(300);
}
const pdfDaImpressao = async (p, arquivo) => { await p.emulateMedia({ media: 'print' }); await p.pdf({ path: arquivo, preferCSSPageSize: true, printBackground: true }); await p.emulateMedia({ media: 'screen' }); };
const infoPdf = (arq) => { const t = execFileSync('pdfinfo', [arq]).toString(); const pg = Number((t.match(/Pages:\s+(\d+)/) || [])[1]); const m = t.match(/Page size:\s+([\d.]+) x ([\d.]+) pts/); return { paginas: pg, wMm: m ? Number(m[1]) * 25.4 / 72 : 0, hMm: m ? Number(m[2]) * 25.4 / 72 : 0 }; };
const decodificar = (png) => JSON.parse(execFileSync('python3', ['-I', __dirname + '/decodificar_png.py', png]).toString());
const rasterizar = (pdf, base, pagina = 1, dpi = 300) => { execFileSync('pdftoppm', ['-r', String(dpi), '-f', String(pagina), '-l', String(pagina), '-png', '-singlefile', pdf, base]); return base + '.png'; };

(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }); const A = 'loja@teste.com';
  const d1 = await aparelho(browser); const p1 = d1.page; await irParaEntrar(p1); await cadastrar(p1, A, 'senhaA123'); await esperarApp(p1); const uid = servidor.uidPorEmail(A);

  // ============ 1) área dentro de Produtos: 4 opções ============
  await abrirProdutos(p1);
  check((await Promise.all(['escanear', 'gerar', 'etiquetas', 'consultar'].map(a => tid(p1, 'hub-' + a).count()))).every(n => n === 1), 'Produtos tem a área com as 4 opções: Escanear, Gerar código, Imprimir etiquetas, Consultar');
  const tx = await tid(p1, 'codigos-hub').innerText(); check(['Escanear produto', 'Gerar código de barras', 'Imprimir etiquetas', 'Consultar produtos cadastrados'].every(x => tx.includes(x)), 'os 4 botões têm os nomes pedidos');

  // ============ 2) cadastro com código de barras (digitado, de fábrica) ============
  await novoProduto(p1, 'Coca-Cola 2L', { estoque: '10', venda: '9.5', codigo: '7894900011517' }); await espera(p1);
  let ps = dadosProdutos(uid); const coca = ps.find(p => p.nome === 'Coca-Cola 2L');
  check(!!coca && coca.barcode === '7894900011517' && coca.barcodeTipo === 'EAN13', 'produto com EAN-13 de fábrica: o código e o tipo EAN13 são gravados', J(coca));
  check(coca && coca._col.barcode === '7894900011517' && coca._col.tipo === 'EAN13', 'no banco, as colunas barcode e barcode_type foram preenchidas');
  // duplicado bloqueia
  await btn(p1, 'Produto').click(); await campo(p1, 'Nome').fill('Outra Coca'); await tid(p1, 'produto-barcode').fill('7894900011517');
  check((await tid(p1, 'produto-barcode-erro').innerText()).includes('Coca-Cola 2L') && await tid(p1, 'produto-salvar').isDisabled(), 'código repetido na mesma empresa: o app avisa de qual produto é e NÃO deixa salvar');
  // gerar código interno no próprio cadastro
  await tid(p1, 'produto-barcode').fill(''); await tid(p1, 'produto-gerar-codigo').click();
  const gerado = await tid(p1, 'produto-barcode').inputValue();
  check(/^INV\d{8}$/.test(gerado), 'botão "Gerar código de barras" cria um código interno INV + 8 dígitos', gerado);
  check(await tid(p1, 'produto-barras').getAttribute('data-tipo') === 'CODE128', 'e mostra o desenho do código de barras (Code 128)');
  await tid(p1, 'produto-salvar').click(); await espera(p1);
  ps = dadosProdutos(uid); const outra = ps.find(p => p.nome === 'Outra Coca');
  check(outra && outra.codigoInterno === gerado && outra.barcode === gerado && outra.barcodeTipo === 'CODE128' && outra._col.interno === gerado, 'código interno salvo no cadastro e nas colunas internal_code/barcode do banco', J(outra));
  check(!/^(\d{8}|\d{12}|\d{13})$/.test(gerado), 'o código interno NÃO tem formato de EAN/UPC (nunca finge ser código oficial)');
  await novoProduto(p1, 'Água 500ml', { estoque: '3', venda: '3', codigo: '12345670' }); await espera(p1);
  check(dadosProdutos(uid).find(p => p.nome === 'Água 500ml').barcodeTipo === 'EAN8', 'EAN-8 válido é reconhecido como EAN8');

  // ============ 3) ESCANEAR: leitor físico (teclado), sem nenhum campo em foco ============
  await tid(p1, 'hub-escanear').click(); await tid(p1, 'escanear').waitFor();
  await leitorFisico(p1, '7894900011517'); await tid(p1, 'escanear-produto').waitFor();
  check((await tid(p1, 'escanear-nome').innerText()) === 'Coca-Cola 2L', 'leitor USB/Bluetooth (teclado): o produto é encontrado pelo código');
  check((await tid(p1, 'escanear-preco').innerText()).includes('9,50') && (await tid(p1, 'escanear-estoque').innerText()) === '10', 'mostra preço e quantidade disponível');
  await tid(p1, 'escanear-qtd').fill('5'); await tid(p1, 'escanear-confirmar').click(); await tid(p1, 'escanear-ok').waitFor();
  check((await tid(p1, 'escanear-estoque').innerText()) === '15', 'adicionar 5 ao estoque: o saldo na tela vai de 10 para 15');
  await tid(p1, 'escanear-confirmar').click({ timeout: 1000 }).catch(() => {});   // o botão some depois de confirmado
  await espera(p1);
  const movs = servidor.linhas('movimentos_estoque', uid); const entrada = movs.filter(m => m.dados.tipo === 'entrada' && m.dados.produtoId === coca.id);
  check(servidor.linhas('produtos', uid).find(r => r.id === coca.id).dados.estoque === 15 || Number(servidor.linhas('produtos', uid).find(r => r.id === coca.id).dados.estoque) === 15, 'o banco guardou o estoque novo (15)');
  check(entrada.length === 1 && Number(entrada[0].dados.quantidade) === 5 && entrada[0].dados.origem === 'leitor', 'a entrada ficou registrada no histórico (1 linha, +5, origem leitor) — sem duplicar', J(entrada.map(e => e.dados)));
  check(entrada[0] && entrada[0].operacao_id && entrada[0].produto_id === coca.id && Number(entrada[0].dados.saldoAntes) === 10 && Number(entrada[0].dados.saldoDepois) === 15, 'a linha tem operacao_id, produto_id e saldo antes/depois (10 → 15)');
  // não lança duas vezes pelo mesmo clique
  await tid(p1, 'escanear-outra').click(); await tid(p1, 'escanear-qtd').fill('2'); await tid(p1, 'escanear-confirmar').dblclick(); await espera(p1);
  check(Number(await tid(p1, 'escanear-estoque').innerText()) === 17, 'duplo clique em "Adicionar" soma UMA vez só (15 → 17)');
  check(servidor.linhas('movimentos_estoque', uid).filter(m => m.dados.tipo === 'entrada').length === 2, 'e só 2 entradas existem no histórico (as duas operações)');
  // código que não existe → cadastro com o código preenchido
  await leitorFisico(p1, '7891000100103'); await tid(p1, 'escanear-naoachou').waitFor();
  check((await tid(p1, 'escanear-naoachou').innerText()).includes('7891000100103'), 'código desconhecido: aparece "Produto não cadastrado" com o código lido');
  await tid(p1, 'escanear-cadastrar').click(); await tid(p1, 'produto-barcode').waitFor();
  check((await tid(p1, 'produto-barcode').inputValue()) === '7891000100103', 'abre o formulário de novo produto JÁ com o código preenchido');
  await campo(p1, 'Nome').fill('Biscoito Recheado'); await campo(p1, 'Estoque').fill('20'); await campo(p1, 'Preço de venda').fill('4.25'); await tid(p1, 'produto-salvar').click(); await tid(p1, 'escanear').waitFor();
  check(true, 'ao concluir o cadastro, volta para o leitor'); 
  await leitorFisico(p1, '7891000100103'); await tid(p1, 'escanear-produto').waitFor(); check((await tid(p1, 'escanear-nome').innerText()) === 'Biscoito Recheado', 'o produto recém cadastrado já é achado pelo leitor');
  // leitura inválida, e digitação no campo
  await tid(p1, 'captura-campo').fill('AB'); await tid(p1, 'captura-campo').press('Enter'); await tid(p1, 'escanear-invalido').waitFor(); check(true, 'leitura curta/inválida: mostra erro de leitura, sem quebrar');
  await tid(p1, 'captura-campo').fill('12345670'); await tid(p1, 'captura-campo').press('Enter'); await tid(p1, 'escanear-produto').waitFor(); check((await tid(p1, 'escanear-nome').innerText()) === 'Água 500ml', 'digitar o código no campo e Enter também acha o produto (EAN-8)');
  check((await p1.locator('[data-testid="escanear-hist"]').count()) >= 2, 'a lista "Últimas leituras" registra o que foi lido');


  // ============ 4) CÂMERA (câmera falsa do Chromium + BarcodeDetector simulado) e navegador sem detector ============
  await tid(p1, 'captura-campo').waitFor();
  const d2 = await aparelho(browser, { camera: true, detector: true }); const p2 = d2.page; await irParaEntrar(p2); await p2.locator('input[type="email"]').fill(A); await p2.locator('input[type="password"]').fill('senhaA123'); await btn(p2, 'Entrar').last().click(); await esperarApp(p2);
  await abrirProdutos(p2); await tid(p2, 'hub-escanear').click(); await tid(p2, 'captura-camera').click(); await tid(p2, 'captura-video').waitFor();
  await p2.waitForFunction(() => { const v = document.querySelector('[data-testid="captura-video"]'); return v && v.srcObject && v.srcObject.getTracks().length > 0; }, null, { timeout: 8000 });
  check(true, 'câmera: o vídeo abre com a câmera do aparelho (câmera falsa do Chromium) e o scanner fica ligado');
  await espera(p2, 400); const estIni = dadosProdutos(uid).find(p => p.nome === 'Água 500ml').estoque;   // estoque ANTES da leitura pela câmera
  await p2.evaluate(() => { window.__proximoCodigo = '12345670'; }); await tid(p2, 'escanear-produto').waitFor({ timeout: 6000 });
  check((await tid(p2, 'escanear-nome').innerText()) === 'Água 500ml', 'câmera: o código reconhecido (EAN-8) acha o produto sozinho, sem apertar nada');
  await tid(p2, 'escanear-ok').waitFor({ timeout: 4000 }); await espera(p2, 1900);
  check(dadosProdutos(uid).find(p => p.nome === 'Água 500ml').estoque === Number(estIni) + 1, 'câmera: ler o produto já SOMA +1 ao estoque (modo automático) e salva no banco', String(estIni));
  await p2.evaluate(() => { window.__proximoCodigo = '12345670'; }); await p2.waitForTimeout(300); await p2.evaluate(() => { window.__proximoCodigo = '12345670'; }); await p2.waitForTimeout(300);
  await espera(p2, 1600); check(dadosProdutos(uid).find(p => p.nome === 'Água 500ml').estoque === Number(estIni) + 2, 'segurar o produto parado na frente da câmera (leituras seguidas) conta UMA vez só (+1, não +2)');
  await p2.waitForTimeout(1000); await p2.evaluate(() => { window.__proximoCodigo = '12345670'; }); await espera(p2, 1900);
  check(dadosProdutos(uid).find(p => p.nome === 'Água 500ml').estoque === Number(estIni) + 3, 'tirar o produto da frente e ler de novo conta de novo (+1)');
  check((await tid(p2, 'escanear-ok').innerText()).includes('Lido 3 vezes'), 'a tela mostra quantas vezes o produto foi lido agora');
  await tid(p2, 'escanear-auto').uncheck(); await p2.waitForTimeout(1000); await p2.evaluate(() => { window.__proximoCodigo = '12345670'; }); await tid(p2, 'escanear-confirmar').waitFor({ timeout: 4000 }); await espera(p2, 900);
  check(dadosProdutos(uid).find(p => p.nome === 'Água 500ml').estoque === Number(estIni) + 3, 'com o modo automático desligado, ler NÃO soma sozinho: espera a quantidade e o botão Adicionar');
  await tid(p2, 'escanear-auto').check(); await tid(p2, 'captura-camera').click(); check((await tid(p2, 'captura-video').count()) === 0, '"Parar câmera" desliga o vídeo');
  // navegador SEM BarcodeDetector (iPhone/Safari, Firefox, Chrome no computador): agora usa o leitor próprio em JavaScript, sem erro
  const d3 = await aparelho(browser, { camera: true, detector: false }); const p3 = d3.page; await irParaEntrar(p3); await p3.locator('input[type="email"]').fill(A); await p3.locator('input[type="password"]').fill('senhaA123'); await btn(p3, 'Entrar').last().click(); await esperarApp(p3);
  await abrirProdutos(p3); await tid(p3, 'hub-escanear').click(); await tid(p3, 'captura-camera').click(); await tid(p3, 'captura-video').waitFor();
  await p3.waitForFunction(() => { const q = document.querySelector('[data-testid="captura-quadro"]'); return q && q.getAttribute('data-motor') === 'js'; }, null, { timeout: 8000 });
  check((await tid(p3, 'captura-erro').count()) === 0, 'navegador SEM leitor nativo (ex.: iPhone/Safari): a câmera abre normalmente com o leitor próprio em JavaScript, sem mensagem de erro');
  await tid(p3, 'captura-campo').fill('7894900011517'); await tid(p3, 'captura-buscar').click(); await tid(p3, 'escanear-produto').waitFor(); check(true, 'e o campo de digitar continua funcionando nesse navegador');
  const d4 = await aparelho(browser, { camera: false, detector: true }); const p4 = d4.page; await irParaEntrar(p4); await p4.locator('input[type="email"]').fill(A); await p4.locator('input[type="password"]').fill('senhaA123'); await btn(p4, 'Entrar').last().click(); await esperarApp(p4);
  await p4.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' })); });
  await abrirProdutos(p4); await tid(p4, 'hub-escanear').click(); await tid(p4, 'captura-camera').click(); await tid(p4, 'captura-erro').waitFor();
  check((await tid(p4, 'captura-erro').innerText()).includes('bloqueada'), 'permissão da câmera negada: mensagem pedindo para liberar a câmera');
  await d2.ctx.close(); await d3.ctx.close(); await d4.ctx.close();

  // ============ 5) GERAR código de barras (produtos sem código) ============
  await fechar(p1);
  for (const n of ['Arroz 5kg', 'Feijão 1kg', 'Sal 1kg']) await novoProduto(p1, n, { estoque: '8', venda: '7.9' });
  await espera(p1); ps = dadosProdutos(uid); const id = (n) => ps.find(p => p.nome === n).id;
  await tid(p1, 'hub-gerar').click(); await tid(p1, 'gerar').waitFor();
  await tid(p1, 'gerar-btn-' + id('Arroz 5kg')).click(); await tid(p1, 'gerar-recente').waitFor();
  const cArroz = await tid(p1, 'gerar-codigo').innerText();
  check(/^INV\d{8}$/.test(cArroz) && await tid(p1, 'gerar-barras').getAttribute('data-tipo') === 'CODE128', 'Gerar código: cria INV+8 dígitos, mostra o código de barras (Code 128) e o número', cArroz);
  await espera(p1); ps = dadosProdutos(uid);
  check(ps.find(p => p.nome === 'Arroz 5kg').barcode === cArroz && ps.find(p => p.nome === 'Arroz 5kg')._col.interno === cArroz, 'o código foi salvo no cadastro do produto e chegou ao banco');
  check(await tid(p1, 'gerar-imprimir').count() === 1, 'depois de gerar, há o botão "Imprimir etiqueta"');
  await tid(p1, 'gerar-lote').click(); await tid(p1, 'gerar-lote-confirmar').click(); await espera(p1); ps = dadosProdutos(uid);
  const internos = ps.map(p => p.codigoInterno).filter(Boolean);
  check(ps.every(p => p.barcode) && new Set(ps.map(p => p.barcode.toUpperCase())).size === ps.length, 'gerar em lote: TODOS os produtos ficam com código e nenhum código se repete');
  check(internos.length === 4 && new Set(internos).size === 4, 'são 4 códigos internos distintos (Outra Coca, Arroz, Feijão e Sal)', J(internos));
  check(ps.find(p => p.nome === 'Coca-Cola 2L').barcode === '7894900011517' && ps.find(p => p.nome === 'Água 500ml').barcode === '12345670', 'os códigos de fábrica NÃO foram mexidos pelo lote');
  check(servidor.linhas('produtos', uid).length === 7, 'nenhum produto foi duplicado nem apagado (7 no banco)');

  // ============ 6) ETIQUETAS: prévia no tamanho real, PDF com as medidas físicas e releitura dos códigos ============
  await tid(p1, 'aba-etiquetas').click(); await tid(p1, 'etiquetas').waitFor();
  const ID = { coca: id('Coca-Cola 2L'), arroz: id('Arroz 5kg'), agua: id('Água 500ml') }; const cod = (n) => ps.find(p => p.nome === n).barcode;
  await tid(p1, 'etq-qtd-' + ID.coca).fill('1'); await tid(p1, 'etq-qtd-' + ID.arroz).fill('2'); await tid(p1, 'etq-qtd-' + ID.agua).fill('1');
  check((await tid(p1, 'etq-total').innerText()) === '4', 'etiquetas: escolher produtos e quantidades soma o total (1+2+1 = 4)');
  const caixaPrevia = async () => p1.locator('[data-testid="etq-previa"] [data-testid="etiqueta"]').first().boundingBox();
  let bb = await caixaPrevia(); check(Math.abs(bb.width - 40 * 96 / 25.4) < 1.5 && Math.abs(bb.height - 30 * 96 / 25.4) < 1.5, 'prévia 40×30 mm no tamanho real (151×113 px a 96 dpi)', J(bb));
  const dentro = async (sel) => p1.evaluate((s) => { const out = []; for (const et of document.querySelectorAll(s)) { const r = et.getBoundingClientRect(); for (const el of et.querySelectorAll('*')) { const q = el.getBoundingClientRect(); if (q.width === 0 && q.height === 0) continue; if (q.left < r.left - 0.6 || q.right > r.right + 0.6 || q.top < r.top - 0.6 || q.bottom > r.bottom + 0.6) out.push(el.tagName + ':' + (el.textContent || '').slice(0, 20)); if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow === 'hidden' && el.tagName === 'SPAN') out.push('corta:' + el.textContent); } } return out; }, sel);
  const fora = await dentro('[data-testid="etq-previa"] [data-testid="etiqueta"]'); check(fora.length === 0, 'nada da etiqueta 40×30 passa da borda (nome, código, número e preço dentro)', J(fora));
  const textoEtq = await p1.locator('[data-testid="etq-previa"] [data-testid="etiqueta"]').first().innerText(); check(textoEtq.includes('Coca-Cola 2L') && textoEtq.includes('7894900011517') && textoEtq.includes('9,50'), 'a etiqueta mostra nome, número do código e preço de venda');
  check(textoEtq.toUpperCase().includes('LOJA'), 'nome da empresa aparece na etiqueta (vem do cadastro da empresa)');
  await tid(p1, 'etq-empresa').uncheck(); check(!(await p1.locator('[data-testid="etq-previa"] [data-testid="etiqueta"]').first().innerText()).toUpperCase().includes('LOJA'), 'nome da empresa é opcional: dá para desligar'); await tid(p1, 'etq-empresa').check();
  await tid(p1, 'etq-preco').uncheck(); check(!(await p1.locator('[data-testid="etq-previa"] [data-testid="etiqueta"]').first().innerText()).includes('9,50'), 'dá para esconder o preço'); await tid(p1, 'etq-preco').check();
  await p1.screenshot({ path: SAIDA + '/etiquetas-celular.png' });
  // PDF 40x30: 4 páginas, 40x30 mm
  const pdf1 = SAIDA + '/etq-40x30.pdf'; await pdfDaImpressao(p1, pdf1); let ip = infoPdf(pdf1);
  check(ip.paginas === 4 && Math.abs(ip.wMm - 40) < 0.5 && Math.abs(ip.hMm - 30) < 0.5, `impressão 40×30: 4 páginas (uma etiqueta por página) de ${ip.wMm.toFixed(1)}×${ip.hMm.toFixed(1)} mm`, J(ip));
  const lidos = new Set(); const tipos = [];
  for (let pg = 1; pg <= 4; pg++) { const png = rasterizar(pdf1, SAIDA + '/e40-' + pg, pg); const r = decodificar(png); for (const c of r.code128) lidos.add(c); for (const [c, t] of r.ean) { lidos.add(c); tipos.push(t); } }
  check(lidos.has(cod('Arroz 5kg')) && lidos.has('7894900011517'), 'RELEITURA do PDF impresso por decodificadores independentes: o Code 128 (Arroz) e o EAN-13 (Coca-Cola) são lidos e batem com o cadastro', J([...lidos]));
  const bbox = execFileSync('pdftotext', ['-bbox', pdf1, '-']).toString(); const palavras = [...bbox.matchAll(/xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</g)].map(m => ({ x0: +m[1], y0: +m[2], x1: +m[3], y1: +m[4], t: m[5] }));
  const W = 40 * 72 / 25.4, H = 30 * 72 / 25.4; check(palavras.length > 8 && palavras.every(w => w.x0 >= -0.2 && w.y0 >= -0.2 && w.x1 <= W + 0.2 && w.y1 <= H + 0.2), 'no PDF, todas as palavras ficam dentro da página 40×30 (sem corte)', J(palavras.filter(w => w.x1 > W || w.y1 > H)));
  // 50x30
  await tid(p1, 'etq-tamanho').selectOption('50x30'); const pdf2 = SAIDA + '/etq-50x30.pdf'; await pdfDaImpressao(p1, pdf2); ip = infoPdf(pdf2);
  check(ip.paginas === 4 && Math.abs(ip.wMm - 50) < 0.5 && Math.abs(ip.hMm - 30) < 0.5, `impressão 50×30: 4 páginas de ${ip.wMm.toFixed(1)}×${ip.hMm.toFixed(1)} mm`, J(ip));
  const l50 = new Set(); for (let pg = 1; pg <= 4; pg++) { const r = decodificar(rasterizar(pdf2, SAIDA + '/e50-' + pg, pg)); r.code128.forEach(c => l50.add(c)); r.ean.forEach(([c]) => l50.add(c)); }
  check(l50.has(cod('Arroz 5kg')) && l50.has('7894900011517') && l50.has('12345670'), 'releitura do 50×30: Code 128, EAN-13 e EAN-8 lidos corretamente', J([...l50]));
  check((await dentro('[data-testid="etq-previa"] [data-testid="etiqueta"]')).length === 0, 'prévia 50×30 sem nada fora da borda');
  // tamanho personalizado + larguras apertadas
  await tid(p1, 'etq-tamanho').selectOption('custom'); await tid(p1, 'etq-largura').fill('20'); await tid(p1, 'etq-altura').fill('15');
  check(await tid(p1, 'etq-estreita').count() === 1, 'etiqueta pequena demais para o código: o app AVISA que pode não ler (não imprime às cegas)');
  await tid(p1, 'etq-largura').fill('60'); await tid(p1, 'etq-altura').fill('40'); check(await tid(p1, 'etq-estreita').count() === 0, 'tamanho personalizado 60×40: sem aviso');
  // A4 21 por folha, com 25 etiquetas → 2 folhas
  await tid(p1, 'etq-tamanho').selectOption('a4-3x7'); await tid(p1, 'etq-qtd-' + ID.arroz).fill('23'); check((await tid(p1, 'etq-total').innerText()) === '25', 'A4: 23+1+1 = 25 etiquetas');
  const pdf3 = SAIDA + '/etq-a4.pdf'; await pdfDaImpressao(p1, pdf3); ip = infoPdf(pdf3);
  check(ip.paginas === 2 && Math.abs(ip.wMm - 210) < 1 && Math.abs(ip.hMm - 297) < 1, `folha A4 com 21 por folha: 25 etiquetas viram 2 folhas A4 (${ip.paginas} páginas, ${ip.wMm.toFixed(0)}×${ip.hMm.toFixed(0)} mm)`, J(ip));
  const rA = decodificar(rasterizar(pdf3, SAIDA + '/a4-1', 1)); check(rA.code128.includes(cod('Arroz 5kg')) || rA.ean.length > 0, 'a folha A4 impressa tem códigos legíveis');
  await p1.screenshot({ path: SAIDA + '/etiquetas-a4-celular.png' });
  check(await tid(p1, 'etq-limite').count() === 0, 'sem aviso de limite abaixo de 1000');
  await tid(p1, 'etq-qtd-' + ID.arroz).fill('1200'); check(await tid(p1, 'etq-limite').count() === 1 && await tid(p1, 'etq-imprimir').isDisabled(), 'acima de 1000 etiquetas: avisa e bloqueia o botão imprimir (protege contra travar o aparelho)');
  await tid(p1, 'etq-qtd-' + ID.arroz).fill('2');
  // botão Imprimir chama a impressão do navegador
  await p1.evaluate(() => { window.__imprimiu = 0; window.print = () => { window.__imprimiu++; }; }); await tid(p1, 'etq-imprimir').click(); await p1.waitForTimeout(200);
  check(await p1.evaluate(() => window.__imprimiu) === 1, '"Imprimir" abre a impressão do navegador (window.print) uma vez');
  const semPortal = await p1.evaluate(() => getComputedStyle(document.getElementById('inova-impressao')).display); check(semPortal === 'none', 'na tela, a área de impressão fica escondida (só aparece ao imprimir)');

  // ============ 7) CONSULTAR ============
  await tid(p1, 'aba-consultar').click(); await tid(p1, 'consultar').waitFor();
  check((await p1.locator('[data-testid^="consultar-linha-"]').count()) === 7, 'consultar: lista os 7 produtos');
  await tid(p1, 'consultar-busca').fill('7894900011517'); check((await p1.locator('[data-testid^="consultar-linha-"]').count()) === 1, 'busca pelo número do código acha o produto');
  await tid(p1, 'consultar-busca').fill('arroz'); check((await p1.locator('[data-testid^="consultar-linha-"]').count()) === 1, 'busca por nome');
  await tid(p1, 'consultar-busca').fill(''); await tid(p1, 'consultar-filtro-sem').click(); check((await p1.locator('[data-testid^="consultar-linha-"]').count()) === 0, 'filtro "Sem código": nenhum (todos já têm)');
  await tid(p1, 'consultar-filtro-todos').click(); await tid(p1, 'consultar-hist-' + ID.coca).click();
  check((await p1.locator('[data-testid="consultar-mov"]').count()) >= 2 && (await tid(p1, 'consultar-historico-' + ID.coca).innerText()).includes('+5'), 'histórico do produto mostra as entradas (+5 e +2) com origem e saldo');

  // ============ 8) CAIXA COM LEITOR ============
  await fechar(p1); await nav(p1, 'clientes'); await p1.locator('button:has([data-icon="Plus"])').first().click(); await campo(p1, 'Nome').fill('João Silva'); await campo(p1, 'Telefone').fill('21999990000'); await btn(p1, 'Salvar cliente').click(); await p1.waitForTimeout(300);
  await nav(p1, 'dashboard'); await tid(p1, 'abrir-caixa-leitor').click(); await tid(p1, 'caixa').waitFor();
  const estoqueBanco = (nome) => Number(servidor.linhas('produtos', uid).map(r => r.dados).find(d => d.nome === nome).estoque);
  const e0 = { coca: estoqueBanco('Coca-Cola 2L'), bisc: estoqueBanco('Biscoito Recheado'), agua: estoqueBanco('Água 500ml') };
  await leitorFisico(p1, '7894900011517'); await tid(p1, 'caixa-linha-' + ID.coca).waitFor(); check((await tid(p1, 'caixa-qtd-' + ID.coca).inputValue()) === '1', 'caixa: ler o código coloca o produto no carrinho (qtd 1)');
  await leitorFisico(p1, '7894900011517'); check((await tid(p1, 'caixa-qtd-' + ID.coca).inputValue()) === '2', 'ler o MESMO produto de novo aumenta a quantidade (2)');
  check((await tid(p1, 'caixa-sub-' + ID.coca).innerText()).includes('19,00') && (await tid(p1, 'caixa-total').innerText()).includes('19,00'), 'descrição/preço/quantidade e total automático (2 × 9,50 = 19,00)');
  const bisc = id('Biscoito Recheado'); await leitorFisico(p1, '7891000100103'); check((await tid(p1, 'caixa-total').innerText()).includes('23,25'), 'segundo produto: total soma sozinho (19,00 + 4,25 = 23,25)');
  await tid(p1, 'caixa-mais-' + ID.coca).click(); check((await tid(p1, 'caixa-total').innerText()).includes('32,75'), 'botão + altera a quantidade e o total (3 Coca + 1 Biscoito = 32,75)');
  await tid(p1, 'caixa-qtd-' + bisc).fill('2'); check((await tid(p1, 'caixa-total').innerText()).includes('37,00'), 'digitar a quantidade também recalcula (28,50 + 8,50 = 37,00)');
  await leitorFisico(p1, '0000000000009'); check((await tid(p1, 'caixa-msg').innerText()).includes('não cadastrado'), 'código que não existe: avisa "não cadastrado" e não mexe no carrinho');
  for (let i = 0; i < 4; i++) await leitorFisico(p1, '12345670'); check((await tid(p1, 'caixa-msg').innerText()).includes('Estoque insuficiente'), 'tentar vender mais do que tem em estoque: bloqueia com aviso (nunca fica negativo)');
  await tid(p1, 'caixa-remover-' + ID.agua).click(); check((await tid(p1, 'caixa-total').innerText()).includes('37,00') && await tid(p1, 'caixa-linha-' + ID.agua).count() === 0, 'remover um item do carrinho');
  await espera(p1);
  check(estoqueBanco('Coca-Cola 2L') === e0.coca && estoqueBanco('Biscoito Recheado') === e0.bisc && servidor.linhas('vendas', uid).length === 0, 'ANTES de confirmar: o estoque não mudou e nenhuma venda foi gravada');
  await p1.screenshot({ path: SAIDA + '/caixa-carrinho-celular.png' });
  await tid(p1, 'caixa-forma').selectOption('Fiado'); check(await tid(p1, 'caixa-finalizar').isDisabled(), 'fiado sem escolher cliente: "Finalizar" fica bloqueado');
  await tid(p1, 'caixa-forma').selectOption('Dinheiro'); await tid(p1, 'caixa-desconto').fill('2'); check((await tid(p1, 'caixa-total').innerText()).includes('35,00'), 'desconto de R$ 2,00: total 35,00');
  await tid(p1, 'caixa-finalizar').click(); await tid(p1, 'caixa-confirmacao').waitFor(); await espera(p1, 1200);
  check(estoqueBanco('Coca-Cola 2L') === e0.coca && servidor.linhas('vendas', uid).length === 0, 'na tela de confirmação o estoque ainda NÃO baixou');
  await tid(p1, 'caixa-voltar').click(); check(await tid(p1, 'caixa-finalizar').count() === 1, 'dá para voltar e ajustar sem perder o carrinho');
  await tid(p1, 'caixa-finalizar').click(); await tid(p1, 'caixa-confirmar').dblclick(); await espera(p1);   // duplo clique de propósito: o segundo toque não pode vender de novo
  check(estoqueBanco('Coca-Cola 2L') === e0.coca - 3 && estoqueBanco('Biscoito Recheado') === e0.bisc - 2 && estoqueBanco('Água 500ml') === e0.agua, 'só DEPOIS de confirmar o estoque baixa (Coca −3, Biscoito −2, Água intacta) e só uma vez apesar do duplo clique');
  const vendas = servidor.linhas('vendas', uid).map(r => r.dados); const sai = servidor.linhas('movimentos_estoque', uid).filter(m => m.dados.tipo === 'saida');
  check(vendas.length === 2 && vendas.every(v => v.origem === 'caixa-leitor' && v.formaPagamento === 'Dinheiro') && new Set(vendas.map(v => v.operacaoId)).size === 1, 'no banco: 1 venda por produto (2 linhas), mesma operação, forma Dinheiro', J(vendas));
  check(Math.abs(vendas.reduce((a, v) => a + v.valorTotal, 0) - 35) < 0.001, 'o desconto foi rateado e os totais gravados somam exatamente 35,00');
  check(sai.length === 2 && sai.every(m => m.dados.origem === 'venda' && m.operacao_id) && sai.some(m => Number(m.dados.saldoDepois) === e0.coca - 3), 'histórico: 2 saídas (origem venda) com saldo antes/depois');
  if (await tid(p1, 'caixa-nova').count()) await tid(p1, 'caixa-nova').click(); else if (!(await tid(p1, 'caixa').count())) { await tid(p1, 'abrir-caixa-leitor').click(); } await tid(p1, 'caixa').waitFor(); await leitorFisico(p1, '7894900011517'); await tid(p1, 'caixa-forma').selectOption('Fiado'); await tid(p1, 'caixa-cliente').selectOption({ label: 'João Silva' });
  await tid(p1, 'caixa-finalizar').click(); await tid(p1, 'caixa-confirmar').click(); await tid(p1, 'caixa-ok').waitFor(); check((await tid(p1, 'caixa-ok-total').innerText()).includes('9,50'), 'venda registrada: tela de sucesso com o total (R$ 9,50)'); await espera(p1);
  const fiado = servidor.linhas('vendas', uid).map(r => r.dados).filter(v => v.formaPagamento === 'Fiado'); check(fiado.length === 1 && !!fiado[0].clienteId, 'venda fiada fica ligada ao cliente (vira dívida dele)', J(fiado));
  await p1.screenshot({ path: SAIDA + '/caixa-celular.png' });
  await fechar(p1);

  // ============ 9) segurança: outra empresa ============
  const dB = await aparelho(browser); const pB = dB.page; await irParaEntrar(pB); await cadastrar(pB, 'outra@loja.com', 'senhaB456'); await esperarApp(pB); const uidB = servidor.uidPorEmail('outra@loja.com');
  await novoProduto(pB, 'Produto do B', { estoque: '4', venda: '2', codigo: '7894900011517' }); await espera(pB);   // MESMO código de fábrica que a empresa A usa: tem que poder (cada empresa tem os seus)
  check(servidor.linhas('produtos', uidB).length === 1 && servidor.linhas('produtos', uidB)[0].dados.barcode === '7894900011517', 'a outra empresa pode usar o mesmo código de fábrica (o código é único POR empresa, não no banco todo)');
  await tid(pB, 'hub-escanear').click(); await leitorFisico(pB, '7894900011517'); await tid(pB, 'escanear-produto').waitFor(); check((await tid(pB, 'escanear-nome').innerText()) === 'Produto do B', 'a leitura da outra empresa acha só o produto DELA (não o da Coca-Cola da empresa A)');
  await leitorFisico(pB, '12345670'); await tid(pB, 'escanear-naoachou').waitFor(); check(true, 'e não enxerga nenhum produto da empresa A');
  // o banco recusa duplicata mesmo que o app seja burlado
  const tok = [...servidor.S.sessoes.entries()].find(([, u]) => u === uid)[0];
  const r = servidor.rpc('db', { token: tok, req: { op: 'upsert', tabela: 'produtos', rows: [{ id: 'x-dup', dados: { nome: 'Burla', barcode: '7894900011517', barcodeTipo: 'EAN13' } }] } }); const rr = await r;
  check(rr.error && rr.error.code === '23505', 'mesmo burlando o app, o banco recusa código repetido na mesma empresa (23505)', J(rr));
  await dB.ctx.close();

  // ============ 10) celular: sem rolagem horizontal em nenhuma tela ============
  const semRolagem = async (p, nome) => check(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${nome}: sem rolagem horizontal no celular (420 px)`);
  await abrirProdutos(p1); await semRolagem(p1, 'Produtos com a área de códigos'); await p1.screenshot({ path: SAIDA + '/produtos-celular.png' });
  for (const a of ['escanear', 'gerar', 'etiquetas', 'consultar']) { await tid(p1, 'hub-' + a).click(); await p1.waitForTimeout(250); await semRolagem(p1, 'tela ' + a); await p1.screenshot({ path: SAIDA + '/' + a + '-celular.png' }); await fechar(p1); }
  // ============ 11) computador (tela larga) ============
  const dD = await aparelho(browser, { largura: 1280 }); const pD = dD.page; await irParaEntrar(pD); await pD.locator('input[type="email"]').fill(A); await pD.locator('input[type="password"]').fill('senhaA123'); await btn(pD, 'Entrar').last().click(); await esperarApp(pD);
  await abrirProdutos(pD); await pD.screenshot({ path: SAIDA + '/produtos-desktop.png' }); await tid(pD, 'hub-etiquetas').click(); await tid(pD, 'etq-todos').click(); await pD.screenshot({ path: SAIDA + '/etiquetas-desktop.png' });
  check(await pD.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'computador (1280 px): sem rolagem horizontal'); check((await tid(pD, 'etq-total').innerText()) === '7', 'no computador: "Selecionar todos" marca os 7 produtos com 1 etiqueta cada (7 etiquetas)');
  const erros = [...p1.__erros, ...p2.__erros, ...p3.__erros, ...p4.__erros, ...pB.__erros, ...pD.__erros]; check(erros.length === 0, 'nenhum erro de JavaScript na página', erros.join(' | '));
  await browser.close(); console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error('ERRO NO TESTE', e); process.exit(1); });
