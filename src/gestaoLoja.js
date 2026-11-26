// Regras (sem React) de: categorias, fornecedores do produto, estoque mínimo/máximo, ranking de giro (mais/menos vendidos),
// retiradas para uso pessoal e histórico de vendas com acréscimo de produtos. Funções puras: recebem dados, devolvem dados novos
// (nunca alteram o que receberam), para poderem ser testadas sem tela. O App só liga o resultado aos estados.
import { finalizarCarrinho, carrinhoResumo, FORMAS_CAIXA } from './estoqueCodigos.js';

export const norm = (t) => String(t == null ? '' : t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const centavos = (n) => Math.round((Number(n) || 0) * 100);
const reais = (c) => Math.round(c) / 100;
const limparNome = (t, max) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, max);

// ---------------------------------------------------------------- categorias
// O produto guarda só o NOME da categoria (campo `categoria`, como sempre foi). A lista `categorias` ([{id, nome}]) serve para
// categorias que ainda não têm produto e para renomear/excluir. O que aparece é a união das duas, sem repetir (maiúsculas/acentos não diferenciam).
export const idCategoria = (nome) => 'cat:' + norm(nome);
export function listarCategorias(categorias, products) {
  const mapa = new Map();   // chave normalizada -> { nome, produtos[] }
  const pega = (nome) => { const k = norm(nome); if (!k) return null; if (!mapa.has(k)) mapa.set(k, { chave: k, id: 'cat:' + k, nome: limparNome(nome, 40), produtos: [] }); return mapa.get(k); };
  for (const c of categorias || []) pega(c && c.nome);
  const sem = [];
  for (const p of products || []) { const g = pega(p.categoria); if (g) g.produtos.push(p); else sem.push(p); }
  const lista = [...mapa.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return { categorias: lista, semCategoria: sem };
}
export function criarCategoria(categorias, products, nomeBruto) {
  const nome = limparNome(nomeBruto, 40); if (!nome) return { ok: false, erro: 'vazio' };
  if (listarCategorias(categorias, products).categorias.some((c) => c.chave === norm(nome))) return { ok: false, erro: 'existe' };
  return { ok: true, categorias: [...(categorias || []), { id: idCategoria(nome), nome }], nome };
}
export function renomearCategoria(categorias, products, antigo, novoBruto) {
  const novo = limparNome(novoBruto, 40); if (!novo) return { ok: false, erro: 'vazio' };
  const ka = norm(antigo), kn = norm(novo);
  const existentes = listarCategorias(categorias, products).categorias;
  if (!existentes.some((c) => c.chave === ka)) return { ok: false, erro: 'nao_achou' };
  if (kn !== ka && existentes.some((c) => c.chave === kn)) return { ok: false, erro: 'existe' };
  const outras = (categorias || []).filter((c) => norm(c.nome) !== ka);
  return { ok: true, nome: novo, categorias: [...outras, { id: idCategoria(novo), nome: novo }], products: (products || []).map((p) => (norm(p.categoria) === ka ? { ...p, categoria: novo } : p)) };
}
// Excluir a categoria NÃO apaga produto: eles ficam "sem categoria".
export function excluirCategoria(categorias, products, nome) {
  const k = norm(nome);
  return { ok: true, categorias: (categorias || []).filter((c) => norm(c.nome) !== k), products: (products || []).map((p) => (norm(p.categoria) === k ? { ...p, categoria: '' } : p)) };
}
export function moverProdutoDeCategoria(products, produtoId, nome) {
  return (products || []).map((p) => (p.id === produtoId ? { ...p, categoria: limparNome(nome, 40) } : p));
}

// ---------------------------------------------------------------- fornecedores do produto
// O produto guarda `fornecedorIds` (lista de ids de `fornecedores`). Renomear o fornecedor muda o nome em todo lugar, porque tudo aponta pelo id.
export const fornecedoresDoProduto = (p, fornecedores) => { const ids = (p && p.fornecedorIds) || []; return (fornecedores || []).filter((f) => ids.includes(f.id)); };
export const produtosDoFornecedor = (fornecedorId, products) => (products || []).filter((p) => ((p.fornecedorIds) || []).includes(fornecedorId));
export function vincularFornecedor(products, produtoId, fornecedorId, ligado) {
  return (products || []).map((p) => {
    if (p.id !== produtoId) return p; const atual = p.fornecedorIds || [];
    const novo = ligado ? (atual.includes(fornecedorId) ? atual : [...atual, fornecedorId]) : atual.filter((x) => x !== fornecedorId);
    return { ...p, fornecedorIds: novo };
  });
}
export function nomeFornecedorDuplicado(fornecedores, nome, ignorarId) { const k = norm(nome); return (fornecedores || []).some((f) => f.id !== ignorarId && norm(f.nome) === k); }
export function criarFornecedorRapido(fornecedores, nomeBruto, uidFn, hoje) {
  const nome = limparNome(nomeBruto, 80); if (!nome) return { ok: false, erro: 'vazio' };
  if (nomeFornecedorDuplicado(fornecedores, nome)) return { ok: false, erro: 'existe', existente: (fornecedores || []).find((f) => norm(f.nome) === norm(nome)) };
  const f = { id: uidFn(), nome, contato: '', telefone: '', whatsapp: '', email: '', endereco: '', produtosFornecidos: '', obs: '', ativo: true, criadoEm: hoje };
  return { ok: true, fornecedor: f, fornecedores: [...(fornecedores || []), f] };
}
// Troca o nome do fornecedor. Também corrige o nome COPIADO nas contas a pagar (`fornecedorNome`), para não ficar nome velho em lugar nenhum.
export function renomearFornecedor(fornecedores, contasPagar, id, novoBruto) {
  const nome = limparNome(novoBruto, 80); if (!nome) return { ok: false, erro: 'vazio' };
  if (!(fornecedores || []).some((f) => f.id === id)) return { ok: false, erro: 'nao_achou' };
  if (nomeFornecedorDuplicado(fornecedores, nome, id)) return { ok: false, erro: 'existe' };
  return {
    ok: true, nome, fornecedores: fornecedores.map((f) => (f.id === id ? { ...f, nome } : f)),
    contasPagar: (contasPagar || []).map((c) => (c.fornecedorId === id && c.fornecedorNome !== undefined ? { ...c, fornecedorNome: nome } : c)),
  };
}
// Ao excluir um fornecedor, tira o vínculo dele dos produtos (para não sobrar id solto).
export const desvincularFornecedorDeTodos = (products, fornecedorId) => (products || []).map((p) => ((p.fornecedorIds || []).includes(fornecedorId) ? { ...p, fornecedorIds: p.fornecedorIds.filter((x) => x !== fornecedorId) } : p));

// ---------------------------------------------------------------- estoque mínimo / máximo
export const MINIMO_PADRAO = 5;   // regra que já existia no app: "estoque baixo" = 5 ou menos, enquanto o produto não tiver mínimo próprio
const numOuNulo = (v) => (v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));
export const minimoDe = (p) => { const m = numOuNulo(p && p.estoqueMinimo); return m === null ? MINIMO_PADRAO : m; };
export const maximoDe = (p) => numOuNulo(p && p.estoqueMaximo);
export function validarMinMax(minBruto, maxBruto) {
  const mi = numOuNulo(minBruto), ma = numOuNulo(maxBruto);
  if (mi !== null && (!Number.isInteger(mi) || mi < 0)) return { ok: false, erro: 'minimo' };
  if (ma !== null && (!Number.isInteger(ma) || ma < 0)) return { ok: false, erro: 'maximo' };
  if (mi !== null && ma !== null && ma < mi) return { ok: false, erro: 'maximo_menor' };
  return { ok: true, minimo: mi, maximo: ma };
}
// 'zerado' | 'baixo' (no mínimo ou abaixo) | 'acima' (passou do máximo) | 'ok'
export function nivelEstoque(p) {
  const e = Number(p && p.estoque) || 0; const ma = maximoDe(p);
  if (e <= 0) return 'zerado'; if (e <= minimoDe(p)) return 'baixo'; if (ma !== null && e > ma) return 'acima'; return 'ok';
}
// Quanto comprar para voltar ao máximo (só quando está no mínimo ou abaixo e o máximo foi definido).
export function sugestaoReposicao(p) { const ma = maximoDe(p); const e = Number(p && p.estoque) || 0; if (ma === null || e > minimoDe(p)) return 0; return Math.max(0, ma - e); }
export const produtosParaRepor = (products) => (products || []).filter((p) => { const n = nivelEstoque(p); return n === 'zerado' || n === 'baixo'; });

