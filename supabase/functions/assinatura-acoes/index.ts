// Edge Function "assinatura-acoes" (exige login): { acao: 'cancelar' | 'reivindicar' } pelo cliente; { acao: 'vincular' | 'reprocessar', chave, user_id? } pelo administrador.
// Responde sempre 200 com { ok, ... } para o app tratar o erro em português.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { processarEvento } from './logica.mjs';
import { criarRepo } from './repo.mjs';
import { cancelarMinhaAssinatura, criarCaktoApi, reprocessarEvento, reivindicarPendentes } from './acoes.mjs';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, erro: 'metodo' }, 405);
  const url = Deno.env.get('SUPABASE_URL')!, anon = Deno.env.get('SUPABASE_ANON_KEY')!, servico = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const quem = createClient(url, anon, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user } } = await quem.auth.getUser();
  if (!user) return json({ ok: false, erro: 'login' }, 401);
  let p: Record<string, unknown> = {};
  try { p = JSON.parse(await req.text()); } catch { return json({ ok: false, erro: 'pedido' }); }
  const repo = criarRepo(createClient(url, servico, { auth: { persistSession: false, autoRefreshToken: false } }));
  try {
    if (p.acao === 'cancelar') {
      const api = criarCaktoApi({ clientId: Deno.env.get('CAKTO_CLIENT_ID') ?? '', clientSecret: Deno.env.get('CAKTO_CLIENT_SECRET') ?? '' });
      return json(await cancelarMinhaAssinatura({ uid: user.id, repo, api }));
    }
    if (p.acao === 'reivindicar') {
      return json(await reivindicarPendentes({ uid: user.id, email: user.email ?? '', emailConfirmado: !!user.email_confirmed_at, repo, processarEvento, agora: new Date().toISOString() }));
    }
    if (p.acao === 'vincular' || p.acao === 'reprocessar') {
      const { data: admin } = await quem.rpc('inova_sou_admin');                    // confere de novo no banco: só administrador
      if (admin !== true) return json({ ok: false, erro: 'sem_permissao' }, 403);
      if (typeof p.chave !== 'string') return json({ ok: false, erro: 'pedido' });
      if (p.acao === 'vincular' && !(typeof p.user_id === 'string' && /^[0-9a-f-]{36}$/i.test(p.user_id))) return json({ ok: false, erro: 'pedido' });
      return json(await reprocessarEvento({ chave: p.chave, usuarioId: p.acao === 'vincular' ? (p.user_id as string) : null, repo, processarEvento, agora: new Date().toISOString() }));
    }
    return json({ ok: false, erro: 'acao' });
  } catch (_e) { return json({ ok: false, erro: 'interno' }); }
});
