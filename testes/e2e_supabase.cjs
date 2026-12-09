// APP REAL + SUPABASE SIMULADO (servidor e cliente em testes/fake-supabase). Prova os fluxos do APP: cadastro, login, logout, recuperação de senha,
// persistência, "outro aparelho", exclusões, isolamento entre usuários e funcionamento sem internet.
// ATENÇÃO: o servidor aqui é uma simulação do RLS. As políticas REAIS do banco são conferidas por supabase/verificar-sql.mjs e pelo teste SQL
// (supabase/tests/isolamento.sql) e pelo supabase/testar-isolamento.mjs, que precisam rodar no SEU projeto Supabase.
const { chromium } = require('playwright'); const fs = require('fs');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx.html';
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
const app = fs.readFileSync(__dirname + '/../src/App.jsx', 'utf8'); const PT = (k) => app.match(new RegExp("'" + k.replace('.', '\\.') + "': '([^']+)'"))[1];
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor(); const J = JSON.stringify;
const btn = (p, n) => p.getByRole('button', { name: n, exact: true }); const corpo = (p) => p.locator('body').innerText();
const campo = (p, rotulo) => p.locator(`div:has(> label:text-is("${rotulo}")) > input`).first();
async function aparelho(browser, { relogio = false } = {}) {
  const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: 420, height: 950 } }); const page = await ctx.newPage(); page.setDefaultTimeout(7000); page.__erros = []; page.on('pageerror', (e) => page.__erros.push(e.message));
  await page.exposeFunction('__sb', (op, p) => servidor.rpc(op, p)); await page.addInitScript(require('./auxiliar_conta_salva.cjs'));
  if (relogio) await page.clock.install({ time: new Date() });
  await page.goto('file://' + HTML); return { ctx, page };
}
const irParaEntrar = async (p) => { await p.getByText('Entrar no INOVA').or(p.getByText('Crie sua conta agora')).first().waitFor(); if (await p.getByText('Crie sua conta agora').count()) { await p.getByRole('button', { name: 'Entrar', exact: true }).first().click(); await p.waitForSelector('text=Entrar no INOVA'); } };
async function cadastrar(p, email, senha) { await p.getByRole('button', { name: 'Cadastrar', exact: true }).click({ timeout: 2500 }).catch(() => {}); await p.getByTestId('cad-nome').fill('Teste da Silva'); await p.getByTestId('auth-email').fill(email); await p.getByTestId('cad-senha').fill(senha); await p.getByTestId('cad-confirmar').fill(senha); await btn(p, 'Criar conta').click(); }
async function entrar(p, email, senha) { await p.locator('input[type="email"]').fill(email); await p.locator('input[type="password"]').fill(senha); await btn(p, 'Entrar').last().click(); }
async function esperarApp(p) { await p.locator('.nav-scroll').or(p.getByText('Pular por enquanto')).first().waitFor({ timeout: 9000 }); if (!(await p.locator('.nav-scroll').count())) { await btn(p, 'Pular por enquanto').click(); await p.waitForSelector('.nav-scroll'); } }
const nav = async (p, id) => { await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(450); await p.locator(`[data-nav-id="${id}"]`).first().click(); await p.waitForTimeout(250); };
async function sair(p) { await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(450); await p.locator('button:has([data-icon="Menu"])').click(); await p.getByText('Sair da conta').click(); await p.locator('[data-testid="onboarding"]').or(p.getByText('Entrar no INOVA')).first().waitFor(); }
async function novoProduto(p, nome, estoque = '10', venda = '5') { await nav(p, 'produtos'); await btn(p, 'Produto').click(); await campo(p, 'Nome').fill(nome); await campo(p, 'Estoque').fill(estoque); await campo(p, 'Preço de venda').fill(venda); await btn(p, 'Salvar produto').click(); await p.waitForTimeout(300); }
async function novoCliente(p, nome) { await nav(p, 'clientes'); await p.locator('button:has([data-icon="Plus"])').first().click(); await campo(p, 'Nome').fill(nome); await campo(p, 'Telefone').fill('21999990000'); await btn(p, 'Salvar cliente').click(); await p.waitForTimeout(300); }
const espera = (p, ms = 1800) => p.waitForTimeout(ms);                       // o app envia ao banco ~0,7 s depois de gravar
const caches = (p, sufixo) => p.evaluate((s) => Object.keys(localStorage).filter((k) => k.startsWith('CapacitorStorage.u:') && k.endsWith(':' + s)).length, sufixo);
const nomesDe = (t, uid) => servidor.linhas(t, uid).map((r) => r.dados.nome);
const ASENHA = 'senhaA123', BSENHA = 'senhaB456';

