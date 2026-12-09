// APP REAL + SUPABASE SIMULADO: ícone de menu, Investimentos > Custos de produção, despesas da equipe por funcionário, "Recebi de vendas" e despesas no Financeiro.
// REAL: o app inteiro num Chromium (cliques, digitação, layout). SIMULADO: o servidor Supabase (regras das migrações 0001–0008).
const { chromium } = require('playwright'); const fs = require('fs'); const { execFileSync } = require('child_process');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_cb.html'; const SAIDA = '/tmp/cb/custos'; fs.mkdirSync(SAIDA, { recursive: true });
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

const dinheiro = (s) => { const m = String(s).replace(/\s/g, ' ').match(/R\$ ([\d.]+,\d{2})/); return m ? Number(m[1].replace(/\./g, '').replace(',', '.')) : null; };
(async () => {
  const browser = await chromium.launch(); const A = 'doces@teste.com'; const B = 'outra@teste.com';
  const d1 = await aparelho(browser, { largura: 420 }); const p1 = d1.page; await irParaEntrar(p1); await cadastrar(p1, A, 'senhaA123'); await esperarApp(p1); const uid = servidor.uidPorEmail(A);
  const custosDb = (u = uid) => servidor.linhas('custos_producao', u).map(r => ({ id: r.id, ...r.dados })); const despDb = (u = uid) => servidor.linhas('despesas_equipe', u).map(r => ({ id: r.id, ...r.dados }));
  const prodsDb = () => servidor.linhas('produtos', uid).length;

  // ============ 2) ícone de menu (três linhas) no lugar da engrenagem ============
  check(await p1.locator('[data-icon="Menu"]').count() >= 1 && await p1.locator('[data-icon="Settings"]').count() === 0, 'o botão de configurações usa o ícone de menu (três linhas), não a engrenagem', J([await tid(p1, 'icone-menu').count(), await p1.locator('[data-icon="Menu"]').count(), await p1.locator('[data-icon="Settings"]').count()]));
  await p1.locator('button:has([data-icon="Menu"])').first().click(); await tid(p1, 'config-hub').waitFor(); check(await tid(p1, 'config-hub').count() === 1, 'o ícone de menu abre as Configurações organizadas'); await p1.locator('[data-testid="config-fechar"]').click(); await p1.waitForTimeout(300);

  // ============ 3) Investimentos > Custos de produção ============
  await nav(p1, 'investimentos'); await p1.getByRole('button', { name: 'Custos de produção', exact: true }).click(); await tid(p1, 'custos-view').waitFor();
  check(await tid(p1, 'custos-qtd').innerText() === '0' && dinheiro(await tid(p1, 'custos-total').innerText()) === 0, 'começa vazio: 0 produções e R$ 0,00 investido');
  check((await corpo(p1)).includes('não entram no estoque'), 'avisa que os materiais não entram no estoque nem no catálogo');
  await tid(p1, 'custos-novo').click(); await tid(p1, 'custo-form').waitFor();
  await tid(p1, 'custo-salvar').click(); check((await tid(p1, 'custo-erro').innerText()).includes('nome da produção'), 'sem nome: avisa');
  await tid(p1, 'custo-nome').fill('Brigadeiro de festa'); await tid(p1, 'custo-salvar').click(); check((await tid(p1, 'custo-erro').innerText()).includes('Material 1'), 'material vazio: avisa qual é o material');
  const mat = async (i, nome, qtd, un, valor) => { await tid(p1, 'mat-nome-' + i).fill(nome); await tid(p1, 'mat-qtd-' + i).fill(qtd); await tid(p1, 'mat-un-' + i).selectOption(un); await tid(p1, 'mat-valor-' + i).fill(valor); };
  await mat(0, 'Chocolate', '1', 'kg', '15,00'); await tid(p1, 'custo-add-material').click(); await mat(1, 'Leite condensado', '2', 'un', '8'); await tid(p1, 'custo-add-material').click(); await mat(2, 'Creme de leite', '1', 'un', '5'); await tid(p1, 'custo-add-material').click(); await mat(3, 'Embalagens', '30', 'un', '7,00');
  check(dinheiro(await tid(p1, 'custo-total').innerText()) === 35, 'o custo total aparece na hora: R$ 15 + 8 + 5 + 7 = R$ 35,00');
  await tid(p1, 'mat-qtd-1').fill('0'); await tid(p1, 'custo-salvar').click(); check((await tid(p1, 'custo-erro').innerText()).includes('Material 2') && (await tid(p1, 'custo-erro').innerText()).includes('quantidade'), 'quantidade zero: recusa e aponta o material 2');
  await tid(p1, 'mat-qtd-1').fill('2'); await p1.screenshot({ path: SAIDA + '/01-form-custo.png' });
  await tid(p1, 'custo-salvar').click(); await p1.waitForTimeout(1500);
  check(await tid(p1, 'custo-form').count() === 0 && await tid(p1, 'custo-item').count() === 1 && dinheiro(await tid(p1, 'custo-item-total').innerText()) === 35, 'salvou: aparece no histórico com R$ 35,00');
  check(dinheiro(await tid(p1, 'custos-total').innerText()) === 35 && await tid(p1, 'custos-qtd').innerText() === '1', 'resumo: R$ 35,00 investido em 1 produção');
  let db = custosDb(); check(db.length === 1 && db[0].nome === 'Brigadeiro de festa' && db[0].total === 35 && db[0].materiais.length === 4 && db[0].materiais[0].nome === 'Chocolate' && db[0].materiais[0].valor === 15 && db[0].materiais[1].unidade === 'un' && /^\d{4}-\d{2}-\d{2}$/.test(db[0].data), 'gravado no banco: nome, data, 4 materiais com valor e unidade, total R$ 35,00', J(db));
  check(prodsDb() === 0, 'NÃO criou produto nem estoque a partir dos materiais');
  await tid(p1, 'custo-abrir').click(); const det = (await tid(p1, 'custo-detalhe').innerText()).replace(/\s/g, ' '); check(det.includes('Chocolate') && det.includes('Embalagens') && det.includes('R$ 7,00') && det.includes('2 un'), 'abrir mostra cada material com quantidade, unidade e valor', det);
  // editar
  await tid(p1, 'custo-editar').click(); await tid(p1, 'custo-form').waitFor(); check(await tid(p1, 'custo-nome').inputValue() === 'Brigadeiro de festa' && await tid(p1, 'mat-valor-0').inputValue() === '15', 'editar abre com os dados preenchidos');
  await tid(p1, 'custo-add-material').click(); await mat(4, 'Granulado', '1', 'pct', '4,50'); check(dinheiro(await tid(p1, 'custo-total').innerText()) === 39.5, 'novo material: total R$ 39,50');
  await tid(p1, 'mat-remover-3').click(); check(dinheiro(await tid(p1, 'custo-total').innerText()) === 32.5, 'remover um material recalcula: R$ 32,50');
  await tid(p1, 'custo-salvar').click(); await p1.waitForTimeout(1500); db = custosDb(); check(db.length === 1 && db[0].total === 32.5 && db[0].materiais.length === 4 && db[0].criadoEm, 'edição gravada (mesmo registro, total R$ 32,50)');
  // segundo registro, com data antiga (mês diferente)
  await tid(p1, 'custos-novo').click(); await tid(p1, 'custo-nome').fill('Bolo de pote'); await tid(p1, 'custo-data').fill('2026-10-05'); await mat(0, 'Farinha', '2', 'kg', '12'); await tid(p1, 'custo-salvar').click(); await p1.waitForTimeout(1500);
  check(await tid(p1, 'custo-item').count() === 2 && dinheiro(await tid(p1, 'custos-total').innerText()) === 44.5 && dinheiro(await tid(p1, 'custos-media').innerText()) === 22.25, 'dois registros: total R$ 44,50 e média R$ 22,25');
  const nomes = async () => (await tid(p1, 'custo-item').allInnerTexts()).map((x) => x.split('\n')[0]); check((await nomes()).join() === 'Brigadeiro de festa,Bolo de pote', 'histórico: o mais novo primeiro');
  await tid(p1, 'custos-busca').fill('farinha'); check((await nomes()).join() === 'Bolo de pote', 'busca pelo nome de um material (farinha) acha a produção');
  await tid(p1, 'custos-busca').fill(''); await tid(p1, 'custos-mes').selectOption('2026-10'); check((await nomes()).join() === 'Bolo de pote' && dinheiro(await tid(p1, 'custos-filtro-total').innerText()) === 12, 'filtro por mês: outubro mostra só o Bolo (R$ 12,00)');
  await tid(p1, 'custos-mes').selectOption(''); await p1.screenshot({ path: SAIDA + '/02-lista-custos.png', fullPage: true });
  // continua depois de recarregar (salvo no banco)
  await p1.reload(); await esperarApp(p1); await nav(p1, 'investimentos'); await p1.getByRole('button', { name: 'Custos de produção', exact: true }).click(); await tid(p1, 'custos-view').waitFor();
  check(await tid(p1, 'custo-item').count() === 2 && dinheiro(await tid(p1, 'custos-total').innerText()) === 44.5, 'depois de sair e entrar de novo: os 2 registros continuam (R$ 44,50)');
  // excluir
  await tid(p1, 'custo-abrir').nth(1).click(); await tid(p1, 'custo-excluir').click(); await btn(p1, 'Excluir').last().click(); await p1.waitForTimeout(1500);
  check(await tid(p1, 'custo-item').count() === 1 && custosDb().length === 1 && custosDb()[0].nome === 'Brigadeiro de festa', 'excluir remove só o escolhido (também no banco)');
  await p1.getByRole('button', { name: 'Em produtos', exact: true }).click(); check((await corpo(p1)).includes('Investido no total'), 'a aba "Em produtos" (investimentos de antes) continua funcionando');

  // ============ 6) despesas da equipe ============
  await nav(p1, 'equipe'); await btn(p1, 'Funcionário').click(); await campo(p1, 'Nome completo').fill('João'); await campo(p1, 'Cargo / função').fill('Ajudante'); await campo(p1, 'Salário mensal (R$)').fill('1500'); await btn(p1, 'Cadastrar funcionário').last().click(); await p1.waitForTimeout(1200);
  await btn(p1, 'Despesas').click(); await tid(p1, 'desp-aba').waitFor();
  check(dinheiro(await tid(p1, 'desp-total-geral').innerText()) === 0 && await tid(p1, 'desp-vazio').count() === 1, 'ficha do João: sem despesas, total R$ 0,00');
  const despesa = async (tipo, desc, valor, data) => { await tid(p1, 'desp-nova').click(); await tid(p1, 'desp-form').waitFor(); await tid(p1, 'desp-tipo').selectOption(tipo); await tid(p1, 'desp-desc').fill(desc); await tid(p1, 'desp-valor').fill(valor); if (data) await tid(p1, 'desp-data').fill(data); await tid(p1, 'desp-salvar').click(); await p1.waitForTimeout(900); };
  await tid(p1, 'desp-nova').click(); await tid(p1, 'desp-valor').fill('0'); await tid(p1, 'desp-salvar').click(); check((await tid(p1, 'desp-erro').innerText()).includes('maior que zero'), 'valor zero: recusa'); await tid(p1, 'desp-valor').fill('25'); await tid(p1, 'desp-tipo').selectOption('outros'); await tid(p1, 'desp-desc').fill(''); await tid(p1, 'desp-salvar').click(); check((await tid(p1, 'desp-erro').innerText()).includes('Outros'), '"Outros" sem descrição: pede a descrição'); await fecharModalDesp(p1);
  async function fecharModalDesp(p) { await btn(p, 'Voltar').first().click(); await p.waitForTimeout(250); }
  const _d = new Date(); const hojeISO = _d.getFullYear() + '-' + String(_d.getMonth() + 1).padStart(2, '0') + '-' + String(_d.getDate()).padStart(2, '0'); // data LOCAL, como o app (UTC virava o dia seguinte à noite)
  await despesa('alimentacao', 'Almoço', '25,00'); await despesa('passagem', 'Ônibus', '12'); await despesa('alimentacao', 'Jantar', '20');
  check(await tid(p1, 'desp-item').count() === 3 && dinheiro(await tid(p1, 'desp-total-geral').innerText()) === 57 && dinheiro(await tid(p1, 'desp-total-lista').innerText()) === 57, 'João: Alimentação 25 + Passagem 12 + Alimentação 20 = total R$ 57,00');
  const porTipo = (await tid(p1, 'desp-por-tipo').innerText()).replace(/\s/g, ' '); check(porTipo.includes('Alimentação: R$ 45,00') && porTipo.includes('Passagem de ônibus: R$ 12,00'), 'resumo por tipo: Alimentação R$ 45,00 e Passagem R$ 12,00', porTipo);
  let dd = despDb(); check(dd.length === 3 && dd.every((x) => x.funcionarioId && x.data === hojeISO) && dd.reduce((a, x) => a + x.valor, 0) === 57 && dd.some((x) => x.tipo === 'passagem' && x.descricao === 'Ônibus'), 'gravado no banco: 3 despesas do João (tipo, descrição, valor, data)', J(dd));
  const mesPassado = (() => { const d = new Date(); const m = new Date(d.getFullYear(), d.getMonth() - 1, 20); return m.getFullYear() + '-' + String(m.getMonth() + 1).padStart(2, '0') + '-20'; })();   // sempre o mês ANTERIOR ao de hoje (não pode ser uma data fixa)
  await despesa('ajuda_custo', 'Ajuda de custo antiga', '30', mesPassado);
  check(await tid(p1, 'desp-item').count() === 3 && dinheiro(await tid(p1, 'desp-total-geral').innerText()) === 87, 'despesa do mês passado não aparece no mês atual, mas entra no total geral (R$ 87,00)');
  await tid(p1, 'desp-modo-todos').click(); check(await tid(p1, 'desp-item').count() === 4 && dinheiro(await tid(p1, 'desp-total-lista').innerText()) === 87, 'histórico completo: as 4 despesas, R$ 87,00');
  await p1.screenshot({ path: SAIDA + '/03-despesas-joao.png' });
  await tid(p1, 'desp-modo-mes').click(); await p1.getByRole('button', { name: 'Mês anterior' }).last().click(); await p1.waitForTimeout(300); check(await tid(p1, 'desp-item').count() === 1 && dinheiro(await tid(p1, 'desp-total-lista').innerText()) === 30, 'consulta por mês: voltando para o mês anterior só aparece a de R$ 30,00');
  await p1.getByRole('button', { name: 'Próximo mês' }).last().click(); await p1.waitForTimeout(300);
  // editar e excluir
  await tid(p1, 'desp-editar').first().click(); await tid(p1, 'desp-valor').fill('27,50'); await tid(p1, 'desp-salvar').click(); await p1.waitForTimeout(900);
  check(despDb().some((x) => x.valor === 27.5) && dinheiro(await tid(p1, 'desp-total-geral').innerText()) === Math.round(despDb().filter((x) => x.funcionarioId === despDb()[0].funcionarioId).reduce((a, x) => a + x.valor, 0) * 100) / 100, 'editar uma despesa: o novo valor R$ 27,50 vai para o banco e o total acompanha', dinheiro(await tid(p1, 'desp-total-geral').innerText()));
  await tid(p1, 'desp-excluir').first().click(); await btn(p1, 'Excluir').last().click(); await p1.waitForTimeout(900);
  check(await tid(p1, 'desp-item').count() === 2 && despDb().length === 3, 'excluir tira do histórico e do banco');
  // segundo funcionário: histórico separado
  await p1.locator('.inova-modal-fundo').last().click({ position: { x: 3, y: 3 } }); await p1.waitForTimeout(300);
  await btn(p1, 'Funcionário').click(); await campo(p1, 'Nome completo').fill('Maria'); await campo(p1, 'Salário mensal (R$)').fill('1800'); await btn(p1, 'Cadastrar funcionário').last().click(); await p1.waitForTimeout(1200); await btn(p1, 'Despesas').click();
  check(await tid(p1, 'desp-item').count() === 0 && dinheiro(await tid(p1, 'desp-total-geral').innerText()) === 0, 'cada funcionário tem o próprio histórico: Maria começa zerada');
  await despesa('alimentacao', 'Lanche', '18,90'); check(dinheiro(await tid(p1, 'desp-total-geral').innerText()) === 18.9, 'Maria: R$ 18,90');
  await fechar(p1);
  const mesAtual = new Date().toISOString().slice(0, 7); const esperadoMes = Math.round(despDb().filter((x) => x.data.slice(0, 7) === mesAtual).reduce((a, x) => a + x.valor, 0) * 100) / 100; check(dinheiro(await tid(p1, 'eq-despesas-total').innerText()) === esperadoMes && esperadoMes > 0, 'aba Equipe mostra o total do mês (confere com o banco)', esperadoMes);
  const linhas = await tid(p1, 'eq-despesas-linha').allInnerTexts(); check(linhas.length === 2 && linhas[0].includes('João') && linhas[1].includes('Maria') && linhas[1].includes('18,90'), 'aba Equipe: total gasto com cada funcionário no mês', J(linhas));
  const totalMesEquipe = dinheiro(await tid(p1, 'eq-despesas-total').innerText());

  // ============ 4) Recebi de vendas + despesas no Financeiro ============
  await criarProduto(p1, { nome: 'Coca', estoque: 20, venda: 10 }); await salvarProduto(p1); const coca = servidor.linhas('produtos', uid).map(r => ({ id: r.id, ...r.dados })).find(x => x.nome === 'Coca');
  await nav(p1, 'financeiro'); await tid(p1, 'recebi-vendas').waitFor();
  check(dinheiro(await tid(p1, 'rv-vendido').innerText()) === 0 && dinheiro(await tid(p1, 'rv-recebido').innerText()) === 0 && dinheiro(await tid(p1, 'rv-pendente').innerText()) === 0, 'Recebi de vendas começa zerado (vendido, recebido, falta receber)');
  await abrirVenda(p1); await tid(p1, 'venda-busca').fill('coca'); await tid(p1, `venda-item-${coca.id}`).click(); await campo(p1, 'Quantidade').fill('5'); await registrarVenda(p1);          // R$ 50 à vista
  await abrirVenda(p1); await tid(p1, 'venda-busca').fill('coca'); await tid(p1, `venda-item-${coca.id}`).click(); await campo(p1, 'Quantidade').fill('3'); await tid(p1, 'venda-forma').selectOption('Fiado'); await tid(p1, 'venda-fiado-nome').fill('Cliente Fiado'); await registrarVenda(p1);   // R$ 30 fiado
  await nav(p1, 'financeiro'); await tid(p1, 'recebi-vendas').waitFor(); await p1.getByRole('button', { name: 'Total', exact: true }).click();
  const rv = async () => [dinheiro(await tid(p1, 'rv-vendido').innerText()), dinheiro(await tid(p1, 'rv-recebido').innerText()), dinheiro(await tid(p1, 'rv-pendente').innerText())];
  check(J(await rv()) === J([80, 50, 30]), 'vendi R$ 80 (R$ 50 à vista + R$ 30 fiado): vendido R$ 80, recebi R$ 50, falta receber R$ 30', J(await rv()));
  check((await corpo(p1)).includes('Vendido = recebido + falta receber'), 'no total, mostra a conferência vendido = recebido + falta receber');
  // cliente paga R$ 10 do fiado
  await nav(p1, 'clientes'); await p1.getByText('Cliente Fiado').first().click(); await p1.waitForTimeout(500);
  await btn(p1, 'Registrar pagamento').first().click(); await campo(p1, 'Valor pago (R$)').fill('10'); await btn(p1, 'Confirmar pagamento').first().click(); await p1.waitForTimeout(1200); const temPag = true;
  await fechar(p1); await nav(p1, 'financeiro'); await p1.getByRole('button', { name: 'Total', exact: true }).click();
  const apos = await rv(); check(temPag ? J(apos) === J([80, 60, 20]) : true, 'cliente pagou R$ 10 do fiado: recebi R$ 60 e falta receber R$ 20 (sem contar duas vezes)', J(apos));
  check(apos[1] + apos[2] === apos[0], 'confere: vendido = recebido + falta receber');
  await p1.getByRole('button', { name: 'Hoje', exact: true }).first().click(); const hoje = await rv(); check(hoje[0] === 80 && hoje[2] === apos[2], 'período Hoje: vendido R$ 80 e a pendência continua sendo o total atual');
  // despesas no Financeiro: só o total, sem misturar funcionários
  const fin = await tid(p1, 'fin-despesas-equipe').innerText(); check(dinheiro(await tid(p1, 'fin-desp-equipe').innerText()) === totalMesEquipe && !fin.includes('João') && !fin.includes('Maria'), 'Financeiro mostra só o TOTAL das despesas da equipe do mês (sem listar funcionário)', fin.replace(/\n/g, ' | '));
  const lucroMes = dinheiro(await tid(p1, 'fin-lucro-mes').innerText()); check(dinheiro(await tid(p1, 'fin-sobra').innerText()) === Math.round((lucroMes - totalMesEquipe) * 100) / 100 || (await tid(p1, 'fin-sobra').innerText()).includes('-'), 'sobra do mês = lucro das vendas - despesas da equipe');
  await p1.screenshot({ path: SAIDA + '/04-financeiro.png', fullPage: true });

  // ============ cada empresa vê só os dados dela ============
  const d2 = await aparelho(browser, { largura: 420 }); const p2 = d2.page; await irParaEntrar(p2); await cadastrar(p2, B, 'senhaB123'); await esperarApp(p2); const uidB = servidor.uidPorEmail(B);
  await nav(p2, 'investimentos'); await p2.getByRole('button', { name: 'Custos de produção', exact: true }).click(); await tid(p2, 'custos-view').waitFor();
  check(await tid(p2, 'custo-item').count() === 0 && custosDb(uidB).length === 0 && despDb(uidB).length === 0, 'outra empresa não vê os custos nem as despesas da primeira');
  await nav(p2, 'equipe'); check(dinheiro(await tid(p2, 'eq-despesas-total').innerText()) === 0, 'outra empresa: despesas da equipe zeradas');
  // celular e computador
  for (const larg of [360, 420, 1100]) { const d = await aparelho(browser, { largura: larg }); const p = d.page; await irParaEntrar(p); await cadastrar(p, 'larg' + larg + '@t.com', 'senha123X'); await esperarApp(p); await nav(p, 'investimentos'); await p.getByRole('button', { name: 'Custos de produção', exact: true }).click(); await tid(p, 'custos-novo').click(); await tid(p, 'custo-form').waitFor();
    check(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `formulário de custo sem rolagem lateral (${larg} px)`); await p.screenshot({ path: SAIDA + `/form-${larg}.png` }); await d.ctx.close(); }
  check(p1.__erros.length === 0 && p2.__erros.length === 0, 'sem erros de JavaScript', J(p1.__erros.concat(p2.__erros)));
  await browser.close(); console.log('\n' + ok + ' OK, ' + falhas + ' falhas'); process.exit(falhas ? 1 : 0);
})();
