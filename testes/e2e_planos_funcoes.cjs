// APP REAL + SUPABASE SIMULADO: cadastro sem País/WhatsApp, planos com ícones e diferenças em destaque, e perguntas iniciais só para conta nova.
// REAL: o app inteiro num Chromium (formulários, validações, máscara do telefone, olhinho da senha, modais, layout no celular).
// SIMULADO: o Supabase (servidor de teste que imita Auth + tabelas). O envio real do e-mail de troca de e-mail NÃO é testado aqui (depende do SMTP do projeto).
const { chromium } = require('playwright'); const fs = require('fs');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_planosfn.html'; const SAIDA = '/tmp/cb/planosfn'; fs.mkdirSync(SAIDA, { recursive: true });
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor();
const btn = (p, n) => p.getByRole('button', { name: n, exact: true }); const corpo = (p) => p.locator('body').innerText(); const tid = (p, id) => p.getByTestId(id);
const PT = (k) => { const m = require('fs').readFileSync(__dirname + '/../src/App.jsx', 'utf8'); const r = m.match(new RegExp("'" + k.replace('.', '\\.') + "': '((?:[^'\\\\]|\\\\.)*)'")); return r ? r[1] : k; };
async function aparelho(browser, largura = 420) {
  const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: largura, height: 950 } }); const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.__erros = [];
  page.on('pageerror', (e) => { page.__erros.push(e.message); if (process.env.DEBUG_E2E) console.log('PAGEERROR', e.message); });
  await page.exposeFunction('__sb', (op, p) => servidor.rpc(op, p)); await page.addInitScript(require('./auxiliar_conta_salva.cjs')); await page.goto('file://' + HTML); return { ctx, page };
}
const irParaEntrar = async (p) => { await p.getByText('Entrar no INOVA').or(p.getByText('Crie sua conta agora')).first().waitFor(); if (await p.getByText('Crie sua conta agora').count()) { await p.getByRole('button', { name: 'Entrar', exact: true }).first().click(); await p.waitForSelector('text=Entrar no INOVA'); } };
async function esperarApp(p) { await p.locator('.nav-scroll').or(p.getByText('Pular por enquanto')).first().waitFor({ timeout: 9000 }); if (!(await p.locator('.nav-scroll').count())) { await btn(p, 'Pular por enquanto').click(); await p.waitForSelector('.nav-scroll'); } }
async function entrar(p, email, senha) { await p.getByTestId('auth-email').fill(email); await p.getByTestId('auth-senha').fill(senha); await btn(p, 'Entrar').last().click(); }
const abrirConfig = async (p) => { await p.locator('button:has([data-icon="Menu"])').click(); await tid(p, 'config-hub').waitFor(); await tid(p, 'config-item-conta').click(); await tid(p, 'secao-conta').waitFor(); };
const fecharModal = async (p) => { await p.locator('.inova-modal-fundo').last().click({ position: { x: 3, y: 3 } }); await p.waitForTimeout(250); };
const semRolagemLateral = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && document.body.scrollWidth <= window.innerWidth + 1);
async function preencherCadastro(p, { nome = 'Maria Souza', loja = 'Mercadinho da Maria', ramo = 'Alimentação', pais = 'Brasil', email, senha, confirma }) {
  await p.getByRole('button', { name: 'Cadastrar', exact: true }).click({ timeout: 2500 }).catch(() => {}); await tid(p, 'cad-nome').fill(nome); await tid(p, 'cad-loja').fill(loja);
  if (ramo) await tid(p, 'cad-ramo').selectOption(ramo); 
  await tid(p, 'auth-email').fill(email); await tid(p, 'cad-senha').fill(senha); await tid(p, 'cad-confirmar').fill(confirma === undefined ? senha : confirma);
}