// ---------------------------------------------------------------- giro: o que mais e o que menos sai
// Soma as unidades vendidas por produto no período [desde, ate] (datas AAAA-MM-DD, inclusive). Produto que não vendeu nada entra com 0
// (é justamente o "que menos sai"). Ordena do mais para o menos vendido; empate: maior receita primeiro, depois nome.
export function rankingGiro(sales, products, { desde, ate } = {}) {
  const mapa = new Map((products || []).map((p) => [p.id, { produtoId: p.id, nome: p.nome, quantidade: 0, receitaC: 0, ultimaVenda: '' }]));
  for (const s of sales || []) {
    if (desde && s.data < desde) continue; if (ate && s.data > ate) continue; const l = mapa.get(s.produtoId); if (!l) continue;
    l.quantidade += Number(s.quantidade) || 0; l.receitaC += centavos(s.valorTotal); if (!l.ultimaVenda || s.data > l.ultimaVenda) l.ultimaVenda = s.data;
  }
  const linhas = [...mapa.values()].map((l) => ({ ...l, receita: reais(l.receitaC) })).sort((a, b) => b.quantidade - a.quantidade || b.receitaC - a.receitaC || a.nome.localeCompare(b.nome, 'pt-BR'));
  const vendidos = linhas.filter((l) => l.quantidade > 0);
  return {
    linhas, maisVendido: vendidos[0] || null,
    menosVendido: linhas.length > 0 && vendidos.length < linhas.length ? [...linhas].reverse().find((l) => l.quantidade === 0) : (vendidos.length ? vendidos[vendidos.length - 1] : null),
    semVenda: linhas.filter((l) => l.quantidade === 0), totalUnidades: linhas.reduce((a, l) => a + l.quantidade, 0),
  };
}
export function periodoGiro(tipo, hoje) {   // 'mes' | '30' | '90' | 'tudo'
  const [a, m] = hoje.split('-'); const soma = (iso, n) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  if (tipo === 'mes') return { desde: `${a}-${m}-01`, ate: hoje }; if (tipo === '30') return { desde: soma(hoje, -29), ate: hoje }; if (tipo === '90') return { desde: soma(hoje, -89), ate: hoje }; return {};
}

