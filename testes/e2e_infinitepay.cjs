// APP REAL + SUPABASE SIMULADO: Configurações > Conectar ao InfinitePay (3 passos, conectar, desconectar, persistência).
// REAL: o app inteiro num Chromium (formulários, validações, máscara do telefone, olhinho da senha, modais, layout no celular).
// SIMULADO: o Supabase (servidor de teste que imita Auth + tabelas). O envio real do e-mail de troca de e-mail NÃO é testado aqui (depende do SMTP do projeto).
const { chromium } = require('playwright'); const fs = require('fs');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_conta.html'; const SAIDA = '/tmp/cb/infinitepay'; fs.mkdirSync(SAIDA, { recursive: true });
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
  const browser = await chromium.launch(); const A = 'ana@loja.com'; const S1 = 'senhaForte123';
  const d1 = await aparelho(browser); const p1 = d1.page; await irParaEntrar(p1);
  await preencherCadastro(p1, { email: A, senha: S1 }); await btn(p1, 'Criar conta').click(); await esperarApp(p1);
  await p1.locator('button:has([data-icon="Menu"])').click(); await tid(p1, 'config-hub').waitFor();
  check((await tid(p1, 'config-item-infinitepay').innerText()).includes('Conectar ao InfinitePay'), 'o item do menu agora se chama "Conectar ao InfinitePay"');
  check(!(await corpo(p1)).includes('Maquininha InfinitePay'), 'o nome antigo "Maquininha InfinitePay" sumiu');
  check(await tid(p1, 'infinitepay-chip').count() === 0, 'sem conta vinculada: o menu não mostra "Conectado"');
  await tid(p1, 'config-item-infinitepay').click(); await tid(p1, 'infinitepay-conectar').waitFor();
  check((await corpo(p1)).includes('Conectar ao InfinitePay'), 'a página tem o título "Conectar ao InfinitePay"');
  for (const n of [1, 2, 3]) check(await tid(p1, 'infinitepay-passo-' + n).count() === 1, 'passo ' + n + ' aparece');
  const t1 = await tid(p1, 'infinitepay-passo-1').innerText(); check(t1.includes('Instale o aplicativo InfinitePay'), 'passo 1 manda instalar o aplicativo');
  check((await tid(p1, 'infinitepay-baixar').getAttribute('href')).startsWith('https://'), 'passo 1 tem o link para baixar');
  check((await tid(p1, 'infinitepay-passo-2').innerText()).includes('Entre na sua conta'), 'passo 2 manda entrar na conta do InfinitePay');
  check((await tid(p1, 'infinitepay-passo-3').innerText()).includes('Vincule a conta ao INOVA'), 'passo 3 vincula a conta ao INOVA');
  check(await tid(p1, 'infinitepay-status').getAttribute('data-conectado') === '0' && (await tid(p1, 'infinitepay-status').innerText()).includes('Não conectado'), 'status começa "Não conectado"');
  await p1.waitForTimeout(400); await p1.screenshot({ path: SAIDA + '/01-nao-conectado.png', fullPage: true });
  check(await semRolagemLateral(p1), 'página sem rolagem lateral');
  // sem handle
  await tid(p1, 'infinitepay-conectar-botao').click(); check(await tid(p1, 'infinitepay-erro').count() === 1 && (await tid(p1, 'infinitepay-status').getAttribute('data-conectado')) === '0', 'conectar sem handle: avisa e não conecta');
  // handle inválido
  await tid(p1, 'infinitepay-handle').fill('@@ ruim'); await tid(p1, 'infinitepay-conectar-botao').click(); check(await tid(p1, 'infinitepay-erro').count() === 1, 'handle inválido é recusado');
  // documento inválido
  await tid(p1, 'infinitepay-handle').fill('loja_da_ana'); await tid(p1, 'infinitepay-documento').fill('123'); await tid(p1, 'infinitepay-conectar-botao').click(); check(await tid(p1, 'infinitepay-erro').count() === 1, 'CPF/CNPJ com tamanho errado é recusado');
  // conectar
  await tid(p1, 'infinitepay-documento').fill(''); await tid(p1, 'infinitepay-conectar-botao').click(); await p1.waitForTimeout(300);
  check(await tid(p1, 'infinitepay-status').getAttribute('data-conectado') === '1' && (await tid(p1, 'infinitepay-status').innerText()).includes('Conectado ao InfinitePay') && (await tid(p1, 'infinitepay-status').innerText()).includes('loja_da_ana'), 'conectar: status "Conectado ao InfinitePay" com a conta');
  check((await tid(p1, 'infinitepay-aviso').innerText()).includes('conectada ao INOVA'), 'mostra o aviso de sucesso');
  check(await tid(p1, 'infinitepay-desconectar').count() === 1, 'aparece o botão Desconectar');
  await p1.screenshot({ path: SAIDA + '/02-conectado.png', fullPage: true });
  // persiste ao recarregar
  await p1.reload(); await esperarApp(p1); await p1.locator('button:has([data-icon="Menu"])').click(); await tid(p1, 'config-hub').waitFor();
  check(await tid(p1, 'infinitepay-chip').count() === 1, 'depois de recarregar: o menu mostra "Conectado"');
  await tid(p1, 'config-item-infinitepay').click(); await tid(p1, 'infinitepay-handle').waitFor();
  check(await tid(p1, 'infinitepay-handle').inputValue() === 'loja_da_ana' && await tid(p1, 'infinitepay-status').getAttribute('data-conectado') === '1', 'depois de recarregar: a conta continua vinculada');
  // desconectar
  await tid(p1, 'infinitepay-desconectar').click(); await p1.waitForTimeout(300);
  check(await tid(p1, 'infinitepay-status').getAttribute('data-conectado') === '0' && await tid(p1, 'infinitepay-handle').inputValue() === '' && await tid(p1, 'infinitepay-desconectar').count() === 0, 'desconectar: volta para "Não conectado" e limpa o handle');
  check(p1.__erros.length === 0, 'sem erros de JavaScript', p1.__erros.join(' | '));
  await d1.ctx.close(); await browser.close();
  console.log('\n' + ok + ' OK, ' + falhas + ' falhas'); process.exit(falhas ? 1 : 0);
})();
