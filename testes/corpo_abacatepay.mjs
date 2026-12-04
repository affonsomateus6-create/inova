// Monta payloads de webhook NO FORMATO REAL do AbacatePay (docs.abacatepay.com/pages/webhooks/events/subscriptions) e assina como ele assina.
// Os testes descrevem o cenário com nomes simples (tipo + opções) e este arquivo traduz para o JSON da AbacatePay.
import { createHmac } from 'node:crypto';
import { CHAVE_PUBLICA_ABACATEPAY } from '../supabase/functions/abacatepay-webhook/chave_publica.mjs';

export const SEGREDO_WEBHOOK = 'segredo-de-teste-abacatepay-0123456789abcdef';
export { CHAVE_PUBLICA_ABACATEPAY };
const EVENTO = { purchase_approved: 'subscription.completed', subscription_renewed: 'subscription.renewed', subscription_late_recovered: 'subscription.renewed',
  subscription_renewal_refused: 'subscription.payment_failed', subscription_late: 'subscription.payment_failed', subscription_canceled: 'subscription.cancelled', refund: 'subscription.cancelled', chargeback: 'subscription.cancelled' };
const FREQ = { mensal: 'MONTHLY', semestral: 'SEMIANNUALLY', anual: 'ANNUALLY' };
let n = 0;
// o: { sub, pedido, produto, valor (R$), ciclo, email, nome, token, bill, politica, causa, teste, canceladaEm, pagoEm }
export function corpoAbacate(tipo, o = {}) {
  const evento = EVENTO[tipo] || tipo; n++;
  const cancelou = evento === 'subscription.cancelled';
  const causa = tipo === 'refund' ? 'Cancelada pelo reembolso pedido pelo cliente no portal' : tipo === 'chargeback' ? 'dispute_opened' : o.causa ?? null;
  const politica = cancelou ? (o.politica || (causa && !/^Cancelada pelo cliente/.test(causa) ? 'NOW' : 'NEXT_CYCLE')) : null;
  const centavos = Math.round((o.valor ?? 47) * 100);
  const sub = o.semAssinatura ? undefined : { id: o.sub === undefined ? 'subs_1' : o.sub, amount: centavos, currency: 'BRL', method: o.metodo || 'CARD', status: cancelou ? 'CANCELLED' : 'ACTIVE', frequency: FREQ[o.ciclo || 'mensal'],
    createdAt: '2026-11-22T11:59:00.000Z', updatedAt: '2026-11-22T12:00:00.000Z', canceledAt: cancelou ? (o.canceladaEm || '2026-11-22T12:00:00.000Z') : null, cancelPolicy: politica, cancelledDueTo: cancelou ? causa : null };
  const cli = { id: 'cust_teste', name: o.nome || 'Maria Souza', email: o.email || 'maria@exemplo.com', taxId: '529.***.247-**' };
  const chk = { id: o.bill || 'bill_' + (o.token || 'sem'), externalId: o.token ?? null, url: 'https://app.abacatepay.com/pay/x', amount: centavos, paidAmount: centavos, frequency: 'SUBSCRIPTION',
    items: [{ id: o.produto || 'prod_inicial_m', quantity: 1 }], status: 'PAID', methods: ['CARD'], customerId: 'cust_teste', metadata: null };
  const pag = { id: o.pedido === undefined ? 'card_' + n : o.pedido, externalId: o.token ?? null, amount: centavos, paidAmount: centavos, status: evento === 'subscription.payment_failed' ? 'FAILED' : 'APPROVED', methods: ['CARD'],
    createdAt: '2026-11-22T12:00:00.000Z', updatedAt: o.pagoEm || '2026-11-22T12:00:01.000Z', metadata: {} };
  const data = { ...(sub ? { subscription: sub } : {}), customer: cli, checkout: chk, payment: pag, payerInformation: { method: 'CARD', CARD: { number: '4242', brand: 'VISA' } } };
  if (evento === 'subscription.payment_failed') Object.assign(data, { installmentId: 'inst_1', installmentNumber: 2, retryNumber: o.tentativa ?? 1 });
  if (o.semCheckout) delete data.checkout;
  return { id: o.logId || 'log_' + n, event: evento, apiVersion: 2, devMode: !!o.teste, data };
}
export const assinarAbacate = (raw, { segredo = SEGREDO_WEBHOOK, chave = CHAVE_PUBLICA_ABACATEPAY } = {}) => ({ 'x-webhook-secret': segredo, 'x-webhook-signature': createHmac('sha256', chave).update(raw).digest('base64') });
