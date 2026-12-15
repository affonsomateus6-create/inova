// APP REAL + SUPABASE SIMULADO: (A) Boletos no Cofre: digitar, foto, câmera (vídeo de verdade no lugar da câmera), ordem por ano > mês > dia, filtros, pagar, Contas a pagar,
// outro aparelho; (B) Produto: subcategoria, marca, localização, unidade, busca e filtros; (C) imagem do produto com fundo branco (foto, foto inteira, fundo bagunçado, ilustrada).
// SIMULADO: o servidor Supabase e a câmera (um arquivo de vídeo Y4M). NÃO TESTADO AQUI: a câmera física de um celular, boleto impresso/amassado e foto real de produto.
const { chromium } = require('playwright'); const fs = require('fs'); const { deflateSync } = require('zlib');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_bol.html'; const SAIDA = process.env.FOTOS_BOLETOS || '/tmp/cb/e2e_bol'; fs.mkdirSync(SAIDA, { recursive: true });
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor();
const btn = (p, n) => p.getByRole('button', { name: n, exact: true }); const corpo = (p) => p.locator('body').innerText();
const tid = (p, id) => p.locator(`[data-testid="${id}"]`); const campo = (p, rotulo) => p.locator(`div:has(> label:text-is("${rotulo}")) > input`).first();
const nav = async (p, id) => { await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(450); await p.locator(`[data-nav-id="${id}"]`).first().click(); await p.waitForTimeout(300); };
const espera = (p, ms = 1500) => p.waitForTimeout(ms);
const irParaEntrar = async (p) => { await p.getByText('Entrar no INOVA').or(p.getByText('Crie sua conta agora')).first().waitFor(); if (await p.getByText('Crie sua conta agora').count()) { await p.getByRole('button', { name: 'Entrar', exact: true }).first().click(); await p.waitForSelector('text=Entrar no INOVA'); } };
async function cadastrar(p, email, senha) { await p.getByRole('button', { name: 'Cadastrar', exact: true }).click({ timeout: 2500 }).catch(() => {}); await p.getByTestId('cad-nome').fill('Teste da Silva'); await p.getByTestId('cad-loja').fill('Loja do Teste'); await p.getByTestId('auth-email').fill(email); await p.getByTestId('cad-senha').fill(senha); await p.getByTestId('cad-confirmar').fill(senha); await btn(p, 'Criar conta').click(); }
async function esperarApp(p) { await p.locator('.nav-scroll').or(p.getByText('Pular por enquanto')).first().waitFor({ timeout: 9000 }); if (!(await p.locator('.nav-scroll').count())) { await btn(p, 'Pular por enquanto').click(); await p.waitForSelector('.nav-scroll'); } }
async function aparelho(browser, { largura = 420, camera = false } = {}) {
  const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: largura, height: 950 }, permissions: camera ? ['camera'] : [] });
  const page = await ctx.newPage(); page.setDefaultTimeout(9000); page.__erros = []; page.on('pageerror', (e) => { page.__erros.push(e.message); if (process.env.DEBUG_E2E) console.log('PAGEERROR', e.message); });
  await page.exposeFunction('__sb', (op, p) => servidor.rpc(op, p)); await page.addInitScript(require('./auxiliar_conta_salva.cjs')); await page.goto('file://' + HTML); return { ctx, page };
}
const semRolagem = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

