// Edge Function "foto-produto" (exige login): recebe UMA foto de produto e devolve a imagem profissional (produto isolado em fundo branco).
// Ordem das conferências, todas no servidor: login -> pedido válido (imagem de verdade, tamanho, modo) -> conta com acesso liberado -> chave do provedor
// configurada -> limite diário do plano (reserva atômica no banco; falha do provedor devolve a cota) -> chamada ao modelo de imagem.
// A chave do provedor (secret GEMINI_API_KEY) existe só aqui no Supabase; nunca vai para o app, nunca aparece em log. Responde 200 com { ok, ... }.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { MODELO_PADRAO, limiteDoPlano, validarPedido, montarPrompt, montarCorpoModelo, extrairImagem } from './logica.mjs';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, erro: 'metodo' }, 405);
  const url = Deno.env.get('SUPABASE_URL')!, anon = Deno.env.get('SUPABASE_ANON_KEY')!, servico = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const quem = createClient(url, anon, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user } } = await quem.auth.getUser();
  if (!user) return json({ ok: false, erro: 'login' }, 401);
  let texto = ''; try { texto = await req.text(); } catch { return json({ ok: false, erro: 'pedido' }); }
  if (texto.length > 2_300_000) return json({ ok: false, erro: 'imagem_grande' });
  let p: unknown; try { p = JSON.parse(texto); } catch { return json({ ok: false, erro: 'pedido' }); }
  const v = validarPedido(p);
  if (!v.ok) return json({ ok: false, erro: v.erro });
  const { data: acesso } = await quem.rpc('inova_meu_acesso');                    // o banco decide: teste vigente ou assinatura em dia
  if (!acesso || acesso.liberado !== true) return json({ ok: false, erro: 'sem_acesso' });
  const chave = Deno.env.get('GEMINI_API_KEY') ?? '';
  if (!chave) return json({ ok: false, erro: 'ia_nao_configurada' });
  const modeloEnv = Deno.env.get('FOTO_IA_MODELO') ?? '';
  const modelo = /^[a-z0-9.-]{3,60}$/.test(modeloEnv) ? modeloEnv : MODELO_PADRAO;
  const db = createClient(url, servico, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const { data: perfil } = await db.from('perfis').select('plano').eq('user_id', user.id).maybeSingle();
    const limite = limiteDoPlano(perfil?.plano);
    const { data: reserva } = await db.rpc('inova_foto_ia_reservar', { p_user: user.id, p_limite: limite });
    if (!reserva) return json({ ok: false, erro: 'limite_diario', limite });
    const marcar = async (status: string) => { try { await db.from('foto_ia_uso').update({ status }).eq('id', reserva); } catch (_e) { /* só registro */ } };
    let imagem: { mime: string; base64: string } | null = null;
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 60_000);
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
        method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': chave },
        body: JSON.stringify(montarCorpoModelo({ prompt: montarPrompt({ estilo: v.estilo, variacao: v.variacao }), mime: v.imagem.mime, base64: v.imagem.base64 })),
      });
      clearTimeout(t);
      if (!r.ok) { await marcar('falhou'); return json({ ok: false, erro: r.status === 429 ? 'ia_ocupada' : 'ia_falhou' }); }
      imagem = extrairImagem(await r.json());
    } catch (_e) { await marcar('falhou'); return json({ ok: false, erro: 'ia_falhou' }); }
    if (!imagem) { await marcar('falhou'); return json({ ok: false, erro: 'ia_sem_imagem' }); }
    await marcar('ok');
    const desde = new Date(Date.now() - 24 * 3600e3).toISOString();
    const { count } = await db.from('foto_ia_uso').select('id', { count: 'exact', head: true }).eq('user_id', user.id).neq('status', 'falhou').gt('criado_em', desde);
    return json({ ok: true, imagem: `data:${imagem.mime};base64,${imagem.base64}`, restantes: Math.max(0, limite - (count ?? 0)), limite });
  } catch (_e) { return json({ ok: false, erro: 'interno' }); }
});