(async () => {
  const browser = await chromium.launch();
  // ============ cadastro: sem País e sem "DDD" ============
  const d1 = await aparelho(browser); const p1 = d1.page; await p1.getByText('Crie sua conta agora').waitFor(); await tid(p1, 'cad-nome').waitFor();
  check(await tid(p1, 'cad-pais').count() === 0 && !(await corpo(p1)).includes('País'), 'o cadastro NÃO tem mais o campo País (Brasil)');
  const tx = await corpo(p1); check(!/DDD/i.test(tx) && !/whatsapp/i.test(tx) && await tid(p1, 'cad-whatsapp').count() === 0, 'o cadastro NÃO pede mais o WhatsApp (nem fala em DDD)', tx.slice(0, 300));
  await preencherCadastro(p1, { email: 'nova@loja.com', senha: 'senhaNova123' }); await btn(p1, 'Criar conta').click(); await esperarApp(p1); const uid = servidor.uidPorEmail('nova@loja.com');
  const perfil = servidor.linhas('perfis', uid)[0] || servidor.S.tabelas.perfis.find((r) => r.user_id === uid);
  check(!!perfil && !perfil.telefone && !(perfil.dados && perfil.dados.whatsapp), 'a conta é criada sem WhatsApp (perfil sem telefone, sem erro)', JSON.stringify(perfil).slice(0, 300));

  // ============ conta que já existia: SEM as perguntas iniciais ============
  // simula uma conta antiga (criada em outro dia e sem as respostas do onboarding) entrando de novo
  const d2 = await aparelho(browser); const p2 = d2.page; await p2.getByText('Crie sua conta agora').waitFor();
  await preencherCadastro(p2, { email: 'antiga@loja.com', senha: 'senhaAntiga123', nome: 'Conta Antiga' }); await btn(p2, 'Criar conta').click();
  await p2.getByText('Pular por enquanto').waitFor(); check(true, 'conta recém-criada (hoje): vê as perguntas iniciais UMA vez, como antes'); await btn(p2, 'Pular por enquanto').click(); await p2.waitForSelector('.nav-scroll');
  const uidA = servidor.uidPorEmail('antiga@loja.com');
  const rowP = servidor.S.tabelas.perfis.find((r) => r.user_id === uidA); if (rowP && rowP.dados) { rowP.dados.criadoEm = '2026-01-10'; delete rowP.dados.onboarding; }
  servidor.S.tabelas.configuracoes = servidor.S.tabelas.configuracoes.filter((r) => !(r.user_id === uidA && r.chave === 'onboarding'));
  await p2.locator('button:has([data-icon="Menu"])').click(); await p2.getByText('Sair da conta').click(); await irParaEntrar(p2);
  const d3 = await aparelho(browser); const p3 = d3.page; await irParaEntrar(p3); await entrar(p3, 'antiga@loja.com', 'senhaAntiga123'); await p3.waitForSelector('.nav-scroll', { timeout: 9000 });
  check(await p3.getByText('Pular por enquanto').count() === 0 && !/Você já tem um negócio|Com o que você trabalha|Quantas pessoas/.test(await corpo(p3)), 'conta antiga (sem respostas guardadas) entrando em aparelho novo: vai direto ao app, SEM as perguntas');
  await p3.reload(); await p3.waitForSelector('.nav-scroll', { timeout: 9000 }); check(await p3.getByText('Pular por enquanto').count() === 0, 'e continua sem perguntas depois de recarregar');

  // ============ tela de planos: funções com ícone e diferenças em destaque ============
  await p3.locator('.nav-scroll').first().waitFor(); await p3.locator('button:has([data-icon="Menu"])').click(); await tid(p3, 'config-hub').waitFor();
  await p3.getByTestId('config-item-plano').click().catch(() => {}); await p3.waitForTimeout(300);
  const aberto = await tid(p3, 'meu-plano-upgrade').count() || await tid(p3, 'acesso-planos').count();
  let pl = p3; if (!aberto) { /* fallback: conta nova abre a tela de planos direto */ }
  await p3.close().catch(() => {});
  const d4 = await aparelho(browser, 1100); const p4 = d4.page; await p4.getByText('Crie sua conta agora').waitFor(); servidor.configurar({ testeGratis: true, testeHabilitado: false });
  await preencherCadastro(p4, { email: 'planos@loja.com', senha: 'senhaPlanos123', nome: 'Quem Escolhe Plano' }); await btn(p4, 'Criar conta').click(); await tid(p4, 'acesso-planos').waitFor();
  const FN = { inicial: ['vendas', 'produtos', 'clientes', 'estoque', 'relatorios', 'pagamentos', 'historico', 'registro'], medio: ['computador', 'infinitepay', 'leitor', 'investimentos', 'caixa'], avancado: ['funcionarios', 'senha', 'fornecedores', 'orcamentos'] };
  const NOMES = { vendas: 'Controle de vendas', produtos: 'Cadastro de produtos', clientes: 'Cadastro de clientes', estoque: 'Controle de estoque', relatorios: 'Relatórios', pagamentos: 'Meios de pagamento', historico: 'Histórico de vendas', registro: 'Registro de vendas', computador: 'Integração do INOVA com o computador', infinitepay: 'Integração com a InfinitePay', leitor: 'Leitor de código de barras', investimentos: 'Investimentos', funcionarios: 'Cadastro de funcionários', senha: 'Senha para pessoa com acesso restrito', fornecedores: 'Fornecedores', caixa: 'Caixa: abrir, fechar e conferir', orcamentos: 'Orçamentos' };
  const dentroDe = async (plano) => (await tid(p4, 'acesso-inclui-' + plano).innerText()).replace(/\s+/g, ' ');
  const esperado = { inicial: FN.inicial, medio: [...FN.inicial, ...FN.medio], avancado: [...FN.inicial, ...FN.medio, ...FN.avancado] };
  for (const plano of ['inicial', 'medio', 'avancado']) {
    const t = await dentroDe(plano); const tem = esperado[plano], nao = Object.keys(NOMES).filter((k) => !tem.includes(k));
    check(tem.every((k) => t.includes(NOMES[k])), `plano ${plano}: mostra exatamente as funções pedidas (${tem.length})`, tem.filter((k) => !t.includes(NOMES[k])).join());
    check(nao.every((k) => !t.includes(NOMES[k])), `plano ${plano}: não mostra funções de planos acima`, nao.filter((k) => t.includes(NOMES[k])).join());
    check(await p4.locator(`[data-testid="acesso-inclui-${plano}"] svg`).count() >= tem.length, `plano ${plano}: cada função tem o seu ícone`);
    check(await tid(p4, 'acesso-descricao-' + plano).count() === 1 && (await tid(p4, 'acesso-descricao-' + plano).innerText()).length > 20, `plano ${plano}: tem a descrição do plano`);
  }
  check(await tid(p4, 'acesso-diferenca-inicial').count() === 0, 'Inicial: não tem bloco de diferença (é a base)');
  for (const plano of ['medio', 'avancado']) {
    const caixa = tid(p4, 'acesso-diferenca-' + plano); const t = (await caixa.innerText()).replace(/\s+/g, ' ');
    const proprio = FN[plano]; check(proprio.every((k) => t.includes(NOMES[k])) && await caixa.locator('li').count() === proprio.length, `${plano}: o bloco em DESTAQUE tem só as ${proprio.length} novidades do plano`);
    check(t.includes('NOVO') && (await caixa.evaluate((e) => getComputedStyle(e).backgroundColor)) !== 'rgba(0, 0, 0, 0)' && (await caixa.evaluate((e) => parseFloat(getComputedStyle(e).borderTopWidth))) >= 1, `${plano}: o destaque tem fundo, borda e selo "NOVO"`, JSON.stringify([t.slice(0,120), await caixa.evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).borderTopWidth])]));
    const herd = (await tid(p4, 'acesso-herdadas-' + plano).innerText()).replace(/\s+/g, ' '); const esp = plano === 'medio' ? FN.inicial : [...FN.inicial, ...FN.medio]; check(esp.every((k) => herd.includes(NOMES[k])) && !proprio.some((k) => herd.includes(NOMES[k])), `${plano}: "Tudo do ${plano === 'medio' ? 'Inicial' : 'Médio'}" lista o que já vinha antes, separado das novidades`);
  }
  check(['inicial', 'medio', 'avancado'].length === 3 && (await Promise.all(['inicial', 'medio', 'avancado'].map((pl) => tid(p4, 'acesso-inclui-' + pl).innerText()))).every((x) => !/Limites|até \d+ clientes/.test(x)) && (await tid(p4, 'acesso-limites-inicial').count()) === 0, 'nenhum plano mostra texto de limite (todos são sem limite)');
  check(await p4.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'planos no computador: sem rolagem lateral da página');
  await p4.screenshot({ path: SAIDA + '/planos-desktop.png', fullPage: true });
  const d5 = await aparelho(browser, 380); const p5 = d5.page; await p5.getByText('Crie sua conta agora').waitFor(); await preencherCadastro(p5, { email: 'planos2@loja.com', senha: 'senhaPlanos123', nome: 'Celular' }); await btn(p5, 'Criar conta').click(); await tid(p5, 'acesso-planos').or(p5.getByText('Pular por enquanto')).first().waitFor(); if (await p5.getByText('Pular por enquanto').count()) await btn(p5, 'Pular por enquanto').click(); await tid(p5, 'acesso-planos').waitFor();
  check(await p5.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'planos no celular (380 px): sem rolagem lateral da página');
  await tid(p5, 'acesso-plano-avancado').scrollIntoViewIfNeeded(); await p5.waitForTimeout(300); await p5.screenshot({ path: SAIDA + '/planos-celular.png' });
  const erros = [p1, p2, p4, p5].flatMap((p) => p.__erros); check(erros.length === 0, 'nenhum erro de JavaScript', erros.join(' | '));
  await browser.close(); console.log('\n' + ok + ' OK, ' + falhas + ' falhas'); process.exit(falhas ? 1 : 0);
})();
