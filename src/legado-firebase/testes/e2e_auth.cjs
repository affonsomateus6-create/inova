// Teste ponta a ponta do login/cadastro: app REAL + Firebase SIMULADO (não fala com a internet).
const { chromium } = require('playwright');
const fs = require('fs');
const BUNDLE = process.env.BUNDLE || '/tmp/auth/bundle.js';
const HTML = '/tmp/auth/idx.html';
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
let ok = 0, falhas = 0;
const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const btn = (p, n) => p.getByRole('button', { name: n, exact: true });
const corpo = (p) => p.locator('body').innerText();
const ls = (p) => p.evaluate(() => Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)])));
const cap = (p, k) => p.evaluate((k) => { const v = Object.entries(localStorage).find(([a]) => a.startsWith('CapacitorStorage.') && a.endsWith(':' + k)); return v ? JSON.parse(v[1]) : null; }, k);
const fs_ = (p, path) => p.evaluate((x) => JSON.parse(localStorage.getItem('fake:fs:' + x) || 'null'), path);
const uidDe = (p, email) => p.evaluate((e) => JSON.parse(localStorage.getItem('fake:auth:usuarios'))[e].uid, email);

async function novoCtx(browser, { locale = 'pt-BR', seed } = {}) {
  const ctx = await browser.newContext({ locale, viewport: { width: 420, height: 950 } });
  const page = await ctx.newPage(); page.setDefaultTimeout(6000); page.__erros = []; page.on('pageerror', (e) => page.__erros.push(e.message));
  if (seed) await ctx.addInitScript((s) => { if (!localStorage.getItem('__seeded')) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); localStorage.setItem('__seeded', '1'); } }, seed);
  await page.goto('file://' + HTML);
  return { ctx, page };
}
const irParaEntrar = async (p) => { await p.waitForSelector('[data-testid="onboarding"]'); await btn(p, 'Já tenho uma conta').click(); await p.waitForSelector('text=Entrar no INOVA'); };
async function cadastrar(p, email, senha) { await p.getByRole('button', { name: 'Cadastrar', exact: true }).click(); await p.locator('input[type="email"]').fill(email); await p.locator('input[type="password"]').fill(senha); await btn(p, 'Criar conta').click(); }
async function entrar(p, email, senha) { await p.locator('input[type="email"]').fill(email); await p.locator('input[type="password"]').fill(senha); await btn(p, 'Entrar').last().click(); }
async function esperarApp(p) {
  await p.locator('.nav-scroll').or(p.getByText('Pular por enquanto')).first().waitFor({ timeout: 8000 });
  if (!(await p.locator('.nav-scroll').count())) { await btn(p, 'Pular por enquanto').click(); await p.waitForSelector('.nav-scroll'); } // conta sem perguntas iniciais: o app as oferece uma vez
}
async function sair(p) { await p.locator('button:has([data-icon="Settings"])').click(); await p.getByText('Sair da conta').click(); await p.locator('[data-testid="onboarding"]').or(p.getByText('Entrar no INOVA')).first().waitFor(); }

