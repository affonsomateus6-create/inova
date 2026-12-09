// PEDIDO DO IPHONE (tela de 390px): menu que encolhe e cabe, deslize em carrossel, Editar/Excluir do cliente, Face ID OU senha, buscas, faixa da barra de status.
// (cabeçalho herdado) AJUSTES VISUAIS/SEGURANÇA: deslize que segue o dedo, Trocar plano em Configurações, vidro transparente, ocultar valores, Face ID/digital.
// (cabeçalho herdado) BARRA INFERIOR DE VIDRO: bolha que segue o dedo (lupa), vibração por aba, mola ao soltar, toque simples, barra que encolhe ao rolar e reduzir movimento.
// (cabeçalho herdado do teste de animações)
// troca de aba com animação (direção), indicador que desliza no menu e o "arrastar para o lado" (acompanha o dedo, mola, fim da fila, áreas que não devem trocar).
// NÃO testável aqui: a sensação no iPhone real (fluidez, mola, vibração do aparelho).
const { chromium } = require('playwright'); const fs = require('fs');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_iphone.html'; const SAIDA = '/tmp/cb/e2e'; fs.mkdirSync(SAIDA, { recursive: true });
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
const http = require('http'); const HTML_HTTP = '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>';
const srv = http.createServer((q, r) => { if (q.url.startsWith('/bundle.js')) { r.setHeader('content-type', 'text/javascript'); r.end(fs.readFileSync(BUNDLE)); } else { r.setHeader('content-type', 'text/html'); r.end(HTML_HTTP); } });
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor(); const J = JSON.stringify;
const btn = (p, n) => p.getByRole('button', { name: n, exact: true }); const corpo = (p) => p.locator('body').innerText(); const tid = (p, id) => p.locator(`[data-testid="${id}"]`);
const espera = (p, ms) => p.waitForTimeout(ms);
async function aparelho(browser, { reduzir = false } = {}) {
  const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: reduzir ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.__erros = []; page.on('pageerror', (e) => { page.__erros.push(e.message); if (process.env.DEBUG_E2E) console.log('PAGEERROR', e.message); });
  await page.exposeFunction('__sb', (op, p) => servidor.rpc(op, p)); await page.goto('http://localhost:' + srv.address().port + '/');
  const cdp = await ctx.newCDPSession(page); return { ctx, page, cdp };
}
async function cadastrar(p, email, senha) {
  await p.getByText('Crie sua conta agora').waitFor(); await p.getByTestId('cad-nome').fill('Teste da Silva'); await p.getByTestId('cad-loja').fill('Loja Roxa'); await p.getByTestId('auth-email').fill(email); await p.getByTestId('cad-senha').fill(senha); await p.getByTestId('cad-confirmar').fill(senha); await btn(p, 'Criar conta').click();
}
async function responderPerguntas(p) {
  await p.getByText('Pular por enquanto').waitFor();
  for (let i = 0; i < 8; i++) { const tx = await corpo(p); if (/Você já tem um negócio\?/.test(tx)) { await p.getByText('Sim, já tenho um negócio').click(); await btn(p, 'Continuar').click(); } else if (/Com o que você trabalha\?/.test(tx)) { await p.getByText('Loja ou comércio').click(); await btn(p, 'Continuar').click(); } else if (/Quantas pessoas/.test(tx)) { await p.getByText('Somente eu').click(); await btn(p, 'Concluir').click(); } else if (await tid(p, 'boas-vindas').count()) break; await p.waitForTimeout(350); }
}
// toque de verdade: começa, move em passos (com pausa entre eles) e solta
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
async function arrastar(cdp, [x0, y0], [x1, y1], { passos = 8, dt = 18, aoMeio = null, soltar = true } = {}) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
  for (let i = 1; i <= passos; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * i / passos, y: y0 + (y1 - y0) * i / passos }] }); await pausa(dt); if (aoMeio && i === Math.ceil(passos / 2)) await aoMeio(); }
  if (soltar) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
