// =====================================================================================================================
// REGRAS PURAS (sem tela, sem banco) de três recursos:
//   1) CUSTOS DE PRODUÇÃO (aba Investimentos): quanto a pessoa gastou para produzir algo, com a lista de materiais.
//      Os materiais NÃO viram produto nem estoque: ficam só dentro do registro.
//   2) DESPESAS DA EQUIPE: alimentação, passagem, ajuda de custo etc. de cada funcionário, com histórico e total por mês.
//   3) RECEBI DE VENDAS: quanto foi vendido, quanto já entrou de verdade e quanto ainda falta receber (sem contar nada duas vezes).
// Todo cálculo de dinheiro é feito em CENTAVOS inteiros e só volta para reais no fim (evita 0,1 + 0,2 = 0,30000000000000004).
// =====================================================================================================================
import { valorFiado } from './gestaoLoja.js';

export const centavos = (n) => { const v = Number(n); return Number.isFinite(v) ? Math.round(v * 100) : 0; };
export const reais = (c) => Math.round(Number(c) || 0) / 100;

// Lê o que a pessoa digitou: 15, "15,50", "1.234,56", "R$ 8,00", "15.5". Devolve número ou NaN.
export function lerValor(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  let s = String(v == null ? '' : v).replace(/R\$|\s/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, '');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN;
  return Number(s);
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
export const dataValida = (d) => {
  if (typeof d !== 'string' || !ISO.test(d)) return false;
  const [a, m, di] = d.split('-').map(Number);
  const x = new Date(Date.UTC(a, m - 1, di));
  return x.getUTCFullYear() === a && x.getUTCMonth() === m - 1 && x.getUTCDate() === di && a >= 2000;
};
export const mesDe = (data) => String(data || '').slice(0, 7);
const texto = (s, max) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, max);
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const agoraISO = () => new Date().toISOString();

export const VALOR_MAXIMO = 1000000;     // R$ 1.000.000,00 por item: acima disso é quase certo erro de digitação
export const UNIDADES = ['un', 'kg', 'g', 'L', 'ml', 'cx', 'pct', 'dz', 'm'];
export const TIPOS_DESPESA = ['alimentacao', 'passagem', 'ajuda_custo', 'outros'];

// ===================================================================================== 1) CUSTOS DE PRODUÇÃO
export function validarMaterial(m) {
  const nome = texto(m && m.nome, 80);
  if (!nome) return { ok: false, erro: 'material_nome' };
  const quantidade = lerValor(m && m.quantidade);
  if (!(quantidade > 0) || quantidade > 1000000) return { ok: false, erro: 'material_qtd' };
  const unidade = String((m && m.unidade) || '');
  if (!UNIDADES.includes(unidade)) return { ok: false, erro: 'material_unidade' };
  const valor = lerValor(m && m.valor);
  if (!(valor > 0)) return { ok: false, erro: 'material_valor' };
  if (valor > VALOR_MAXIMO) return { ok: false, erro: 'valor_alto' };
  return { ok: true, material: { id: m && m.id ? String(m.id) : undefined, nome, quantidade: Math.round(quantidade * 1000) / 1000, unidade, valor: reais(centavos(valor)) } };
}

// Custo total = soma dos valores dos materiais (centavos exatos).
export const totalMateriais = (materiais) => reais((materiais || []).reduce((a, m) => a + centavos(m && m.valor), 0));
export const totalCusto = (custo) => totalMateriais(custo && custo.materiais);

export function validarCusto(form, { hoje } = {}) {
  const nome = texto(form && form.nome, 80);
  if (!nome) return { ok: false, erro: 'nome' };
  const data = form && form.data;
  if (!dataValida(data)) return { ok: false, erro: 'data' };
  if (hoje && data > hoje) return { ok: false, erro: 'data_futura' };
  const lista = Array.isArray(form && form.materiais) ? form.materiais : [];
  if (lista.length === 0) return { ok: false, erro: 'sem_materiais' };
  if (lista.length > 100) return { ok: false, erro: 'materiais_demais' };
  const materiais = [];
  for (let i = 0; i < lista.length; i++) {
    const r = validarMaterial(lista[i]);
    if (!r.ok) return { ok: false, erro: r.erro, indice: i };
    materiais.push(r.material);
  }
  return { ok: true, dados: { nome, data, observacoes: texto(form.observacoes, 300), materiais } };
}

export function criarCusto(form, uid, hoje, agora = agoraISO) {
  const v = validarCusto(form, { hoje });
  if (!v.ok) return v;
  const materiais = v.dados.materiais.map((m) => ({ ...m, id: m.id || uid() }));
  const quando = agora();
  return { ok: true, custo: { id: uid(), ...v.dados, materiais, total: totalMateriais(materiais), criadoEm: quando, atualizadoEm: quando } };
}

