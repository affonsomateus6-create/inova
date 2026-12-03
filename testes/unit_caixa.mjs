// Regras do CAIXA (abrir, extrato do turno, conferir, fechar, contador). Contas feitas à mão, sem tela.
import * as C from '../src/caixaLogica.js';
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
let n = 0; const uid = () => 'id' + (++n);
const BRT = 180;   // Brasil: UTC−3

// ---- datas: venda às 22h30 do dia 2 (Brasil) é gravada com data do dia 3 (UTC)
check(C.dataLocalDeRegistroUtc('2026-12-03', '22:30', BRT) === '2026-12-02', 'venda das 22h30 (data UTC do dia seguinte) volta para o dia local');
check(C.dataLocalDeRegistroUtc('2026-12-02', '20:59', BRT) === '2026-12-02' && C.dataLocalDeRegistroUtc('2026-12-03', '21:00', BRT) === '2026-12-02', 'até 20h59 a data é a mesma; a partir das 21h volta um dia');
check(C.dataLocalDeRegistroUtc('2026-12-02', '10:00', 0) === '2026-12-02' && C.dataLocalDeRegistroUtc('2026-12-02', '00:30', -540) === '2026-12-03', 'fuso 0 não muda; leste (Japão) avança um dia na madrugada');
check(C.somaDias('2026-12-01', -1) === '2026-11-30' && C.somaDias('2026-02-28', 1) === '2026-03-01', 'somaDias vira mês e ano');

// ---- abrir
const ag0 = { data: '2026-12-02', hora: '08:00' };
check(C.abrirCaixa({ valorInicial: -1 }, { caixas: [], uid, agora: ag0 }).erro === 'valor' && C.abrirCaixa({ valorInicial: 'abc' }, { caixas: [], uid, agora: ag0 }).erro === 'valor', 'abrir: valor negativo ou texto é recusado');
check(C.abrirCaixa({ valorInicial: 1e12 }, { caixas: [], uid, agora: ag0 }).erro === 'valor_alto', 'abrir: valor absurdo é recusado');
const ab = C.abrirCaixa({ valorInicial: '100,50', obs: '  troco  do   dia ' }, { caixas: [], uid, agora: ag0 });
check(ab.ok && ab.caixa.valorInicial === 100.5 && ab.caixa.status === 'aberto' && ab.caixa.obs === 'troco do dia', 'abrir: aceita vírgula, limpa espaços e grava o troco inicial');
check(C.abrirCaixa({ valorInicial: 0 }, { caixas: [], uid, agora: ag0 }).ok, 'abrir com troco zero é permitido');
check(C.abrirCaixa({ valorInicial: 10 }, { caixas: [ab.caixa], uid, agora: ag0 }).erro === 'ja_aberto', 'não abre dois caixas ao mesmo tempo');
check(C.caixaAberto([ab.caixa]).id === ab.caixa.id && C.caixaAberto([{ ...ab.caixa, status: 'fechado' }]) === null, 'caixaAberto acha o aberto e ignora os fechados');

