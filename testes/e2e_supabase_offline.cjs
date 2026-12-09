// SEM INTERNET, APARELHO NOVO COM O BANCO FORA DO AR, E VÁRIOS APARELHOS: o app não pode perder nem apagar dados.
const { chromium } = require('playwright'); const fs = require('fs');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx.html';
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
const app = fs.readFileSync(__dirname + '/../src/App.jsx', 'utf8'); const PT = (k) => app.match(new RegExp("'" + k.replace('.', '\\.') + "': '([^']+)'"))[1];
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor(); const J = JSON.stringify;
const btn = (p, n) => p.getByRole('button', { name: n, exact: true }); const corpo = (p) => p.locator('body').innerText(); const campo = (p, r) => p.locator(`div:has(> label:text-is("${r}")) > input`).first();
async function aparelho(browser, { relogio = false } = {}) { const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: 420, height: 950 } }); const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.__erros = []; page.on('pageerror', (e) => page.__erros.push(e.message)); await page.exposeFunction('__sb', (op, p) => servidor.rpc(op, p)); await page.addInitScript(require('./auxiliar_conta_salva.cjs')); if (relogio) await page.clock.install({ time: new Date() }); await page.goto('file://' + HTML); return { ctx, page }; }
const irParaEntrar = async (p) => { await p.getByText('Entrar no INOVA').or(p.getByText('Crie sua conta agora')).first().waitFor(); if (await p.getByText('Crie sua conta agora').count()) { await p.getByRole('button', { name: 'Entrar', exact: true }).first().click(); await p.waitForSelector('text=Entrar no INOVA'); } };
async function cadastrar(p, email, senha) { await p.getByRole('button', { name: 'Cadastrar', exact: true }).click({ timeout: 2500 }).catch(() => {}); await p.getByTestId('cad-nome').fill('Teste da Silva'); await p.getByTestId('auth-email').fill(email); await p.getByTestId('cad-senha').fill(senha); await p.getByTestId('cad-confirmar').fill(senha); await btn(p, 'Criar conta').click(); }
async function entrar(p, e, s) { await p.locator('input[type="email"]').fill(e); await p.locator('input[type="password"]').fill(s); await btn(p, 'Entrar').last().click(); }
async function esperarApp(p) { await p.locator('.nav-scroll').or(p.getByText('Pular por enquanto')).first().waitFor({ timeout: 9000 }); if (!(await p.locator('.nav-scroll').count())) { await btn(p, 'Pular por enquanto').click(); await p.waitForSelector('.nav-scroll'); } }
const nav = async (p, id) => { await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(450); await p.locator(`[data-nav-id="${id}"]`).first().click(); await p.waitForTimeout(250); };
async function sair(p) { await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(450); await p.locator('button:has([data-icon="Menu"])').click(); await p.getByText('Sair da conta').click(); await p.locator('[data-testid="onboarding"]').or(p.getByText('Entrar no INOVA')).first().waitFor(); }
async function novoProduto(p, nome) { await nav(p, 'produtos'); await btn(p, 'Produto').click(); await campo(p, 'Nome').fill(nome); await campo(p, 'Estoque').fill('5'); await campo(p, 'Preço de venda').fill('2'); await btn(p, 'Salvar produto').click(); await p.waitForTimeout(300); }
async function excluirProduto(p, nome) { await nav(p, 'produtos'); const linha = p.locator('div', { hasText: nome }).filter({ has: p.locator('button:has([data-icon="Trash2"])') }).last(); await linha.locator('button:has([data-icon="Trash2"])').click(); await p.waitForTimeout(300); await btn(p, 'Excluir').last().click().catch(() => {}); await p.waitForTimeout(300); }
const espera = (p, ms = 1800) => p.waitForTimeout(ms); const nomes = (uid) => servidor.linhas('produtos', uid).map((r) => r.dados.nome).sort();
const caches = (p, suf) => p.evaluate((s) => Object.keys(localStorage).filter((k) => k.startsWith('CapacitorStorage.u:') && k.endsWith(':' + s)).length, suf);
const online = (p) => p.evaluate(() => { window.dispatchEvent(new Event('online')); });
(async () => {
  const browser = await chromium.launch(); const C = 'caio@loja.com', S = 'senhaC123';
  const d1 = await aparelho(browser, { relogio: true }); const p1 = d1.page; await irParaEntrar(p1); await cadastrar(p1, C, S); await esperarApp(p1); const uid = servidor.uidPorEmail(C);
  await novoProduto(p1, 'Item 1'); await espera(p1); check(J(nomes(uid)) === J(['Item 1']), 'base: 1 produto no banco');
  // ============ SEM INTERNET ============
  servidor.configurar({ offline: true }); await novoProduto(p1, 'Feito offline'); await espera(p1);
  check((await corpo(p1)).includes('Feito offline') && J(nomes(uid)) === J(['Item 1']), 'sem internet: o produto aparece no app e o banco ainda não o tem (fica guardado)');
  const pend = await p1.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.endsWith(':__sync_pendentes')); return k ? JSON.parse(JSON.parse(localStorage.getItem(k)).value || localStorage.getItem(k)) : null; });
  check(Array.isArray(pend) && pend.includes('novix-products'), 'a mudança fica marcada como PENDENTE no aparelho (sobrevive a fechar o app)', J(pend));
  await p1.reload(); await esperarApp(p1); await nav(p1, 'produtos');
  check((await corpo(p1)).includes('Feito offline') && (await corpo(p1)).includes('Item 1'), 'recarregar SEM internet: o app abre e mostra tudo (cópia local), sem pedir login de novo');
  servidor.configurar({ offline: false }); await online(p1); await espera(p1, 2600);
  check(J(nomes(uid)) === J(['Feito offline', 'Item 1']) && servidor.linhas('produtos', uid).length === 2, 'voltou a internet: o que ficou pendente sobe sozinho, sem duplicar e sem perder nada', J(nomes(uid)));
  // excluir sem internet
  servidor.configurar({ offline: true }); await excluirProduto(p1, 'Item 1'); await espera(p1);
  check(J(nomes(uid)) === J(['Feito offline', 'Item 1']), 'excluir sem internet: o banco ainda tem o item');
  servidor.configurar({ offline: false }); await online(p1); await espera(p1, 2600);
  check(J(nomes(uid)) === J(['Feito offline']), 'voltou a internet: a EXCLUSÃO também chega ao banco (e só ela)', J(nomes(uid)));
  // sair sem internet NÃO apaga a cópia local
  servidor.configurar({ offline: true }); await novoProduto(p1, 'Offline 3'); await espera(p1); await sair(p1);
  check((await caches(p1, 'novix-products')) === 1 && !nomes(uid).includes('Offline 3'), 'sair SEM internet: a cópia local é MANTIDA (tinha alteração que ainda não subiu) e o banco não perdeu nada');
  servidor.configurar({ offline: false }); await irParaEntrar(p1); await entrar(p1, C, S); await esperarApp(p1); await espera(p1, 2200);
  check(nomes(uid).includes('Offline 3') && J(nomes(uid)) === J(['Feito offline', 'Offline 3']), 'ao entrar de novo, o que ficou pendente do login anterior sobe (nada se perdeu)', J(nomes(uid)));
  await nav(p1, 'produtos'); check((await corpo(p1)).includes('Offline 3') && (await corpo(p1)).includes('Feito offline'), 'e aparece na tela');
  // ============ APARELHO NOVO COM O BANCO FORA DO AR (login funciona, leitura de dados falha) ============
  servidor.configurar({ dbOffline: true }); const d3 = await aparelho(browser); const p3 = d3.page; await irParaEntrar(p3); await entrar(p3, C, S); await esperarApp(p3);
  await nav(p3, 'produtos'); check(!(await corpo(p3)).includes('Feito offline'), 'aparelho novo + banco fora do ar: o app abre vazio (ainda não leu nada do banco)');
  await novoProduto(p3, 'Criado no aparelho novo'); await espera(p3);
  servidor.configurar({ dbOffline: false }); await online(p3); await espera(p3, 3200);
  check(J(nomes(uid)) === J(['Criado no aparelho novo', 'Feito offline', 'Offline 3']), 'aparelho novo com lista vazia NUNCA apaga o banco: os dados são UNIDOS (nada some, nada duplica)', J(nomes(uid)));
  await nav(p3, 'produtos'); check((await corpo(p3)).includes('Feito offline') && (await corpo(p3)).includes('Criado no aparelho novo'), 'e o aparelho novo passa a mostrar tudo (os do banco + o que ele criou)');
  // ============ DOIS APARELHOS: um parado, outro altera ============
  await p3.evaluate(() => {}); await novoProduto(p3, 'Do aparelho 3'); await espera(p3);
  await p1.clock.fastForward('01:00'); await p1.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p1.waitForTimeout(1500); await nav(p1, 'produtos');
  check((await corpo(p1)).includes('Do aparelho 3'), 'aparelho 1 estava parado: ao voltar para o app ele percebe a mudança do aparelho 3 e mostra');
  await excluirProduto(p3, 'Offline 3'); await espera(p3); await p1.clock.fastForward('01:00'); await p1.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p1.waitForTimeout(1500); await nav(p1, 'produtos');
  check(!(await corpo(p1)).includes('Offline 3') && (await corpo(p1)).includes('Do aparelho 3'), 'e a EXCLUSÃO feita no aparelho 3 também aparece no aparelho 1');
  // alterações em itens diferentes nos dois aparelhos: ficam as duas
  await novoProduto(p1, 'Só do 1'); await novoProduto(p3, 'Só do 3'); await espera(p1); await espera(p3);
  check(['Só do 1', 'Só do 3'].every((n) => nomes(uid).includes(n)), 'dois aparelhos criando itens diferentes: os dois ficam no banco', J(nomes(uid)));
  // ============ erros de conexão no login e limite de e-mails ============
  await sair(p3); await irParaEntrar(p3); servidor.configurar({ offline: true }); await entrar(p3, C, S); await p3.waitForTimeout(600);
  check((await corpo(p3)).includes(PT('authErr.network')), 'login sem internet: mensagem clara de conexão'); servidor.configurar({ offline: false });
  servidor.configurar({ limiteEmails: 1 }); servidor.S.contagemEmails = 5; await p3.getByText('Esqueci minha senha').click(); await p3.locator('input').first().fill(C); await p3.getByRole('button', { name: /link|Enviar/ }).last().click(); await p3.waitForTimeout(700);
  check((await corpo(p3)).includes(PT('authErr.tooMany')), 'muitos pedidos de recuperação: mensagem de limite'); servidor.configurar({ limiteEmails: 0 });
  check(p1.__erros.length === 0 && p3.__erros.length === 0, 'sem erros de JavaScript', J([...p1.__erros, ...p3.__erros]));
  await d1.ctx.close(); await d3.ctx.close(); console.log(`\n${ok} verificações OK, ${falhas} falhas`); await browser.close(); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error('ERRO NO TESTE:', e.message.split('\n').slice(0, 10).join('\n')); process.exit(2); });
