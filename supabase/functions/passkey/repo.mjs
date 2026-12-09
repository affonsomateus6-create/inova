// Banco real (Supabase, chave de serviço — só dentro da Edge Function) para a lógica de passkeys.
export function criarRepo(sb) {
  const ok = (r) => { if (r.error) throw new Error(r.error.message || 'banco'); return r.data; };
  return {
    async limparExpirados(agoraIso) { await sb.from('passkey_desafios').delete().lt('expira_em', agoraIso); },
    async criarDesafio(row) { return ok(await sb.from('passkey_desafios').insert(row).select('id').single()).id; },
    async consumirDesafio(id, tipo) { return ok(await sb.from('passkey_desafios').delete().eq('id', id).eq('tipo', tipo).select('*').maybeSingle()) || null; },   // apaga e devolve numa operação só: uso único
    async buscarCredencial(id) { return ok(await sb.from('passkeys').select('credential_id,user_id,public_key,alg,sign_count').eq('credential_id', id).maybeSingle()) || null; },
    async contarCredenciais(uid) { const r = await sb.from('passkeys').select('credential_id', { count: 'exact', head: true }).eq('user_id', uid); if (r.error) throw new Error(r.error.message); return r.count || 0; },
    async salvarCredencial(row) { ok(await sb.from('passkeys').upsert(row, { onConflict: 'credential_id' }).select('credential_id')); },
    async registrarUso(id, contador, agoraIso) { ok(await sb.from('passkeys').update({ sign_count: contador, usado_em: agoraIso }).eq('credential_id', id).select('credential_id')); },
    async removerCredencial(uid, id) { ok(await sb.from('passkeys').delete().eq('user_id', uid).eq('credential_id', id).select('credential_id')); },
    async usuario(uid) { const { data } = await sb.auth.admin.getUserById(uid); const u = data && data.user; return u ? { id: u.id, email: u.email, banido: !!(u.banned_until && Date.parse(u.banned_until) > Date.now()) } : null; },
    // Token de uso único para o app abrir a sessão (verifyOtp). Nenhum e-mail é enviado.
    async gerarToken(email) { const { data, error } = await sb.auth.admin.generateLink({ type: 'magiclink', email }); return !error && data && data.properties && data.properties.hashed_token ? data.properties.hashed_token : null; },
  };
}
