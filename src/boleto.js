// =====================================================================================================================
// BOLETOS — regras puras (sem tela, sem rede): ler o código de barras (44 dígitos) ou a linha digitável (47 ou 48 dígitos),
// conferir os dígitos verificadores, descobrir banco, valor e vencimento, e organizar a lista por ano > mês > dia.
//
// Dois tipos de boleto:
//   • "banco"    — cobrança bancária (fornecedor, atacado...). Linha digitável de 47 dígitos; código de barras de 44 dígitos.
//                  Traz banco, valor e fator de vencimento (nº de dias desde 07/10/1997).
//   • "convenio" — contas de consumo e tributos (água, luz, telefone, guias). Começa com 8; linha de 48 dígitos.
//                  Traz o segmento e, em geral, o valor; o vencimento NÃO é padronizado (quem cadastra informa).
//
// Nada é "chutado": se um dígito verificador não confere, o boleto é recusado com o motivo.
// Fator de vencimento: a partir de 22/02/2025 o fator voltou para 1000 (regra da Febraban). Como o mesmo número vale para duas
// datas (a antiga e a nova), escolhemos a data que cai na janela "3.000 dias para trás até 5.500 dias para a frente" de hoje.
// =====================================================================================================================

export const limparDigitos = (s) => String(s == null ? '' : s).replace(/\D/g, '');

// ---- dígitos verificadores ----
// Módulo 10: pesos 2,1,2,1... da direita para a esquerda; produto com 2 dígitos soma os dígitos.
export function mod10(num) {
  let soma = 0, peso = 2;
  for (let i = num.length - 1; i >= 0; i--) { let p = Number(num[i]) * peso; if (p > 9) p = Math.floor(p / 10) + (p % 10); soma += p; peso = peso === 2 ? 1 : 2; }
  const r = soma % 10; return r === 0 ? 0 : 10 - r;
}
// Módulo 11 do boleto de banco (DV geral do código de barras): pesos 2..9 da direita para a esquerda; 0, 10 ou 11 viram 1.
export function mod11Banco(num) {
  let soma = 0, peso = 2;
  for (let i = num.length - 1; i >= 0; i--) { soma += Number(num[i]) * peso; peso = peso === 9 ? 2 : peso + 1; }
  const dv = 11 - (soma % 11); return dv === 0 || dv === 10 || dv === 11 ? 1 : dv;
}
// Módulo 11 do boleto de convênio: resto 0 ou 1 vira 0; resto 10 vira 1; senão 11 - resto.
export function mod11Convenio(num) {
  let soma = 0, peso = 2;
  for (let i = num.length - 1; i >= 0; i--) { soma += Number(num[i]) * peso; peso = peso === 9 ? 2 : peso + 1; }
  const r = soma % 11; return r === 0 || r === 1 ? 0 : r === 10 ? 1 : 11 - r;
}

// ---- conversões linha digitável <-> código de barras ----
// Banco: linha = AAABC.CCCCX DDDDD.DDDDDY EEEEE.EEEEEZ K UUUUVVVVVVVVVV  (X, Y, Z = DV módulo 10; K = DV geral)
//        barras = AAAB K UUUU VVVVVVVVVV CCCCC DDDDDDDDDD EEEEEEEEEE
export function linhaBancoParaBarras(l) { return l.slice(0, 4) + l[32] + l.slice(33, 47) + l.slice(4, 9) + l.slice(10, 20) + l.slice(21, 31); }
export function barrasBancoParaLinha(b) {
  const livre = b.slice(19, 44);
  const c1 = b.slice(0, 4) + livre.slice(0, 5), c2 = livre.slice(5, 15), c3 = livre.slice(15, 25);
  return c1 + mod10(c1) + c2 + mod10(c2) + c3 + mod10(c3) + b[4] + b.slice(5, 19);
}
// Convênio: 4 blocos de 11 dígitos + 1 DV cada (48). O código de barras é a junção dos 4 blocos sem os DVs (44).
export function linhaConvenioParaBarras(l) { return [0, 12, 24, 36].map((i) => l.slice(i, i + 11)).join(''); }
const metodoConvenio = (barras) => (barras[2] === '6' || barras[2] === '7' ? mod10 : mod11Convenio);   // 3º dígito: 6/7 = módulo 10; 8/9 = módulo 11
export function barrasConvenioParaLinha(b) {
  const f = metodoConvenio(b); return [0, 11, 22, 33].map((i) => { const bl = b.slice(i, i + 11); return bl + f(bl); }).join('');
}

