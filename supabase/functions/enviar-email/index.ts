// Edge Function "enviar-email": manda e-mails do INOVA pelo Resend. Exige usuário logado (verify_jwt) e só envia para o e-mail DA PRÓPRIA pessoa logada.
// Segredos (Supabase → Edge Functions → Secrets): RESEND_API_KEY (obrigatório); EMAIL_REMETENTE, APP_URL, SUPORTE_URL (opcionais).
// Responde sempre 200 com { ok, ... }: falha de e-mail nunca pode atrapalhar o cadastro.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { tratar } from './logica.mjs';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, erro: 'metodo' }, 405);
  const url = Deno.env.get('SUPABASE_URL')!, anon = Deno.env.get('SUPABASE_ANON_KEY')!, servico = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const quem = createClient(url, anon, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user } } = await quem.auth.getUser();
  if (!user) return json({ ok: false, erro: 'login' }, 401);
  let pedido: unknown = null;
  try { pedido = JSON.parse(await req.text()); } catch { return json({ ok: false, erro: 'pedido' }); }
  const admin = createClient(url, servico, { auth: { persistSession: false, autoRefreshToken: false } });
  const db = {
    async jaEnviou(uid: string, tipo: string) { const { data } = await admin.from('email_envios').select('tipo').eq('user_id', uid).eq('tipo', tipo).maybeSingle(); return !!data; },
    async registrar(uid: string, tipo: string, id: string | null) { await admin.from('email_envios').upsert({ user_id: uid, tipo, resend_id: id }); },
  };
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  let nome = String(meta.nome ?? meta.name ?? meta.full_name ?? '');
  if (!nome) { const { data } = await admin.from('perfis').select('nome').eq('user_id', user.id).maybeSingle(); nome = String(data?.nome ?? ''); }
  const env = { RESEND_API_KEY: Deno.env.get('RESEND_API_KEY') ?? '', EMAIL_REMETENTE: Deno.env.get('EMAIL_REMETENTE') ?? '', APP_URL: Deno.env.get('APP_URL') ?? '', SUPORTE_URL: Deno.env.get('SUPORTE_URL') ?? '' };
  try { return json(await tratar(pedido as Record<string, unknown>, { usuario: { id: user.id, email: user.email ?? '', nome, criadoEm: user.created_at }, env, fetch, db })); }
  catch (_e) { return json({ ok: false, erro: 'interno' }); }
});
