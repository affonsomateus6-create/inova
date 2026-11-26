// CLOUD FUNCTIONS (Firebase) — camada fina: lê credenciais protegidas, confere login/admin e chama o núcleo testado.
// As credenciais ficam no Secret Manager (nunca no app nem no git):
//   firebase functions:secrets:set CAKTO_WEBHOOK_SECRET      (o "secret" do webhook criado na Cakto)
//   firebase functions:secrets:set CAKTO_API_CLIENT_ID       (chave de API da Cakto, escopo write subscriptions)
//   firebase functions:secrets:set CAKTO_API_CLIENT_SECRET
import { onRequest, onCall, HttpsError } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { criarRepoFirestore } from './repo-firestore.js';
import { processarWebhook } from './core/webhook.js';
import { criarCheckout, cancelarAssinatura } from './core/checkout.js';
import { criarCaktoApi } from './core/caktoApi.js';
import { salvarPlano, salvarConfig, vincularPendente } from './core/admin.js';

initializeApp();
const db = getFirestore(), auth = getAuth(), repo = criarRepoFirestore(db, auth);
const WEBHOOK_SECRET = defineSecret('CAKTO_WEBHOOK_SECRET');
const API_ID = defineSecret('CAKTO_API_CLIENT_ID');
const API_SECRET = defineSecret('CAKTO_API_CLIENT_SECRET');
const REGIAO = 'southamerica-east1';
const caktoApi = () => criarCaktoApi({ clientId: API_ID.value(), clientSecret: API_SECRET.value() });
const agora = () => new Date().toISOString();
const exigirLogin = (req) => { if (!req.auth) throw new HttpsError('unauthenticated', 'Entre na sua conta.'); return req.auth.uid; };
const exigirAdmin = (req) => { const uid = exigirLogin(req); if (req.auth.token.admin !== true) throw new HttpsError('permission-denied', 'Acesso restrito.'); return uid; };
const traduzir = (e) => {
  if (e instanceof HttpsError) return e;
  const mapa = { plano_indisponivel: 'failed-precondition', periodo_indisponivel: 'failed-precondition', oferta_nao_configurada: 'failed-precondition', checkout_url_invalida: 'failed-precondition', ja_assinante: 'already-exists', downgrade_nao_suportado: 'failed-precondition', sem_assinatura: 'not-found', nada_a_cancelar: 'failed-precondition', cancelamento_indisponivel: 'unavailable', falha_ao_cancelar: 'unavailable', dados_invalidos: 'invalid-argument', vinculo_inexistente: 'not-found', vinculo_ja_resolvido: 'already-exists' };
  return new HttpsError(mapa[e && e.codigo] || 'internal', (e && e.codigo) || 'erro_interno', e && e.erros ? { erros: e.erros } : undefined);
};
const envolver = (fn) => async (req) => { try { return await fn(req); } catch (e) { throw traduzir(e); } };

// ---------- Webhook da Cakto (único ponto que muda plano/status por pagamento) ----------
export const webhookCakto = onRequest({ region: REGIAO, secrets: [WEBHOOK_SECRET, API_ID, API_SECRET], cors: false, maxInstances: 10, timeoutSeconds: 30 }, async (req, res) => {
  if (req.method !== 'POST') { res.status(405).json({ erro: 'metodo' }); return; }
  try {
    const r = await processarWebhook({
      rawBody: req.rawBody, headers: req.headers, repo, caktoApi: caktoApi(), agora: agora(),
      seg: { webhookSecret: WEBHOOK_SECRET.value(), exigirAssinatura: process.env.CAKTO_EXIGIR_ASSINATURA !== 'false', toleranciaSeg: Number(process.env.CAKTO_TOLERANCIA_SEG) || 172800 },
    });
    res.status(r.status).json(r.corpo);
  } catch (e) { console.error('webhook_falhou', e && e.message); res.status(500).json({ erro: 'interno' }); }   // 500 => a Cakto reenvia
});

// ---------- Cliente ----------
export const criarCheckoutPlano = onCall({ region: REGIAO }, envolver(async (req) => {
  const uid = exigirLogin(req); const { planoId, periodo } = req.data || {};
  if (typeof planoId !== 'string' || typeof periodo !== 'string') throw new HttpsError('invalid-argument', 'dados');
  const r = await criarCheckout({ repo, uid, planoId, periodo, agora: agora() });
  return { url: r.url, tipo: r.tipo };
}));
export const cancelarMinhaAssinatura = onCall({ region: REGIAO, secrets: [API_ID, API_SECRET] }, envolver(async (req) => {
  const uid = exigirLogin(req); return cancelarAssinatura({ repo, caktoApi: caktoApi(), uid, agora: agora() });
}));