// ---------- imagens de teste ----------
const crcT = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = (b) => { let r = 0xffffffff; for (const x of b) r = crcT[(r ^ x) & 255] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; };
const chunk = (tp, d) => { const b = Buffer.concat([Buffer.from(tp), d]); const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(b)); return Buffer.concat([l, b, c]); };
function pngRGB(arq, W, H, pixel) { const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2; const raw = Buffer.alloc((W * 3 + 1) * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * (W * 3 + 1) + 1 + x * 3; const [r, g, b] = pixel(x, y); raw[i] = r; raw[i + 1] = g; raw[i + 2] = b; } fs.writeFileSync(arq, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])); }
const PAT = ['00110', '10001', '01001', '11000', '00101', '10100', '01100', '00011', '10010', '01010'];
function bitsItf(dig) { const el = []; const E = (bar, largo) => el.push([bar, largo ? 3 : 1]); E(1, 0); E(0, 0); E(1, 0); E(0, 0); for (let i = 0; i < dig.length; i += 2) { const a = PAT[dig[i]], b = PAT[dig[i + 1]]; for (let k = 0; k < 5; k++) { E(1, a[k] === '1'); E(0, b[k] === '1'); } } E(1, 1); E(0, 0); E(1, 0); return el.map(([bar, n]) => (bar ? '1' : '0').repeat(n)).join(''); }
// "folha" com texto-ruído em volta e o código de barras do boleto no meio
function pixelsFolha(W, H, dig, mod) { const bits = bitsItf(dig); const larg = bits.length * mod; const x0 = Math.round((W - larg) / 2), y0 = Math.round(H * 0.42), y1 = Math.round(H * 0.58); return (x, y) => { let v = 238; if (y >= y0 && y < y1 && x >= x0 && x < x0 + larg && bits[Math.floor((x - x0) / mod)] === '1') v = 25; else if (y > H * 0.2 && y < H * 0.26 && x > W * 0.1 && x < W * 0.7 && ((x * 7 + y) % 11 < 4)) v = 90; return [v, v, v]; }; }
function escreverY4M(arq, dig, { W = 1280, H = 720, mod = 2, quadros = 14 } = {}) {
  const bits = bitsItf(dig); const larg = bits.length * mod; const x0 = (W - larg) / 2; const hdr = Buffer.from(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420jpeg\n`); const partes = [hdr];
  for (let q = 0; q < quadros; q++) { const Y = Buffer.alloc(W * H, 235); const dy = (q % 3) - 1; for (let y = Math.round(H * 0.38) + dy; y < Math.round(H * 0.62) + dy; y++) for (let x = 0; x < W; x++) { const i = Math.floor((x - x0) / mod); if (x >= x0 && i < bits.length && bits[i] === '1') Y[y * W + x] = 24; }
    for (let y = 0; y < H; y++) { const lin = Buffer.from(Y.subarray(y * W, (y + 1) * W)); for (let x = 1; x < W - 1; x++) Y[y * W + x] = (lin[x - 1] + 2 * lin[x] + lin[x + 1]) >> 2; } partes.push(Buffer.from('FRAME\n'), Y, Buffer.alloc(W * H / 4, 128), Buffer.alloc(W * H / 4, 128)); }
  fs.writeFileSync(arq, Buffer.concat(partes));
}
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const emDias = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return iso(d); };
const dataBr = (s) => s.split('-').reverse().join('/');
const brlN = (n) => 'R$ ' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const norm = (s) => String(s).replace(/\s/g, ' ');
const cor = (p, sel, x, y) => p.evaluate(({ sel, x, y }) => { const im = document.querySelector(sel); const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext('2d'); g.drawImage(im, 0, 0); const px = (xx, yy) => Array.from(g.getImageData(Math.round(xx * (c.width - 1)), Math.round(yy * (c.height - 1)), 1, 1).data.slice(0, 3)); return { canto1: px(0.03, 0.03), canto2: px(0.97, 0.97), canto3: px(0.03, 0.97), interno: px(0.1, 0.1), centro: px(x, y), w: c.width, h: c.height }; }, { sel, x, y });
const branco = (c) => c.every((v) => v >= 245);

(async () => {
  const B = await import('../src/boleto.js');
  const hoje = emDias(0);
  const mk = (o) => B.formatarLinha(B.barrasBancoParaLinha(B.montarBarrasBanco({ banco: o.banco, fator: B.dataParaFator(o.venc), valor: o.valor, livre: o.livre })));
  const L = {
    b1: mk({ banco: '341', venc: emDias(11), valor: 1234.56, livre: '1111122222333334444455555' }), b2: mk({ banco: '001', venc: emDias(26), valor: 300, livre: '2222233333444445555566666' }),
    b3: mk({ banco: '237', venc: emDias(47), valor: 80, livre: '3333344444555556666677777' }), b4: mk({ banco: '104', venc: emDias(-4), valor: 150, livre: '4444455555666667777788888' }),
    b6: B.montarBarrasBanco({ banco: '756', fator: B.dataParaFator(emDias(2)), valor: 59.9, livre: '6666677777888889999900000' }), b7: B.montarBarrasBanco({ banco: '033', fator: B.dataParaFator(emDias(5)), valor: 75, livre: '7777788888999990000011111' }),
  };
  const conv = B.formatarLinha(B.barrasConvenioParaLinha(B.montarBarrasConvenio({ segmento: '3', tipoValor: '6', valor: 187.43, resto: '99887766554433221100' })));
  const erradoDV = L.b1.replace(/(\d)(?=\s\d{14}$)/, (m) => String((Number(m) + 1) % 10));   // dígito verificador geral trocado
  pngRGB(SAIDA + '/boleto-foto.png', 1600, 1000, pixelsFolha(1600, 1000, L.b6, 3));
  escreverY4M(SAIDA + '/boleto-camera.y4m', L.b7);
  pngRGB(SAIDA + '/produto-liso.png', 360, 360, (x, y) => ((x - 180) ** 2 + (y - 190) ** 2 < 90 * 90 ? [200 + (x % 5), 30, 40] : [205 + (y % 4), 205, 200]));   // bola vermelha em fundo cinza
  pngRGB(SAIDA + '/produto-bagunca.png', 360, 360, (x, y) => [(x * 37 + y * 11) % 256, (x * 5 + y * 91) % 256, (x * x + y) % 256]);

  const browser = await chromium.launch();
  const A = 'bol@teste.com'; const d1 = await aparelho(browser); const p = d1.page; await irParaEntrar(p); await cadastrar(p, A, 'senhaA123'); await esperarApp(p); const uid = servidor.uidPorEmail(A);
  const linhas = (t) => servidor.linhas(t, uid).map((r) => ({ id: r.id, ...r.dados }));

  // ===================== A) BOLETOS =====================
  await nav(p, 'cofre'); await tid(p, 'cofre-aba-boletos').click(); await tid(p, 'boletos').waitFor();
  check(await tid(p, 'cofre').isHidden(), 'aba Boletos aberta (o cofre de documentos fica escondido, não perdido)');
  check((await corpo(p)).includes('Nenhum boleto ainda'), 'sem boletos: mensagem de vazio com o caminho');
  async function novoBoleto(linha, { desc = '', forn = '', prod = '', valor = null, venc = null } = {}) {
    await tid(p, 'boleto-novo-abrir').click(); await tid(p, 'boleto-linha').fill(linha); await tid(p, 'boleto-lido').waitFor();
    if (valor !== null) await tid(p, 'boleto-valor').fill(valor); if (venc !== null) await tid(p, 'boleto-venc').fill(venc);
    if (desc) await tid(p, 'boleto-descricao').fill(desc); if (forn) await tid(p, 'boleto-fornecedor').fill(forn); if (prod) await tid(p, 'boleto-produtos').fill(prod);
    await tid(p, 'boleto-salvar').click(); await p.waitForTimeout(500);
  }
  // código errado: avisa e não deixa guardar
  await tid(p, 'boleto-novo-abrir').click(); await tid(p, 'boleto-linha').fill(erradoDV); await tid(p, 'boleto-leitura-erro').waitFor();
  check((await tid(p, 'boleto-leitura-erro').innerText()).includes('verificador'), 'dígito errado: a tela explica que o dígito verificador não confere');
  check((await tid(p, 'boleto-salvar').count()) === 0, 'dígito errado: não aparece o botão de guardar');
  await tid(p, 'boleto-linha').fill('1234'); check((await corpo(p)).includes('Continue digitando'), 'poucos dígitos: pede para continuar digitando (sem gritar erro)');
  await tid(p, 'boleto-linha').fill(L.b1);
  check(norm(await tid(p, 'boleto-lido-valor').innerText()) === brlN(1234.56), 'boleto de banco lido: valor R$ 1.234,56 vem do código');
  check((await tid(p, 'boleto-lido-venc').innerText()) === dataBr(emDias(11)), 'boleto de banco lido: vencimento vem do código (fator de vencimento)');
  check((await tid(p, 'boleto-lido-banco').innerText()).includes('Itaú'), 'boleto de banco lido: banco 341 = Itaú');
  check((await tid(p, 'boleto-valor').inputValue()) === '1234,56' && (await tid(p, 'boleto-venc').inputValue()) === emDias(11), 'valor e vencimento já vêm preenchidos (e podem ser corrigidos)');
  await p.screenshot({ path: SAIDA + '/01-novo-boleto-lido.png' });
  await tid(p, 'boleto-descricao').fill('Bebidas NF 1234'); await tid(p, 'boleto-fornecedor').fill('Ambev'); await tid(p, 'boleto-produtos').fill('Coca-Cola 2L x50'); await tid(p, 'boleto-salvar').click(); await p.waitForTimeout(500);
  check((await tid(p, 'boleto-item').count()) === 1, 'boleto guardado e aparece na lista');
  // o mesmo boleto digitado sem pontos nem espaços: avisa que já existe
  await tid(p, 'boleto-novo-abrir').click(); await tid(p, 'boleto-linha').fill(L.b1.replace(/[ .]/g, '')); await tid(p, 'boleto-duplicado').waitFor();
  check((await tid(p, 'boleto-duplicado').count()) === 1 && (await tid(p, 'boleto-salvar').count()) === 0, 'o mesmo boleto de novo (mesmo digitado sem pontos): avisa que já existe e não duplica');
  await p.locator('.inova-modal-fundo').last().click({ position: { x: 3, y: 3 } }); await p.waitForTimeout(300);
  await novoBoleto(L.b2, { desc: 'Mercearia', forn: 'Atacado Sul' }); await novoBoleto(L.b3, { desc: 'Embalagens' }); await novoBoleto(L.b4, { desc: 'Atrasado', forn: 'Ambev' });
  // conta de consumo (48 dígitos): não traz vencimento
  await tid(p, 'boleto-novo-abrir').click(); await tid(p, 'boleto-linha').fill(conv); await tid(p, 'boleto-lido').waitFor();
  check((await tid(p, 'boleto-lido-banco').innerText()).includes('Energia'), 'conta de consumo (48 dígitos): segmento "Energia elétrica e gás"');
  check(norm(await tid(p, 'boleto-lido-valor').innerText()) === brlN(187.43) && (await tid(p, 'boleto-lido-venc').innerText()).includes('não vem'), 'conta de consumo: valor lido; vencimento "não vem no código"');
  await tid(p, 'boleto-descricao').fill('Luz da loja'); await tid(p, 'boleto-salvar').click(); await p.waitForTimeout(500);
  check((await tid(p, 'boleto-item').count()) === 5, '5 boletos cadastrados (digitados)');

  // ordem e agrupamento: ano > mês > dia
  const ordem = async () => p.locator('[data-testid="boleto-item"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-venc')));
  const esperadaDatas = [emDias(-4), emDias(11), emDias(26), emDias(47), ''];
  check(JSON.stringify(await ordem()) === JSON.stringify(esperadaDatas), 'lista em ordem de vencimento (do mais antigo ao mais novo) e "sem vencimento" por último', JSON.stringify(await ordem()));
  const anos = await p.locator('[data-testid^="boleto-ano-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')));
  const anoDe = (d) => d.slice(0, 4); const anosEsperados = [...new Set(esperadaDatas.filter(Boolean).map(anoDe))].map((a) => 'boleto-ano-' + a).concat('boleto-ano-sem');
  check(JSON.stringify(anos) === JSON.stringify(anosEsperados), 'agrupado por ano (e "sem vencimento" no fim): ' + anos.join(','), JSON.stringify(anos));
  const meses = [...new Set(esperadaDatas.filter(Boolean).map((d) => d.slice(0, 7)))]; for (const m of meses) check((await tid(p, 'boleto-mes-' + m).count()) === 1, 'bloco do mês ' + m + ' existe');
  for (const d of esperadaDatas.filter(Boolean)) check((await tid(p, 'boleto-dia-' + d).count()) === 1, 'bloco do dia ' + d + ' existe');
  const somaMes = (m) => [[emDias(-4), 150], [emDias(11), 1234.56], [emDias(26), 300], [emDias(47), 80]].filter(([d]) => d.startsWith(m)).reduce((a, [, v]) => a + v, 0);
  check(norm(await tid(p, 'boleto-mes-total-' + emDias(11).slice(0, 7)).innerText()).includes(brlN(somaMes(emDias(11).slice(0, 7)))), 'total do mês soma os boletos daquele mês');
  check(norm(await tid(p, 'boleto-res-aberto').innerText()).includes(brlN(1234.56 + 300 + 80 + 150 + 187.43)), 'resumo "Em aberto" = soma de todos os não pagos');
  check(norm(await tid(p, 'boleto-res-vencido').innerText()).includes(brlN(150)), 'resumo "Vencidos" = só o boleto atrasado (R$ 150,00)');
  const sit = (id) => p.locator(`[data-testid="boleto-item"][data-venc="${id}"] [data-testid="boleto-situacao"]`).innerText();
  check((await sit(emDias(-4))).includes('Vencido há 4'), 'boleto atrasado: "Vencido há 4 dia(s)"'); check((await sit(emDias(11))).includes('Vence em 11'), 'boleto futuro: "Vence em 11 dia(s)"');
  check((await sit('')).includes('Sem vencimento'), 'conta de consumo sem data: "Sem vencimento"');
  check((await tid(p, 'cofre-aba-boletos-vencidos').innerText()) === '1', 'a aba Boletos mostra a bolinha vermelha com 1 vencido');
  check(await semRolagem(p), 'sem rolagem horizontal na tela de boletos (420 px)');
  await p.screenshot({ path: SAIDA + '/02-lista-por-data.png', fullPage: true });

  // persistência na conta (banco simulado)
  await espera(p, 1800); check(linhas('boletos').length === 5, 'os 5 boletos estão na tabela boletos da conta', String(linhas('boletos').length));
  check(linhas('boletos').every((b) => b.barras.length === 44 && b.status === 'aberto'), 'cada boleto guarda o código de 44 dígitos e o status "aberto"');

  // foto do boleto
  await tid(p, 'boleto-novo-abrir').click(); await tid(p, 'boleto-foto').setInputFiles(SAIDA + '/boleto-foto.png'); await tid(p, 'boleto-lido').waitFor({ timeout: 15000 });
  check((await tid(p, 'boleto-lido-banco').innerText()).includes('Sicoob') && norm(await tid(p, 'boleto-lido-valor').innerText()) === brlN(59.9), 'FOTO: o código de barras da foto foi lido (Sicoob, R$ 59,90)');
  await tid(p, 'boleto-descricao').fill('Lido da foto'); await tid(p, 'boleto-salvar').click(); await p.waitForTimeout(500);
  check((await tid(p, 'boleto-item').count()) === 6, 'boleto lido por foto foi guardado');
  await tid(p, 'boleto-novo-abrir').click(); pngRGB(SAIDA + '/foto-sem-codigo.png', 800, 600, () => [230, 230, 230]); await tid(p, 'boleto-foto').setInputFiles(SAIDA + '/foto-sem-codigo.png'); await tid(p, 'boleto-foto-erro').waitFor({ timeout: 15000 });
  check((await tid(p, 'boleto-foto-erro').innerText()).includes('Não consegui ler'), 'FOTO sem código: mensagem clara com dica (não inventa leitura)');
  await p.locator('.inova-modal-fundo').last().click({ position: { x: 3, y: 3 } }); await p.waitForTimeout(300);

  // filtros e busca
  await tid(p, 'boleto-filtro-vencidos').click(); check((await tid(p, 'boleto-item').count()) === 1, 'filtro "Vencidos": 1 boleto');
  await tid(p, 'boleto-filtro-semana').click(); check((await tid(p, 'boleto-item').count()) === 1, 'filtro "Vencem em 7 dias": só o da foto (+2 dias)');
  await tid(p, 'boleto-filtro-abertos').click(); await tid(p, 'boleto-busca').fill('ambev'); check((await tid(p, 'boleto-item').count()) === 2, 'busca por fornecedor "ambev": 2 boletos'); await tid(p, 'boleto-busca').fill('coca'); check((await tid(p, 'boleto-item').count()) === 1, 'busca por produto "coca": 1 boleto');
  await tid(p, 'boleto-busca').fill('1234,56'); check((await tid(p, 'boleto-item').count()) === 1, 'busca por valor "1234,56": 1 boleto'); await tid(p, 'boleto-busca').fill('xyzxyz'); check((await tid(p, 'boleto-vazio').count()) === 1, 'busca sem resultado: mensagem'); await tid(p, 'boleto-busca').fill('');
  await tid(p, 'boleto-ordem').click(); const desc = await ordem(); check(desc[0] === emDias(47) && desc[desc.length - 1] === '', 'ordem invertida: mais novos primeiro (sem data continua por último)', JSON.stringify(desc)); await tid(p, 'boleto-ordem').click();

  // pagar
  const itemDe = (v) => p.locator(`[data-testid="boleto-item"][data-venc="${v}"]`);
  await itemDe(emDias(-4)).getByTestId('boleto-pagar').click(); await tid(p, 'boleto-pg-data').fill(emDias(1)); await tid(p, 'boleto-pg-confirmar').click();
  check((await corpo(p)).includes('não pode ser no futuro'), 'pagar com data futura: recusa com mensagem'); await tid(p, 'boleto-pg-data').fill(hoje); await tid(p, 'boleto-pg-valor').fill('155,40'); await tid(p, 'boleto-pg-confirmar').click(); await p.waitForTimeout(500);
  await tid(p, 'boleto-filtro-todos').click();
  check((await itemDe(emDias(-4)).getAttribute('data-situacao')) === 'pago', 'boleto pago: situação "pago"'); check(norm(await itemDe(emDias(-4)).getByTestId('boleto-valor-item').innerText()) === brlN(155.4), 'boleto pago mostra o valor efetivamente pago (com juros: R$ 155,40)');
  check((await tid(p, 'boleto-res-vencido').innerText()).includes('0 boleto'), 'o boleto pago sai dos "vencidos"'); check((await tid(p, 'cofre-aba-boletos-vencidos').count()) === 0, 'a bolinha vermelha da aba some');
  await tid(p, 'boleto-filtro-pagos').click(); check((await tid(p, 'boleto-item').count()) === 1, 'filtro "Pagos": 1 boleto'); await tid(p, 'boleto-filtro-abertos').click(); check((await itemDe(emDias(-4)).count()) === 0, 'filtro "Em aberto" esconde o pago');
  await tid(p, 'boleto-filtro-todos').click(); await itemDe(emDias(-4)).getByTestId('boleto-reabrir').click(); await p.waitForTimeout(300); check((await itemDe(emDias(-4)).getAttribute('data-situacao')) === 'vencido', 'reabrir: volta a "vencido"');

  // Contas a pagar: lança uma vez, baixa junto com o boleto
  await itemDe(emDias(11)).getByTestId('boleto-lancar').click(); await p.waitForTimeout(400);
  check((await itemDe(emDias(11)).getByTestId('boleto-lancado').count()) === 1 && (await itemDe(emDias(11)).getByTestId('boleto-lancar').count()) === 0, 'lançado em Contas a pagar: aparece o selo e o botão some (não duplica)');
  await espera(p, 1500); const contas = linhas('contas_pagar'); check(contas.length === 1 && contas[0].valor === 1234.56 && contas[0].vencimento === emDias(11) && contas[0].origem && contas[0].origem.tipo === 'boleto' && contas[0].fornecedorNome === 'Ambev', 'a conta criada tem valor, vencimento, fornecedor e a origem "boleto"', JSON.stringify(contas));
  await nav(p, 'contas'); await p.getByRole('button', { name: 'A pagar', exact: true }).click(); await espera(p, 600); check((await corpo(p)).includes('Boleto — Bebidas NF 1234'), 'a conta aparece em Contas a pagar > A pagar com o nome do boleto'); await nav(p, 'cofre');
  check((await tid(p, 'boletos').isVisible()), 'ao voltar para o Cofre, a aba Boletos continua aberta');
  await itemDe(emDias(11)).getByTestId('boleto-pagar').click(); await tid(p, 'boleto-pg-confirmar').click(); await espera(p, 1800);
  const c2 = linhas('contas_pagar')[0]; check(c2.pagoEm === hoje && c2.valorPago === 1234.56, 'pagar o boleto também baixa a conta em Contas a pagar (mesma data e valor)', JSON.stringify(c2));
  // editar
  await itemDe(emDias(26)).getByTestId('boleto-editar').click(); await tid(p, 'boleto-ed-descricao').fill('Mercearia (corrigido)'); await tid(p, 'boleto-ed-valor').fill('310,10'); await tid(p, 'boleto-ed-salvar').click(); await p.waitForTimeout(500);
  check((await itemDe(emDias(26)).innerText()).includes('Mercearia (corrigido)') && norm(await itemDe(emDias(26)).getByTestId('boleto-valor-item').innerText()) === brlN(310.1), 'editar: descrição e valor atualizados');
  // excluir
  await itemDe(emDias(47)).getByTestId('boleto-excluir').click(); await p.locator('.inova-modal').getByRole('button', { name: 'Excluir', exact: true }).click(); await p.waitForTimeout(600); check((await tid(p, 'boleto-item').count()) === 4, 'excluir (com confirmação): sobram 4 na lista "Em aberto"', String(await tid(p, 'boleto-item').count()));
  // recarregar: tudo continua
  await espera(p, 1800); await p.reload(); await esperarApp(p); await nav(p, 'cofre'); await tid(p, 'cofre-aba-boletos').click(); await tid(p, 'boletos').waitFor(); await p.waitForTimeout(800);
  await tid(p, 'boleto-filtro-todos').click(); check((await tid(p, 'boleto-item').count()) === 5, 'depois de recarregar a página os boletos continuam lá (o filtro volta para "Em aberto", o pago fica escondido)');
  check(JSON.stringify(await ordem()) === JSON.stringify([emDias(-4), emDias(2), emDias(11), emDias(26), '']) , 'e continuam em ordem de vencimento', JSON.stringify(await ordem()));

  // ===================== B) CÂMERA (vídeo no lugar da câmera), em outro aparelho =====================
  const bCam = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-video-capture=' + SAIDA + '/boleto-camera.y4m'] });
  const d2 = await aparelho(bCam, { camera: true }); const q = d2.page; await irParaEntrar(q); await q.locator('input[type="email"]').fill(A); await q.locator('input[type="password"]').fill('senhaA123'); await btn(q, 'Entrar').last().click(); await esperarApp(q); await q.waitForTimeout(1500);
  await nav(q, 'cofre'); await tid(q, 'cofre-aba-boletos').waitFor({ timeout: 15000 }); await tid(q, 'cofre-aba-boletos').click(); await tid(q, 'boletos').waitFor(); await q.waitForTimeout(1200); await tid(q, 'boleto-filtro-todos').click();
  check((await tid(q, 'boleto-item').count()) === 5, 'OUTRO APARELHO: os mesmos 5 boletos aparecem na conta');
  await tid(q, 'boleto-novo-abrir').click(); await tid(q, 'boleto-abrir-camera').click(); await tid(q, 'captura-video').waitFor();
  check(await q.evaluate(() => !('BarcodeDetector' in window)), 'sem BarcodeDetector neste navegador: quem lê é o leitor próprio em JavaScript (como no iPhone/Safari)');
  await tid(q, 'boleto-lido').waitFor({ timeout: 20000 }).catch(async (e) => { console.log('DEBUG camera: status=', await q.locator('[data-testid="captura-status"]').innerText().catch(() => '?'), 'erro=', await q.locator('[data-testid="captura-erro"]').innerText().catch(() => '-')); await q.screenshot({ path: SAIDA + '/debug-camera.png' }); throw e; });
  check((await tid(q, 'boleto-lido-banco').innerText()).includes('Santander') && norm(await tid(q, 'boleto-lido-valor').innerText()) === brlN(75), 'CÂMERA: o código de barras do vídeo foi lido (Santander, R$ 75,00)');
  check((await tid(q, 'boleto-lido-venc').innerText()) === dataBr(emDias(5)), 'CÂMERA: vencimento do boleto lido corretamente'); check((await q.locator('[data-testid="captura-video"]').count()) === 0, 'a câmera é desligada depois da leitura');
  await q.screenshot({ path: SAIDA + '/03-camera-leu.png' }); await tid(q, 'boleto-descricao').fill('Lido pela câmera'); await tid(q, 'boleto-salvar').click(); await q.waitForTimeout(500);
  check((await tid(q, 'boleto-item').count()) === 6, 'boleto lido pela câmera foi guardado'); check(q.__erros.length === 0 && p.__erros.length === 0, 'nenhum erro de JavaScript na página', q.__erros.concat(p.__erros).join(' | '));
  await d2.ctx.close(); await bCam.close();

  // ===================== C) PRODUTO: campos novos, busca e filtros =====================
  await nav(p, 'produtos'); await tid(p, 'prod-visao').getByRole('button', { name: 'Produtos', exact: true }).click(); await p.waitForTimeout(300);
  async function novoProd({ nome, estoque, custo, venda, cat, sub, marca, local, unidade }) {
    await btn(p, 'Produto').click(); await campo(p, 'Nome').fill(nome); await tid(p, 'produto-categoria').fill(cat); await tid(p, 'produto-subcategoria').fill(sub); await tid(p, 'produto-marca').fill(marca); await tid(p, 'produto-localizacao').fill(local);
    await tid(p, 'produto-unidade').selectOption(unidade); await campo(p, 'Estoque').fill(String(estoque)); await campo(p, 'Preço de custo').fill(String(custo)); await campo(p, 'Preço de venda').fill(String(venda)); return;
  }
  await btn(p, 'Produto').click(); await campo(p, 'Nome').fill('Produto Antigo'); await campo(p, 'Estoque').fill('3'); await campo(p, 'Preço de venda').fill('2'); await tid(p, 'produto-salvar').click(); await p.waitForTimeout(400);
  await novoProd({ nome: 'Arroz Tipo 1', estoque: 2.5, custo: 3, venda: 5, cat: 'Mercearia', sub: 'Grãos', marca: 'Camil', local: 'Depósito', unidade: 'kg' });
  check((await tid(p, 'produto-lucro').innerText()).includes('2,00') && (await tid(p, 'produto-margem').innerText()) === '40%', 'no formulário: lucro por unidade R$ 2,00 e margem 40%');
  await p.screenshot({ path: SAIDA + '/04-produto-form.png' }); await tid(p, 'produto-salvar').click(); await p.waitForTimeout(500);
  await novoProd({ nome: 'Coca-Cola 2L', estoque: 40, custo: 6, venda: 9.9, cat: 'Bebidas', sub: 'Refrigerante', marca: 'Coca-Cola', local: 'Corredor 1 - Prateleira A', unidade: 'un' }); await tid(p, 'produto-salvar').click(); await p.waitForTimeout(500);
  await novoProd({ nome: 'Guaraná 2L', estoque: 12, custo: 5, venda: 8, cat: 'Bebidas', sub: 'Refrigerante', marca: 'Antarctica', local: 'Corredor 1 - Prateleira A', unidade: 'un' }); await tid(p, 'produto-salvar').click(); await p.waitForTimeout(500);
  await espera(p, 1500); const prods = linhas('produtos'); const ar = prods.find((x) => x.nome === 'Arroz Tipo 1');
  check(ar && ar.subcategoria === 'Grãos' && ar.marca === 'Camil' && ar.localizacao === 'Depósito' && ar.unidade === 'kg' && ar.estoque === 2.5 && ar.valorCompra === 3 && ar.valorVenda === 5 && ar.categoria === 'Mercearia', 'o produto guarda categoria, subcategoria, marca, localização, unidade, estoque, custo e venda', JSON.stringify(ar));
  const velho = prods.find((x) => x.nome === 'Produto Antigo'); check(velho && velho.estoque === 3, 'produto cadastrado sem os campos novos continua normal');
  const linhaDe = (n) => p.locator('div:has(> div > div:text-is("' + n + '"))').first();
  const txtLista = async () => norm(await p.evaluate(() => { const o = [...document.querySelectorAll('[data-testid="estoque-graficos"], [data-testid="grafico-mais-vendidos"]')]; const d = o.map((e) => e.style.display); o.forEach((e) => { e.style.display = 'none'; }); const t = document.body.innerText; o.forEach((e, i) => { e.style.display = d[i]; }); return t; }));   // texto da tela SEM os cartões de resumo (que repetem nomes de produtos)
  let t = await txtLista(); check(t.includes('Mercearia › Grãos') && t.includes('Camil') && t.includes('Local: Depósito') && t.includes('2,5 kg em estoque') && t.includes('Custo R$ 3,00'), 'a lista mostra categoria › subcategoria, marca, local, "2,5 kg em estoque" e o custo');
  check(t.includes('40 un em estoque') && t.includes('3 un em estoque'), 'unidade "un" aparece nos produtos (inclusive no antigo, sem unidade guardada)');
  await tid(p, 'produto-busca').fill('refrigerante'); check((await txtLista()).includes('Guaraná 2L') && !(await txtLista()).includes('Arroz Tipo 1'), 'busca por SUBCATEGORIA acha os refrigerantes e esconde o resto');
  await tid(p, 'produto-busca').fill('camil'); t = await txtLista(); check(t.includes('Arroz Tipo 1') && !t.includes('Guaraná 2L'), 'busca por MARCA'); await tid(p, 'produto-busca').fill('prateleira a'); t = await txtLista(); check(t.includes('Coca-Cola 2L') && t.includes('Guaraná 2L') && !t.includes('Arroz Tipo 1'), 'busca por LOCALIZAÇÃO'); await tid(p, 'produto-busca').fill('');
  await tid(p, 'produto-filtro-marca').selectOption('Antarctica'); t = await txtLista(); check(t.includes('Guaraná 2L') && !t.includes('Coca-Cola 2L'), 'filtro por marca'); await tid(p, 'produto-filtro-limpar').click();
  await tid(p, 'produto-filtro-categoria').selectOption('Bebidas'); await tid(p, 'produto-filtro-local').selectOption('Corredor 1 - Prateleira A'); t = await txtLista(); check(t.includes('Coca-Cola 2L') && !t.includes('Arroz Tipo 1') && !t.includes('Produto Antigo'), 'filtros combinados: categoria + local'); await tid(p, 'produto-filtro-limpar').click();
  await tid(p, 'produto-filtro-local').selectOption('__sem__'); t = await txtLista(); check(t.includes('Produto Antigo') && !t.includes('Arroz Tipo 1'), 'filtro "(sem informação)" acha o produto sem localização'); await tid(p, 'produto-filtro-limpar').click();
  check(await semRolagem(p), 'sem rolagem horizontal na lista de produtos (420 px)'); await p.screenshot({ path: SAIDA + '/05-lista-produtos.png', fullPage: true });

  // ===================== D) IMAGEM DO PRODUTO COM FUNDO BRANCO =====================
  await btn(p, 'Produto').click(); await campo(p, 'Nome').fill('Bola Vermelha 1un');
  check((await tid(p, 'produto-ilustrar').count()) === 0 && (await tid(p, 'produto-foto-preview').count()) === 0, 'o aplicativo NÃO cria imagem sozinho: sem foto, fica o ícone padrão (a pessoa coloca a própria foto)');
  await tid(p, 'produto-foto-input').setInputFiles(SAIDA + '/produto-liso.png'); await tid(p, 'produto-foto-info').waitFor({ timeout: 12000 }); await p.waitForSelector('[data-testid="produto-foto-preview"]');
  check((await tid(p, 'produto-foto-info').getAttribute('data-modo')) === 'recortada', 'FOTO com fundo liso: o aplicativo removeu o fundo (modo "recortada")');
  let c = await cor(p, '[data-testid="produto-foto-preview"]', 0.5, 0.5); check(c.w === 480 && c.h === 480, 'imagem final quadrada 480x480', c.w + 'x' + c.h);
  check(branco(c.canto1) && branco(c.canto2) && branco(c.canto3), 'os cantos da imagem final são BRANCOS', JSON.stringify(c)); check(c.centro[0] > 150 && c.centro[1] < 90 && c.centro[2] < 90, 'o centro continua vermelho (produto preservado)', JSON.stringify(c.centro));
  await p.screenshot({ path: SAIDA + '/06-foto-fundo-branco.png' });
  await tid(p, 'produto-modo-original').click(); await p.waitForFunction(() => document.querySelector('[data-testid="produto-foto-info"]')?.getAttribute('data-motivo') === 'original'); c = await cor(p, '[data-testid="produto-foto-preview"]', 0.5, 0.5);
  check(c.centro[0] > 150 && c.centro[1] < 90 && c.interno[0] < 235 && c.interno[0] > 150 && branco(c.canto1), '"Foto inteira": mantém a foto com o fundo original (cinza dentro da foto, borda branca do quadrado)', JSON.stringify(c));
  await tid(p, 'produto-modo-fundo').click(); await tid(p, 'produto-forca-forte').click(); await p.waitForFunction(() => document.querySelector('[data-testid="produto-foto-info"]')?.getAttribute('data-modo') === 'recortada'); check(true, 'trocar a força refaz a imagem sem pedir a foto de novo');
  await tid(p, 'produto-foto-input').setInputFiles(SAIDA + '/produto-bagunca.png'); await p.waitForFunction(() => document.querySelector('[data-testid="produto-foto-info"]')?.getAttribute('data-motivo') === 'fundo_complexo', null, { timeout: 12000 });
  check((await tid(p, 'produto-foto-info').innerText()).includes('fundo da foto é variado'), 'FOTO com fundo bagunçado: o aplicativo AVISA que não deu para separar e mantém a foto inteira (não entrega recorte estragado)');
  await p.screenshot({ path: SAIDA + '/07-fundo-bagunca-aviso.png' });
  await tid(p, 'produto-foto-remover').click(); check((await tid(p, 'produto-foto-preview').count()) === 0, 'remover foto limpa a imagem');
  await p.waitForTimeout(400); check((await tid(p, 'produto-foto-preview').count()) === 0, 'sem foto: nenhuma imagem é inventada pelo aplicativo');
  await tid(p, 'produto-foto-input').setInputFiles(SAIDA + '/produto-liso.png'); await tid(p, 'produto-foto-preview').waitFor({ timeout: 12000 }); await p.waitForFunction(() => document.querySelector('[data-testid="produto-foto-info"]')?.getAttribute('data-modo') === 'recortada', null, { timeout: 12000 });
  await p.screenshot({ path: SAIDA + '/08-foto-colocada-pela-pessoa.png' }); await tid(p, 'produto-salvar').click(); await espera(p, 1500);
  const bola = linhas('produtos').find((x) => x.nome === 'Bola Vermelha 1un'); check(bola && /^data:image\/jpeg;base64,/.test(bola.foto) && bola.foto.length < 120000, 'a imagem é guardada no produto (JPEG pequeno: ' + (bola ? Math.round(bola.foto.length / 1024) : 0) + ' KB)');
  check((await tid(p, 'produto-miniatura').count()) >= 1, 'a miniatura aparece na lista de produtos'); await p.screenshot({ path: SAIDA + '/09-lista-com-imagem.png', fullPage: true });
  check(p.__erros.length === 0, 'nenhum erro de JavaScript na página (produtos/imagem)', p.__erros.join(' | '));
  await browser.close(); console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error('ERRO', e); process.exit(1); });