// ---- extrato: dados de exemplo (horas locais; vendas com data UTC como o app grava)
const clients = [{ id: 'c1', nome: 'Maria Souza' }, { id: 'c2', nome: 'João Pereira' }];
const products = [{ id: 'p1', nome: 'Coca-Cola 2L' }, { id: 'p2', nome: 'Arroz 5kg' }];
const sales = [
  { id: 'a', operacaoId: 'op1', produtoId: 'p1', quantidade: 2, valorTotal: 19, formaPagamento: 'Dinheiro', data: '2026-12-02', hora: '09:10', clienteId: '' },
  { id: 'b1', operacaoId: 'op2', produtoId: 'p1', quantidade: 1, valorTotal: 9.5, formaPagamento: 'Pix', data: '2026-12-02', hora: '10:00', clienteId: 'c1' },
  { id: 'b2', operacaoId: 'op2', produtoId: 'p2', quantidade: 1, valorTotal: 29.9, formaPagamento: 'Pix', data: '2026-12-02', hora: '10:00', clienteId: 'c1' },
  { id: 'c', produtoId: 'p2', quantidade: 2, valorTotal: 59.8, formaPagamento: 'Cartão (maquininha)', data: '2026-12-02', hora: '11:30' },
  { id: 'd', produtoId: 'p1', quantidade: 4, valorTotal: 38, formaPagamento: 'Fiado', data: '2026-12-02', hora: '12:00', clienteId: 'c2' },
  { id: 'e', produtoId: 'p1', quantidade: 5, valorTotal: 50, formaPagamento: 'Misto', pagamentos: [{ forma: 'Pix', valor: 30 }, { forma: 'Dinheiro', valor: 20 }], data: '2026-12-02', hora: '13:00' },
  { id: 'antes', produtoId: 'p1', quantidade: 1, valorTotal: 999, formaPagamento: 'Dinheiro', data: '2026-12-02', hora: '07:59' },   // ANTES da abertura
  { id: 'noite', produtoId: 'p1', quantidade: 1, valorTotal: 12, formaPagamento: 'Dinheiro', data: '2026-12-03', hora: '22:30' },   // 22h30 do dia 3 (data UTC do dia 4)
].map((s) => (s.id === 'noite' ? { ...s, data: '2026-12-04' } : s));
const payments = [{ id: 'g', clienteId: 'c2', valor: 15, formaPagamento: 'Dinheiro', data: '2026-12-02', hora: '14:00', observacao: 'parcial' }, { id: 'h', clienteId: 'c1', valor: 5, formaPagamento: 'Pix', data: '2026-12-02', hora: '14:05' }];
const entradas = [{ id: 'i', valor: 50, data: '2026-12-02', hora: '09:00', motivo: 'Troco' }];
const retiradas = [{ id: 'j', valor: 30, data: '2026-12-02', hora: '15:00', motivo: 'Lanche' }];
const dados = { sales, payments, entradas, retiradas, clients, products };
const cx = ab.caixa;   // aberto 08:00 com R$ 100,50
const fechadoDia2 = { ...cx, status: 'fechado', fechadoData: '2026-12-02', fechadoHora: '18:00' };   // turno do dia 2, até as 18h
const T = C.montarExtrato(fechadoDia2, dados, { offsetMin: BRT }).totais;
check(T.nVendas === 5 && T.nRecebimentos === 2, 'extrato: 5 vendas (carrinho de 2 produtos conta uma) e 2 recebimentos; a venda das 07:59 fica de fora', JSON.stringify([T.nVendas, T.nRecebimentos]));
check(T.vendasPorForma.Dinheiro === 39 && T.vendasPorForma.Pix === 69.4 && T.vendasPorForma['Cartão'] === 59.8 && T.vendasPorForma.Fiado === 38, 'vendas por forma: dinheiro 19+20, Pix 39,40+30, cartão (maquininha) 59,80, fiado 38 (venda mista dividida)', JSON.stringify(T.vendasPorForma));
check(T.totalVendido === 206.2 && T.fiadoGerado === 38, 'total vendido = 19+39,4+59,8+38+50 = 206,20', String(T.totalVendido));
check(T.recebimentosEmDinheiro === 15 && T.entradas === 50 && T.retiradas === 30 && T.vendasEmDinheiro === 39, 'recebimento em dinheiro 15, entrada 50, retirada 30');
// saldo do dinheiro = 100,50 + 39 + 15 + 50 − 30 = 174,50
check(T.saldoDinheiro === 174.5, 'saldo do caixa em dinheiro bate à mão: 100,50 + 39 + 15 + 50 − 30', String(T.saldoDinheiro));
check(T.esperado.Pix === 74.4 && T.esperado['Cartão'] === 59.8, 'esperado Pix = vendas 69,40 + recebimento 5; cartão 59,80', JSON.stringify(T.esperado));
// caixa ainda ABERTO (sem fechamento): a venda das 22h30 do dia 3 (gravada com data UTC do dia 4) também entra
const aberto = C.montarExtrato(cx, dados, { offsetMin: BRT }).totais;
check(aberto.saldoDinheiro === 186.5 && aberto.nVendas === 6, 'sem fechamento, a venda das 22h30 (dia 3) também entra: 174,50 + 12 = 186,50', String(aberto.saldoDinheiro));
const t2 = C.montarExtrato(fechadoDia2, dados, { offsetMin: BRT }).totais;
check(t2.saldoDinheiro === 174.5 && t2.nVendas === 5, 'caixa fechado às 18h: não inclui nada que veio depois (a venda da noite do dia 3)', String(t2.saldoDinheiro));
// ordem e saldo corrido
const ln = C.montarExtrato(fechadoDia2, dados, { offsetMin: BRT }).linhas;
check(ln[0].hora >= ln[ln.length - 2].hora && ln[ln.length - 1].tipo === 'abertura' && ln[ln.length - 1].saldo === 100.5, 'linhas: mais nova primeiro; a abertura é a última e mostra o troco inicial');
const venda2 = ln.find((l) => l.id === 'v:op2');
check(venda2 && venda2.cliente === 'Maria Souza' && venda2.itens.length === 2 && venda2.valores.Pix === 39.4, 'venda com 2 produtos: uma linha, cliente e itens');
const ret = ln.find((l) => l.tipo === 'retirada'); check(ret && ret.valores.Dinheiro === -30 && ret.saldo === 174.5, 'retirada aparece negativa em Dinheiro e o saldo desce');
const saldos = ln.slice().reverse().map((l) => l.saldo); check(saldos.every((s, i) => i === 0 || Number.isFinite(s)), 'todo saldo é número');
const fiadoLn = ln.find((l) => l.id === 'v:d'); check(fiadoLn && fiadoLn.valores.Fiado === 38 && fiadoLn.valores.Dinheiro === 0, 'venda fiado vai só na coluna Fiado e não mexe no dinheiro');

