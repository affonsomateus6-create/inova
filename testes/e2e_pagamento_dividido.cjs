// APP REAL + SUPABASE SIMULADO: entradas de dinheiro no caixa (troco) e pagamento dividido em duas formas na Nova venda.
// REAL: o app inteiro num Chromium (cliques, digitação, layout). SIMULADO: o servidor Supabase (regras das migrações 0001–0008).
const { chromium } = require('playwright'); const fs = require('fs'); const { execFileSync } = require('child_process');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_cb.html'; const SAIDA = '/tmp/cb/e2e'; fs.mkdirSync(SAIDA, { recursive: true });
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor(); const J = JSON.stringify;
const btn = (p, n) => p.getByRole('button', { name: n, exact: true }); const corpo = (p) => p.locator('body').innerText();
const tid = (p, id) => p.locator(`[data-testid="${id}"]`); const campo = (p, rotulo) => p.locator(`div:has(> label:text-is("${rotulo}")) > input`).first();
const nav = async (p, id) => { await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(450); await p.locator(`[data-nav-id="${id}"]`).first().click(); await p.waitForTimeout(250); };
const espera = (p, ms = 1800) => p.waitForTimeout(ms);
const fechar = async (p) => { while (await p.locator('.inova-modal-fundo').count()) { await p.locator('.inova-modal-fundo').last().click({ position: { x: 3, y: 3 } }); await p.waitForTimeout(250); } };
const FAKE_DETECTOR = () => { window.__lidos = []; window.BarcodeDetector = class { constructor(o) { this.o = o; } static async getSupportedFormats() { return ['ean_13', 'ean_8', 'upc_a', 'code_128']; } async detect() { const c = window.__proximoCodigo; if (!c) return []; window.__proximoCodigo = null; return [{ rawValue: c, format: 'code_128' }]; } }; };
async function aparelho(browser, { largura = 420, camera = false, detector = false, nome = 'a' } = {}) {
  const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: largura, height: 950 }, permissions: camera ? ['camera'] : [] });
  const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.__erros = []; page.on('pageerror', (e) => { page.__erros.push(e.message); if (process.env.DEBUG_E2E) console.log('PAGEERROR', e.message); });
  await page.exposeFunction('__sb', (op, p) => servidor.rpc(op, p)); await page.addInitScript(require('./auxiliar_conta_salva.cjs')); if (detector) await page.addInitScript(FAKE_DETECTOR);
  await page.goto('file://' + HTML); return { ctx, page };
}
const irParaEntrar = async (p) => { await p.getByText('Entrar no INOVA').or(p.getByText('Crie sua conta agora')).first().waitFor(); if (await p.getByText('Crie sua conta agora').count()) { await p.getByRole('button', { name: 'Entrar', exact: true }).first().click(); await p.waitForSelector('text=Entrar no INOVA'); } };
async function cadastrar(p, email, senha) { await p.getByRole('button', { name: 'Cadastrar', exact: true }).click({ timeout: 2500 }).catch(() => {}); await p.getByTestId('cad-nome').fill('Teste da Silva'); await p.getByTestId('cad-loja').fill('Loja do Teste'); await p.getByTestId('auth-email').fill(email); await p.getByTestId('cad-senha').fill(senha); await p.getByTestId('cad-confirmar').fill(senha); await btn(p, 'Criar conta').click(); }
async function esperarApp(p) { await p.locator('.nav-scroll').or(p.getByText('Pular por enquanto')).first().waitFor({ timeout: 9000 }); if (!(await p.locator('.nav-scroll').count())) { await btn(p, 'Pular por enquanto').click(); await p.waitForSelector('.nav-scroll'); } }
// o leitor USB/Bluetooth: digita o código bem rápido (poucos ms entre as teclas) e termina com Enter, SEM nenhum campo em foco
async function leitorFisico(p, codigo) { await p.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur()); for (const ch of codigo) await p.keyboard.type(ch, { delay: 0 }); await p.keyboard.press('Enter'); await p.waitForTimeout(250); }
const dadosProdutos = (uid) => servidor.linhas('produtos', uid).map(r => ({ id: r.id, ...r.dados, _col: { barcode: r.barcode, tipo: r.barcode_type, interno: r.internal_code, etiqueta: r.label_enabled } }));
const abrirProdutos = async (p) => { await nav(p, 'produtos'); await tid(p, 'codigos-hub').waitFor(); };
async function novoProduto(p, nome, { estoque = '10', venda = '5', codigo = '', gerar = false } = {}) {
  await abrirProdutos(p); await btn(p, 'Produto').click(); await campo(p, 'Nome').fill(nome); await campo(p, 'Estoque').fill(estoque); await campo(p, 'Preço de venda').fill(venda);
  if (codigo) await tid(p, 'produto-barcode').fill(codigo); if (gerar) await tid(p, 'produto-gerar-codigo').click();
  await tid(p, 'produto-salvar').click(); await p.waitForTimeout(1500);
}
const pdfDaImpressao = async (p, arquivo) => { await p.emulateMedia({ media: 'print' }); await p.pdf({ path: arquivo, preferCSSPageSize: true, printBackground: true }); await p.emulateMedia({ media: 'screen' }); };
const infoPdf = (arq) => { const t = execFileSync('pdfinfo', [arq]).toString(); const pg = Number((t.match(/Pages:\s+(\d+)/) || [])[1]); const m = t.match(/Page size:\s+([\d.]+) x ([\d.]+) pts/); return { paginas: pg, wMm: m ? Number(m[1]) * 25.4 / 72 : 0, hMm: m ? Number(m[2]) * 25.4 / 72 : 0 }; };
const decodificar = (png) => JSON.parse(execFileSync('python3', ['-I', __dirname + '/decodificar_png.py', png]).toString());
const rasterizar = (pdf, base, pagina = 1, dpi = 300) => { execFileSync('pdftoppm', ['-r', String(dpi), '-f', String(pagina), '-l', String(pagina), '-png', '-singlefile', pdf, base]); return base + '.png'; };
const prodVisao = async (p, nome) => { await nav(p, 'produtos'); await tid(p, 'prod-visao').getByRole('button', { name: nome, exact: true }).click(); await p.waitForTimeout(250); };
const brlTxt = (s) => String(s).replace(/\s/g, ' ');
async function criarProduto(p, { nome, estoque, venda, cat = '', min = '', max = '', codigo = '' }) {
  await prodVisao(p, 'Produtos'); await btn(p, 'Produto').click(); await campo(p, 'Nome').fill(nome); await campo(p, 'Estoque').fill(String(estoque)); await campo(p, 'Preço de venda').fill(String(venda));
  if (cat) await tid(p, 'produto-categoria').fill(cat); if (min !== '') await tid(p, 'produto-minimo').fill(String(min)); if (max !== '') await tid(p, 'produto-maximo').fill(String(max)); if (codigo) await tid(p, 'produto-barcode').fill(codigo);
}
const salvarProduto = async (p) => { await tid(p, 'produto-salvar').click(); await p.waitForTimeout(1500); };
const abrirVenda = async (p) => { await nav(p, 'dashboard'); await p.getByRole('button', { name: /Nova Venda|New Sale/i }).first().click(); await p.waitForTimeout(1500); };

