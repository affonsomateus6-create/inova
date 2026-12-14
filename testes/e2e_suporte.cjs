// APP REAL + SUPABASE SIMULADO: Configurações → Suporte (link do WhatsApp). O servidor Supabase e o modelo de imagem são SIMULADOS (o modelo devolve um PNG branco com um quadrado roxo);
// a lógica da função (validação da imagem, prompt, limite por plano, extração da resposta) é o CÓDIGO REAL de supabase/functions/foto-produto/logica.mjs.
// NÃO TESTADO AQUI: a qualidade da imagem que o modelo de verdade gera (isso só se vê com a chave configurada e uma foto real).
const { chromium } = require('playwright'); const fs = require('fs'); const { deflateSync } = require('zlib');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_sup.html'; const SAIDA = process.env.FOTOS_SUP || '/tmp/cb/e2e_suporte'; fs.mkdirSync(SAIDA, { recursive: true });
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
  const browser = await chromium.launch();
  const d1 = await aparelho(browser); const p = d1.page; await irParaEntrar(p); await cadastrar(p, 'sup@teste.com', 'senhaA123'); await esperarApp(p);
  await p.addInitScript(() => {}); await p.evaluate(() => { window.__abertos = []; window.open = (u, a, b) => { window.__abertos.push([String(u), a, b]); return {}; }; });
  await tid(p, 'botao-config').click(); await tid(p, 'config-hub').waitFor();
  check((await tid(p, 'config-item-suporte').count()) === 1 && /Falar com o suporte/.test(await tid(p, 'config-item-suporte').innerText()), 'Configurações mostra o grupo Suporte com "Falar com o suporte"');
  await tid(p, 'config-item-suporte').scrollIntoViewIfNeeded(); await p.screenshot({ path: SAIDA + '/01-suporte.png' });
  await tid(p, 'config-item-suporte').click();
  const ab = await p.evaluate(() => window.__abertos);
  check(ab.length === 1 && ab[0][0] === 'https://wa.me/message/OFLDKCSMLLBBN1' && ab[0][1] === '_blank' && /noopener/.test(ab[0][2]), 'tocar abre exatamente o link do WhatsApp do suporte, em outra aba e com noopener');
  await tid(p, 'config-busca').fill('ajuda'); await tid(p, 'config-busca-item-suporte').waitFor({ timeout: 4000 });
  check(true, 'a busca de funções acha "Falar com o suporte" ao digitar "ajuda"');
  await tid(p, 'config-busca-item-suporte').click(); const ab2 = await p.evaluate(() => window.__abertos);
  check(ab2.length === 2 && ab2[1][0] === 'https://wa.me/message/OFLDKCSMLLBBN1', 'pelo resultado da busca também abre o link');
  check(await semRolagem(p), 'sem rolagem horizontal (420 px)');
  check(p.__erros.length === 0, 'nenhum erro de JavaScript na página', p.__erros.join(' | '));
  await browser.close(); console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error('ERRO', e); process.exit(1); });
