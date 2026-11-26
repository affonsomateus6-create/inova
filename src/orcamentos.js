// Regras (sem React) de ORÇAMENTOS DE VENDA e PEDIDOS. Funções puras: recebem dados, devolvem dados novos (nunca alteram o que receberam).
// - Orçamento: cliente + itens (produto, quantidade, preço) + desconto → total. Status: rascunho → enviado → aprovado.
// - Pedido: nasce de um orçamento APROVADO. Status: rascunho → em andamento → finalizado.
// Orçamento e pedido NÃO mexem em estoque nem em vendas/financeiro: são documentos. Valores em centavos por dentro (sem erro de arredondamento).
export const STATUS_ORCAMENTO = ['rascunho', 'enviado', 'aprovado'];
export const STATUS_PEDIDO = ['rascunho', 'em_andamento', 'finalizado'];
export const VALIDADE_PADRAO_DIAS = 7;

const centavos = (n) => Math.round((Number(n) || 0) * 100);
const reais = (c) => Math.round(c) / 100;
const limpar = (t, max) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, max);
export const soDigitos = (t) => String(t == null ? '' : t).replace(/\D/g, '');
export const norm = (t) => String(t == null ? '' : t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const dataOk = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(s + 'T00:00:00').getTime());
export const somarDias = (iso, n) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

// ---------------------------------------------------------------- itens e totais
// item: { produtoId ('' = item avulso), nome, quantidade (pode ter casas: 1,5 kg), valorUnitario (editável, começa no preço do cadastro) }
const quantidadeOk = (q) => Number.isFinite(Number(q)) && Number(q) > 0 && Number(q) <= 1000000;
export const subtotalItem = (it) => reais(Math.round(centavos(it && it.valorUnitario) * Number(it && it.quantidade || 0)));
export function calcularTotais(itens, desconto = 0) {
  const sub = (itens || []).reduce((a, it) => a + centavos(subtotalItem(it)), 0); const d = Math.min(Math.max(0, centavos(desconto)), sub);
  return { subtotal: reais(sub), desconto: reais(d), total: reais(sub - d), unidades: (itens || []).reduce((a, it) => a + (Number(it.quantidade) || 0), 0) };
}
export function itemDoProduto(produto, quantidade = 1, valorUnitario) {
  return { produtoId: produto.id, nome: limpar(produto.nome, 120), quantidade: Number(quantidade), valorUnitario: valorUnitario === undefined ? Number(produto.valorVenda) || 0 : Number(valorUnitario) };
}
// Adiciona um produto à lista: se já está lá, soma a quantidade (não duplica a linha).
export function adicionarItem(itens, produto, quantidade = 1) {
  if (!produto || !quantidadeOk(quantidade)) return { ok: false, erro: 'quantidade', itens };
  const i = (itens || []).findIndex((x) => x.produtoId && x.produtoId === produto.id);
  if (i >= 0) return { ok: true, itens: itens.map((x, k) => (k === i ? { ...x, quantidade: Number(x.quantidade) + Number(quantidade) } : x)) };
  return { ok: true, itens: [...(itens || []), itemDoProduto(produto, quantidade)] };
}
export const itemAvulso = (nome, quantidade, valorUnitario) => ({ produtoId: '', nome: limpar(nome, 120), quantidade: Number(quantidade), valorUnitario: Number(valorUnitario) });
export function alterarItem(itens, indice, mudancas) { return (itens || []).map((x, k) => (k === indice ? { ...x, ...mudancas } : x)); }
export const removerItem = (itens, indice) => (itens || []).filter((_, k) => k !== indice);

// ---------------------------------------------------------------- validação
// 'status' decide o rigor: rascunho só precisa de itens válidos; enviado/aprovado também precisam de cliente (escolhido ou digitado).
export function validarOrcamento(o, status = 'rascunho') {
  const itens = (o && o.itens) || [];
  if (itens.length === 0) return 'itens';
  for (const it of itens) {
    if (!limpar(it.nome, 120)) return 'item_nome';
    if (!quantidadeOk(it.quantidade)) return 'quantidade';
    if (!(Number(it.valorUnitario) >= 0) || !Number.isFinite(Number(it.valorUnitario)) || Number(it.valorUnitario) > 100000000) return 'preco';
  }
  const sub = itens.reduce((a, it) => a + centavos(subtotalItem(it)), 0);
  if (!(Number(o.desconto || 0) >= 0) || centavos(o.desconto) > sub) return 'desconto';
  if (!(sub - centavos(o.desconto) > 0)) return 'total';
  const v = Number(o.validadeDias); if (o.validadeDias !== undefined && o.validadeDias !== '' && !(Number.isInteger(v) && v >= 1 && v <= 365)) return 'validade';
  if (status !== 'rascunho' && !o.clienteId && !limpar(o.clienteNome, 80)) return 'cliente';
  return '';
}