// ---- conferir
let conf = C.conferirMeios({ Dinheiro: 174.5, Pix: 74.4, 'Cartão': 59.8 }, { Dinheiro: '170,50', Pix: '74.40', 'Cartão': '' });
check(conf.Dinheiro.situacao === 'falta' && conf.Dinheiro.diferenca === -4 && conf.Pix.situacao === 'ok' && conf['Cartão'].situacao === 'pendente', 'conferir: falta de R$ 4, Pix ok, cartão ainda não conferido');
check(C.conferirMeios({ Dinheiro: 10, Pix: 0, 'Cartão': 0 }, { Dinheiro: 12.5 }).Dinheiro.situacao === 'sobra' && C.conferirMeios({ Dinheiro: 10, Pix: 0, 'Cartão': 0 }, { Dinheiro: 'x' }).Dinheiro.situacao === 'invalido', 'conferir: sobra e valor inválido');
check(C.conferirMeios({ Dinheiro: 0.1 + 0.2, Pix: 0, 'Cartão': 0 }, { Dinheiro: 0.3 }).Dinheiro.situacao === 'ok', 'conferir: 0,10 + 0,20 = 0,30 (sem erro de centavo)');

// ---- fechar
const f1 = C.fecharCaixa(cx, { contado: { Dinheiro: '174,50', Pix: 74.4, 'Cartão': 59.8 }, obs: 'tudo certo' }, dados, { agora: { data: '2026-12-02', hora: '18:00' }, offsetMin: BRT });
check(f1.ok && f1.caixa.status === 'fechado' && f1.caixa.fechadoHora === '18:00' && C.situacaoDoCaixa(f1.caixa) === 'ok', 'fechar: bateu tudo → situação "ok"');
check(f1.caixa.esperado.Dinheiro === 174.5 && f1.caixa.resumo.totalVendido === 206.2 && f1.caixa.resumo.nVendas === 5 && f1.caixa.obsFechamento === 'tudo certo', 'fechar: guarda esperado e resumo como foto');
const f2 = C.fecharCaixa(cx, { contado: { Dinheiro: 170 } }, dados, { agora: { data: '2026-12-02', hora: '18:00' }, offsetMin: BRT });
check(f2.ok && f2.caixa.diferenca.Dinheiro === -4.5 && f2.caixa.diferenca.Pix === null && C.situacaoDoCaixa(f2.caixa) === 'falta', 'fechar contando só o dinheiro: falta de R$ 4,50, o resto fica sem conferência');
check(C.situacaoDoCaixa(C.fecharCaixa(cx, {}, dados, { agora: { data: '2026-12-02', hora: '18:00' }, offsetMin: BRT }).caixa) === 'sem_conferencia', 'fechar sem contar nada: "sem conferência"');
check(C.situacaoDoCaixa({ diferenca: { Dinheiro: 5, Pix: -2, 'Cartão': null } }) === 'misto' && C.situacaoDoCaixa({ diferenca: { Dinheiro: 5, Pix: 0, 'Cartão': null } }) === 'sobra', 'situação: misto e sobra');
check(C.fecharCaixa(cx, { contado: { Dinheiro: -3 } }, dados).erro === 'valor' && C.fecharCaixa(f1.caixa, {}, dados).erro === 'nao_aberto' && C.fecharCaixa(cx, {}, dados, { agora: { data: '2026-12-01', hora: '10:00' } }).erro === 'hora', 'fechar: recusa valor negativo, caixa já fechado e hora anterior à abertura');
// a foto não muda se a venda for alterada depois
const depois = C.montarExtrato(f1.caixa, { ...dados, sales: [] }, { offsetMin: BRT }).totais;
check(f1.caixa.esperado.Dinheiro === 174.5 && depois.saldoDinheiro !== 174.5, 'o caixa fechado guarda a foto: apagar vendas depois não altera o histórico');
const lista = C.caixasAnteriores([cx, f1.caixa, { ...f2.caixa, id: 'z', fechadoHora: '19:00' }]); check(lista.length === 2 && lista[0].id === 'z', 'caixas anteriores: só os fechados, o mais recente primeiro');

