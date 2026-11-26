// Cliente da API pública da Cakto — SÓ endpoints da documentação oficial:
//   POST https://api.cakto.com.br/public_api/token/                       (client_id + client_secret → access_token, expires_in)
//   POST https://api.cakto.com.br/public_api/subscriptions/{id}/cancel/   (escopo "write subscriptions"; 400 = já cancelada)
//   GET  https://api.cakto.com.br/public_api/subscriptions/{id}/
// A troca de plano (change-plan) NÃO existe na API pública da Cakto (consta como "roadmap"): por isso o upgrade
// é uma compra nova + cancelamento da assinatura antiga.
export function criarCaktoApi({ clientId, clientSecret, fetchImpl = globalThis.fetch, base = 'https://api.cakto.com.br', agoraMs = () => Date.now() }) {
  let token = null, expira = 0;
  async function obterToken(forcar = false) {
    if (!clientId || !clientSecret) throw Object.assign(new Error('cakto_sem_credenciais'), { semCredenciais: true });
    if (!forcar && token && agoraMs() < expira - 60000) return token;
    const r = await fetchImpl(`${base}/public_api/token/`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret }).toString() });
    if (!r.ok) throw new Error(`cakto_token_http_${r.status}`);
    const j = await r.json();
    if (!j.access_token) throw new Error('cakto_token_invalido');
    token = j.access_token; expira = agoraMs() + (Number(j.expires_in) || 3600) * 1000;
    return token;
  }
  async function chamar(metodo, caminho, tentou = false) {
    const r = await fetchImpl(`${base}${caminho}`, { method: metodo, headers: { Authorization: `Bearer ${await obterToken(tentou)}` } });
    if (r.status === 401 && !tentou) return chamar(metodo, caminho, true);   // token expirou: pede outro uma vez
    return r;
  }
  return {
    async cancelarAssinatura(id) {
      const r = await chamar('POST', `/public_api/subscriptions/${encodeURIComponent(id)}/cancel/`);
      if (r.ok) return { ok: true };
      let detalhe = ''; try { detalhe = String((await r.json()).detail || ''); } catch { /* sem corpo */ }
      if (r.status === 400 && /cancelad/i.test(detalhe)) return { ok: true, jaCancelada: true };
      throw Object.assign(new Error(`cakto_cancelar_http_${r.status}`), { status: r.status, detalhe });
    },
    async obterAssinatura(id) {
      const r = await chamar('GET', `/public_api/subscriptions/${encodeURIComponent(id)}/`);
      if (!r.ok) throw Object.assign(new Error(`cakto_obter_http_${r.status}`), { status: r.status });
      return r.json();
    },
  };
}
