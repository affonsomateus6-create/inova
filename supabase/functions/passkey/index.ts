// Edge Function "passkey": Face ID / digital com a assinatura conferida no SERVIDOR.
//   registrar-opcoes / registrar-verificar / remover / verificar  -> exigem login (Authorization do usuário)
//   entrar-opcoes / entrar-verificar                               -> sem login: a prova é a assinatura do aparelho; devolve um token de uso único (token_hash) para o app abrir a sessão
// Responde sempre 200 com { ok, ... } (o app trata o erro em português). verify_jwt desligado de propósito: quem sai da conta não tem JWT válido e a conferência é feita aqui dentro.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { concluirEntrada, concluirRegistro, minhaCredencial, opcoesEntrada, opcoesRegistro, removerCredencial, rotear } from './logica.mjs';
import { criarRepo } from './repo.mjs';

const PADRAO = ['https://inova-blue.vercel.app'];
const permitidas = () => { const e = (Deno.env.get('PASSKEY_ORIGENS') ?? '').split(',').map((s) => s.trim()).filter(Boolean); return e.length ? e : PADRAO; };
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const FNS: Record<string, (a: any) => Promise<unknown>> = { opcoesRegistro, concluirRegistro, opcoesEntrada, concluirEntrada, removerCredencial, minhaCredencial };

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, erro: 'metodo' }, 405);
  let p: Record<string, unknown> = {};
  try { p = JSON.parse(await req.text()); } catch { return json({ ok: false, erro: 'pedido' }); }
  const nome = rotear(String(p.acao ?? '')); if (!nome) return json({ ok: false, erro: 'acao' });
  const url = Deno.env.get('SUPABASE_URL')!, anon = Deno.env.get('SUPABASE_ANON_KEY')!, servico = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const repo = criarRepo(createClient(url, servico, { auth: { persistSession: false, autoRefreshToken: false } }));
  let usuario = null;
  if (!['entrar-opcoes', 'entrar-verificar'].includes(String(p.acao))) {
    const quem = createClient(url, anon, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: { user } } = await quem.auth.getUser();
    if (!user) return json({ ok: false, erro: 'login' }, 401);
    usuario = { id: user.id, email: user.email ?? '', nome: (user.user_metadata && (user.user_metadata as any).nome) || '' };
  }
  try {
    return json(await FNS[nome]({ repo, usuario, origem: req.headers.get('Origin') ?? '', origensPermitidas: permitidas(), agora: Date.now(), p, id: p.id }));
  } catch (_e) { return json({ ok: false, erro: 'interno' }); }
});