// ---- fator de vencimento ----
const DIA = 86400000; const BASE = Date.UTC(1997, 9, 7);   // 07/10/1997 = fator 0
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const msDe = (isoStr) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoStr || '')); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN; };
export function fatorParaData(fator, ref) {
  const f = Number(fator); if (!Number.isInteger(f) || f < 1) return null;
  if (f < 1000) return iso(BASE + f * DIA);   // só existiu no ciclo antigo (1997–2000)
  const r = msDe(ref) || Date.now();
  const cands = [0, 1, 2, 3].map((k) => BASE + (f + 9000 * k) * DIA);
  const dentro = cands.filter((c) => c >= r - 3000 * DIA && c <= r + 5500 * DIA);
  if (dentro.length) return iso(dentro[0]);
  return iso(cands.reduce((a, c) => (Math.abs(c - r) < Math.abs(a - r) ? c : a)));
}
export function dataParaFator(dataIso, ref) {   // usado nos testes e para montar exemplos
  const ms = msDe(dataIso); if (!Number.isFinite(ms)) return null;
  let d = Math.round((ms - BASE) / DIA); while (d > 9999) d -= 9000; return d;
}

// ---- bancos mais comuns (código FEBRABAN) ----
export const BANCOS = { '001': 'Banco do Brasil', '003': 'Banco da Amazônia', '004': 'Banco do Nordeste', '033': 'Santander', '041': 'Banrisul', '070': 'BRB', '077': 'Inter', '084': 'Uniprime', '104': 'Caixa Econômica Federal', '133': 'Cresol', '136': 'Unicred', '197': 'Stone', '208': 'BTG Pactual', '212': 'Banco Original', '237': 'Bradesco', '260': 'Nubank', '290': 'PagBank', '323': 'Mercado Pago', '336': 'C6 Bank', '341': 'Itaú', '348': 'XP', '364': 'Gerencianet', '380': 'PicPay', '422': 'Safra', '655': 'Votorantim', '745': 'Citibank', '748': 'Sicredi', '756': 'Sicoob' };
export const SEGMENTOS = { '1': 'Prefeituras', '2': 'Saneamento', '3': 'Energia elétrica e gás', '4': 'Telecomunicações', '5': 'Órgãos governamentais', '6': 'Carnês e assemelhados', '7': 'Multas de trânsito', '9': 'Uso exclusivo do banco' };

