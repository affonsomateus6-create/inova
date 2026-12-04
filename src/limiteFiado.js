// LIMITE DE FIADO — regra pura (sem tela, sem banco). O dono define quanto cada cliente pode dever; passou do limite, o fiado é barrado.
// Tudo em CENTAVOS inteiros por dentro (nada de 0,1 + 0,2). Valores em reais só na entrada e na saída.
//
// Onde o limite mora:
//  - cliente.limiteFiado      (R$)   limite PRÓPRIO do cliente. 0 = fiado proibido para ele. Vazio/ausente = segue o padrão da loja.
//  - cliente.fiadoSemLimite   (bool) true = este cliente nunca é barrado (mesmo havendo padrão na loja).
//  - settings.limiteFiadoPadrao (R$) padrão da loja para quem não tem limite próprio. 0/vazio = sem padrão.
// Sem nada disso configurado, NADA é barrado (o app continua como era antes).
// Regra de bloqueio: dívida atual + este fiado > limite  →  barra. Igual ao limite ainda passa.
import { valorFiado } from './gestaoLoja.js';

export const PERCENTUAL_PERTO = 80;                 // a partir daqui o painel avisa "perto do limite"
export const LIMITE_MAXIMO = 10_000_000;            // R$ 10 milhões: acima disso é erro de digitação
// Texto: "120", "120,50", "120.50" e "1.200,50" / "1.200" (ponto de milhar). Qualquer outra coisa ("abc", "1,2,3") vira null.
function textoParaReais(s) {
  const t = String(s).trim().replace(/^R\$\s*/i, '');
  if (/^\d+$/.test(t)) return Number(t);
  if (/^\d+[.,]\d{1,2}$/.test(t)) return Number(t.replace(',', '.'));
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) return Number(t.replace(/\./g, '').replace(',', '.'));
  return NaN;
}
const cts = (v) => { const n = typeof v === 'string' ? textoParaReais(v) : Number(v); return Number.isFinite(n) ? Math.round(n * 100) : null; };
const rs = (c) => c / 100;
const vazio = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

// Aceita 120, "120", "120,50", "1.200,50". Devolve reais ou null se não for número válido (negativo e absurdo também dão null).
export function lerValorLimite(v) {
  if (vazio(v)) return null;
  const c = typeof v === 'number' ? Math.round(v * 100) : cts(v);
  if (c === null || c < 0 || c > LIMITE_MAXIMO * 100) return null;
  return rs(c);
}

// Qual limite vale para este cliente? { tipo: 'sem' | 'proprio' | 'padrao', centavos: número | null }
export function limiteDoCliente(cliente, settings) {
  if (cliente && cliente.fiadoSemLimite === true) return { tipo: 'sem', centavos: null, motivo: 'cliente' };
  const proprio = cliente ? lerValorLimite(cliente.limiteFiado) : null;
  if (proprio !== null) return { tipo: 'proprio', centavos: Math.round(proprio * 100) };
  const padrao = lerValorLimite(settings && settings.limiteFiadoPadrao);
  if (padrao !== null && padrao > 0) return { tipo: 'padrao', centavos: Math.round(padrao * 100) };
  return { tipo: 'sem', centavos: null, motivo: 'nenhum' };
}

// A conta completa de um fiado.
//  saldo      = quanto o cliente já deve (R$)        novoFiado = parte fiado da venda que está sendo feita (R$)
// estado: 'livre' (sem limite) | 'ok' | 'perto' (≥ 80% do limite) | 'cheio' (exatamente no limite) | 'estoura' (passou)
// ok = pode vender. disponivel = quanto ainda cabe (nunca negativo). excesso = quanto passa do limite (0 se não passa).
export function analisarFiado({ cliente = null, settings = null, saldo = 0, novoFiado = 0 } = {}) {
  const lim = limiteDoCliente(cliente, settings);
  const s = Math.max(0, cts(saldo) || 0);
  const n = Math.max(0, cts(novoFiado) || 0);
  const apos = s + n;
  if (lim.centavos === null) return { limitado: false, ok: true, estado: 'livre', tipo: 'sem', limite: null, saldo: rs(s), novoFiado: rs(n), apos: rs(apos), disponivel: null, excesso: 0, percentual: null, sugerido: null };
  const L = lim.centavos;
  const excesso = Math.max(0, apos - L);
  const pct = L > 0 ? Math.round((apos / L) * 100) : (apos > 0 ? 100 : 0);
  let estado = 'ok';
  if (apos > L) estado = 'estoura'; else if (apos === L && L > 0) estado = 'cheio'; else if (L > 0 && apos * 100 >= L * PERCENTUAL_PERTO) estado = 'perto';
  return {
    limitado: true, ok: n === 0 || apos <= L, estado, tipo: lim.tipo, limite: rs(L), saldo: rs(s), novoFiado: rs(n), apos: rs(apos),
    disponivel: rs(Math.max(0, L - s)), excesso: rs(excesso), percentual: pct,
    sugerido: apos > L ? Math.ceil(apos / 1000) * 10 : null,        // sugestão de novo limite: o que cobre a venda, arredondado para cima em R$ 10
  };
}

