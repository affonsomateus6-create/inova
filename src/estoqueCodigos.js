// =====================================================================================================================
// REGRAS DE NEGÓCIO do módulo de códigos de barras: achar produto, validar/gerar código, entrada de estoque pelo leitor
// e carrinho do caixa. Funções PURAS (recebem listas, devolvem listas novas) — testadas em testes/unit_estoque_codigos.mjs.
//
// CAMPOS que o INOVA grava no produto (dentro de `dados`; o Supabase os expõe como colunas geradas, ver migração 0006):
//   barcode        → o código que o leitor lê e que a etiqueta imprime (de fábrica OU interno)     → coluna barcode
//   barcodeTipo    → EAN13 | EAN8 | UPCA | CODE128                                                 → coluna barcode_type
//   codigoInterno  → preenchido SÓ quando foi o INOVA que gerou (Code 128, "INV"+8 dígitos)        → coluna internal_code
//   etiqueta       → true = produto liberado para impressão de etiqueta                            → coluna label_enabled
// `codigo` (o campo antigo, texto livre) continua existindo e também é aceito na leitura, para não perder cadastros antigos.
//
// REGRAS DE CONSISTÊNCIA:
//  • cada operação tem um `operacaoId`; os registros dela têm id derivado dele → refazer a mesma operação NÃO altera nada (idempotência),
//    e o banco tem índice único que também recusa a duplicata.
//  • estoque nunca fica negativo; a venda do carrinho só baixa o estoque quando CONFIRMADA e tudo é validado ANTES de mudar qualquer coisa.
// =====================================================================================================================
import { limparCodigo, codigoValido, chaveCodigo, tipoDoCodigo, pareceGtinComErro, gerarCodigoInterno, ehCodigoInterno } from './codigoBarras.js';

const inteiroPositivo = (n) => Number.isInteger(n) && n > 0;
const centavos = (v) => Math.round((Number(v) || 0) * 100);
const reais = (c) => c / 100;
export const FORMAS_CAIXA = ['Dinheiro', 'Pix', 'Cartão', 'Fiado'];

// ---------------- busca ----------------
// Códigos que identificam um produto, na ordem de prioridade.
export function codigosDoProduto(p) {
  const r = [];
  for (const c of [p && p.barcode, p && p.codigoInterno, p && p.codigo]) { const l = limparCodigo(c); if (l && !r.some((x) => chaveCodigo(x) === chaveCodigo(l))) r.push(l); }
  return r;
}
// Código que vai na etiqueta: o de barras/interno; na falta, o `codigo` antigo se ele puder virar código de barras.
export function codigoDeBarrasDe(p) {
  const a = limparCodigo(p && (p.barcode || p.codigoInterno)); if (a) return a;
  const b = limparCodigo(p && p.codigo); return codigoValido(b) ? b : '';
}
export function acharPorCodigo(products, lido) {
  const k = chaveCodigo(lido); if (!k) return [];
  return (products || []).filter((p) => codigosDoProduto(p).some((c) => chaveCodigo(c) === k));
}

