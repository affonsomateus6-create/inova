// Edge Function "loja-asaas" (verify_jwt desligado: cada rota confere o que precisa por conta própria).
//   POST  { acao: 'conectar', chave, ambiente }   -> dono logado conecta a conta Asaas (a chave vai para o Vault; o app nunca a lê de volta)
//   POST  { acao: 'desconectar' }                 -> dono logado desconecta
//   POST  { acao: 'cobrar', pedido, documento }   -> cliente (sem login) pede o Pix/cartão do pedido dele (código do pedido = UUID aleatório)
//   POST  /webhook                                -> chamada do Asaas; só vale com o header asaas-access-token da loja; "pago" é conferido no próprio Asaas
// Responde 200 com { ok, ... } (exceto o webhook, que usa os códigos HTTP que o Asaas espera). Chaves e tokens nunca aparecem em resposta nem em log.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { URL_ASAAS, acaoConectar, acaoDesconectar, acaoCobrar, tratarWebhook } from './logica.mjs';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, erro: 'metodo' }, 405);
  const url = Deno.env.get('SUPABASE_URL')!, anon = Deno.env.get('SUPABASE_ANON_KEY')!, servico = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const admin = createClient(url, servico, { auth: { persistSession: false, autoRefreshToken: false } });

  // ---- portas: banco (funções do Postgres só do service_role) e Asaas (fetch com limite de tempo) ----
  const db = {
    async pedido(id: string) { const { data, error } = await admin.from('pedidos_loja').select('id,user_id,numero,status,pagamento,pagamento_status,total_centavos,expira_em,asaas_pagamento_id,asaas_fatura_url,cliente_nome,cliente_telefone').eq('id', id).maybeSingle(); if (error) throw error; return data; },
    async lerConexao(userId: string) { const { data, error } = await admin.rpc('loja_asaas_ler', { p_user: userId }); if (error) throw error; const l = Array.isArray(data) ? data[0] : data; return l && l.chave && l.token ? l : null; },
    async guardarConexao(userId: string, chave: string, token: string, ambiente: string, webhookId: string) { const { error } = await admin.rpc('loja_asaas_guardar', { p_user: userId, p_chave: chave, p_token: token, p_ambiente: ambiente, p_webhook_id: webhookId }); if (error) throw error; },
    async removerConexao(userId: string) { const { data, error } = await admin.rpc('loja_asaas_remover', { p_user: userId }); if (error) throw error; return data; },
    async vincular(pedidoId: string, pagamentoId: string, fatura: string) { const { data, error } = await admin.rpc('loja_vincular_cobranca', { p_pedido: pedidoId, p_pagamento: pagamentoId, p_fatura: fatura }); if (error) throw error; return data; },
    async confirmar(pedidoId: string, pagamentoId: string, valor: number) { const { data, error } = await admin.rpc('loja_confirmar_pagamento', { p_pedido: pedidoId, p_pagamento: pagamentoId, p_valor_centavos: valor }); if (error) throw error; return data; },
    async estornar(pedidoId: string, pagamentoId: string) { const { data, error } = await admin.rpc('loja_pagamento_estornado', { p_pedido: pedidoId, p_pagamento: pagamentoId }); if (error) throw error; return data; },
    async eventoVisto(eventoId: string) { const { data, error } = await admin.from('loja_pagamento_eventos').select('evento_id').eq('evento_id', eventoId).maybeSingle(); if (error) throw error; return !!data; },
    async registrarEvento(eventoId: string, pedidoId: string, tipo: string) { const { error } = await admin.rpc('loja_registrar_evento', { p_evento: eventoId, p_pedido: pedidoId, p_tipo: tipo }); if (error) throw error; },
    async nomeLoja(userId: string) { const { data } = await admin.from('lojas').select('nome').eq('user_id', userId).maybeSingle(); return data?.nome ?? ''; },
  };
  const asaas = async (cx: { chave: string; ambiente: 'producao' | 'sandbox' }, metodo: string, caminho: string, corpo?: unknown) => {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 20_000);
    try {
      const r = await fetch(URL_ASAAS[cx.ambiente] + caminho, {
        method: metodo, signal: ctl.signal, redirect: 'manual',
        headers: { access_token: cx.chave, 'User-Agent': 'INOVA-Loja/1.0', ...(corpo !== undefined ? { 'Content-Type': 'application/json' } : {}) },
        body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
      });
      let j: unknown = null; try { j = await r.json(); } catch { /* sem corpo */ }
      return { status: r.status, json: j };
    } catch { return { status: 0, json: null }; } finally { clearTimeout(t); }
  };

  const rota = new URL(req.url).pathname;
  let texto = ''; try { texto = await req.text(); } catch { return json({ ok: false, erro: 'pedido' }); }

  if (rota.endsWith('/webhook')) {
    try { const r = await tratarWebhook({ token: req.headers.get('asaas-access-token') ?? '', texto, db, asaas }); return json(r.corpo, r.status); }
    catch (_e) { return json({ ok: false }, 500); }   // erro nosso: o Asaas tenta de novo
  }

  let corpo: Record<string, unknown>; try { corpo = JSON.parse(texto || '{}'); } catch { return json({ ok: false, erro: 'pedido' }); }
  try {
    if (corpo.acao === 'cobrar') return json(await acaoCobrar({ corpo, db, asaas }));
    if (corpo.acao === 'conectar' || corpo.acao === 'desconectar') {
      const quem = createClient(url, anon, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false, autoRefreshToken: false } });
      const { data: { user } } = await quem.auth.getUser();
      if (!user) return json({ ok: false, erro: 'login' }, 401);
      if (corpo.acao === 'desconectar') return json(await acaoDesconectar({ user, db, asaas }));
      const { data: acesso } = await quem.rpc('inova_meu_acesso');   // só conta com teste vigente ou assinatura em dia
      if (!acesso || acesso.liberado !== true) return json({ ok: false, erro: 'sem_acesso' });
      return json(await acaoConectar({ user: { id: user.id, email: user.email }, corpo, urlWebhook: `${url}/functions/v1/loja-asaas/webhook`, db, asaas }));
    }
    return json({ ok: false, erro: 'acao' });
  } catch (_e) { return json({ ok: false, erro: 'interno' }); }
});
