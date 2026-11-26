// ADAPTADOR CAKTO — só o que a documentação oficial (docs.cakto.com.br) descreve. Fontes:
//  • Guia de Webhooks: POST JSON; "secret" no corpo; headers X-Cakto-Timestamp e X-Cakto-Signature = "v1=<hmac-sha256>"
//    onde o HMAC-SHA256 é de "{timestamp}.{corpo cru}" com o secret do webhook como chave; responder 2xx em até 8 s;
//    até 5 retentativas (o mesmo evento pode chegar mais de uma vez); deduplicar pelo data.id do pedido.
//  • Catálogo de eventos (Criar Webhook): purchase_approved, purchase_refused, pix_gerado, boleto_gerado, picpay_gerado,
//    openfinance_nubank_gerado, chargeback, refund, refund_requested, subscription_created/canceled/renewed/
//    renewal_refused/paused/resumed/late/late_recovered, checkout_abandonment.
//  • Redirect pós-pagamento: o "callback" (token nosso, ?callback=) volta no webhook e no redirect.
import { hmacHex, igualSeguro, centavos, emailNorm, ehObjeto, sha256Hex } from './util.js';

export const EVENTOS_CAKTO = ['checkout_abandonment', 'purchase_approved', 'purchase_refused', 'pix_gerado', 'boleto_gerado', 'picpay_gerado', 'openfinance_nubank_gerado', 'chargeback', 'refund', 'refund_requested', 'subscription_created', 'subscription_canceled', 'subscription_renewed', 'subscription_renewal_refused', 'subscription_paused', 'subscription_resumed', 'subscription_late', 'subscription_late_recovered'];

// Confere que a requisição veio mesmo da Cakto. rawBody = bytes EXATOS recebidos (nunca o JSON reserializado).
export function verificarWebhook({ rawBody, headers, secret, agoraMs = Date.now(), toleranciaSeg = 172800, exigirAssinatura = true }) {
  if (!secret) return { ok: false, erro: 'secret_nao_configurado' };
  const h = {}; for (const [k, v] of Object.entries(headers || {})) h[k.toLowerCase()] = Array.isArray(v) ? v[0] : v;
  const bruto = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody ?? ''), 'utf8');
  const ts = h['x-cakto-timestamp'], sig = h['x-cakto-signature'];
  if (ts !== undefined || sig !== undefined) {
    if (!ts || !sig) return { ok: false, erro: 'cabecalhos_incompletos' };
    const m = /^v1=([0-9a-fA-F]{64})$/.exec(String(sig).trim());
    if (!m) return { ok: false, erro: 'assinatura_formato_invalido' };
    if (!/^\d{9,12}$/.test(String(ts))) return { ok: false, erro: 'timestamp_invalido' };
    if (Math.abs(agoraMs / 1000 - Number(ts)) > toleranciaSeg) return { ok: false, erro: 'timestamp_fora_da_janela' };
    const esperado = hmacHex(secret, Buffer.concat([Buffer.from(String(ts) + '.', 'utf8'), bruto]));
    return igualSeguro(esperado, m[1].toLowerCase()) ? { ok: true, metodo: 'assinatura' } : { ok: false, erro: 'assinatura_invalida' };
  }
  // Sem cabeçalhos de assinatura: só aceita a comparação do "secret" do corpo se a configuração permitir.
  if (exigirAssinatura) return { ok: false, erro: 'assinatura_ausente' };
  let corpo; try { corpo = JSON.parse(bruto.toString('utf8')); } catch { return { ok: false, erro: 'json_invalido' }; }
  return corpo && typeof corpo.secret === 'string' && igualSeguro(corpo.secret, secret) ? { ok: true, metodo: 'secret_corpo' } : { ok: false, erro: 'secret_invalido' };
}

const txt = (v) => (v === null || v === undefined ? null : String(v));
const dataIso = (v) => { if (!v) return null; const d = new Date(v); return Number.isNaN(d.getTime()) ? null : d.toISOString(); };

// Converte o corpo da Cakto num evento simples. NUNCA guarda o "secret" nem dados de cartão.
export function normalizarEvento(corpo, rawBody) {
  if (!ehObjeto(corpo) || typeof corpo.event !== 'string') return { ok: false, erro: 'corpo_sem_evento' };
  let data = corpo.data; if (Array.isArray(data)) data = data[0];            // Webhook V2 entrega data como lista
  if (!ehObjeto(data)) data = {};
  const sub = ehObjeto(data.subscription) ? data.subscription : {};
  const cli = ehObjeto(data.customer) ? data.customer : {};
  const oferta = ehObjeto(data.offer) ? data.offer : {};
  const prod = ehObjeto(data.product) ? data.product : {};
  const pedidoId = txt(data.id);
  const ciclo = [txt(sub.current_period), txt(sub.paid_payments_quantity)].filter(x => x !== null).join('-');
  // Chave de idempotência: mesmo evento reenviado => mesma chave. Renovações (período diferente) => chaves diferentes.
  const base = pedidoId || 'h' + sha256Hex(Buffer.isBuffer(rawBody) ? rawBody : String(rawBody ?? '')).slice(0, 24);
  return {
    ok: true, provedor: 'cakto', tipo: corpo.event, conhecido: EVENTOS_CAKTO.includes(corpo.event),
    chave: `cakto_${corpo.event}_${base}${ciclo ? '_' + ciclo : ''}`.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 200),
    pedidoId, refId: txt(data.refId), assinaturaId: txt(sub.id), assinaturaStatus: txt(sub.status),
    ofertaId: txt(oferta.id), ofertaPrecoCentavos: centavos(oferta.price), produtoId: txt(prod.id), produtoTipo: txt(prod.type),
    email: emailNorm(cli.email) || null, valorCentavos: centavos(data.amount), metodo: txt(data.paymentMethod), statusPedido: txt(data.status),
    callback: txt(data.callback) || txt(data.sck) || null,
    proximaCobranca: dataIso(sub.next_payment_date), canceladaEm: dataIso(sub.canceledAt), periodoAtual: sub.current_period ?? null,
  };
}
