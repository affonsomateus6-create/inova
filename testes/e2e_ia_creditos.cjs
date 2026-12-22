// APP REAL + SUPABASE SIMULADO: CRÉDITOS da IA de Imagens por plano (Inicial 1, Médio 5, Avançado sem total, teste grátis 1). A regra do servidor (creditosDoAcesso) é o código real; a reserva no banco é simulada.
// APP REAL + SUPABASE SIMULADO: "IA de Imagens" no cadastro de produto (identificação do produto, modelo/pose/cenário, texto livre, prévia, comparar, versões, galeria com a original, criar pelo nome). O servidor Supabase e o modelo de imagem são SIMULADOS (o modelo devolve um PNG branco com um quadrado roxo);
// a lógica da função (validação da imagem, prompt, limite por plano, extração da resposta) é o CÓDIGO REAL de supabase/functions/foto-produto/logica.mjs.
// NÃO TESTADO AQUI: a qualidade da imagem que o modelo de verdade gera (isso só se vê com a chave configurada e uma foto real).
const { chromium } = require('playwright'); const fs = require('fs'); const { deflateSync } = require('zlib');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_ia_cred.html'; const SAIDA = process.env.FOTOS_FP || '/tmp/cb/e2e_ia_cred'; fs.mkdirSync(SAIDA, { recursive: true });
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
  pngRGB(SAIDA + '/calca.png', 480, 480, (x, y) => (Math.abs(x - 240) < 70 && Math.abs(y - 250) < 170 ? [30, 60 + (x % 5), 140] : [(x * 13 + y * 7) % 200 + 40, (x * 5 + y * 3) % 160 + 60, 200]));
  const browser = await chromium.launch();
  const A = 'cred@teste.com'; const d1 = await aparelho(browser); const p = d1.page; await irParaEntrar(p); await cadastrar(p, A, 'senhaA123'); await esperarApp(p); const uid = servidor.uidPorEmail(A);
  const FP = servidor.S.fotoIA; FP.tipoAnalise = 'calca'; FP.generoAnalise = 'masculino'; FP.atrasoMs = 120;
  const abrir = async (nome) => {
    await nav(p, 'produtos'); await tid(p, 'prod-visao').getByRole('button', { name: 'Produtos', exact: true }).click(); await p.waitForTimeout(300);
    await btn(p, 'Produto').click(); await campo(p, 'Nome').fill(nome); await tid(p, 'produto-foto-input').setInputFiles(SAIDA + '/calca.png'); await tid(p, 'produto-foto-info').waitFor({ timeout: 12000 });
    await tid(p, 'produto-fp-abrir').click(); await tid(p, 'produto-fp-painel').waitFor(); await p.waitForTimeout(500);
  };
  const fechar = async () => { await tid(p, 'produto-fp-fechar').click().catch(() => {}); await p.keyboard.press('Escape').catch(() => {}); await p.waitForTimeout(200); await p.reload(); await esperarApp(p); };

  // ---------- Inicial: 1 crédito ----------
  FP.plano = 'inicial'; await abrir('Produto A');
  check(/✦\s*1/.test(await tid(p, 'produto-fp-creditos').innerText()) && /\(1 ✦\)/.test(await tid(p, 'produto-fp-gerar').innerText()), 'Inicial: mostra "✦ 1" e o botão custa (1 ✦)');
  await tid(p, 'produto-fp-gerar').click(); await tid(p, 'produto-fp-resultado').waitFor({ timeout: 12000 });
  check(/✦\s*0/.test(await tid(p, 'produto-fp-creditos').innerText()) && (await tid(p, 'produto-fp-sem-creditos').count()) === 1 && await tid(p, 'produto-fp-gerar').isDisabled(), 'Inicial: gastou o único crédito → "✦ 0", aviso de créditos acabados e botão travado');
  check(FP.chamadas.length === 1 && /1 de 1 créditos|0 de 1 créditos/.test(await tid(p, 'produto-fp-painel').innerText()), 'texto do rodapé mostra o saldo "0 de 1"');
  await tid(p, 'produto-fp-upgrade').click(); await p.waitForTimeout(500);
  check(/plano maior|Escolha um plano/i.test(await corpo(p)), 'botão "Ver planos" abre a escolha de plano');
  await p.screenshot({ path: SAIDA + '/01-inicial-sem-creditos.png' });
  await fechar();

  // ---------- Médio: 5 créditos ----------
  FP.usos.clear(); FP.plano = 'medio'; await abrir('Produto B');
  check(/✦\s*5/.test(await tid(p, 'produto-fp-creditos').innerText()), 'Médio: abre com "✦ 5"');
  await tid(p, 'produto-fp-gerar').click(); await tid(p, 'produto-fp-resultado').waitFor({ timeout: 12000 });
  for (let i = 0; i < 4; i++) { await tid(p, 'produto-fp-outra').click(); await p.waitForFunction((n) => (document.querySelector('[data-testid="produto-fp-creditos"]')?.textContent || '').includes('✦ ' + n), 3 - i, { timeout: 12000 }); await p.waitForTimeout(150); }
  check(FP.chamadas.filter((c) => c.uid === uid).length === 6 && (await tid(p, 'produto-fp-sem-creditos').count()) === 1, 'Médio: 5 imagens geradas, depois aparece o aviso de créditos acabados');
  check(FP.usos.get(uid) === 5, 'o servidor contou exatamente 5 usos');
  await fechar();
  // ---------- servidor barra a 6ª ----------
  FP.usos.set(uid, 5); await abrir('Produto C');
  check(/✦\s*0/.test(await tid(p, 'produto-fp-creditos').innerText()) && await tid(p, 'produto-fp-gerar').isDisabled(), 'ao reabrir depois, o saldo continua em "✦ 0" (vale para a conta toda, não só para esta tela)');
  await fechar();
  // ---------- Avançado: sem total ----------
  FP.usos.clear(); FP.plano = 'avancado'; await abrir('Produto D');
  check((await tid(p, 'produto-fp-creditos').count()) === 0 && (await tid(p, 'produto-fp-sem-creditos').count()) === 0 && !/\(1 ✦\)/.test(await tid(p, 'produto-fp-gerar').innerText()), 'Avançado: sem selo de créditos e sem limite de total');
  await tid(p, 'produto-fp-gerar').click(); await tid(p, 'produto-fp-resultado').waitFor({ timeout: 12000 });
  check(!(await tid(p, 'produto-fp-gerar').isDisabled()), 'Avançado: continua podendo criar outra versão');
  await fechar();
  // ---------- teste grátis = 1 crédito ----------
  FP.usos.clear(); FP.plano = 'teste'; await abrir('Produto E');
  check(/✦\s*1/.test(await tid(p, 'produto-fp-creditos').innerText()), 'Teste grátis: 1 crédito');
  check(p.__erros.length === 0, 'nenhum erro de JavaScript na página', p.__erros.join(' | '));
  await browser.close(); console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error('ERRO', e); process.exit(1); });
