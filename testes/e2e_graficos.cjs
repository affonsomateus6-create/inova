// Os GRÁFICOS aparecem SEMPRE (mesmo numa conta nova, sem dados): Faturamento do mês, Produtos mais vendidos, Estoque (por categoria e mais perto de acabar),
// Investido x Retornado e Recebido por forma de pagamento. Sem dados mostram um aviso; com dados mostram o gráfico.
const { chromium } = require('playwright');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const fs = require('fs'); const HTML = '/tmp/sb/idx_graficos.html';
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor(); const tid = (p, id) => p.getByTestId(id); const btn = (p, n) => p.getByRole('button', { name: n, exact: true });
(async () => {
  await servidor.iniciar(); const browser = await chromium.launch(); const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: 420, height: 950 } }); const p = await ctx.newPage(); p.setDefaultTimeout(8000);
  const erros = []; p.on('pageerror', (e) => erros.push(e.message));
  await p.exposeFunction('__sb', (op, q) => servidor.rpc(op, q)); await p.addInitScript(require('./auxiliar_conta_salva.cjs')); await p.goto('file://' + HTML);
  await p.getByText('Entrar no INOVA').or(p.getByText('Crie sua conta agora')).first().waitFor();
  await p.getByRole('button', { name: 'Cadastrar', exact: true }).click({ timeout: 2500 }).catch(() => {});

  await tid(p, 'cad-nome').fill('Teste CSP'); await tid(p, 'cad-loja').fill('Loja CSP'); await tid(p, 'cad-ramo').selectOption('Alimentação'); await tid(p, 'auth-email').fill('csp@loja.com'); await tid(p, 'cad-senha').fill('senhaCSP1234'); await tid(p, 'cad-confirmar').fill('senhaCSP1234');
  await btn(p, 'Criar conta').click(); await p.locator('.nav-scroll').or(p.getByText('Pular por enquanto')).first().waitFor({ timeout: 9000 });
  if (!(await p.locator('.nav-scroll').count())) { await btn(p, 'Pular por enquanto').click(); await p.locator('.nav-scroll').waitFor({ timeout: 9000 }); }
  const aba = async (nome) => { await p.locator('.nav-scroll button', { hasText: nome }).first().click(); await p.waitForTimeout(500); };

  // ---- conta NOVA, sem nenhum dado ----
  await aba('Início'); check((await tid(p, 'fat-mes-grafico').count()) === 1 && (await tid(p, 'fat-mes-vazio').count()) === 1, 'INÍCIO: o gráfico de faturamento aparece mesmo sem vendas (com o aviso "nenhuma venda")');
  await aba('Produtos');
  check((await tid(p, 'grafico-mais-vendidos').count()) === 1, 'PRODUTOS: o cartão "Produtos mais vendidos" aparece mesmo sem vendas');
  check((await tid(p, 'estoque-graficos').count()) === 1 && (await tid(p, 'grafico-estoque-categoria').count()) === 1 && (await tid(p, 'grafico-estoque-baixo').count()) === 1, 'PRODUTOS: os dois gráficos do estoque aparecem mesmo sem produtos');
  check((await tid(p, 'grafico-estoque-categoria').getByTestId('grafico-vazio').count()) === 1, 'ESTOQUE sem produtos: avisa em vez de sumir');
  await aba('Investimentos'); check((await tid(p, 'grafico-investido-retornado').count()) === 1, 'INVESTIMENTOS: o gráfico Investido x Retornado aparece mesmo sem investimentos');
  await aba('Financeiro'); check((await tid(p, 'grafico-recebido-forma').count()) === 1, 'FINANCEIRO: o gráfico "Recebido por forma de pagamento" aparece mesmo sem valores');

  // ---- cadastra um produto e o estoque ganha gráficos com dados ----
  await aba('Produtos'); await btn(p, 'Produto').click(); const campo = (n) => p.locator(`div:has(> label:text-is("${n}")) > input`).first();
  await campo('Nome').fill('Coca-Cola 2L'); await campo('Estoque').fill('3'); await campo('Preço de venda').fill('10');
  await tid(p, 'produto-salvar').click(); await p.waitForTimeout(1500);
  const dados = await tid(p, 'grafico-estoque-baixo').locator('[data-chart="BarChart"]').first().getAttribute('data-dados').catch(() => null);
  check(!!dados && /Coca-Cola 2L/.test(dados), 'ESTOQUE com produto: "Produtos mais perto de acabar" mostra o produto', String(dados));
  const dcat = await tid(p, 'grafico-estoque-categoria').locator('[data-chart="BarChart"]').first().getAttribute('data-dados').catch(() => null);
  check(!!dcat && /Sem categoria/.test(dcat), 'ESTOQUE com produto sem categoria: aparece em "Sem categoria"', String(dcat));
  check((await tid(p, 'est-a-repor').innerText()).includes('1'), 'ESTOQUE: conta 1 produto para repor (3 unidades, abaixo do mínimo padrão)');
  const scroll = await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1); check(scroll, 'sem rolagem horizontal (420 px) na tela de produtos');
  check(erros.length === 0, 'nenhum erro de JavaScript', JSON.stringify(erros.slice(0, 3)));
  await browser.close(); console.log('\n' + ok + ' OK, ' + falhas + ' falhas'); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.log('ERRO NO TESTE', e); process.exit(1); });