// A parte fiado de uma venda ainda não gravada: { formaPagamento, pagamentos?, valorTotal } (mesma conta do resto do app).
export const fiadoDaVenda = (v) => valorFiado(v || {});
// Soma da parte fiado de várias linhas de venda (carrinho vira várias vendas).
export const fiadoDasVendas = (vendas) => rs((vendas || []).reduce((a, v) => a + Math.round(valorFiado(v) * 100), 0));

// Texto-resumo do cliente para a lista: { nivel: 'nenhum' | 'ok' | 'perto' | 'cheio', ... }
export function situacaoDoCliente(cliente, settings, saldo) {
  const a = analisarFiado({ cliente, settings, saldo, novoFiado: 0 });
  if (!a.limitado) return { nivel: 'nenhum', ...a };
  return { nivel: a.estado === 'estoura' || a.estado === 'cheio' ? 'cheio' : a.estado === 'perto' ? 'perto' : 'ok', ...a };
}

// ---- mudar o limite (sempre devolve um cliente NOVO; guarda o histórico de quem mudou, de quanto para quanto)
const descreve = (c, settings) => { const l = limiteDoCliente(c, settings); return l.tipo === 'sem' ? 'sem limite' : String(l.centavos / 100); };
export function registrarMudanca(antes, depois, settings, { data = '', hora = '', por = '' } = {}) {
  const de = descreve(antes, settings), para = descreve(depois, settings);
  const tipoAntes = limiteDoCliente(antes, settings).tipo + ':' + limiteDoCliente(antes, settings).centavos;
  const tipoDepois = limiteDoCliente(depois, settings).tipo + ':' + limiteDoCliente(depois, settings).centavos;
  if (tipoAntes === tipoDepois && !!(antes && antes.fiadoSemLimite) === !!(depois && depois.fiadoSemLimite) && String((antes && antes.limiteFiado) ?? '') === String((depois && depois.limiteFiado) ?? '')) return depois;
  const hist = Array.isArray(antes && antes.historicoLimite) ? antes.historicoLimite : [];
  return { ...depois, historicoLimite: [...hist, { data, hora, de, para, por }].slice(-20) };
}

// Aumenta (ou define) o limite de um cliente. valor = R$ ou { semLimite: true }.
export function definirLimite(cliente, valor, settings, quando = {}) {
  if (!cliente) return { ok: false, erro: 'cliente' };
  let novo;
  if (valor && typeof valor === 'object' && valor.semLimite) novo = { ...cliente, fiadoSemLimite: true, limiteFiado: '' };
  else {
    const v = lerValorLimite(valor);
    if (v === null) return { ok: false, erro: 'valor' };
    novo = { ...cliente, fiadoSemLimite: false, limiteFiado: v };
  }
  return { ok: true, cliente: registrarMudanca(cliente, novo, settings, quando) };
}

// Campos do formulário do cliente → o que gravar. semLimite (checkbox) manda; texto vazio = "segue o padrão da loja".
export function camposDoFormulario({ limiteFiado, fiadoSemLimite }) {
  if (fiadoSemLimite) return { ok: true, campos: { fiadoSemLimite: true, limiteFiado: '' } };
  if (vazio(limiteFiado)) return { ok: true, campos: { fiadoSemLimite: false, limiteFiado: '' } };
  const v = lerValorLimite(limiteFiado);
  if (v === null) return { ok: false, erro: 'valor' };
  return { ok: true, campos: { fiadoSemLimite: false, limiteFiado: v } };
}

// Limite padrão da loja vindo da tela: '' ou 0 = sem padrão.
export function padraoDoFormulario(v) {
  if (vazio(v)) return { ok: true, valor: 0 };
  const n = lerValorLimite(v);
  return n === null ? { ok: false, erro: 'valor' } : { ok: true, valor: n };
}
