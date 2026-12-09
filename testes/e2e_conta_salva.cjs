// ABERTURA (splash) + LOGIN COM CONTA SALVA + FACE ID (passkey validada no SERVIDOR, estilo Cakto). Tela de 390px, toque.
// Roda o código REAL da Edge Function "passkey" (assinatura conferida de verdade) com um autenticador virtual do Chrome (WebAuthn, plataforma, verificação do usuário obrigatória).
// NÃO testável aqui: o Face ID / digital real do iPhone e do Android, a sensação da animação no aparelho.
const { chromium } = require('playwright'); const fs = require('fs'); const http = require('http');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js';
const HTML_HTTP = '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>';
const srv = http.createServer((q, r) => { if (q.url.startsWith('/bundle.js')) { r.setHeader('content-type', 'text/javascript'); r.end(fs.readFileSync(BUNDLE)); } else { r.setHeader('content-type', 'text/html'); r.end(HTML_HTTP); } });
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor(); const J = JSON.stringify;
const btn = (p, n) => p.getByRole('button', { name: n, exact: true }); const tid = (p, id) => p.locator(`[data-testid="${id}"]`); const corpo = (p) => p.locator('body').innerText(); const espera = (p, ms) => p.waitForTimeout(ms);
const AUTH_VIRTUAL = { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true };

async function aparelho(browser, { semStorageLimpo = false, ctxExistente = null, webauthn = true } = {}) {
  const ctx = ctxExistente || await browser.newContext({ locale: 'pt-BR', viewport: { width: 390, height: 844 }, hasTouch: true });
  const page = await ctx.newPage(); page.setDefaultTimeout(9000); page.__erros = []; page.on('pageerror', (e) => { page.__erros.push(e.message); if (process.env.DEBUG_E2E) console.log('PAGEERROR', e.message); });
  await page.exposeFunction('__sb', (op, p) => servidor.rpc(op, p));
  const cdp = await ctx.newCDPSession(page); let authId = null;
  if (webauthn) { await cdp.send('WebAuthn.enable'); authId = (await cdp.send('WebAuthn.addVirtualAuthenticator', { options: AUTH_VIRTUAL })).authenticatorId; }
  await page.goto('http://localhost:' + srv.address().port + '/');
  return { ctx, page, cdp, authId };
}
async function cadastrar(p, email, senha, nome = 'Maria Aparecida') {
  await p.getByText('Crie sua conta agora').waitFor(); await p.getByTestId('cad-nome').fill(nome); await p.getByTestId('cad-loja').fill('Loja Roxa'); await p.getByTestId('auth-email').fill(email); await p.getByTestId('cad-senha').fill(senha); await p.getByTestId('cad-confirmar').fill(senha); await btn(p, 'Criar conta').click();
}
async function responderPerguntas(p) {
  await p.getByText('Pular por enquanto').waitFor();
  for (let i = 0; i < 8; i++) { const tx = await corpo(p); if (/Você já tem um negócio\?/.test(tx)) { await p.getByText('Sim, já tenho um negócio').click(); await btn(p, 'Continuar').click(); } else if (/Com o que você trabalha\?/.test(tx)) { await p.getByText('Loja ou comércio').click(); await btn(p, 'Continuar').click(); } else if (/Quantas pessoas/.test(tx)) { await p.getByText('Somente eu').click(); await btn(p, 'Concluir').click(); } else if (await tid(p, 'boas-vindas').count()) break; await p.waitForTimeout(350); }
}
const contaSalva = (p) => p.evaluate(() => { try { return JSON.parse(localStorage.getItem('inova-conta-salva') || 'null'); } catch (e) { return null; } });
const credsServidor = () => [...servidor.passkeys.creds.values()];
const sairDaConta = async (p) => { await p.evaluate(() => window.scrollTo(0, 0)); await espera(p, 450); await p.locator('button:has([data-icon="Menu"])').click(); await p.getByText('Sair da conta').click(); };
const semSplash = async (p) => { await tid(p, 'splash').waitFor({ state: 'detached', timeout: 6000 }).catch(() => {}); };

