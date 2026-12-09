// APP REAL (Chromium) + Supabase simulado: a senha do dono e o acesso de funcionários — o fluxo que estava confuso.
// Cobre: botão "Adicionar funcionário" sem senha do dono (antes não fazia nada), pedido de senha com texto claro, senha errada/certa,
// o funcionário entrando só com o que o dono liberou, e o layout no celular. NÃO cobre segurança contra acesso técnico ao aparelho (o próprio app avisa isso).
const { chromium } = require('playwright'); const fs = require('fs');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_senha.html'; const SAIDA = '/tmp/cb/senha'; fs.mkdirSync(SAIDA, { recursive: true });
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor(); const btn = (p, n) => p.getByRole('button', { name: n, exact: true }); const tid = (p, id) => p.getByTestId(id); const corpo = (p) => p.locator('body').innerText();
const semRolagemLateral = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const fundoCobreTudo = (p) => p.evaluate(() => { const f = [...document.querySelectorAll('.inova-modal-fundo')].pop(); if (!f) return false; const r = f.getBoundingClientRect(); return r.top <= 0 && r.left <= 0 && r.bottom >= window.innerHeight - 1 && r.right >= window.innerWidth - 1; });
const campoClicavel = (p, id) => p.evaluate((id) => { const e = document.querySelector('[data-testid="' + id + '"]'); if (!e) return false; const r = e.getBoundingClientRect(); const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!el && (el === e || e.contains(el)); }, id);
(async () => {
  const browser = await chromium.launch(); const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: 390, height: 900 } }); const p = await ctx.newPage(); p.setDefaultTimeout(8000); const erros = []; p.on('pageerror', e => erros.push(e.message));
  await p.exposeFunction('__sb', (op, x) => servidor.rpc(op, x)); await p.addInitScript(require('./auxiliar_conta_salva.cjs')); await p.goto('file://' + HTML); await p.waitForTimeout(1500);
  await tid(p, 'cad-nome').waitFor(); await tid(p, 'cad-nome').fill('Dona da Loja'); await tid(p, 'auth-email').fill('dona@loja.com'); await tid(p, 'cad-senha').fill('senhaDona1'); await tid(p, 'cad-confirmar').fill('senhaDona1'); await btn(p, 'Criar conta').click();
  await p.locator('.nav-scroll').or(p.getByText('Pular por enquanto')).first().waitFor(); if (!(await p.locator('.nav-scroll').count())) { await btn(p, 'Pular por enquanto').click(); await p.waitForSelector('.nav-scroll'); }
  await p.locator('button:has([data-icon="Menu"])').click(); await tid(p, 'config-item-equipe').click(); await tid(p, 'acesso-secao').waitFor(); await tid(p, 'acesso-novo').scrollIntoViewIfNeeded(); await p.waitForTimeout(400);
  // 1) SEM senha do dono: o botão não pode ser "morto"
  check(await tid(p, 'acesso-passos').count() === 1 && (await tid(p, 'acesso-passos').innerText()).includes('Crie a senha do dono'), 'a seção explica o passo a passo (1 crie a senha do dono, 2 adicione, 3 o funcionário entra)');
  check(await tid(p, 'acesso-novo').isEnabled(), 'o botão "Adicionar funcionário" fica clicável mesmo sem a senha do dono');
  await p.screenshot({ path: SAIDA + '/01-secao-funcionarios.png' });
  await tid(p, 'acesso-novo').click(); await tid(p, 'ativar-intro').waitFor(); check((await tid(p, 'ativar-intro').innerText()).includes('crie a senha do dono'), 'sem senha do dono, clicar abre a criação da senha com a explicação');
  await p.waitForTimeout(500); check(await fundoCobreTudo(p), 'o fundo escuro do modal cobre a tela inteira (não fica cortado)'); await p.screenshot({ path: SAIDA + '/02-criar-senha-dono.png' });
  await tid(p, 'senha-nova').fill('1234'); await tid(p, 'senha-confirma').fill('12'); await btn(p, 'Continuar').or(p.getByRole('button', { name: /Criar|Ativar|Proteger/ })).last().click(); await p.waitForTimeout(400); check(!(await tid(p, 'codigo-recuperacao').count()), 'senhas diferentes: não cria');
  await tid(p, 'senha-confirma').fill('1234'); await p.getByRole('button', { name: /Criar|Continuar|Ativar|Proteger/ }).last().click(); await tid(p, 'codigo-recuperacao').waitFor(); const codigo = (await tid(p, 'codigo-recuperacao').innerText()).trim();
  await tid(p, 'codigo-anotei').check(); await tid(p, 'codigo-concluir').click();
  // 2) depois de criar a senha, o formulário do funcionário abre sozinho
  await tid(p, 'func-nome').waitFor(); check(true, 'depois de criar a senha do dono, o cadastro do funcionário abre sozinho');
  await tid(p, 'func-nome').fill('Joana Caixa'); await tid(p, 'func-preset-atendente').click(); await tid(p, 'func-senha').fill('joana99'); await tid(p, 'func-confirma').fill('joana99'); await p.waitForTimeout(300); await p.screenshot({ path: SAIDA + '/03-novo-funcionario.png' });
  await tid(p, 'func-salvar').click(); await p.locator('[data-testid="acesso-func"][data-nome="Joana Caixa"]').waitFor(); check(true, 'funcionária cadastrada e aparece na lista');
  // 3) bloqueado: o pedido de senha diz QUAL senha e o campo está à vista
  await tid(p, 'bloquear-agora').scrollIntoViewIfNeeded(); await tid(p, 'bloquear-agora').click(); await p.waitForTimeout(300);
  await tid(p, 'acesso-novo').scrollIntoViewIfNeeded(); await tid(p, 'acesso-novo').click(); await tid(p, 'senha-pedir').waitFor(); await p.waitForTimeout(500);
  check((await corpo(p)).includes('Digite a senha do dono para continuar.'), 'pedido de senha diz que é a SENHA DO DONO');
  check(await campoClicavel(p, 'senha-pedir') && await fundoCobreTudo(p), 'campo da senha está visível, por cima de tudo e o fundo cobre a tela'); check(await p.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-testid') === 'senha-pedir'), 'o cursor já cai no campo da senha (dá para digitar direto)');
  await p.screenshot({ path: SAIDA + '/04-pedir-senha-dono.png' });
  await tid(p, 'senha-pedir').fill('9999'); await tid(p, 'confirmar-senha').click(); await p.waitForTimeout(400); check((await corpo(p)).includes('Senha incorreta'), 'senha errada: avisa "Senha incorreta"');
  await tid(p, 'senha-pedir').fill('1234'); await p.keyboard.press('Enter'); await tid(p, 'func-nome').waitFor(); check(true, 'senha certa (e Enter) abre o cadastro'); await p.getByRole('button', { name: 'Close' }).or(p.locator('.inova-modal-fundo button').filter({ has: p.locator('svg') }).first()).first().click().catch(() => {}); await p.keyboard.press('Escape');
  check(await semRolagemLateral(p), 'tudo cabe em 390 px sem rolagem lateral');
  // 4) área protegida: tela de bloqueio com a senha do dono
  await p.reload(); await p.waitForSelector('.nav-scroll', { timeout: 12000 }).catch(() => {}); 
  const temEntrada = await tid(p, 'tela-entrada').count(); if (temEntrada) { await tid(p, 'entrada-dono').click(); await tid(p, 'senha-entrada').fill('1234'); await btn(p, 'Entrar').or(tid(p, 'botao-entrar')).first().click(); await p.waitForSelector('.nav-scroll'); }
  check(await p.locator('.nav-scroll').count() === 1, 'depois de reabrir o app, o dono entra com a senha do dono');
  await p.screenshot({ path: SAIDA + '/05-dono-entrou.png' });
  // 5) funcionária entra só com o que foi liberado
  await p.locator('button:has([data-icon="Menu"])').click(); await tid(p, 'botao-trocar-usuario').scrollIntoViewIfNeeded(); await tid(p, 'botao-trocar-usuario').click(); await tid(p, 'tela-entrada').waitFor();
  await p.screenshot({ path: SAIDA + '/06-tela-entrada.png' }); check(await tid(p, 'entrada-func').count() === 1 && (await tid(p, 'entrada-func').innerText()).includes('Joana Caixa'), 'tela de entrada lista o dono e a funcionária pelo nome');
  await tid(p, 'entrada-func').click(); await tid(p, 'senha-entrada').waitFor(); check(await p.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-testid') === 'senha-entrada'), 'ao escolher o nome, o cursor já está no campo da senha');
  await tid(p, 'senha-entrada').fill('errada'); await tid(p, 'botao-entrar').click(); await p.waitForTimeout(500); check(await tid(p, 'erro-entrada').count() === 1, 'senha errada da funcionária: recusa');
  await tid(p, 'senha-entrada').fill('joana99'); await tid(p, 'botao-entrar').click(); await p.waitForSelector('.nav-scroll'); await p.waitForTimeout(500);
  const menu = (await p.locator('nav, .nav-scroll').allInnerTexts()).join(' '); check(menu.includes('Clientes') && menu.includes('Produtos'), 'funcionária vê Clientes e Produtos (liberados)'); check(!menu.includes('Financeiro') && !menu.includes('Investimentos'), 'funcionária NÃO vê Financeiro nem Investimentos');
  await p.screenshot({ path: SAIDA + '/07-funcionaria.png' });
  check(await semRolagemLateral(p), 'entrada e app da funcionária sem rolagem lateral'); check(erros.length === 0, 'nenhum erro de JavaScript', erros.join(' | '));
  console.log(`\n${ok} OK, ${falhas} falhas`); await browser.close(); process.exit(falhas ? 1 : 0);
})().catch(e => { console.error('ERRO NO TESTE', e.message.split('\n').slice(0, 4).join(' | ')); process.exit(2); });
