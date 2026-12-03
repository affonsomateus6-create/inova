// =====================================================================================================================
// CAIXA (abrir, conferir e fechar o caixa do dia). Regras SEM tela: funções puras que recebem dados e devolvem dados novos.
// O caixa é um "turno": começa quando a pessoa abre (com o troco inicial) e termina quando fecha. Tudo o que aconteceu entre
// a abertura e o fechamento (vendas, recebimentos de fiado, dinheiro colocado, retiradas) aparece no extrato do turno.
// Nada aqui altera vendas, estoque, fiado ou financeiro: o caixa só LÊ esses registros. Ao FECHAR, o resultado é gravado
// como foto (esperado x contado), então mexer em vendas depois não muda o histórico de caixas anteriores.
// =====================================================================================================================
import { partesPagamento, chaveVenda } from './gestaoLoja.js';

export const COLUNAS = ['Dinheiro', 'Pix', 'Cartão', 'Fiado'];   // colunas do extrato
export const CONFERIR = ['Dinheiro', 'Pix', 'Cartão'];          // o que se confere no fechamento (fiado não é dinheiro que entrou)
export const DENOMINACOES = [200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.25, 0.1, 0.05];   // cédulas e moedas do real
const cts = (n) => Math.round((Number(n) || 0) * 100);
const rs = (c) => Math.round(c) / 100;
const p2 = (n) => String(n).padStart(2, '0');
const LIMITE_C = 100000000 * 100;   // R$ 100 milhões: só para barrar digitação absurda
// Lê o que a pessoa digitou ("100", "100,50", "1.234,56", 12.5) em CENTAVOS. Vazio = 0. Texto que não é número = NaN (nunca vira zero calado).
export function lerCentavos(v) {
  if (v === null || v === undefined) return 0;
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 100) : NaN;
  let t = String(v).trim().replace(/^R\$\s*/i, ''); if (t === '') return 0;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  return /^\d+(\.\d{0,2})?$|^\.\d{1,2}$/.test(t) ? Math.round(Number(t) * 100) : NaN;
}

// ---------------------------------------------------------------- datas e horas
export function agoraLocal(d = new Date()) { return { data: `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`, hora: `${p2(d.getHours())}:${p2(d.getMinutes())}` }; }
export function somaDias(iso, n) { const [a, m, d] = iso.split('-').map(Number); const x = new Date(Date.UTC(a, m - 1, d + n)); return `${x.getUTCFullYear()}-${p2(x.getUTCMonth() + 1)}-${p2(x.getUTCDate())}`; }
export const momento = (data, hora) => `${data} ${hora && /^\d{2}:\d{2}$/.test(hora) ? hora : '00:00'}`;
// Vendas e pagamentos de dívida gravam a DATA em UTC e a HORA no relógio do aparelho. No Brasil (UTC−3), uma venda às 22h30 do dia 2
// fica com data do dia 3. Aqui voltamos para a data local, para o caixa não confundir "hoje" com "amanhã" depois das 21h.
// `offsetMin` = minutos entre UTC e o relógio local (Date#getTimezoneOffset: Brasil = 180).
export function dataLocalDeRegistroUtc(data, hora, offsetMin = new Date().getTimezoneOffset()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(data || '')) || !/^\d{2}:\d{2}$/.test(String(hora || ''))) return data;
  const utcMin = Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5)) + offsetMin;
  if (utcMin >= 1440) return somaDias(data, -1);
  if (utcMin < 0) return somaDias(data, 1);
  return data;
}

// ---------------------------------------------------------------- formas de pagamento
export function colunaDaForma(f) {
  const s = String(f || '');
  if (s === 'Dinheiro') return 'Dinheiro'; if (s === 'Pix') return 'Pix'; if (s === 'Fiado') return 'Fiado';
  if (s.startsWith('Cartão')) return 'Cartão';   // "Cartão" e "Cartão (maquininha)"
  return null;
}
const zeros = () => ({ Dinheiro: 0, Pix: 0, 'Cartão': 0, Fiado: 0 });

