// APP REAL + SUPABASE SIMULADO: fluxo do TESTE GRÁTIS DE 7 DIAS (tela, início do teste, faixa de dias, fim do prazo, assinatura, sair).
// O servidor é uma simulação das regras da migração 0005; as regras REAIS do banco foram provadas à parte (supabase/testes/teste_gratis.sql) no projeto.
const { chromium } = require('playwright'); const fs = require('fs');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_tg.html';
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor(); servidor.configurar({ testeGratis: true });
const btn = (p, n) => p.getByRole('button', { name: n, exact: true }); const corpo = (p) => p.locator('body').innerText();
const tid = (p, id) => p.locator(`[data-testid="${id}"]`);
async function aparelho(browser) { const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: 420, height: 950 } }); const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.__erros = []; page.on('pageerror', (e) => page.__erros.push(e.message)); await page.exposeFunction('__sb', (op, p) => servidor.rpc(op, p)); await page.addInitScript(require('./auxiliar_conta_salva.cjs')); await page.goto('file://' + HTML); return { ctx, page }; }
const irParaEntrar = async (p) => { await p.getByText('Entrar no INOVA').or(p.getByText('Crie sua conta agora')).first().waitFor(); if (await p.getByText('Crie sua conta agora').count()) { await p.getByRole('button', { name: 'Entrar', exact: true }).first().click(); await p.waitForSelector('text=Entrar no INOVA'); } };
async function cadastrar(p, email, senha) { await p.getByRole('button', { name: 'Cadastrar', exact: true }).click({ timeout: 2500 }).catch(() => {}); await p.getByTestId('cad-nome').fill('Teste da Silva'); await p.getByTestId('auth-email').fill(email); await p.getByTestId('cad-senha').fill(senha); await p.getByTestId('cad-confirmar').fill(senha); await btn(p, 'Criar conta').click(); }
async function entrar(p, email, senha) { await p.locator('input[type="email"]').fill(email); await p.locator('input[type="password"]').fill(senha); await btn(p, 'Entrar').last().click(); }
async function esperarApp(p) { await p.locator('.nav-scroll').or(p.getByText('Pular por enquanto')).first().waitFor({ timeout: 9000 }); if (!(await p.locator('.nav-scroll').count())) { await btn(p, 'Pular por enquanto').click(); await p.waitForSelector('.nav-scroll'); } }
(async () => {
  const browser = await chromium.launch(); const A = 'ana@loja.com';
  const d1 = await aparelho(browser); const p1 = d1.page;
  // 1) cadastro novo: cai na tela do teste grátis, não no app
  await irParaEntrar(p1); await cadastrar(p1, A, 'senhaA123'); await tid(p1, 'tela-acesso').waitFor(); const uid = servidor.uidPorEmail(A);
  check((await tid(p1, 'tela-acesso').getAttribute('data-estado')) === 'sem_teste', 'conta nova: aparece a tela "teste grátis" (sem acesso ao app ainda)');
  check((await corpo(p1)).includes('Como você quer começar?') && (await tid(p1, 'acesso-iniciar').count()) === 1, 'a tela oferece "Começar teste grátis de 7 dias"');
  check((await p1.locator('.nav-scroll').count()) === 0, 'o app NÃO abre antes de começar o teste');
  check((await tid(p1, 'acesso-assinar-inicial').count()) === 1 && (await tid(p1, 'acesso-assinar-medio').count()) === 1 && (await tid(p1, 'acesso-assinar-avancado').count()) === 1, 'os três planos têm botão de assinar (o link do checkout só nasce no banco, amarrado à conta)');
  check((await corpo(p1)).includes('R$ 47,00') && (await corpo(p1)).includes('R$ 89,00') && (await corpo(p1)).includes('R$ 137,00'), 'preços dos três planos aparecem na tela');
  const perfilAntes = servidor.linhas('perfis', uid)[0];
  check(!!perfilAntes && perfilAntes.dados && perfilAntes.dados.criadoEm !== undefined || !!perfilAntes, 'o perfil do cadastro já foi guardado no banco enquanto a pessoa decide');
  // 2) começa o teste
  await tid(p1, 'acesso-iniciar').click(); await esperarApp(p1);
  const pf = servidor.linhas('perfis', uid)[0]; const dur = Date.parse(pf.teste_ate) - Date.parse(pf.teste_inicio);
  check(!!pf.teste_inicio && dur === 7 * 86400000, 'teste começou: o banco gravou início e fim exatamente 7 dias depois');
  check((await tid(p1, 'faixa-teste').count()) === 1 && (await tid(p1, 'faixa-teste').innerText()).includes('faltam 7 dias'), 'dentro do app aparece a faixa "Teste grátis: faltam 7 dias"');
  // 3) usar o app e ver os planos de dentro do teste
  await tid(p1, 'faixa-teste-ver').click(); await tid(p1, 'acesso-voltar').waitFor();
  check((await tid(p1, 'acesso-titulo').innerText()) === 'Escolha seu plano', 'durante o teste, "Assinar" mostra os planos e dá para voltar ao app');
  await tid(p1, 'acesso-voltar').click(); await p1.waitForSelector('.nav-scroll'); check(true, 'voltar ao app funciona');
  // 4) recarregar durante o teste continua liberado
  await p1.reload(); await esperarApp(p1); check((await tid(p1, 'faixa-teste').count()) === 1, 'atualizar a página durante o teste: continua dentro do app');
  // 5) quase no fim: último dia
  servidor.configurar({ deslocamentoMs: 6.5 * 86400000 }); await p1.reload(); await esperarApp(p1);
  check((await tid(p1, 'faixa-teste').innerText()).includes('último dia'), 'no último dia a faixa avisa "último dia"');
  // 6) passou 7 dias: sem acesso, mesmo com o app aberto (conferência periódica) e ao reabrir
  servidor.configurar({ deslocamentoMs: 7 * 86400000 + 60000 });
  await p1.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await tid(p1, 'tela-acesso').waitFor({ timeout: 8000 });
  check((await tid(p1, 'tela-acesso').getAttribute('data-estado')) === 'expirado' && (await corpo(p1)).includes('Seu teste grátis terminou'), 'acabou o prazo COM o app aberto: a tela "Seu teste grátis terminou" assume');
  check((await p1.locator('.nav-scroll').count()) === 0 && (await tid(p1, 'acesso-iniciar').count()) === 0, 'sem acesso ao app e SEM botão de novo teste');
  await p1.reload(); await tid(p1, 'tela-acesso').waitFor(); check((await tid(p1, 'tela-acesso').getAttribute('data-estado')) === 'expirado', 'reabrir depois dos 7 dias: continua bloqueado');
  const clienteDe = servidor.linhas('perfis', uid)[0]; check(Date.parse(clienteDe.teste_ate) - Date.parse(clienteDe.teste_inicio) === 7 * 86400000, 'o prazo no banco não foi prorrogado');
  // 7) tenta voltar sem pagar: continua bloqueado; depois do pagamento confirmado libera
  await tid(p1, 'acesso-verificar').click(); await tid(p1, 'acesso-aviso').waitFor(); check((await tid(p1, 'acesso-aviso').innerText()).includes('ainda não foi confirmado'), '"Já paguei" sem pagamento confirmado: avisa que ainda não foi confirmado e segue bloqueado');
  servidor.liberarAssinante(A, 31); await tid(p1, 'acesso-verificar').click(); await esperarApp(p1);
  check((await tid(p1, 'faixa-teste').count()) === 0, 'pagamento confirmado (assinante): app liberado, sem faixa de teste');
  // 8) outro usuário não é afetado nem herda o teste
  const d2 = await aparelho(browser); const p2 = d2.page; await irParaEntrar(p2); await cadastrar(p2, 'beto@loja.com', 'senhaB456'); await tid(p2, 'tela-acesso').waitFor();
  check((await tid(p2, 'tela-acesso').getAttribute('data-estado')) === 'sem_teste', 'outra conta nova começa do zero (sem teste e sem acesso)');
  // 9) sair pela tela de acesso
  await tid(p2, 'acesso-sair').click(); await p2.locator('[data-testid="onboarding"]').or(p2.getByText('Entrar no INOVA')).first().waitFor(); check(true, 'dá para sair da conta direto da tela do teste');
  // 10) sem internet na verificação, sem cópia válida: mostra erro e botão para tentar de novo (nunca libera por engano)
  servidor.configurar({ dbOffline: true }); const d3 = await aparelho(browser); const p3 = d3.page; await irParaEntrar(p3); servidor.configurar({ dbOffline: false });
  await entrar(p3, 'beto@loja.com', 'senhaB456'); await tid(p3, 'tela-acesso').waitFor(); servidor.configurar({ dbOffline: true });
  const e3 = await tid(p3, 'tela-acesso').getAttribute('data-estado'); check(e3 === 'sem_teste', 'login de conta sem teste: tela de começar o teste');
  // 11) verificação indisponível e SEM cópia válida: mostra erro e "Tentar de novo" (nunca libera por engano); voltando, libera
  await tid(p3, 'acesso-sair').click(); await p3.locator('[data-testid="onboarding"]').or(p3.getByText('Entrar no INOVA')).first().waitFor();
  servidor.configurar({ dbOffline: false, acessoFora: true }); await entrar(p3, 'ana@loja.com', 'senhaA123'); await tid(p3, 'tela-acesso').waitFor();
  check((await tid(p3, 'tela-acesso').getAttribute('data-estado')) === 'erro' && (await p3.locator('.nav-scroll').count()) === 0, 'não deu para verificar o acesso (sem cópia): tela de erro e o app NÃO abre (falha fechada)');
  servidor.configurar({ acessoFora: false }); await tid(p3, 'acesso-tentar').click(); await esperarApp(p3); check(true, '"Tentar de novo" com a verificação de volta: conta assinante entra no app');
  const erros = [...p1.__erros, ...p2.__erros, ...p3.__erros]; check(erros.length === 0, 'nenhum erro de JavaScript na página', erros.join(' | '));
  await browser.close(); console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error('ERRO NO TESTE', e); process.exit(1); });
