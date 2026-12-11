// BARRA INFERIOR DE VIDRO: bolha que segue o dedo (lupa), vibração por aba, mola ao soltar, toque simples, barra que encolhe ao rolar e reduzir movimento.
// (cabeçalho herdado do teste de animações)
// troca de aba com animação (direção), indicador que desliza no menu e o "arrastar para o lado" (acompanha o dedo, mola, fim da fila, áreas que não devem trocar).
// NÃO testável aqui: a sensação no iPhone real (fluidez, mola, vibração do aparelho).
const { chromium } = require('playwright'); const fs = require('fs');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_vidro.html'; const SAIDA = '/tmp/cb/e2e'; fs.mkdirSync(SAIDA, { recursive: true });
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor(); const J = JSON.stringify;
const btn = (p, n) => p.getByRole('button', { name: n, exact: true }); const corpo = (p) => p.locator('body').innerText(); const tid = (p, id) => p.locator(`[data-testid="${id}"]`);
const espera = (p, ms) => p.waitForTimeout(ms);
async function aparelho(browser, { reduzir = false } = {}) {
  const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: 420, height: 900 }, hasTouch: true, reducedMotion: reduzir ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.__erros = []; page.on('pageerror', (e) => { page.__erros.push(e.message); if (process.env.DEBUG_E2E) console.log('PAGEERROR', e.message); });
  await page.exposeFunction('__sb', (op, p) => servidor.rpc(op, p)); await page.addInitScript(require('./auxiliar_conta_salva.cjs')); await page.goto('file://' + HTML);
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


