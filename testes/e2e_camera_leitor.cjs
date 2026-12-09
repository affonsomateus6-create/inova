



const { chromium } = require('playwright'); const fs = require('fs'); const { execFileSync } = require('child_process');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_cam.html'; const SAIDA = '/tmp/cb/e2e_cam'; fs.mkdirSync(SAIDA, { recursive: true });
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

// APP REAL + CÂMERA FALSA COM IMAGEM DE VERDADE: o Chromium recebe um vídeo (Y4M) de um produto com código de barras como se fosse a câmera do celular.
// SEM BarcodeDetector (como iPhone/Safari): quem lê é o decodificador próprio em JavaScript, em cima dos quadros reais do getUserMedia.
// SIMULADO: o Supabase e a câmera (um arquivo de vídeo no lugar da câmera). NÃO TESTADO AQUI: a câmera física de um celular de verdade.
const { bitsEan13 } = require('./codigoBarrasNode.cjs');
function escreverY4M(arquivo, codigo, { W = 640, H = 480, modulo = 3, quadros = 12, desfoque = true } = {}) {
  const bits = bitsEan13(codigo); const larg = bits.length * modulo; const x0 = Math.round((W - larg) / 2); const yTop = Math.round(H * 0.3), yBot = Math.round(H * 0.7);
  const hdr = Buffer.from(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420jpeg\n`); const partes = [hdr];
  for (let q = 0; q < quadros; q++) {
    const Y = Buffer.alloc(W * H, 232); const dy = (q % 3) - 1;   // balanço de 1 px para não ser uma imagem parada perfeita
    for (let y = yTop + dy; y < yBot + dy; y++) for (let i = 0; i < bits.length; i++) if (bits[i] === '1') for (let m = 0; m < modulo; m++) Y[y * W + x0 + i * modulo + m] = 22;
    if (desfoque) for (let y = 0; y < H; y++) { const lin = Buffer.from(Y.subarray(y * W, (y + 1) * W)); for (let x = 1; x < W - 1; x++) Y[y * W + x] = (lin[x - 1] + 2 * lin[x] + lin[x + 1]) >> 2; }
    partes.push(Buffer.from('FRAME\n'), Y, Buffer.alloc(W * H / 4, 128), Buffer.alloc(W * H / 4, 128));
  }
  fs.writeFileSync(arquivo, Buffer.concat(partes));
}
const lancar = (video) => chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-video-capture=' + video] });
const entrarNoApp = async (browser, A, opts = {}) => { const d = await aparelho(browser, { camera: true, detector: false, ...opts }); await irParaEntrar(d.page); await d.page.locator('input[type="email"]').fill(A); await d.page.locator('input[type="password"]').fill('senhaA123'); await btn(d.page, 'Entrar').last().click(); await esperarApp(d.page); return d; };

(async () => {
  const A = 'loja@teste.com'; const COCA = '7894900011517'; const OUTRO = '4006381333931';
  fs.mkdirSync(SAIDA, { recursive: true }); escreverY4M(SAIDA + '/coca.y4m', COCA); escreverY4M(SAIDA + '/outro.y4m', OUTRO);
  // --- cadastro da conta e dos produtos (câmera sem imagem útil aqui: usa o vídeo da Coca) ---
  const browser = await lancar(SAIDA + '/coca.y4m');
  const d1 = await aparelho(browser); const p1 = d1.page; await irParaEntrar(p1); await cadastrar(p1, A, 'senhaA123'); await esperarApp(p1); const uid = servidor.uidPorEmail(A);
  await novoProduto(p1, 'Coca-Cola 2L', { estoque: '10', venda: '9.5', codigo: COCA }); await novoProduto(p1, 'Água 500ml', { estoque: '3', venda: '3', codigo: '12345670' }); await espera(p1);
  const est = (n) => Number(dadosProdutos(uid).find(p => p.nome === n).estoque);
  check(est('Coca-Cola 2L') === 10, 'preparação: Coca-Cola 2L com 10 no estoque e o código de fábrica EAN-13');

  // ============ 1) ESCANEAR (estoque) com a câmera: o código de fábrica é reconhecido e soma +1, sem etiqueta nova ============
  await abrirProdutos(p1); await tid(p1, 'hub-escanear').click(); await tid(p1, 'captura-camera').click(); await tid(p1, 'captura-video').waitFor();
  await p1.waitForFunction(() => { const q = document.querySelector('[data-testid="captura-quadro"]'); return q && q.getAttribute('data-motor') === 'js'; }, null, { timeout: 8000 });
  check(true, 'sem BarcodeDetector: o leitor próprio em JavaScript assume (data-motor=js)');
  await tid(p1, 'escanear-nome').waitFor({ timeout: 12000 }); check((await tid(p1, 'escanear-nome').innerText()) === 'Coca-Cola 2L', 'a câmera reconheceu o código impresso no vídeo e abriu o produto certo (Coca-Cola 2L)');
  await espera(p1, 2200); check(est('Coca-Cola 2L') === 11, 'o produto ficou PARADO na frente da câmera por vários segundos e foi somado UMA vez só (10 → 11)', String(est('Coca-Cola 2L')));
  check((await tid(p1, 'escanear-ok').innerText()).includes('Entrada registrada: +1'), 'a tela confirma "Entrada registrada: +1"');
  await p1.screenshot({ path: SAIDA + '/escanear-camera.png' });
  await fechar(p1);

  // ============ 2) VENDER escaneando: cada leitura entra no carrinho, o total aparece no topo ============
  await abrirProdutos(p1); await tid(p1, 'hub-vender').click(); await tid(p1, 'caixa').waitFor(); await tid(p1, 'captura-video').waitFor();
  await tid(p1, 'caixa-linha-' + dadosProdutos(uid).find(p => p.nome === 'Coca-Cola 2L').id).waitFor({ timeout: 12000 });
  check(true, 'Vender escaneando: a câmera abre sozinha e a Coca-Cola entra no carrinho ao ser lida');
  await espera(p1, 2000); const cocaId = dadosProdutos(uid).find(p => p.nome === 'Coca-Cola 2L').id;
  check((await p1.locator(`[data-testid="caixa-qtd-${cocaId}"]`).inputValue()) === '1', 'parada na frente da câmera, ela entra no carrinho UMA vez só (quantidade 1)');
  check((await tid(p1, 'caixa-total-topo').innerText()).replace(/\s/g, '').includes('9,50'), 'o total aparece fixo no topo: R$ 9,50');
  await p1.evaluate(() => document.querySelector('[data-testid="caixa-topo"]').scrollIntoView());
  await tid(p1, 'caixa-mais-' + cocaId).click(); await tid(p1, 'caixa-mais-' + cocaId).click();
  check((await tid(p1, 'caixa-total-topo').innerText()).replace(/\s/g, '').includes('28,50'), 'somando mais 2 (3 × 9,50): o total vira R$ 28,50');
  await tid(p1, 'caixa-forma').selectOption('Dinheiro'); await tid(p1, 'caixa-finalizar').click(); await tid(p1, 'caixa-confirmar').click(); await tid(p1, 'caixa-ok').waitFor(); await espera(p1, 1900);
  check(est('Coca-Cola 2L') === 8, 'ao finalizar a venda, o estoque baixa de verdade (11 − 3 = 8)', String(est('Coca-Cola 2L')));
  check((await tid(p1, 'caixa-ok-total').innerText()).replace(/\s/g, '').includes('28,50'), 'a venda registrada mostra o valor final R$ 28,50');
  // Pix sem servidor de cobrança configurado: NÃO pode chamar localhost nem servidor nenhum; sem chave Pix cadastrada, orienta a cadastrar
  const chamadas = []; p1.on('request', (r) => { if (/localhost:300\d|\/pix\/(cobranca|status)/.test(r.url())) chamadas.push(r.url()); });
  await tid(p1, 'caixa-nova').click(); await tid(p1, 'captura-campo').fill(COCA); await tid(p1, 'captura-campo').press('Enter'); await tid(p1, 'caixa-topo').waitFor();
  await tid(p1, 'caixa-forma').selectOption('Pix'); await tid(p1, 'caixa-finalizar').click(); await tid(p1, 'caixa-confirmar').click(); await espera(p1, 1500);
  check(chamadas.length === 0, 'pagar no Pix: o app NÃO tenta nenhum servidor (nem localhost:3001) quando não há servidor configurado', J(chamadas));
  check((await p1.locator('body').innerText()).includes('Cadastre sua chave Pix em Ajustes'), 'sem chave Pix cadastrada: a tela orienta a cadastrar a chave em Ajustes');
  await fechar(p1);
  // celular estreito: sem rolagem horizontal na tela de vender com a câmera
  const dS = await entrarNoApp(browser, A, { largura: 360 }); const pS = dS.page; await abrirProdutos(pS); await tid(pS, 'hub-vender').click(); await tid(pS, 'captura-video').waitFor(); await tid(pS, 'caixa-topo').waitFor({ timeout: 12000 });
  const largos = await pS.evaluate(() => [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > window.innerWidth + 1 && e.getBoundingClientRect().width > 0).slice(0, 6).map(e => e.tagName + '[' + (e.getAttribute('data-testid') || '') + '] ' + Math.round(e.getBoundingClientRect().right)));
  check(await pS.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'celular de 360 px: tela de vender com a câmera aberta sem rolagem horizontal', J(largos)); await pS.screenshot({ path: SAIDA + '/vender-360.png' });
  await fechar(pS); await pS.waitForTimeout(300);
  check(await pS.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'celular de 360 px: a lista de produtos (por trás) também não rola para o lado');
  await d1.ctx.close(); await dS.ctx.close(); await browser.close();

  // ============ 3) CADASTRO DE PRODUTO: escanear o código de fábrica preenche o campo ============
  const browser2 = await lancar(SAIDA + '/outro.y4m'); const dB = await entrarNoApp(browser2, A); const pB = dB.page;
  await abrirProdutos(pB); await btn(pB, 'Produto').click(); await campo(pB, 'Nome').fill('Caneta Stabilo');
  await tid(pB, 'produto-escanear').click(); await tid(pB, 'captura-video').waitFor();
  await p_esperarValor(pB);
  async function p_esperarValor(p) { await p.waitForFunction(() => document.querySelector('[data-testid="produto-barcode"]').value === '4006381333931', null, { timeout: 12000 }); }
  check((await tid(pB, 'produto-barcode').inputValue()) === OUTRO, 'cadastro: escanear com a câmera preenche o código de fábrica (4006381333931) sem digitar');
  check((await tid(pB, 'captura-video').count()) === 0, 'depois de ler, a câmera fecha sozinha');
  check(await tid(pB, 'produto-barras').count() === 1, 'e o código de barras do produto aparece desenhado abaixo do campo');
  await pB.screenshot({ path: SAIDA + '/cadastro-escanear.png' });
  const erros = [...p1.__erros, ...pS.__erros, ...pB.__erros]; check(erros.length === 0, 'nenhum erro de JavaScript na página', erros.join(' | '));
  await browser2.close(); console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error('ERRO NO TESTE', e); process.exit(1); });
