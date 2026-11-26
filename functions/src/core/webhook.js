// ORQUESTRADOR DO WEBHOOK. Fluxo: autenticar → ler → achar o usuário → aplicar numa TRANSAÇÃO → efeitos externos.
// A transação grava o registro do evento junto com a mudança: se algo falhar nada fica pela metade, e a Cakto
// reenvia (responde-se 500). Se o evento já foi registrado, é duplicado: responde 200 e não faz nada.
import { verificarWebhook, normalizarEvento } from './cakto.js';
import { decidir, EVENTOS_QUE_PRECISAM_DE_USUARIO } from './estado.js';
import { CONFIG_PADRAO } from './catalogo.js';

const TOKEN_OK = /^[A-Za-z0-9_-]{16,64}$/;
const mapaPlanos = (lista) => Object.fromEntries((lista || []).map(p => [p.id, p]));

export async function processarWebhook({ rawBody, headers, repo, caktoApi, seg, agora = new Date().toISOString(), agoraMs = Date.parse(agora) }) {
  const v = verificarWebhook({ rawBody, headers, secret: seg.webhookSecret, agoraMs, toleranciaSeg: seg.toleranciaSeg, exigirAssinatura: seg.exigirAssinatura !== false });
  if (!v.ok) return { status: 401, corpo: { erro: v.erro } };
  let corpo; try { corpo = JSON.parse(Buffer.from(rawBody).toString('utf8')); } catch { return { status: 400, corpo: { erro: 'json_invalido' } }; }
  const ev = normalizarEvento(corpo, rawBody);
  if (!ev.ok) return { status: 400, corpo: { erro: ev.erro } };
  if (ev.callback && !TOKEN_OK.test(ev.callback)) ev.callback = null;      // vem de fora: nunca vira caminho de documento sem validar
  const planos = mapaPlanos(await repo.listarPlanos());
  const config = { ...CONFIG_PADRAO, ...((await repo.lerConfig()) || {}) };

  // 1) Quem é o cliente? callback (token que NÓS criamos) > índice da assinatura > e-mail VERIFICADO.
  let uid = null;
  if (ev.callback) { const c = await repo.ler('checkouts', ev.callback); if (c && c.uid) uid = c.uid; }
  if (!uid && ev.assinaturaId) { const i = await repo.ler('assinaturasProvedor', ev.assinaturaId); if (i && i.uid) uid = i.uid; }
  if (!uid && ev.email && EVENTOS_QUE_PRECISAM_DE_USUARIO.includes(ev.tipo)) uid = await repo.uidPorEmailVerificado(ev.email);

  if (!uid && EVENTOS_QUE_PRECISAM_DE_USUARIO.includes(ev.tipo)) {
    const r = await registrarPendente({ repo, ev, agora });
    return { status: 200, corpo: { resultado: r } };
  }
  const r = await aplicarEvento({ repo, ev, uid, planos, config, agora });
  if (r.efeitos.length) { try { await executarEfeitos({ repo, caktoApi, uid, efeitos: r.efeitos, agora }); } catch { /* já registrado como alerta */ } }
  return { status: 200, corpo: { resultado: r.resultado, motivo: r.motivo } };
}

async function registrarPendente({ repo, ev, agora }) {
  try {
    await repo.transacao(async (tx) => {
      if (await tx.ler('eventosPagamento', ev.chave)) throw Object.assign(new Error('dup'), { code: 'ja_existe' });
      tx.criar('eventosPagamento', ev.chave, registro(ev, null, 'vinculo_pendente', 'cliente_nao_identificado', [], agora, 'webhook'));
      tx.gravar('vinculosPendentes', ev.chave, { ev, status: 'aberto', criadoEm: agora });
      tx.gravar('alertasAdmin', `vinc_${ev.chave}`.slice(0, 200), { tipo: 'vinculo_pendente', chave: ev.chave, email: ev.email, status: 'aberto', criadoEm: agora });
    });
    return 'vinculo_pendente';
  } catch (e) { if (e.code === 'ja_existe') return 'duplicado'; throw e; }
}

