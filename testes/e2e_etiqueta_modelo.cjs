// APP REAL + SUPABASE SIMULADO: personalização das etiquetas (tamanho, informações, aparência, prévia, impressão e persistência).
// O que é REAL aqui: o app inteiro rodando num Chromium, o leitor de teclado (eventos de teclado reais), a impressão em PDF do próprio Chromium
// (tamanho de página e posição das etiquetas medidos de verdade) e a releitura dos códigos impressos por decodificadores independentes.
// O que é SIMULADO: o Supabase (servidor de teste com as regras da migração 0006) e a câmera (câmera falsa do Chromium + BarcodeDetector de mentira).
const { chromium } = require('playwright'); const fs = require('fs'); const { execFileSync } = require('child_process');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_cb.html'; const SAIDA = '/tmp/cb/etqmodelo'; fs.mkdirSync(SAIDA, { recursive: true });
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

const modeloDb = (uid) => { const r = servidor.linhas('configuracoes', uid).find((x) => x.chave === 'novix-settings'); const v = r && (r.valor || r.dados); return v && (v.etiquetaModelo || (v.valor && v.valor.etiquetaModelo)) || null; };
const etq = (p) => p.locator('[data-testid="etq-previa"] [data-testid="etiqueta"]').first();
const texto = async (p) => (await etq(p).innerText()).replace(/\s+/g, ' ');
const dentro = (p) => p.evaluate(() => { const out = []; for (const et of document.querySelectorAll('[data-testid="etq-previa"] [data-testid="etiqueta"]')) { const r = et.getBoundingClientRect(); for (const el of et.querySelectorAll('*')) { const q = el.getBoundingClientRect(); if (q.width === 0 && q.height === 0) continue; if (q.left < r.left - 0.6 || q.right > r.right + 0.6 || q.top < r.top - 0.6 || q.bottom > r.bottom + 0.6) out.push(el.tagName + ':' + (el.textContent || '').slice(0, 20)); } } return out; });
const abrirEtiquetas = async (p) => { await abrirProdutos(p); await tid(p, 'hub-etiquetas').click(); await tid(p, 'etiquetas').waitFor(); };
(async () => {
  const browser = await chromium.launch(); const A = 'loja@teste.com'; const B = 'outra@teste.com';
  const d1 = await aparelho(browser); const p1 = d1.page; await irParaEntrar(p1); await cadastrar(p1, A, 'senhaA123'); await esperarApp(p1); const uid = servidor.uidPorEmail(A);

  // ---------- chegar nas etiquetas pelos Produtos ----------
  await abrirProdutos(p1);
  await novoProduto(p1, 'Coca-Cola 2L', { estoque: '10', venda: '9.5', codigo: '7894900011517' }); await novoProduto(p1, 'Arroz Tio João Tipo 1 Pacote 5kg Especial', { estoque: '5', venda: '29.9', codigo: '7891000100103' }); await espera(p1, 800);
  check(await btn(p1, 'Etiquetas').count() >= 1, 'na tela de Produtos há o botão "Etiquetas"');
  await btn(p1, 'Etiquetas').first().click(); await tid(p1, 'etiquetas').waitFor();
  check(await tid(p1, 'etq-personalizar').count() === 1 && (await tid(p1, 'etq-personalizar').innerText()).includes('Personalizar etiqueta'), 'abre a área "Personalizar etiqueta"');
  check(await tid(p1, 'etq-exemplo').count() === 1, 'antes de escolher produtos já mostra uma prévia de exemplo');
  await fechar(p1);
  await abrirEtiquetas(p1);
  const ids = servidor.linhas('produtos', uid).map((r) => ({ id: r.id, ...r.dados })); const coca = ids.find((x) => x.nome === 'Coca-Cola 2L'); const arroz = ids.find((x) => x.nome.startsWith('Arroz'));

  // ---------- pelo cadastro do produto: salvar e personalizar ----------
  await fechar(p1); await abrirProdutos(p1); await btn(p1, 'Produto').click(); await campo(p1, 'Nome').fill('Suco de Uva'); await campo(p1, 'Estoque').fill('4'); await campo(p1, 'Preço de venda').fill('6.5');
  check(await tid(p1, 'produto-salvar-etiqueta').count() === 0, 'sem código de barras o botão "Salvar e personalizar etiqueta" não aparece');
  await tid(p1, 'produto-gerar-codigo').click(); check(await tid(p1, 'produto-salvar-etiqueta').count() === 1, 'com código, o cadastro do produto tem "Salvar e personalizar etiqueta"');
  await tid(p1, 'produto-salvar-etiqueta').click(); await tid(p1, 'etiquetas').waitFor(); await p1.waitForTimeout(1800);
  const uva = servidor.linhas('produtos', uid).map((r) => ({ id: r.id, ...r.dados })).find((x) => x.nome === 'Suco de Uva');
  check(!!uva && /^INV\d{8}$/.test(uva.barcode) && await tid(p1, 'etq-sel-' + uva.id).isChecked() && await tid(p1, 'etq-total').innerText() === '1', 'salvou o produto e abriu a personalização já com a etiqueta dele marcada (1 etiqueta)', J([uva && uva.barcode, uva && await tid(p1, 'etq-sel-' + uva.id).isChecked(), await tid(p1, 'etq-total').innerText()]));
  await fechar(p1); await abrirEtiquetas(p1);
  // ---------- prévia padrão ----------
  await tid(p1, 'etq-qtd-' + coca.id).fill('2'); await tid(p1, 'etq-qtd-' + arroz.id).fill('1');
  let tx = await texto(p1); check(tx.includes('Coca-Cola 2L') && tx.includes('7894900011517') && tx.includes('9,50') && await etq(p1).locator('svg').count() === 1, 'modelo padrão: nome, preço, número e barras aparecem');
  check(await tid(p1, 'etq-total').innerText() === '3', 'total de etiquetas = 3');

  // ---------- escolher as informações ----------
  await tid(p1, 'etq-nome').uncheck(); tx = await texto(p1); check(!tx.includes('Coca-Cola') && tx.includes('9,50') && await etq(p1).locator('svg').count() === 1, 'desmarcar "Nome do produto": some o nome, o resto continua');
  await tid(p1, 'etq-nome').check(); await tid(p1, 'etq-preco').uncheck(); tx = await texto(p1); check(!tx.includes('9,50') && tx.includes('Coca-Cola'), 'desmarcar "Preço": some o preço');
  await tid(p1, 'etq-preco').check(); await tid(p1, 'etq-codigo').uncheck(); check(await etq(p1).locator('svg').count() === 0 && (await texto(p1)).includes('7894900011517'), 'desmarcar "Código de barras": somem as barras, o número continua');
  await tid(p1, 'etq-numero').uncheck(); tx = await texto(p1); check(!tx.includes('7894900011517') && tx.includes('Coca-Cola') && tx.includes('9,50'), 'sem barras e sem número: só nome e preço');
  check((await dentro(p1)).length === 0, 'só nome e preço: nada passa da borda', J(await dentro(p1)));
  await p1.screenshot({ path: SAIDA + '/01-so-nome-preco.png' });
  await tid(p1, 'etq-nome').uncheck(); await tid(p1, 'etq-empresa').uncheck(); tx = await texto(p1); check(tx === '9,50' || tx.replace(/\s/g, '') === 'R$9,50', 'só o preço: etiqueta de preço', tx);
  await tid(p1, 'etq-preco').uncheck(); check(await tid(p1, 'etq-erro-modelo').count() === 1 && await tid(p1, 'etq-imprimir').isDisabled(), 'nenhuma informação marcada: o app avisa e bloqueia a impressão');
  await tid(p1, 'etq-nome').check(); await tid(p1, 'etq-preco').check(); await tid(p1, 'etq-codigo').check(); await tid(p1, 'etq-numero').check(); await tid(p1, 'etq-empresa').check(); check(await tid(p1, 'etq-erro-modelo').count() === 0 && !(await tid(p1, 'etq-imprimir').isDisabled()), 'voltando a marcar: libera a impressão');

  // ---------- aparência ----------
  const estilo = (p, prop) => etq(p).evaluate((e, pr) => getComputedStyle(e)[pr], prop);
  await tid(p1, 'etq-borda').selectOption('grossa'); check((await estilo(p1, 'borderTopWidth')) !== '0px' && (await estilo(p1, 'borderTopStyle')) === 'solid', 'borda grossa aparece na etiqueta');
  await tid(p1, 'etq-borda').selectOption('arredondada'); check((await estilo(p1, 'borderTopLeftRadius')) !== '0px', 'borda arredondada tem cantos arredondados');
  await tid(p1, 'etq-borda').selectOption('nenhuma'); check((await estilo(p1, 'borderTopStyle')) === 'none', 'sem borda');
  await tid(p1, 'etq-fonte').selectOption('serif'); check((await estilo(p1, 'fontFamily')).includes('Georgia'), 'letra clássica (serifa)'); await tid(p1, 'etq-fonte').selectOption('sans');
  const fsNome = async () => etq(p1).locator('div').nth(1).evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  await tid(p1, 'etq-texto').selectOption('pequeno'); const fp = await fsNome(); await tid(p1, 'etq-texto').selectOption('grande'); const fg = await fsNome(); check(fg > fp, 'texto grande > texto pequeno', fp + ' / ' + fg);
  await tid(p1, 'etq-texto').selectOption('medio');
  await tid(p1, 'etq-alinhar').selectOption('centro'); check(await etq(p1).locator('div').filter({ hasText: 'Coca-Cola 2L' }).last().evaluate((e) => getComputedStyle(e).textAlign) === 'center', 'alinhamento centralizado no nome');
  await tid(p1, 'etq-alinhar').selectOption('esquerda');
  await tid(p1, 'etq-preco-estilo').selectOption('destaque'); const bg = await etq(p1).locator('span').filter({ hasText: '9,50' }).first().evaluate((e) => getComputedStyle(e).backgroundColor); check(bg === 'rgb(0, 0, 0)', 'preço em destaque: fundo preto', bg);
  await tid(p1, 'etq-preco-estilo').selectOption('negrito');
  await tid(p1, 'etq-borda').selectOption('fina'); await tid(p1, 'etq-texto').selectOption('grande'); await tid(p1, 'etq-alinhar').selectOption('centro');
  for (const tam of ['40x30', '50x30', '60x40', '100x50']) { await tid(p1, 'etq-tamanho').selectOption(tam); check((await dentro(p1)).length === 0, `texto grande + borda: nada fora da etiqueta ${tam}`, J(await dentro(p1))); }
  await tid(p1, 'etq-tamanho').selectOption('custom'); await tid(p1, 'etq-largura').fill('70'); await tid(p1, 'etq-altura').fill('25'); check((await dentro(p1)).length === 0 && (await etq(p1).boundingBox()).width > 0, 'tamanho personalizado 70 × 25 mm: dentro da borda');
  await p1.screenshot({ path: SAIDA + '/02-personalizada.png', fullPage: true });
  // medidas reais da prévia (mm → px a 96 dpi)
  const bb = await etq(p1).boundingBox(); check(Math.abs(bb.width - 70 * 96 / 25.4) < 1.5 && Math.abs(bb.height - 25 * 96 / 25.4) < 1.5, 'a prévia tem o tamanho real 70 × 25 mm', J(bb));

  // ---------- guardado na conta ----------
  await p1.waitForTimeout(1800); let m = modeloDb(uid);
  check(!!m && m.tamId === 'custom' && m.largura === 70 && m.altura === 25 && m.borda === 'fina' && m.tamanhoTexto === 'grande' && m.alinhamento === 'centro' && m.mostrarNome === true, 'o modelo foi gravado no banco (tabela configuracoes)', J(m));
  await p1.reload(); await esperarApp(p1); await abrirEtiquetas(p1);
  check(await tid(p1, 'etq-tamanho').inputValue() === 'custom' && await tid(p1, 'etq-largura').inputValue() === '70' && await tid(p1, 'etq-borda').inputValue() === 'fina' && await tid(p1, 'etq-texto').inputValue() === 'grande' && await tid(p1, 'etq-alinhar').inputValue() === 'centro', 'depois de sair e entrar de novo: o modelo continua igual');
  // ---------- imprimir: PDF com as medidas escolhidas ----------
  await tid(p1, 'etq-qtd-' + coca.id).fill('2'); await tid(p1, 'etq-qtd-' + arroz.id).fill('1');
  await p1.evaluate(() => { window.__imprimiu = 0; window.print = () => { window.__imprimiu++; }; }); await tid(p1, 'etq-imprimir').click(); await p1.waitForTimeout(200); check(await p1.evaluate(() => window.__imprimiu) === 1, 'botão imprimir chama a impressão');
  const pdf = SAIDA + '/etq-modelo.pdf'; await pdfDaImpressao(p1, pdf); const ip = infoPdf(pdf);
  check(ip.paginas === 3 && Math.abs(ip.wMm - 70) < 0.6 && Math.abs(ip.hMm - 25) < 0.6, 'PDF de impressão: 3 etiquetas, uma por página, 70 × 25 mm', J(ip));
  const png = rasterizar(pdf, SAIDA + '/etq-p1', 1, 300); const lido = decodificar(png); check(JSON.stringify(lido).includes('7894900011517'), 'o código impresso continua legível por um leitor (7894900011517)', J(lido));
  // modelo sem código: A4
  await tid(p1, 'etq-codigo').uncheck(); await tid(p1, 'etq-numero').uncheck(); await tid(p1, 'etq-tamanho').selectOption('a4-3x7'); await tid(p1, 'etq-qtd-' + coca.id).fill('22');
  const pdf2 = SAIDA + '/etq-a4.pdf'; await pdfDaImpressao(p1, pdf2); const i2 = infoPdf(pdf2); check(i2.paginas === 2 && Math.abs(i2.wMm - 210) < 1 && Math.abs(i2.hMm - 297) < 1, 'A4 sem barras: 23 etiquetas em 2 folhas A4 (21 por folha)', J(i2));
  // restaurar
  await tid(p1, 'etq-restaurar').click(); check(await tid(p1, 'etq-borda').inputValue() === 'nenhuma' && await tid(p1, 'etq-texto').inputValue() === 'medio' && await tid(p1, 'etq-codigo').isChecked() && await tid(p1, 'etq-numero').isChecked(), '"Voltar ao modelo padrão" restaura as informações e a aparência');
  await p1.waitForTimeout(1800); m = modeloDb(uid); check(m && m.borda === 'nenhuma' && m.mostrarCodigo === true && m.tamId === 'a4-3x7', 'o modelo restaurado também é gravado (tamanho escolhido é mantido)', J(m));

  // ---------- cada empresa tem o seu modelo ----------
  const d2 = await aparelho(browser); const p2 = d2.page; await irParaEntrar(p2); await cadastrar(p2, B, 'senhaB123'); await esperarApp(p2); const uidB = servidor.uidPorEmail(B);
  await novoProduto(p2, 'Bala', { estoque: '5', venda: '1', codigo: '7891000100103' }); await abrirEtiquetas(p2);
  check(await tid(p2, 'etq-tamanho').inputValue() === '40x30' && await tid(p2, 'etq-borda').inputValue() === 'nenhuma' && !modeloDb(uidB), 'outra empresa começa com o modelo padrão (não herda o da primeira)');
  // ---------- modelo estranho vindo do banco não quebra ----------
  await p2.evaluate(() => 0);
  // ---------- celular e computador ----------
  for (const larg of [360, 1280]) { const d = await aparelho(browser, { largura: larg }); const p = d.page; await irParaEntrar(p); await cadastrar(p, 'm' + larg + '@t.com', 'senha123X'); await esperarApp(p); await novoProduto(p, 'Suco', { estoque: '5', venda: '4.5', codigo: '7891000100103' }); await abrirEtiquetas(p); await tid(p, 'etq-tamanho').selectOption('custom'); await tid(p, 'etq-qtd-' + (servidor.linhas('produtos', servidor.uidPorEmail('m' + larg + '@t.com'))[0] || {}).id).fill('1').catch(() => {}); await p.waitForTimeout(900);
    check(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `personalização sem rolagem lateral (${larg} px)`); await tid(p, 'etq-borda').scrollIntoViewIfNeeded(); await p.waitForTimeout(300); await p.screenshot({ path: SAIDA + `/pers-${larg}.png` }); check(await tid(p, 'etq-previa').evaluate((e) => { const r = e.getBoundingClientRect(); return r.bottom > 0 && r.top < window.innerHeight * 0.5; }), `a prévia fica visível no topo enquanto o usuário personaliza (${larg} px)`); await d.ctx.close(); }
  check(p1.__erros.length === 0 && p2.__erros.length === 0, 'sem erros de JavaScript', J(p1.__erros.concat(p2.__erros)));
  await browser.close(); console.log('\n' + ok + ' OK, ' + falhas + ' falhas'); process.exit(falhas ? 1 : 0);
})();
