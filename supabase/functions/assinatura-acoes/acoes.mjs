// Ações de assinatura que exigem usuário logado: pedir cancelamento (cliente) e vincular/reprocessar evento (administrador).
// O cancelamento NUNCA muda o status sozinho: só pede à Cakto; o status muda quando o webhook "subscription_canceled" chegar.
export function criarCaktoApi({ clientId, clientSecret, fetchImpl = globalThis.fetch, base = 'https://api.cakto.com.br', agoraMs = () => Date.now() }) {
  let token = null, expira = 0;
  async function obterToken(forcar = false) {
    if (!clientId || !clientSecret) throw Object.assign(new Error('cakto_sem_credenciais'), { semCredenciais: true });
    if (!forcar && token && agoraMs() < expira - 60000) return token;
    const r = await fetchImpl(`${base}/public_api/token/`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret }).toString() });
    if (!r.ok) throw new Error(`cakto_token_http_${r.status}`);
    const j = await r.json(); if (!j.access_token) throw new Error('cakto_token_invalido');
    token = j.access_token; expira = agoraMs() + (Number(j.expires_in) || 3600) * 1000; return token;
  }
  async function chamar(metodo, caminho, tentou = false) {
    const r = await fetchImpl(`${base}${caminho}`, { method: metodo, headers: { Authorization: `Bearer ${await obterToken(tentou)}` } });
    if (r.status === 401 && !tentou) return chamar(metodo, caminho, true);
    return r;
  }
  return {
    configurada: !!(clientId && clientSecret),
    async cancelarAssinatura(id) {
      const r = await chamar('POST', `/public_api/subscriptions/${encodeURIComponent(id)}/cancel/`);
      if (r.ok) return { ok: true };
      let detalhe = ''; try { detalhe = String((await r.json()).detail || ''); } catch { /* sem corpo */ }
      if (r.status === 400 && /cancelad/i.test(detalhe)) return { ok: true, jaCancelada: true };
      throw Object.assign(new Error(`cakto_cancelar_http_${r.status}`), { status: r.status });
    },
  };
}

export async function cancelarMinhaAssinatura({ uid, repo, api }) {
  const sub = await repo.assinaturaVigenteDoUsuario(uid);
  if (!sub) return { ok: false, erro: 'sem_assinatura_ativa' };
  if (await repo.cancelamentoRecente(uid)) return { ok: true, modo: 'ja_solicitado' };       // não repete (nem cria fila) em cliques seguidos
  const base = { user_id: uid, assinatura_id: sub.id };
  if (!sub.cakto_assinatura_id || !api || !api.configurada) { await repo.registrarCancelamento({ ...base, status: 'pendente', detalhe: sub.cakto_assinatura_id ? 'api_cakto_nao_configurada' : 'sem_id_cakto' }); return { ok: true, modo: 'manual' }; }
  try { await api.cancelarAssinatura(sub.cakto_assinatura_id); await repo.registrarCancelamento({ ...base, status: 'enviado' }); return { ok: true, modo: 'automatico' }; }
  catch (e) { await repo.registrarCancelamento({ ...base, status: 'erro', detalhe: String((e && e.message) || e).slice(0, 200) }); return { ok: true, modo: 'manual' }; }
}

// ADMIN: encaixa um evento guardado (vínculo pendente / oferta desconhecida / erro) num cliente e processa de novo.
export async function reprocessarEvento({ chave, usuarioId = null, repo, processarEvento, agora }) {
  const e = await repo.eventoPorChave(chave);
  if (!e || !e.ev) return { ok: false, erro: 'evento_nao_encontrado' };
  if (!['erro', 'vinculo_pendente', 'oferta_desconhecida'].includes(e.resultado)) return { ok: false, erro: 'evento_ja_resolvido' };
  if (usuarioId && !(await repo.usuarioExiste(usuarioId))) return { ok: false, erro: 'cliente_nao_encontrado' };
  const r = await processarEvento({ ev: e.ev, repo, agora, usuarioForcado: usuarioId });
  return r.ok ? { ok: true, resultado: r.resultado, motivo: r.motivo } : { ok: false, erro: r.erro };
}

// CLIENTE: quem pagou FORA do app (link da Cakto direto, sem conta ainda) fica como "vínculo pendente".
// Quando a pessoa entra no app com o MESMO e-mail (já confirmado), os pagamentos dela são encaixados na conta automaticamente.
// Só e-mail confirmado: ninguém pega o pagamento de outra pessoa digitando o e-mail dela.
export async function reivindicarPendentes({ uid, email, emailConfirmado, repo, processarEvento, agora }) {
  if (!email || !emailConfirmado) return { ok: true, aplicados: 0, motivo: 'email_nao_confirmado' };
  const lista = await repo.pendentesPorEmail(email);
  let aplicados = 0;
  for (const e of lista) {                                             // em ordem de chegada: compra antes da renovação
    const r = await reprocessarEvento({ chave: e.chave, usuarioId: uid, repo, processarEvento, agora });
    if (r.ok && r.resultado === 'aplicado') aplicados++;
  }
  return { ok: true, aplicados, encontrados: lista.length };
}
