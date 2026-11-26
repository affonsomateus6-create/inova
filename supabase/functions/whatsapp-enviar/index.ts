// Edge Function "whatsapp-enviar": liga o app ao WhatsApp Business (API oficial da Meta). Exige usuário logado (verify_jwt).
// Guarda o token de cada usuário numa tabela que o app NÃO consegue ler (só esta função, com a chave de serviço do próprio Supabase).
// Responde sempre 200 com { ok, ... } para o app tratar o erro em português.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { tratar } from './logica.mjs';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, erro: 'metodo' }, 405);
  const url = Deno.env.get('SUPABASE_URL')!, anon = Deno.env.get('SUPABASE_ANON_KEY')!, servico = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const auth = req.headers.get('Authorization') ?? '';
  const quem = createClient(url, anon, { global: { headers: { Authorization: auth } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user } } = await quem.auth.getUser();
  if (!user) return json({ ok: false, erro: 'login' }, 401);
  let pedido: unknown = null;
  try { const t = await req.text(); if (t.length > 7_000_000) return json({ ok: false, erro: 'pdf_grande' }); pedido = JSON.parse(t); } catch { return json({ ok: false, erro: 'pedido' }); }
  const admin = createClient(url, servico, { auth: { persistSession: false, autoRefreshToken: false } });
  const uid = user.id;
  const db = {
    async lerConta() { const { data } = await admin.from('whatsapp_contas').select('*').eq('user_id', uid).maybeSingle(); return data ?? null; },
    async salvarConta(c: Record<string, unknown>) { const { error } = await admin.from('whatsapp_contas').upsert({ user_id: uid, ...c, atualizado_em: new Date().toISOString() }); if (error) throw error; },
    async removerConta() { await admin.from('whatsapp_contas').delete().eq('user_id', uid); },
    async contarEnvios(desde: string) { const { count } = await admin.from('whatsapp_envios').select('id', { count: 'exact', head: true }).eq('user_id', uid).gte('criado_em', desde); return count ?? 0; },
    async registrarEnvio(r: Record<string, unknown>) { await admin.from('whatsapp_envios').insert({ user_id: uid, ...r }); },
  };
  try { return json(await tratar(pedido as Record<string, unknown>, { usuarioId: uid, fetch, db })); }
  catch (_e) { return json({ ok: false, erro: 'interno' }); }
});
