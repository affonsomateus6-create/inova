// Edge Function "cakto-webhook": recebe os avisos de pagamento/assinatura da Cakto e libera (ou corta) o acesso do cliente.
// verify_jwt = false (a Cakto não manda login do Supabase): quem garante a autenticidade é a ASSINATURA do webhook (secret CAKTO_WEBHOOK_SECRET).
// Sem o secret configurado a função recusa tudo (503). A chave de serviço é do próprio Supabase e nunca vai para o app.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { tratarWebhook } from './logica.mjs';
import { criarRepo } from './repo.mjs';

const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ ok: false, erro: 'metodo' }, 405);
  const bruto = new Uint8Array(await req.arrayBuffer());
  if (bruto.length > 512_000) return json({ ok: false, erro: 'corpo_grande' }, 413);
  const segredo = Deno.env.get('CAKTO_WEBHOOK_SECRET') ?? '';
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const r = await tratarWebhook({ rawBody: bruto, headers: req.headers, segredo, repo: criarRepo(db), toleranciaSeg: Number(Deno.env.get('CAKTO_TOLERANCIA_SEG')) || 86400 });
    // Aviso recusado (assinatura inválida, secret ausente): fica no registro de segurança do administrador (máx. 200/hora). Falhar aqui nunca muda a resposta.
    if (r.status === 401 || r.status === 503) { try { await db.rpc('inova_registrar_webhook_recusado', { p_status: r.status, p_erro: String((r.corpo as { erro?: string }).erro ?? '') }); } catch (_e) { /* só registro */ } }
    return json(r.corpo, r.status);
  } catch (_e) { return json({ ok: false, erro: 'interno' }, 500); }
});