// ---------------------------------------------------------------- abrir
export const caixaAberto = (caixas) => (caixas || []).filter((c) => c && c.status === 'aberto').sort((a, b) => momento(b.abertoData, b.abertoHora).localeCompare(momento(a.abertoData, a.abertoHora)))[0] || null;
export function validarValorCaixa(v, { permiteZero = true } = {}) {
  const c = lerCentavos(v);
  if (!Number.isFinite(c) || c < 0) return 'valor'; if (!permiteZero && c === 0) return 'valor'; if (c > LIMITE_C) return 'valor_alto'; return '';
}
export function abrirCaixa({ valorInicial = 0, obs = '', quem = '' } = {}, { caixas = [], uid, agora = agoraLocal() } = {}) {
  if (caixaAberto(caixas)) return { ok: false, erro: 'ja_aberto' };
  const erro = validarValorCaixa(valorInicial); if (erro) return { ok: false, erro };
  return { ok: true, caixa: { id: uid(), status: 'aberto', abertoData: agora.data, abertoHora: agora.hora, valorInicial: rs(lerCentavos(valorInicial)), obs: String(obs || '').replace(/\s+/g, ' ').trim().slice(0, 140), quem: String(quem || '').slice(0, 80) } };
}

// ---------------------------------------------------------------- extrato do turno
// Devolve { linhas (mais nova primeiro), totais }. Cada linha: { id, tipo, data, hora, cliente, itens, motivo, obs, valores, saldo }.
//   tipo: 'abertura' | 'venda' | 'recebimento' | 'entrada' | 'retirada'
//   valores: o que a linha põe em cada coluna (Dinheiro vira negativo na retirada). `saldo` = dinheiro que deveria estar na gaveta DEPOIS dela.
export function montarExtrato(caixa, { sales = [], payments = [], entradas = [], retiradas = [], clients = [], products = [] } = {}, { offsetMin, caixas = [] } = {}) {
  const ini = momento(caixa.abertoData, caixa.abertoHora); const fim = caixa.status === 'fechado' ? momento(caixa.fechadoData, caixa.fechadoHora) : null;
  // O relógio do app marca só o MINUTO: o que aconteceu no minuto em que o caixa anterior foi fechado fica com o caixa anterior (nada conta em dois caixas).
  const antes = (caixas || []).filter((o) => o && o.id !== caixa.id && o.status === 'fechado' && momento(o.fechadoData, o.fechadoHora) <= ini).map((o) => [momento(o.abertoData, o.abertoHora), momento(o.fechadoData, o.fechadoHora)]);
  const dentro = (m) => m >= ini && (!fim || m <= fim) && !antes.some(([a, f]) => m >= a && m <= f);
  const nomeCli = (id) => { const c = (clients || []).find((x) => x.id === id); return c ? String(c.nome || '') : ''; };
  const nomeProd = (id, fallback) => { const p = (products || []).find((x) => x.id === id); return p ? String(p.nome || '') : String(fallback || ''); };
  const brutas = [];
  // vendas: uma linha por venda (carrinho com vários produtos = uma linha só)
  const grupos = new Map();
  for (const s of sales || []) { const k = chaveVenda(s); if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(s); }
  for (const [k, linhas] of grupos) {
    const primeira = linhas.reduce((a, b) => ((a.data || '') + (a.hora || '') <= (b.data || '') + (b.hora || '') ? a : b));
    const hora = primeira.hora || ''; const data = dataLocalDeRegistroUtc(primeira.data, hora, offsetMin);
    const v = zeros(); let total = 0;
    for (const l of linhas) { total += cts(l.valorTotal); for (const pt of partesPagamento(l)) { const col = colunaDaForma(pt.forma); if (col) v[col] += cts(pt.valor); } }
    const clienteId = (linhas.find((l) => l.clienteId) || {}).clienteId || '';
    brutas.push({ id: 'v:' + k, tipo: 'venda', data, hora, cliente: nomeCli(clienteId), itens: linhas.map((l) => ({ nome: nomeProd(l.produtoId, l.produto), quantidade: Number(l.quantidade) || 0 })), total, v, dinheiro: v.Dinheiro });
  }
  for (const p of payments || []) {
    const hora = p.hora || ''; const data = dataLocalDeRegistroUtc(p.data, hora, offsetMin); const col = colunaDaForma(p.formaPagamento); const v = zeros();
    if (col && col !== 'Fiado') v[col] += cts(p.valor);
    brutas.push({ id: 'p:' + p.id, tipo: 'recebimento', data, hora, cliente: nomeCli(p.clienteId), obs: p.observacao || '', total: cts(p.valor), v, dinheiro: v.Dinheiro });
  }
  for (const e of entradas || []) { const v = zeros(); v.Dinheiro = cts(e.valor); brutas.push({ id: 'e:' + e.id, tipo: 'entrada', data: e.data, hora: e.hora || '', motivo: e.motivo || '', obs: e.obs || '', total: v.Dinheiro, v, dinheiro: v.Dinheiro }); }
  for (const r of retiradas || []) { const v = zeros(); v.Dinheiro = -cts(r.valor); brutas.push({ id: 'r:' + r.id, tipo: 'retirada', data: r.data, hora: r.hora || '', motivo: r.motivo || '', obs: r.obs || '', total: v.Dinheiro, v, dinheiro: v.Dinheiro }); }
  const doTurno = brutas.filter((b) => b.data && dentro(momento(b.data, b.hora))).sort((a, b) => momento(a.data, a.hora).localeCompare(momento(b.data, b.hora)) || a.id.localeCompare(b.id));
  const abertura = cts(caixa.valorInicial); let saldo = abertura;
  const asc = [{ id: 'abertura', tipo: 'abertura', data: caixa.abertoData, hora: caixa.abertoHora, obs: caixa.obs || '', valores: { ...zeros() }, saldo: rs(abertura), valorInicial: rs(abertura) }];
  const por = zeros(); const vendasPor = zeros(); const recebPor = zeros(); let entTot = 0, retTot = 0, totalVendido = 0, nVendas = 0, nRecebimentos = 0, dinheiroVendas = 0, dinheiroReceb = 0;
  for (const b of doTurno) {
    saldo += b.dinheiro;
    for (const c of COLUNAS) por[c] += b.v[c];
    if (b.tipo === 'venda') { totalVendido += b.total; nVendas += 1; for (const c of COLUNAS) vendasPor[c] += b.v[c]; dinheiroVendas += b.v.Dinheiro; }
    if (b.tipo === 'recebimento') { nRecebimentos += 1; for (const c of COLUNAS) recebPor[c] += b.v[c]; dinheiroReceb += b.v.Dinheiro; }
    if (b.tipo === 'entrada') entTot += b.total; if (b.tipo === 'retirada') retTot += -b.total;
    asc.push({ id: b.id, tipo: b.tipo, data: b.data, hora: b.hora, cliente: b.cliente, itens: b.itens, motivo: b.motivo, obs: b.obs, valores: Object.fromEntries(COLUNAS.map((c) => [c, rs(b.v[c])])), saldo: rs(saldo) });
  }
  const totais = {
    abertura: rs(abertura), saldoDinheiro: rs(saldo), porColuna: Object.fromEntries(COLUNAS.map((c) => [c, rs(por[c])])),
    vendasPorForma: Object.fromEntries(COLUNAS.map((c) => [c, rs(vendasPor[c])])), recebimentosPorForma: Object.fromEntries(COLUNAS.map((c) => [c, rs(recebPor[c])])),
    vendasEmDinheiro: rs(dinheiroVendas), recebimentosEmDinheiro: rs(dinheiroReceb), entradas: rs(entTot), retiradas: rs(retTot),
    totalVendido: rs(totalVendido), nVendas, nRecebimentos, fiadoGerado: rs(vendasPor.Fiado),
    esperado: { Dinheiro: rs(saldo), Pix: rs(por.Pix), 'Cartão': rs(por['Cartão']) },
  };
  return { linhas: asc.slice().reverse(), totais };
}

