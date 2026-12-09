// AJUSTES VISUAIS/SEGURANÇA: deslize que segue o dedo, Trocar plano em Configurações, vidro transparente, ocultar valores, Face ID/digital.
// (cabeçalho herdado) BARRA INFERIOR DE VIDRO: bolha que segue o dedo (lupa), vibração por aba, mola ao soltar, toque simples, barra que encolhe ao rolar e reduzir movimento.
// (cabeçalho herdado do teste de animações)
// troca de aba com animação (direção), indicador que desliza no menu e o "arrastar para o lado" (acompanha o dedo, mola, fim da fila, áreas que não devem trocar).
// NÃO testável aqui: a sensação no iPhone real (fluidez, mola, vibração do aparelho).
const { chromium } = require('playwright'); const fs = require('fs');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_ajustes.html'; const SAIDA = '/tmp/cb/e2e'; fs.mkdirSync(SAIDA, { recursive: true });
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
const http = require('http'); const HTML_HTTP = '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>';
const srv = http.createServer((q, r) => { if (q.url.startsWith('/bundle.js')) { r.setHeader('content-type', 'text/javascript'); r.end(fs.readFileSync(BUNDLE)); } else { r.setHeader('content-type', 'text/html'); r.end(HTML_HTTP); } });
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor(); const J = JSON.stringify;
const btn = (p, n) => p.getByRole('button', { name: n, exact: true }); const corpo = (p) => p.locator('body').innerText(); const tid = (p, id) => p.locator(`[data-testid="${id}"]`);
const espera = (p, ms) => p.waitForTimeout(ms);
async function aparelho(browser, { reduzir = false } = {}) {
  const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: 420, height: 900 }, hasTouch: true, reducedMotion: reduzir ? 'reduce' : 'no-preference' });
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
  const FA = process.env.FOTOS_AJUSTES || ''; const fa = async (n) => { if (FA) { await espera(p1, 500); await p1.screenshot({ path: FA + '/' + n + '.png' }); } };
  await fa('1-inicio-vidro');
  const bar = await p1.evaluate(() => { const r = document.querySelector('.nav-scroll').getBoundingClientRect(); return { l: r.left, r: r.right, y: r.top + r.height / 2 }; });
  const dedoBolha = (p) => p.evaluate(() => { const i = document.querySelector('[data-testid="nav-indicador"]').getBoundingClientRect(); return { cx: i.left + i.width / 2, sl: document.querySelector('.nav-scroll').scrollLeft, aba: document.querySelector('[data-nav-id][aria-current="page"]').getAttribute('data-nav-id') }; });
  // ---- 1) DESLIZE: a bolha vai exatamente até onde o dedo vai; encostar na ponta não faz ela fugir
  const x0 = await centroItem(p1, 'dashboard'); let maxDiff = 0;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: bar.y }] });
  for (let x = x0; x <= x0 + 90; x += 6) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: bar.y }] }); await pausa(20); const s = await dedoBolha(p1); maxDiff = Math.max(maxDiff, Math.abs(s.cx - x)); }
  let s1 = await dedoBolha(p1);
  check(maxDiff <= 6 && s1.aba === 'clientes' && s1.sl === 0, 'deslize: a bolha fica sob o dedo o tempo todo (diferença máx. ' + maxDiff.toFixed(1) + 'px) e para na aba certa (Clientes)', J({ maxDiff, s1 }));
  // dedo encostado na ponta direita por 0,25 s: NADA rola ainda (antes saía voando)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: bar.r - 6, y: bar.y }] }); await pausa(250); const s2 = await dedoBolha(p1);
  check(s2.sl === 0 && Math.abs(s2.cx - (bar.r - 6)) <= 4, 'deslize: encostar na ponta por 0,25 s não faz a barra rolar nem a bolha fugir', J(s2));
  await pausa(900); const s3 = await dedoBolha(p1); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await pausa(900);
  check(s3.sl > 0 && s3.sl < 200, 'deslize: segurando na ponta, a barra rola DEVAGAR (' + Math.round(s3.sl) + 'px em ~0,9 s) para mostrar as outras abas', J(s3));
  // ---- 2) Trocar plano: sai da barra, vai para Configurações
  check((await tid(p1, 'botao-trocar-plano').count()) === 0, 'barra de baixo: o botão "Trocar plano" NÃO está mais lá');
  await p1.locator('[data-nav-id="dashboard"]').tap().catch(async () => { await p1.evaluate(() => document.querySelector('[data-nav-id="dashboard"]').click()); }); await espera(p1, 800);
  await tid(p1, 'botao-config').click(); await tid(p1, 'config-trocar-plano').waitFor(); await fa('2-configuracoes'); check(/Trocar de plano/.test(await tid(p1, 'config-trocar-plano').innerText()), 'Configurações: botão "Trocar de plano" logo abaixo de "Meu plano"');
  await tid(p1, 'config-trocar-plano').click(); await tid(p1, 'tela-planos').waitFor(); check(true, 'o botão abre a tela de planos');
  await tid(p1, 'acesso-fechar').click(); await tid(p1, 'tela-planos').waitFor({ state: 'detached' }); await espera(p1, 400);
  // ---- 3) vidro transparente
  const vidro = await p1.evaluate(() => { const f = (el) => { if (!el) return null; const c = getComputedStyle(el); return (c.backdropFilter || c.webkitBackdropFilter || 'none'); }; const sino = [...document.querySelectorAll('.inova-vidro-grupo button')]; return { grupo: sino.length, blur: sino.map(f), leitor: f(document.querySelector('[data-testid="abrir-caixa-leitor"]')) }; });
  check(vidro.grupo >= 3 && vidro.blur.every((b) => /blur/.test(b)) && /blur/.test(vidro.leitor), 'vidro: lupa, notificação, tema e "Venda com leitor de código de barras" no topo têm fundo transparente com desfoque', J(vidro));
  await p1.locator('[data-nav-id="clientes"]').tap(); await espera(p1, 700); const busca = await p1.evaluate(() => { const i = document.querySelector('input.inova-vidro-campo'); const c = getComputedStyle(i); return { bf: c.backdropFilter, bg: c.backgroundColor }; });
  check(/blur/.test(busca.bf) && /rgba\(255, 255, 255, 0\.55\)/.test(busca.bg), 'vidro: campo de busca de Clientes transparente com desfoque', J(busca));
  // ---- 4) ocultar valores
  await p1.locator('[data-nav-id="dashboard"]').tap(); await espera(p1, 800);
  const val = () => p1.evaluate(() => document.body.innerText);
  check(/R\$\s?0,00/.test(await val()), 'ocultar: com os valores visíveis aparece R$ 0,00 no Início');
  await tid(p1, 'botao-ocultar-valores').click(); await espera(p1, 400); await fa('3-valores-ocultos'); const tx2 = await val();
  check(/••••/.test(tx2) && !/Vendas de hoje\s*R\$/.test(tx2.replace(/\n/g, ' ')) && (await tid(p1, 'botao-ocultar-valores').getAttribute('aria-pressed')) === 'true', 'ocultar: o olhinho esconde os valores (••••)', tx2.slice(0, 300));
  await tid(p1, 'botao-ocultar-valores').click(); await espera(p1, 400); check(!/••••/.test(await val()) && (await tid(p1, 'botao-ocultar-valores').getAttribute('aria-pressed')) === 'false', 'ocultar: tocar de novo mostra os valores');
  // ---- 5) Face ID / digital (autenticador virtual do navegador)
  check((await tid(p1, 'biometria-oferta').count()) === 0, 'Face ID: sem biometria no aparelho a oferta e a opção não aparecem');
  await tid(p1, 'botao-config').click(); await tid(p1, 'config-trocar-plano').waitFor(); check((await tid(p1, 'config-item-biometria').count()) === 0, 'Face ID: sem biometria no aparelho, a linha em Configurações não aparece'); await p1.keyboard.press('Escape'); await p1.evaluate(() => document.querySelector('[data-testid="config-fechar"], [aria-label="Fechar"]') && document.querySelector('[data-testid="config-fechar"], [aria-label="Fechar"]').click()); await espera(p1, 300);
  await cdp.send('WebAuthn.enable'); const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  await p1.reload(); await tid(p1, 'menu-inferior').waitFor(); await espera(p1, 3200);
  await fa('4-oferta-face-id'); check((await tid(p1, 'biometria-oferta').count()) === 1, 'Face ID: com biometria no aparelho aparece a oferta "Entrar com Face ID / digital?" logo depois de entrar');
  await tid(p1, 'biometria-oferta-agora-nao').click(); check((await tid(p1, 'biometria-oferta').count()) === 0, 'Face ID: "Agora não" fecha a oferta (e ela não volta)');
  await tid(p1, 'botao-config').click(); await tid(p1, 'config-item-biometria').waitFor(); check(/Desativado/.test(await tid(p1, 'biometria-estado').innerText()), 'Face ID: em Configurações a linha aparece como Desativado');
  await tid(p1, 'config-item-biometria').click(); await p1.waitForFunction(() => /Ativado/.test((document.querySelector('[data-testid="biometria-estado"]') || {}).innerText || '') && !/Desativado/.test(document.querySelector('[data-testid="biometria-estado"]').innerText)); check(true, 'Face ID: tocar na linha pede o Face ID/digital e fica Ativado');
  await p1.keyboard.press('Escape'); await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false }); await p1.reload(); await tid(p1, 'tela-biometria').waitFor(); await fa('5-bloqueado'); check(/INOVA bloqueado/.test(await tid(p1, 'tela-biometria').innerText()), 'Face ID: ao abrir o app depois de ativar, aparece a tela "INOVA bloqueado"');
  await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: true }); await tid(p1, 'biometria-desbloquear').click(); await tid(p1, 'menu-inferior').waitFor({ timeout: 6000 }); check((await tid(p1, 'tela-biometria').count()) === 0, 'Face ID: confirmando o rosto/digital, o app abre');
  await p1.reload(); await tid(p1, 'menu-inferior').waitFor({ timeout: 8000 }); check((await tid(p1, 'tela-biometria').count()) === 0, 'Face ID: ao abrir, o próprio aparelho pede o rosto/digital e o app abre sozinho');
  await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false }); await p1.reload(); await tid(p1, 'tela-biometria').waitFor(); await tid(p1, 'biometria-erro').waitFor({ timeout: 6000 });
  check((await tid(p1, 'menu-inferior').count()) === 0, 'Face ID: se NÃO confirmar, o app continua bloqueado e mostra o aviso', await tid(p1, 'biometria-erro').innerText());
  await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: true }); await tid(p1, 'biometria-desbloquear').click(); await tid(p1, 'menu-inferior').waitFor({ timeout: 6000 }); check(true, 'Face ID: tocar em "Usar Face ID / digital" tenta de novo e abre');
  await tid(p1, 'botao-config').click(); await tid(p1, 'config-item-biometria').click(); await p1.waitForFunction(() => /Desativado/.test((document.querySelector('[data-testid="biometria-estado"]') || {}).innerText || '')); await p1.keyboard.press('Escape'); await p1.reload(); await tid(p1, 'menu-inferior').waitFor(); check((await tid(p1, 'tela-biometria').count()) === 0, 'Face ID: desativando (pede o Face ID), o app abre direto de novo');
  await tid(p1, 'botao-config').click(); await tid(p1, 'config-item-biometria').click(); await p1.waitForFunction(() => /Ativado/.test((document.querySelector('[data-testid="biometria-estado"]') || {}).innerText || '') && !/Desativado/.test(document.querySelector('[data-testid="biometria-estado"]').innerText)); await p1.keyboard.press('Escape');
  await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false }); await p1.reload(); await tid(p1, 'tela-biometria').waitFor(); await tid(p1, 'biometria-sair').click(); await p1.getByText('Entrar').first().waitFor(); check((await tid(p1, 'tela-biometria').count()) === 0 && (await tid(p1, 'menu-inferior').count()) === 0, 'Face ID: "Sair e entrar com e-mail e senha" leva à tela de entrada da conta');
  check(p1.__erros.length === 0, 'nenhum erro de JavaScript durante os testes', J(p1.__erros));
  console.log('\n' + ok + ' OK, ' + falhas + ' falharam'); await browser.close(); srv.close(); process.exit(falhas ? 1 : 0);
})();