// ---------------------------------------------------------------- orçamento
export const proximoNumero = (lista) => (lista || []).reduce((m, x) => Math.max(m, Number(x.numero) || 0), 0) + 1;
export const rotuloNumero = (n) => 'ORC-' + String(Number(n) || 0).padStart(4, '0');
export const rotuloPedido = (n) => 'PED-' + String(Number(n) || 0).padStart(4, '0');
export const podeEditarOrcamento = (o) => !!o && o.status !== 'aprovado';
export const validadeAte = (o) => (o && dataOk(o.criadoEm) ? somarDias(o.criadoEm, Number(o.validadeDias) || VALIDADE_PADRAO_DIAS) : '');
// "Vencido" só avisa (não muda o status): enviado e já passou da validade.
export const vencido = (o, hojeISO) => !!o && o.status === 'enviado' && !!validadeAte(o) && hojeISO > validadeAte(o);
function cabecalhoCliente(d, clientes) {
  const c = d.clienteId ? (clientes || []).find((x) => x.id === d.clienteId) : null;
  return { clienteId: c ? c.id : '', clienteNome: limpar(c ? c.nome : d.clienteNome, 80), clienteTelefone: limpar(c ? c.telefone : d.clienteTelefone, 30) };
}
export function criarOrcamento(d, { orcamentos = [], clientes = [], uidFn, hojeISO, horaAgora = '' }) {
  const status = STATUS_ORCAMENTO.includes(d.status) ? d.status : 'rascunho';
  const erro = validarOrcamento({ ...d, ...cabecalhoCliente(d, clientes) }, status); if (erro) return { ok: false, erro };
  if (!dataOk(hojeISO)) return { ok: false, erro: 'data' };
  const t = calcularTotais(d.itens, d.desconto);
  const o = {
    id: uidFn(), numero: proximoNumero(orcamentos), ...cabecalhoCliente(d, clientes),
    itens: d.itens.map((it) => ({ produtoId: it.produtoId || '', nome: limpar(it.nome, 120), quantidade: Number(it.quantidade), valorUnitario: reais(centavos(it.valorUnitario)) })),
    desconto: t.desconto, subtotal: t.subtotal, total: t.total, observacoes: limpar(d.observacoes, 600), validadeDias: Number(d.validadeDias) || VALIDADE_PADRAO_DIAS,
    status, criadoEm: hojeISO, hora: horaAgora, atualizadoEm: hojeISO, pedidoId: '',
    ...(status === 'enviado' ? { enviadoEm: hojeISO } : {}), ...(status === 'aprovado' ? { aprovadoEm: hojeISO } : {}),
  };
  return { ok: true, orcamento: o };
}
// Edita um orçamento que ainda não foi aprovado. Mantém número, id, data de criação e status.
export function atualizarOrcamento(o, d, { clientes = [], hojeISO }) {
  if (!podeEditarOrcamento(o)) return { ok: false, erro: 'aprovado' };
  const novo = { ...o, ...d, ...cabecalhoCliente({ ...o, ...d }, clientes) };
  const erro = validarOrcamento(novo, o.status); if (erro) return { ok: false, erro };
  const t = calcularTotais(novo.itens, novo.desconto);
  return { ok: true, orcamento: { ...novo, itens: novo.itens.map((it) => ({ produtoId: it.produtoId || '', nome: limpar(it.nome, 120), quantidade: Number(it.quantidade), valorUnitario: reais(centavos(it.valorUnitario)) })), desconto: t.desconto, subtotal: t.subtotal, total: t.total, observacoes: limpar(novo.observacoes, 600), validadeDias: Number(novo.validadeDias) || VALIDADE_PADRAO_DIAS, atualizadoEm: hojeISO } };
}
// Troca o status. Aprovado → volta só para "enviado" (reabrir) e só se ainda não virou pedido.
export function mudarStatusOrcamento(o, novo, hojeISO) {
  if (!o) return { ok: false, erro: 'orcamento' };
  if (!STATUS_ORCAMENTO.includes(novo)) return { ok: false, erro: 'status' };
  if (novo === o.status) return { ok: true, orcamento: o };
  if (o.status === 'aprovado' && o.pedidoId) return { ok: false, erro: 'tem_pedido' };
  if (o.status === 'aprovado' && novo === 'rascunho') return { ok: false, erro: 'reabrir_como_enviado' };
  const erro = validarOrcamento(o, novo); if (erro) return { ok: false, erro };
  const base = { ...o, status: novo, atualizadoEm: hojeISO };
  if (novo === 'enviado') base.enviadoEm = hojeISO; if (novo === 'aprovado') base.aprovadoEm = hojeISO;
  if (novo !== 'aprovado') delete base.aprovadoEm; if (novo === 'rascunho') delete base.enviadoEm;
  return { ok: true, orcamento: base };
}
// "Duplicar": nova cópia em rascunho, com número novo, para reaproveitar (ex.: mesmo cliente, outro mês).
export function duplicarOrcamento(o, { orcamentos, uidFn, hojeISO }) {
  return { ...o, id: uidFn(), numero: proximoNumero(orcamentos), status: 'rascunho', criadoEm: hojeISO, atualizadoEm: hojeISO, pedidoId: '', enviadoEm: undefined, aprovadoEm: undefined };
}