// ---- leitura completa ----
// entrada: texto digitado/colado (com pontos e espaços) ou lido pela câmera. ref: data de hoje (AAAA-MM-DD) — para o fator de vencimento.
// Devolve { ok:true, tipo, barras, linha, ... } ou { ok:false, erro, campo? }.
// Erros: 'vazio' | 'tamanho' | 'dv_campo' (campo 1..3 ou 1..4) | 'dv_geral' | 'convenio_prefixo'.
export function analisarBoleto(entrada, { ref } = {}) {
  const d = limparDigitos(entrada); if (!d) return { ok: false, erro: 'vazio' };
  let tipo, barras;
  if (d.length === 44) { tipo = d[0] === '8' ? 'convenio' : 'banco'; barras = d; }
  else if (d.length === 47) {
    if (d[0] === '8') return { ok: false, erro: 'tamanho', tamanho: d.length };
    for (const [i, ini, fim] of [[1, 0, 9], [2, 10, 20], [3, 21, 31]]) if (mod10(d.slice(ini, fim)) !== Number(d[fim])) return { ok: false, erro: 'dv_campo', campo: i };
    tipo = 'banco'; barras = linhaBancoParaBarras(d);
  } else if (d.length === 48) {
    if (d[0] !== '8') return { ok: false, erro: 'convenio_prefixo' };
    const f = metodoConvenio(linhaConvenioParaBarras(d));
    for (let i = 0; i < 4; i++) { const bl = d.slice(i * 12, i * 12 + 11); if (f(bl) !== Number(d[i * 12 + 11])) return { ok: false, erro: 'dv_campo', campo: i + 1 }; }
    tipo = 'convenio'; barras = linhaConvenioParaBarras(d);
  } else return { ok: false, erro: 'tamanho', tamanho: d.length };

  if (tipo === 'banco') {
    const dvGeral = mod11Banco(barras.slice(0, 4) + barras.slice(5)); if (dvGeral !== Number(barras[4])) return { ok: false, erro: 'dv_geral' };
    const fator = Number(barras.slice(5, 9)); const cent = Number(barras.slice(9, 19)); const banco = barras.slice(0, 3);
    return { ok: true, tipo, barras, linha: barrasBancoParaLinha(barras), banco, bancoNome: BANCOS[banco] || '', moeda: barras[3], fator, valor: cent > 0 ? cent / 100 : null, vencimento: fator ? fatorParaData(fator, ref) : null };
  }
  const f = metodoConvenio(barras);
  if (f(barras.slice(0, 3) + barras.slice(4)) !== Number(barras[3])) return { ok: false, erro: 'dv_geral' };
  const efetivo = barras[2] === '6' || barras[2] === '8';   // 6/8 = valor em reais; 7/9 = valor de referência (quantidade) — não é dinheiro
  const cent = Number(barras.slice(4, 15));
  return { ok: true, tipo, barras, linha: barrasConvenioParaLinha(barras), segmento: barras[1], segmentoNome: SEGMENTOS[barras[1]] || '', valor: efetivo && cent > 0 ? cent / 100 : null, valorReferencia: !efetivo, vencimento: null };
}

// Mostra a linha digitável como vem impressa no boleto.
export function formatarLinha(linha) {
  const d = limparDigitos(linha);
  if (d.length === 47) return `${d.slice(0, 5)}.${d.slice(5, 10)} ${d.slice(10, 15)}.${d.slice(15, 21)} ${d.slice(21, 26)}.${d.slice(26, 32)} ${d[32]} ${d.slice(33)}`;
  if (d.length === 48) return [0, 12, 24, 36].map((i) => `${d.slice(i, i + 11)}-${d[i + 11]}`).join(' ');
  return d;
}

// ---- registro do boleto guardado ----
export const STATUS_ABERTO = 'aberto'; export const STATUS_PAGO = 'pago';
const txt = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const dataOk = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !Number.isNaN(msDe(s));
const num = (v) => { const n = Number(String(v == null ? '' : v).replace(',', '.')); return Number.isFinite(n) ? n : NaN; };