const metrica = async (p, rotulo) => { const t = await corpo(p); const m = t.match(new RegExp(rotulo + '\\s*\\n?\\s*R\\$\\s*([\\d.]+,\\d{2})')); return m ? Number(m[1].replace(/\./g, '').replace(',', '.')) : null; };
const registrarVenda = async (p) => { await tid(p, 'venda-registrar').click(); await p.waitForTimeout(1600); };

(async () => {
  const browser = await chromium.launch(); const A = 'caixa@teste.com';
  const d1 = await aparelho(browser, { largura: 420 }); const p1 = d1.page; await irParaEntrar(p1); await cadastrar(p1, A, 'senhaA123'); await esperarApp(p1); const uid = servidor.uidPorEmail(A);
  const prods = () => servidor.linhas('produtos', uid).map(r => ({ id: r.id, ...r.dados })); const porNome = (n) => prods().find(x => x.nome === n);
  const vendasDb = () => servidor.linhas('vendas', uid).map(r => ({ id: r.id, ...r.dados })); const entDb = () => servidor.linhas('entradas_caixa', uid).map(r => ({ id: r.id, ...r.dados }));
  await criarProduto(p1, { nome: 'Coca', estoque: 20, venda: 10 }); await salvarProduto(p1); await criarProduto(p1, { nome: 'Pão', estoque: 50, venda: 1 }); await salvarProduto(p1);
  const coca = porNome('Coca'), pao = porNome('Pão');

  // ============ 1) entrada de dinheiro (troco) ============
  await nav(p1, 'financeiro'); await tid(p1, 'entradas').waitFor();
  const rec0 = await metrica(p1, 'Recebido hoje'), ven0 = await metrica(p1, 'Vendido hoje'), luc0 = await metrica(p1, 'Lucro total');
  check(brlTxt(await tid(p1, 'ent-total').innerText()).includes('0,00') && await tid(p1, 'ent-vazio').count() === 1 && brlTxt(await tid(p1, 'cx-saldo').innerText()).includes('0,00'), 'sem entradas: total R$ 0,00 e caixa esperado R$ 0,00');
  await tid(p1, 'ent-novo').click(); await tid(p1, 'ent-valor').fill('100'); await tid(p1, 'ent-motivo-Troco').click(); await tid(p1, 'ent-obs').fill('troco do dia'); await tid(p1, 'ent-salvar').click(); await p1.waitForTimeout(1600);
  check(brlTxt(await tid(p1, 'ent-total').innerText()).includes('100,00') && brlTxt(await tid(p1, 'cx-saldo').innerText()).includes('100,00'), 'entrada de R$ 100,00 (troco): total do mês e caixa esperado R$ 100,00');
  await tid(p1, 'ent-novo').click(); await tid(p1, 'ent-valor').fill('50,50'); await tid(p1, 'ent-motivo-Aporte do dono').click(); await tid(p1, 'ent-salvar').click(); await p1.waitForTimeout(1600);
  check(brlTxt(await tid(p1, 'ent-total').innerText()).includes('150,50') && (await tid(p1, 'ent-motivos').innerText()).includes('Troco') && (await tid(p1, 'ent-motivos').innerText()).includes('Aporte do dono'), 'segunda entrada R$ 50,50 (vírgula): total R$ 150,50, separado por motivo');
  const e = entDb(); check(e.length === 2 && e.some(x => x.valor === 100 && x.motivo === 'Troco' && x.obs === 'troco do dia') && e.some(x => x.valor === 50.5), 'as 2 entradas estão gravadas no banco (tabela entradas_caixa)');
  check(await metrica(p1, 'Recebido hoje') === rec0 && await metrica(p1, 'Vendido hoje') === ven0 && await metrica(p1, 'Lucro total') === luc0 && vendasDb().length === 0, 'entrada de dinheiro NÃO é venda: Recebido, Vendido e Lucro não mudam');
  await tid(p1, 'ent-novo').click(); await tid(p1, 'ent-valor').fill('0'); await tid(p1, 'ent-salvar').click(); await p1.waitForTimeout(300);
  check(await tid(p1, 'ent-erro').count() === 1 && entDb().length === 2, 'valor zero é recusado com aviso'); await fechar(p1);
  await tid(p1, 'ent-mes-anterior').click(); await p1.waitForTimeout(200); check(brlTxt(await tid(p1, 'ent-total').innerText()).includes('0,00') && await tid(p1, 'ent-vazio').count() === 1, 'mês anterior: R$ 0,00'); await tid(p1, 'ent-mes-proximo').click(); await p1.waitForTimeout(200);

  // ============ 2) venda dividida: R$ 30 no Pix + R$ 20 em dinheiro ============
  await abrirVenda(p1); await tid(p1, 'venda-busca').fill('coca'); await tid(p1, `venda-item-${coca.id}`).click(); await campo(p1, 'Quantidade').fill('5');
  check(await tid(p1, 'venda-dividir').count() === 1 && await tid(p1, 'pagamento-dividido').count() === 0 && await tid(p1, 'venda-forma').count() === 1, 'Nova venda tem a opção "Dividir o pagamento em duas formas" (desligada: tudo como antes)');
  await tid(p1, 'venda-dividir').check(); check(await tid(p1, 'pagamento-dividido').count() === 1 && await tid(p1, 'venda-forma').count() === 0, 'ligando, aparecem as duas formas com o valor de cada uma');
  check(await tid(p1, 'venda-registrar').isDisabled(), 'sem digitar os valores, não dá para registrar');
  await tid(p1, 'div-forma-1').selectOption('Pix'); await tid(p1, 'div-forma-2').selectOption('Dinheiro'); await tid(p1, 'div-valor-1').fill('30');
  check(await tid(p1, 'div-valor-2').inputValue() === '20' && (await tid(p1, 'div-status').innerText()).includes('Confere') && !(await tid(p1, 'venda-registrar').isDisabled()), 'digitando R$ 30 na 1ª, a 2ª completa sozinha com R$ 20 e confere com o total de R$ 50');
  await tid(p1, 'div-valor-2').fill('15'); check(await tid(p1, 'div-valor-1').inputValue() === '35', 'mexendo na 2ª (15), a 1ª ajusta para 35: a soma sempre fecha'); await tid(p1, 'div-valor-1').fill('30');
  check(J(await tid(p1, 'div-forma-2').locator('option').allInnerTexts()).includes('Pix') === false, 'a 2ª forma não oferece a mesma da 1ª (sem Pix + Pix)');
  await registrarVenda(p1);
  let v = vendasDb().find(x => x.produtoId === coca.id);
  check(v && v.formaPagamento === 'Misto' && J(v.pagamentos) === J([{ forma: 'Pix', valor: 30 }, { forma: 'Dinheiro', valor: 20 }]) && v.valorTotal === 50 && v.quantidade === 5 && porNome('Coca').estoque === 15, 'venda gravada: total R$ 50, Pix 30 + Dinheiro 20, estoque 20 → 15 (uma venda só)', J(v));
  await nav(p1, 'financeiro');
  check(await metrica(p1, 'Recebido hoje') === 50 && await metrica(p1, 'Vendido hoje') === 50, 'Financeiro: vendido R$ 50 e recebido R$ 50 (Pix e dinheiro entram na hora)');
  check(brlTxt(await tid(p1, 'cx-vendas').innerText()).includes('20,00') && brlTxt(await tid(p1, 'cx-saldo').innerText()).includes('170,50'), 'caixa em dinheiro conta só a parte em dinheiro: 150,50 de entradas + 20,00 = R$ 170,50');

  // ============ 3) validações ============
  await abrirVenda(p1); await tid(p1, 'venda-busca').fill('coca'); await tid(p1, `venda-item-${coca.id}`).click(); await campo(p1, 'Quantidade').fill('2'); await tid(p1, 'venda-dividir').check();
  for (const [val, nome] of [['25', 'valor maior que o total (25 de 20)'], ['20', 'tudo na 1ª forma (a 2ª fica zerada)'], ['0', 'valor zero']]) { await tid(p1, 'div-valor-1').fill(val); check(await tid(p1, 'venda-registrar').isDisabled() && !(await tid(p1, 'div-status').innerText()).includes('Confere'), 'recusa ' + nome); }
  await tid(p1, 'div-valor-1').fill('8'); check(!(await tid(p1, 'venda-registrar').isDisabled()), 'R$ 8 + R$ 12 = R$ 20: libera');
  check(!(await tid(p1, 'div-forma-1').locator('option').allInnerTexts()).includes('Dinheiro') && !(await tid(p1, 'div-forma-2').locator('option').allInnerTexts()).includes('Pix'), 'cada lista esconde a forma escolhida na outra (não dá para repetir)');
  await fechar(p1);

  // ============ 4) fiado dividido: só a parte fiado vira dívida ============
  await abrirVenda(p1); await tid(p1, 'venda-busca').fill('coca'); await tid(p1, `venda-item-${coca.id}`).click(); await campo(p1, 'Quantidade').fill('3'); await tid(p1, 'venda-dividir').check();
  await tid(p1, 'div-forma-1').selectOption('Fiado'); await tid(p1, 'div-valor-1').fill('10'); await tid(p1, 'div-forma-2').selectOption('Pix');
  check(await tid(p1, 'venda-fiado-nome').count() === 1 && await tid(p1, 'venda-registrar').isDisabled() && (await tid(p1, 'venda-registrar').innerText()).includes('nome do cliente'), 'parte em Fiado sem cliente: pede o nome e bloqueia até informar');
  await tid(p1, 'venda-fiado-nome').fill('João'); await registrarVenda(p1);
  const joao = servidor.linhas('clientes', uid).find(r => r.dados.nome === 'João'); v = vendasDb().find(x => x.clienteId === (joao && joao.id));
  check(joao && v && J(v.pagamentos) === J([{ forma: 'Fiado', valor: 10 }, { forma: 'Pix', valor: 20 }]) && v.valorTotal === 30, 'venda de R$ 30 gravada com cliente João: Fiado 10 + Pix 20');
  await nav(p1, 'financeiro'); const txt = await corpo(p1);
  check(/João/.test(txt) && brlTxt(txt).match(/João[\s\S]{0,200}R\$ 10,00/) && !brlTxt(txt).match(/João[\s\S]{0,60}R\$ 30,00/), 'Financeiro: João deve só R$ 10,00 (e não os R$ 30,00 da venda)');
  check(await metrica(p1, 'Recebido hoje') === 70 && await metrica(p1, 'Vendido hoje') === 80, 'recebido hoje R$ 70 (50 + 20 do Pix) e vendido R$ 80: o fiado de R$ 10 não conta como recebido');
  // quitar a parte fiado
  await nav(p1, 'clientes'); await p1.getByText('João').first().click(); await p1.waitForTimeout(300);
  const hist = await corpo(p1); if (process.env.DEBUG_E2E) console.log('HIST>>', hist.replace(/\n/g,' | ').slice(0,900)); check(brlTxt(hist).includes('Fiado R$ 10,00 + Pix R$ 20,00'), 'histórico do cliente mostra as partes: "Fiado R$ 10,00 + Pix R$ 20,00"');

  // ============ 5) histórico e acréscimo numa venda dividida ============
  await prodVisao(p1, 'Vendas'); const cart = p1.locator('[data-testid^="hist-venda-"]').filter({ hasText: 'João' }).first(); const chave = (await cart.getAttribute('data-testid')).replace('hist-venda-', '');
  check((await cart.innerText()).includes('Fiado') && (await cart.innerText()).includes('Pix'), 'histórico de vendas mostra as duas formas da venda (Fiado, Pix)');
  await tid(p1, `hist-abrir-${chave}`).click(); await tid(p1, `hist-acrescentar-${chave}`).click(); await tid(p1, 'acr-busca').fill('pão'); await tid(p1, `acr-item-${pao.id}`).click(); await tid(p1, 'acr-qtd').fill('4'); await tid(p1, 'acr-add').click(); await tid(p1, 'acr-forma').selectOption('Fiado'); await tid(p1, 'acr-confirmar').click(); await p1.waitForTimeout(1600);
  await nav(p1, 'financeiro'); check(brlTxt(await corpo(p1)).match(/João[\s\S]{0,200}R\$ 14,00/) !== null, 'acrescentar R$ 4,00 em fiado na venda dividida: João passa a dever R$ 14,00');

  // ============ 6) caixa: retirada reduz o dinheiro esperado ============
  await tid(p1, 'ret-novo').click(); await tid(p1, 'ret-valor').fill('2'); await tid(p1, 'ret-salvar').click(); await p1.waitForTimeout(1600);
  check(brlTxt(await tid(p1, 'cx-retiradas').innerText()).includes('2,00') && brlTxt(await tid(p1, 'cx-saldo').innerText()).includes('168,50'), 'retirada de R$ 2 reduz o caixa esperado: 170,50 − 2,00 = R$ 168,50');
  const idE = entDb().find(x => x.valor === 50.5).id; await tid(p1, `ent-excluir-${idE}`).click(); await btn(p1, 'Excluir').last().click(); await p1.waitForTimeout(1600);
  check(entDb().length === 1 && brlTxt(await tid(p1, 'cx-saldo').innerText()).includes('118,00'), 'excluir a entrada de R$ 50,50: caixa esperado cai para R$ 118,00');

  // ============ 7) celular ============
  for (const larg of [420, 360]) {
    await p1.setViewportSize({ width: larg, height: 900 });
    await nav(p1, 'financeiro'); check(await p1.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `Financeiro com entradas e caixa: sem rolagem horizontal (${larg} px)`); if (larg === 420) await p1.screenshot({ path: SAIDA + '/dividido-financeiro.png' });
    await abrirVenda(p1); await tid(p1, 'venda-busca').fill('coca'); await tid(p1, `venda-item-${coca.id}`).click(); await tid(p1, 'venda-dividir').check(); await tid(p1, 'div-valor-1').fill('10');
    check(await p1.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `Nova venda com pagamento dividido: sem rolagem horizontal (${larg} px)`); if (larg === 420) await p1.screenshot({ path: SAIDA + '/dividido-nova-venda.png' }); await fechar(p1);
  }
  const erros = [...p1.__erros]; check(erros.length === 0, 'nenhum erro de JavaScript na página', erros.join(' | '));
  await browser.close(); console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error('ERRO NO TESTE', e); process.exit(1); });