const bolha = (p) => p.evaluate(() => { const i = document.querySelector('[data-testid="nav-indicador"]'); const r = i.getBoundingClientRect(); const m = /scale\(([\d.]+)\)/.exec(i.style.transform); const l = document.querySelector('[data-testid="nav-lupa"]'); return { cx: r.left + r.width / 2, w: r.width, s: m ? parseFloat(m[1]) : 1, filtro: (l ? getComputedStyle(l).filter : 'none'), arrastando: i.getAttribute('data-arrastando') }; });
const centroItem = (p, id) => p.evaluate((id) => { const b = document.querySelector('[data-nav-id="' + id + '"]'); const r = b.getBoundingClientRect(); return r.left + r.width / 2; }, id);
(async () => {
  const browser = await chromium.launch(); const A = 'vidro@teste.com';
  const d1 = await aparelho(browser); const p1 = d1.page; const cdp = d1.cdp;
  await cadastrar(p1, A, 'senhaVidro123'); await responderPerguntas(p1); await p1.locator('[data-testid="menu-inferior"]').waitFor(); await espera(p1, 900);
  await p1.evaluate(() => { window.__vib = []; navigator.vibrate = (v) => { window.__vib.push(v); return true; }; });
  // ---- visual da barra
  const est = await p1.evaluate(() => { const n = document.querySelector('[data-testid="menu-inferior"]'); const c = getComputedStyle(n); const r = n.getBoundingClientRect(); return { raio: c.borderTopLeftRadius, blur: c.backdropFilter || c.webkitBackdropFilter, esq: r.left, dir: window.innerWidth - r.right, base: window.innerHeight - r.bottom, bg: c.backgroundColor }; });
  check(parseFloat(est.raio) >= 30 && /blur\(24px\)/.test(est.blur) && /saturate\(1\.8\)|saturate\(180%\)/.test(est.blur), 'barra: pílula de vidro (blur 24px + saturate 180%)', J(est));
  const nitido = await p1.evaluate(() => { const b = document.querySelector('[data-testid="abrir-caixa-leitor"]'); const c = b && getComputedStyle(b); const ic = document.querySelector('.inova-vidro-grupo svg'); return { sombraTexto: c && c.textShadow, opac: c && c.opacity, filtroIcone: ic && getComputedStyle(ic).filter, itens: document.querySelectorAll('[data-testid="menu-inferior"] [data-nav-id="dashboard"]').length, textosAba: [...document.querySelectorAll('[data-testid="menu-inferior"] .nav-rotulo')].filter((e) => e.textContent === 'Início').length }; });
  check(nitido.sombraTexto === 'none' && nitido.filtroIcone === 'none' && parseFloat(nitido.opac) >= 0.75, 'vidro nítido: botões de vidro sem sombra no texto, sem filtro nos ícones e botão desativado legível (opacidade >= 0,75)', J(nitido));
  check(nitido.textosAba === 1, 'barra: o nome da aba aparece UMA vez (sem cópia deslocada, que deixava o texto empastado)', J(nitido));
  check(est.esq >= 15.5 && est.dir >= 15.5 && est.base >= 15.5, 'barra: flutuante, afastada ~16px das bordas e do fundo', J(est));
  const folgas = await p1.evaluate(() => { const r = [...document.querySelectorAll('[data-testid="menu-inferior"] [data-nav-id] .nav-rotulo')].map((e) => { const b = e.getBoundingClientRect(); const t = document.createRange(); t.selectNodeContents(e); const c = t.getBoundingClientRect(); return { l: c.left, r: c.right }; }); return r.slice(1).map((x, i) => Math.round(x.l - r[i].r)); });
  check(folgas.length >= 3 && folgas.every((g) => g >= 8), 'barra: os nomes das abas (ex.: Orçamentos / Investimentos) têm pelo menos 8px de espaço entre si, sem grudar', J(folgas));
  const cobre = await p1.evaluate(() => { const b = document.querySelector('[data-testid="nav-indicador"]').getBoundingClientRect(); const it = document.querySelector('[data-nav-id][aria-current="page"]'); const r = it.querySelector('.nav-rotulo'); const c = document.createRange(); c.selectNodeContents(r); const t = c.getBoundingClientRect(); const ic = it.querySelector('svg').getBoundingClientRect(); return { folgaBaixo: Math.round(b.bottom - t.bottom), folgaCima: Math.round(ic.top - b.top), folgaLados: Math.round(Math.min(t.left - b.left, b.right - t.right)) }; });
  check(cobre.folgaBaixo >= 8 && cobre.folgaCima >= 4 && cobre.folgaLados >= 0, 'bolha: cobre o ícone e o nome da aba INTEIROS (sobra espaço embaixo, em cima e dos lados)', J(cobre));
  const m0 = await p1.evaluate(() => { const e = document.querySelector('[data-testid="metricas-inicio"]'); return e ? e.getBoundingClientRect().height : -1; });
  check(m0 > 120, 'métricas: o bloco "Métricas" do Início começa aberto', String(m0));
  await tid(p1, 'metricas-inicio-alternar').click(); await p1.waitForTimeout(500);
  const m1 = await p1.evaluate(() => { const e = document.querySelector('[data-testid="metricas-inicio"]'); let ls = null; try { ls = localStorage.getItem('inova-metricas-inicio'); } catch (er) { /* ok */ } return { h: e.getBoundingClientRect().height, a: e.getAttribute('data-aberto'), ls, vis: [...e.querySelectorAll('div')].some((d) => /Vendas de hoje/.test(d.textContent) && d.offsetHeight > 0 && d.getBoundingClientRect().height > 5 && getComputedStyle(d.parentElement).gridTemplateRows !== '0px') }; });
  check(m1.a === '0' && m1.h < 60 && m1.ls === '0', 'métricas: tocar em "Métricas" RECOLHE os cartões (sobra só o cabeçalho) e a escolha fica guardada', J(m1));
  await tid(p1, 'metricas-inicio-alternar').click(); await p1.waitForTimeout(500);
  const m2 = await p1.evaluate(() => document.querySelector('[data-testid="metricas-inicio"]').getBoundingClientRect().height);
  check(m2 > 120, 'métricas: tocar de novo ABRE e mostra os cartões', String(m2));
  const b0 = await bolha(p1); check(Math.abs(b0.cx - await centroItem(p1, 'dashboard')) < 2 && b0.s === 1, 'bolha: começa sobre a aba ativa, no tamanho normal', J(b0));
  // ---- toque simples: a bolha vai até a aba com mola
  await p1.evaluate(() => window.scrollTo(0, 0)); await p1.waitForTimeout(450); await p1.locator('[data-nav-id="produtos"]').tap(); await espera(p1, 1000); const b1 = await bolha(p1);
  check(await abaAtiva(p1) === 'produtos' && Math.abs(b1.cx - await centroItem(p1, 'produtos')) < 2 && b1.s === 1, 'toque simples: a bolha encaixa na aba tocada', J(b1));
  const FV = process.env.FOTOS_VIDRO || ''; const fv = async (n) => { if (FV) { await espera(p1, 500); await p1.screenshot({ path: FV + '/' + n + '.png' }); } };
  if (FV) { await p1.evaluate(() => { document.documentElement.setAttribute('data-tema', 'escuro'); window.scrollTo(0, 99999); }); await fv('vazio-produtos-escuro'); await p1.evaluate(() => document.documentElement.removeAttribute('data-tema')); }
  // ---- TELAS VAZIAS animadas (conta nova: sem produtos nem clientes)
  const estados = () => p1.evaluate(() => [...document.querySelectorAll('[data-testid="vazio-produtos-icones"] .inova-vazio-ic')].map((e) => e.getAttribute('data-estado')).join(','));
  await tid(p1, 'vazio-produtos').waitFor(); const e0 = await estados(); await espera(p1, 2300); const e1 = await estados();
  check(e0.split(',').length === 4 && e0.startsWith('ativo') && e1 !== e0 && e1.split(',')[1] === 'ativo', 'PRODUTOS vazio: 4 desenhos (caixa, carrinho, etiqueta, código) que trocam sozinhos a cada ~2 s', J({ e0, e1 }));
  const vz = await p1.evaluate(() => { const c = document.querySelector('[data-testid="vazio-produtos-icones"]'); const r = getComputedStyle(c); const b = document.querySelector('[data-testid="vazio-produtos-botao"]'); const rb = getComputedStyle(b); return { raio: r.borderTopLeftRadius, bg: r.backgroundColor, br: rb.borderTopLeftRadius, tx: document.querySelector('[data-testid="vazio-produtos"]').innerText }; });
  check(parseFloat(vz.raio) >= 30 && /139, 47, 245/.test(vz.bg) && parseFloat(vz.br) >= 30 && /Nenhum produto ainda/.test(vz.tx) && /Cadastre seu primeiro produto e comece a vender/.test(vz.tx) && /Cadastrar produto/.test(vz.tx), 'PRODUTOS vazio: quadrado arredondado roxo claro, título, texto e botão grande "Cadastrar produto"', J(vz));
  await tid(p1, 'vazio-produtos-exemplos').click(); await tid(p1, 'vazio-produtos-lista').waitFor(); check(/Coca-Cola 2L/.test(await tid(p1, 'vazio-produtos-lista').innerText()), 'PRODUTOS vazio: "Ver exemplos ›" mostra exemplos na tela');
  await tid(p1, 'vazio-produtos-botao').click(); await p1.getByText('Salvar').first().waitFor().catch(() => {}); check(await p1.locator('.inova-modal').count() > 0 || await p1.locator('[role="dialog"]').count() > 0 || /Nome/.test(await corpo(p1)), 'PRODUTOS vazio: o botão abre o cadastro de produto', '');
  await p1.keyboard.press('Escape'); await p1.locator('.inova-modal-fundo').last().click({ position: { x: 3, y: 3 } }).catch(() => {}); await espera(p1, 400);
  await p1.evaluate(() => document.documentElement.setAttribute('data-tema', 'claro')); await fv('vazio-produtos-claro');
  await p1.evaluate(() => window.scrollTo(0, 0)); await p1.waitForTimeout(450); await p1.locator('[data-nav-id="clientes"]').tap(); await tid(p1, 'vazio-clientes').waitFor(); await fv('vazio-clientes-claro'); check(/Seus clientes aparecem aqui/.test(await tid(p1, 'vazio-clientes').innerText()) && (await tid(p1, 'vazio-clientes-botao').count()) === 1, 'CLIENTES vazio: "Seus clientes aparecem aqui" com botão de cadastrar');
  await p1.evaluate(() => window.scrollTo(0, 0)); await p1.waitForTimeout(450); await p1.locator('[data-nav-id="produtos"]').tap(); await espera(p1, 600);
  // ---- arrastar a bolha com o dedo
  await p1.evaluate(() => window.scrollTo(0, 0)); await p1.waitForTimeout(450); await p1.locator('[data-nav-id="dashboard"]').tap(); await espera(p1, 900); await p1.evaluate(() => { window.__vib = []; });
  const ini = await centroItem(p1, 'dashboard'), y = await p1.evaluate(() => { const r = document.querySelector('[data-testid="menu-inferior"]').getBoundingClientRect(); return r.top + r.height / 2; });
  const fim = await centroItem(p1, 'clientes') + 6; let meio = null, visitadas = [];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: ini, y }] });
  for (let i = 1; i <= 14; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: ini + (fim - ini) * i / 14, y }] }); await pausa(30); const a = await abaAtiva(p1); if (visitadas[visitadas.length - 1] !== a) visitadas.push(a); if (i === 7) { meio = await bolha(p1); await p1.screenshot({ path: SAIDA + '/vidro-arrastando.png' }); } }
  await espera(p1, 500); const noFim = await bolha(p1);
  check(noFim.s === 1, 'arrastar: com o dedo parado a bolha continua no tamanho normal (a troca de aba não a desmancha)', J(noFim));
  check(meio && meio.arrastando === '1' && meio.s === 1, 'arrastar: a bolha NÃO cresce nem distorce (texto nítido, sem borrão) enquanto o dedo está na tela', J(meio));
  check(Math.abs(noFim.cx - fim) < 3, 'arrastar: a bolha acompanha o dedo em tempo real (sem atraso)', J({ bolha: noFim.cx, dedo: fim }));
  check(visitadas.join() === 'dashboard,clientes', 'arrastar: a tela troca para a aba sob a bolha (Início → Clientes)', J(visitadas));
  const vib = await p1.evaluate(() => window.__vib.slice());
  check(vib.filter((v) => v === 8).length === 1, 'arrastar: vibração leve (8 ms) a cada aba que passa', J(vib));
  check(!/url\(/.test(meio.filtro || ''), 'arrastar: sem filtro de distorção (nada de texto embaraçado)', J(meio.filtro));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await espera(p1, 1100);
  const solta = await bolha(p1);
  check(solta.s === 1 && solta.arrastando === '0' && Math.abs(solta.cx - await centroItem(p1, 'clientes')) < 2, 'soltar: a bolha encaixa na aba mais próxima e volta ao tamanho normal (mola)', J(solta));
  // ---- soltar entre duas abas encaixa na mais próxima
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: await centroItem(p1, 'clientes'), y }] });
  const entre = (await centroItem(p1, 'clientes')) - 84 * 0.4;
  for (let i = 1; i <= 6; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: await centroItem(p1, 'clientes') + (entre - await centroItem(p1, 'clientes')) * i / 6, y }] }); await pausa(30); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await espera(p1, 1100);
  check(await abaAtiva(p1) === 'clientes' && Math.abs((await bolha(p1)).cx - await centroItem(p1, 'clientes')) < 2, 'soltar a menos da metade do caminho: volta para a aba de onde saiu', J(await bolha(p1)));
  // ---- encostar na ponta da barra: ela rola e a bolha continua avançando
  const rBar = await p1.evaluate(() => { const r = document.querySelector('.nav-scroll').getBoundingClientRect(); return { l: r.left, r: r.right }; });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: await centroItem(p1, 'clientes'), y }] });
  for (let i = 1; i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: await centroItem(p1, 'clientes') + (rBar.r - 8 - await centroItem(p1, 'clientes')) * Math.min(1, i / 4), y }] }); await pausa(40); }
  await espera(p1, 600); const aposRolar = await abaAtiva(p1);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await espera(p1, 1100);
  check(!['dashboard', 'clientes', 'produtos'].includes(aposRolar), 'arrastar até a ponta: a barra rola sozinha e a bolha passa para as abas seguintes', J(aposRolar));
  check(Math.abs((await bolha(p1)).cx - await centroItem(p1, await abaAtiva(p1))) < 2, 'depois de rolar, a bolha encaixa certinho na aba final', J(await bolha(p1)));
  // ---- arrastar a TELA troca de aba e a bolha acompanha
  await arrastar(cdp, [300, 420], [120, 420], { passos: 8, dt: 20 }); await espera(p1, 1100);
  const ab2 = await abaAtiva(p1); check(ab2 !== 'produtos' && Math.abs((await bolha(p1)).cx - await centroItem(p1, ab2)) < 2, 'arrastar a TELA: troca de aba e a bolha da barra acompanha sincronizada', J({ ab2, bolha: await bolha(p1) }));
  // ---- rolar: encolhe (só ícones) e volta
  await p1.evaluate(() => { const e = document.createElement('div'); e.id = 'zz-alto'; e.style.height = '2400px'; document.querySelector('[data-testid="area-principal"]').appendChild(e); });
  await p1.mouse.wheel(0, 500); await espera(p1, 500); await p1.mouse.wheel(0, 500); await espera(p1, 600);
  const enc = await p1.evaluate(() => ({ c: document.querySelector('[data-testid="menu-inferior"]').getAttribute('data-compacta'), op: getComputedStyle(document.querySelector('[data-testid="menu-inferior"]')).opacity, mini: getComputedStyle(document.querySelector('[data-testid="menu-mini"]')).opacity, y: window.scrollY }));
  check(enc.c === '1' && Number(enc.op) < 0.05 && Number(enc.mini) > 0.95, 'rolar para baixo: a barra encolhe num botão redondo só com o ícone da aba', J(enc));
  await p1.mouse.wheel(0, -400); await espera(p1, 700);
  const volta = await p1.evaluate(() => ({ c: document.querySelector('[data-testid="menu-inferior"]').getAttribute('data-compacta'), op: getComputedStyle(document.querySelector('[data-testid="menu-inferior"]')).opacity }));
  check(volta.c === '0' && Number(volta.op) > 0.9, 'rolar para cima: a barra volta ao normal', J(volta));
  // ---- tema escuro: vidro translúcido
  await p1.evaluate(() => window.scrollTo(0, 0)); await p1.evaluate(() => document.documentElement.setAttribute('data-tema', 'escuro')); await espera(p1, 400);
  const esc = await p1.evaluate(() => getComputedStyle(document.querySelector('[data-testid="menu-inferior"]')).backgroundColor); check(/rgba\(255, 255, 255, 0\.08\)/.test(esc), 'escuro: barra de vidro rgba(255,255,255,0.08)', esc);
  check(p1.__erros.length === 0, 'nenhum erro de JavaScript na página', J(p1.__erros));
  // ---- menos movimento: sem molas nem lupa
  const d2 = await aparelho(browser, { reduzir: true }); const p2 = d2.page; await p2.addInitScript(() => { navigator.vibrate = () => true; });
  await cadastrar(p2, 'vidro2@teste.com', 'senhaVidro123'); await responderPerguntas(p2); await p2.locator('[data-testid="menu-inferior"]').waitFor(); await espera(p2, 600);
  await p2.locator('[data-nav-id="clientes"]').tap(); await espera(p2, 80); const r1 = await bolha(p2);
  check(Math.abs(r1.cx - await centroItem(p2, 'clientes')) < 2 && r1.s === 1, 'menos movimento: a bolha vai direto à aba, sem mola nem ampliação', J(r1));
  await p2.locator('[data-nav-id="produtos"]').tap(); await tid(p2, 'vazio-produtos').waitFor(); await espera(p2, 2600); const par = await p2.evaluate(() => [...document.querySelectorAll('[data-testid="vazio-produtos-icones"] .inova-vazio-ic')].map((e) => e.getAttribute('data-estado')).join(','));
  check(par.startsWith('ativo,espera'), 'menos movimento: os desenhos da tela vazia ficam parados', par);
  console.log('\n' + ok + ' OK, ' + falhas + ' falharam'); await browser.close(); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.log('ERRO', e.message); process.exit(1); });