// ---------------- validação / geração do código no cadastro ----------------
// Outro produto já usa esse código? (barcode, interno ou `codigo` antigo, sem diferenciar maiúscula; UPC-A = EAN-13).
export function produtoComMesmoCodigo(products, codigo, ignorarId) {
  const k = chaveCodigo(codigo); if (!k) return null;
  return (products || []).find((p) => p.id !== ignorarId && codigosDoProduto(p).some((c) => chaveCodigo(c) === k)) || null;
}
// Valida o texto digitado no campo "Código de barras". Devolve { ok, codigo, tipo, erro?, aviso? }.
export function validarBarcode(texto, products, ignorarId) {
  const codigo = limparCodigo(texto);
  if (!codigo) return { ok: true, codigo: '', tipo: null };
  if (!codigoValido(codigo)) return { ok: false, erro: 'formato' };
  const dup = produtoComMesmoCodigo(products, codigo, ignorarId);
  if (dup) return { ok: false, erro: 'duplicado', produto: dup };
  return { ok: true, codigo, tipo: tipoDoCodigo(codigo).tipo, aviso: pareceGtinComErro(codigo) ? 'digito' : null };
}
// Aplica o código ao produto (campos barcode / barcodeTipo / codigoInterno / etiqueta) mantendo tudo coerente.
// Código interno só vale se for o formato do INOVA e idêntico ao barcode; qualquer outro código tira o `codigoInterno`.
export function comCodigo(produto, codigo) {
  const c = limparCodigo(codigo);
  // IMPORTANTE: campos removidos ficam `undefined` (e não apagados do objeto), porque o app grava com { ...antigo, ...novo }: só `undefined`
  // sobrescreve o valor antigo (e o JSON não grava chaves undefined). Sem isso, trocar o código interno por um EAN deixaria o interno velho.
  if (!c) return { ...produto, barcode: undefined, barcodeTipo: undefined, codigoInterno: undefined, etiqueta: !!produto.etiqueta };
  const interno = ehCodigoInterno(c) && limparCodigo(produto.codigoInterno).toUpperCase() === c.toUpperCase();
  return { ...produto, barcode: c, barcodeTipo: interno ? 'CODE128' : tipoDoCodigo(c).tipo, codigoInterno: interno ? c : undefined, etiqueta: produto.etiqueta !== false };
}
// "Gerar código de barras": cria um código INTERNO exclusivo na empresa. Nunca sobrescreve um código que já existe (a menos que `substituir`).
// aleatorio injetável (testes). Devolve { ok, produto, codigo } | { ok:false, erro }.
export function gerarCodigoParaProduto(produto, products, { substituir = false, aleatorio = Math.random } = {}) {
  if (!produto) return { ok: false, erro: 'produto' };
  const atual = codigoDeBarrasDe(produto);
  if (atual && !substituir) return { ok: false, erro: 'ja_tem', codigo: atual };
  const usados = (products || []).flatMap((p) => codigosDoProduto(p));
  const codigo = gerarCodigoInterno(usados, aleatorio);
  if (!codigo) return { ok: false, erro: 'esgotado' };
  return { ok: true, codigo, produto: { ...comCodigo({ ...produto, codigoInterno: codigo }, codigo), etiqueta: true } };
}
// Gera para vários de uma vez, garantindo que nenhum repete (nem entre si).
export function gerarCodigosEmLote(products, ids, { aleatorio = Math.random } = {}) {
  let lista = products.slice(); const gerados = [];
  for (const id of ids) {
    const p = lista.find((x) => x.id === id); if (!p || codigoDeBarrasDe(p)) continue;
    const r = gerarCodigoParaProduto(p, lista, { aleatorio }); if (!r.ok) continue;
    lista = lista.map((x) => (x.id === id ? r.produto : x)); gerados.push({ id, codigo: r.codigo });
  }
  return { products: lista, gerados };
}
// Grupos de produtos que dividem o mesmo código (herança de cadastros antigos): para o usuário corrigir.
export function codigosRepetidos(products) {
  const m = new Map();
  for (const p of products || []) for (const c of codigosDoProduto(p)) { const k = chaveCodigo(c); if (!m.has(k)) m.set(k, new Set()); m.get(k).add(p.id); }
  return [...m.entries()].filter(([, s]) => s.size > 1).map(([k, s]) => ({ codigo: k, produtoIds: [...s] }));
}