const registro = (ev, uid, resultado, motivo, alertas, agora, origem) => ({ provedor: ev.provedor, chave: ev.chave, tipo: ev.tipo, uid, resultado, motivo, alertas, recebidoEm: agora, origem, resumo: { pedidoId: ev.pedidoId, assinaturaId: ev.assinaturaId, ofertaId: ev.ofertaId, valorCentavos: ev.valorCentavos, metodo: ev.metodo, email: ev.email, statusPedido: ev.statusPedido, refId: ev.refId } });

// Aplica UM evento de forma atômica e idempotente (usado pelo webhook e pela vinculação manual do administrador).
export async function aplicarEvento({ repo, ev, uid, planos, config, agora, chaveRegistro = ev.chave, origem = 'webhook' }) {
  try {
    return await repo.transacao(async (tx) => {
      if (await tx.ler('eventosPagamento', chaveRegistro)) return { resultado: 'duplicado', motivo: 'evento_ja_processado', efeitos: [] };
      const atual = uid ? await tx.ler('assinaturas', uid) : null;
      let checkout = null;
      if (ev.callback) { const c = await tx.ler('checkouts', ev.callback); if (c && c.uid === uid) checkout = { ...c, token: ev.callback }; }
      const d = decidir({ ev, atual, uid, empresaId: uid, planos, config, checkout, agora });
      tx.criar('eventosPagamento', chaveRegistro, registro(ev, uid, d.resultado, d.motivo, d.alertas, agora, origem));
      if (d.patch) tx.gravar('assinaturas', uid, d.patch);
      if (d.pagamento) tx.gravar('pagamentos', d.pagamento.id, d.pagamento);
      for (const i of d.indices) tx.gravar('assinaturasProvedor', i.id, { uid: i.uid, atualizadoEm: agora });
      if (d.checkout && checkout) { const { token, ...resto } = checkout; tx.gravar('checkouts', token, { ...resto, status: d.checkout.status, pedidoId: d.checkout.pedidoId, usadoEm: agora }); }
      for (const a of d.alertas) tx.gravar('alertasAdmin', `${a}_${chaveRegistro}`.slice(0, 200), { tipo: a, uid, chave: chaveRegistro, status: 'aberto', criadoEm: agora });
      return { resultado: d.resultado, motivo: d.motivo, efeitos: d.efeitos };
    });
  } catch (e) { if (e.code === 'ja_existe') return { resultado: 'duplicado', motivo: 'evento_ja_processado', efeitos: [] }; throw e; }
}

// Cancela a assinatura ANTIGA depois de um upgrade confirmado (evita cobrar duas vezes).
export async function executarEfeitos({ repo, caktoApi, uid, efeitos, agora }) {
  for (const ef of efeitos) {
    if (ef.tipo !== 'cancelar_assinatura_anterior') continue;
    let res = 'feito', erro = null;
    try { await caktoApi.cancelarAssinatura(ef.assinaturaId); }
    catch (e) { if (e && e.jaCancelada) res = 'feito'; else { res = 'falhou'; erro = String((e && e.message) || e).slice(0, 200); } }
    await repo.transacao(async (tx) => {
      const a = await tx.ler('assinaturas', uid);
      if (a && a.upgradeDe && a.upgradeDe.provedorAssinaturaId === ef.assinaturaId) tx.gravar('assinaturas', uid, { ...a, upgradeDe: { ...a.upgradeDe, cancelamento: res, erro, atualizadoEm: agora } });
      if (res === 'falhou') tx.gravar('alertasAdmin', `cancel_anterior_${ef.assinaturaId}`.slice(0, 200), { tipo: 'cancelamento_anterior_falhou', uid, assinaturaId: ef.assinaturaId, erro, status: 'aberto', criadoEm: agora });
    });
  }
}
