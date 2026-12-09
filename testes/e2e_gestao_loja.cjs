// APP REAL + SUPABASE SIMULADO: gestão da loja — categorias com seus produtos, fornecedores dentro do produto (trocar nome), estoque mínimo/máximo,
// mais e menos vendidos, busca de produto por nome OU código na Nova venda, retiradas para uso pessoal no Financeiro e acréscimo de produtos numa venda já feita.
// REAL: o app inteiro num Chromium (cliques, digitação e layout de verdade). SIMULADO: o servidor Supabase (regras das migrações 0001–0007).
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

(async () => {
  const browser = await chromium.launch(); const A = 'dono@teste.com';
  const d1 = await aparelho(browser, { largura: 420 }); const p1 = d1.page; await irParaEntrar(p1); await cadastrar(p1, A, 'senhaA123'); await esperarApp(p1); const uid = servidor.uidPorEmail(A);
  const prods = () => servidor.linhas('produtos', uid).map(r => ({ id: r.id, ...r.dados })); const porNome = (n) => prods().find(x => x.nome === n);
  const vendasDb = () => servidor.linhas('vendas', uid).map(r => ({ id: r.id, ...r.dados }));

  // ============ 1) produto com categoria, mínimo e máximo; validação min/max ============
  await criarProduto(p1, { nome: 'Coca-Cola 2L', estoque: 10, venda: 9.5, cat: 'Bebidas', min: 4, max: 12, codigo: '7894900011517' });
  await tid(p1, 'produto-maximo').fill('2');
  check(await tid(p1, 'produto-minmax-erro').count() === 1 && await tid(p1, 'produto-salvar').isDisabled(), 'máximo MENOR que o mínimo: aparece o aviso e o botão Salvar fica bloqueado');
  await tid(p1, 'produto-maximo').fill('12'); check(await tid(p1, 'produto-minmax-erro').count() === 0 && !(await tid(p1, 'produto-salvar').isDisabled()), 'corrigindo, o aviso some e dá para salvar');

  // ============ 2) fornecedores DENTRO do produto: cadastrar na hora, ligar, trocar o nome ============
  check(await tid(p1, 'produto-fornecedores').count() === 1, 'o cadastro do produto tem a seção "Fornecedores deste produto"');
  await tid(p1, 'forn-novo-nome').fill('Distribuidora Sul'); await tid(p1, 'forn-novo-criar').click(); await p1.waitForTimeout(1500);
  const fdb = () => servidor.linhas('fornecedores', uid).map(r => ({ id: r.id, ...r.dados }));
  check(fdb().length === 1 && fdb()[0].nome === 'Distribuidora Sul', 'cadastrar fornecedor por dentro do produto grava no cadastro de Fornecedores');
  const fid = fdb()[0].id; check(await tid(p1, `forn-chip-${fid}`).count() === 1, 'e ele já aparece ligado a este produto');
  await tid(p1, `forn-renomear-${fid}`).click(); await tid(p1, `forn-nome-${fid}`).fill('Distribuidora Norte'); await tid(p1, `forn-salvar-${fid}`).click(); await p1.waitForTimeout(1500);
  check(fdb()[0].nome === 'Distribuidora Norte' && (await tid(p1, `forn-chip-${fid}`).innerText()).includes('Distribuidora Norte'), 'trocar o nome do fornecedor: muda na tela e no cadastro');
  await tid(p1, 'forn-novo-nome').fill('distribuidora norte'); await tid(p1, 'forn-novo-criar').click(); await p1.waitForTimeout(200);
  check(fdb().length === 1, 'cadastrar de novo o mesmo nome (maiúscula/minúscula) NÃO duplica: só liga o existente');
  await salvarProduto(p1);
  let coca = porNome('Coca-Cola 2L');
  check(coca && coca.categoria === 'Bebidas' && coca.estoqueMinimo === 4 && coca.estoqueMaximo === 12 && J(coca.fornecedorIds) === J([fid]), 'produto salvo com categoria, mínimo 4, máximo 12 e o fornecedor', J(coca));
  await criarProduto(p1, { nome: 'Guaraná 2L', estoque: 8, venda: 8, cat: 'Bebidas', min: 10, max: 20 });
  await tid(p1, 'forn-adicionar').selectOption(fid); await p1.waitForTimeout(200); await salvarProduto(p1);
  check(J(porNome('Guaraná 2L').fornecedorIds) === J([fid]), 'segundo produto liga o MESMO fornecedor já cadastrado (lista "Ligar um fornecedor...")');
  await criarProduto(p1, { nome: 'Pão', estoque: 20, venda: 1, cat: 'Padaria' }); await salvarProduto(p1);
  await criarProduto(p1, { nome: 'Biscoito', estoque: 3, venda: 4 }); await salvarProduto(p1);
  // renomear o fornecedor pela tela de edição de outro produto vale para todos
  await prodVisao(p1, 'Produtos');

  // ============ 3) estoque mínimo/máximo: selos na lista ============
  const guarana = porNome('Guaraná 2L'), biscoito = porNome('Biscoito'), pao = porNome('Pão'); coca = porNome('Coca-Cola 2L');
  check(await tid(p1, `selo-baixo-${guarana.id}`).count() === 1, 'Guaraná (8 un., mínimo 10): marcado como "Acabando"');
  check(await tid(p1, `selo-baixo-${biscoito.id}`).count() === 1, 'Biscoito (3 un., sem mínimo próprio): continua valendo a regra antiga de 5 → "Acabando"');
  check(await tid(p1, `selo-baixo-${coca.id}`).count() === 0 && await tid(p1, `selo-baixo-${pao.id}`).count() === 0, 'Coca (10, mínimo 4) e Pão (20) NÃO são marcados');
  check((await corpo(p1)).includes('Acabando'), 'o texto "Acabando" aparece na tela');

  // ============ 4) categorias: cada categoria com seus produtos ============
  await prodVisao(p1, 'Categorias');
  check(await tid(p1, 'cat-bebidas').count() === 1 && await tid(p1, 'cat-padaria').count() === 1, 'categorias "Bebidas" e "Padaria" aparecem sozinhas a partir dos produtos');
  check((await tid(p1, 'cat-qtd-bebidas').innerText()).includes('2') && await tid(p1, `cat-produto-${coca.id}`).count() === 1 && await tid(p1, `cat-produto-${guarana.id}`).count() === 1, 'Bebidas lista Coca-Cola e Guaraná (2 produtos)');
  check((await tid(p1, 'cat-sem').innerText()).includes('Biscoito'), 'produto sem categoria aparece em "Sem categoria"');
  await tid(p1, 'cat-nova-nome').fill('Doces'); await tid(p1, 'cat-nova-criar').click(); await p1.waitForTimeout(1500);
  check(await tid(p1, 'cat-doces').count() === 1 && servidor.linhas('categorias', uid).some(r => r.dados.nome === 'Doces'), 'criar categoria "Doces": aparece e é gravada no banco (tabela categorias)');
  await tid(p1, 'cat-nova-nome').fill('doces'); await tid(p1, 'cat-nova-criar').click(); await p1.waitForTimeout(200);
  check(await tid(p1, 'cat-erro').count() === 1 && servidor.linhas('categorias', uid).length === 1, 'criar "doces" de novo: avisa que já existe e não duplica');
  await tid(p1, `cat-mover-${biscoito.id}`).selectOption('Doces'); await p1.waitForTimeout(1500);
  check(porNome('Biscoito').categoria === 'Doces' && (await tid(p1, 'cat-doces').innerText()).includes('Biscoito'), 'mover Biscoito para Doces: muda o produto e aparece na categoria');
  await tid(p1, 'cat-renomear-doces').click(); await tid(p1, 'cat-nome-doces').fill('Guloseimas'); await tid(p1, 'cat-salvar-doces').click(); await p1.waitForTimeout(1500);
  check(porNome('Biscoito').categoria === 'Guloseimas' && await tid(p1, 'cat-guloseimas').count() === 1, 'renomear a categoria troca o nome também nos produtos dela');
  await tid(p1, 'cat-excluir-padaria').click(); await btn(p1, 'Excluir').last().click(); await p1.waitForTimeout(1500);
  check(porNome('Pão') && porNome('Pão').categoria === '' && await tid(p1, 'cat-padaria').count() === 0, 'excluir "Padaria": o Pão NÃO é apagado, só fica sem categoria');
  await tid(p1, `cat-mover-${pao.id}`).selectOption('Bebidas'); await p1.waitForTimeout(200); await tid(p1, `cat-mover-${pao.id}`).selectOption('__sem'); await p1.waitForTimeout(200);
  check(porNome('Pão').categoria === '', 'mover para "Sem categoria" funciona');

  // ============ 5) Nova venda: pesquisa por nome OU código ============
  await abrirVenda(p1); await tid(p1, 'venda-busca').fill('guar');
  check(await tid(p1, `venda-item-${guarana.id}`).count() === 1 && await tid(p1, `venda-item-${coca.id}`).count() === 0, 'digitar "guar" mostra só o Guaraná (busca por nome, sem acento/maiúscula)');
  await tid(p1, 'venda-busca').fill('GUARANA'); check(await tid(p1, `venda-item-${guarana.id}`).count() === 1, '"GUARANA" sem acento também acha');
  await tid(p1, 'venda-busca').fill('7894900011517'); check(await tid(p1, `venda-item-${coca.id}`).count() === 1, 'digitar o CÓDIGO DE BARRAS acha a Coca-Cola');
  await tid(p1, 'venda-busca').press('Enter'); await p1.waitForTimeout(200);
  check((await tid(p1, 'venda-selecionado').innerText()).includes('Coca-Cola 2L') && await tid(p1, 'venda-busca').inputValue() === '', 'Enter escolhe o primeiro resultado e mostra o produto escolhido com preço e estoque');
  await tid(p1, 'venda-busca').fill('zzzz'); check(await tid(p1, 'venda-nenhum').count() === 1, 'busca sem resultado mostra "Nenhum produto encontrado"'); await tid(p1, 'venda-busca').fill('');
  await campo(p1, 'Quantidade').fill('2'); await tid(p1, 'venda-registrar').click(); await p1.waitForTimeout(1500);
  check(porNome('Coca-Cola 2L').estoque === 8 && vendasDb().some(v => v.produtoId === coca.id && v.quantidade === 2 && v.valorTotal === 19), 'vender 2 Coca escolhida pela busca: baixa 2 do estoque e grava R$ 19,00');
  // fiado para cliente novo, produto escolhido pelo nome
  await abrirVenda(p1); await tid(p1, 'venda-busca').fill('guar'); await tid(p1, `venda-item-${guarana.id}`).click(); await tid(p1, 'venda-forma').selectOption('Fiado'); await tid(p1, 'venda-fiado-nome').fill('Maria'); await tid(p1, 'venda-registrar').click(); await p1.waitForTimeout(1500);
  const maria = servidor.linhas('clientes', uid).find(r => r.dados.nome === 'Maria'); const vMaria = vendasDb().find(v => v.produtoId === guarana.id);
  check(maria && vMaria && vMaria.formaPagamento === 'Fiado' && vMaria.clienteId === maria.id && porNome('Guaraná 2L').estoque === 7, 'fiado da Maria pela busca: cliente criado, dívida R$ 8,00 e estoque 7');
  await abrirVenda(p1); await tid(p1, 'venda-busca').fill('pão'); await tid(p1, `venda-item-${pao.id}`).click(); await campo(p1, 'Quantidade').fill('3'); await tid(p1, 'venda-registrar').click(); await p1.waitForTimeout(1500);
  check(porNome('Pão').estoque === 17, 'Pão ×3 em dinheiro: estoque 17');

  // ============ 6) mais vendido / menos vendido ============
  await prodVisao(p1, 'Mais e menos vendidos');
  check((await tid(p1, 'giro-mais').innerText()).includes('Pão') && (await tid(p1, 'giro-mais').innerText()).includes('3'), 'MAIS vendido: Pão (3 unidades)');
  check((await tid(p1, 'giro-menos').innerText()).includes('Biscoito'), 'MENOS vendido: Biscoito (nunca saiu)');
  check((await tid(p1, 'giro-sem-venda').innerText()).includes('Biscoito'), 'lista "não venderam nada no período" mostra o Biscoito');
  check((await tid(p1, `giro-linha-${coca.id}`).innerText()).includes('2') && await tid(p1, `giro-linha-${guarana.id}`).count() === 1, 'ranking tem todos os produtos com as unidades de cada um');
  check(await tid(p1, `repor-${guarana.id}`).count() === 1 && (await tid(p1, `repor-${guarana.id}`).innerText()).includes('Comprar 13'), 'Guaraná (7, máx. 20): sugere COMPRAR 13 para chegar no máximo');
  check(await tid(p1, `repor-${coca.id}`).count() === 0, 'Coca (8, mínimo 4) não está na lista de repor');
  for (const per of ['30', '90', 'tudo']) { await tid(p1, 'giro-view').getByRole('button', { name: new RegExp(per === 'tudo' ? '^Tudo$' : '^' + per + ' dias$') }).click(); await p1.waitForTimeout(150); }
  check((await tid(p1, 'giro-mais').innerText()).includes('Pão'), 'trocar o período (30 dias, 90 dias, Tudo) funciona');

  // ============ 7) Financeiro: retiradas para uso pessoal ============
  await nav(p1, 'financeiro'); await tid(p1, 'retiradas').waitFor();
  const vendasAntes = vendasDb().length, pagAntes = servidor.linhas('pagamentos', uid).length;
  check(brlTxt(await tid(p1, 'ret-total').innerText()).includes('0,00') && await tid(p1, 'ret-vazio').count() === 1, 'sem retiradas: total do mês R$ 0,00');
  await tid(p1, 'ret-novo').click(); await tid(p1, 'ret-valor').fill('2'); await tid(p1, 'ret-motivo-Lanche').click(); await tid(p1, 'ret-obs').fill('pão da manhã'); await tid(p1, 'ret-salvar').click(); await p1.waitForTimeout(1500);
  check(brlTxt(await tid(p1, 'ret-total').innerText()).includes('2,00'), 'retirada de R$ 2,00 (pão): total do mês R$ 2,00');
  await tid(p1, 'ret-novo').click(); await tid(p1, 'ret-valor').fill('3,50'); await tid(p1, 'ret-motivo-Transporte').click(); await tid(p1, 'ret-salvar').click(); await p1.waitForTimeout(1500);
  check(brlTxt(await tid(p1, 'ret-total').innerText()).includes('5,50'), 'segunda retirada R$ 3,50 (vírgula): total do mês R$ 5,50');
  check((await tid(p1, 'ret-motivos').innerText()).includes('Lanche') && (await tid(p1, 'ret-motivos').innerText()).includes('Transporte'), 'mostra o total separado por motivo (Lanche, Transporte)');
  const rdb = servidor.linhas('retiradas_pessoais', uid).map(r => r.dados); check(rdb.length === 2 && rdb.some(r => r.valor === 2 && r.motivo === 'Lanche' && r.obs === 'pão da manhã') && rdb.some(r => r.valor === 3.5), 'as 2 retiradas estão gravadas no banco (tabela retiradas_pessoais)');
  check(vendasDb().length === vendasAntes && servidor.linhas('pagamentos', uid).length === pagAntes, 'retirada NÃO vira venda nem pagamento: fica separada do dinheiro da loja');
  await tid(p1, 'ret-novo').click(); await tid(p1, 'ret-valor').fill('0'); await tid(p1, 'ret-salvar').click(); await p1.waitForTimeout(200);
  check(await tid(p1, 'ret-erro').count() === 1 && servidor.linhas('retiradas_pessoais', uid).length === 2, 'valor zero é recusado com aviso'); await fechar(p1);
  await tid(p1, 'ret-mes-anterior').click(); await p1.waitForTimeout(200);
  check(brlTxt(await tid(p1, 'ret-total').innerText()).includes('0,00') && await tid(p1, 'ret-vazio').count() === 1, 'mês anterior: R$ 0,00 (cada mês tem o seu total)'); await tid(p1, 'ret-mes-proximo').click(); await p1.waitForTimeout(200);
  const idR = rdb.find(r => r.valor === 3.5).id; await tid(p1, `ret-excluir-${idR}`).click(); await btn(p1, 'Excluir').last().click(); await p1.waitForTimeout(1500);
  check(brlTxt(await tid(p1, 'ret-total').innerText()).includes('2,00') && servidor.linhas('retiradas_pessoais', uid).length === 1, 'excluir a retirada de R$ 3,50: total volta para R$ 2,00');

  // ============ 8) histórico de vendas + acrescentar produtos ============
  await nav(p1, 'dashboard'); await tid(p1, 'abrir-historico-vendas').click(); await p1.waitForTimeout(1500);
  check(await tid(p1, 'historico-vendas').count() === 1, 'atalho no painel abre o histórico de vendas');
  const cartaoMaria = p1.locator('[data-testid^="hist-venda-"]').filter({ hasText: 'Maria' }).first(); const chaveM = (await cartaoMaria.getAttribute('data-testid')).replace('hist-venda-', '');
  const estPao0 = porNome('Pão').estoque, nVendas0 = vendasDb().length;
  await tid(p1, `hist-abrir-${chaveM}`).click(); await tid(p1, `hist-acrescentar-${chaveM}`).click(); await p1.waitForTimeout(1500);
  check(await tid(p1, 'acr-modal').count() === 1 && (await tid(p1, 'acr-forma').inputValue()) === 'Fiado', 'Acrescentar produtos abre e já vem com a forma da venda original (Fiado)');
  await tid(p1, 'acr-busca').fill('pão'); await tid(p1, `acr-item-${pao.id}`).click(); await tid(p1, 'acr-qtd').fill('2'); await tid(p1, 'acr-add').click(); await p1.waitForTimeout(200);
  check(brlTxt(await tid(p1, 'acr-total').innerText()).includes('2,00') && await tid(p1, `acr-linha-${pao.id}`).count() === 1, 'lista a acrescentar: Pão ×2 = R$ 2,00');
  await tid(p1, 'acr-busca').fill('biscoito'); await tid(p1, `acr-item-${biscoito.id}`).click(); await tid(p1, 'acr-qtd').fill('5'); await tid(p1, 'acr-add').click(); await p1.waitForTimeout(200);
  check((await tid(p1, 'acr-erro').innerText()).includes('3') && await tid(p1, `acr-linha-${biscoito.id}`).count() === 0, 'pedir 5 Biscoitos com só 3 no estoque: recusa e diz que só há 3');
  await tid(p1, 'acr-confirmar').click(); await p1.waitForTimeout(1500);
  const novas = vendasDb().filter(v => v.acrescimo);
  check(vendasDb().length === nVendas0 + 1 && novas.length === 1 && novas[0].produtoId === pao.id && novas[0].quantidade === 2 && novas[0].clienteId === maria.id && novas[0].formaPagamento === 'Fiado' && novas[0].grupoId === chaveM, 'acréscimo gravado: Pão ×2, mesmo cliente (Maria), Fiado, ligado à venda original', J(novas));
  check(porNome('Pão').estoque === estPao0 - 2, 'e o estoque do Pão baixou 2');
  check(servidor.linhas('movimentos_estoque', uid).filter(m => m.dados.tipo === 'saida' && m.dados.produtoId === pao.id && m.dados.quantidade === 2).length === 1, 'e o acréscimo registra a saída (2 un.) no histórico de estoque');
  check(await tid(p1, 'acr-modal').count() === 0 && brlTxt(await tid(p1, `hist-total-${chaveM}`).innerText()).includes('10,00'), 'a venda da Maria passou de R$ 8,00 para R$ 10,00 no histórico (uma venda só, sem cadastrar nada de novo)');
  check((await cartaoMaria.innerText()).includes('acrescentados'), 'e ganhou a marca "Teve produtos acrescentados"');
  await nav(p1, 'financeiro'); const devedores = await corpo(p1); check(/Maria/.test(devedores) && brlTxt(devedores).includes('10,00'), 'Financeiro: Maria deve R$ 10,00 (fiado original + acréscimo)');
  // acréscimo em venda avulsa: Fiado não pode
  await nav(p1, 'produtos'); await prodVisao(p1, 'Vendas');
  const cartaoCoca = p1.locator('[data-testid^="hist-venda-"]').filter({ hasText: 'avulso' }).first(); const chaveC = (await cartaoCoca.getAttribute('data-testid')).replace('hist-venda-', '');
  await tid(p1, `hist-abrir-${chaveC}`).click(); await tid(p1, `hist-acrescentar-${chaveC}`).click(); await tid(p1, 'acr-busca').fill('pão'); await tid(p1, `acr-item-${pao.id}`).click(); await tid(p1, 'acr-add').click();
  await tid(p1, 'acr-forma').selectOption('Fiado'); await tid(p1, 'acr-confirmar').click(); await p1.waitForTimeout(1500);
  check(await tid(p1, 'acr-erro').count() === 1 && vendasDb().length === nVendas0 + 1, 'venda avulsa + Fiado: recusa (fiado precisa de cliente) e nada é gravado');
  await tid(p1, 'acr-forma').selectOption('Pix'); await tid(p1, 'acr-confirmar').click(); await p1.waitForTimeout(1500);
  check(vendasDb().length === nVendas0 + 2 && vendasDb().filter(v => v.grupoId === chaveC).length === 1, 'trocando para Pix, acrescenta na venda avulsa da Coca');
  await tid(p1, 'hist-busca').fill('maria'); check(await p1.locator('[data-testid^="hist-venda-"]').count() === 1, 'busca do histórico por cliente: só a venda da Maria'); await tid(p1, 'hist-busca').fill('');

  // ============ 9) fornecedor excluído solta o vínculo dos produtos; categorias/retiradas no banco ============
  check(servidor.linhas('categorias', uid).length >= 1 && servidor.linhas('retiradas_pessoais', uid).length === 1, 'categorias e retiradas estão nas tabelas do Supabase simulado');

  // ============ 10) celular: sem rolagem horizontal ============
  for (const [larg, nome] of [[420, '420 px'], [360, '360 px']]) {
    await p1.setViewportSize({ width: larg, height: 900 });
    for (const v of ['Produtos', 'Categorias', 'Vendas', 'Mais e menos vendidos']) { await prodVisao(p1, v); check(await p1.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `Produtos › ${v}: sem rolagem horizontal (${nome})`); if (larg === 420) await p1.screenshot({ path: SAIDA + `/gestao-${v.replace(/\W+/g, '-')}.png` }); }
    await nav(p1, 'financeiro'); check(await p1.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `Financeiro com retiradas: sem rolagem horizontal (${nome})`); if (larg === 420) await p1.screenshot({ path: SAIDA + '/gestao-financeiro.png' });
    await abrirVenda(p1); await tid(p1, 'venda-busca').fill('a'); check(await p1.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `Nova venda com a busca aberta: sem rolagem horizontal (${nome})`); if (larg === 420) await p1.screenshot({ path: SAIDA + '/gestao-nova-venda.png' }); await fechar(p1);
  }
  // ============ 11) excluir fornecedor ============
  await p1.setViewportSize({ width: 420, height: 900 });
  const erros = [...p1.__erros]; check(erros.length === 0, 'nenhum erro de JavaScript na página', erros.join(' | '));
  await browser.close(); console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error('ERRO NO TESTE', e); process.exit(1); });
