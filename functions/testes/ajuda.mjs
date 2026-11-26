// Ferramentas dos testes. ATENÇÃO: os eventos abaixo são FIXTURES DE TESTE montadas com os nomes de campos da
// documentação da Cakto. NÃO são eventos reais e nunca representam um pagamento confirmado de verdade.
import assert from 'node:assert/strict';
import { hmacHex } from '../src/core/util.js';
import { PLANOS_PADRAO, CONFIG_PADRAO } from '../src/core/catalogo.js';
import { criarRepoMemoria } from './repo-memoria.js';

export const SECRET = 'segredo-de-teste-0000-1111';
export const AGORA = '2026-11-10T12:00:00.000Z';
export const seg = { webhookSecret: SECRET, exigirAssinatura: true, toleranciaSeg: 172800 };
export const t = (ms) => new Date(Date.parse(AGORA) + ms).toISOString();
export const DIA = 86400e3;

// Corpo + cabeçalhos assinados exatamente como a documentação descreve (v1=HMAC-SHA256 de "{ts}.{corpo}").
export function requisicao(evento, data, { agora = AGORA, secret = SECRET, extra = {}, assinar = true, corpoLivre } = {}) {
  const corpo = corpoLivre ?? JSON.stringify({ secret, event: evento, data });
  const rawBody = Buffer.from(corpo, 'utf8');
  const ts = String(Math.floor(Date.parse(agora) / 1000));
  const headers = assinar ? { 'X-Cakto-Timestamp': ts, 'X-Cakto-Signature': 'v1=' + hmacHex(secret, Buffer.concat([Buffer.from(ts + '.'), rawBody])), ...extra } : { ...extra };
  return { rawBody, headers, agora };
}
export const pedido = (o = {}) => ({
  id: o.id ?? 'ped-1', refId: o.refId ?? 'REF1', status: 'paid', amount: o.amount ?? 89.9, paymentMethod: o.metodo ?? 'credit_card', callback: o.callback ?? null,
  customer: { name: 'Cliente Teste', email: o.email ?? 'cliente@teste.com', phone: '1100000000', docNumber: '00000000000' },
  offer: { id: o.oferta ?? 'OFERTA_INICIAL', name: 'Plano', price: o.preco ?? 89.9 },
  product: { id: 'PROD1', name: 'INOVA', type: 'subscription' },
  subscription: { id: o.sub ?? 'sub-1', status: o.subStatus ?? 'active', current_period: o.periodo ?? 1, paid_payments_quantity: o.pagos ?? 1, next_payment_date: o.proxima === undefined ? '2026-12-10T12:00:00-03:00' : o.proxima, canceledAt: o.canceladaEm ?? null },
});

export async function novoAmbiente({ emails = {}, exigir = true, planosExtra } = {}) {
  const repo = criarRepoMemoria({ emailsVerificados: emails });
  const planos = JSON.parse(JSON.stringify(PLANOS_PADRAO));
  planos.inicial.periodos.mensal.ofertaId = 'OFERTA_INICIAL'; planos.inicial.periodos.mensal.checkoutUrl = 'https://pay.cakto.com.br/OFERTA_INICIAL';
  planos.avancado.periodos.mensal.ofertaId = 'OFERTA_AVANCADO'; planos.avancado.periodos.mensal.checkoutUrl = 'https://pay.cakto.com.br/OFERTA_AVANCADO';
  Object.assign(planos, planosExtra || {});
  for (const p of Object.values(planos)) await repo.gravar('planos', p.id, p);
  await repo.gravar('config', 'geral', { ...CONFIG_PADRAO, exigirAssinatura: exigir });
  return { repo, planos };
}
export function caktoFalsa({ falhar = false, jaCancelada = false } = {}) {
  const chamadas = [];
  return { chamadas, async cancelarAssinatura(id) { chamadas.push(id); if (falhar) throw new Error('cakto_cancelar_http_500'); return jaCancelada ? { ok: true, jaCancelada: true } : { ok: true }; } };
}
export { assert };

// Mini-executor: cada arquivo de teste chama teste(nome, fn); o rodar.mjs executa todos.
export const registro = [];
export const teste = (nome, fn) => registro.push([nome, fn]);

import { processarWebhook } from '../src/core/webhook.js';
import { criarCheckout } from '../src/core/checkout.js';
export async function enviar(amb, evento, data, { agora = AGORA, caktoApi = caktoFalsa(), ...o } = {}) {
  const req = requisicao(evento, data, { agora, ...o });
  const r = await processarWebhook({ rawBody: req.rawBody, headers: req.headers, repo: amb.repo, caktoApi, seg, agora });
  for (const d of await amb.repo.listarColecao('assinaturas')) assert.equal(d.acessoAteMs, d.acessoAte ? Date.parse(d.acessoAte) : null, `acessoAteMs incoerente em ${d.id}`);   // invariante usada pelas regras do Firestore
  return r;
}
export const checkout = (amb, uid, planoId, agora = AGORA) => criarCheckout({ repo: amb.repo, uid, planoId, periodo: 'mensal', agora });
export const contar = async (amb, col) => (await amb.repo.listarColecao(col)).length;