const estilo = (p) => p.evaluate(() => { const e = document.querySelector('.tab-content'); return { transform: e.style.transform, opacity: e.style.opacity, dir: getComputedStyle(e).getPropertyValue('--aba-dir').trim(), anims: e.getAnimations().map(a => a.animationName) }; });
const abaAtiva = (p) => p.evaluate(() => { const b = document.querySelector('[data-nav-id][aria-current="page"]'); return b && b.getAttribute('data-nav-id'); });
const tx = (t) => { const m = /translate3d\((-?[\d.]+)px/.exec(t || ''); return m ? parseFloat(m[1]) : 0; };


const bolha = (p) => p.evaluate(() => { const i = document.querySelector('[data-testid="nav-indicador"]'); const r = i.getBoundingClientRect(); const m = /scale\(([\d.]+)\)/.exec(i.style.transform); const l = document.querySelector('[data-testid="nav-lupa"]'); return { cx: r.left + r.width / 2, w: r.width, s: m ? parseFloat(m[1]) : 1, filtro: getComputedStyle(l).filter, arrastando: i.getAttribute('data-arrastando') }; });
const centroItem = (p, id) => p.evaluate((id) => { const b = document.querySelector('[data-nav-id="' + id + '"]'); const r = b.getBoundingClientRect(); return r.left + r.width / 2; }, id);
(async () => {
  await new Promise((r) => srv.listen(0, r));
  const browser = await chromium.launch(); const A = 'vidro@teste.com';
  const d1 = await aparelho(browser); const p1 = d1.page; const cdp = d1.cdp;
  await cadastrar(p1, A, 'senhaVidro123'); await responderPerguntas(p1); await p1.locator('[data-testid="menu-inferior"]').waitFor(); await espera(p1, 900);
  await p1.evaluate(() => { window.__vib = []; navigator.vibrate = (v) => { window.__vib.push(v); return true; }; });
  const campo = (p, rotulo) => p.locator(`div:has(> label:text-is("${rotulo}")) > input`).first();
  const irParaEntrar = async (p) => { await p.getByText('Entrar no INOVA').or(p.getByText('Crie sua conta agora')).first().waitFor(); if (await p.getByText('Crie sua conta agora').count()) { await p.getByRole('button', { name: 'Entrar', exact: true }).first().click(); await p.waitForSelector('text=Entrar no INOVA'); } };
  const nav = async (p, id) => { await p.evaluate((id) => document.querySelector('[data-nav-id="' + id + '"]').click(), id); await espera(p, 700); };
  const rolar = (p, y) => p.evaluate((y) => { window.scrollTo({ top: y, behavior: 'instant' }); }, y);
  const vp = { w: 390 };
  // ============ 1) MENU: cabem os 4 itens + Ajustes; encolhe num botão redondo ao rolar para baixo; volta ao subir/tocar/topo
  const geo = await p1.evaluate(() => { const n = document.querySelector('[data-testid="menu-inferior"]').getBoundingClientRect(); const sc = document.querySelector('.nav-scroll').getBoundingClientRect(); const aj = document.querySelector('[data-testid="botao-config"]').getBoundingClientRect(); const itens = ['dashboard', 'clientes', 'produtos', 'orcamentos'].map((id) => { const r = document.querySelector('[data-nav-id="' + id + '"]').getBoundingClientRect(); const lab = document.querySelector('[data-nav-id="' + id + '"] .nav-rotulo'); return { id, dentro: r.left >= sc.left - 1 && r.right <= sc.right + 1, rotuloCortado: lab.scrollWidth > lab.clientWidth + 1, tx: lab.textContent }; }); return { n: { l: n.left, r: n.right }, aj: { l: aj.left, r: aj.right }, itens, W: innerWidth, scrollW: document.documentElement.scrollWidth }; });
  check(geo.n.l >= 0 && geo.n.r <= geo.W && geo.aj.l >= 0 && geo.itens.every((i) => i.dentro && !i.rotuloCortado) && geo.scrollW <= geo.W, 'menu (390px): Ajustes + Início, Clientes, Produtos e Orçamentos aparecem INTEIROS, sem texto cortado e sem rolagem lateral da página', J(geo));
  await nav(p1, 'dashboard'); await rolar(p1, 0); await espera(p1, 300);
  const mini0 = await p1.evaluate(() => { const m = document.querySelector('[data-testid="menu-mini"]'); const c = getComputedStyle(m); const n = getComputedStyle(document.querySelector('[data-testid="menu-inferior"]')); return { op: c.opacity, w: m.getBoundingClientRect().width, durN: n.transitionDuration, ariaN: document.querySelector('[data-testid="menu-inferior"]').getAttribute('aria-hidden') }; });
  check(Number(mini0.op) === 0 && mini0.ariaN === null, 'menu: no topo o botão redondo está escondido e o menu inteiro aparece', J(mini0));
  await rolar(p1, 6); await espera(p1, 350); const peq = await p1.evaluate(() => document.querySelector('[data-testid="menu-inferior"]').getAttribute('data-compacta'));
  check(peq === '0', 'menu: rolar só ~6px NÃO encolhe (só reage depois de ~10px)', peq);
  await rolar(p1, 260); await espera(p1, 500);
  const enc = await p1.evaluate(() => { const m = document.querySelector('[data-testid="menu-mini"]'); const r = m.getBoundingClientRect(); const n = document.querySelector('[data-testid="menu-inferior"]'); const cn = getComputedStyle(n); return { c: n.getAttribute('data-compacta'), opN: cn.opacity, op: getComputedStyle(m).opacity, w: Math.round(r.width), h: Math.round(r.height), raio: getComputedStyle(m).borderRadius, dentro: r.right <= innerWidth && r.bottom <= innerHeight && r.left >= 0, temIcone: !!m.querySelector('svg'), rotulos: m.innerText.trim(), dur: cn.transitionDuration, inert: n.hasAttribute('inert') }; });
  check(enc.c === '1' && Number(enc.opN) < 0.05 && Number(enc.op) > 0.95 && enc.w === 52 && enc.h === 52 && /50%|26px/.test(enc.raio) && enc.dentro && enc.temIcone && enc.rotulos === '' && enc.inert, 'menu: rolando para baixo vira UM botão redondo pequeno (52px) só com o ícone da aba atual, sem nomes e sem os outros ícones', J(enc));
  check(/0\.2[0-9]*s/.test(enc.dur) || /0\.3s/.test(enc.dur), 'menu: transição de 200–300 ms', enc.dur);
  const icDash = await p1.evaluate(() => document.querySelector('[data-testid="menu-mini"]').innerHTML);
  await rolar(p1, 250); await espera(p1, 200); await p1.evaluate(() => { document.querySelector('[data-testid="menu-mini"]').click(); }); await espera(p1, 500);
  check((await p1.evaluate(() => document.querySelector('[data-testid="menu-inferior"]').getAttribute('data-compacta'))) === '0', 'menu: tocar no botão redondo traz o menu inteiro de volta');
  await rolar(p1, 400); await espera(p1, 400); await rolar(p1, 380); await espera(p1, 500);
  check((await p1.evaluate(() => document.querySelector('[data-testid="menu-inferior"]').getAttribute('data-compacta'))) === '0', 'menu: rolar um pouco para CIMA já traz o menu de volta');
  await rolar(p1, 700); await espera(p1, 400); await rolar(p1, 0); await espera(p1, 500);
  check((await p1.evaluate(() => document.querySelector('[data-testid="menu-inferior"]').getAttribute('data-compacta'))) === '0', 'menu: chegar no topo da página traz o menu de volta');
  await nav(p1, 'clientes'); await rolar(p1, 0); await espera(p1, 300); await rolar(p1, 300); await espera(p1, 500); const icCli = await p1.evaluate(() => document.querySelector('[data-testid="menu-mini"]').innerHTML);
  check(icCli !== icDash, 'menu: o ícone do botão redondo muda conforme a aba atual');
  await rolar(p1, 0); await espera(p1, 400); await nav(p1, 'dashboard');

  // ============ 6) faixa da barra de status
  const faixa = await p1.evaluate(() => { const e = document.querySelector('[data-testid="safe-top"]'); const c = getComputedStyle(e); return { pos: c.position, z: c.zIndex, bg: c.backgroundColor, ev: c.pointerEvents, pad: getComputedStyle(document.querySelector('.tab-content').parentElement).paddingTop }; });
  check(faixa.pos === 'fixed' && Number(faixa.z) >= 41 && faixa.bg !== 'rgba(0, 0, 0, 0)' && faixa.ev === 'none', 'Início: existe uma faixa fixa (altura = barra de status do iPhone) com a cor do fundo, por cima do conteúdo que rola — nada mais "flutua" ali', J(faixa));
  const flut = await p1.evaluate(() => { const els = [...document.querySelectorAll('*')].filter((e) => { const p = getComputedStyle(e).position; return (p === 'sticky' || p === 'fixed') && !e.closest('[data-testid="menu-inferior"],[data-testid="menu-mini"],[data-testid="safe-top"]'); }); return els.map((e) => e.getAttribute('data-testid') || e.className || e.tagName); });
  check(!flut.some((x) => /fat-mes|modo/.test(String(x))), 'Início: o botão "Por dia" não é fixo nem "sticky" (rola junto com o card)', J(flut));

  // ============ 2) DESLIZE em carrossel
  await rolar(p1, 0); await nav(p1, 'dashboard'); await espera(p1, 600);
  const Y = 520; const seg = async (dx, { passos = 10, dt = 16 } = {}) => { const xs = dx < 0 ? 330 : 60; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: xs, y: Y }] }); const traj = []; for (let i = 1; i <= passos; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: xs + dx * i / passos, y: Y }] }); await pausa(dt); const e = await estilo(p1); traj.push([Math.round(dx * i / passos), tx(e.transform)]); } return traj; };
  const traj1 = await seg(-90); const meio = await estilo(p1);
  const trav = traj1.filter(([d, t]) => t !== 0); const passos1 = trav.slice(1).map((q, i) => Math.round((q[1] - trav[i][1]) - (q[0] - trav[i][0])));
  const erro1 = Math.max(...passos1.map(Math.abs)), folga = Math.abs(tx(meio.transform) - -90);
  check(trav.length >= 6 && erro1 <= 1 && folga <= 20, 'deslize: a tela acompanha o dedo em tempo real, 1 para 1 (erro por passo ' + erro1 + 'px, folga inicial ' + folga + 'px), como num carrossel', J(traj1));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await espera(p1, 600);
  check((await abaAtiva(p1)) === 'dashboard' && (await estilo(p1)).transform === '', 'deslize: soltou com menos de 30% da largura (90px de 390) => volta suave e continua em Início');
  await seg(-200); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await espera(p1, 900);
  check((await abaAtiva(p1)) === 'clientes', 'deslize: arrastou mais de 30% (200px) para a ESQUERDA => vai para a próxima aba do menu (Clientes)');
  await seg(200); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await espera(p1, 900);
  check((await abaAtiva(p1)) === 'dashboard', 'deslize: arrastou 200px para a DIREITA => volta para a aba anterior (Início)');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 300, y: Y }] }); for (let i = 1; i <= 3; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 300 - i * 25, y: Y }] }); await pausa(12); } await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await espera(p1, 900);
  check((await abaAtiva(p1)) === 'clientes', 'deslize: movimento RÁPIDO (peteleco de 75px) também troca de aba');
  const traj2 = await seg(120); const fim = tx((await estilo(p1)).transform); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await espera(p1, 900);
  await nav(p1, 'dashboard'); await espera(p1, 600); const trajB = await seg(160); const elast = tx((await estilo(p1)).transform); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await espera(p1, 700);
  check(elast > 0 && elast <= 56 && (await abaAtiva(p1)) === 'dashboard', 'deslize: na primeira aba, arrastar para a direita só estica de leve (elástico ' + Math.round(elast) + 'px) e volta', String(elast));
  // vertical: só rola
  await rolar(p1, 0); await espera(p1, 300); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 600 }] }); let tvmax = 0; for (let i = 1; i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200 + i * 2, y: 600 - i * 30 }] }); await pausa(16); tvmax = Math.max(tvmax, Math.abs(tx((await estilo(p1)).transform))); } await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await espera(p1, 500);
  const yf = await p1.evaluate(() => scrollY);
  check((await abaAtiva(p1)) === 'dashboard' && tvmax === 0 && yf > 50, 'deslize: movimento mais para cima/baixo só ROLA a página (rolou ' + Math.round(yf) + 'px) e não mexe na aba', J({ tvmax, yf }));
  await rolar(p1, 0); await espera(p1, 400);
  const sty = await p1.evaluate(() => getComputedStyle(document.querySelector('.tab-content').parentElement).touchAction);
  check(/pan-y/.test(sty), 'deslize: a área usa touch-action pan-y (o navegador só cuida da rolagem vertical; o horizontal é nosso, sem travar)', sty);

  // ============ 3) cliente: Editar/Excluir dentro do card
  await nav(p1, 'clientes');
  const novoCli = async (nome, tel, end) => { await btn(p1, 'Cliente').click(); await campo(p1, 'Nome').fill(nome); await campo(p1, 'Telefone').fill(tel); const e = p1.locator('div:has(> label:text-is("Endereço")) > input').first(); if (end && await e.count()) await e.fill(end); await tid(p1, 'cliente-salvar').click(); await espera(p1, 1200); };
  await novoCli('João Pereira de Albuquerque Montenegro Neto', '(11) 99981-2345', 'Rua das Palmeiras Imperiais de Cima, 1234, apto 56, Bairro Jardim Primavera');
  await novoCli('Maria Souza', '(21) 98877-6655', '');
  await novoCli('José Ângelo', '(31) 97766-5544', '');
  await p1.getByText('João Pereira de Albuquerque').first().click(); await tid(p1, 'cliente-acoes').waitFor(); await espera(p1, 800);
  const card = await p1.evaluate(() => { const a = document.querySelector('[data-testid="cliente-acoes"]'); const card = a.closest('div[style*="border-radius: 14px"]'); const cr = card.getBoundingClientRect(); const bs = [...a.querySelectorAll('button')].map((b) => { const r = b.getBoundingClientRect(); return { t: b.innerText.trim(), l: r.left, r: r.right, w: r.width, h: r.height }; }); return { cl: cr.left, cr: cr.right, bs, W: innerWidth, sw: document.documentElement.scrollWidth, abaixoNome: a.getBoundingClientRect().top > document.querySelector('[data-testid="cliente-acoes"]').parentElement.firstElementChild.getBoundingClientRect().bottom }; });
  check(card.bs.length === 2 && card.bs.every((b) => b.l >= card.cl && b.r <= card.cr - 8 && b.h <= 34) && card.sw <= card.W && card.abaixoNome && card.bs[0].t === 'Editar' && card.bs[1].t === 'Excluir', 'cliente: Editar e Excluir ficam juntos, pequenos, numa linha embaixo do nome/telefone e DENTRO do card (nome e endereço longos)', J(card));
  await tid(p1, 'cliente-editar').click(); await tid(p1, 'cliente-salvar').waitFor(); check(true, 'cliente: Editar abre o cadastro'); await p1.locator('.inova-modal > div').first().locator('button').click(); await espera(p1, 500);
  await tid(p1, 'cliente-excluir').click(); await p1.getByText('Excluir cliente').first().waitFor(); check(/Excluir João/.test(await corpo(p1)) || /não pode ser desfeita/.test(await corpo(p1)), 'cliente: Excluir PEDE CONFIRMAÇÃO antes de apagar');
  await p1.locator('.inova-modal').getByRole('button', { name: 'Voltar', exact: true }).click(); await espera(p1, 500); check((await tid(p1, 'cliente-acoes').count()) === 1, 'cliente: "Voltar" na confirmação não apaga');
  await tid(p1, 'cliente-excluir').click(); await p1.locator('.inova-modal').getByRole('button', { name: 'Excluir', exact: true }).click(); await espera(p1, 900);
  check(!/João Pereira/.test(await corpo(p1)) && /Maria Souza/.test(await corpo(p1)), 'cliente: confirmando, o cliente é apagado e a lista continua com os outros');
  await novoCli('João Pereira', '(11) 99981-2345', '');

  // ============ 5) BUSCAS
  const sem = await p1.evaluate(() => ({ lupa: document.querySelectorAll('.inova-vidro-grupo [data-icon="Search"]').length }));
  await nav(p1, 'dashboard'); const semLupa = await p1.evaluate(() => ({ lupa: document.querySelectorAll('.inova-vidro-grupo [data-icon="Search"], .inova-vidro-grupo button:has(svg[data-icon="Search"])').length, botoes: document.querySelectorAll('.inova-vidro-grupo button, .inova-vidro-grupo > div > button').length }));
  check(semLupa.lupa === 0, 'busca: a lupa saiu do topo da tela Início', J(semLupa));
  await nav(p1, 'clientes'); await tid(p1, 'clientes-busca').waitFor();
  const posB = await p1.evaluate(() => ({ busca: document.querySelector('[data-testid="clientes-busca"]').getBoundingClientRect().top, ranking: [...document.querySelectorAll('button')].find((b) => /Clientes que mais compram/.test(b.innerText)).getBoundingClientRect().top }));
  check(posB.busca < posB.ranking, 'busca: a barra de busca fica no TOPO da aba Clientes', J(posB));
  const lista = async () => (await p1.evaluate(() => document.body.innerText));
  await tid(p1, 'clientes-busca').fill('JOAO'); await espera(p1, 250); let l1 = await lista(); check(/João Pereira/.test(l1) && !/Maria Souza/.test(l1) && !/José Ângelo/.test(l1), 'busca Clientes: "JOAO" (maiúsculas, sem acento) acha "João"');
  await tid(p1, 'clientes-busca').fill('angelo'); await espera(p1, 250); l1 = await lista(); check(/José Ângelo/.test(l1) && !/João Pereira/.test(l1), 'busca Clientes: "angelo" acha "Ângelo"');
  await tid(p1, 'clientes-busca').fill('sou'); await espera(p1, 250); l1 = await lista(); check(/Maria Souza/.test(l1) && !/João Pereira/.test(l1), 'busca Clientes: aceita só parte do nome ("sou")');
  await tid(p1, 'clientes-busca').fill('99981'); await espera(p1, 250); l1 = await lista(); check(/João Pereira/.test(l1) && !/Maria Souza/.test(l1), 'busca Clientes: acha pelo telefone (pedaço dos números)');
  await tid(p1, 'clientes-busca').fill('11 99981'); await espera(p1, 250); l1 = await lista(); check(/João Pereira/.test(l1) && !/Maria Souza/.test(l1), 'busca Clientes: telefone com espaço também acha');
  await tid(p1, 'clientes-busca').fill(''); await espera(p1, 200);
  // Nova venda
  await nav(p1, 'dashboard'); await p1.getByRole('button', { name: /Nova Venda/ }).first().click(); await tid(p1, 'venda-cliente-busca').waitFor();
  await tid(p1, 'venda-cliente-busca').fill('mar'); await espera(p1, 250); const res1 = await tid(p1, 'venda-cliente-resultados').innerText(); check(/Maria Souza/.test(res1) && !/João/.test(res1), 'Nova Venda: "Buscar cliente" filtra enquanto digita ("mar" => só Maria)', res1);
  await tid(p1, 'venda-cliente-busca').fill('jo'); await espera(p1, 250); const res2 = await tid(p1, 'venda-cliente-resultados').innerText(); check(/João/.test(res2) && /José/.test(res2) && !/Maria/.test(res2), 'Nova Venda: a lista muda a cada letra ("jo" => João e José)', res2);
  await tid(p1, 'venda-cliente-busca').fill('zzzz'); await espera(p1, 250); check((await tid(p1, 'venda-cliente-nenhum').count()) === 1, 'Nova Venda: sem resultado mostra "Nenhum cliente encontrado."');
  await tid(p1, 'venda-cliente-busca').fill('maria'); await espera(p1, 250); await p1.locator('[data-testid^="venda-cliente-item-"]').first().click(); await espera(p1, 250);
  const sel = await p1.evaluate(() => { const s = document.querySelector('[data-testid="venda-cliente"]'); return s.options[s.selectedIndex].text; });
  check(sel === 'Maria Souza' && (await tid(p1, 'venda-cliente-busca').inputValue()) === '' && (await tid(p1, 'venda-cliente-resultados').count()) === 0, 'Nova Venda: tocar no resultado escolhe o cliente e fecha a lista', sel);
  await p1.keyboard.press('Escape'); await p1.evaluate(() => { const f = document.querySelector('.inova-modal-fundo'); if (f) f.click(); }); await espera(p1, 500);
  // Ajustes
  const abrirCfg = async () => { if (!(await tid(p1, 'config-hub').count())) { await tid(p1, 'botao-config').click(); await tid(p1, 'config-busca').waitFor(); } };
  const achar = async (q) => { await abrirCfg(); await tid(p1, 'config-busca').fill(q); await espera(p1, 250); return p1.evaluate(() => [...document.querySelectorAll('[data-testid^="config-busca-item-"]')].map((e) => e.getAttribute('data-testid').replace('config-busca-item-', ''))); };
  const casos = [['inicio', 'aba-dashboard'], ['INÍCIO', 'aba-dashboard'], ['produtos', 'aba-produtos'], ['estoque', 'aba-produtos'], ['cobranca', 'aba-cobranca'], ['cobr', 'aba-cobranca'], ['funcionarios', 'equipe-cfg'], ['funcionarios', 'aba-equipe'], ['relatorio', 'aba-financeiro'], ['Relatório', 'aba-financeiro'], ['pix', 'pix'], ['tema escuro', 'aparencia'], ['backup', 'exportar']];
  for (const [q, esperado] of casos) { const r = await achar(q); check(r.includes(esperado), 'Ajustes: buscar "' + q + '" acha ' + esperado, J(r)); }
  const nada = await achar('zzzzqq'); check(nada.length === 0 && (await tid(p1, 'config-busca-nenhum').count()) === 1, 'Ajustes: busca sem resultado mostra "Nenhuma função encontrada."');
  await achar('estoque'); await tid(p1, 'config-busca-item-aba-produtos').click(); await espera(p1, 800);
  check((await tid(p1, 'config-tela').count()) === 0 && (await abaAtiva(p1)) === 'produtos', 'Ajustes: tocar no resultado "Produtos" fecha os ajustes e vai direto para a aba');
  await achar('funcionarios'); await tid(p1, 'config-busca-item-equipe-cfg').click(); await espera(p1, 600);
  check((await tid(p1, 'config-pagina-equipe').count()) === 1, 'Ajustes: tocar em "Senha do dono e equipe" abre essa página de ajustes'); await tid(p1, 'config-voltar').click(); await espera(p1, 300); await tid(p1, 'config-fechar').click(); await espera(p1, 400);

  // ============ 4) FACE ID OU senha
  await nav(p1, 'dashboard');
  await cdp.send('WebAuthn.enable'); const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await p1.reload(); await tid(p1, 'menu-inferior').waitFor(); await espera(p1, 1800);
  check((await tid(p1, 'tela-biometria').count()) === 0, 'Face ID: acabou de entrar com e-mail e senha => NÃO aparece a tela de Face ID depois (um OU outro)');
  await tid(p1, 'biometria-oferta').waitFor(); check(/Quer entrar com Face ID nas próximas vezes\?/.test(await tid(p1, 'biometria-oferta').innerText()) && (await tid(p1, 'biometria-oferta-agora-nao').count()) === 1 && /Sim/.test(await tid(p1, 'biometria-oferta-ativar').innerText()), 'Face ID: depois do primeiro acesso o app pergunta UMA vez "Quer entrar com Face ID nas próximas vezes?" (Sim / Agora não)');
  await tid(p1, 'biometria-oferta-ativar').click(); await espera(p1, 900); check((await tid(p1, 'biometria-oferta').count()) === 0, 'Face ID: "Sim" ativa (pede o Face ID do aparelho) e fecha a pergunta');
  await p1.reload(); await tid(p1, 'menu-inferior').waitFor(); await espera(p1, 600); check((await tid(p1, 'tela-biometria').count()) === 0, 'Face ID: recarregar logo depois de entrar com a senha também não bloqueia');
  await p1.evaluate(() => localStorage.removeItem('inova-login-fresco'));   // simula "fechou o app e abriu de novo mais tarde"
  await p1.reload(); await tid(p1, 'tela-biometria').waitFor();
  const tela = await tid(p1, 'tela-biometria').innerText(); const grande = await tid(p1, 'biometria-desbloquear').boundingBox();
  check(/Entrar com Face ID/.test(tela) && /Entrar com e-mail e senha/.test(tela) && grande.height >= 56 && grande.width >= 250, 'Face ID: nas próximas vezes a primeira tela mostra o botão GRANDE "Entrar com Face ID" e embaixo "Entrar com e-mail e senha"', J(grande));
  check((await tid(p1, 'menu-inferior').count()) === 0, 'Face ID: enquanto não confirmar, o app não aparece');
  await tid(p1, 'biometria-desbloquear').click(); await tid(p1, 'menu-inferior').waitFor({ timeout: 6000 }); check((await tid(p1, 'tela-biometria').count()) === 0 && !(await p1.getByTestId('auth-senha').count()), 'Face ID: se passar, entra direto no app, sem pedir senha');
  // falhou
  await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false }); await p1.evaluate(() => localStorage.removeItem('inova-login-fresco')); await p1.reload(); await tid(p1, 'tela-biometria').waitFor(); await tid(p1, 'biometria-desbloquear').click();
  await tid(p1, 'biometria-erro').waitFor({ timeout: 6000 }); await irParaEntrar(p1); check((await tid(p1, 'menu-inferior').count()) === 0 && (await tid(p1, 'auth-senha').count()) === 1, 'Face ID: se FALHAR ou for cancelado, mostra o login normal com e-mail e senha');
  await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: true });
  await tid(p1, 'auth-email').fill(A); await tid(p1, 'auth-senha').fill('senhaVidro123'); await btn(p1, 'Entrar').last().click();
  await tid(p1, 'menu-inferior').waitFor({ timeout: 12000 }); await espera(p1, 1200);
  check((await tid(p1, 'tela-biometria').count()) === 0, 'Face ID: quem entrou com e-mail e senha NÃO vê a tela de bloqueio depois');
  await p1.evaluate(() => { const o = document.querySelector('[data-testid="biometria-oferta"]'); }); await tid(p1, 'botao-config').click(); await tid(p1, 'config-item-biometria').waitFor(); check(/Ativado/.test(await tid(p1, 'biometria-estado').innerText()) && !/Desativado/.test(await tid(p1, 'biometria-estado').innerText()), 'Face ID: em Ajustes dá para ligar/desligar (aqui aparece Ativado)');
  await tid(p1, 'config-fechar').click(); await espera(p1, 300);
  // aparelho sem biometria
  await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId }); await p1.evaluate(() => localStorage.removeItem('inova-login-fresco')); await p1.reload(); await irParaEntrar(p1);
  check((await tid(p1, 'auth-senha').count()) === 1 && (await tid(p1, 'menu-inferior').count()) === 0, 'Face ID: aparelho SEM biometria => mostra o login com e-mail e senha normalmente');
  check(p1.__erros.length === 0, 'nenhum erro de JavaScript durante os testes', J(p1.__erros));
  console.log('\n' + ok + ' OK, ' + falhas + ' falharam'); await browser.close(); srv.close(); process.exit(falhas ? 1 : 0);
})();
