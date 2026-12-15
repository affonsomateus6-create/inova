// LOJA ONLINE — conversa com o Supabase.
//  • Cliente (página pública, sem login): só chama as funções loja_publica, loja_fotos e loja_criar_pedido. Nunca lê tabela.
//  • Dono (logado): lê/grava a própria loja (tabela `lojas`) e lê os pedidos / muda a situação (tabela `pedidos_loja`); o banco (RLS) limita ao próprio dono.
import { supabase } from './supabase';

const sem = () => ({ ok: false, erro: 'rede' });
const msgRede = (e) => !!e && (e.name === 'TypeError' || /fetch|network|Failed to/i.test(String(e.message || '')));

// ---------- cliente ----------
export async function carregarLoja(slug) {
  if (!supabase) return sem();
  try {
    const { data, error } = await supabase.rpc('loja_publica', { p_slug: slug });
    if (error) return msgRede(error) ? sem() : { ok: false, erro: 'interno' };
    return data && data.ok ? data : { ok: false, erro: (data && data.erro) || 'nao_encontrada' };
  } catch (e) { return sem(); }
}
// Fotos em lotes de até 12 ids; devolve { id: "data:image/..." }.
// Capa e banners (imagens grandes) vêm separados, depois da primeira tela, e só de loja ativa.
export async function carregarMidia(slug) {
  if (!supabase) return { ok: false, capa: '', banners: [] };
  try {
    const { data, error } = await supabase.rpc('loja_midia', { p_slug: slug });
    return error || !data || !data.ok ? { ok: false, capa: '', banners: [] } : { ok: true, capa: typeof data.capa === 'string' ? data.capa : '', banners: Array.isArray(data.banners) ? data.banners : [] };
  } catch (e) { return { ok: false, capa: '', banners: [] }; }
}
export async function carregarFotos(slug, ids) {
  if (!supabase || !ids || !ids.length) return {};
  try {
    const { data, error } = await supabase.rpc('loja_fotos', { p_slug: slug, p_ids: ids.slice(0, 12) });
    return error || !data || typeof data !== 'object' ? {} : data;
  } catch (e) { return {}; }
}
// itens: [{id, qtd}] — o PREÇO nunca vai: o banco usa o do produto.
export async function enviarPedido(slug, { cliente, itens, tipo, endereco, pagamento, trocoPara, obs }) {
  if (!supabase) return sem();
  try {
    const { data, error } = await supabase.rpc('loja_criar_pedido', {
      p_slug: slug, p_cliente: { nome: cliente.nome, telefone: cliente.telefone }, p_itens: itens, p_tipo: tipo,
      p_endereco: tipo === 'entrega' ? endereco : null, p_pagamento: pagamento, p_troco_para: trocoPara > 0 ? Math.round(trocoPara) : null, p_obs: obs || '',
    });
    if (error) return msgRede(error) ? sem() : { ok: false, erro: 'interno' };
    return data && typeof data === 'object' ? data : { ok: false, erro: 'interno' };
  } catch (e) { return sem(); }
}

// Situação do pedido para o cliente acompanhar o pagamento (só pelo código do pedido, que é aleatório). Nunca devolve dados pessoais.
export async function pedidoSituacao(id) {
  if (!supabase) return sem();
  try {
    const { data, error } = await supabase.rpc('loja_pedido_situacao', { p_id: id });
    if (error) return msgRede(error) ? sem() : { ok: false, erro: 'interno' };
    return data && typeof data === 'object' ? data : { ok: false, erro: 'interno' };
  } catch (e) { return sem(); }
}
// Pede o Pix/cartão do pedido ao servidor (Edge Function). O VALOR vem do pedido salvo no banco; o navegador só diz qual pedido e o CPF/CNPJ do pagador.
export async function cobrarPedido(pedidoId, documento) {
  if (!supabase) return sem();
  try {
    const { data, error } = await supabase.functions.invoke('loja-asaas', { body: { acao: 'cobrar', pedido: pedidoId, documento } });
    if (error) return msgRede(error) ? sem() : { ok: false, erro: 'provedor_indisponivel' };
    return data && typeof data === 'object' ? data : { ok: false, erro: 'provedor_indisponivel' };
  } catch (e) { return sem(); }
}