// ---------------------------------------------------------------- retiradas para uso pessoal
export const MOTIVOS_RETIRADA = ['Lanche', 'Almoço', 'Transporte', 'Contas de casa', 'Outros'];
export function validarRetirada({ valor, data, motivo }, hojeISO) {
  if (!(centavos(valor) > 0)) return 'valor'; if (centavos(valor) > 100000000) return 'valor_alto';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(data || '')) || Number.isNaN(new Date(data + 'T00:00:00').getTime())) return 'data';
  if (hojeISO && data > hojeISO) return 'data_futura'; if (String(motivo || '').length > 60) return 'motivo'; return '';
}
export function criarRetirada({ valor, data, hora = '', motivo = '', obs = '' }, uidFn, hojeISO) {
  const erro = validarRetirada({ valor, data, motivo }, hojeISO); if (erro) return { ok: false, erro };
  return { ok: true, retirada: { id: uidFn(), valor: reais(centavos(valor)), data, hora, motivo: limparNome(motivo, 60) || 'Outros', obs: limparNome(obs, 140), tipo: 'uso_pessoal' } };
}
export function resumoRetiradas(retiradas, mes) {   // mes = 'AAAA-MM'
  const doMes = (retiradas || []).filter((r) => String(r.data).slice(0, 7) === mes).sort((a, b) => (b.data + (b.hora || '')).localeCompare(a.data + (a.hora || '')));
  const por = new Map(); let totalC = 0;
  for (const r of doMes) { totalC += centavos(r.valor); por.set(r.motivo || 'Outros', (por.get(r.motivo || 'Outros') || 0) + centavos(r.valor)); }
  return { mes, total: reais(totalC), quantidade: doMes.length, lista: doMes, porMotivo: [...por.entries()].map(([motivo, c]) => ({ motivo, total: reais(c) })).sort((a, b) => b.total - a.total) };
}
export const mesesComRetiradas = (retiradas) => [...new Set((retiradas || []).map((r) => String(r.data).slice(0, 7)))].sort().reverse();
export function mesAnterior(mes, n = 1) { const [a, m] = mes.split('-').map(Number); const d = new Date(a, m - 1 - n, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }

// ---------------------------------------------------------------- histórico de vendas e acréscimo de produtos
// Uma "venda" = o conjunto de linhas com o mesmo `grupoId` (acréscimos) ou `operacaoId` (caixa) ou, se não tiver nenhum, a própria linha.
export const chaveVenda = (s) => s.grupoId || s.operacaoId || s.id;
export function agruparVendas(sales) {
  const mapa = new Map();
  for (const s of sales || []) {
    const k = chaveVenda(s); if (!mapa.has(k)) mapa.set(k, { chave: k, itens: [], data: s.data, hora: s.hora || '', clienteId: s.clienteId || '', vendedor: s.vendedor || '' });
    const g = mapa.get(k); g.itens.push(s); if ((s.data + (s.hora || '')) < (g.data + g.hora)) { g.data = s.data; g.hora = s.hora || ''; }
    if (!g.clienteId && s.clienteId) g.clienteId = s.clienteId;
  }
  return [...mapa.values()].map((g) => ({ ...g, total: reais(g.itens.reduce((a, s) => a + centavos(s.valorTotal), 0)), unidades: g.itens.reduce((a, s) => a + (Number(s.quantidade) || 0), 0), formas: [...new Set(g.itens.flatMap((s) => partesPagamento(s).map((x) => x.forma)))], acrescentada: g.itens.some((s) => s.acrescimo) }))
    .sort((a, b) => (b.data + b.hora).localeCompare(a.data + a.hora));
}
// Acrescenta produtos a uma venda que já existe, SEM cadastrar tudo de novo: as linhas novas herdam o cliente e o grupo da venda.
// Usa a mesma regra do caixa (confere estoque, uma baixa só por operação, fiado exige cliente). `acrescimoId` identifica esta ação:
// repetir o mesmo id não soma duas vezes.
export function acrescentarAVenda({ grupo, cart, products, sales, movs, acrescimoId, formaPagamento, data, hora, vendedor }) {
  if (!grupo || !grupo.chave) return { ok: false, erro: 'venda' };
  if (!acrescimoId) return { ok: false, erro: 'operacao' };
  const forma = FORMAS_CAIXA.includes(formaPagamento) ? formaPagamento : 'Dinheiro';
  const r = finalizarCarrinho({ cart, products, sales, movs, operacaoId: `A:${grupo.chave}:${acrescimoId}`, formaPagamento: forma, clienteId: grupo.clienteId || '', desconto: 0, data, hora, vendedor });
  if (!r.ok || r.repetida) return r;
  const marcar = (v) => ({ ...v, grupoId: grupo.chave, acrescimo: true, origem: 'acrescimo' });
  const vendas = r.vendas.map(marcar);
  return { ...r, vendas, sales: [...(sales || []), ...vendas] };
}

// ---------------------------------------------------------------- pagamento dividido em duas formas (ex.: R$ 30 no Pix + R$ 20 em dinheiro)
// A venda guarda `pagamentos: [{forma, valor}, ...]` (a soma TEM que fechar com o valor total) e `formaPagamento: 'Misto'`.
// Venda antiga/normal não tem `pagamentos`: vale uma parte só, com a forma e o total dela. Todo somatório do app (recebido, fiado, por forma)
// passa por estas funções, então venda dividida e venda normal convivem sem mudar nada do que já existia.
export function partesPagamento(s) {
  const a = s && s.pagamentos;
  if (Array.isArray(a) && a.length) return a.map((p) => ({ forma: p.forma, valor: reais(centavos(p.valor)) }));
  return [{ forma: s ? s.formaPagamento : '', valor: reais(centavos(s && s.valorTotal)) }];
}
export const ehDividida = (s) => Array.isArray(s && s.pagamentos) && s.pagamentos.length > 1;
export const valorNaForma = (s, forma) => reais(partesPagamento(s).filter((p) => p.forma === forma).reduce((acc, p) => acc + centavos(p.valor), 0));
export const valorFiado = (s) => valorNaForma(s, 'Fiado');
export const valorRecebidoNaHora = (s) => reais(centavos(s && s.valorTotal) - centavos(valorFiado(s)));
// Quanto sobra para a 2ª forma depois de digitar o valor da 1ª (nunca negativo).
export const restoDaDivisao = (total, valorA) => reais(Math.max(0, centavos(total) - centavos(valorA)));
export function validarDivisao(total, partes, { clienteId = '' } = {}) {
  const lista = (partes || []).map((p) => ({ forma: p && p.forma, valor: reais(centavos(p && p.valor)) }));
  if (lista.length !== 2) return { ok: false, erro: 'quantidade' };
  if (!(centavos(total) > 0)) return { ok: false, erro: 'total' };
  if (lista.some((p) => !FORMAS_CAIXA.includes(p.forma))) return { ok: false, erro: 'forma' };
  if (lista[0].forma === lista[1].forma) return { ok: false, erro: 'forma_repetida' };
  if (lista.some((p) => !(centavos(p.valor) > 0))) return { ok: false, erro: 'valor' };
  const soma = lista.reduce((acc, p) => acc + centavos(p.valor), 0);
  if (soma !== centavos(total)) return { ok: false, erro: 'soma', diferenca: reais(centavos(total) - soma) };
  if (lista.some((p) => p.forma === 'Fiado') && !clienteId) return { ok: false, erro: 'fiado_sem_cliente' };
  return { ok: true, partes: lista };
}

// ---------------------------------------------------------------- entradas de dinheiro no caixa (troco, reforço, aporte do dono)
// NÃO são venda nem lucro: é dinheiro que o dono coloca no caixa. Ficam separadas de vendas, recebido e lucro.
export const MOTIVOS_ENTRADA = ['Troco', 'Reforço de caixa', 'Aporte do dono', 'Outros'];
export function criarEntrada({ valor, data, hora = '', motivo = '', obs = '' }, uidFn, hojeISO) {
  const erro = validarRetirada({ valor, data, motivo }, hojeISO); if (erro) return { ok: false, erro };
  return { ok: true, entrada: { id: uidFn(), valor: reais(centavos(valor)), data, hora, motivo: limparNome(motivo, 60) || 'Troco', obs: limparNome(obs, 140), tipo: 'entrada_caixa' } };
}
export const resumoEntradas = (entradas, mes) => resumoRetiradas(entradas, mes);
// Dinheiro físico esperado no caixa no mês: o que entrou (troco/aportes) + vendas e pagamentos de dívida recebidos EM DINHEIRO − retiradas.
// É uma estimativa (não sabe o troco devolvido a clientes): serve para conferir o caixa, não é contabilidade.
export function caixaDinheiroDoMes({ sales, payments, entradas, retiradas }, mes) {
  const noMes = (d) => String(d || '').slice(0, 7) === mes;
  const ent = (entradas || []).filter((x) => noMes(x.data)).reduce((a, x) => a + centavos(x.valor), 0);
  const ret = (retiradas || []).filter((x) => noMes(x.data)).reduce((a, x) => a + centavos(x.valor), 0);
  const vend = (sales || []).filter((x) => noMes(x.data)).reduce((a, x) => a + centavos(valorNaForma(x, 'Dinheiro')), 0);
  const pag = (payments || []).filter((x) => noMes(x.data) && x.formaPagamento === 'Dinheiro').reduce((a, x) => a + centavos(x.valor), 0);
  return { mes, entradas: reais(ent), vendasDinheiro: reais(vend), pagamentosDinheiro: reais(pag), retiradas: reais(ret), saldo: reais(ent + vend + pag - ret) };
}
export { carrinhoResumo };