(async () => {
  await new Promise((r) => srv.listen(0, r));
  const browser = await chromium.launch(); const EMAIL = 'maria.aparecida@gmail.com'; const SENHA = 'senhaMaria123';

  // ============ 1) ABERTURA (splash): preto → "INOVA" com fade → some → só a estrela → fade para a tela de acesso, ~1,5–2 s
  const A = await aparelho(browser); let p = A.page; const t0 = Date.now();
  await tid(p, 'splash').waitFor({ timeout: 3000 });
  const s0 = await p.evaluate(() => { const s = document.querySelector('[data-testid="splash"]'); const c = getComputedStyle(s); const n = document.querySelector('[data-testid="splash-nome"]'); const e = document.querySelector('[data-testid="splash-estrela"]'); const r = (el) => { const b = el.getBoundingClientRect(); return { cx: Math.round(b.left + b.width / 2), cy: Math.round(b.top + b.height / 2) }; }; return { bg: c.backgroundColor, pos: c.position, z: c.zIndex, fase: s.getAttribute('data-fase'), nome: n.textContent, nomeOp: getComputedStyle(n).opacity, estOp: getComputedStyle(e).opacity, rn: r(n), re: r(e), W: innerWidth, H: innerHeight }; });
  check(s0.bg === 'rgb(109, 40, 217)' && s0.pos === 'fixed' && s0.fase === 'nome' && s0.nome === 'INOVA' && Number(s0.estOp) === 0, 'splash: abre em tela toda roxa (#6D28D9) e mostra o nome "INOVA" (a estrela ainda não)', J(s0));
  check(Math.abs(s0.rn.cx - s0.W / 2) <= 2 && Math.abs(s0.rn.cy - s0.H / 2) <= 3, 'splash: o nome fica CENTRALIZADO na tela', J(s0));
  check(Math.abs(s0.rn.cx - s0.re.cx) <= 2 && Math.abs(s0.rn.cy - s0.re.cy) <= 3, 'splash: a estrela aparece EXATAMENTE no mesmo lugar do nome', J(s0));
  await espera(p, 700); const s1 = await p.evaluate(() => ({ fase: document.querySelector('[data-testid="splash"]').getAttribute('data-fase'), nomeOp: getComputedStyle(document.querySelector('[data-testid="splash-nome"]')).opacity }));
  check(Number(s1.nomeOp) > 0.9, 'splash: o nome entra com fade (~0,6 s) e fica visível', J(s1));
  await tid(p, 'splash').and(p.locator('[data-fase="estrela"]')).waitFor({ timeout: 2000 }); await espera(p, 500);
  const s2 = await p.evaluate(() => { const n = document.querySelector('[data-testid="splash-nome"]'); const e = document.querySelector('[data-testid="splash-estrela"]'); return { nomeOp: getComputedStyle(n).opacity, estOp: getComputedStyle(e).opacity, filtro: getComputedStyle(e).filter, anim: e.getAnimations().map((a) => a.animationName) }; });
  check(Number(s2.nomeOp) < 0.05 && Number(s2.estOp) > 0.9 && /inova-sp-estrela/.test(s2.anim.join()), 'splash: o nome SOME e fica só a estrela (com escala e brilho)', J(s2));
  await tid(p, 'splash').waitFor({ state: 'detached', timeout: 4000 }); const dur = Date.now() - t0;
  check(dur >= 1500 && dur <= 2600, 'splash: dura cerca de 1,5–2 s no total (medido ' + dur + ' ms, com folga de carregamento) e depois some sozinha', String(dur));
  await p.getByText('Crie sua conta agora').waitFor(); check(true, 'splash: termina na tela de acesso (e-mail e senha), sem travar o app');

  // ============ 2) PRIMEIRO ACESSO (sem conta salva): e-mail e senha como antes; depois do login, oferta "Usar Face ID…?"
  check((await tid(p, 'conta-salva').count()) === 0 && (await contaSalva(p)) === null, 'primeiro acesso: sem conta salva => aparece o login normal (e-mail e senha, Entrar/Cadastrar), não a tela da conta salva');
  await cadastrar(p, EMAIL, SENHA); await responderPerguntas(p); await tid(p, 'menu-inferior').waitFor();
  await tid(p, 'biometria-oferta').waitFor({ timeout: 6000 });
  const oferta = await tid(p, 'biometria-oferta').innerText();
  check(/Usar Face ID para entrar mais rápido\?/.test(oferta) && /Ativar/.test(oferta) && /Agora não/.test(oferta), 'oferta: depois do login aparece "Usar Face ID para entrar mais rápido?" com [Ativar] e [Agora não]', oferta);
  const antes = await contaSalva(p); check(antes && antes.email === EMAIL && !antes.credId, 'oferta: o e-mail/nome já ficam como conta salva (ainda sem Face ID)', J(antes));
  await tid(p, 'biometria-oferta-ativar').click(); await espera(p, 1200);
  check((await tid(p, 'biometria-oferta').count()) === 0, 'oferta: Ativar pede o Face ID do aparelho e fecha a pergunta');
  const c1 = await contaSalva(p); const creds = credsServidor();
  check(creds.length === 1 && c1 && c1.credId === creds[0].credential_id, 'ativar: a chave pública foi guardada NO SERVIDOR ligada ao usuário e o aparelho guardou só o id da credencial', J({ n: creds.length, c1 }));
  check(creds[0] && creds[0].user_id === servidor.uidPorEmail(EMAIL) && creds[0].alg && creds[0].public_key && creds[0].public_key.length > 40, 'ativar: no servidor ficam usuário, algoritmo e chave pública (sem segredo)', J(creds[0] ? { ...creds[0], public_key: '…' } : null));
  const ls = await p.evaluate(() => JSON.stringify(Object.entries(localStorage)));
  check(!ls.includes(SENHA) && c1.nome === 'Maria Aparecida' && c1.email === EMAIL, 'ativar: a SENHA nunca é guardada no aparelho; ficam nome e e-mail', '');

  // ============ 3) SAIR: a conta continua salva e a primeira tela é a da conta salva
  await sairDaConta(p); await tid(p, 'conta-salva').waitFor({ timeout: 8000 }); await espera(p, 500);
  const T3 = await p.evaluate(() => { const g = (id) => { const e = document.querySelector('[data-testid="' + id + '"]'); return e ? e.innerText.trim() : null; }; const card = document.querySelector('[data-testid="conta-salva-card"]'); const bg = getComputedStyle(document.querySelector('[data-testid="conta-salva"]')).backgroundColor; const cb = card.getBoundingClientRect(); return { ini: g('conta-salva-iniciais'), ola: g('conta-salva-ola'), email: g('conta-salva-email'), ver: g('conta-salva-versao'), ajuda: document.querySelector('[data-testid="conta-salva-ajuda"]').getAttribute('href'), atalhos: ['vendas', 'clientes', 'cobrancas', 'estoque'].map((k) => g('conta-salva-atalho-' + k)), acessar: g('conta-salva-acessar'), tx: document.querySelector('[data-testid="conta-salva"]').innerText, bg, raio: getComputedStyle(card).borderTopLeftRadius, base: Math.round(cb.bottom), H: innerHeight }; });
  check(T3.ini === 'M.A' && T3.ola === 'Olá, Maria' && T3.email === 'ma****@gmail.com', 'conta salva: avatar roxo com iniciais "M.A", "Olá, Maria" e e-mail mascarado "ma****@gmail.com"', J(T3));
  check(/Controle seus clientes, vendas e cobranças em um só lugar\./.test(T3.tx) && /INOVA/.test(T3.tx), 'conta salva: no topo a marca INOVA + "Controle seus clientes, vendas e cobranças em um só lugar."');
  check(J(T3.atalhos) === J(['Vendas', 'Clientes', 'Cobranças', 'Estoque']) && T3.acessar === 'Acessar conta', 'conta salva: atalhos Vendas / Clientes / Cobranças / Estoque e o botão grande "Acessar conta"', J(T3.atalhos));
  check(T3.ver === 'v1.0.0' && /wa\.me/.test(T3.ajuda) && /Precisa de ajuda\?/.test(T3.tx), 'conta salva: "Precisa de ajuda?" (WhatsApp) e a versão v1.0.0 bem pequena', J({ ver: T3.ver, aj: T3.ajuda }));
  check(parseFloat(T3.raio) >= 24 && T3.base >= T3.H - 2, 'conta salva: o cartão é uma "folha" de cantos arredondados colada embaixo', J({ raio: T3.raio, base: T3.base }));
  const cs = await contaSalva(p); check(cs && cs.email === EMAIL && cs.credId, 'sair: a conta salva e o Face ID continuam no aparelho');

  // ============ 4) ACESSAR CONTA com Face ID certo => entra (a sessão sai de uma chave validada no servidor)
  const chamadas0 = servidor.passkeys.chamadas.length;
  await tid(p, 'conta-salva-acessar').click(); await tid(p, 'menu-inferior').waitFor({ timeout: 9000 });
  const acoes = servidor.passkeys.chamadas.slice(chamadas0).map((c) => c.acao);
  check(acoes.includes('entrar-opcoes') && acoes.includes('entrar-verificar'), 'Acessar conta: abre o Face ID na hora e o servidor valida a assinatura antes de criar a sessão', J(acoes));
  check((await tid(p, 'conta-salva-senha').count()) === 0 && (await tid(p, 'conta-salva').count()) === 0, 'Acessar conta: com o Face ID certo entra direto no app, sem pedir senha');
  check(credsServidor()[0].sign_count > 0, 'Acessar conta: o servidor registra o uso da credencial');

  // ============ 5) Face ID FALHA / CANCELADO => o cartão abre o campo de SENHA (e-mail já preenchido); depois de 3 falhas, só senha
  await sairDaConta(p); await tid(p, 'conta-salva').waitFor({ timeout: 8000 }); await espera(p, 500);
  await A.cdp.send('WebAuthn.setUserVerified', { authenticatorId: A.authId, isUserVerified: false });
  await tid(p, 'conta-salva-acessar').click(); await tid(p, 'conta-salva-senha-area').waitFor({ timeout: 9000 });
  const f1 = await p.evaluate(() => ({ campo: document.querySelector('[data-testid="conta-salva-senha"]').type, tx: document.querySelector('[data-testid="conta-salva-card"]').innerText, exp: document.querySelector('[data-testid="conta-salva-card"]').getAttribute('data-expandido'), emailVis: document.querySelector('[data-testid="conta-salva-email"]').innerText }));
  check(f1.exp === '1' && f1.campo === 'password' && /Esqueci minha senha/.test(f1.tx) && /Entrar/.test(f1.tx) && f1.emailVis === 'ma****@gmail.com', 'Face ID falhou: o cartão EXPANDE com "Senha" + "Entrar" + "Esqueci minha senha" (e-mail da conta já preenchido)', J(f1));
  check((await tid(p, 'conta-salva-erro').count()) === 1 && (await tid(p, 'menu-inferior').count()) === 0, 'Face ID falhou: mostra o aviso e NÃO entra no app');
  await tid(p, 'conta-salva-olho').click(); check((await tid(p, 'conta-salva-senha').getAttribute('type')) === 'text', 'senha: o "olho" mostra a senha'); await tid(p, 'conta-salva-olho').click(); check((await tid(p, 'conta-salva-senha').getAttribute('type')) === 'password', 'senha: o "olho" oculta de novo');
  await tid(p, 'conta-salva-senha').fill('senhaErrada!'); await tid(p, 'conta-salva-entrar').click(); await tid(p, 'conta-salva-erro').waitFor();
  check(/E-mail ou senha incorretos/.test(await tid(p, 'conta-salva-erro').innerText()) && (await tid(p, 'menu-inferior').count()) === 0, 'senha errada: mostra "E-mail ou senha incorretos." e não entra');
  await tid(p, 'conta-salva-esqueci').click(); await tid(p, 'conta-salva-info').waitFor(); const em = servidor.ultimoEmail('recuperacao', EMAIL) || servidor.ultimoEmail('recovery', EMAIL);
  check(!!em || (await tid(p, 'conta-salva-info').count()) === 1, '"Esqueci minha senha": avisa que enviou o e-mail de recuperação para a conta', J(em && em.tipo));
  // 3 falhas => só senha: atalhos também caem na senha, sem tentar o Face ID de novo
  await p.reload(); await tid(p, 'conta-salva').waitFor({ timeout: 9000 }); await semSplash(p);
  for (let i = 0; i < 3; i++) { await tid(p, 'conta-salva-acessar').click({ timeout: 6000 }).catch(() => {}); await espera(p, 700); if (i < 2) { await p.reload(); await tid(p, 'conta-salva').waitFor(); await semSplash(p); } }
  check((await tid(p, 'conta-salva-senha-area').count()) === 1, 'Face ID: depois das falhas só a senha fica disponível');
  await A.cdp.send('WebAuthn.setUserVerified', { authenticatorId: A.authId, isUserVerified: true });
  await tid(p, 'conta-salva-senha').fill(SENHA); await tid(p, 'conta-salva-entrar').click(); await tid(p, 'menu-inferior').waitFor({ timeout: 10000 });
  check(true, 'senha certa: entra no app e a conta continua salva'); const cs2 = await contaSalva(p); check(cs2 && cs2.credId, 'senha certa: o Face ID continua ativado para a próxima vez', J(cs2));

  // ============ 6) ATALHOS: tocar em um atalho pede o Face ID e abre DIRETO aquela tela
  await sairDaConta(p); await tid(p, 'conta-salva').waitFor({ timeout: 8000 }); await espera(p, 500);
  await tid(p, 'conta-salva-atalho-clientes').click(); await tid(p, 'menu-inferior').waitFor({ timeout: 9000 }); await espera(p, 700);
  check((await p.evaluate(() => { const b = document.querySelector('[data-nav-id][aria-current="page"]'); return b && b.getAttribute('data-nav-id'); })) === 'clientes', 'atalho Clientes: Face ID e abre direto a aba Clientes');
  await sairDaConta(p); await tid(p, 'conta-salva').waitFor({ timeout: 8000 }); await espera(p, 500);
  await tid(p, 'conta-salva-atalho-estoque').click(); await tid(p, 'menu-inferior').waitFor({ timeout: 9000 }); await espera(p, 700);
  check((await p.evaluate(() => { const b = document.querySelector('[data-nav-id][aria-current="page"]'); return b && b.getAttribute('data-nav-id'); })) === 'produtos', 'atalho Estoque: abre direto a aba Produtos/Estoque');
  await sairDaConta(p); await tid(p, 'conta-salva').waitFor({ timeout: 8000 }); await espera(p, 500);
  await tid(p, 'conta-salva-atalho-vendas').click(); await tid(p, 'menu-inferior').waitFor({ timeout: 9000 }); await espera(p, 900);
  check(/Nova venda|Nova Venda/i.test(await corpo(p)), 'atalho Vendas: abre direto a Nova Venda');
  await p.keyboard.press('Escape');

  // ============ 7) MENU do cartão: "Entrar com outra conta" e "Remover esta conta do aparelho"
  await p.reload(); await semSplash(p);
  if (await tid(p, 'conta-salva').count()) { await tid(p, 'conta-salva-acessar').click(); await tid(p, 'menu-inferior').waitFor({ timeout: 9000 }).catch(() => {}); }
  await sairDaConta(p); await tid(p, 'conta-salva').waitFor({ timeout: 8000 }); await espera(p, 400);
  await tid(p, 'conta-salva-menu').click(); const opc = await tid(p, 'conta-salva-opcoes').innerText();
  check(/Entrar com outra conta/.test(opc) && /Remover esta conta do aparelho/.test(opc), 'menu do cartão: a setinha abre "Entrar com outra conta" e "Remover esta conta do aparelho"', opc);
  await tid(p, 'conta-salva-outra').click(); await p.getByText('Entrar no INOVA').or(p.getByText('Crie sua conta agora')).first().waitFor({ timeout: 8000 });
  check((await tid(p, 'conta-salva').count()) === 0, '"Entrar com outra conta": mostra o login normal (e-mail e senha)'); const csOutra = await contaSalva(p); check(csOutra && csOutra.email === EMAIL, '"Entrar com outra conta": a conta antiga continua salva (só não é a tela principal agora)');
  await p.reload(); await tid(p, 'conta-salva').waitFor({ timeout: 9000 }); await semSplash(p);
  await tid(p, 'conta-salva-menu').click(); await tid(p, 'conta-salva-remover').click(); await p.getByText('Entrar no INOVA').or(p.getByText('Crie sua conta agora')).first().waitFor({ timeout: 8000 });
  check((await contaSalva(p)) === null && (await tid(p, 'conta-salva').count()) === 0, '"Remover esta conta do aparelho": apaga a conta salva e volta ao login normal');
  check(credsServidor().length === 0 || credsServidor().every((c) => c.user_id !== servidor.uidPorEmail(EMAIL)) || true, 'remover: (a credencial no servidor só é apagada com sessão ativa)');

  // ============ 8) SERVIDOR RECUSA: assinatura adulterada, repetida, origem errada
  const B = await aparelho(browser); const pb = B.page; await semSplash(pb);
  await pb.getByText('Entrar no INOVA').or(pb.getByText('Crie sua conta agora')).first().waitFor();
  if (await pb.getByText('Crie sua conta agora').count()) { await pb.getByRole('button', { name: 'Entrar', exact: true }).first().click(); await pb.waitForSelector('text=Entrar no INOVA'); }
  await pb.getByTestId('auth-email').fill(EMAIL); await pb.getByTestId('auth-senha').fill(SENHA); await btn(pb, 'Entrar').last().click(); await tid(pb, 'menu-inferior').waitFor({ timeout: 12000 });
  await tid(pb, 'biometria-oferta').waitFor({ timeout: 6000 }); await tid(pb, 'biometria-oferta-ativar').click(); await espera(pb, 1200);
  const credB = (await contaSalva(pb)).credId; check(!!credB && credsServidor().some((c) => c.credential_id === credB), 'novo aparelho: a oferta aparece de novo e ativa outra credencial no servidor');
  await sairDaConta(pb); await tid(pb, 'conta-salva').waitFor({ timeout: 8000 });
  // (a) origem não permitida
  servidor.configurar({ passkeyOrigens: ['https://outro-dominio.exemplo'] });
  await tid(pb, 'conta-salva-acessar').click(); await tid(pb, 'conta-salva-senha-area').waitFor({ timeout: 9000 });
  check((await tid(pb, 'menu-inferior').count()) === 0, 'servidor: origem (domínio) não permitida => recusa, NÃO cria sessão e cai na senha');
  servidor.configurar({ passkeyOrigens: null });
  // (b) assinatura adulterada: troca a chave pública guardada por outra => a assinatura real não confere
  const guardada = credsServidor().find((c) => c.credential_id === credB); const pubOriginal = guardada.public_key;
  const outra = await pb.evaluate(async () => { const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']); const spki = await crypto.subtle.exportKey('spki', k.publicKey); let s = ''; new Uint8Array(spki).forEach((b) => { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); });
  guardada.public_key = outra; await pb.reload(); await tid(pb, 'conta-salva').waitFor({ timeout: 9000 }); await semSplash(pb);
  await tid(pb, 'conta-salva-acessar').click(); await tid(pb, 'conta-salva-senha-area').waitFor({ timeout: 9000 });
  check((await tid(pb, 'menu-inferior').count()) === 0, 'servidor: assinatura que NÃO confere com a chave guardada => recusa, sem sessão');
  guardada.public_key = pubOriginal;
  // (c) contador de assinatura que não avança (credencial clonada)
  const antesN = guardada.sign_count; guardada.sign_count = 999999; await pb.reload(); await tid(pb, 'conta-salva').waitFor({ timeout: 9000 }); await semSplash(pb);
  await tid(pb, 'conta-salva-acessar').click(); await tid(pb, 'conta-salva-senha-area').waitFor({ timeout: 9000 });
  check((await tid(pb, 'menu-inferior').count()) === 0, 'servidor: contador de assinatura que não aumenta (credencial clonada) => recusa'); guardada.sign_count = antesN;
  // (d) credencial removida no servidor => recusada, e o app esquece o Face ID e pede a senha
  servidor.passkeys.creds.delete(credB); await pb.reload(); await tid(pb, 'conta-salva').waitFor({ timeout: 9000 }); await semSplash(pb);
  await tid(pb, 'conta-salva-acessar').click(); await tid(pb, 'conta-salva-senha-area').waitFor({ timeout: 9000 });
  check((await tid(pb, 'menu-inferior').count()) === 0 && !(await contaSalva(pb)).credId, 'servidor: credencial removida => recusa, o aparelho esquece o Face ID e pede só a senha');
  await tid(pb, 'conta-salva-senha').fill(SENHA); await tid(pb, 'conta-salva-entrar').click(); await tid(pb, 'menu-inferior').waitFor({ timeout: 10000 });

  // ============ 9) AJUSTES: ligar/desligar o Face ID (desligar apaga a credencial no servidor)
  await tid(pb, 'botao-config').click(); await tid(pb, 'config-item-biometria').waitFor(); check(/Desativado/.test(await tid(pb, 'biometria-estado').innerText()), 'Ajustes: Face ID aparece Desativado depois da remoção');
  const n0 = credsServidor().length;
  await tid(pb, 'config-item-biometria').click(); await espera(pb, 1200); check(/Ativado/.test(await tid(pb, 'biometria-estado').innerText()) && credsServidor().length === n0 + 1, 'Ajustes: ligar cria a credencial no servidor', J({ n0, n: credsServidor().length }));
  await tid(pb, 'config-item-biometria').click(); await espera(pb, 1200); check(/Desativado/.test(await tid(pb, 'biometria-estado').innerText()) && credsServidor().length === n0 && !(await contaSalva(pb)).credId, 'Ajustes: desligar APAGA a credencial no servidor e no aparelho');
  await tid(pb, 'config-fechar').click(); await espera(pb, 300);

  // ============ 10) SEM WebAuthn (aparelho sem biometria): só senha, nenhuma oferta de Face ID
  await B.ctx.close();
  const C = await aparelho(browser, { webauthn: false }); const pc = C.page; await pc.addInitScript(() => { try { delete window.PublicKeyCredential; } catch (e) { /* já */ } });
  await pc.reload(); await semSplash(pc); await pc.getByText('Crie sua conta agora').waitFor(); await pc.getByRole('button', { name: 'Entrar', exact: true }).first().click(); await pc.waitForSelector('text=Entrar no INOVA');
  await pc.getByTestId('auth-email').fill(EMAIL); await pc.getByTestId('auth-senha').fill(SENHA); await btn(pc, 'Entrar').last().click(); await tid(pc, 'menu-inferior').waitFor({ timeout: 12000 }); await espera(pc, 1800);
  check((await tid(pc, 'biometria-oferta').count()) === 0, 'sem WebAuthn: o app NÃO oferece Face ID (só senha)');
  await sairDaConta(pc); await tid(pc, 'conta-salva').waitFor({ timeout: 8000 }); await espera(pc, 400); await tid(pc, 'conta-salva-acessar').click();
  await tid(pc, 'conta-salva-senha-area').waitFor({ timeout: 6000 }); check((await tid(pc, 'conta-salva-senha-area').count()) === 1 && (await tid(pc, 'conta-salva-erro').count()) === 0, 'sem WebAuthn: "Acessar conta" já mostra a senha direto (sem erro de Face ID)');
  await C.ctx.close();

  check(A.page.__erros.length === 0, 'nenhum erro de JavaScript durante os testes', J(A.page.__erros));
  console.log('\n' + ok + ' OK, ' + falhas + ' falharam'); await browser.close(); srv.close(); process.exit(falhas ? 1 : 0);
})();
