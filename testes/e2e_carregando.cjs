// ESPERA AO ENTRAR: (1) as leituras do servidor saem em paralelo (antes: uma tabela por vez = ~10 s na rede móvel) e (2) a tela de espera é a animação do INOVA.
// A latência é simulada: cada chamada ao "servidor" demora 250 ms (como uma rede móvel).
const { chromium } = require('playwright'); const fs = require('fs'); const http = require('http');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js';
const HTML_HTTP = '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>';
const srv = http.createServer((q, r) => { if (q.url.startsWith('/bundle.js')) { r.setHeader('content-type', 'text/javascript'); r.end(fs.readFileSync(BUNDLE)); } else { r.setHeader('content-type', 'text/html'); r.end(HTML_HTTP); } });
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor(); const J = JSON.stringify; const tid = (p, id) => p.locator(`[data-testid="${id}"]`); const btn = (p, n) => p.getByRole('button', { name: n, exact: true });
let latencia = 0; let chamadas = 0, simultaneas = 0, maxSimultaneas = 0;
(async () => {
  await new Promise((r) => srv.listen(0, r));
  const browser = await chromium.launch(); const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: 390, height: 844 }, hasTouch: true });
  const p = await ctx.newPage(); p.setDefaultTimeout(15000); const erros = []; p.on('pageerror', (e) => erros.push(e.message));
  await p.exposeFunction('__sb', async (op, pl) => { chamadas++; simultaneas++; maxSimultaneas = Math.max(maxSimultaneas, simultaneas); if (latencia) await new Promise((r) => setTimeout(r, latencia)); try { return await servidor.rpc(op, pl); } finally { simultaneas--; } });
  await p.addInitScript(require('./auxiliar_conta_salva.cjs'));
  await p.goto('http://localhost:' + srv.address().port + '/');
  // conta nova (sem latência) e sai
  await p.getByText('Crie sua conta agora').waitFor(); await p.getByTestId('cad-nome').fill('Maria Souza'); await p.getByTestId('cad-loja').fill('Loja Roxa'); await p.getByTestId('auth-email').fill('maria.souza@gmail.com'); await p.getByTestId('cad-senha').fill('senhaMaria123'); await p.getByTestId('cad-confirmar').fill('senhaMaria123'); await btn(p, 'Criar conta').click();
  await p.getByText('Pular por enquanto').waitFor();
  for (let i = 0; i < 8; i++) { const tx = await p.locator('body').innerText(); if (/Você já tem um negócio\?/.test(tx)) { await p.getByText('Sim, já tenho um negócio').click(); await btn(p, 'Continuar').click(); } else if (/Com o que você trabalha\?/.test(tx)) { await p.getByText('Loja ou comércio').click(); await btn(p, 'Continuar').click(); } else if (/Quantas pessoas/.test(tx)) { await p.getByText('Somente eu').click(); await btn(p, 'Concluir').click(); } else if (await tid(p, 'boas-vindas').count()) break; await p.waitForTimeout(350); }
  await tid(p, 'menu-inferior').waitFor({ timeout: 15000 });
  // recarrega a página com a rede "lenta": a sessão continua, o app baixa os dados de novo
  latencia = 250; chamadas = 0; maxSimultaneas = 0; const t0 = Date.now();
  await p.reload();
  await tid(p, 'carregando-inova').waitFor({ state: 'attached', timeout: 8000 }).catch(() => {});
  const visto = await p.evaluate(() => { const e = document.querySelector('[data-testid="carregando-inova"]'); if (!e) return null; const c = getComputedStyle(e); const est = e.querySelector('.inova-ca-estrela'); const orb = e.querySelector('.inova-ca-orbita'); return { bg: c.backgroundColor, pos: c.position, anim: [est, orb, e.querySelector('.inova-ca-trilho span')].map((x) => x && getComputedStyle(x).animationName), nome: (e.querySelector('.inova-ca-nome') || {}).textContent, leitor: (e.querySelector('[data-testid="carregando-dados"]') || {}).textContent, rect: e.getBoundingClientRect().height }; });
  check(!!visto && visto.bg === 'rgb(109, 40, 217)' && visto.pos === 'fixed' && /inova-ca-estrela/.test(visto.anim[0]) && /inova-ca-orbita/.test(visto.anim[1]) && /inova-ca-barra/.test(visto.anim[2]) && visto.nome === 'INOVA', 'espera: aparece a animação do INOVA (fundo roxo, estrela pulsando, anel girando, barra correndo) no lugar do texto seco', J(visto));
  check(!!visto && /Carregando seus dados/.test(visto.leitor || ''), 'espera: o texto "Carregando seus dados..." continua disponível para leitores de tela', J(visto));
  await tid(p, 'menu-inferior').waitFor({ timeout: 20000 }); const dur = Date.now() - t0;
  check(dur < 5500, 'velocidade: com 250 ms por chamada o app abre em ' + dur + ' ms (em fila seriam 28+ chamadas ≈ 7 s só de rede)', String(dur));
  check(maxSimultaneas >= 6, 'velocidade: as leituras do servidor saem em paralelo (até ' + maxSimultaneas + ' ao mesmo tempo)', String(maxSimultaneas));
  check(erros.length === 0, 'nenhum erro de JavaScript', J(erros));
  console.log('\n' + ok + ' OK, ' + falhas + ' falharam'); await browser.close(); srv.close(); process.exit(falhas ? 1 : 0);
})();