(async () => {
  const browser = await chromium.launch();
  const A = 'ana.silva@gmail.com', B = 'bruno@teste.com';
  const { ctx, page } = await novoCtx(browser);

  // ---- 1) conexão: o SDK foi iniciado com o SEU projeto ----
  await page.waitForSelector('[data-testid="onboarding"]');
  const cfg = await page.evaluate(() => window.__fbConfig);
  check(cfg && cfg.projectId === 'inova-4d8b5' && cfg.authDomain === 'inova-4d8b5.firebaseapp.com' && cfg.apiKey === 'AIzaSyC-gQCiOxPvXJZbZqzH4MVoz58ty-L2q78' && cfg.appId === '1:365651633496:web:c51c33889ac7793396b12d' && cfg.storageBucket === 'inova-4d8b5.firebasestorage.app' && cfg.messagingSenderId === '365651633496', 'initializeApp recebeu o firebaseConfig do projeto inova-4d8b5, idêntico ao seu trecho');
  check(await page.evaluate(() => !!(window.NOVIX_AUTH && window.NOVIX_AUTH.ativo && window.NOVIX_AUTH.minSenha === 6 && window.NOVIX_ONBOARDING_SYNC)), 'a ponte window.NOVIX_AUTH e a sincronização do onboarding foram instaladas');

  // ---- 2) tela de entrada: só e-mail e senha ----
  await irParaEntrar(page);
  check(await page.locator('input').count() === 2 && !(await corpo(page)).match(/Google|Facebook/), 'login: só e-mail e senha, sem Google/Facebook');
  await page.getByRole('button', { name: 'Cadastrar', exact: true }).click();
  check(await page.locator('input').count() === 2, 'cadastro: só e-mail e senha');

  // ---- 3) validações antes de falar com o Firebase ----
  await cadastrar(page, 'isso-nao-e-email', 'senha123');
  check((await corpo(page)).includes('e-mail'), 'e-mail inválido é recusado');
  await page.locator('input[type="email"]').fill(A); await page.locator('input[type="password"]').fill('abc12'); await btn(page, 'Criar conta').click();
  check((await corpo(page)).includes('pelo menos 6 caracteres'), 'senha com menos de 6 caracteres é recusada (regra do Firebase)');

  // ---- 4) cadastro real ----
  await page.locator('input[type="password"]').fill('senha123'); await btn(page, 'Criar conta').click();
  await esperarApp(page);
  check((await corpo(page)).includes('Olá, Ana'), 'cadastro cria a conta e abre o app ("Olá, Ana", nome vindo do e-mail)');
  const uidA = await uidDe(page, A);
  const perfil = await fs_(page, 'users/' + uidA);
  check(perfil && perfil.email === A && perfil.nome === 'Ana Silva' && !('senha' in perfil) && !('assinaturaAtiva' in perfil) && typeof perfil.atualizadoEm === 'string', 'perfil gravado em users/{uid} (e-mail e nome; SEM senha e SEM assinatura)', JSON.stringify(perfil));
  const todo = await ls(page);
  const vazou = Object.entries(todo).filter(([k, v]) => !k.startsWith('fake:auth:') && String(v).includes('senha123'));
  check(vazou.length === 0, 'a SENHA não fica guardada em nenhum lugar do app (só no Firebase simulado)', JSON.stringify(vazou.map(x => x[0])));
  const conta = await cap(page, 'novix-account');
  check(conta && conta.loggedIn === true && conta.uid === uidA && conta.email === A, 'conta local ligada ao uid do Firebase', JSON.stringify(conta));
  check(!todo['CapacitorStorage.novix-users'], 'a lista local de contas (com senhas) não é usada');

  // ---- 5) sessão sobrevive a recarregar ----
  await page.reload(); await esperarApp(page);
  check((await corpo(page)).includes('Olá, Ana'), 'recarregar a página mantém a sessão (sem pedir login)');

  // ---- 6) dados separados por conta ----
  await page.evaluate(() => window.storage.set('novix-clients', JSON.stringify([{ id: 'c1', nome: 'Cliente da Ana', telefone: '', endereco: '', cpf: '', obs: '', dataCadastro: '2026-11-05' }])));
  await page.reload(); await esperarApp(page);
  await page.locator('.nav-scroll button').nth(1).click();
  check(await page.getByText('Cliente da Ana', { exact: true }).count() === 1, 'a conta A enxerga os próprios clientes');
  await sair(page);
  check(await page.evaluate(() => window.NOVIX_AUTH.ativo) && !(await corpo(page)).includes('Cliente da Ana'), 'sair leva ao visitante e some com os dados da conta');
  await irParaEntrar(page).catch(() => {});
  if (!(await page.getByText('Entrar no INOVA').count())) await irParaEntrar(page);
  await cadastrar(page, B, 'outrasenha');
  await esperarApp(page);
  const clientesB = await page.evaluate(() => window.storage.get('novix-clients').then(r => r.value).catch(() => null));
  check(clientesB === null || (JSON.parse(clientesB).length === 0 && !clientesB.includes('Cliente da Ana')), 'a conta B NÃO vê os clientes da conta A (dados isolados por conta)', String(clientesB));
  await sair(page);

  // ---- 7) login: errado, inexistente, certo ----
  if (!(await page.getByText('Entrar no INOVA').count())) await irParaEntrar(page);
  await entrar(page, A, 'senha-errada');
  const m1 = await corpo(page);
  check(m1.includes('E-mail ou senha incorretos.'), 'senha errada: "E-mail ou senha incorretos."');
  await entrar(page, 'ninguem@teste.com', 'qualquer1');
  check((await corpo(page)).includes('E-mail ou senha incorretos.'), 'e-mail inexistente: a MESMA mensagem (não revela quem tem conta)');
  await entrar(page, A, 'senha123');
  await esperarApp(page);
  await page.locator('.nav-scroll button').nth(1).click();
  check(await page.getByText('Cliente da Ana', { exact: true }).count() === 1, 'entrar com e-mail e senha certos devolve os dados da conta A');
  await sair(page);

  // ---- 8) cadastro duplicado, recuperar senha, excesso de tentativas, falhas de rede/configuração ----
  if (!(await page.getByText('Entrar no INOVA').count())) await irParaEntrar(page);
  await cadastrar(page, A.toUpperCase(), 'outra12345');
  check((await corpo(page)).includes('Já existe uma conta com esse e-mail'), 'e-mail já cadastrado (mesmo em maiúsculas) é recusado');
  await page.getByRole('button', { name: 'Entrar', exact: true }).first().click();
  await page.getByText('Esqueci minha senha').click();
  check(await page.locator('input').count() === 1 && (await corpo(page)).includes('enviaremos um link'), 'recuperar senha: pede só o e-mail e explica que vai um link');
  await page.locator('input[type="email"]').fill(A); await btn(page, 'Enviar link de redefinição').click();
  await page.waitForSelector('text=enviamos um link');
  const resets = await page.evaluate(() => JSON.parse(localStorage.getItem('fake:auth:resets') || '[]'));
  check(resets.length === 1 && resets[0].email === A && resets[0].idioma === 'pt-BR', 'e-mail de redefinição pedido ao Firebase em português (pt-BR)', JSON.stringify(resets));
  await page.getByText('Esqueci minha senha').click();
  await page.locator('input[type="email"]').fill('naoexiste@teste.com'); await btn(page, 'Enviar link de redefinição').click();
  await page.waitForSelector('text=enviamos um link');
  check(JSON.parse(await page.evaluate(() => localStorage.getItem('fake:auth:resets'))).length === 1, 'e-mail sem conta: mesma mensagem, mas nada é enviado (não revela quem tem conta)');
  for (let i = 0; i < 6; i++) await entrar(page, B, 'errada' + i);
  check((await corpo(page)).includes('Muitas tentativas'), 'muitas tentativas erradas: "Muitas tentativas..."');
  await page.evaluate(() => { window.__fbFail = { auth: 'auth/network-request-failed' }; });
  await entrar(page, A, 'senha123');
  check((await corpo(page)).includes('Sem conexão com a internet'), 'sem internet: mensagem clara');
  await page.evaluate(() => { window.__fbFail = { auth: 'auth/operation-not-allowed' }; });
  await entrar(page, A, 'senha123');
  check((await corpo(page)).includes('indisponível no momento') && !(await corpo(page)).includes('operation-not-allowed'), 'login por e-mail desativado no Firebase: mensagem neutra (sem expor detalhe técnico)');
  await page.evaluate(() => { window.__fbFail = null; });

  // ---- 9) Firestore fora do ar: a conta é criada, mas o plano não é confirmado ----
  await page.evaluate(() => { window.__fbFail = { firestore: 'unavailable' }; });
  await page.getByRole('button', { name: 'Cadastrar', exact: true }).click();
  await page.locator('input[type="email"]').fill('carla@teste.com'); await page.locator('input[type="password"]').fill('senhaCarla'); await btn(page, 'Criar conta').click();
  await esperarApp(page);
  // Desde os planos: sem Firestore o app NÃO consegue confirmar o plano e, por segurança, não libera (falha FECHADA).
  check((await corpo(page)).includes('Não foi possível verificar seu plano') && !(await corpo(page)).includes('Olá, Carla'), 'Firestore indisponível: a conta é criada, mas o plano não pode ser confirmado e o app NÃO libera (falha fechada)');
  await page.evaluate(() => { window.__fbFail = null; });
  await page.getByTestId('plano-tentar').click(); await page.waitForTimeout(700);
  check((await corpo(page)).includes('Olá, Carla'), 'Firestore voltou + "Tentar de novo": o app abre');
  check(page.__erros.length === 0, 'sem erros de JavaScript na sessão principal', JSON.stringify(page.__erros));
  await ctx.close();

  // ---- 10) cadastro pelas perguntas iniciais + login em aparelho novo ----
  {
    const c = await novoCtx(browser); const p = c.page;
    await p.waitForSelector('[data-testid="onboarding"]');
    await btn(p, 'Continuar').click(); await btn(p, 'Começar').click();
    await p.locator('[role="radio"]', { hasText: 'Sim, já tenho' }).click(); await btn(p, 'Continuar').click();
    await p.locator('[role="radio"]', { hasText: 'Moda e vestuário' }).click(); await btn(p, 'Continuar').click();
    await p.locator('input[maxlength="60"]').fill('Boutique Lu'); await btn(p, 'Continuar').click();
    await btn(p, 'Pular').click();
    await p.waitForSelector('[data-testid="boas-vindas"]'); await btn(p, 'Continuar').click();
    await p.locator('input[type="email"]').fill('lu@boutique.com'); await p.locator('input[type="password"]').fill('senhaLu12'); await btn(p, 'Criar conta').click();
    await esperarApp(p);
    const uid = await uidDe(p, 'lu@boutique.com');
    const onb = await fs_(p, 'users/' + uid + '/onboarding/profile');
    check(onb && onb.answers.companyName === 'Boutique Lu' && onb.language === 'pt' && onb.v === 1, 'respostas do onboarding gravadas em users/{uid}/onboarding/profile', JSON.stringify(onb));
    check((await fs_(p, 'users/' + uid)).nomeLoja === 'Boutique Lu', 'nome da loja vai para o perfil');
    check(await cap(p, 'novix-onb-draft') === null && !(await ls(p))['CapacitorStorage.novix-onb-draft'], 'o rascunho de visitante é apagado depois do cadastro');
    // "aparelho novo": some tudo que é local E a sessão; só a nuvem (Auth + Firestore) fica
    await p.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('CapacitorStorage.')) localStorage.removeItem(k); localStorage.setItem('fake:auth:sessao', 'null'); });
    await p.reload(); await p.waitForSelector('[data-testid="onboarding"]'); await btn(p, 'Já tenho uma conta').click();
    await entrar(p, 'lu@boutique.com', 'senhaLu12'); await esperarApp(p);
    const c2 = await cap(p, 'novix-account');
    check(c2 && c2.nomeLoja === 'Boutique Lu' && c2.onboarding && !!c2.onboarding.completedAt && c2.ramoAtividade === 'Vestuário e moda' && (await corpo(p)).includes('Olá, Lu'), 'login em aparelho novo: a conta é reconstruída a partir do Firestore (nome da loja e onboarding)', JSON.stringify(c2));
    check(await p.locator('[data-testid="onboarding"]').count() === 0, 'e não repete as perguntas iniciais');
    check(p.__erros.length === 0, '10 sem erros de JavaScript', JSON.stringify(p.__erros));
    await c.ctx.close();
  }

  // ---- 11) sessão local antiga NÃO vale como login + adoção dos dados antigos ----
  {
    const legado = {
      'CapacitorStorage.novix-account': JSON.stringify({ loggedIn: true, provider: 'E-mail', nome: 'Antigo', email: 'antigo@x.com', assinaturaAtiva: true }),
      'CapacitorStorage.novix-users': JSON.stringify([{ id: 'u', nome: 'Antigo', email: 'antigo@x.com', senha: 'SENHA-EM-TEXTO-PURO' }]),
      'CapacitorStorage.novix-products': JSON.stringify([{ id: 'p1', nome: 'Produto Antigo', codigo: '1', categoria: 'x', estoque: 7, valorCompra: 1, valorVenda: 2 }]),
    };
    const c = await novoCtx(browser, { seed: legado }); const p = c.page;
    await p.locator('[data-testid="onboarding"]').or(p.getByText('Entrar no INOVA')).first().waitFor();
    check(await p.locator('.nav-scroll').count() === 0, 'sessão local antiga ("loggedIn": true) NÃO abre o app sem passar pelo Firebase');
    await btn(p, 'Já tenho uma conta').click().catch(() => {});
    await p.getByRole('button', { name: 'Cadastrar', exact: true }).click();
    await p.locator('input[type="email"]').fill('primeira@teste.com'); await p.locator('input[type="password"]').fill('primeira12'); await btn(p, 'Criar conta').click();
    await esperarApp(p);
    const prods = await p.evaluate(() => window.storage.get('novix-products').then(r => JSON.parse(r.value)).catch(() => null));
    check(prods && prods[0] && prods[0].nome === 'Produto Antigo', 'a PRIMEIRA conta do aparelho herda os dados antigos (produtos)');
    check(!(await ls(p))['CapacitorStorage.novix-users'], 'a lista antiga de contas (com senha em texto puro) é apagada');
    await sair(p); await p.locator('[data-testid="onboarding"]').or(p.getByText('Entrar no INOVA')).first().waitFor();
    if (!(await p.getByText('Entrar no INOVA').count())) await btn(p, 'Já tenho uma conta').click();
    await cadastrar(p, 'segunda@teste.com', 'segunda12'); await esperarApp(p);
    const prods2 = await p.evaluate(() => window.storage.get('novix-products').then(r => r.value).catch(() => null));
    check(prods2 === null || (JSON.parse(prods2).length === 0 && !prods2.includes('Produto Antigo')), 'a segunda conta NÃO herda os dados antigos (só a primeira)', String(prods2));
    check(p.__erros.length === 0, '11 sem erros de JavaScript', JSON.stringify(p.__erros));
    await c.ctx.close();
  }

  // ---- 12) mensagens em inglês e espanhol ----
  for (const [locale, lang, entrarTxt, cadTxt, esperado, tab] of [['en-US', 'en', 'Sign in', 'Create account', 'Incorrect email or password.', 'Sign up'], ['es-ES', 'es', 'Entrar', 'Crear cuenta', 'Correo o contraseña incorrectos.', 'Registrarse']]) {
    const c = await novoCtx(browser, { locale, seed: { 'CapacitorStorage.novix-lang': JSON.stringify(lang), 'fake:auth:usuarios': JSON.stringify({ 'x@x.com': { uid: 'uid9x', email: 'x@x.com', senha: 'certa123' } }) } }); const p = c.page;
    await p.waitForSelector('[data-testid="onboarding"]');
    await p.getByRole('button', { name: /account|cuenta/i }).last().click();
    await p.locator('input[type="email"]').fill('x@x.com'); await p.locator('input[type="password"]').fill('errada1');
    await p.getByRole('button', { name: entrarTxt, exact: true }).last().click();
    await p.waitForSelector('text=' + esperado);
    check(true, `${lang}: erro de login traduzido ("${esperado}")`);
    await c.ctx.close();
  }

  console.log(`\n${ok} verificações OK, ${falhas} falhas`);
  await browser.close(); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error('ERRO NO TESTE:', e.message.split('\n').slice(0, 8).join('\n')); process.exit(2); });
