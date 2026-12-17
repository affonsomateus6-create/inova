// APP REAL + SUPABASE SIMULADO: "IA de Imagens" no cadastro de produto (identificação do produto, modelo/pose/cenário, texto livre, prévia, comparar, versões, galeria com a original, criar pelo nome). O servidor Supabase e o modelo de imagem são SIMULADOS (o modelo devolve um PNG branco com um quadrado roxo);
// a lógica da função (validação da imagem, prompt, limite por plano, extração da resposta) é o CÓDIGO REAL de supabase/functions/foto-produto/logica.mjs.
// NÃO TESTADO AQUI: a qualidade da imagem que o modelo de verdade gera (isso só se vê com a chave configurada e uma foto real).
const { chromium } = require('playwright'); const fs = require('fs'); const { deflateSync } = require('zlib');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_ia.html'; const SAIDA = process.env.FOTOS_FP || '/tmp/cb/e2e_ia'; fs.mkdirSync(SAIDA, { recursive: true });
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


(async () => {
  pngRGB(SAIDA + '/calca.png', 480, 480, (x, y) => (Math.abs(x - 240) < 70 && Math.abs(y - 250) < 170 ? [30, 60 + (x % 5), 140] : [(x * 13 + y * 7) % 200 + 40, (x * 5 + y * 3) % 160 + 60, 200]));
  pngRGB(SAIDA + '/inedita.png', 480, 480, (x, y) => (Math.abs(x - 200) < 90 && Math.abs(y - 260) < 140 ? [20 + (x % 11), 150, 60 + (y % 13)] : [250, 240 - (x % 7), 230]));
  pngRGB(SAIDA + '/outra.png', 480, 480, (x, y) => (Math.abs(x - 240) < 120 && Math.abs(y - 240) < 120 ? [200, 40 + (y % 9), 40] : [235, 235, 235]));
  const browser = await chromium.launch();
  const A = 'ia@teste.com'; const d1 = await aparelho(browser); const p = d1.page; await irParaEntrar(p); await cadastrar(p, A, 'senhaA123'); await esperarApp(p); const uid = servidor.uidPorEmail(A);
  const FP = servidor.S.fotoIA; const linhas = (t) => servidor.linhas(t, uid).map((r) => ({ id: r.id, ...r.dados }));
  FP.tipoAnalise = 'calca'; FP.generoAnalise = 'masculino'; FP.atrasoMs = 900;
  await nav(p, 'produtos'); await tid(p, 'prod-visao').getByRole('button', { name: 'Produtos', exact: true }).click(); await p.waitForTimeout(300);
  await btn(p, 'Produto').click(); await campo(p, 'Nome').fill('Calça Jeans Slim'); await tid(p, 'produto-categoria').fill('Roupas');
  await tid(p, 'produto-foto-input').setInputFiles(SAIDA + '/calca.png'); await tid(p, 'produto-foto-info').waitFor({ timeout: 12000 });
  const fotoAntes = await tid(p, 'produto-foto-preview').getAttribute('src');

  // ---------- abrir: o app lê a foto e identifica o produto ----------
  await p.screenshot({ path: SAIDA + '/00-cartao-ia.png' });
  await tid(p, 'produto-fp-abrir').click(); await tid(p, 'produto-fp-painel').waitFor();
  check(/IA de Imagens/.test(await tid(p, 'produto-fp-painel').innerText()), 'a área se chama "IA de Imagens"');
  await p.waitForFunction(() => document.querySelector('[data-testid="produto-fp-tipo"]')?.getAttribute('data-leitura') === 'ia', null, { timeout: 8000 });
  check(FP.analises.length === 1 && /JSON/.test(FP.analises[0].prompt) && FP.analises[0].bytes > 1000, 'o servidor recebeu a foto para identificar o produto', JSON.stringify(FP.analises.map((a) => [a.bytes, a.prompt.length])));
  check(/Identificamos: Calça/.test(await tid(p, 'produto-fp-tipo-texto').innerText()) && (await tid(p, 'produto-fp-tipo-calca').getAttribute('aria-pressed')) === 'true', 'identificou sozinho: "Calça"');
  check((await tid(p, 'produto-fp-modo-modelo').getAttribute('aria-pressed')) === 'true' && (await tid(p, 'produto-fp-genero-masculino').getAttribute('aria-pressed')) === 'true' && (await tid(p, 'produto-fp-enq-corpo_inteiro').getAttribute('aria-pressed')) === 'true', 'sugeriu sozinho: em modelo masculino, corpo inteiro');
  check(/^data:image\/jpeg/.test(await tid(p, 'produto-fp-fonte').locator('img').first().getAttribute('src')), 'mostra a foto de partida');
  await p.screenshot({ path: SAIDA + '/01-painel-modelo.png' });

  // ---------- opções: modelo, pose, cenário, estilo, finalidade, texto ----------
  await tid(p, 'produto-fp-pele-negra').click(); await tid(p, 'produto-fp-cabelo-curto').click(); await tid(p, 'produto-fp-pose-casual').click(); await tid(p, 'produto-fp-cenario-loja').click(); await tid(p, 'produto-fp-estilofoto-editorial').click(); await tid(p, 'produto-fp-finalidade-redes').click();
  await tid(p, 'produto-fp-texto').fill('Coloque com camiseta branca, em uma loja moderna');
  check((await tid(p, 'produto-fp-pele-negra').getAttribute('aria-pressed')) === 'true' && (await tid(p, 'produto-fp-cenario-loja').getAttribute('aria-pressed')) === 'true' && (await tid(p, 'produto-fp-finalidade-redes').getAttribute('aria-pressed')) === 'true', 'as opções ficam marcadas');
  // texto proibido bloqueia
  await tid(p, 'produto-fp-texto').fill('modelo nua'); check((await tid(p, 'produto-fp-texto-erro').count()) === 1 && await tid(p, 'produto-fp-gerar').isDisabled(), 'texto proibido: avisa e trava o botão');
  await tid(p, 'produto-fp-texto').fill('Coloque com camiseta branca, em uma loja moderna'); check((await tid(p, 'produto-fp-texto-erro').count()) === 0 && !(await tid(p, 'produto-fp-gerar').isDisabled()), 'texto normal: libera o botão');

  // ---------- criar, ver mensagens e CANCELAR ----------
  await tid(p, 'produto-fp-gerar').click(); await tid(p, 'produto-fp-gerando').waitFor({ timeout: 3000 });
  check(/Analisando o produto/.test(await tid(p, 'produto-fp-msg').innerText()) && (await tid(p, 'produto-fp-cancelar').count()) === 1, 'mostra a animação com mensagem clara e o botão "Cancelar"'); await p.screenshot({ path: SAIDA + '/02-gerando.png' });
  await tid(p, 'produto-fp-cancelar').click(); await p.waitForTimeout(1500);
  check((await tid(p, 'produto-fp-gerando').count()) === 0 && (await tid(p, 'produto-fp-resultado').count()) === 0 && /cancelada/.test(await tid(p, 'produto-fp-aviso').innerText()), 'cancelar: volta ao painel, avisa e NÃO aparece resultado depois');
  FP.atrasoMs = 500;
  await tid(p, 'produto-fp-gerar').click(); await tid(p, 'produto-fp-resultado').waitFor({ timeout: 12000 });
  const c0 = FP.chamadas[FP.chamadas.length - 1];
  check(c0.opcoes.modo === 'modelo' && c0.opcoes.tipo === 'calca' && c0.opcoes.genero === 'masculino' && c0.opcoes.pele === 'negra' && c0.opcoes.cabelo === 'curto' && c0.opcoes.pose === 'casual' && c0.opcoes.cenario === 'loja' && c0.opcoes.estilo_foto === 'editorial' && c0.opcoes.finalidade === 'redes' && c0.opcoes.texto === 'Coloque com camiseta branca, em uma loja moderna', 'o servidor recebeu todas as opções escolhidas');
  check(c0.partes === 2 && c0.bytes > 1000 && /BOTH legs/.test(c0.prompt) && /4:5/.test(c0.prompt) && /same hue/.test(c0.prompt) && /camiseta branca/.test(c0.prompt), 'a IA recebe a foto de referência e a instrução de calça (duas pernas), formato 4:5 e preservar a cor');
  const r0 = await tid(p, 'produto-fp-preview').boundingBox(); check(r0.width > 250 && Math.abs(r0.width / r0.height - 0.8) < 0.04, 'prévia grande, no formato vertical das redes sociais', JSON.stringify(r0));
  await p.screenshot({ path: SAIDA + '/03-resultado.png' });

  // ---------- comparar com o original ----------
  await tid(p, 'produto-fp-ver-antes').click(); check((await tid(p, 'produto-fp-imagem').getAttribute('data-mostrando')) === 'original', 'botão "Original" mostra a foto de antes');
  await tid(p, 'produto-fp-ver-depois').click(); check((await tid(p, 'produto-fp-imagem').getAttribute('data-mostrando')) === 'depois', 'botão "Imagem da IA" volta ao resultado');
  await tid(p, 'produto-fp-ver-comparar').click(); await tid(p, 'produto-fp-slider').waitFor();
  await tid(p, 'produto-fp-slider').fill('30'); check((await tid(p, 'produto-fp-comparar-original').evaluate((e) => e.style.clipPath)).includes('70%'), 'comparar: o controle desliza entre o original e a imagem da IA');
  await p.screenshot({ path: SAIDA + '/04-comparar.png' }); await tid(p, 'produto-fp-ver-depois').click();

  // ---------- gerar de novo: várias versões ----------
  await tid(p, 'produto-fp-outra').click(); await tid(p, 'produto-fp-resultado').waitFor({ timeout: 12000 }); await p.waitForTimeout(700);
  check(FP.chamadas[FP.chamadas.length - 1].variacao === 1 && (await tid(p, 'produto-fp-versoes').locator('button').count()) === 2, '"Gerar outra": nova versão (variação diferente) e as duas ficam à mostra');
  await tid(p, 'produto-fp-versao-0').click(); check((await tid(p, 'produto-fp-versao-0').getAttribute('aria-pressed')) === 'true', 'dá para voltar a uma versão anterior');
  // ---------- tela de resultado no estilo pedido: "Gostou do resultado?", "Usar no produto", "Descartar" ----------
  check(/Gostou do resultado/.test(await tid(p, 'produto-fp-feedback').innerText()) && /Usar no produto/.test(await tid(p, 'produto-fp-usar').innerText()) && /Descartar/.test(await tid(p, 'produto-fp-descartar').innerText()), 'resultado: "Gostou do resultado?", botão "Usar no produto" e "Descartar"');
  const bU = await tid(p, 'produto-fp-usar').boundingBox(); const bP = await tid(p, 'produto-fp-preview').boundingBox(); check(bU.width > bP.width * 0.9 && bU.y > bP.y + bP.height, 'o botão "Usar no produto" é largo e fica abaixo da imagem');
  await tid(p, 'produto-fp-gostei').click(); check(/Que bom/.test(await tid(p, 'produto-fp-feedback').innerText()) && (await tid(p, 'produto-fp-gostei').count()) === 0, '👍 agradece e some com os botões');
  await tid(p, 'produto-fp-versao-1').click(); await tid(p, 'produto-fp-nao-gostei').click(); check(/Gerar outra/.test(await tid(p, 'produto-fp-feedback').innerText()), '👎 sugere gerar outra');
  const usosAntes = FP.chamadas.length; await tid(p, 'produto-fp-descartar').click(); await p.waitForTimeout(300);
  check((await tid(p, 'produto-fp-versoes').count()) === 0 && (await tid(p, 'produto-fp-resultado').count()) === 1 && (await tid(p, 'produto-foto-preview').getAttribute('src')) === fotoAntes && FP.chamadas.length === usosAntes, '"Descartar": tira só essa versão, não salva nada no produto e não gasta nova geração');
  await tid(p, 'produto-fp-outra').click(); await tid(p, 'produto-fp-resultado').waitFor({ timeout: 12000 }); await p.waitForTimeout(700);
  await tid(p, 'produto-fp-guardar').click(); await tid(p, 'produto-fp-aviso').waitFor();
  check(/Guardada na galeria/.test(await tid(p, 'produto-fp-aviso').innerText()) && (await tid(p, 'produto-foto-preview').getAttribute('src')) === fotoAntes, '"Guardar na galeria": a foto principal continua a mesma');
  await tid(p, 'produto-fp-versao-1').click(); await tid(p, 'produto-fp-usar').click(); await tid(p, 'produto-fp-painel').waitFor({ state: 'detached', timeout: 6000 });
  await p.waitForFunction((a) => document.querySelector('[data-testid="produto-foto-preview"]')?.getAttribute('src') !== a, fotoAntes, { timeout: 6000 });
  const fotoIA = await tid(p, 'produto-foto-preview').getAttribute('src');
  check(/^data:image\/jpeg/.test(fotoIA) && fotoIA !== fotoAntes && /Foto profissional aplicada/.test(await tid(p, 'produto-foto-info').innerText()), '"Usar como foto principal": a foto do produto passa a ser a da IA');
  check((await tid(p, 'produto-galeria').count()) === 1 && (await tid(p, 'produto-galeria-original').count()) === 1 && (await tid(p, 'produto-galeria-v0').count()) === 1, 'a galeria do produto mostra Principal, Original e a versão guardada');
  await p.screenshot({ path: SAIDA + '/05-galeria.png' });
  await tid(p, 'produto-salvar').click(); await espera(p, 1500);
  let prod = linhas('produtos').find((x) => x.nome === 'Calça Jeans Slim');
  check(prod && prod.foto === fotoIA && prod.foto.length < 150000 && /^data:image\/jpeg/.test(prod.fotoOriginal) && prod.fotoOrigem === 'ia' && Array.isArray(prod.fotosIA) && prod.fotosIA.length === 1, 'salvo no cadastro: foto principal da IA + original guardada + versão da galeria');
  check(prod.fotoOriginal.length < 90000 && prod.fotosIA.every((x) => x.length < 90000), 'as imagens guardadas são leves (não pesam na loja nem no app)');

  // ---------- voltar à original sem perder a versão da IA ----------
    await p.locator('[data-testid="produto-editar"]').first().click(); await tid(p, 'produto-salvar').waitFor({ timeout: 5000 });
  check((await tid(p, 'produto-galeria-original').count()) === 1, 'ao editar o produto, a galeria continua lá');
  await tid(p, 'produto-galeria-usar-original').click(); await p.waitForTimeout(500);
  const fotoVolta = await tid(p, 'produto-foto-preview').getAttribute('src');
  check(fotoVolta !== fotoIA && /Voltou para a foto original/.test(await tid(p, 'produto-foto-info').innerText()), '"Voltar à original" troca a foto principal pela original');
  await tid(p, 'produto-salvar').click(); await espera(p, 1500);
  prod = linhas('produtos').find((x) => x.nome === 'Calça Jeans Slim');
  check(prod.foto === fotoVolta && prod.fotoOrigem === '' && prod.fotosIA.length === 2 && /^data:image\/jpeg/.test(prod.fotoOriginal), 'a versão da IA que era principal não se perdeu: foi para a galeria');

  // ---------- partir de outra foto: câmera, galeria e imagens já cadastradas ----------
  await p.locator('[data-testid="produto-editar"]').first().click(); await tid(p, 'produto-salvar').waitFor({ timeout: 5000 });
  await tid(p, 'produto-fp-abrir').click(); await tid(p, 'produto-fp-painel').waitFor();
  const srcPadrao = await tid(p, 'produto-fp-fonte').locator('img').first().getAttribute('src');
  check(srcPadrao === prod.fotoOriginal, 'com a original guardada, a IA parte dela (melhor fidelidade)');
  check((await tid(p, 'produto-fp-existentes').locator('button').count()) >= 3, '"Imagens já cadastradas": principal, original e versões');
  const antesAn = FP.analises.length; FP.tipoAnalise = 'calcado';
  await tid(p, 'produto-fp-camera').setInputFiles(SAIDA + '/outra.png'); await p.waitForFunction((a) => document.querySelector('[data-testid="produto-fp-fonte"] img')?.getAttribute('src') !== a, srcPadrao, { timeout: 8000 });
  await p.waitForFunction(() => /Calçado/.test(document.querySelector('[data-testid="produto-fp-tipo-texto"]')?.innerText || ''), null, { timeout: 8000 });
  check(FP.analises.length === antesAn + 1 && (await tid(p, 'produto-fp-enq-detalhe').getAttribute('aria-pressed')) === 'true', 'foto nova da câmera: identifica de novo (calçado) e sugere enquadramento de perto');
  await tid(p, 'produto-fp-galeria-input').setInputFiles(SAIDA + '/calca.png'); await p.waitForTimeout(800);
  check((await tid(p, 'produto-fp-fonte').locator('img').first().getAttribute('src')) !== srcPadrao, 'foto da galeria também vira a foto de partida');
  await tid(p, 'produto-fp-existente-principal').click(); check((await tid(p, 'produto-fp-fonte').locator('img').first().getAttribute('src')) === prod.fotoOriginal, 'escolher uma imagem já cadastrada como partida');

  // ---------- trocar o tipo na mão; produto que não se veste ----------
  await tid(p, 'produto-fp-tipo-bebida').click();
  check(await tid(p, 'produto-fp-modo-modelo').isDisabled() && (await tid(p, 'produto-fp-modelo-aviso').count()) === 1 && (await tid(p, 'produto-fp-opcoes-produto').count()) === 1, 'bebida: não oferece "em modelo", só o produto, com explicação');
  await tid(p, 'produto-fp-tipo-vestido').click(); check((await tid(p, 'produto-fp-opcoes-modelo').count()) === 1 && (await tid(p, 'produto-fp-modo-modelo').getAttribute('aria-pressed')) === 'true', 'vestido: volta a oferecer o modelo');
  // identificação falhou: usa o palpite pelo nome e deixa continuar
  // foto que nunca foi analisada (a leitura de fotos repetidas fica em memória) + a leitura falha
  FP.falharAnalise = 'ia_falhou'; await tid(p, 'produto-fp-camera').setInputFiles(SAIDA + '/inedita.png');
  await p.waitForFunction(() => document.querySelector('[data-testid="produto-fp-tipo"]')?.getAttribute('data-leitura') === 'nome', null, { timeout: 8000 });
  check(/Parece ser/.test(await tid(p, 'produto-fp-tipo-texto').innerText()) && !(await tid(p, 'produto-fp-gerar').isDisabled()), 'identificação falhou: usa o nome do produto ("Parece ser…") e não trava a pessoa');
  FP.falharAnalise = null;
  // erro de geração e "tentar de novo"
  FP.falhar = 'ia_sem_imagem'; await tid(p, 'produto-fp-gerar').click(); await tid(p, 'produto-fp-erro').waitFor({ timeout: 8000 });
  check(/Não consegui fazer essa foto/.test(await tid(p, 'produto-fp-erro').innerText()) && /Tentar de novo/.test(await tid(p, 'produto-fp-gerar').innerText()) && (await tid(p, 'produto-fp-resultado').count()) === 0, 'falha da IA: mensagem clara, "Tentar de novo" e nenhuma imagem incompleta salva');
  FP.falhar = 'texto_invalido'; await tid(p, 'produto-fp-gerar').click(); await tid(p, 'produto-fp-erro').waitFor({ timeout: 8000 }); check(/modelos adultos e vestidos/.test(await tid(p, 'produto-fp-erro').innerText()), 'pedido recusado pelo servidor: explica o motivo');
  FP.falhar = null; await tid(p, 'produto-fp-fechar').click();
  const antes = linhas('produtos').find((x) => x.nome === 'Calça Jeans Slim'); await tid(p, 'produto-salvar').click(); await espera(p, 1200);
  check(linhas('produtos').find((x) => x.nome === 'Calça Jeans Slim').foto === antes.foto, 'nada foi trocado sem autorização: imagens com erro ou canceladas não mudam o produto');

  // ---------- criar só pelo nome (sem foto) ----------
  await btn(p, 'Produto').click(); await tid(p, 'produto-fp-abrir').click(); await tid(p, 'produto-fp-painel').waitFor();
  check(await tid(p, 'produto-fp-zero').isDisabled() && await tid(p, 'produto-fp-gerar').isDisabled(), 'sem foto e sem nome: não deixa criar');
  await p.keyboard.press('Escape'); await tid(p, 'produto-fp-fechar').click(); await campo(p, 'Nome').fill('Vela aromática'); await tid(p, 'produto-fp-abrir').click(); await tid(p, 'produto-fp-zero').check();
  FP.tipoAnalise = 'objeto'; await tid(p, 'produto-fp-gerar').click(); await tid(p, 'produto-fp-resultado').waitFor({ timeout: 12000 });
  const cz = FP.chamadas[FP.chamadas.length - 1]; check(cz.doZero === true && cz.partes === 1 && /Vela aromática/.test(cz.prompt), 'sem foto: cria pelo nome (só texto, sem foto de referência)');
  check((await tid(p, 'produto-fp-ver-antes').isDisabled()) && (await tid(p, 'produto-fp-ver-comparar').isDisabled()), 'sem original: não oferece comparar');
  await tid(p, 'produto-fp-usar').click(); await tid(p, 'produto-fp-painel').waitFor({ state: 'detached', timeout: 6000 }); await tid(p, 'produto-salvar').click(); await espera(p, 1500);
  const vela = linhas('produtos').find((x) => x.nome === 'Vela aromática'); check(vela && /^data:image\/jpeg/.test(vela.foto) && !vela.fotoOriginal && vela.fotoOrigem === 'ia', 'produto criado só pela IA: tem a foto e nenhuma "original" inventada');

  // ---------- celular e computador ----------
  await btn(p, 'Produto').click(); await campo(p, 'Nome').fill('Camiseta teste'); await tid(p, 'produto-foto-input').setInputFiles(SAIDA + '/calca.png'); await tid(p, 'produto-foto-info').waitFor({ timeout: 12000 });
  await tid(p, 'produto-fp-abrir').click(); await tid(p, 'produto-fp-painel').waitFor(); await tid(p, 'produto-fp-gerar').click(); await tid(p, 'produto-fp-resultado').waitFor({ timeout: 12000 });
  check(await semRolagem(p), 'celular (420 px): painel completo sem rolagem horizontal'); await p.screenshot({ path: SAIDA + '/06-celular.png', fullPage: false });
  await p.setViewportSize({ width: 1100, height: 900 }); await p.waitForTimeout(400); check(await semRolagem(p) && (await tid(p, 'produto-fp-preview').boundingBox()).width <= 421, 'computador (1100 px): painel sem rolagem horizontal e prévia com tamanho limitado'); await p.screenshot({ path: SAIDA + '/07-computador.png' });
  check(p.__erros.length === 0, 'nenhum erro de JavaScript na página', p.__erros.join(' | '));
  await browser.close(); console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error('ERRO', e); process.exit(1); });