// ---------- Administração (token com selo admin; os DADOS são validados de novo no servidor) ----------
export const adminListarAssinaturas = onCall({ region: REGIAO }, envolver(async (req) => {
  exigirAdmin(req); const { status = null, busca = '' } = req.data || {};
  let lista = await repo.listarColecao('assinaturas', { limite: 500 });
  if (status) lista = lista.filter(a => a.status === status);
  const b = String(busca).trim().toLowerCase(); if (b) lista = lista.filter(a => String(a.emailCompra || '').includes(b) || String(a.id).includes(b));
  return { itens: lista.sort((x, y) => String(y.atualizadoEm).localeCompare(String(x.atualizadoEm))).slice(0, 100).map(({ id, uid, planoId, periodo, status, statusPagamento, valorCentavos, acessoAte, proximaCobranca, emailCompra, upgradeDe }) => ({ id, uid, planoId, periodo, status, statusPagamento, valorCentavos, acessoAte, proximaCobranca, emailCompra, upgradeDe })) };
}));
export const adminHistoricoCliente = onCall({ region: REGIAO }, envolver(async (req) => {
  exigirAdmin(req); const uid = req.data && req.data.uid; if (typeof uid !== 'string') throw new HttpsError('invalid-argument', 'uid');
  const [assinatura, pagamentos, eventos] = await Promise.all([repo.ler('assinaturas', uid), repo.listarColecao('pagamentos', { onde: [['uid', '==', uid]], limite: 100 }), repo.listarColecao('eventosPagamento', { onde: [['uid', '==', uid]], limite: 100 })]);
  const ordenar = (l, c) => l.sort((a, b) => String(b[c]).localeCompare(String(a[c])));
  return { assinatura, pagamentos: ordenar(pagamentos, 'em'), eventos: ordenar(eventos, 'recebidoEm').map(({ id, tipo, resultado, motivo, recebidoEm, origem, resumo }) => ({ id, tipo, resultado, motivo, recebidoEm, origem, valorCentavos: resumo && resumo.valorCentavos })) };
}));
export const adminListarPlanos = onCall({ region: REGIAO }, envolver(async (req) => { exigirAdmin(req); return { planos: await repo.listarPlanos(), config: await repo.lerConfig() }; }));
export const adminSalvarPlano = onCall({ region: REGIAO }, envolver(async (req) => { const adminUid = exigirAdmin(req); return { plano: await salvarPlano({ repo, adminUid, plano: req.data && req.data.plano, agora: agora() }) }; }));
export const adminSalvarConfig = onCall({ region: REGIAO }, envolver(async (req) => { const adminUid = exigirAdmin(req); return { config: await salvarConfig({ repo, adminUid, config: req.data && req.data.config, agora: agora() }) }; }));
export const adminAlertas = onCall({ region: REGIAO }, envolver(async (req) => { exigirAdmin(req); const a = await repo.listarColecao('alertasAdmin', { onde: [['status', '==', 'aberto']], limite: 100 }); return { alertas: a, pendentes: await repo.listarColecao('vinculosPendentes', { onde: [['status', '==', 'aberto']], limite: 100 }) }; }));
export const adminVincularCompra = onCall({ region: REGIAO, secrets: [API_ID, API_SECRET] }, envolver(async (req) => {
  const adminUid = exigirAdmin(req); const { chave, uid } = req.data || {}; if (typeof chave !== 'string' || typeof uid !== 'string') throw new HttpsError('invalid-argument', 'dados');
  return vincularPendente({ repo, caktoApi: caktoApi(), adminUid, chave, uid, agora: agora() });
}));
export const adminResolverAlerta = onCall({ region: REGIAO }, envolver(async (req) => {
  const adminUid = exigirAdmin(req); const id = req.data && req.data.id; if (typeof id !== 'string') throw new HttpsError('invalid-argument', 'id');
  const a = await repo.ler('alertasAdmin', id); if (!a) throw new HttpsError('not-found', 'alerta'); await repo.gravar('alertasAdmin', id, { ...a, status: 'resolvido', resolvidoPor: adminUid, resolvidoEm: agora() }); return { ok: true };
}));
