// Edge Function "abacatepay-checkout" (exige login): { plano, ciclo } -> { ok, url } com o link de pagamento do AbacatePay.
// Segredos (Supabase > Edge Functions > Secrets): ABACATEPAY_API_KEY (chave SECRETA da API, nunca no app). Opcionais: SITE_URL, ABACATEPAY_METODOS ("CARD" ou "CARD,PIX").
// Responde sempre 200 com { ok, ... } para o app tratar o erro em português.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { criarApiAbacate } from './abacate.mjs';
import { erroDe, iniciarCheckoutAbacate } from './logica.mjs';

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
  try {
    const { data, error } = await quem.rpc('inova_iniciar_checkout', { p_plano: String(p.plano ?? ''), p_ciclo: String(p.ciclo ?? 'mensal') });   // confere login, plano, limite de tentativas e produto
    if (error) return json({ ok: false, erro: erroDe(error.message) });
    const db = createClient(url, servico, { auth: { persistSession: false, autoRefreshToken: false } });
    const metodos = (Deno.env.get('ABACATEPAY_METODOS') ?? 'CARD').split(',').map((s) => s.trim().toUpperCase()).filter((s) => s === 'CARD' || s === 'PIX');
    const r = await iniciarCheckoutAbacate({
      info: data, api: criarApiAbacate({ chaveApi: Deno.env.get('ABACATEPAY_API_KEY') ?? '' }), siteUrl: Deno.env.get('SITE_URL') ?? 'https://inova-blue.vercel.app', metodos: metodos.length ? metodos : ['CARD'],
      salvar: async ({ token, checkoutId, clienteId }: { token: string; checkoutId: string | null; clienteId: string }) => { await db.from('checkouts').update({ gateway_checkout_id: checkoutId, gateway_customer_id: clienteId }).eq('token', token).eq('user_id', user.id); },
    });
    return json(r);
  } catch (_e) { return json({ ok: false, erro: 'interno' }); }
});
