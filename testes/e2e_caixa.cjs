// APP REAL + SUPABASE SIMULADO: aba CAIXA (no lugar do Simulador) — abrir o caixa com troco, extrato do turno (hora, descrição, saldo e uma coluna por forma
// de pagamento), adicionar dinheiro, retirar valores, ver o total, conferir Dinheiro/Pix/Cartão, contador de cédulas e moedas, fechar o caixa e histórico.
// REAL: o app inteiro num Chromium. SIMULADO: o servidor Supabase (regras das migrações). Os números do dia são plantados no "banco" como se fossem vendas já feitas.
const { chromium } = require('playwright'); const fs = require('fs');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_caixa.html'; const SAIDA = '/tmp/cb/e2e'; fs.mkdirSync(SAIDA, { recursive: true });
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor();
const btn = (p, n) => p.getByRole('button', { name: n, exact: true }); const tid = (p, id) => p.locator(`[data-testid="${id}"]`);
const brlTxt = (s) => String(s).replace(/\s/g, ' ');
const nav = async (p, id) => { await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(450); await p.locator(`[data-nav-id="${id}"]`).first().click(); await p.waitForTimeout(300); };
const irParaEntrar = async (p) => { await p.getByText('Entrar no INOVA').or(p.getByText('Crie sua conta agora')).first().waitFor(); };
async function cadastrar(p, email, senha) {
  await p.getByRole('button', { name: 'Cadastrar', exact: true }).click({ timeout: 2500 }).catch(() => {});
  await p.getByTestId('cad-nome').fill('Teste da Silva'); await p.getByTestId('auth-email').fill(email); await p.getByTestId('cad-senha').fill(senha); await p.getByTestId('cad-confirmar').fill(senha);
  await p.getByRole('button', { name: 'Criar conta', exact: true }).click(); await p.getByTestId('tela-acesso').waitFor(); await p.getByTestId('acesso-iniciar').click();
}
async function esperarApp(p) { await p.locator('.nav-scroll').or(p.getByText('Pular por enquanto')).first().waitFor({ timeout: 9000 }); if (!(await p.locator('.nav-scroll').count())) { await btn(p, 'Pular por enquanto').click(); await p.waitForSelector('.nav-scroll'); } }
const hojeUtc = () => new Date().toISOString().slice(0, 10);
const hm = () => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };

