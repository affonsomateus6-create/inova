// Unitários das regras de boleto (node testes/unit_boleto.mjs)
import assert from 'node:assert/strict';
import * as B from '../src/boleto.js';
let n = 0; const t = (nome, f) => { try { f(); n++; console.log('  ✓ ' + nome); } catch (e) { console.error('  ✗ ' + nome + '\n    ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n    ')); process.exitCode = 1; } };

// Implementação independente (só para conferir) dos dígitos verificadores
const m10 = (s) => { let soma = 0; s.split('').reverse().forEach((c, i) => { let p = Number(c) * (i % 2 === 0 ? 2 : 1); if (p > 9) p -= 9; soma += p; }); return (10 - (soma % 10)) % 10; };
const m11 = (s) => { let soma = 0; s.split('').reverse().forEach((c, i) => { soma += Number(c) * (2 + (i % 8)); }); const dv = 11 - (soma % 11); return dv >= 10 || dv === 0 ? 1 : dv; };

const HOJE = '2026-11-24';
const dias = (iso, d) => new Date(Date.parse(iso + 'T12:00:00Z') + d * 86400000).toISOString().slice(0, 10);
const bar = (o) => B.montarBarrasBanco(o);

t('módulo 10: exemplos conhecidos do Itaú (campos 1, 2 e 3 do exemplo oficial)', () => {
  assert.equal(B.mod10('341917900'), 1); assert.equal(B.mod10('0104351004'), 7); assert.equal(B.mod10('9102015000'), 8);
});
t('módulo 10 e 11 batem com a implementação independente (500 sorteios)', () => {
  let seed = 7; const r = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff);
  for (let i = 0; i < 500; i++) { const s = String(r()).padStart(10, '0') + String(r()).padStart(10, '0'); assert.equal(B.mod10(s), m10(s)); assert.equal(B.mod11Banco(s), m11(s)); }
});
t('fator de vencimento: 1000 = 03/07/2000 (ciclo antigo) e a virada de 22/02/2025', () => {
  assert.equal(B.fatorParaData(1000, '2000-08-01'), '2000-07-03');
  assert.equal(B.fatorParaData(1000, '2025-03-01'), '2025-02-22');
  assert.equal(B.fatorParaData(1001, '2025-03-01'), '2025-02-23');
  assert.equal(B.fatorParaData(0, HOJE), null);
  assert.equal(B.fatorParaData(7000, '2018-01-01'), '2016-12-06', 'em 2018, 7000 é a data do ciclo antigo (conferido com datetime do Python)');
});
t('fator de vencimento: janela de 3.000 dias atrás / 5.500 à frente', () => {
  for (const d of [-2999, -400, -1, 0, 1, 30, 400, 5499]) { const venc = dias(HOJE, d); const f = B.dataParaFator(venc); assert.equal(B.fatorParaData(f, HOJE), venc, 'dia ' + d); }
});
t('boleto de banco: linha de 47 dígitos lida, com banco, valor e vencimento', () => {
  const venc = '2026-12-05'; const barras = bar({ banco: '341', fator: B.dataParaFator(venc), valor: 1234.56, livre: '1234567890123456789012345' });
  assert.equal(barras.length, 44);
  const linha = B.barrasBancoParaLinha(barras); assert.equal(linha.length, 47);
  const a = B.analisarBoleto(B.formatarLinha(linha), { ref: HOJE });
  assert.ok(a.ok, JSON.stringify(a)); assert.equal(a.tipo, 'banco'); assert.equal(a.barras, barras); assert.equal(a.banco, '341'); assert.equal(a.bancoNome, 'Itaú');
  assert.equal(a.valor, 1234.56); assert.equal(a.vencimento, venc); assert.equal(a.linha, linha);
});
t('mesmo boleto lido pelos 44 dígitos do código de barras dá o mesmo resultado', () => {
  const barras = bar({ banco: '237', fator: B.dataParaFator('2027-01-10'), valor: 99.9, livre: '5550001' });
  const a = B.analisarBoleto(barras.replace(/(\d{11})/g, '$1 '), { ref: HOJE }); const b = B.analisarBoleto(B.barrasBancoParaLinha(barras), { ref: HOJE });
  assert.ok(a.ok && b.ok); assert.deepEqual(a, b); assert.equal(a.bancoNome, 'Bradesco'); assert.equal(a.vencimento, '2027-01-10');
});
t('formatarLinha mostra no padrão impresso (47 e 48 dígitos)', () => {
  const l = B.barrasBancoParaLinha(bar({ valor: 10, fator: 1500 })); assert.match(B.formatarLinha(l), /^\d{5}\.\d{5} \d{5}\.\d{6} \d{5}\.\d{6} \d \d{14}$/);
  const c = B.barrasConvenioParaLinha(B.montarBarrasConvenio({ valor: 55.5 })); assert.match(B.formatarLinha(c), /^(\d{11}-\d ){3}\d{11}-\d$/);
});
t('dígito errado: avisa QUAL campo (1, 2 ou 3) ou o geral', () => {
  const l = B.barrasBancoParaLinha(bar({ valor: 50, fator: 1500, livre: '1111122222333334444455555' }));
  const troca = (s, i) => s.slice(0, i) + String((Number(s[i]) + 1) % 10) + s.slice(i + 1);
  assert.deepEqual(B.analisarBoleto(troca(l, 2)), { ok: false, erro: 'dv_campo', campo: 1 });
  assert.deepEqual(B.analisarBoleto(troca(l, 12)), { ok: false, erro: 'dv_campo', campo: 2 });
  assert.deepEqual(B.analisarBoleto(troca(l, 25)), { ok: false, erro: 'dv_campo', campo: 3 });
  assert.deepEqual(B.analisarBoleto(troca(l, 32)), { ok: false, erro: 'dv_geral' });
  assert.equal(B.analisarBoleto(troca(l, 40)).erro, 'dv_geral', 'valor/fator alterado quebra o DV geral');
  const barras = bar({ valor: 50, fator: 1500 }); assert.equal(B.analisarBoleto(troca(barras, 20)).erro, 'dv_geral');
});
t('tamanho errado, vazio e lixo', () => {
  assert.equal(B.analisarBoleto('').erro, 'vazio'); assert.equal(B.analisarBoleto('abc').erro, 'vazio');
  assert.deepEqual(B.analisarBoleto('1234567890'), { ok: false, erro: 'tamanho', tamanho: 10 });
  assert.equal(B.analisarBoleto('1'.repeat(45)).erro, 'tamanho'); assert.equal(B.analisarBoleto(null).erro, 'vazio');
  assert.equal(B.analisarBoleto('1'.repeat(48)).erro, 'convenio_prefixo');
});
t('sem vencimento (fator 0) e valor livre (zero) são lidos como nulos', () => {
  const a = B.analisarBoleto(bar({ valor: 0, fator: 0 }), { ref: HOJE }); assert.ok(a.ok); assert.equal(a.vencimento, null); assert.equal(a.valor, null);
});
t('boleto de convênio (água/luz): 48 dígitos, segmento, valor; módulo 10 e módulo 11', () => {
  for (const tv of ['6', '8']) {
    const barras = B.montarBarrasConvenio({ segmento: '3', tipoValor: tv, valor: 187.43, resto: '99887766554433221100' });
    assert.equal(barras.length, 44); assert.equal(barras[0], '8');
    const linha = B.barrasConvenioParaLinha(barras); assert.equal(linha.length, 48);
    const a = B.analisarBoleto(B.formatarLinha(linha)); assert.ok(a.ok, tv + JSON.stringify(a)); assert.equal(a.tipo, 'convenio'); assert.equal(a.segmentoNome, 'Energia elétrica e gás'); assert.equal(a.valor, 187.43); assert.equal(a.vencimento, null);
    assert.equal(B.analisarBoleto(barras).barras, barras);
    const ruim = linha.slice(0, 11) + String((Number(linha[11]) + 1) % 10) + linha.slice(12); assert.deepEqual(B.analisarBoleto(ruim), { ok: false, erro: 'dv_campo', campo: 1 });
  }
  const ref = B.analisarBoleto(B.barrasConvenioParaLinha(B.montarBarrasConvenio({ tipoValor: '7', valor: 12 }))); assert.ok(ref.ok); assert.equal(ref.valor, null); assert.equal(ref.valorReferencia, true);
});
t('criarBoleto: preenche valor/vencimento da leitura, aceita ajuste e recusa duplicado, valor zero e data inválida', () => {
  const a = B.analisarBoleto(bar({ banco: '001', fator: B.dataParaFator('2026-12-05'), valor: 300 }), { ref: HOJE });
  const r = B.criarBoleto(a, { descricao: ' Bebidas ', produtos: 'Coca-Cola 2L x 50' }, { uid: () => 'x1', hoje: HOJE, origem: 'camera' });
  assert.ok(r.ok); assert.equal(r.boleto.valor, 300); assert.equal(r.boleto.vencimento, '2026-12-05'); assert.equal(r.boleto.descricao, 'Bebidas'); assert.equal(r.boleto.origemLeitura, 'camera'); assert.equal(r.boleto.status, 'aberto');
  assert.equal(B.criarBoleto(a, {}, { lista: [r.boleto], uid: () => 'x2', hoje: HOJE }).erro, 'duplicado');
  assert.equal(B.criarBoleto(a, { valor: '0' }, { uid: () => 'x3' }).erro, 'valor'); assert.equal(B.criarBoleto(a, { vencimento: '31/12/2026' }, { uid: () => 'x3' }).erro, 'vencimento');
  assert.equal(B.criarBoleto(a, { vencimento: '' }, { uid: () => 'x3' }).boleto.vencimento, '', 'pode limpar a data');
  assert.equal(B.criarBoleto({ ok: false }, {}, {}).erro, 'leitura');
  const livre = B.analisarBoleto(bar({ valor: 0, fator: 1500 }), { ref: HOJE }); assert.equal(B.criarBoleto(livre, {}, { uid: () => 'y' }).erro, 'valor'); assert.equal(B.criarBoleto(livre, { valor: '45,90' }, { uid: () => 'y' }).boleto.valor, 45.9);
});
t('marcar como pago é idempotente; reabrir volta ao normal; editar não mexe em boleto pago', () => {
  const b0 = B.criarBoleto(B.analisarBoleto(bar({ fator: B.dataParaFator('2026-12-05'), valor: 100 }), { ref: HOJE }), {}, { uid: () => 'p', hoje: HOJE }).boleto;
  const p1 = B.marcarPago(b0, { data: '2026-12-01' }); assert.ok(p1.ok); assert.equal(p1.boleto.status, 'pago'); assert.equal(p1.boleto.valorPago, 100);
  const p2 = B.marcarPago(p1.boleto, { data: '2026-12-09', valor: 5 }); assert.ok(p2.jaPago); assert.equal(p2.boleto.pagoEm, '2026-12-01'); assert.equal(p2.boleto.valorPago, 100);
  assert.equal(B.marcarPago(b0, { data: 'ontem' }).erro, 'data'); assert.equal(B.marcarPago(b0, { data: '2026-12-01', hoje: HOJE }).erro, 'futuro'); assert.ok(B.marcarPago(b0, { data: HOJE, hoje: HOJE }).ok); assert.equal(B.marcarPago(b0, { hoje: HOJE }).boleto.pagoEm, HOJE); assert.equal(B.marcarPago(b0, { valor: 0 }).erro, 'valor');
  assert.equal(B.marcarPago(b0, { valor: '98,50' }).boleto.valorPago, 98.5);
  assert.equal(B.reabrirBoleto(p1.boleto).status, 'aberto'); assert.equal(B.reabrirBoleto(p1.boleto).pagoEm, '');
  const e = B.editarBoleto(p1.boleto, { valor: 7, vencimento: '2030-01-01', descricao: 'X' }); assert.ok(e.ok); assert.equal(e.boleto.valor, 100); assert.equal(e.boleto.vencimento, '2026-12-05'); assert.equal(e.boleto.descricao, 'X');
  assert.equal(B.editarBoleto(b0, { valor: 7, vencimento: '2030-01-01' }).boleto.valor, 7); assert.equal(B.editarBoleto(b0, { valor: -1 }).erro, 'valor');
});
const mk = (id, venc, valor, extra = {}) => ({ id, barras: id.padEnd(44, '0'), linha: '', tipo: 'banco', bancoNome: '', valor, vencimento: venc, descricao: id, fornecedorNome: '', produtos: '', obs: '', status: 'aberto', pagoEm: '', valorPago: 0, criadoEm: '2026-01-01', ...extra });
t('ordem: ano, mês e dia; sem data no fim; empate pelo maior valor; decrescente inverte só as datas', () => {
  const l = [mk('d', '2027-01-03', 10), mk('a', '2026-12-31', 10), mk('e', '', 10), mk('b', '2026-12-05', 10), mk('c', '2026-12-05', 99), mk('f', '2025-06-01', 10)];
  assert.deepEqual(B.ordenarBoletos(l).map((x) => x.id), ['f', 'c', 'b', 'a', 'd', 'e']);
  assert.deepEqual(B.ordenarBoletos(l, { decrescente: true }).map((x) => x.id), ['d', 'a', 'c', 'b', 'f', 'e']);
  assert.deepEqual(l.map((x) => x.id), ['d', 'a', 'e', 'b', 'c', 'f'], 'não altera a lista original');
});
t('agrupamento ano > mês > dia com totais (em aberto separado do total)', () => {
  const l = [mk('a', '2026-12-05', 100), mk('b', '2026-12-05', 50, { status: 'pago', pagoEm: '2026-12-01', valorPago: 50 }), mk('c', '2026-12-20', 30), mk('d', '2027-01-03', 70), mk('e', '', 5)];
  const g = B.agruparBoletos(l);
  assert.deepEqual(g.map((a) => a.ano), ['2026', '2027', 'sem']);
  assert.deepEqual(g[0].meses.map((m) => m.mes), ['12']); assert.deepEqual(g[0].meses[0].dias.map((d) => d.dia), ['05', '20']);
  assert.equal(g[0].total, 180); assert.equal(g[0].aberto, 130); assert.equal(g[0].meses[0].dias[0].qtd, 2); assert.equal(g[0].meses[0].dias[0].aberto, 100);
  assert.equal(g[2].meses[0].chave, 'sem'); assert.equal(g[2].meses[0].dias[0].itens[0].id, 'e');
  assert.deepEqual(B.agruparBoletos([]), []);
});
t('situação e resumo', () => {
  const l = [mk('v', '2026-11-20', 10), mk('h', '2026-11-24', 20), mk('s', '2026-11-30', 30), mk('f', '2027-02-01', 40), mk('n', '', 50), mk('p', '2026-11-01', 60, { status: 'pago', pagoEm: '2026-11-01', valorPago: 59 })];
  assert.deepEqual(l.map((b) => B.situacaoBoleto(b, HOJE)), ['vencido', 'hoje', 'em_breve', 'a_vencer', 'sem_data', 'pago']);
  const r = B.resumoBoletos(l, HOJE); assert.deepEqual(r, { abertos: 5, valorAberto: 150, vencidos: 1, valorVencido: 10, semana: 2, valorSemana: 50, pagos: 1, valorPago: 59 });
});
t('filtros e busca (descrição sem acento, fornecedor, produto, código e valor)', () => {
  const l = [mk('v', '2026-11-20', 10.5, { descricao: 'Distribuidora Açaí', produtos: 'Guaraná 2L', barras: '12345678901234567890123456789012345678901234' }), mk('p', '2026-11-01', 60, { status: 'pago', pagoEm: '2026-11-01', valorPago: 60, fornecedorNome: 'Ambev' }), mk('s', '2026-11-30', 30)];
  const ids = (o) => B.filtrarBoletos(l, { ...o, hoje: HOJE }).map((x) => x.id);
  assert.deepEqual(ids({ filtro: 'abertos' }), ['v', 's']); assert.deepEqual(ids({ filtro: 'pagos' }), ['p']); assert.deepEqual(ids({ filtro: 'vencidos' }), ['v']); assert.deepEqual(ids({ filtro: 'semana' }), ['s']);
  assert.deepEqual(ids({ busca: 'acai' }), ['v']); assert.deepEqual(ids({ busca: 'GUARANA' }), ['v']); assert.deepEqual(ids({ busca: 'ambev' }), ['p']);
  assert.deepEqual(ids({ busca: '10,5' }), ['v']); assert.deepEqual(ids({ busca: '3456 7890 12345' }), ['v'], 'acha pelo pedaço do código de barras'); assert.deepEqual(ids({ busca: '99999' }), []); assert.deepEqual(ids({ busca: 'nada' }), []);
});
t('boleto vira conta a pagar uma vez só (elo pela origem), exige vencimento e carrega o pago', () => {
  const b = mk('a', '2026-12-05', 100, { descricao: 'Bebidas', fornecedorNome: 'Ambev', produtos: 'Coca x50' });
  const r = B.boletoParaConta(b, { uid: () => 'c1', hoje: HOJE, contas: [] }); assert.ok(r.ok);
  assert.deepEqual({ nome: r.conta.nome, valor: r.conta.valor, v: r.conta.vencimento, cat: r.conta.categoria, o: r.conta.origem, forn: r.conta.fornecedorNome, st: r.conta.status, forma: r.conta.formaPagamento }, { nome: 'Boleto — Bebidas', valor: 100, v: '2026-12-05', cat: 'Mercadorias / Fornecedores', o: { tipo: 'boleto', id: 'a' }, forn: 'Ambev', st: 'ativo', forma: 'Boleto' });
  assert.equal(B.boletoParaConta(b, { uid: () => 'c2', hoje: HOJE, contas: [r.conta] }).erro, 'ja_lancado');
  assert.ok(B.boletoParaConta(b, { uid: () => 'c2', hoje: HOJE, contas: [{ ...r.conta, status: 'cancelado' }] }).ok, 'conta cancelada permite lançar de novo');
  assert.equal(B.boletoParaConta({ ...b, vencimento: '' }, { uid: () => 'c3', hoje: HOJE }).erro, 'vencimento');
  const pago = B.boletoParaConta({ ...b, status: 'pago', pagoEm: '2026-12-01', valorPago: 99 }, { uid: () => 'c4', hoje: HOJE }); assert.equal(pago.conta.pagoEm, '2026-12-01'); assert.equal(pago.conta.valorPago, 99);
});
t('baixar a conta ligada ao boleto pago: só se está aberta e ainda não paga', () => {
  const b = { ...mk('a', '2026-12-05', 100), status: 'pago', pagoEm: '2026-12-01', valorPago: 98.5 }; const conta = { id: 'c', status: 'ativo', pagoEm: '', valorPago: 0, historico: [] };
  const r = B.baixarContaDoBoleto(conta, b); assert.equal(r.pagoEm, '2026-12-01'); assert.equal(r.valorPago, 98.5); assert.equal(r.historico.length, 1);
  assert.equal(B.baixarContaDoBoleto({ ...conta, pagoEm: '2026-11-01' }, b), null); assert.equal(B.baixarContaDoBoleto({ ...conta, status: 'cancelado' }, b), null);
  assert.equal(B.baixarContaDoBoleto(conta, { ...b, status: 'aberto' }), null); assert.equal(B.baixarContaDoBoleto(null, b), null);
});
t('texto perigoso nos campos livres é limpo e limitado', () => {
  const a = B.analisarBoleto(bar({ fator: 1500, valor: 5 }), { ref: HOJE }); const b = B.criarBoleto(a, { descricao: 'a\u0000b\n' + 'x'.repeat(500), obs: 'y'.repeat(900) }, { uid: () => 'z' }).boleto;
  assert.equal(b.descricao.length, 120); assert.ok(!/[\u0000-\u001f]/.test(b.descricao)); assert.equal(b.obs.length, 300);
});
console.log(`\n${n} verificações de boleto OK`);
