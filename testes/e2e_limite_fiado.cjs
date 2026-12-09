// APP REAL + SUPABASE SIMULADO: LIMITE DE FIADO por cliente (cadastro, padrão da loja, bloqueio na venda, aumentar na hora, venda dividida, carrinho do leitor).
// REAL: o app inteiro num Chromium (cliques, digitação, layout). SIMULADO: o servidor Supabase (regras das migrações).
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
  const browser = await chromium.launch(); const A = 'limite@teste.com';
  const d1 = await aparelho(browser, { largura: 420 }); const p1 = d1.page; await irParaEntrar(p1); await cadastrar(p1, A, 'senhaA123'); await esperarApp(p1); const uid = servidor.uidPorEmail(A);
  const prods = () => servidor.linhas('produtos', uid).map(r => ({ id: r.id, ...r.dados })); const porNome = (n) => prods().find(x => x.nome === n);
  const clientesDb = () => servidor.linhas('clientes', uid).map(r => ({ id: r.id, ...r.dados })); const cli = (n) => clientesDb().find(c => c.nome === n);
  const vendasDb = () => servidor.linhas('vendas', uid).map(r => ({ id: r.id, ...r.dados }));
  const fiadoDe = (id) => vendasDb().filter(v => v.clienteId === id).reduce((a, v) => a + (v.formaPagamento === 'Fiado' ? v.valorTotal : v.formaPagamento === 'Misto' ? (v.pagamentos || []).filter(x => x.forma === 'Fiado').reduce((b, x) => b + x.valor, 0) : 0), 0);
  await criarProduto(p1, { nome: 'Coca', estoque: 200, venda: 10, codigo: '7894900011517' }); await salvarProduto(p1);
  const coca = porNome('Coca');
  const novoCliente = async (nome, tel, limite) => { await nav(p1, 'clientes'); await btn(p1, 'Cliente').click(); await campo(p1, 'Nome').fill(nome); await campo(p1, 'Telefone').fill(tel); if (limite !== undefined) await tid(p1, 'cliente-limite').fill(limite); await tid(p1, 'cliente-salvar').click(); await p1.waitForTimeout(1500); };
  const venda = async (cliente, qtd, forma) => { await abrirVenda(p1); await tid(p1, 'venda-busca').fill('coca'); await tid(p1, `venda-item-${coca.id}`).click(); await campo(p1, 'Quantidade').fill(String(qtd)); if (cliente) await tid(p1, 'venda-cliente').selectOption({ label: cliente }); if (forma) await tid(p1, 'venda-forma').selectOption(forma); await p1.waitForTimeout(200); };
  const painel = (pref = 'lf-venda') => tid(p1, pref + '-painel');

  // ============ 1) limite no cadastro do cliente ============
  await novoCliente('Maria Souza', '21999990001', '100'); await novoCliente('João Pereira', '21999990002');
  const maria = cli('Maria Souza'), joao = cli('João Pereira');
  check(maria && maria.limiteFiado === 100 && maria.fiadoSemLimite === false, 'cadastro: limite de R$ 100 gravado no cliente (banco)');
  check(joao && joao.limiteFiado === '' && !joao.fiadoSemLimite, 'cliente sem limite digitado: segue o padrão da loja (campo vazio)');
  await nav(p1, 'clientes'); check(brlTxt(await tid(p1, 'selo-limite').first().innerText()).includes('Limite R$ 100,00') && await tid(p1, 'selo-limite').count() === 1, 'lista de clientes: selo "Limite R$ 100,00" só em quem tem limite');
  await novoCliente('Zé Teste', '21999990003', 'abc'); check(await tid(p1, 'cliente-limite-erro').count() === 1 && !cli('Zé Teste'), 'limite digitado errado ("abc") é recusado com aviso e o cliente não é salvo'); await fechar(p1);

  // ============ 2) fiado dentro do limite passa ============
  await venda('Maria Souza', 5, 'Fiado');
  check(await painel().count() === 1 && (await painel().getAttribute('data-estado')) === 'ok' && brlTxt(await tid(p1, 'lf-venda-disponivel').innerText()).includes('100,00') && brlTxt(await tid(p1, 'lf-venda-apos').innerText()).includes('50,00'), 'R$ 50 de fiado com limite 100: painel mostra limite, "ficaria devendo R$ 50" e libera');
  check(!(await tid(p1, 'venda-registrar').isDisabled()), 'botão Registrar liberado dentro do limite');
  await registrarVenda(p1); check(fiadoDe(maria.id) === 50, 'venda fiado de R$ 50 gravada (Maria deve R$ 50)');

  // ============ 3) passou do limite: bloqueia; aumentar na hora ============
  await venda('Maria Souza', 6, 'Fiado');
  check((await painel().getAttribute('data-estado')) === 'estoura' && await tid(p1, 'venda-registrar').isDisabled() && (await tid(p1, 'venda-registrar').innerText()).includes('Limite de fiado excedido'), 'devendo 50 + 60 = 110 (limite 100): painel vermelho e botão Registrar BLOQUEADO');
  check(brlTxt(await tid(p1, 'lf-venda-bloqueio').innerText()).includes('R$ 10,00'), 'o aviso diz quanto passa do limite (R$ 10,00)');
  await tid(p1, 'venda-forma').selectOption('Dinheiro'); check(await painel().count() === 0 && !(await tid(p1, 'venda-registrar').isDisabled()), 'trocando para Dinheiro o painel some e a venda é liberada (limite só vale para fiado)');
  await tid(p1, 'venda-forma').selectOption('Fiado'); check(await tid(p1, 'venda-registrar').isDisabled(), 'voltando para Fiado, bloqueia de novo');
  await tid(p1, 'lf-venda-aumentar').click(); check((await tid(p1, 'lf-venda-novo-valor').inputValue()) === '110', 'aumentar: já sugere R$ 110 (cobre a venda)');
  await tid(p1, 'lf-venda-novo-valor').fill('abc'); await tid(p1, 'lf-venda-salvar-limite').click(); check(await tid(p1, 'lf-venda-erro').count() === 1 && cli('Maria Souza').limiteFiado === 100, 'novo limite inválido: avisa e não muda nada');
  await tid(p1, 'lf-venda-novo-valor').fill('200'); await tid(p1, 'lf-venda-salvar-limite').click(); await p1.waitForTimeout(1500);
  const m2 = cli('Maria Souza');
  check(m2.limiteFiado === 200 && m2.historicoLimite && m2.historicoLimite.length === 1 && m2.historicoLimite[0].de === '100' && m2.historicoLimite[0].para === '200' && m2.historicoLimite[0].por === 'Dono', 'limite aumentado para R$ 200 e gravado no banco com histórico (de 100 para 200, por Dono)');
  check((await painel().getAttribute('data-estado')) !== 'estoura' && !(await tid(p1, 'venda-registrar').isDisabled()), 'depois de aumentar, a venda é liberada na hora (sem fechar a tela)');
  await registrarVenda(p1); check(fiadoDe(maria.id) === 110, 'venda fiado registrada: Maria agora deve R$ 110');

  // ============ 4) venda dividida: só a parte fiado conta ============
  await venda('Maria Souza', 10); await tid(p1, 'venda-dividir').check(); await tid(p1, 'div-forma-1').selectOption('Fiado'); await tid(p1, 'div-forma-2').selectOption('Pix'); await tid(p1, 'div-valor-1').fill('95'); await p1.waitForTimeout(200);
  check(await tid(p1, 'venda-registrar').isDisabled() && (await painel().getAttribute('data-estado')) === 'estoura', 'dividida: R$ 95 no fiado (110 + 95 = 205 > 200) bloqueia');
  await tid(p1, 'div-valor-1').fill('90'); await p1.waitForTimeout(200);
  check(!(await tid(p1, 'venda-registrar').isDisabled()) && (await painel().getAttribute('data-estado')) === 'cheio', 'dividida: R$ 90 no fiado (110 + 90 = 200, exatamente o limite) libera');
  await registrarVenda(p1); check(fiadoDe(maria.id) === 200, 'Maria deve exatamente R$ 200 (no limite)');
  await venda('Maria Souza', 1, 'Fiado'); check(await tid(p1, 'venda-registrar').isDisabled() && (await tid(p1, 'lf-venda-bloqueio').innerText()).includes('já está no limite'), 'no limite: qualquer fiado novo bloqueia e o aviso diz que o cliente já está no limite'); await fechar(p1);

  // ============ 5) padrão da loja ============
  await nav(p1, 'clientes'); await tid(p1, 'limite-padrao-abrir').click(); await tid(p1, 'limite-padrao-valor').fill('xyz'); await tid(p1, 'limite-padrao-salvar').click(); check(await tid(p1, 'limite-padrao-erro').count() === 1, 'padrão da loja: valor inválido é recusado');
  await tid(p1, 'limite-padrao-valor').fill('50'); await tid(p1, 'limite-padrao-salvar').click(); await p1.waitForTimeout(1200);
  check(brlTxt(await tid(p1, 'limite-padrao-abrir').innerText()).includes('R$ 50,00'), 'botão mostra o padrão da loja (R$ 50,00)');
  await venda('João Pereira', 6, 'Fiado'); check((await painel().getAttribute('data-estado')) === 'estoura' && (await painel().innerText()).includes('padrão da loja'), 'João (sem limite próprio) segue o padrão de R$ 50: R$ 60 bloqueia e o painel diz "padrão da loja"');
  await tid(p1, 'lf-venda-sem-limite').count(); await tid(p1, 'lf-venda-aumentar').click(); await tid(p1, 'lf-venda-sem-limite').click(); await p1.waitForTimeout(1500);
  check(cli('João Pereira').fiadoSemLimite === true && await painel().count() === 0 && !(await tid(p1, 'venda-registrar').isDisabled()), '"Liberar sem limite": João fica sem limite, o painel some e a venda é liberada');
  await tid(p1, 'venda-cliente').selectOption(''); await tid(p1, 'venda-forma').selectOption('Fiado'); await p1.waitForTimeout(200);
  check((await painel().getAttribute('data-estado')) === 'estoura' && await tid(p1, 'lf-venda-aviso-sem-cliente').count() === 1 && await tid(p1, 'lf-venda-aumentar').count() === 0, 'cliente novo (sem cadastro) também segue o padrão (R$ 60 > 50) e o aviso manda cadastrar o cliente antes'); await fechar(p1);

  // ============ 6) carrinho do leitor ============
  await nav(p1, 'dashboard'); await tid(p1, 'abrir-caixa-leitor').click(); await tid(p1, 'caixa').waitFor();
  await leitorFisico(p1, '7894900011517'); await tid(p1, 'caixa-forma').selectOption('Fiado'); await tid(p1, 'caixa-cliente').selectOption({ label: 'Maria Souza' }); await p1.waitForTimeout(200);
  check(await tid(p1, 'lf-caixa-painel').count() === 1 && await tid(p1, 'caixa-finalizar').isDisabled() && (await tid(p1, 'caixa-finalizar').innerText()).includes('Limite de fiado excedido'), 'carrinho: Maria (deve 200, limite 200) + R$ 10 fiado: painel e botão Finalizar bloqueado');
  await tid(p1, 'lf-caixa-aumentar').click(); await tid(p1, 'lf-caixa-novo-valor').fill('500'); await tid(p1, 'lf-caixa-salvar-limite').click(); await p1.waitForTimeout(1500);
  check(cli('Maria Souza').limiteFiado === 500 && !(await tid(p1, 'caixa-finalizar').isDisabled()), 'carrinho: aumentou para R$ 500 e o Finalizar liberou');
  await tid(p1, 'caixa-finalizar').click(); await tid(p1, 'caixa-confirmar').click(); await espera(p1); check(fiadoDe(maria.id) === 210, 'carrinho: venda fiado registrada (Maria deve R$ 210)');

  // ============ 7) detalhe do cliente ============
  await fechar(p1); await nav(p1, 'clientes'); await p1.getByText('Maria Souza').first().click(); await tid(p1, 'cliente-limite-info').waitFor();
  const info = brlTxt(await tid(p1, 'cliente-limite-info').innerText()); check(info.includes('R$ 500,00') && info.includes('R$ 290,00'), 'detalhe do cliente: limite R$ 500,00 e "ainda cabe R$ 290,00"');
  await btn(p1, 'Editar').click(); await tid(p1, 'cliente-limite-historico').waitFor(); const hist = brlTxt(await tid(p1, 'cliente-limite-historico').innerText());
  check(hist.includes('R$ 200,00') && hist.includes('R$ 500,00') && hist.includes('R$ 100,00'), 'editar cliente: mostra as últimas mudanças do limite (100 → 200 → 500)');
  await tid(p1, 'cliente-limite').fill('80'); await tid(p1, 'cliente-salvar').click(); await p1.waitForTimeout(1500);
  const m3 = cli('Maria Souza'); check(m3.limiteFiado === 80 && m3.historicoLimite.length === 3 && m3.historicoLimite[2].de === '500' && m3.historicoLimite[2].para === '80', 'baixar o limite pelo cadastro (500 → 80) também entra no histórico');
  await venda('Maria Souza', 1, 'Fiado'); check(await tid(p1, 'venda-registrar').isDisabled(), 'limite menor que a dívida (80 < 210): fiado novo bloqueado'); await fechar(p1);
  await nav(p1, 'clientes'); await p1.getByText('Maria Souza').first().click(); await btn(p1, 'Editar').click(); await tid(p1, 'cliente-sem-limite').check(); await check_disabled(p1);
  async function check_disabled(p) { check(await tid(p, 'cliente-limite').isDisabled(), '"Sem limite" marcado desliga o campo do valor'); await tid(p, 'cliente-salvar').click(); await p.waitForTimeout(1500); }
  check(cli('Maria Souza').fiadoSemLimite === true, '"Sem limite para este cliente" salvo');
  await venda('Maria Souza', 20, 'Fiado'); check(await painel().count() === 0 && !(await tid(p1, 'venda-registrar').isDisabled()), 'cliente sem limite: fiado grande passa, sem painel'); await fechar(p1);

  check(d1.page.__erros.length === 0, 'nenhum erro de JavaScript durante tudo', J(d1.page.__erros));
  await browser.close(); console.log(`\n${ok} OK, ${falhas} falhas`); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error('ERRO NO TESTE:', e); process.exit(1); });