export function editarCusto(custos, id, form, hoje, uid, agora = agoraISO) {
  const atual = (custos || []).find((c) => c.id === id);
  if (!atual) return { ok: false, erro: 'nao_achou' };
  const v = validarCusto(form, { hoje });
  if (!v.ok) return v;
  const materiais = v.dados.materiais.map((m) => ({ ...m, id: m.id || uid() }));
  const novo = { ...atual, ...v.dados, materiais, total: totalMateriais(materiais), atualizadoEm: agora() };
  return { ok: true, custo: novo, custos: custos.map((c) => (c.id === id ? novo : c)) };
}

export const excluirCusto = (custos, id) => (custos || []).filter((c) => c.id !== id);

const maisRecente = (a, b) => (b.data || '').localeCompare(a.data || '') || (b.criadoEm || '').localeCompare(a.criadoEm || '');
// Histórico: mais novo primeiro. Filtro por texto (nome da produção ou de um material) e por mês (AAAA-MM).
export function filtrarCustos(custos, { q = '', mes = '' } = {}) {
  const k = norm(q).trim();
  return (custos || []).filter((c) => (!mes || mesDe(c.data) === mes) && (!k || norm(c.nome).includes(k) || (c.materiais || []).some((m) => norm(m.nome).includes(k)))).sort(maisRecente);
}

export function resumoCustos(custos) {
  const lista = custos || [];
  const total = lista.reduce((a, c) => a + centavos(totalCusto(c)), 0);
  const meses = new Map();
  for (const c of lista) { const m = mesDe(c.data); const x = meses.get(m) || { mes: m, total: 0, quantidade: 0 }; x.total += centavos(totalCusto(c)); x.quantidade += 1; meses.set(m, x); }
  return {
    quantidade: lista.length, totalInvestido: reais(total), media: lista.length ? reais(Math.round(total / lista.length)) : 0,
    porMes: [...meses.values()].sort((a, b) => b.mes.localeCompare(a.mes)).map((x) => ({ mes: x.mes, total: reais(x.total), quantidade: x.quantidade })),
  };
}

// ===================================================================================== 2) DESPESAS DA EQUIPE
export function validarDespesa(form, { funcionarios, hoje } = {}) {
  const funcionarioId = String((form && form.funcionarioId) || '');
  if (!funcionarioId || !(funcionarios || []).some((f) => f.id === funcionarioId)) return { ok: false, erro: 'funcionario' };
  const tipo = String((form && form.tipo) || '');
  if (!TIPOS_DESPESA.includes(tipo)) return { ok: false, erro: 'tipo' };
  const descricaoBruta = String((form && form.descricao) || '').replace(/\s+/g, ' ').trim();
  if (descricaoBruta.length > 120) return { ok: false, erro: 'descricao_longa' };
  if (tipo === 'outros' && !descricaoBruta) return { ok: false, erro: 'descricao' };   // "Outros" precisa dizer o que foi
  const valor = lerValor(form && form.valor);
  if (!(valor > 0)) return { ok: false, erro: 'valor' };
  if (valor > VALOR_MAXIMO) return { ok: false, erro: 'valor_alto' };
  const data = form && form.data;
  if (!dataValida(data)) return { ok: false, erro: 'data' };
  if (hoje && data > hoje) return { ok: false, erro: 'data_futura' };
  return { ok: true, dados: { funcionarioId, tipo, descricao: descricaoBruta, valor: reais(centavos(valor)), data } };
}

export function criarDespesa(form, funcionarios, uid, hoje, agora = agoraISO) {
  const v = validarDespesa(form, { funcionarios, hoje });
  if (!v.ok) return v;
  const quando = agora();
  return { ok: true, despesa: { id: uid(), ...v.dados, criadoEm: quando, atualizadoEm: quando } };
}

export function editarDespesa(despesas, id, form, funcionarios, hoje, agora = agoraISO) {
  const atual = (despesas || []).find((d) => d.id === id);
  if (!atual) return { ok: false, erro: 'nao_achou' };
  const v = validarDespesa(form, { funcionarios, hoje });
  if (!v.ok) return v;
  const nova = { ...atual, ...v.dados, atualizadoEm: agora() };
  return { ok: true, despesa: nova, despesas: despesas.map((d) => (d.id === id ? nova : d)) };
}

export const excluirDespesa = (despesas, id) => (despesas || []).filter((d) => d.id !== id);

// Histórico de UM funcionário (mês '' = todos os meses), mais novo primeiro.
export function despesasDoFuncionario(despesas, funcionarioId, mes = '') {
  return (despesas || []).filter((d) => d.funcionarioId === funcionarioId && (!mes || mesDe(d.data) === mes)).sort(maisRecente);
}
export const totalDespesas = (lista) => reais((lista || []).reduce((a, d) => a + centavos(d && d.valor), 0));

