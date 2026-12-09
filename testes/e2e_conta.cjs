// APP REAL + SUPABASE SIMULADO: cadastro completo e "Minha conta" (editar dados, trocar senha de login, trocar e-mail, sair de todos os aparelhos).
// REAL: o app inteiro num Chromium (formulários, validações, máscara do telefone, olhinho da senha, modais, layout no celular).
// SIMULADO: o Supabase (servidor de teste que imita Auth + tabelas). O envio real do e-mail de troca de e-mail NÃO é testado aqui (depende do SMTP do projeto).
const { chromium } = require('playwright'); const fs = require('fs');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_conta.html'; const SAIDA = '/tmp/cb/conta'; fs.mkdirSync(SAIDA, { recursive: true });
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
async function preencherCadastro(p, { nome = 'Maria Souza', loja = 'Mercadinho da Maria', ramo = 'Alimentação', pais = 'Brasil', zap = '11987654321', email, senha, confirma }) {
  await p.getByRole('button', { name: 'Cadastrar', exact: true }).click({ timeout: 2500 }).catch(() => {}); await tid(p, 'cad-nome').fill(nome); await tid(p, 'cad-loja').fill(loja);
  if (ramo) await tid(p, 'cad-ramo').selectOption(ramo); 
  await tid(p, 'auth-email').fill(email); await tid(p, 'cad-senha').fill(senha); await tid(p, 'cad-confirmar').fill(confirma === undefined ? senha : confirma);
}

