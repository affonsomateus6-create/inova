// APP REAL no Chromium com TOQUE de verdade (CDP) + Supabase simulado. Confere: tela de boas-vindas nova (logo INOVA + animações), saudação SEM a mão amarela,
// troca de aba com animação (direção), indicador que desliza no menu e o "arrastar para o lado" (acompanha o dedo, mola, fim da fila, áreas que não devem trocar).
// NÃO testável aqui: a sensação no iPhone real (fluidez, mola, vibração do aparelho).
const { chromium } = require('playwright'); const fs = require('fs');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_anim.html'; const SAIDA = '/tmp/cb/e2e'; fs.mkdirSync(SAIDA, { recursive: true });
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor(); const J = JSON.stringify;
const btn = (p, n) => p.getByRole('button', { name: n, exact: true }); const corpo = (p) => p.locator('body').innerText(); const tid = (p, id) => p.locator(`[data-testid="${id}"]`);
const espera = (p, ms) => p.waitForTimeout(ms);
async function aparelho(browser, { reduzir = false } = {}) {
  const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: 420, height: 900 }, hasTouch: true, reducedMotion: reduzir ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.__erros = []; page.on('pageerror', (e) => { page.__erros.push(e.message); if (process.env.DEBUG_E2E) console.log('PAGEERROR', e.message); });
  await page.exposeFunction('__sb', (op, p) => servidor.rpc(op, p)); await page.goto('file://' + HTML);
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