export function resumoPorTipo(lista) {
  const m = new Map();
  for (const d of lista || []) { const x = m.get(d.tipo) || { tipo: d.tipo, total: 0, quantidade: 0 }; x.total += centavos(d.valor); x.quantidade += 1; m.set(d.tipo, x); }
  return TIPOS_DESPESA.filter((t) => m.has(t)).map((t) => ({ tipo: t, total: reais(m.get(t).total), quantidade: m.get(t).quantidade }));
}
export function resumoPorMes(lista) {
  const m = new Map();
  for (const d of lista || []) { const k = mesDe(d.data); const x = m.get(k) || { mes: k, total: 0, quantidade: 0 }; x.total += centavos(d.valor); x.quantidade += 1; m.set(k, x); }
  return [...m.values()].sort((a, b) => b.mes.localeCompare(a.mes)).map((x) => ({ mes: x.mes, total: reais(x.total), quantidade: x.quantidade }));
}

// Visão da empresa: total do mês e quanto foi com cada funcionário (a lista individual fica na ficha de cada um).
export function resumoEquipe(despesas, funcionarios, mes = '') {
  const doMes = (despesas || []).filter((d) => !mes || mesDe(d.data) === mes);
  const por = new Map();
  for (const d of doMes) { const x = por.get(d.funcionarioId) || { total: 0, quantidade: 0 }; x.total += centavos(d.valor); x.quantidade += 1; por.set(d.funcionarioId, x); }
  const porFuncionario = [...por.entries()].map(([id, x]) => {
    const f = (funcionarios || []).find((y) => y.id === id);
    return { id, nome: f ? f.nome : '—', total: reais(x.total), quantidade: x.quantidade };
  }).sort((a, b) => b.total - a.total);
  return { total: totalDespesas(doMes), quantidade: doMes.length, porFuncionario };
}
export const totalDespesasMes = (despesas, mes) => totalDespesas((despesas || []).filter((d) => mesDe(d.data) === mes));

// Quando um funcionário é apagado, as despesas dele saem junto? NÃO: ficam no histórico da empresa. Quem quiser pode excluí-las uma a uma.

// ===================================================================================== 3) RECEBI DE VENDAS
// vendido   = soma do valor de todas as vendas do período.
// recebido  = o que entrou na hora da venda (dinheiro, Pix, cartão = valor total menos a parte fiado)
//             + os pagamentos de fiado recebidos depois, limitados ao que o cliente realmente devia (o que passar disso
//             é "excedente": dinheiro que não pertence a nenhuma venda e por isso não entra em "Recebi de vendas").
// pendente  = o que ainda falta receber hoje (fiado - pagamentos, por cliente, nunca negativo). É sempre o valor atual,
//             de qualquer data, porque uma dívida antiga continua pendente.
// Em "tudo" vale: vendido = recebido + pendente (confira em testes/unit_custos_equipe.mjs).
export function resumoRecebimentos(sales, payments, noPeriodo = () => true) {
  const vendas = sales || [];
  const fiadoPorCliente = new Map();
  for (const s of vendas) { const f = centavos(valorFiado(s)); if (f > 0) fiadoPorCliente.set(s.clienteId, (fiadoPorCliente.get(s.clienteId) || 0) + f); }
  // pagamentos em ordem de data: cada um abate só até o fiado que ainda existe; o resto é excedente
  const ordem = [...(payments || [])].sort((a, b) => String(a.data || '').localeCompare(String(b.data || '')) || String(a.hora || '').localeCompare(String(b.hora || '')) || String(a.id || '').localeCompare(String(b.id || '')));
  const restante = new Map(fiadoPorCliente);
  let recebidoFiado = 0, excedente = 0;
  for (const p of ordem) {
    const v = centavos(p.valor); if (v <= 0) continue;
    const aberto = restante.get(p.clienteId) || 0; const aplica = Math.min(v, aberto);
    restante.set(p.clienteId, aberto - aplica);
    if (noPeriodo(p.data)) { recebidoFiado += aplica; excedente += v - aplica; }
  }
  let vendido = 0, naHora = 0;
  for (const s of vendas) if (noPeriodo(s.data)) { const t = centavos(s.valorTotal); vendido += t; naHora += t - centavos(valorFiado(s)); }
  let pendente = 0; for (const v of restante.values()) pendente += v;
  return { vendido: reais(vendido), recebidoNaHora: reais(naHora), recebidoFiado: reais(recebidoFiado), recebido: reais(naHora + recebidoFiado), pendente: reais(pendente), excedente: reais(excedente) };
}