// ---------------- entrada de estoque pelo leitor ----------------
export const idMovimento = (tipo, operacaoId, produtoId) => `${tipo === 'entrada' ? 'E' : 'S'}:${operacaoId}:${produtoId}`;
// Soma `quantidade` ao estoque e registra a entrada no histórico. Mesmo operacaoId+produto → não faz nada (repetida:true).
export function registrarEntrada(products, movs, { produtoId, quantidade, operacaoId, data, hora, usuario, origem = 'leitor' }) {
  const q = Number(quantidade);
  if (!operacaoId) return { ok: false, erro: 'operacao' };
  if (!inteiroPositivo(q)) return { ok: false, erro: 'quantidade' };
  if (q > 100000) return { ok: false, erro: 'quantidade_grande' };
  const p = (products || []).find((x) => x.id === produtoId); if (!p) return { ok: false, erro: 'produto' };
  const id = idMovimento('entrada', operacaoId, produtoId);
  if ((movs || []).some((m) => m.id === id)) return { ok: true, repetida: true, products, movs, estoqueAntes: p.estoque, estoqueDepois: p.estoque };
  const antes = Number(p.estoque) || 0; const depois = antes + q;
  const mov = { id, produtoId, tipo: 'entrada', origem, quantidade: q, saldoAntes: antes, saldoDepois: depois, operacaoId, data, hora, ...(usuario ? { usuario } : {}) };
  return { ok: true, repetida: false, products: products.map((x) => (x.id === produtoId ? { ...x, estoque: depois } : x)), movs: [...movs, mov], movimento: mov, estoqueAntes: antes, estoqueDepois: depois };
}