// ---------------------------------------------------------------- conferir (esperado x informado)
// `informado[forma]` vazio/nulo = ainda não conferido. Sobra = informado maior que o esperado; falta = menor.
export function conferirMeios(esperado, informado) {
  const saida = {};
  for (const f of CONFERIR) {
    const bruto = informado ? informado[f] : null; const vazio = bruto === null || bruto === undefined || String(bruto).trim() === '';
    if (vazio) { saida[f] = { esperado: rs(cts(esperado[f])), informado: null, diferenca: null, situacao: 'pendente' }; continue; }
    const erro = validarValorCaixa(bruto); if (erro) { saida[f] = { esperado: rs(cts(esperado[f])), informado: null, diferenca: null, situacao: 'invalido' }; continue; }
    const inf = lerCentavos(bruto); const dif = inf - cts(esperado[f]);
    saida[f] = { esperado: rs(cts(esperado[f])), informado: rs(inf), diferenca: rs(dif), situacao: dif === 0 ? 'ok' : dif > 0 ? 'sobra' : 'falta' };
  }
  return saida;
}

// ---------------------------------------------------------------- fechar
export function fecharCaixa(caixa, { contado = {}, obs = '' } = {}, dados, { agora = agoraLocal(), offsetMin, caixas = [] } = {}) {
  if (!caixa || caixa.status !== 'aberto') return { ok: false, erro: 'nao_aberto' };
  for (const f of CONFERIR) { const b = contado[f]; if (b !== null && b !== undefined && String(b).trim() !== '' && validarValorCaixa(b)) return { ok: false, erro: 'valor', forma: f }; }
  const fechando = { ...caixa, status: 'fechado', fechadoData: agora.data, fechadoHora: agora.hora };
  if (momento(fechando.fechadoData, fechando.fechadoHora) < momento(caixa.abertoData, caixa.abertoHora)) return { ok: false, erro: 'hora' };
  const { totais } = montarExtrato(fechando, dados, { offsetMin, caixas });
  const conf = conferirMeios(totais.esperado, contado);
  const dif = {}; const cont = {}; for (const f of CONFERIR) { cont[f] = conf[f].informado; dif[f] = conf[f].diferenca; }
  const resumo = { totalVendido: totais.totalVendido, nVendas: totais.nVendas, nRecebimentos: totais.nRecebimentos, fiadoGerado: totais.fiadoGerado, entradas: totais.entradas, retiradas: totais.retiradas, vendasEmDinheiro: totais.vendasEmDinheiro, recebimentosEmDinheiro: totais.recebimentosEmDinheiro, porColuna: totais.porColuna };
  return { ok: true, caixa: { ...fechando, esperado: totais.esperado, contado: cont, diferenca: dif, resumo, obsFechamento: String(obs || '').replace(/\s+/g, ' ').trim().slice(0, 140) } };
}
export const caixasAnteriores = (caixas) => (caixas || []).filter((c) => c && c.status === 'fechado').sort((a, b) => momento(b.fechadoData, b.fechadoHora).localeCompare(momento(a.fechadoData, a.fechadoHora)));
// Resultado geral de um caixa fechado: 'ok' (tudo bateu), 'sobra', 'falta', 'sem_conferencia' (nada foi contado), 'misto' (sobra em um e falta em outro).
export function situacaoDoCaixa(c) {
  const d = CONFERIR.map((f) => (c.diferenca ? c.diferenca[f] : null)).filter((x) => x !== null && x !== undefined);
  if (d.length === 0) return 'sem_conferencia'; const t = d.map(cts);
  if (t.every((x) => x === 0)) return 'ok'; if (t.some((x) => x > 0) && t.some((x) => x < 0)) return 'misto'; return t.some((x) => x > 0) ? 'sobra' : 'falta';
}

// ---------------------------------------------------------------- contador de dinheiro
export function totalContador(qtds) { let c = 0; for (const d of DENOMINACOES) { const q = Math.floor(Number(qtds && qtds[d]) || 0); if (q > 0) c += q * cts(d); } return rs(c); }
export const rotuloDenominacao = (d) => (d >= 2 ? `R$ ${d}` : `R$ ${d.toFixed(2).replace('.', ',')}`);