(async () => {
  servidor.configurar({ testeGratis: true });
  const browser = await chromium.launch(); const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: 420, height: 1100 } }); const p = await ctx.newPage(); p.setDefaultTimeout(8000);
  const erros = []; p.on('pageerror', (e) => { erros.push(e.message); if (process.env.DEBUG_E2E) console.log('PAGEERROR', e.message); });
  await p.exposeFunction('__sb', (op, q) => servidor.rpc(op, q)); await p.addInitScript(require('./auxiliar_conta_salva.cjs')); await p.goto('file://' + HTML);
  await irParaEntrar(p); await cadastrar(p, 'dono@teste.com', 'senhaA123'); await esperarApp(p); const uid = servidor.uidPorEmail('dono@teste.com');
  const caixasDb = () => servidor.linhas('caixas', uid).map((r) => ({ id: r.id, ...r.dados }));

  // ============ 1) o Simulador saiu e o Caixa entrou ============
  check(await p.locator('[data-nav-id="simulador"]').count() === 0, 'o menu NÃO tem mais o Simulador');
  check(await p.locator('[data-nav-id="caixa"]').count() >= 1, 'o menu tem a aba Caixa');
  await nav(p, 'caixa'); await tid(p, 'caixa').waitFor();
  check((await tid(p, 'caixa-status').getAttribute('data-aberto')) === '0' && await tid(p, 'caixa-fechado').count() === 1, 'sem caixa aberto: mostra "Nenhum caixa aberto" e o status Caixa fechado');
  check(await tid(p, 'caixa-total').isDisabled() && await tid(p, 'caixa-entrada').isDisabled() && await tid(p, 'caixa-retirada').isDisabled(), 'Ver total, Adicionar dinheiro e Retirar valores ficam desligados até abrir o caixa');
  check(await tid(p, 'caixa-abrir').count() === 1 && await tid(p, 'caixa-fechar').count() === 0, 'só existe o botão Abrir caixa (não o Fechar)');

  // ============ 2) abrir o caixa com o troco ============
  await tid(p, 'caixa-abrir').click(); await tid(p, 'abrir-valor').fill('abc'); await tid(p, 'abrir-confirmar').click(); await p.waitForTimeout(200);
  check(await tid(p, 'abrir-erro').count() === 1 && caixasDb().length === 0, 'troco inválido ("abc") é recusado com aviso e nada é gravado');
  await tid(p, 'abrir-valor').fill('100,00'); await tid(p, 'abrir-obs').fill('turno da manhã'); await tid(p, 'abrir-confirmar').click(); await p.waitForTimeout(1500);
  check((await tid(p, 'caixa-status').getAttribute('data-aberto')) === '1' && await tid(p, 'caixa-fechar').count() === 1 && await tid(p, 'caixa-abrir').count() === 0, 'caixa aberto: aparece Fechar caixa e some Abrir caixa');
  const c1 = caixasDb(); check(c1.length === 1 && c1[0].status === 'aberto' && c1[0].valorInicial === 100 && c1[0].obs === 'turno da manhã', 'o caixa foi gravado no banco (tabela caixas): aberto, troco R$ 100,00', JSON.stringify(c1));
  check(brlTxt(await tid(p, 'caixa-saldo').innerText()).includes('100,00') && await tid(p, 'caixa-linha-abertura').count() === 1, 'saldo do caixa = R$ 100,00 e a primeira linha do extrato é a abertura');

  // ============ 3) adicionar dinheiro e retirar valores ============
  await tid(p, 'caixa-entrada').click(); await tid(p, 'mov-valor').fill('0'); await tid(p, 'mov-salvar').click(); await p.waitForTimeout(200);
  check(await tid(p, 'mov-erro').count() === 1 && servidor.linhas('entradas_caixa', uid).length === 0, 'adicionar R$ 0 é recusado');
  await tid(p, 'mov-valor').fill('50'); await tid(p, 'mov-motivo-Reforço de caixa').click(); await tid(p, 'mov-salvar').click(); await p.waitForTimeout(1500);
  const ent = servidor.linhas('entradas_caixa', uid).map((r) => r.dados); check(ent.length === 1 && ent[0].valor === 50 && ent[0].motivo === 'Reforço de caixa', 'entrada de R$ 50,00 gravada (Reforço de caixa)');
  await tid(p, 'caixa-retirada').click(); await tid(p, 'mov-valor').fill('20,00'); await tid(p, 'mov-motivo-Lanche').click(); await tid(p, 'mov-salvar').click(); await p.waitForTimeout(1500);
  const ret = servidor.linhas('retiradas_pessoais', uid).map((r) => r.dados); check(ret.length === 1 && ret[0].valor === 20 && ret[0].motivo === 'Lanche', 'retirada de R$ 20,00 gravada (Lanche)');
  check(brlTxt(await tid(p, 'caixa-saldo').innerText()).includes('130,00') && await tid(p, 'caixa-linha-entrada').count() === 1 && await tid(p, 'caixa-linha-retirada').count() === 1, 'saldo agora R$ 130,00 (100 + 50 − 20) e o extrato mostra as duas linhas');

  // ============ 4) vendas do turno (plantadas como se já tivessem sido feitas) ============
  const T0 = servidor.S.tabelas; const agora = new Date().toISOString(); const put = (t, id, d) => T0[t].push({ user_id: uid, id, dados: { id, ...d }, criado_em: agora, atualizado_em: agora });
  const venda = (id, forma, total, extra = {}) => put('vendas', id, { clienteId: '', produtoId: 'px', produtoNome: 'Coca-Cola 2L', quantidade: 1, valorUnitario: total, valorTotal: total, desconto: 0, formaPagamento: forma, data: hojeUtc(), hora: hm(), ...extra });
  venda('s1', 'Dinheiro', 30); venda('s2', 'Pix', 45); venda('s3', 'Cartão', 60); venda('s4', 'Fiado', 25, { clienteId: 'cx1' });
  put('clientes', 'cx1', { nome: 'Maria Souza', telefone: '(11) 98765-4321' });
  put('pagamentos', 'pg1', { clienteId: 'cx1', valor: 10, formaPagamento: 'Dinheiro', observacao: 'parte da dívida', data: hojeUtc(), hora: hm() });
  await p.reload(); await p.locator('.nav-scroll').waitFor({ timeout: 9000 }); await nav(p, 'caixa'); await tid(p, 'caixa').waitFor(); await p.waitForTimeout(800);
  const v = async (id) => brlTxt(await tid(p, id).innerText());
  check((await v('caixa-total-saldo')).includes('170,00'), 'Total — Saldo do caixa = R$ 170,00 (100 + 50 − 20 + 30 de venda + 10 de fiado recebido em dinheiro)', await v('caixa-total-saldo'));
  check((await v('caixa-total-Dinheiro')).includes('70,00') && (await v('caixa-total-Pix')).includes('45,00') && (await v('caixa-total-Cartão')).includes('60,00') && (await v('caixa-total-Fiado')).includes('25,00'), 'colunas do total: Dinheiro 70,00 (30 de venda + 10 de fiado + 50 de entrada − 20 de retirada), Pix 45,00, Cartão 60,00, Fiado 25,00', [await v('caixa-total-Dinheiro'), await v('caixa-total-Pix'), await v('caixa-total-Cartão'), await v('caixa-total-Fiado')].join(' | '));
  check((await v('caixa-vendido')).includes('160,00'), 'vendido neste caixa = R$ 160,00 (4 vendas)', await v('caixa-vendido'));
  check(await tid(p, 'caixa-linha-venda').count() === 4 && await tid(p, 'caixa-linha-recebimento').count() === 1, 'extrato: 4 linhas de venda e 1 de recebimento de fiado');
  check((await tid(p, 'caixa-extrato').innerText()).includes('Maria Souza'), 'o extrato mostra o nome do cliente do fiado');
  check(await tid(p, 'caixa-extrato-cartoes').count() === 1 && await tid(p, 'caixa-extrato').locator('table').count() === 0, 'no celular o extrato vira cartões (cada linha com a hora, a descrição, o saldo e o valor em cada forma de pagamento)');
  { const lin = await tid(p, 'caixa-linha-venda').first().innerText(); check(/Dinheiro|Pix|Cartão|Fiado/.test(lin) && /R\$/.test(lin), 'cada cartão mostra o valor na forma de pagamento'); }
  await p.setViewportSize({ width: 1000, height: 1100 }); await p.waitForTimeout(400);
  const cab = await tid(p, 'caixa-extrato').locator('thead th').allInnerTexts(); check(JSON.stringify(cab.map((x) => x.trim())) === JSON.stringify(['Hora', 'Descrição', 'Saldo do caixa', 'Dinheiro', 'Pix', 'Cartão', 'Fiado']), 'cabeçalho do extrato: Hora, Descrição, Saldo do caixa, Dinheiro, Pix, Cartão, Fiado', JSON.stringify(cab));
  await p.setViewportSize({ width: 420, height: 1100 }); await p.waitForTimeout(400);
  const larg = await p.evaluate(() => document.documentElement.scrollWidth); check(larg <= 421, 'no celular a página não rola para o lado (a tabela rola dentro do próprio cartão)', 'largura ' + larg);

  // ============ 5) ver total ============
  await tid(p, 'caixa-total').click(); await tid(p, 'total-modal').waitFor();
  check((await v('tt-saldo')).includes('170,00') && (await v('tt-abertura')).includes('100,00') && (await v('tt-entradas')).includes('50,00') && (await v('tt-retiradas')).includes('20,00'), 'Ver total: troco 100, entradas 50, retiradas 20 e "deve ter na gaveta" 170');
  check((await v('tt-pix')).includes('45,00') && (await v('tt-cartao')).includes('60,00') && (await v('tt-vendido')).includes('160,00') && (await v('tt-fiado')).includes('25,00'), 'Ver total: Pix 45, Cartão 60, vendido 160 e fiado 25');
  await p.locator('.inova-modal-fundo').last().click({ position: { x: 3, y: 3 } }); await p.waitForTimeout(250);

  // ============ 6) conferir meios de pagamento ============
  await p.getByRole('tab', { name: 'Conferir pagamento', exact: true }).click(); await tid(p, 'caixa-conferir').waitFor();
  check((await v('conf-esperado-Dinheiro')).includes('170,00') && (await v('conf-esperado-Pix')).includes('45,00') && (await v('conf-esperado-Cartão')).includes('60,00'), 'esperado: Dinheiro 170, Pix 45, Cartão 60');
  await tid(p, 'conf-valor-Dinheiro').fill('170'); await tid(p, 'conf-valor-Pix').fill('40'); await p.waitForTimeout(200);
  check((await tid(p, 'conf-situacao-Dinheiro').getAttribute('data-situacao')) === 'ok' && (await tid(p, 'conf-situacao-Pix').getAttribute('data-situacao')) === 'falta' && (await v('conf-situacao-Pix')).includes('5,00'), 'Dinheiro 170 = bateu; Pix 40 = faltam R$ 5,00');
  check((await tid(p, 'conf-situacao-Cartão').getAttribute('data-situacao')) === 'pendente', 'Cartão em branco: fica "não conferido" (não vira falta)', await tid(p, 'conf-situacao-Cartão').getAttribute('data-situacao'));
  await tid(p, 'conf-valor-Pix').fill('50'); await p.waitForTimeout(200); check((await tid(p, 'conf-situacao-Pix').getAttribute('data-situacao')) === 'sobra', 'Pix 50 = sobram R$ 5,00');
  await tid(p, 'conf-valor-Pix').fill('abc'); await p.waitForTimeout(200); check((await tid(p, 'conf-situacao-Pix').getAttribute('data-situacao')) === 'invalido', 'texto no lugar do valor = "valor inválido"');
  await tid(p, 'conf-valor-Pix').fill('45'); await tid(p, 'conf-valor-Cartão').fill('60');

  // ============ 7) contador de dinheiro ============
  await p.getByRole('tab', { name: 'Contador de dinheiro', exact: true }).click(); await tid(p, 'caixa-contador').waitFor();
  await tid(p, 'cont-mais-100').click(); await tid(p, 'cont-qtd-50').fill('1'); await tid(p, 'cont-mais-20').click(); await tid(p, 'cont-mais-20').click(); await tid(p, 'cont-qtd-0.5').fill('2'); await p.waitForTimeout(200);
  check((await v('cont-total')).includes('191,00'), 'contador: 1×R$100 + 1×R$50 + 2×R$20 + 2×R$0,50 = R$ 191,00', await v('cont-total'));
  await tid(p, 'cont-menos-20').click(); await p.waitForTimeout(150); check((await v('cont-total')).includes('171,00'), 'o botão − tira uma cédula de R$ 20 (191 → 171)', await v('cont-total'));
  await tid(p, 'cont-zerar').click(); await p.waitForTimeout(150); check((await v('cont-total')).includes('0,00'), 'Zerar limpa o contador');
  await tid(p, 'cont-mais-100').click(); await tid(p, 'cont-qtd-50').fill('1'); await tid(p, 'cont-qtd-20').fill('1'); await p.waitForTimeout(150);
  check((await v('cont-total')).includes('170,00'), 'contador: R$100 + R$50 + R$20 = R$ 170,00', await v('cont-total'));
  await tid(p, 'cont-usar').click(); await p.waitForTimeout(400);
  check(await tid(p, 'fechar-contado-Dinheiro').inputValue() === '170', 'Usar no fechamento: abre o fechamento com o Dinheiro já preenchido (170)', await tid(p, 'fechar-contado-Dinheiro').inputValue());
  check((await tid(p, 'fechar-situacao-Dinheiro').getAttribute('data-situacao')) === 'ok', 'e já mostra que o dinheiro bateu');

  // ============ 8) fechar o caixa ============
  await tid(p, 'fechar-contado-Pix').fill('44'); await tid(p, 'fechar-contado-Cartão').fill('60'); await tid(p, 'fechar-obs').fill('faltou 1 real no Pix'); await p.waitForTimeout(200);
  check((await tid(p, 'fechar-situacao-Pix').getAttribute('data-situacao')) === 'falta', 'no fechamento o Pix 44 aparece como falta');
  await tid(p, 'fechar-confirmar').click(); await p.waitForTimeout(1500);
  const c2 = caixasDb(); check(c2.length === 1 && c2[0].status === 'fechado' && c2[0].esperado.Dinheiro === 170 && c2[0].contado.Pix === 44 && c2[0].diferenca.Pix === -1 && c2[0].diferenca.Dinheiro === 0 && c2[0].resumo.totalVendido === 160, 'caixa fechado e gravado: esperado, contado, diferença (Pix −1,00) e resumo (vendido 160)', JSON.stringify(c2));
  check((await tid(p, 'caixa-status').getAttribute('data-aberto')) === '0', 'depois de fechar o status volta para Caixa fechado');
  await tid(p, `caixa-ant-detalhe-${c2[0].id}`).waitFor(); check((await tid(p, 'caixa-selo').first().getAttribute('data-situacao')) === 'falta', 'Caixas anteriores: o caixa recém-fechado já aparece aberto, com selo "Faltou"');
  check(servidor.linhas('vendas', uid).length === 4 && servidor.linhas('pagamentos', uid).length === 1, 'fechar o caixa NÃO apaga nem altera vendas e pagamentos');

  // ============ 9) o próximo caixa começa do zero ============
  await p.getByRole('tab', { name: 'Caixa atual', exact: true }).click(); await tid(p, 'caixa-fechado').waitFor();
  check((await tid(p, 'caixa-ultimo').innerText()).includes('160,00'), 'tela do caixa fechado lembra o último caixa (vendeu R$ 160,00)');
  await tid(p, 'caixa-abrir-2').click(); await tid(p, 'abrir-valor').fill('80'); await tid(p, 'abrir-confirmar').click(); await p.waitForTimeout(1500);
  check(brlTxt(await tid(p, 'caixa-saldo').innerText()).includes('80,00') && (await v('caixa-vendido')).includes('0,00') && await tid(p, 'caixa-sem-movimento').count() === 1, 'novo caixa: saldo R$ 80,00, vendido R$ 0,00 e sem movimento (o turno anterior não entra)');
  check(caixasDb().length === 2 && caixasDb().filter((c) => c.status === 'aberto').length === 1, 'agora há 2 caixas no banco: 1 fechado e 1 aberto');

  // ============ 10) sem erros de JavaScript ============
  check(erros.length === 0, 'nenhum erro de JavaScript durante o teste', JSON.stringify(erros.slice(0, 3)));
  await p.screenshot({ path: SAIDA + '/caixa.png' });
  await browser.close(); console.log(`\n${ok} OK, ${falhas} falha(s)`); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error('FALHA', e); process.exit(1); });