// ---------------- carrinho do caixa ----------------
// item do carrinho: { produtoId, quantidade }. O preço/nome vêm SEMPRE do cadastro atual (nada fica "congelado" no carrinho).
export const carrinhoVazio = () => [];
export function carrinhoAdicionar(cart, products, produtoId, qtd = 1) {
  const p = (products || []).find((x) => x.id === produtoId); if (!p) return { ok: false, erro: 'produto', cart };
  const q = Number(qtd); if (!inteiroPositivo(q)) return { ok: false, erro: 'quantidade', cart };
  const atual = cart.find((i) => i.produtoId === produtoId); const novaQtd = (atual ? atual.quantidade : 0) + q;
  const disp = Math.max(0, Number(p.estoque) || 0);
  if (novaQtd > disp) return { ok: false, erro: 'estoque', disponivel: disp, cart };
  if (!(Number(p.valorVenda) > 0)) return { ok: false, erro: 'sem_preco', cart };
  return { ok: true, cart: atual ? cart.map((i) => (i.produtoId === produtoId ? { ...i, quantidade: novaQtd } : i)) : [...cart, { produtoId, quantidade: novaQtd }], quantidade: novaQtd };
}
export function carrinhoAlterar(cart, products, produtoId, qtd) {
  const q = Number(qtd);
  if (!Number.isInteger(q) || q < 0) return { ok: false, erro: 'quantidade', cart };
  if (q === 0) return { ok: true, cart: cart.filter((i) => i.produtoId !== produtoId) };
  const p = (products || []).find((x) => x.id === produtoId); const disp = p ? Math.max(0, Number(p.estoque) || 0) : 0;
  if (q > disp) return { ok: false, erro: 'estoque', disponivel: disp, cart };
  return { ok: true, cart: cart.map((i) => (i.produtoId === produtoId ? { ...i, quantidade: q } : i)) };
}
export const carrinhoRemover = (cart, produtoId) => cart.filter((i) => i.produtoId !== produtoId);
// Linhas com nome/preço atuais + totais em CENTAVOS (sem erro de arredondamento). O desconto (R$) vale para a venda toda.
export function carrinhoResumo(cart, products, desconto = 0) {
  const linhas = cart.map((i) => { const p = (products || []).find((x) => x.id === i.produtoId); const unit = p ? centavos(p.valorVenda) : 0; return { ...i, produto: p || null, nome: p ? p.nome : '?', unitarioC: unit, subtotalC: unit * i.quantidade }; });
  const subtotalC = linhas.reduce((a, l) => a + l.subtotalC, 0); const descC = Math.min(Math.max(0, centavos(desconto)), subtotalC);
  return { linhas, itens: linhas.reduce((a, l) => a + l.quantidade, 0), subtotalC, descontoC: descC, totalC: subtotalC - descC, subtotal: reais(subtotalC), desconto: reais(descC), total: reais(subtotalC - descC) };
}
// Divide o desconto entre as linhas proporcionalmente (em centavos; a sobra vai para a última linha), para cada venda gravada fechar certinho.
function ratearDesconto(linhas, descontoC) {
  const base = linhas.reduce((a, l) => a + l.subtotalC, 0); if (!descontoC || !base) return linhas.map(() => 0);
  let resto = descontoC; const r = linhas.map((l, i) => { if (i === linhas.length - 1) return resto; const d = Math.floor((descontoC * l.subtotalC) / base); resto -= d; return d; });
  return r;
}
// Fecha a venda: SÓ aqui o estoque baixa. Valida tudo antes; se qualquer coisa falhar, NADA muda. Mesma operacaoId → não duplica.
// Cada produto do carrinho vira um registro de venda (mesmo formato do app: 1 produto por venda), ligados por `operacaoId`.
export function finalizarCarrinho({ cart, products, sales, movs, operacaoId, formaPagamento, clienteId = '', desconto = 0, data, hora, vendedor }) {
  if (!operacaoId) return { ok: false, erro: 'operacao' };
  if ((sales || []).some((s) => s.operacaoId === operacaoId)) return { ok: true, repetida: true, sales, products, movs };
  if (!cart || cart.length === 0) return { ok: false, erro: 'vazio' };
  if (!FORMAS_CAIXA.includes(formaPagamento)) return { ok: false, erro: 'forma' };
  if (formaPagamento === 'Fiado' && !clienteId) return { ok: false, erro: 'fiado_sem_cliente' };
  if (!(Number(desconto) >= 0)) return { ok: false, erro: 'desconto' };
  const res = carrinhoResumo(cart, products, desconto);
  if (centavos(desconto) > res.subtotalC) return { ok: false, erro: 'desconto' };
  const vistos = new Set();
  for (const l of res.linhas) {
    if (!l.produto) return { ok: false, erro: 'produto', produtoId: l.produtoId };
    if (vistos.has(l.produtoId)) return { ok: false, erro: 'duplicado_no_carrinho', produtoId: l.produtoId }; vistos.add(l.produtoId);
    if (!inteiroPositivo(l.quantidade)) return { ok: false, erro: 'quantidade', produtoId: l.produtoId };
    if (!(l.unitarioC > 0)) return { ok: false, erro: 'sem_preco', produtoId: l.produtoId, nome: l.nome };
    const disp = Math.max(0, Number(l.produto.estoque) || 0);
    if (l.quantidade > disp) return { ok: false, erro: 'estoque', produtoId: l.produtoId, nome: l.nome, disponivel: disp };
  }
  if (res.totalC <= 0) return { ok: false, erro: 'total_zero' };
  const rateio = ratearDesconto(res.linhas, res.descontoC);
  const novasVendas = res.linhas.map((l, i) => ({
    id: `V:${operacaoId}:${l.produtoId}`, clienteId, produtoId: l.produtoId, quantidade: l.quantidade, valorUnitario: reais(l.unitarioC), desconto: reais(rateio[i]),
    formaPagamento, data, hora, valorTotal: reais(l.subtotalC - rateio[i]), operacaoId, origem: 'caixa-leitor', ...(vendedor ? { vendedor } : {}),
  }));
  const novosMovs = res.linhas.map((l) => ({
    id: idMovimento('saida', operacaoId, l.produtoId), produtoId: l.produtoId, tipo: 'saida', origem: 'venda', quantidade: l.quantidade,
    saldoAntes: Number(l.produto.estoque) || 0, saldoDepois: (Number(l.produto.estoque) || 0) - l.quantidade, operacaoId, data, hora, ...(vendedor ? { usuario: vendedor } : {}),
  }));
  const porId = new Map(res.linhas.map((l) => [l.produtoId, l.quantidade]));
  return {
    ok: true, repetida: false, vendas: novasVendas, movimentos: novosMovs, total: res.total, itens: res.itens,
    sales: [...(sales || []), ...novasVendas], movs: [...(movs || []), ...novosMovs.filter((m) => !(movs || []).some((x) => x.id === m.id))],
    products: products.map((p) => (porId.has(p.id) ? { ...p, estoque: (Number(p.estoque) || 0) - porId.get(p.id) } : p)),
  };
}