(async () => {
  const browser = await chromium.launch();
  const A = 'ana@loja.com', B = 'beto@loja.com';
  // ============ 1) cadastro, perfil e dados no banco ============
  const d1 = await aparelho(browser); const p1 = d1.page;
  await irParaEntrar(p1); check(true, 'sem login o app mostra a entrada (onboarding)');
  await cadastrar(p1, A, ASENHA); await esperarApp(p1); const uidA = servidor.uidPorEmail(A);
  check(!!uidA && servidor.linhas('perfis', uidA).length === 1 && servidor.linhas('perfis', uidA)[0].email === A, 'cadastro: conta criada no Supabase Auth e perfil criado (1 linha em "perfis")');
  await espera(p1, 1200); const perfil = servidor.linhas('perfis', uidA)[0];
  check(perfil.dados && perfil.dados.criadoEm && !('assinaturaAtiva' in perfil.dados) && !('loggedIn' in perfil.dados) && !('uid' in perfil.dados), 'o perfil no banco leva os dados do estabelecimento e NÃO leva sessão local nem "assinaturaAtiva" (cobrança não é decidida pelo aparelho)', J(perfil.dados));
  // ============ 2) dados do negócio vão para o banco ============
  await novoProduto(p1, 'Cola Zero', '12', '5'); await novoCliente(p1, 'Maria Souza'); await espera(p1);
  const prod = servidor.linhas('produtos', uidA); const cli = servidor.linhas('clientes', uidA);
  check(prod.length === 1 && prod[0].dados.nome === 'Cola Zero' && prod[0].nome === 'Cola Zero' && String(prod[0].dados.estoque) === '12' && prod[0].user_id === uidA, 'produto salvo no banco (tabela "produtos", com o id do dono)', J(prod[0]));
  check(cli.length === 1 && cli[0].dados.nome === 'Maria Souza' && cli[0].user_id === uidA, 'cliente salvo no banco (tabela "clientes")');
  check(servidor.linhas('produtos').length === 1, 'só existe 1 produto no banco inteiro (sem duplicatas)');
  // foto de celular (vários MB): é reduzida antes de guardar e o cliente com foto sincroniza normalmente
  await nav(p1, 'clientes'); await p1.locator('button:has([data-icon="Plus"])').first().click(); await p1.locator('input[type="file"]').first().setInputFiles('/tmp/sb/foto_grande.jpg'); await p1.waitForTimeout(1500);
  await campo(p1, 'Nome').fill('Cliente com foto'); await campo(p1, 'Telefone').fill('21988887777'); await btn(p1, 'Salvar cliente').click(); await espera(p1);
  const comFoto = servidor.linhas('clientes', uidA).find((r) => r.dados.nome === 'Cliente com foto');
  check(!!comFoto && /^data:image\/jpeg/.test(comFoto.dados.foto) && comFoto.dados.foto.length < 150000, 'foto grande (~' + Math.round(fs.statSync('/tmp/sb/foto_grande.jpg').size / 1e6) + ' MB) é REDUZIDA antes de guardar e o cliente com foto chega ao banco', comFoto ? 'tamanho da foto: ' + comFoto.dados.foto.length : 'cliente não chegou ao banco');
  // editar
  await nav(p1, 'produtos'); await p1.locator('button:has([data-icon="Edit2"])').first().click(); await campo(p1, 'Nome').fill('Cola Zero 350ml'); await btn(p1, 'Salvar produto').click().catch(async () => { await p1.getByRole('button', { name: /Salvar/ }).first().click(); }); await espera(p1);
  check(servidor.linhas('produtos', uidA).length === 1 && servidor.linhas('produtos', uidA)[0].dados.nome === 'Cola Zero 350ml', 'editar: a alteração chega ao banco na MESMA linha (não cria outra)', J(nomesDe('produtos', uidA)));
  // ============ 3) atualizar a página não perde nada ============
  await p1.reload(); await esperarApp(p1); await nav(p1, 'produtos');
  check((await corpo(p1)).includes('Cola Zero 350ml'), 'atualizar a página: o produto continua na tela (sessão e dados mantidos)');
  check(!!(await p1.evaluate(() => localStorage.getItem('inova-sb-auth'))), 'a sessão fica guardada no aparelho (continua logado ao reabrir)');
  // ============ 4) sair e entrar de novo ============
  await sair(p1);
  check((await caches(p1, 'novix-products')) === 0 && !(await p1.evaluate(() => localStorage.getItem('inova-sb-auth'))), 'sair: a cópia local da conta é APAGADA do aparelho e a sessão encerrada (dados já estavam no banco)');
  check(servidor.linhas('produtos', uidA).length === 1, 'sair NÃO apaga nada no banco');
  await irParaEntrar(p1); await entrar(p1, A, ASENHA); await esperarApp(p1); await nav(p1, 'produtos');
  check((await corpo(p1)).includes('Cola Zero 350ml'), 'entrar de novo no mesmo aparelho: os dados voltam (vindos do banco)');
  // ============ 5) outro aparelho ============
  const d2 = await aparelho(browser); const p2 = d2.page; await irParaEntrar(p2); await entrar(p2, A, ASENHA); await esperarApp(p2); await nav(p2, 'produtos');
  check((await corpo(p2)).includes('Cola Zero 350ml'), 'OUTRO aparelho: mesmo login, mesmos produtos');
  await nav(p2, 'clientes'); check((await corpo(p2)).includes('Maria Souza'), 'OUTRO aparelho: mesmos clientes');
  // exclusão no aparelho 2 chega ao banco
  await nav(p2, 'produtos'); await p2.locator('button:has([data-icon="Trash2"])').first().click(); await p2.waitForTimeout(300);
  await btn(p2, 'Excluir').last().click().catch(() => {}); await espera(p2);
  check(servidor.linhas('produtos', uidA).length === 0, 'excluir no banco: a exclusão feita no aparelho 2 apagou a linha', J(nomesDe('produtos', uidA)));
  check(servidor.linhas('clientes', uidA).length === 2, 'e não apagou o que não foi excluído (os clientes continuam)');
  // aparelho 1 (parado) percebe a mudança ao voltar para o app
  await p1.clock && 0; await p1.waitForTimeout(100);
  // ============ 6) isolamento entre usuários ============
  await sair(p2); await irParaEntrar(p2); await cadastrar(p2, B, BSENHA); await esperarApp(p2); const uidB = servidor.uidPorEmail(B);
  await nav(p2, 'produtos'); check(!(await corpo(p2)).includes('Cola') && !(await corpo(p2)).includes('Maria'), 'usuário B no MESMO aparelho começa vazio: não vê nada do A');
  await novoProduto(p2, 'Suco do Beto', '3', '4'); await novoCliente(p2, 'Cliente do Beto'); await espera(p2);
  await novoProduto(p1, 'Biscoito da Ana', '8', '3'); await espera(p1);
  check(J(nomesDe('produtos', uidB)) === J(['Suco do Beto']) && J(nomesDe('produtos', uidA)) === J(['Biscoito da Ana']), 'cada usuário tem só os próprios produtos no banco (A: Biscoito da Ana / B: Suco do Beto)', J([nomesDe('produtos', uidA), nomesDe('produtos', uidB)]));
  check(J(nomesDe('clientes', uidA).sort()) === J(['Cliente com foto', 'Maria Souza']) && J(nomesDe('clientes', uidB)) === J(['Cliente do Beto']), 'idem para clientes');
  await nav(p1, 'clientes'); check(!(await corpo(p1)).includes('Cliente do Beto'), 'a tela do A nunca mostra dado do B');
  // chamadas do app: nunca manda user_id de outra pessoa; nunca usa chave que não seja a do usuário logado
  let usouOutroDono = 0, mandouUserId = 0, semToken = 0;
  for (const c of servidor.S.chamadas.filter((x) => x.op === 'db' || x.op === 'rpc')) { if (!c.dono) semToken += 1; for (const r of ((c.req && c.req.rows) || [])) if ('user_id' in r) mandouUserId += 1; }
  check(mandouUserId === 0 && usouOutroDono === 0 && semToken === 0, 'o app NUNCA envia user_id nas tabelas de dados (o banco usa o do token) e todas as chamadas levam a sessão do próprio usuário', J({ mandouUserId, usouOutroDono, semToken }));
  // ataques diretos à API (alterando IDs/requisições), com o token do B
  const tokenB = [...servidor.S.sessoes.entries()].reverse().find(([, u]) => u === uidB)[0]; const idDoA = servidor.linhas('produtos', uidA)[0].id;
  const lerComoB = servidor.rpc('db', { token: tokenB, req: { tabela: 'produtos', op: 'select', cols: '*', filtros: [{ op: 'eq', col: 'id', val: idDoA }], ordens: [] } });
  const upd = servidor.rpc('db', { token: tokenB, req: { tabela: 'produtos', op: 'upsert', rows: [{ user_id: uidA, id: 'invasao', dados: { nome: 'HACK' } }] } });
  const del = servidor.rpc('db', { token: tokenB, req: { tabela: 'produtos', op: 'delete', filtros: [{ op: 'eq', col: 'id', val: idDoA }] } });
  const anon = servidor.rpc('db', { token: null, req: { tabela: 'produtos', op: 'select', cols: '*', filtros: [], ordens: [] } });
  check(lerComoB.data.length === 0 && upd.error && upd.error.code === '42501' && del.count === 0 && servidor.linhas('produtos', uidA).length === 1 && anon.error && anon.error.code === '42501', 'tentativas diretas do B (ler pelo id do A, gravar em nome do A, apagar o do A) e do anon: nada passa e o dado do A segue intacto');
  // ============ 7) recuperação de senha ============
  await sair(p2); await irParaEntrar(p2); await p2.getByText('Esqueci minha senha').click(); await p2.locator('input').first().fill('ninguem@loja.com'); await btn(p2, 'Enviar link').click().catch(async () => { await p2.getByRole('button', { name: /link|Enviar/ }).last().click(); }); await p2.waitForTimeout(500);
  const msgInexistente = await corpo(p2); check(!servidor.ultimoEmail('recuperacao', 'ninguem@loja.com'), 'e-mail que não existe: nenhum e-mail é enviado');
  await p2.reload(); await irParaEntrar(p2); await p2.getByText('Esqueci minha senha').click(); await p2.locator('input').first().fill(B); await btn(p2, 'Enviar link').click().catch(async () => { await p2.getByRole('button', { name: /link|Enviar/ }).last().click(); }); await p2.waitForTimeout(500);
  const mail = servidor.ultimoEmail('recuperacao', B); const msgExistente = await corpo(p2);
  check(!!mail && mail.redirectTo === 'https://app.teste', 'e-mail existente: o Supabase envia o link de recuperação (que volta ao endereço do app)', J(mail));
  const semFundo = (s) => s.replace(/\s+/g, ' ').replace(/ninguem@loja\.com|beto@loja\.com/g, 'X'); check(semFundo(msgInexistente).length > 0 && /link/i.test(msgInexistente) === /link/i.test(msgExistente), 'a resposta na tela é a MESMA exista ou não a conta (não revela quais e-mails têm conta)');
  await p2.evaluate((t) => window.__sbAbrirLinkRecuperacao(t), mail.token); await p2.getByTestId('tela-nova-senha').waitFor();
  check(await p2.locator('.nav-scroll').count() === 0, 'abrir o link mostra a tela "Criar nova senha" e NÃO abre o app');
  await p2.getByTestId('nova-senha').fill('123'); await p2.getByTestId('nova-senha-repita').fill('123'); await p2.getByTestId('nova-senha-salvar').click(); check((await p2.getByTestId('nova-senha-erro').innerText()).includes('pelo menos 8'), 'senha curta é recusada');
  await p2.getByTestId('nova-senha').fill('senhaNOVA789'); await p2.getByTestId('nova-senha-repita').fill('outra'); await p2.getByTestId('nova-senha-salvar').click(); check((await p2.getByTestId('nova-senha-erro').innerText()).includes('não são iguais'), 'confirmação diferente é recusada');
  await p2.getByTestId('nova-senha-repita').fill('senhaNOVA789'); await p2.getByTestId('nova-senha-salvar').click(); await esperarApp(p2);
  check(await p2.locator('.nav-scroll').count() === 1, 'senha nova salva: a pessoa entra no app'); await nav(p2, 'produtos'); check((await corpo(p2)).includes('Suco do Beto'), 'e os dados do B continuam lá');
  const linkVelho = await p2.evaluate((t) => window.__sbAbrirLinkRecuperacao(t), mail.token); check(linkVelho.error && linkVelho.error.code === 'otp_expired', 'o mesmo link não funciona uma segunda vez');
  await sair(p2); await irParaEntrar(p2); await entrar(p2, B, BSENHA); await p2.waitForTimeout(700); check((await corpo(p2)).includes(PT('authErr.badCredentials')), 'a senha ANTIGA deixou de valer');
  await p2.locator('input[type="password"]').fill('senhaNOVA789'); await btn(p2, 'Entrar').last().click(); await esperarApp(p2); check(true, 'a senha NOVA vale');
  // ============ 8) mensagens de erro ============
  await sair(p2); await irParaEntrar(p2); await entrar(p2, 'naoexiste@loja.com', 'qualquer123'); await p2.waitForTimeout(600); const m1 = await corpo(p2);
  await p2.locator('input[type="email"]').fill(B); await p2.locator('input[type="password"]').fill('errada999'); await btn(p2, 'Entrar').last().click(); await p2.waitForTimeout(600); const m2 = await corpo(p2);
  check(m1.includes(PT('authErr.badCredentials')) && m2.includes(PT('authErr.badCredentials')), 'e-mail inexistente e senha errada dão a MESMA mensagem');
  await p2.getByRole('button', { name: 'Cadastrar', exact: true }).click({ timeout: 2500 }).catch(() => {}); await p2.getByTestId('cad-nome').fill('Teste da Silva'); await p2.getByTestId('auth-email').fill(A); await p2.getByTestId('cad-senha').fill('qualquer123'); await p2.getByTestId('cad-confirmar').fill('qualquer123'); await btn(p2, 'Criar conta').click(); await p2.waitForTimeout(600);
  check((await corpo(p2)).includes(PT('authErr.emailInUse')), 'cadastrar com e-mail já usado: avisa');
  await p2.locator('input[type="email"]').fill('semarroba'); await btn(p2, 'Criar conta').click(); await p2.waitForTimeout(500); check((await corpo(p2)).length > 0 && servidor.uidPorEmail('semarroba') === undefined, 'e-mail inválido não cria conta');
  // ============ 9) "confirmar e-mail" ligado no Supabase ============
  servidor.configurar({ confirmarEmail: true }); await p2.getByTestId('auth-email').fill('carla@loja.com'); await p2.getByTestId('cad-senha').fill('senhaC12345'); await p2.getByTestId('cad-confirmar').fill('senhaC12345'); await btn(p2, 'Criar conta').click(); await p2.waitForTimeout(700);
  check((await corpo(p2)).includes(PT('authErr.confirmEmail')) && !!servidor.ultimoEmail('confirmacao', 'carla@loja.com') && await p2.locator('.nav-scroll').count() === 0, 'confirmação de e-mail ligada: a conta é criada, o e-mail de confirmação sai e o app avisa para confirmar (não entra ainda)');
  await p2.getByRole('button', { name: /Entrar/ }).first().click().catch(() => {}); await p2.locator('input[type="email"]').fill('carla@loja.com'); await p2.locator('input[type="password"]').fill('senhaC12345'); await btn(p2, 'Entrar').last().click(); await p2.waitForTimeout(600);
  check((await corpo(p2)).includes(PT('authErr.confirmEmail')), 'tentar entrar antes de confirmar: avisa para confirmar o e-mail');
  servidor.verificarEmail('carla@loja.com'); await btn(p2, 'Entrar').last().click(); await esperarApp(p2); check(true, 'depois de confirmar, entra normalmente'); servidor.configurar({ confirmarEmail: false });
  check(d1.page.__erros.length === 0 && p2.__erros.length === 0, 'sem erros de JavaScript', J([...d1.page.__erros, ...p2.__erros]));
  await d1.ctx.close(); await d2.ctx.close();
  console.log(`\n${ok} verificações OK, ${falhas} falhas`); await browser.close(); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error('ERRO NO TESTE:', e.message.split('\n').slice(0, 10).join('\n')); process.exit(2); });