// ---------------------------------------------------------------- pedido (nasce de um orçamento aprovado)
export function gerarPedido(o, { pedidos = [], uidFn, hojeISO }) {
  if (!o || o.status !== 'aprovado') return { ok: false, erro: 'nao_aprovado' };
  const ja = (pedidos || []).find((p) => p.orcamentoId === o.id);
  if (o.pedidoId || ja) return { ok: false, erro: 'ja_tem_pedido', pedido: ja || null };
  const p = {
    id: uidFn(), numero: proximoNumero(pedidos), orcamentoId: o.id, orcamentoNumero: o.numero, clienteId: o.clienteId || '', clienteNome: o.clienteNome || '', clienteTelefone: o.clienteTelefone || '',
    itens: o.itens.map((it) => ({ ...it })), desconto: o.desconto, subtotal: o.subtotal, total: o.total, observacoes: o.observacoes || '', status: 'rascunho', criadoEm: hojeISO, atualizadoEm: hojeISO,
  };
  return { ok: true, pedido: p, orcamento: { ...o, pedidoId: p.id, atualizadoEm: hojeISO } };
}
// Pedido anda para frente ou volta um passo; datas de início/fim ficam registradas.
export function mudarStatusPedido(p, novo, hojeISO) {
  if (!p) return { ok: false, erro: 'pedido' };
  if (!STATUS_PEDIDO.includes(novo)) return { ok: false, erro: 'status' };
  if (novo === p.status) return { ok: true, pedido: p };
  const r = { ...p, status: novo, atualizadoEm: hojeISO };
  if (novo === 'em_andamento') { r.iniciadoEm = p.iniciadoEm || hojeISO; delete r.finalizadoEm; }
  if (novo === 'finalizado') { r.iniciadoEm = p.iniciadoEm || hojeISO; r.finalizadoEm = hojeISO; }
  if (novo === 'rascunho') { delete r.iniciadoEm; delete r.finalizadoEm; }
  return { ok: true, pedido: r };
}
export const contarPorStatus = (lista, statusLista) => Object.fromEntries(statusLista.map((s) => [s, (lista || []).filter((x) => x.status === s).length]));
export function filtrar(lista, { status = 'todos', busca = '' } = {}) {
  const k = norm(busca); const dig = k.replace(/\D/g, '');
  const casa = (x) => !k || norm(x.clienteNome).includes(k) || norm(x.observacoes).includes(k) || (dig !== '' && String(x.numero) === String(Number(dig))) || (x.itens || []).some((it) => norm(it.nome).includes(k));
  return (lista || []).filter((x) => (status === 'todos' || x.status === status) && casa(x)).sort((a, b) => (b.numero || 0) - (a.numero || 0));
}

// ---------------------------------------------------------------- WhatsApp
// Número do cliente → link wa.me (acrescenta o 55 do Brasil quando falta). Sem telefone, devolve '' (o app pede o número).
export function telefoneWhatsapp(tel) { const d = soDigitos(tel); if (d.length < 8) return ''; return d.startsWith('55') && d.length >= 12 ? d : '55' + d; }
// Sem número válido devolve '' (a tela então pede o telefone, em vez de abrir um WhatsApp sem destinatário).
export const linkWhatsapp = (tel, texto) => { const n = telefoneWhatsapp(tel); return n ? `https://wa.me/${n}?text=${encodeURIComponent(texto)}` : ''; };
// Texto da mensagem. `fmt` traz: t (tradução), brl, data. Assim a regra continua pura e a tela decide idioma e moeda.
export function textoWhatsapp(o, { loja = '', fmt }) {
  const { t, brl, data } = fmt; const nome = limpar(o.clienteNome, 80).split(' ')[0];
  const linhas = [nome ? t('Olá {0}!', [nome]) : t('Olá!'), loja ? t('Segue o orçamento {0} de {1}:', [rotuloNumero(o.numero), loja]) : t('Segue o orçamento {0}:', [rotuloNumero(o.numero)]), ''];
  for (const it of o.itens) linhas.push(`• ${String(it.quantidade).replace('.', ',')} x ${it.nome}: ${brl(subtotalItem(it))}`);
  linhas.push('');
  if (o.desconto > 0) linhas.push(t('Desconto: {0}', [brl(o.desconto)]));
  linhas.push(t('Total: {0}', [brl(o.total)]));
  const ate = validadeAte(o); if (ate) linhas.push(t('Válido até {0}.', [data(ate)]));
  if (o.observacoes) linhas.push('', o.observacoes);
  linhas.push('', t('Qualquer dúvida, é só responder esta mensagem. Obrigado!'));
  return linhas.join('\n');
}

// ---------------------------------------------------------------- dados da empresa (cabeçalho do PDF)
export function limparEmpresa(e) {
  const x = e || {}; const logo = typeof x.logo === 'string' && /^data:image\/(png|jpe?g);base64,/i.test(x.logo) && x.logo.length < 600000 ? x.logo : '';
  return { logo, nome: limpar(x.nome, 80), documento: limpar(x.documento, 30), telefone: limpar(x.telefone, 30), email: limpar(x.email, 80), endereco: limpar(x.endereco, 160), rodape: limpar(x.rodape, 200) };
}