// Cria o boleto a partir da leitura (analisarBoleto) + o que a pessoa preencheu. Devolve { ok, boleto } ou { ok:false, erro }.
// erros: 'leitura' | 'valor' | 'vencimento' | 'duplicado' (com existente)
export function criarBoleto(analise, extra = {}, { lista = [], uid, hoje, origem = 'digitado' } = {}) {
  if (!analise || !analise.ok) return { ok: false, erro: 'leitura' };
  const valor = extra.valor === undefined || extra.valor === '' ? analise.valor : num(extra.valor);
  if (!(valor > 0)) return { ok: false, erro: 'valor' };
  const venc = extra.vencimento === undefined ? analise.vencimento : (extra.vencimento || null);
  if (venc && !dataOk(venc)) return { ok: false, erro: 'vencimento' };
  const igual = lista.find((b) => b.barras === analise.barras);
  if (igual) return { ok: false, erro: 'duplicado', existente: igual };
  return { ok: true, boleto: {
    id: uid ? uid() : 'b' + Date.now().toString(36), barras: analise.barras, linha: analise.linha, tipo: analise.tipo,
    banco: analise.banco || '', bancoNome: analise.bancoNome || '', segmento: analise.segmentoNome || '',
    valor: Math.round(valor * 100) / 100, vencimento: venc || '', descricao: txt(extra.descricao, 120), fornecedorNome: txt(extra.fornecedorNome, 80),
    produtos: txt(extra.produtos, 300), obs: txt(extra.obs, 300), origemLeitura: ['camera', 'foto', 'digitado'].includes(origem) ? origem : 'digitado',
    status: STATUS_ABERTO, pagoEm: '', valorPago: 0, contaPagarId: '', criadoEm: hoje || new Date().toISOString().slice(0, 10),
  } };
}
// Edita só o que a pessoa pode mudar (o código do boleto não muda).
export function editarBoleto(b, extra) {
  const valor = extra.valor === undefined ? b.valor : num(extra.valor); if (!(valor > 0)) return { ok: false, erro: 'valor' };
  const venc = extra.vencimento === undefined ? b.vencimento : (extra.vencimento || ''); if (venc && !dataOk(venc)) return { ok: false, erro: 'vencimento' };
  return { ok: true, boleto: { ...b, valor: b.status === STATUS_PAGO ? b.valor : Math.round(valor * 100) / 100, vencimento: b.status === STATUS_PAGO ? b.vencimento : venc,
    descricao: extra.descricao === undefined ? b.descricao : txt(extra.descricao, 120), fornecedorNome: extra.fornecedorNome === undefined ? b.fornecedorNome : txt(extra.fornecedorNome, 80),
    produtos: extra.produtos === undefined ? b.produtos : txt(extra.produtos, 300), obs: extra.obs === undefined ? b.obs : txt(extra.obs, 300) } };
}
// Idempotente: se já está pago, devolve igual.
export function marcarPago(b, { data, valor, hoje } = {}) {
  if (b.status === STATUS_PAGO) return { ok: true, boleto: b, jaPago: true };
  const dt = data || hoje || new Date().toISOString().slice(0, 10); if (!dataOk(dt)) return { ok: false, erro: 'data' };
  if (hoje && dt > hoje) return { ok: false, erro: 'futuro' };   // pagamento não pode estar no futuro (mesma regra de Contas a pagar)
  const v = valor === undefined || valor === '' ? b.valor : num(valor); if (!(v > 0)) return { ok: false, erro: 'valor' };
  return { ok: true, boleto: { ...b, status: STATUS_PAGO, pagoEm: dt, valorPago: Math.round(v * 100) / 100 } };
}
export const reabrirBoleto = (b) => (b.status === STATUS_PAGO ? { ...b, status: STATUS_ABERTO, pagoEm: '', valorPago: 0 } : b);
export const acharDuplicado = (lista, barras) => (lista || []).find((b) => b.barras === limparDigitos(barras)) || null;