(async () => {
  const browser = await chromium.launch(); const A = 'anim@teste.com';
  const d1 = await aparelho(browser); const p1 = d1.page; const cdp = d1.cdp;
  await cadastrar(p1, A, 'senhaAnim123'); await responderPerguntas(p1);

  // ============ 1) TELA DE BOAS-VINDAS ============
  await tid(p1, 'boas-vindas').waitFor(); await espera(p1, 350); await p1.screenshot({ path: SAIDA + '/bv_1_entrando.png' });
  await espera(p1, 1000); await p1.screenshot({ path: SAIDA + '/bv_2_meio.png' });
  await espera(p1, 1700); await p1.screenshot({ path: SAIDA + '/bv_3_pronta.png' });
  const bv = await p1.evaluate(() => {
    const raiz = document.querySelector('[data-testid="boas-vindas"]'); const sim = raiz.querySelector('[data-testid="marca-simbolo"]'); const rect = sim.querySelector('rect');
    const letras = [...raiz.querySelectorAll('.bv-letra')]; const btn = raiz.querySelector('button'); const cb = getComputedStyle(btn);
    const el = (c) => raiz.querySelector(c);
    return { fundo: rect.getAttribute('fill'), nLetras: letras.length, rotuloPalavra: raiz.querySelector('[data-testid="boas-vindas-marca"]').getAttribute('aria-label'), titulo: raiz.querySelector('[data-testid="boas-vindas-titulo"]').innerText, btnTxt: btn.innerText, btnBg: cb.backgroundColor, btnRaio: parseFloat(cb.borderTopLeftRadius), btnAltura: btn.getBoundingClientRect().height, btnLargura: btn.getBoundingClientRect().width,
      anim: ['.bv-entra', '.bv-flutua', '.bv-estrela-g', '.bv-estrela-p', '.bv-halo', '.bv-letra', '.bv-varre', '.bv-botao'].map(c => [c, el(c) ? el(c).getAnimations().length : -1]), iconeW: raiz.querySelector('.bv-simbolo-caixa').getBoundingClientRect().width, palavraW: raiz.querySelector('.bv-palavra-caixa').getBoundingClientRect().width, semRolagem: document.documentElement.scrollWidth <= window.innerWidth + 1,
      ordem: [raiz.querySelector('.bv-simbolo-caixa'), raiz.querySelector('.bv-palavra-caixa'), raiz.querySelector('[data-testid="boas-vindas-titulo"]'), btn].map(e => Math.round(e.getBoundingClientRect().top)) };
  });
  check(bv.fundo === '#6304DA', 'boas-vindas: o símbolo usa o roxo da imagem (#6304DA)', J(bv.fundo));
  check(bv.nLetras === 5 && bv.rotuloPalavra === 'INOVA', 'boas-vindas: a palavra INOVA é desenhada em vetor, 5 letras animáveis, com rótulo de acessibilidade');
  check(/Seja bem-vindo, Loja Roxa!/.test(bv.titulo.replace(/\s+/g, ' ')), 'boas-vindas: título "Seja bem-vindo, <nome da loja>!"', J(bv.titulo));
  check(bv.btnTxt === 'Continuar' && bv.btnBg === 'rgb(99, 4, 218)' && bv.btnRaio >= 27 && Math.abs(bv.btnAltura - 54) < 1.5 && bv.btnLargura <= 321, 'boas-vindas: botão "Continuar" em pílula roxa (54px de altura, como na imagem)', J({ bg: bv.btnBg, r: bv.btnRaio, h: bv.btnAltura, w: bv.btnLargura }));
  check(bv.anim.every(([c, n]) => n > 0), 'boas-vindas: tem MOVIMENTO (símbolo, estrelas, brilho, letras, varredura de luz e botão animados)', J(bv.anim));
  check(bv.ordem[0] < bv.ordem[1] && bv.ordem[1] < bv.ordem[2] && bv.ordem[2] < bv.ordem[3], 'boas-vindas: ordem na tela = símbolo, palavra, título, botão', J(bv.ordem));
  check(bv.iconeW >= 92 && bv.iconeW <= 120 && bv.palavraW >= 196 && bv.palavraW <= 268 && bv.semRolagem, 'boas-vindas: tamanhos proporcionais ao celular e sem rolagem lateral', J({ i: bv.iconeW, p: bv.palavraW }));
  await btn(p1, 'Continuar').click(); await p1.waitForSelector('.nav-scroll');

  // ============ 2) SAUDAÇÃO SEM A MÃO AMARELA ============
  const home = await corpo(p1);
  check(/Olá, Teste/.test(home) && !home.includes('👋'), 'início: "Olá, Teste" sem a mão amarela (e sem nada no lugar)', J(home.slice(0, 120)));
  const saud = await p1.evaluate(() => { const e = [...document.querySelectorAll('div')].find(d => /^Olá, /.test(d.innerText || '') && d.children.length === 0); return e ? e.innerText : null; });
  check(saud === 'Olá, Teste', 'início: o texto da saudação é exatamente "Olá, Teste"', J(saud));
  await p1.screenshot({ path: SAIDA + '/anim_inicio.png' });

  // ============ 3) TROCA DE ABA POR TOQUE: anima do lado certo ============
  await p1.locator('[data-nav-id="clientes"]').click(); const e1 = await estilo(p1);
  check(e1.anims.includes('inova-aba-entra') && e1.dir === '1', 'trocar para uma aba à FRENTE: a nova entra deslizando pela direita (--aba-dir = 1)', J(e1));
  await espera(p1, 700); const e1b = await estilo(p1);
  check(e1b.anims.length === 0 && e1b.transform === '' && await p1.evaluate(() => !document.documentElement.classList.contains('inova-trocando') && document.documentElement.scrollWidth <= window.innerWidth + 1), 'a animação termina sozinha: sem estilo sobrando e sem rolagem lateral', J(e1b));
  await p1.locator('[data-nav-id="dashboard"]').click(); const e2 = await estilo(p1);
  check(e2.dir === '-1' && e2.anims.includes('inova-aba-entra'), 'voltar para uma aba ATRÁS: a nova entra pela esquerda (--aba-dir = -1)', J(e2));
  await espera(p1, 700);

  // ============ 4) INDICADOR QUE DESLIZA NO MENU ============
  const medidaInd = () => p1.evaluate(() => { const i = document.querySelector('[data-testid="nav-indicador"]'); const b = document.querySelector('[data-nav-id][aria-current="page"]'); const m = /translateX\(([-\d.]+)px\)/.exec(i.style.transform); return { n: document.querySelectorAll('[data-testid="nav-indicador"]').length, x: parseFloat(m[1]), w: parseFloat(i.style.width), esperadoX: b.offsetLeft + b.offsetWidth * 0.24, esperadoW: b.offsetWidth * 0.52, transicao: getComputedStyle(i).transitionProperty, id: b.getAttribute('data-nav-id') }; });
  const i0 = await medidaInd();
  check(i0.n === 1 && Math.abs(i0.x - i0.esperadoX) < 1.5 && Math.abs(i0.w - i0.esperadoW) < 1.5, 'menu: existe UM indicador e ele está sob o item ativo', J(i0));
  await p1.locator('[data-nav-id="produtos"]').click(); await espera(p1, 800); const i1 = await medidaInd();
  check(i1.id === 'produtos' && i1.x > i0.x && Math.abs(i1.x - i1.esperadoX) < 1.5, 'menu: ao trocar de aba o indicador desliza até o novo item', J({ de: i0.x, para: i1.x, esperado: i1.esperadoX }));
  check(/transform/.test(i1.transicao) && /width/.test(i1.transicao), 'menu: o indicador tem transição suave (posição e largura)', J(i1.transicao));
  const pop = await p1.evaluate(() => document.querySelector('[data-nav-id][aria-current="page"] svg').getAnimations().length >= 0 && getComputedStyle(document.querySelector('[data-nav-id][aria-current="page"] svg')).animationName);
  check(/inova-nav-pop/.test(pop), 'menu: o ícone do item ativo dá um "pulinho" ao ser escolhido', J(pop));
  await p1.locator('[data-nav-id="dashboard"]').click(); await espera(p1, 800);

  // ============ 5) ARRASTAR COM O DEDO ============
  check(await abaAtiva(p1) === 'dashboard', 'começa no Início');
  let meio = null;
  await arrastar(cdp, [300, 420], [150, 420], { passos: 8, dt: 20, aoMeio: async () => { meio = await estilo(p1); } });
  check(meio && tx(meio.transform) < -10 && Number(meio.opacity) < 1 && Number(meio.opacity) > 0.6, 'arrastar: durante o gesto o conteúdo ACOMPANHA o dedo (para a esquerda) e esmaece de leve', J(meio));
  await espera(p1, 120); const aposTroca = await estilo(p1);
  check(await abaAtiva(p1) === 'clientes' && aposTroca.dir === '1' && aposTroca.anims.includes('inova-aba-entra'), 'arrastar 150px para a esquerda: vai para a PRÓXIMA aba, que entra deslizando pela direita', J({ aba: await abaAtiva(p1), ...aposTroca }));
  await espera(p1, 700);
  // curto e lento: volta com mola
  let curto = null;
  await arrastar(cdp, [300, 420], [262, 420], { passos: 6, dt: 45, aoMeio: async () => { curto = await estilo(p1); } });
  check(tx(curto.transform) < 0, 'arrasto curto: o conteúdo acompanha o dedo', J(curto)); await espera(p1, 150);
  const voltando = await p1.evaluate(() => getComputedStyle(document.querySelector('.tab-content')).transitionProperty);
  check(await abaAtiva(p1) === 'clientes' && /transform/.test(voltando), 'arrasto curto e lento NÃO troca: o conteúdo volta com uma mola', J(voltando));
  await espera(p1, 700); const limpo = await estilo(p1);
  check(limpo.transform === '' && limpo.opacity === '', 'depois da mola não sobra estilo (nem fica "preso" fora do lugar)', J(limpo));
  // peteleco rápido
  await arrastar(cdp, [300, 420], [255, 420], { passos: 3, dt: 0 }); await espera(p1, 150);
  check(await abaAtiva(p1) === 'produtos', 'peteleco rápido (45px) também troca de aba'); await espera(p1, 700);
  // voltar para a anterior (dedo para a direita)
  await arrastar(cdp, [120, 420], [300, 420], { passos: 8, dt: 18 }); await espera(p1, 150);
  check(await abaAtiva(p1) === 'clientes' && (await estilo(p1)).dir === '-1', 'arrastar para a DIREITA volta à aba anterior, que entra pela esquerda'); await espera(p1, 700);
  // fim da fila: primeira aba, arrastando para a direita => elástico, não troca
  await p1.locator('[data-nav-id="dashboard"]').click(); await espera(p1, 700); let elast = null;
  await arrastar(cdp, [100, 420], [380, 420], { passos: 10, dt: 18, aoMeio: async () => { elast = await estilo(p1); } });
  check(await abaAtiva(p1) === 'dashboard' && elast && tx(elast.transform) > 0 && tx(elast.transform) <= 46, 'primeira aba: arrastar para a direita não troca e o conteúdo "estica" só um pouco (elástico)', J(elast)); await espera(p1, 700);
  // não deve trocar: rolagem vertical, campo de texto, área que rola para o lado
  await arrastar(cdp, [200, 300], [215, 560], { passos: 8, dt: 16 }); await espera(p1, 200);
  check(await abaAtiva(p1) === 'dashboard' && (await estilo(p1)).transform === '', 'rolar a tela para baixo NÃO troca de aba nem mexe no conteúdo');
  await p1.evaluate(() => { const c = document.querySelector('.tab-content'); const d = document.createElement('div'); d.innerHTML = '<div id="rolavel" style="overflow-x:auto;width:240px;height:70px;background:#eee;position:relative"><div style="width:700px;height:50px">tabela larga</div></div><input id="campo-x" style="display:block;width:240px;height:44px" value="texto">'; d.style.cssText = 'position:fixed;top:300px;left:20px;z-index:50'; c.appendChild(d); });
  const r = await p1.locator('#rolavel').boundingBox(); const ci = await p1.locator('#campo-x').boundingBox();
  await arrastar(cdp, [r.x + 200, r.y + 30], [r.x + 40, r.y + 30], { passos: 8, dt: 16 }); await espera(p1, 200);
  check(await abaAtiva(p1) === 'dashboard' && (await estilo(p1)).transform === '', 'arrastar em cima de uma TABELA que rola para o lado só rola a tabela: não troca de aba');
  await arrastar(cdp, [ci.x + 200, ci.y + 20], [ci.x + 20, ci.y + 20], { passos: 8, dt: 16 }); await espera(p1, 200);
  check(await abaAtiva(p1) === 'dashboard' && (await estilo(p1)).transform === '', 'arrastar dentro de um CAMPO de texto (selecionar texto) não troca de aba');
  // dois dedos não troca (zoom)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 300, y: 420, id: 1 }, { x: 330, y: 420, id: 2 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 120, y: 420, id: 1 }, { x: 150, y: 420, id: 2 }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await espera(p1, 200);
  check(await abaAtiva(p1) === 'dashboard', 'gesto com dois dedos não troca de aba');

  // ============ 6) DETALHE DO CLIENTE: arrastar para a direita volta à lista ============
  await p1.locator('[data-nav-id="clientes"]').click(); await espera(p1, 700); await btn(p1, 'Cliente').click(); await p1.getByPlaceholder('Nome completo').fill('Maria Souza'); await p1.getByPlaceholder('(00) 00000-0000').fill('(11) 98888-7777'); await btn(p1, 'Salvar cliente').click(); await espera(p1, 1500);
  await p1.getByText('Maria Souza').first().click(); await espera(p1, 700);
  const noDetalhe = await estilo(p1);
  check(noDetalhe.dir === '1', 'abrir o detalhe do cliente: entra pela direita (como "avançar")', J(noDetalhe));
  await arrastar(cdp, [100, 420], [300, 420], { passos: 8, dt: 18 }); await espera(p1, 200);
  const noList = await estilo(p1);
  check(noList.dir === '-1' && await p1.getByText('Maria Souza').count() > 0 && await abaAtiva(p1) === 'clientes', 'arrastar para a direita no detalhe volta para a lista (entra pela esquerda)', J(noList));
  await espera(p1, 600);

  // ============ 7) "REDUZIR MOVIMENTO" ============
  const d2 = await aparelho(browser, { reduzir: true }); const p2 = d2.page; await cadastrar(p2, 'quieto@teste.com', 'senhaQuieta123'); await responderPerguntas(p2); await tid(p2, 'boas-vindas').waitFor(); await espera(p2, 500);
  const q = await p2.evaluate(() => [...document.querySelectorAll('[data-testid="boas-vindas"] *')].filter(e => e.getAnimations().some(a => a.playState === 'running' && a.effect && a.effect.getComputedTiming().iterations !== Infinity)).length);
  const visivel = await p2.evaluate(() => { const l = document.querySelector('.bv-letra'); const b = document.querySelector('.bv-botao'); return getComputedStyle(l).opacity === '1' && getComputedStyle(b).opacity === '1' && getComputedStyle(document.querySelector('.bv-varre')).display === 'none'; });
  check(visivel, '"reduzir movimento": a tela de boas-vindas aparece completa e parada (sem animar)');
  await btn(p2, 'Continuar').click(); await p2.waitForSelector('.nav-scroll'); await p2.locator('[data-nav-id="clientes"]').click(); await espera(p2, 80);
  const eq = await estilo(p2); check(await abaAtiva(p2) === 'clientes', '"reduzir movimento": a troca de aba continua funcionando', J(eq));
  await arrastar(d2.cdp, [300, 420], [150, 420], { passos: 8, dt: 20 }); await espera(p2, 200);
  check(await abaAtiva(p2) === 'produtos' && (await estilo(p2)).transform === '', '"reduzir movimento": arrastar ainda troca de aba, sem mover o conteúdo com o dedo');

  const erros = [p1, p2].flatMap(p => p.__erros); check(erros.length === 0, 'nenhum erro de JavaScript durante os testes', J(erros.slice(0, 3)));
  await browser.close(); console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.log('ERRO NO TESTE', e); process.exit(1); });
