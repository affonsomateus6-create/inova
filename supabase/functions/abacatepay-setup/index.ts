// Edge Function "abacatepay-setup" (exige login de ADMINISTRADOR): cria/reaproveita os 9 produtos de assinatura no AbacatePay e grava os IDs nos planos.
// Usa o secret ABACATEPAY_API_KEY (precisa da permissão PRODUCT:CREATE). Responde sempre 200 com { ok, itens }.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { criarApiAbacate } from './abacate.mjs';
import { sincronizarProdutos } from './logica.mjs';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, erro: 'metodo' }, 405);
  const url = Deno.env.get('SUPABASE_URL')!, anon = Deno.env.get('SUPABASE_ANON_KEY')!, servico = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const quem = createClient(url, anon, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user } } = await quem.auth.getUser();
  if (!user) return json({ ok: false, erro: 'login' }, 401);
  const { data: admin } = await quem.rpc('inova_sou_admin');                    // confere no banco: só administrador
  if (admin !== true) return json({ ok: false, erro: 'sem_permissao' }, 403);
  const chaveApi = Deno.env.get('ABACATEPAY_API_KEY') ?? '';
  if (!chaveApi) return json({ ok: false, erro: 'abacatepay_sem_chave' });
  try {
    const db = createClient(url, servico, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: mensais } = await db.from('assinatura_planos').select('plano,valor_centavos').eq('ativo', true);
    const { data: ciclos } = await db.from('assinatura_ciclos').select('plano,ciclo,valor_centavos').eq('ativo', true);
    const linhas = [...(mensais ?? []).map((p: { plano: string; valor_centavos: number }) => ({ ...p, ciclo: 'mensal' })), ...(ciclos ?? [])];
    const r = await sincronizarProdutos({
      api: criarApiAbacate({ chaveApi }), linhas,
      salvar: async ({ plano, ciclo, produto }: { plano: string; ciclo: string; produto: string }) => {
        const q = ciclo === 'mensal' ? db.from('assinatura_planos').update({ produtos: [produto], ofertas: [], atualizado_em: new Date().toISOString() }).eq('plano', plano)
          : db.from('assinatura_ciclos').update({ produtos: [produto], ofertas: [], atualizado_em: new Date().toISOString() }).eq('plano', plano).eq('ciclo', ciclo);
        const { error } = await q; if (error) throw error;
      },
    });
    return json(r);
  } catch (_e) { return json({ ok: false, erro: 'interno' }); }
});