// ---- situação e organização ----
export const diasAte = (venc, hoje) => (dataOk(venc) && dataOk(hoje) ? Math.round((msDe(venc) - msDe(hoje)) / DIA) : null);
// 'pago' | 'sem_data' | 'vencido' | 'hoje' | 'em_breve' (até 7 dias) | 'a_vencer'
export function situacaoBoleto(b, hoje) {
  if (b.status === STATUS_PAGO) return 'pago'; const d = diasAte(b.vencimento, hoje); if (d == null) return 'sem_data';
  return d < 0 ? 'vencido' : d === 0 ? 'hoje' : d <= 7 ? 'em_breve' : 'a_vencer';
}
// Ordem: data de vencimento (ano, mês, dia). Sem data vai para o fim. Empate: maior valor primeiro, depois quem foi cadastrado antes.
export function ordenarBoletos(lista, { decrescente = false } = {}) {
  const sinal = decrescente ? -1 : 1;
  return [...(lista || [])].sort((a, b) => {
    const va = a.vencimento || '', vb = b.vencimento || '';
    if (!va && vb) return 1; if (va && !vb) return -1;
    if (va !== vb) return sinal * (va < vb ? -1 : 1);
    if (a.valor !== b.valor) return b.valor - a.valor;
    return String(a.criadoEm || '') < String(b.criadoEm || '') ? -1 : String(a.criadoEm || '') > String(b.criadoEm || '') ? 1 : String(a.id) < String(b.id) ? -1 : 1;
  });
}
// Filtros: 'todos' | 'abertos' | 'vencidos' | 'pagos' | 'semana' (vence em até 7 dias, ainda não pago). Busca: descrição, fornecedor, produtos, banco, valor e código.
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export function filtrarBoletos(lista, { filtro = 'todos', busca = '', hoje } = {}) {
  const q = semAcento(busca).trim(); const qd = limparDigitos(busca);
  return (lista || []).filter((b) => {
    const s = situacaoBoleto(b, hoje);
    if (filtro === 'abertos' && s === 'pago') return false; if (filtro === 'pagos' && s !== 'pago') return false; if (filtro === 'vencidos' && s !== 'vencido') return false;
    if (filtro === 'semana' && !['hoje', 'em_breve'].includes(s)) return false;
    if (!q) return true;
    if (semAcento([b.descricao, b.fornecedorNome, b.produtos, b.bancoNome, b.segmento, b.obs].join(' ')).includes(q)) return true;
    if (qd.length >= 3 && (b.barras.includes(qd) || String(b.linha || '').includes(qd))) return true;
    return qd.length >= 1 && String(b.valor.toFixed(2)).replace('.', ',').includes(String(busca).trim().replace('.', ','));
  });
}
// Agrupa em ano > mês > dia, na ordem pedida. Cada nível traz totais (todos / em aberto).
export function agruparBoletos(lista, { decrescente = false } = {}) {
  const anos = []; const tot = () => ({ total: 0, aberto: 0, qtd: 0 });
  const soma = (t, b) => { t.total += b.valor; t.qtd++; if (b.status !== STATUS_PAGO) t.aberto += b.valor; };
  for (const b of ordenarBoletos(lista, { decrescente })) {
    const v = b.vencimento || ''; const ano = v ? v.slice(0, 4) : 'sem'; const mes = v ? v.slice(5, 7) : ''; const dia = v ? v.slice(8, 10) : '';
    let A = anos[anos.length - 1]; if (!A || A.ano !== ano) { A = { ano, ...tot(), meses: [] }; anos.push(A); }
    let M = A.meses[A.meses.length - 1]; if (!M || M.mes !== mes) { M = { mes, chave: v ? v.slice(0, 7) : 'sem', ...tot(), dias: [] }; A.meses.push(M); }
    let D = M.dias[M.dias.length - 1]; if (!D || D.dia !== dia) { D = { dia, data: v, ...tot(), itens: [] }; M.dias.push(D); }
    soma(A, b); soma(M, b); soma(D, b); D.itens.push(b);
  }
  const arr = (x) => { x.total = Math.round(x.total * 100) / 100; x.aberto = Math.round(x.aberto * 100) / 100; };
  anos.forEach((A) => { arr(A); A.meses.forEach((M) => { arr(M); M.dias.forEach(arr); }); });
  return anos;
}
// Resumo do topo da tela.
export function resumoBoletos(lista, hoje) {
  const r = { abertos: 0, valorAberto: 0, vencidos: 0, valorVencido: 0, semana: 0, valorSemana: 0, pagos: 0, valorPago: 0 };
  for (const b of lista || []) {
    const s = situacaoBoleto(b, hoje);
    if (s === 'pago') { r.pagos++; r.valorPago += b.valorPago || b.valor; continue; }
    r.abertos++; r.valorAberto += b.valor;
    if (s === 'vencido') { r.vencidos++; r.valorVencido += b.valor; } else if (s === 'hoje' || s === 'em_breve') { r.semana++; r.valorSemana += b.valor; }
  }
  for (const k of ['valorAberto', 'valorVencido', 'valorSemana', 'valorPago']) r[k] = Math.round(r[k] * 100) / 100;
  return r;
}