(async () => {
  await servidor.iniciar(); const browser = await chromium.launch(); const A = 'maria@loja.com'; const S1 = 'senhaForte123';
  // ============ 1) formulário de cadastro: campos e validações ============
  const d1 = await aparelho(browser); const p1 = d1.page; await irParaEntrar(p1);
  await p1.getByRole('button', { name: 'Cadastrar', exact: true }).click({ timeout: 2500 }).catch(() => {});
  for (const id of ['cad-nome', 'cad-loja', 'cad-ramo', 'auth-email', 'cad-senha', 'cad-confirmar']) check(await tid(p1, id).count() === 1, 'cadastro tem o campo ' + id);
  await tid(p1, 'cad-senha').fill('abc'); check((await tid(p1, 'forca-senha').innerText()).includes('fraca'), 'indicador de força: "abc" = fraca');
  await tid(p1, 'cad-senha').fill('abcdef12'); check((await tid(p1, 'forca-senha').innerText()).includes('média') || (await tid(p1, 'forca-senha').innerText()).includes('forte'), 'indicador de força: 8 caracteres com letras e números sobe de nível');
  await tid(p1, 'cad-senha').fill('Abcdef12345!xyz'); check((await tid(p1, 'forca-senha').innerText()).includes('forte'), 'indicador de força: senha longa e variada = forte');
  await tid(p1, 'cad-confirmar').fill('outra'); check(await tid(p1, 'cad-confirmar-erro').count() === 1, 'confirmação diferente mostra aviso na hora');
  await tid(p1, 'cad-confirmar').fill('Abcdef12345!xyz'); check(await tid(p1, 'cad-confirmar-erro').count() === 0, 'confirmação igual tira o aviso');
  check(await tid(p1, 'cad-senha').getAttribute('type') === 'password', 'senha começa oculta'); await p1.locator('[data-testid="cad-senha"] ~ button').click(); check(await tid(p1, 'cad-senha').getAttribute('type') === 'text', 'olhinho mostra a senha'); await p1.locator('[data-testid="cad-senha"] ~ button').click();
  await tid(p1, 'cad-loja').fill('Mercadinho da Maria'); await tid(p1, 'cad-ramo').selectOption('Alimentação'); check(await tid(p1, 'cad-whatsapp').count() === 0, 'o cadastro NÃO pede mais o WhatsApp');
  await p1.waitForTimeout(500); await p1.screenshot({ path: SAIDA + '/01-cadastro.png', fullPage: true });
  // validações que bloqueiam
  await tid(p1, 'auth-email').fill(A); await tid(p1, 'cad-nome').fill(''); await btn(p1, 'Criar conta').click(); await p1.waitForTimeout(300); check((await corpo(p1)).includes('nome completo') && servidor.uidPorEmail(A) === undefined, 'sem nome: não cria a conta e avisa');
  await tid(p1, 'cad-nome').fill('Maria Souza');
  await tid(p1, 'cad-senha').fill('12345'); await tid(p1, 'cad-confirmar').fill('12345'); await btn(p1, 'Criar conta').click(); await p1.waitForTimeout(300); check((await corpo(p1)).includes(PT('auth.errPassLenCloud')) && servidor.uidPorEmail(A) === undefined, 'senha curta (5): não cria a conta');
  await tid(p1, 'cad-senha').fill('1234567'); await tid(p1, 'cad-confirmar').fill('1234567'); await btn(p1, 'Criar conta').click(); await p1.waitForTimeout(300); check((await corpo(p1)).includes(PT('auth.errPassLenCloud')) && servidor.uidPorEmail(A) === undefined, 'senha com 7 caracteres: não cria a conta (mínimo agora é 8)');
  check(PT('auth.errPassLenCloud').includes('8 caracteres'), 'a mensagem diz 8 caracteres');
  await tid(p1, 'cad-senha').fill(S1); await tid(p1, 'cad-confirmar').fill('senhaDiferente1'); await btn(p1, 'Criar conta').click(); await p1.waitForTimeout(300); check((await corpo(p1)).includes(PT('auth.errPassMatch')) && servidor.uidPorEmail(A) === undefined, 'senhas diferentes: não cria a conta');
  // sucesso
  await tid(p1, 'cad-confirmar').fill(S1); await btn(p1, 'Criar conta').click(); await esperarApp(p1); const uid = servidor.uidPorEmail(A); check(!!uid, 'conta criada com todos os dados');
  const perf = servidor.linhas('perfis', uid)[0]; const dd = (perf && perf.dados) || {};
  check(perf && perf.nome === 'Maria Souza' && perf.email === A, 'perfil na nuvem: nome e e-mail', JSON.stringify(perf));
  check(dd.nomeLoja === 'Mercadinho da Maria' && dd.ramoAtividade === 'Alimentação' && dd.pais === 'Brasil' && !dd.whatsapp, 'perfil na nuvem: loja, ramo e país (sem WhatsApp, que não é mais pedido)', JSON.stringify(dd));
  check(!JSON.stringify(perf).includes(S1), 'a senha NÃO vai parar no perfil');

  // ============ 2) editar meus dados ============
  await abrirConfig(p1); await p1.waitForTimeout(500); await p1.screenshot({ path: SAIDA + '/02-configuracoes-conta.png' });
  check(await p1.getByText('Editar meus dados').count() >= 1 && await p1.getByText('Alterar senha de login').count() >= 1 && await p1.getByText('Alterar e-mail de login').count() >= 1 && await p1.getByText('Sair de todos os aparelhos').count() >= 1, 'Configurações mostra a seção de conta com as 4 opções');
  await p1.getByText('Editar meus dados').first().click(); await tid(p1, 'ed-nome').waitFor();
  check(await tid(p1, 'ed-nome').inputValue() === 'Maria Souza' && await tid(p1, 'ed-loja').inputValue() === 'Mercadinho da Maria' && await tid(p1, 'ed-whatsapp').inputValue() === '', 'edição já vem preenchida com os dados atuais (WhatsApp vazio: é opcional e pode ser colocado aqui)');
  await tid(p1, 'ed-nome').fill('M'); await tid(p1, 'ed-salvar').click(); await p1.waitForTimeout(250); check((await corpo(p1)).includes('nome completo') && servidor.linhas('perfis', uid)[0].nome === 'Maria Souza', 'edição: nome curto é recusado');
  await tid(p1, 'ed-nome').fill('Maria de Souza Lima'); await tid(p1, 'ed-loja').fill('Maria Variedades'); await tid(p1, 'ed-ramo').selectOption('Vestuário e moda'); await tid(p1, 'ed-whatsapp').fill('21 91234-5678');
  await p1.waitForTimeout(500); await p1.screenshot({ path: SAIDA + '/03-editar-dados.png' });
  await tid(p1, 'ed-salvar').click(); await tid(p1, 'ed-ok').waitFor(); await p1.waitForTimeout(500);
  const perf2 = servidor.linhas('perfis', uid)[0]; check(perf2.nome === 'Maria de Souza Lima' && perf2.dados.nomeLoja === 'Maria Variedades' && perf2.dados.ramoAtividade === 'Vestuário e moda' && perf2.dados.whatsapp === '(21) 91234-5678', 'edição salva na nuvem', JSON.stringify(perf2));
  check(perf2.email === A, 'edição não mexe no e-mail de login');
  await p1.reload(); await esperarApp(p1); await abrirConfig(p1); await p1.getByText('Editar meus dados').first().click(); await tid(p1, 'ed-nome').waitFor(); check(await tid(p1, 'ed-loja').inputValue() === 'Maria Variedades', 'depois de recarregar o app, os dados novos continuam');
  await fecharModal(p1);

  // ============ 3) trocar a senha de login ============
  const dx = await aparelho(browser); const px = dx.page; await irParaEntrar(px); await entrar(px, A, S1); await esperarApp(px);   // outro aparelho com a conta aberta (senha antiga)
  const sessoesDe = (u) => [...servidor.S.sessoes.values()].filter((x) => x === u).length; check(sessoesDe(uid) >= 2, 'antes de trocar a senha há 2 aparelhos logados', String(sessoesDe(uid)));
  await p1.getByText('Alterar senha de login').first().click(); await tid(p1, 'sc-atual').waitFor(); await p1.waitForTimeout(500); await p1.screenshot({ path: SAIDA + '/04-trocar-senha.png' });
  await tid(p1, 'sc-atual').fill('errada999'); await tid(p1, 'sc-nova').fill('novaSenha456'); await tid(p1, 'sc-confirma').fill('novaSenha456'); await tid(p1, 'sc-enviar').click(); await p1.waitForTimeout(700);
  check((await corpo(p1)).includes(PT('authErr.wrongCurrent')), 'senha atual errada: recusa com a mensagem certa');
  await tid(p1, 'sc-atual').fill(S1); await tid(p1, 'sc-nova').fill('1234567'); await tid(p1, 'sc-confirma').fill('1234567'); await tid(p1, 'sc-enviar').click(); await p1.waitForTimeout(300); check((await corpo(p1)).includes(PT('auth.errPassLenCloud')), 'nova senha com 7 caracteres: recusa');
  await tid(p1, 'sc-nova').fill('novaSenha456'); await tid(p1, 'sc-confirma').fill('diferente789'); await tid(p1, 'sc-enviar').click(); await p1.waitForTimeout(300); check((await corpo(p1)).includes(PT('auth.errPassMatch')), 'confirmação diferente: recusa');
  await tid(p1, 'sc-nova').fill(S1); await tid(p1, 'sc-confirma').fill(S1); await tid(p1, 'sc-enviar').click(); await p1.waitForTimeout(300); check((await corpo(p1)).includes(PT('authErr.samePassword')), 'nova senha igual à atual: recusa');
  await tid(p1, 'sc-nova').fill('novaSenha456'); await tid(p1, 'sc-confirma').fill('novaSenha456'); await tid(p1, 'sc-enviar').click(); await tid(p1, 'senha-conta-ok').waitFor();
  check(true, 'senha trocada: mensagem de sucesso'); check(await p1.locator('.nav-scroll').count() === 1, 'trocar a senha NÃO desloga nem recarrega o app'); await btn(p1, 'Pronto').click();
  check(sessoesDe(uid) === 1, 'trocar a senha derruba as sessões dos OUTROS aparelhos (fica só esta)', String(sessoesDe(uid)));
  await px.reload(); await irParaEntrar(px); check(await px.locator('.nav-scroll').count() === 0, 'o outro aparelho (senha antiga) foi desconectado'); await dx.ctx.close();
  // sair e conferir
  await p1.getByTestId('config-voltar').click(); await p1.getByText('Sair da conta').click(); await irParaEntrar(p1);
  await entrar(p1, A, S1); await p1.waitForTimeout(700); check((await corpo(p1)).includes(PT('authErr.badCredentials')), 'a senha ANTIGA não entra mais');
  await entrar(p1, A, 'novaSenha456'); await esperarApp(p1); check(true, 'a senha NOVA entra');

  // ============ 4) trocar o e-mail de login ============
  const NOVO = 'maria.nova@loja.com';
  await abrirConfig(p1); await p1.getByText('Alterar e-mail de login').first().click(); await tid(p1, 'ec-novo').waitFor(); await p1.waitForTimeout(500); await p1.screenshot({ path: SAIDA + '/05-trocar-email.png' });
  await tid(p1, 'ec-novo').fill('semarroba'); await tid(p1, 'ec-atual').fill('novaSenha456'); await tid(p1, 'ec-enviar').click(); await p1.waitForTimeout(250); check((await corpo(p1)).includes(PT('auth.errEmail')), 'e-mail novo inválido: recusa');
  await tid(p1, 'ec-novo').fill(NOVO); await tid(p1, 'ec-atual').fill('senhaerrada1'); await tid(p1, 'ec-enviar').click(); await p1.waitForTimeout(700); check((await corpo(p1)).includes(PT('authErr.wrongCurrent')) && !servidor.ultimoEmail('troca-email', NOVO), 'senha errada: não envia o link de confirmação');
  await tid(p1, 'ec-atual').fill('novaSenha456'); await tid(p1, 'ec-enviar').click(); await tid(p1, 'email-conta-ok').waitFor();
  check(!!servidor.ultimoEmail('troca-email', NOVO), 'link de confirmação sai para o e-mail NOVO'); check(servidor.uidPorEmail(A) === uid && servidor.uidPorEmail(NOVO) === undefined, 'enquanto não clica no link, o e-mail de login continua o antigo');
  await p1.waitForTimeout(500); await p1.screenshot({ path: SAIDA + '/06-email-enviado.png' }); await btn(p1, 'Pronto').click();
  check(servidor.confirmarTrocaEmail(NOVO) === true, 'simulando o clique no link do e-mail'); check(servidor.uidPorEmail(NOVO) === uid && servidor.uidPorEmail(A) === undefined, 'depois do clique, o e-mail de login é o novo (mesma conta, mesmos dados)');
  await p1.getByTestId('config-voltar').click(); await p1.getByText('Sair da conta').click(); await irParaEntrar(p1);
  await entrar(p1, A, 'novaSenha456'); await p1.waitForTimeout(700); check((await corpo(p1)).includes(PT('authErr.badCredentials')), 'e-mail ANTIGO não entra mais');
  await entrar(p1, NOVO, 'novaSenha456'); await esperarApp(p1); check(true, 'e-mail NOVO entra com a mesma senha');
  await abrirConfig(p1); await p1.getByText('Editar meus dados').first().click(); await tid(p1, 'ed-nome').waitFor(); check(await tid(p1, 'ed-nome').inputValue() === 'Maria de Souza Lima', 'os dados da conta continuam depois da troca de e-mail'); await fecharModal(p1);
  await p1.waitForTimeout(500); check(servidor.linhas('perfis', uid)[0].email === NOVO, 'o perfil na nuvem também passou a ter o e-mail novo', servidor.linhas('perfis', uid)[0].email);

  // ============ 5) sair de todos os aparelhos ============
  const d2 = await aparelho(browser); const p2 = d2.page; await irParaEntrar(p2); await entrar(p2, NOVO, 'novaSenha456'); await esperarApp(p2);
  // "Sair da conta" normal em um aparelho NÃO derruba o outro
  await p1.getByTestId('config-voltar').click(); await p1.getByText('Sair da conta').click(); await irParaEntrar(p1); await p2.reload(); await esperarApp(p2); check(true, 'sair em um aparelho não derruba o outro');
  await entrar(p1, NOVO, 'novaSenha456'); await esperarApp(p1);
  await abrirConfig(p1); await p1.getByText('Sair de todos os aparelhos').first().click(); await tid(p1, 'sair-todos-confirmar').waitFor(); await p1.waitForTimeout(500); await p1.screenshot({ path: SAIDA + '/07-sair-de-todos.png' });
  await tid(p1, 'sair-todos-confirmar').click(); await irParaEntrar(p1); check(true, 'aparelho 1 voltou para a tela de entrada');
  await p2.reload(); await irParaEntrar(p2); check(await p2.locator('.nav-scroll').count() === 0, 'aparelho 2 também foi desconectado');
  await entrar(p2, NOVO, 'novaSenha456'); await esperarApp(p2); check(true, 'dá para entrar de novo com e-mail e senha (dados preservados)');
  check(servidor.linhas('perfis', uid).length === 1, 'nenhum dado duplicado ou apagado');

  // ============ 5b) pausa depois de várias senhas erradas ============
  const dp = await aparelho(browser); const pp = dp.page; await irParaEntrar(pp);
  for (let i = 0; i < 5; i++) { await entrar(pp, NOVO, 'errada' + i + 'xx'); await pp.waitForTimeout(250); }
  const antes = servidor.S.chamadas.filter((c) => c.op === 'auth.signIn').length;
  await entrar(pp, NOVO, 'novaSenha456'); await pp.waitForTimeout(500);
  check((await corpo(pp)).includes(PT('authErr.tooMany')) && await pp.locator('.nav-scroll').count() === 0, '5 senhas erradas seguidas: o aparelho pausa a entrada (até com a senha certa)');
  check(servidor.S.chamadas.filter((c) => c.op === 'auth.signIn').length === antes, 'durante a pausa nem chega ao servidor');
  await dp.ctx.close();

  // ============ 5c) excluir a própria conta (LGPD) ============
  await abrirConfig(p2); check(await p2.getByText('Excluir minha conta').count() >= 1, 'Minha conta tem "Excluir minha conta"');
  await p2.getByText('Excluir minha conta').first().click(); await tid(p2, 'ex-senha').waitFor(); await p2.waitForTimeout(400); await p2.screenshot({ path: SAIDA + '/07b-excluir-conta.png' });
  await tid(p2, 'ex-confirmar').click(); await p2.waitForTimeout(250); check((await corpo(p2)).includes(PT('authErr.wrongCurrent')) && servidor.uidPorEmail(NOVO) === uid, 'sem senha: não exclui');
  await tid(p2, 'ex-senha').fill('novaSenha456'); await tid(p2, 'ex-palavra').fill('qualquer'); await tid(p2, 'ex-confirmar').click(); await p2.waitForTimeout(250); check((await corpo(p2)).includes('Digite EXCLUIR para confirmar') && servidor.uidPorEmail(NOVO) === uid, 'sem digitar EXCLUIR: não exclui');
  await tid(p2, 'ex-senha').fill('senhaErrada123'); await tid(p2, 'ex-palavra').fill('excluir'); await tid(p2, 'ex-confirmar').click(); await p2.waitForTimeout(700); check((await corpo(p2)).includes(PT('authErr.wrongCurrent')) && servidor.uidPorEmail(NOVO) === uid, 'senha errada: não exclui');
  const linhasAntes = servidor.linhas('perfis', uid).length; check(linhasAntes === 1, 'a conta tem dados antes de excluir');
  await tid(p2, 'ex-senha').fill('novaSenha456'); await tid(p2, 'ex-palavra').fill('excluir'); await tid(p2, 'ex-confirmar').click(); await irParaEntrar(p2);
  check(servidor.uidPorEmail(NOVO) === undefined && servidor.S.excluidas === 1, 'conta excluída no servidor');
  check(servidor.tabelas.every((t) => servidor.linhas(t, uid).length === 0), 'nenhum dado da conta sobrou em nenhuma tabela');
  check(sessoesDe(uid) === 0, 'nenhuma sessão da conta sobrou');
  await entrar(p2, NOVO, 'novaSenha456'); await p2.waitForTimeout(700); check((await corpo(p2)).includes(PT('authErr.badCredentials')), 'a conta excluída não entra mais');
  // com assinatura em andamento o banco recusa
  const da = await aparelho(browser); const pa = da.page; await irParaEntrar(pa); await preencherCadastro(pa, { email: 'ativa@loja.com', senha: 'senhaAtiva123', nome: 'Com Assinatura' }); await btn(pa, 'Criar conta').click(); await esperarApp(pa);
  const uidA = servidor.uidPorEmail('ativa@loja.com'); servidor.S.mundo.w.assinaturas.push({ user_id: uidA, status: 'ativa', plano: 'inicial', ciclo: 'mensal' });
  await abrirConfig(pa); await pa.getByText('Excluir minha conta').first().click(); await tid(pa, 'ex-senha').fill('senhaAtiva123'); await tid(pa, 'ex-palavra').fill('EXCLUIR'); await tid(pa, 'ex-confirmar').click(); await pa.waitForTimeout(700);
  check((await corpo(pa)).includes(PT('authErr.deleteActiveSub')) && servidor.uidPorEmail('ativa@loja.com') === uidA, 'assinatura ativa: recusa e manda cancelar antes');
  // administrador
  servidor.configurar({ admins: [uidA] }); servidor.S.mundo.w.assinaturas.length = 0; await tid(pa, 'ex-confirmar').click(); await pa.waitForTimeout(700);
  check((await corpo(pa)).includes(PT('authErr.deleteAdmin')) && servidor.uidPorEmail('ativa@loja.com') === uidA, 'conta de administrador não é excluída por aqui');
  servidor.configurar({ admins: [] }); await da.ctx.close();

  // ============ 6) celular estreito: sem rolagem lateral ============
  const d3 = await aparelho(browser, 360); const p3 = d3.page; await irParaEntrar(p3); await p3.getByRole('button', { name: 'Cadastrar', exact: true }).click({ timeout: 2500 }).catch(() => {}); await p3.getByTestId('cad-nome').waitFor();
  check(await semRolagemLateral(p3), 'cadastro em tela de 360px sem rolagem lateral'); await p3.waitForTimeout(500); await p3.screenshot({ path: SAIDA + '/08-cadastro-360.png', fullPage: true });
  await preencherCadastro(p3, { email: 'zeca@loja.com', senha: 'senhaZeca123', nome: 'Zeca Pagodinho', loja: '', ramo: '', zap: '11999990000' }); await btn(p3, 'Criar conta').click(); await esperarApp(p3);
  check(!!servidor.uidPorEmail('zeca@loja.com'), 'cadastro só com o obrigatório (nome, e-mail, telefone e senha; loja e ramo em branco) funciona');
  await abrirConfig(p3); check(await semRolagemLateral(p3), 'Configurações em 360px sem rolagem lateral');
  for (const [txt, id] of [['Editar meus dados', 'ed-salvar'], ['Alterar senha de login', 'sc-enviar'], ['Alterar e-mail de login', 'ec-enviar']]) { await p3.getByText(txt).first().click(); await tid(p3, id).waitFor(); check(await semRolagemLateral(p3) && await tid(p3, id).isVisible(), `modal "${txt}" cabe em 360px`); await p3.waitForTimeout(500); await p3.screenshot({ path: SAIDA + '/09-' + id + '-360.png' }); await fecharModal(p3); }


  // ============ 7) perguntas iniciais: só DEPOIS do cadastro e só no primeiro acesso ============
  const d5 = await aparelho(browser); const p5 = d5.page;
  await p5.getByText('Crie sua conta agora').waitFor(); const tela0 = await corpo(p5);
  check(await p5.locator('[data-testid="onboarding"]').count() === 0 && !/Bem-vindo ao INOVA|Você já tem um negócio|Com o que você trabalha|Quantas pessoas/.test(tela0), 'quem abre o INOVA pela primeira vez cai direto no cadastro, SEM nenhuma pergunta antes');
  check(await tid(p5, 'cad-nome').isVisible() && await tid(p5, 'cad-loja').inputValue() === '', 'o nome da loja só é pedido no cadastro (campo opcional, vem vazio)');
  await preencherCadastro(p5, { email: 'primeira@loja.com', senha: 'senhaPrimeira1', nome: 'Primeira Vez', loja: 'Loja Nova', ramo: '', zap: '11999990000' }); await btn(p5, 'Criar conta').click();
  await p5.getByText('Pular por enquanto').waitFor(); const vistos = [];
  for (let i = 0; i < 8; i++) { const tx = await corpo(p5); vistos.push(tx); if (/Você já tem um negócio\?/.test(tx)) { await p5.getByText('Sim, já tenho um negócio').click(); await btn(p5, 'Continuar').click(); } else if (/Com o que você trabalha\?/.test(tx)) { await p5.getByText('Loja ou comércio').click(); await btn(p5, 'Continuar').click(); } else if (/Quantas pessoas/.test(tx)) { await p5.getByText('Somente eu').click(); await btn(p5, 'Concluir').click(); } else if (/Seja bem-vindo/.test(tx)) break; await p5.waitForTimeout(400); }
  check(vistos.some(x => /Você já tem um negócio\?/.test(x)) && vistos.some(x => /Com o que você trabalha\?/.test(x)) && vistos.some(x => /Quantas pessoas/.test(x)) && !vistos.some(x => /nome da sua empresa/i.test(x)), 'logo depois do cadastro aparecem as 3 perguntas (sem perguntar o nome da empresa de novo)');
  check(vistos.some(x => /Seja bem-vindo/.test(x)), 'ao responder, a pessoa recebe as boas-vindas');
  await p5.waitForTimeout(300); await btn(p5, 'Continuar').click(); await p5.waitForSelector('.nav-scroll');
  const guardado = servidor.linhas('configuracoes', servidor.uidPorEmail('primeira@loja.com')).find(r => r.chave === 'onboarding'); const valor = guardado && (guardado.valor || (guardado.dados && guardado.dados.valor) || guardado);
  check(!!(valor && valor.completedAt), 'as respostas ficam gravadas na conta (nuvem), com a data de conclusão', JSON.stringify(guardado).slice(0, 200));
  await p5.locator('button:has([data-icon="Menu"])').click(); await p5.getByText('Sair da conta').click(); await irParaEntrar(p5);
  await entrar(p5, 'primeira@loja.com', 'senhaPrimeira1'); await p5.waitForSelector('.nav-scroll', { timeout: 9000 });
  check(await p5.getByText('Pular por enquanto').count() === 0 && !/Você já tem um negócio|Com o que você trabalha|Quantas pessoas/.test(await corpo(p5)), 'no segundo acesso (sair e entrar de novo) NÃO repete as perguntas: vai direto para o app');
  // quem pula as perguntas também não é perguntado de novo
  const d6 = await aparelho(browser); const p6 = d6.page; await p6.getByText('Crie sua conta agora').waitFor();
  await preencherCadastro(p6, { email: 'pulou@loja.com', senha: 'senhaPulou123', nome: 'Pulou Tudo', loja: '', ramo: '', zap: '11999990000' }); await btn(p6, 'Criar conta').click();
  await p6.getByText('Pular por enquanto').waitFor(); await btn(p6, 'Pular por enquanto').click(); await p6.waitForSelector('.nav-scroll');
  await p6.locator('button:has([data-icon="Menu"])').click(); await p6.getByText('Sair da conta').click(); await irParaEntrar(p6);
  await entrar(p6, 'pulou@loja.com', 'senhaPulou123'); await p6.waitForSelector('.nav-scroll', { timeout: 9000 });
  check(await p6.getByText('Pular por enquanto').count() === 0, 'quem pulou as perguntas no primeiro acesso também não as vê no segundo');

  const erros = [p1, p2, p3, p5, p6].flatMap(p => p.__erros); check(erros.length === 0, 'nenhum erro de JavaScript durante os testes', erros.join(' | '));
  console.log(`\n${ok} OK, ${falhas} falhas`); await browser.close(); process.exit(falhas ? 1 : 0);
})().catch(e => { console.error('ERRO NO TESTE', e); process.exit(2); });
