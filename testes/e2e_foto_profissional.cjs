// APP REAL + SUPABASE SIMULADO: "Foto profissional" (IA) no cadastro de produto. O servidor Supabase e o modelo de imagem são SIMULADOS (o modelo devolve um PNG branco com um quadrado roxo);
// a lógica da função (validação da imagem, prompt, limite por plano, extração da resposta) é o CÓDIGO REAL de supabase/functions/foto-produto/logica.mjs.
// NÃO TESTADO AQUI: a qualidade da imagem que o modelo de verdade gera (isso só se vê com a chave configurada e uma foto real).
const { chromium } = require('playwright'); const fs = require('fs'); const { deflateSync } = require('zlib');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_fp.html'; const SAIDA = process.env.FOTOS_FP || '/tmp/cb/e2e_fp'; fs.mkdirSync(SAIDA, { recursive: true });
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor();
const btn = (p, n) => p.getByRole('button', { name: n, exact: true }); const corpo = (p) => p.locator('body').innerText();
const tid = (p, id) => p.locator(`[data-testid="${id}"]`); const campo = (p, rotulo) => p.locator(`div:has(> label:text-is("${rotulo}")) > input`).first();
const nav = async (p, id) => { await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(450); await p.locator(`[data-nav-id="${id}"]`).first().click(); await p.waitForTimeout(300); };
const espera = (p, ms = 1500) => p.waitForTimeout(ms);
const irParaEntrar = async (p) => { await p.getByText('Entrar no INOVA').or(p.getByText('Crie sua conta agora')).first().waitFor(); if (await p.getByText('Crie sua conta agora').count()) { await p.getByRole('button', { name: 'Entrar', exact: true }).first().click(); await p.waitForSelector('text=Entrar no INOVA'); } };
async function cadastrar(p, email, senha) { await p.getByRole('button', { name: 'Cadastrar', exact: true }).click({ timeout: 2500 }).catch(() => {}); await p.getByTestId('cad-nome').fill('Teste da Silva'); await p.getByTestId('cad-loja').fill('Loja do Teste'); await p.getByTestId('auth-email').fill(email); await p.getByTestId('cad-senha').fill(senha); await btn(p, 'Criar conta').click(); }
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
  pngRGB(SAIDA + '/camiseta-na-cama.png', 480, 480, (x, y) => (Math.abs(x - 240) < 120 && Math.abs(y - 250) < 100 ? [120 + (x % 6), 25, 140] : [(x * 13 + y * 7) % 200 + 40, (x * 5 + y * 3) % 160 + 60, 200]));   // "camiseta" roxa sobre fundo variado (cama)
  const browser = await chromium.launch();
  const A = 'fp@teste.com'; const d1 = await aparelho(browser); const p = d1.page; await irParaEntrar(p); await cadastrar(p, A, 'senhaA123'); await esperarApp(p); const uid = servidor.uidPorEmail(A);
  const FP = servidor.S.fotoIA; const linhas = (t) => servidor.linhas(t, uid).map((r) => ({ id: r.id, ...r.dados }));
  await nav(p, 'produtos'); await tid(p, 'prod-visao').getByRole('button', { name: 'Produtos', exact: true }).click(); await p.waitForTimeout(300);
  await btn(p, 'Produto').click(); await campo(p, 'Nome').fill('Camiseta Roxa M'); await tid(p, 'produto-categoria').fill('Roupas');

  check((await tid(p, 'produto-fp-abrir').count()) === 1, 'sem foto: o botão "IA de Imagens" aparece (dá para criar pelo nome)');
  await tid(p, 'produto-foto-input').setInputFiles(SAIDA + '/camiseta-na-cama.png'); await tid(p, 'produto-foto-info').waitFor({ timeout: 12000 });
  check((await tid(p, 'produto-fp-abrir').count()) === 1, 'com foto escolhida: aparece o botão "IA de Imagens"');
  await tid(p, 'produto-fp-abrir').click(); await tid(p, 'produto-fp-painel').waitFor();
  await p.waitForFunction(() => document.querySelector('[data-testid="produto-fp-tipo"]')?.getAttribute('data-leitura') === 'ia', null, { timeout: 8000 });
  check((await tid(p, 'produto-fp-opcoes-modelo').count()) === 1 && (await tid(p, 'produto-fp-modo-modelo').getAttribute('aria-pressed')) === 'true', 'camiseta identificada: abre em "Em um modelo"');
  await tid(p, 'produto-fp-modo-produto').click();
  check((await tid(p, 'produto-fp-cat-vestuario').getAttribute('aria-pressed')) === 'true' && (await tid(p, 'produto-fp-estilo-cabide').getAttribute('aria-selected')) === 'true', 'produto da categoria "Roupas": já abre em Vestuário com "Roupa suspensa" marcada');
  check((await tid(p, 'produto-fp-estilos').locator('button').count()) === 7 && (await tid(p, 'produto-fp-estilo-fantasma').count()) === 1 && (await tid(p, 'produto-fp-estilo-modelo_fem').count()) === 1, 'Vestuário mostra os 7 estilos (fantasma, suspensa, flat lay, modelo feminino e masculino, calçado nos pés e roupa dobrada)');
  await tid(p, 'produto-fp-cat-geral').click(); check((await tid(p, 'produto-fp-estilo-branco').getAttribute('aria-selected')) === 'true' && (await tid(p, 'produto-fp-estilo-cabide').count()) === 0, 'trocar para Geral: mostra os estilos gerais, com "Fundo branco" marcado');
  await tid(p, 'produto-fp-estilo-estudio').click(); check((await tid(p, 'produto-fp-estilo-estudio').getAttribute('aria-selected')) === 'true' && (await tid(p, 'produto-fp-estilo-branco').getAttribute('aria-selected')) === 'false', 'a pessoa escolhe outro estilo ("Luz de estúdio") e só ele fica marcado');
  await p.screenshot({ path: SAIDA + '/01b-estilos-geral.png' });
  await tid(p, 'produto-fp-cat-vestuario').click(); await tid(p, 'produto-fp-estilo-cabide').click();
  await p.screenshot({ path: SAIDA + '/01-painel.png' });

  // gerar
  await tid(p, 'produto-fp-estilo-fantasma').click(); await tid(p, 'produto-fp-gerar').click(); await tid(p, 'produto-fp-gerando').waitFor({ timeout: 4000 });
  check(true, 'mostra "Criando a foto profissional…" enquanto espera'); await p.screenshot({ path: SAIDA + '/02-gerando.png' });
  await tid(p, 'produto-fp-resultado').waitFor({ timeout: 12000 });
  check(FP.chamadas.length === 1 && FP.chamadas[0].estilo === 'fantasma' && /ghost mannequin/.test(FP.chamadas[0].prompt) && !/neatly hanging/.test(FP.chamadas[0].prompt), 'o servidor recebeu a foto, o estilo escolhido ("fantasma") e o prompt desse estilo (código real da função)');
  check(FP.chamadas[0].variacao === 0 && FP.chamadas[0].bytes > 1000, 'foto enviada tem conteúdo real e variação 0');
  check((await tid(p, 'produto-fp-imagem').getAttribute('data-mostrando')) === 'depois' && /Depois/.test(await tid(p, 'produto-fp-preview').innerText()), 'mostra o resultado ("Depois")');
  await p.screenshot({ path: SAIDA + '/03-resultado.png' });
  // segurar para ver o original
  await tid(p, 'produto-fp-preview').evaluate((e) => e.scrollIntoView({ block: 'center' })); const caixa = await tid(p, 'produto-fp-preview').boundingBox(); await p.mouse.move(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2); await p.mouse.down();
  check((await tid(p, 'produto-fp-imagem').getAttribute('data-mostrando')) === 'original' && /Original/.test(await tid(p, 'produto-fp-preview').innerText()), 'segurando a imagem: mostra o ORIGINAL');
  await p.screenshot({ path: SAIDA + '/04-segurando-original.png' }); await p.mouse.up();
  check((await tid(p, 'produto-fp-imagem').getAttribute('data-mostrando')) === 'depois', 'soltando: volta para a foto profissional');
  // gerar outra
  await tid(p, 'produto-fp-outra').click(); await tid(p, 'produto-fp-gerando').waitFor({ timeout: 4000 }); await tid(p, 'produto-fp-resultado').waitFor({ timeout: 12000 });
  check(FP.chamadas.length === 2 && FP.chamadas[1].variacao === 1 && FP.chamadas[1].estilo === 'fantasma' && FP.chamadas[1].prompt !== FP.chamadas[0].prompt, '"Gerar outra" pede uma variação diferente');
  check(!/foto\(s\) hoje|créditos de imagem/.test(await tid(p, 'produto-fp-painel').innerText()) && /Imagem feita por IA/.test(await tid(p, 'produto-fp-painel').innerText()), 'avisa que é imagem de IA; plano Avançado não mostra contagem de créditos');
  // usar
  await tid(p, 'produto-fp-usar').click(); await tid(p, 'produto-fp-painel').waitFor({ state: 'detached', timeout: 6000 });
  await p.waitForFunction(() => /^data:image\/jpeg/.test(document.querySelector('[data-testid="produto-foto-preview"]')?.getAttribute('src') || ''), null, { timeout: 6000 });
  check(/Foto profissional aplicada/.test(await tid(p, 'produto-foto-info').innerText()), 'depois de "Usar no produto": painel fecha e a foto do produto é a profissional');
  await p.screenshot({ path: SAIDA + '/05-aplicada.png' });
  await tid(p, 'produto-salvar').click(); await espera(p, 1500);
  const prod = linhas('produtos').find((x) => x.nome === 'Camiseta Roxa M'); check(prod && /^data:image\/jpeg;base64,/.test(prod.foto) && prod.foto.length < 150000, 'a imagem é guardada no produto como JPEG leve (<150 KB)');
  check((await tid(p, 'produto-miniatura').count()) >= 1, 'a miniatura aparece na lista de produtos');

  // limite diário e erros
  FP.limite = 2; FP.usos.clear(); await btn(p, 'Produto').click(); await campo(p, 'Nome').fill('Caneca'); await tid(p, 'produto-foto-input').setInputFiles(SAIDA + '/camiseta-na-cama.png'); await tid(p, 'produto-foto-info').waitFor({ timeout: 12000 });
  await tid(p, 'produto-fp-abrir').click(); await tid(p, 'produto-fp-painel').waitFor(); await tid(p, 'produto-fp-tipo-objeto').click(); check((await tid(p, 'produto-fp-cat-geral').getAttribute('aria-pressed')) === 'true' && (await tid(p, 'produto-fp-estilo-branco').getAttribute('aria-selected')) === 'true', 'produto "Caneca": abre em Geral com "Fundo branco"');
  await tid(p, 'produto-fp-cat-alimentos').click(); check((await tid(p, 'produto-fp-estilo-rustico').getAttribute('aria-selected')) === 'true' && (await tid(p, 'produto-fp-estilos').locator('button').count()) === 6, 'categoria Alimentos: 6 estilos, "Mesa de madeira rústica" marcada'); await tid(p, 'produto-fp-cat-geral').click();
  await tid(p, 'produto-fp-gerar').click(); await tid(p, 'produto-fp-resultado').waitFor({ timeout: 12000 }); await tid(p, 'produto-fp-outra').click(); await tid(p, 'produto-fp-resultado').waitFor({ timeout: 12000 });
  await tid(p, 'produto-fp-outra').click(); await tid(p, 'produto-fp-erro').waitFor({ timeout: 8000 });
  check(/2 fotos profissionais de hoje/.test(await tid(p, 'produto-fp-erro').innerText()), 'passou do limite diário do plano: mensagem clara com o limite (a trava real é no servidor)');
  await p.screenshot({ path: SAIDA + '/06-limite.png' });
  FP.limite = null; FP.falhar = 'ia_sem_imagem'; await tid(p, 'produto-fp-gerar').click(); await tid(p, 'produto-fp-erro').waitFor({ timeout: 8000 });
  check(/Não consegui fazer essa foto/.test(await tid(p, 'produto-fp-erro').innerText()), 'IA não conseguiu: mensagem de erro amigável e botão de tentar de novo');
  FP.falhar = 'ia_nao_configurada'; await tid(p, 'produto-fp-gerar').click(); await tid(p, 'produto-fp-erro').waitFor({ timeout: 8000 });
  check(/ainda não foi ativado/.test(await tid(p, 'produto-fp-erro').innerText()), 'recurso sem chave no servidor: mensagem clara');
  FP.falhar = null; await tid(p, 'produto-fp-fechar').click(); check((await tid(p, 'produto-fp-painel').count()) === 0 && (await tid(p, 'produto-fp-abrir').count()) === 1, 'fechar o painel mantém a foto escolhida e o botão volta');
  check(await semRolagem(p), 'sem rolagem horizontal (420 px)');
  check(p.__erros.length === 0, 'nenhum erro de JavaScript na página', p.__erros.join(' | '));
  await browser.close(); console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error('ERRO', e); process.exit(1); });
