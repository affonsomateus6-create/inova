// Ações de assinatura que exigem usuário logado: pedir cancelamento (cliente) e vincular/reprocessar evento (administrador).
// O cancelamento NUNCA muda o status sozinho: só pede ao AbacatePay; o status muda quando o webhook "subscription.cancelled" chegar
// (e o cliente continua com acesso até o fim do período já pago).
export async function cancelarMinhaAssinatura({ uid, repo, api }) {
  const sub = await repo.assinaturaVigenteDoUsuario(uid);
  if (!sub) return { ok: false, erro: 'sem_assinatura_ativa' };
  if (await repo.cancelamentoRecente(uid)) return { ok: true, modo: 'ja_solicitado' };       // não repete (nem cria fila) em cliques seguidos
  const base = { user_id: uid, assinatura_id: sub.id };
  if (!sub.cakto_assinatura_id || !api || !api.configurada) { await repo.registrarCancelamento({ ...base, status: 'pendente', detalhe: sub.cakto_assinatura_id ? 'api_abacatepay_nao_configurada' : 'sem_id_abacatepay' }); return { ok: true, modo: 'manual' }; }
  try {
    const r = await api.cancelarAssinatura(sub.cakto_assinatura_id);
    // "Subscription doesn't exists or not active." = já estava cancelada: o webhook correspondente é quem atualiza o status.
    if (!r.ok && !/not active|already|cancel/i.test(String(r.erro || ''))) throw new Error('abacatepay_cancelar_' + (r.status || r.erro));
    await repo.registrarCancelamento({ ...base, status: 'enviado' }); return { ok: true, modo: 'automatico' };
  } catch (e) { await repo.registrarCancelamento({ ...base, status: 'erro', detalhe: String((e && e.message) || e).slice(0, 200) }); return { ok: true, modo: 'manual' }; }
}

// ADMIN: encaixa um evento guardado (vínculo pendente / produto desconhecido / erro) num cliente e processa de novo.
export async function reprocessarEvento({ chave, usuarioId = null, repo, processarEvento, agora }) {
  const e = await repo.eventoPorChave(chave);
  if (!e || !e.ev) return { ok: false, erro: 'evento_nao_encontrado' };
  if (!['erro', 'vinculo_pendente', 'oferta_desconhecida'].includes(e.resultado)) return { ok: false, erro: 'evento_ja_resolvido' };
  if (usuarioId && !(await repo.usuarioExiste(usuarioId))) return { ok: false, erro: 'cliente_nao_encontrado' };
  const r = await processarEvento({ ev: e.ev, repo, agora, usuarioForcado: usuarioId });
  return r.ok ? { ok: true, resultado: r.resultado, motivo: r.motivo } : { ok: false, erro: r.erro };
}