// ---- ligação com "Contas a pagar" (sem duplicar) ----
// Devolve { ok, conta } no mesmo formato das contas do app. Precisa de vencimento. Um boleto vira UMA conta (contaPagarId guarda o elo).
export function boletoParaConta(b, { uid, hoje, contas = [] } = {}) {
  if (!b.vencimento) return { ok: false, erro: 'vencimento' };
  if (b.contaPagarId && contas.some((c) => c.id === b.contaPagarId && c.status !== 'cancelado')) return { ok: false, erro: 'ja_lancado' };
  if (contas.some((c) => c.origem && c.origem.tipo === 'boleto' && c.origem.id === b.id && c.status !== 'cancelado')) return { ok: false, erro: 'ja_lancado' };
  const nome = b.descricao || b.fornecedorNome || (b.tipo === 'convenio' ? b.segmento || 'Conta' : b.bancoNome || 'Boleto');
  const agora = new Date().toISOString();
  return { ok: true, conta: {
    id: uid(), nome: 'Boleto — ' + nome, categoria: 'Mercadorias / Fornecedores', fornecedorId: '', fornecedorNome: b.fornecedorNome || '', descricao: b.produtos || '', formaPagamento: 'Boleto',
    obs: b.obs || '', comprovante: null, status: 'ativo', pagoEm: b.status === STATUS_PAGO ? b.pagoEm : '', valorPago: b.status === STATUS_PAGO ? b.valorPago : 0,
    origem: { tipo: 'boleto', id: b.id }, criadoEm: hoje, valor: b.valor, vencimento: b.vencimento, historico: [{ em: agora, acao: 'Criada', detalhe: 'Lançada a partir de um boleto' }],
  } };
}

// Se o boleto está ligado a uma conta a pagar ainda aberta, devolve a conta já baixada (mesma data e valor). Senão devolve null (nada a fazer).
export function baixarContaDoBoleto(conta, b) {
  if (!conta || !b || b.status !== STATUS_PAGO || conta.status === 'cancelado' || conta.pagoEm) return null;
  return { ...conta, pagoEm: b.pagoEm, valorPago: b.valorPago, historico: [...(conta.historico || []), { em: new Date().toISOString(), acao: 'Pagamento registrado', detalhe: `${Number(b.valorPago).toFixed(2)} em ${b.pagoEm} (boleto marcado como pago)` }] };
}

// Mês por extenso (índice 1..12) — a tela traduz.
export const NOMES_MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

// Gera um boleto de banco válido (para testes, demonstração e o simulador de leitura). Não é um boleto real.
export function montarBarrasBanco({ banco = '341', moeda = '9', fator = 0, valor = 0, livre = '' }) {
  const l = String(livre).replace(/\D/g, '').padEnd(25, '0').slice(0, 25);
  const sem = banco + moeda + String(fator).padStart(4, '0') + String(Math.round(valor * 100)).padStart(10, '0') + l;
  const pre = sem.slice(0, 4), pos = sem.slice(4);
  return pre + mod11Banco(pre + pos) + pos;
}
export function montarBarrasConvenio({ segmento = '3', tipoValor = '6', valor = 0, resto = '' }) {
  const pre = '8' + segmento + tipoValor;   // produto, segmento e identificador de valor
  const corpo = (String(Math.round(valor * 100)).padStart(11, '0') + String(resto).replace(/\D/g, '')).padEnd(40, '0').slice(0, 40);   // valor (11) + empresa/campo livre (29)
  const f = tipoValor === '6' || tipoValor === '7' ? mod10 : mod11Convenio;
  return pre + f(pre + corpo) + corpo;
}