// ---- nada conta em dois caixas (o relógio marca só o minuto)
{ const um = { ...cx, id: 'um', status: 'fechado', fechadoData: '2026-12-02', fechadoHora: '14:00' };
  const dois = { id: 'dois', status: 'aberto', abertoData: '2026-12-02', abertoHora: '14:00', valorInicial: 10 };   // reabriu no MESMO minuto em que fechou
  const ex = (c, outros) => C.montarExtrato(c, dados, { offsetMin: BRT, caixas: outros });
  const sem = ex(dois, []).totais.nRecebimentos, com = ex(dois, [um]).totais.nRecebimentos;
  check(ex(um, [dois]).totais.nRecebimentos === ex(um, []).totais.nRecebimentos, 'o caixa que fechou às 14:00 continua com o que aconteceu às 14:00');
  check(sem === 2 && com === 1, 'o recebimento das 14:00 não conta de novo no caixa reaberto no mesmo minuto (o das 14:05 continua)');
  check(ex(dois, [um]).totais.saldoDinheiro === C.montarExtrato(dois, { ...dados, payments: [] }, { offsetMin: BRT }).totais.saldoDinheiro, 'o saldo do caixa reaberto não inclui o dinheiro já contado no anterior');
  check(C.fecharCaixa(dois, {}, dados, { agora: { data: '2026-12-02', hora: '18:00' }, offsetMin: BRT, caixas: [um] }).caixa.resumo.nRecebimentos === 1, 'ao fechar o caixa reaberto o resumo também não repete o que já era do anterior'); }

// ---- contador de dinheiro
check(C.totalContador({ 100: 2, 50: 1, 20: 3, 5: 1, 0.5: 3, 0.1: 1, 0.05: 1 }) === 316.65, 'contador: 2×100 + 50 + 3×20 + 5 + 3×0,50 + 0,10 + 0,05 = 316,65', String(C.totalContador({ 100: 2, 50: 1, 20: 3, 5: 1, 0.5: 3, 0.1: 1, 0.05: 1 })));
check(C.totalContador({ 10: -3, 5: 'x', 2: 1.9 }) === 2 && C.totalContador({}) === 0 && C.totalContador(null) === 0, 'contador: quantidade negativa, texto e fração são tratados');
check(C.rotuloDenominacao(200) === 'R$ 200' && C.rotuloDenominacao(0.5) === 'R$ 0,50' && C.rotuloDenominacao(0.05) === 'R$ 0,05', 'rótulos das cédulas e moedas');
console.log(`\n${ok} OK, ${falhas} falhas`); process.exit(falhas ? 1 : 0);
