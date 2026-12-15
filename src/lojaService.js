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
export async function listarPedidos(limite = 200) {
  if (!supabase) return { ok: false, erro: 'rede' };
  const { data, error } = await supabase.from('pedidos_loja').select('*').order('criado_em', { ascending: false }).limit(limite);
  if (error) return { ok: false, erro: msgRede(error) ? 'rede' : 'interno' };
  return { ok: true, pedidos: data || [] };
}
export async function mudarStatusPedido(id, status) {
  if (!supabase) return { ok: false, erro: 'rede' };
  const { data, error } = await supabase.from('pedidos_loja').update({ status }).eq('id', id).select().maybeSingle();
  if (error) return { ok: false, erro: msgRede(error) ? 'rede' : 'interno' };
  return data ? { ok: true, pedido: data } : { ok: false, erro: 'interno' };
}