// ---------- dono ----------
export async function carregarMinhaLoja() {
  if (!supabase) return { ok: false, erro: 'rede' };
  const { data, error } = await supabase.from('lojas').select('*').maybeSingle();
  if (error) return { ok: false, erro: msgRede(error) ? 'rede' : 'interno' };
  return { ok: true, loja: data || null };
}
export async function slugLivre(slug) {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc('loja_slug_livre', { p_slug: slug });
  return !error && data === true;
}
// valor = o que validarConfigLoja() devolve em .valor. O user_id é do próprio token (DEFAULT auth.uid()).
export async function salvarMinhaLoja(valor) {
  if (!supabase) return { ok: false, erro: 'rede' };
  const { data, error } = await supabase.from('lojas').upsert(valor, { onConflict: 'user_id' }).select().maybeSingle();
  if (error) return { ok: false, erro: error.code === '23505' ? 'slug_em_uso' : msgRede(error) ? 'rede' : 'interno' };
  return { ok: true, loja: data };
}
export async function asaasStatus() {
  if (!supabase) return { ok: false, erro: 'rede' };
  try {
    const { data, error } = await supabase.rpc('loja_asaas_status');
    if (error) return { ok: false, erro: msgRede(error) ? 'rede' : 'interno' };
    return { ok: true, conectado: !!(data && data.conectado), ambiente: data && data.ambiente, conectado_em: data && data.conectado_em };
  } catch (e) { return { ok: false, erro: 'rede' }; }
}
// A chave vai UMA vez, por HTTPS, para a Edge Function guardar no cofre do servidor. Ela nunca volta para o app.
export async function asaasConectar(chave, ambiente) {
  if (!supabase) return sem();
  try {
    const { data, error } = await supabase.functions.invoke('loja-asaas', { body: { acao: 'conectar', chave, ambiente } });
    if (error) return msgRede(error) ? sem() : { ok: false, erro: 'interno' };
    return data && typeof data === 'object' ? data : { ok: false, erro: 'interno' };
  } catch (e) { return sem(); }
}
export async function asaasDesconectar() {
  if (!supabase) return sem();
  try {
    const { data, error } = await supabase.functions.invoke('loja-asaas', { body: { acao: 'desconectar' } });
    if (error) return msgRede(error) ? sem() : { ok: false, erro: 'interno' };
    return data && typeof data === 'object' ? data : { ok: false, erro: 'interno' };
  } catch (e) { return sem(); }
}
export async function listarPedidos(limite = 200) {
  if (!supabase) return { ok: false, erro: 'rede' };
  try { await supabase.rpc('loja_expirar_meus'); } catch (e) { /* sem rede: a lista abaixo também falha e avisa */ }   // pedidos online sem pagamento no prazo são cancelados antes de listar
  const { data, error } = await supabase.from('pedidos_loja').select('*').order('criado_em', { ascending: false }).limit(limite);
  if (error) return { ok: false, erro: msgRede(error) ? 'rede' : 'interno' };
  return { ok: true, pedidos: data || [] };
}
// As mudanças do pedido passam por funções do banco (que conferem as passagens permitidas, o pagamento e o estoque).
async function chamar(nome, args) {
  if (!supabase) return { ok: false, erro: 'rede' };
  const { data, error } = await supabase.rpc(nome, args);
  if (error) return { ok: false, erro: msgRede(error) ? 'rede' : 'interno' };
  return data && typeof data === 'object' ? data : { ok: false, erro: 'interno' };
}
export const mudarStatusPedido = (id, status) => chamar('loja_pedido_status', { p_id: id, p_status: status });
export const marcarPedidoPago = (id) => chamar('loja_marcar_pago', { p_id: id });
export async function estoquePendente() {
  if (!supabase) return { ok: false, erro: 'rede', itens: [] };
  const { data, error } = await supabase.rpc('loja_estoque_pendente');
  if (error) return { ok: false, erro: msgRede(error) ? 'rede' : 'interno', itens: [] };
  return { ok: true, itens: Array.isArray(data) ? data : [] };
}
export const confirmarEstoque = (id, acao) => chamar('loja_estoque_confirmar', { p_id: id, p_acao: acao });
export async function marcarVistos(ids) {
  if (!supabase || !Array.isArray(ids) || !ids.length) return { ok: !!supabase };
  const { error } = await supabase.rpc('loja_marcar_visto', { p_ids: ids });
  return { ok: !error };
}
