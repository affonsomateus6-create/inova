// Edge Function "abacatepay-webhook": recebe os avisos de pagamento/assinatura do AbacatePay e libera (ou corta) o acesso do cliente.
// verify_jwt = false (o AbacatePay não manda login do Supabase): a autenticidade vem de DUAS provas — o secret do webhook
// (ABACATEPAY_WEBHOOK_SECRET, header X-Webhook-Secret ou ?webhookSecret=) e a assinatura HMAC-SHA256 do corpo (X-Webhook-Signature).
// Sem o secret configurado a função recusa tudo (503). A chave de serviço é do próprio Supabase e nunca vai para o app.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { tratarWebhook } from './logica.mjs';
import { criarRepo } from './repo.mjs';
import { CHAVE_PUBLICA_ABACATEPAY } from './chave_publica.mjs';

const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ ok: false, erro: 'metodo' }, 405);
  const bruto = new Uint8Array(await req.arrayBuffer());
  if (bruto.length > 512_000) return json({ ok: false, erro: 'corpo_grande' }, 413);
  const segredo = Deno.env.get('ABACATEPAY_WEBHOOK_SECRET') ?? '';
  const chavePublica = Deno.env.get('ABACATEPAY_PUBLIC_KEY') || CHAVE_PUBLICA_ABACATEPAY;
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const r = await tratarWebhook({ rawBody: bruto, headers: req.headers, query: new URL(req.url).searchParams, segredo, chavePublica, aceitarTeste: Deno.env.get('ABACATEPAY_ACEITAR_TESTE') === '1', repo: criarRepo(db) });
    // Aviso recusado (secret/assinatura inválidos, secret ausente): fica no registro de segurança do administrador (máx. 200/hora). Falhar aqui nunca muda a resposta.
    if (r.status === 401 || r.status === 503) { try { await db.rpc('inova_registrar_webhook_recusado', { p_status: r.status, p_erro: String((r.corpo as { erro?: string }).erro ?? '') }); } catch (_e) { /* só registro */ } }
    return json(r.corpo, r.status);
  } catch (_e) { return json({ ok: false, erro: 'interno' }, 500); }
});
