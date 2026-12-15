// CLIENTE SUPABASE SIMULADO (substitui @supabase/supabase-js só nos testes). Fala com o servidor simulado via window.__sb (Playwright).
const CHAVE = 'inova-sb-auth';
const rpc = (op, p) => window.__sb(op, p);
const erroRede = () => ({ name: 'AuthRetryableFetchError', message: 'Failed to fetch', status: 0 });

export function createClient(url, chave, opcoes) {
  // persistSession:false (cliente descartável de conferência de senha) = sessão só na memória, não mexe na sessão do app.
  const memoria = !!(opcoes && opcoes.auth && opcoes.auth.persistSession === false); let sessaoMem = null;
  const lerSessao = () => { if (memoria) return sessaoMem; try { return JSON.parse(localStorage.getItem(CHAVE) || 'null'); } catch (e) { return null; } };
  const gravarSessao = (s) => { if (memoria) { sessaoMem = s; return; } if (s) localStorage.setItem(CHAVE, JSON.stringify(s)); else localStorage.removeItem(CHAVE); };
  const ouvintes = new Set(); const emitir = (ev, s) => ouvintes.forEach((f) => f(ev, s));
  const token = () => { const s = lerSessao(); return s ? s.access_token : null; };
  async function chamarAuth(op, p) { try { return await rpc('auth.' + op, p); } catch (e) { return { data: null, error: erroRede() }; } }
  const auth = {
    async signUp({ email, password, options }) { const r = await chamarAuth('signUp', { email, password, options: options && { data: options.data } }); if (!r.error && r.data.session) { gravarSessao(r.data.session); emitir('SIGNED_IN', r.data.session); } return r; },
    async signInWithPassword({ email, password }) { const r = await chamarAuth('signIn', { email, password }); if (!r.error) { gravarSessao(r.data.session); emitir('SIGNED_IN', r.data.session); } return r; },
    async verifyOtp({ token_hash, type }) { const r = await chamarAuth('verifyOtp', { token_hash, type }); if (!r.error) { gravarSessao(r.data.session); emitir('SIGNED_IN', r.data.session); } return r; },
    async signOut(o) { const t = token(); const escopo = (o && o.scope) || 'global'; await chamarAuth('signOut', { token: t, escopo }); if (escopo === 'others') return { error: null }; gravarSessao(null); emitir('SIGNED_OUT', null); return { error: null }; },   // como o real: sem 'scope' = global
    async resetPasswordForEmail(email, o) { return chamarAuth('reset', { email, redirectTo: o && o.redirectTo }); },
    async updateUser({ password, email }, o) { return chamarAuth('updateUser', { token: token(), password, email }); },
    async getSession() { return { data: { session: lerSessao() }, error: null }; },
    onAuthStateChange(cb) {
      ouvintes.add(cb);
      setTimeout(async () => { const s = lerSessao(); if (!s) return cb('INITIAL_SESSION', null); const r = await chamarAuth('getUser', { token: s.access_token }); if (r.error && r.error.status !== 0) { gravarSessao(null); cb('INITIAL_SESSION', null); } else cb('INITIAL_SESSION', s); }, 0);
      return { data: { subscription: { unsubscribe: () => ouvintes.delete(cb) } } };
    },
  };
  // Simula o clique no link do e-mail de recuperação (o Supabase real faz isso lendo o endereço da página: detectSessionInUrl).
  window.__sbAbrirLinkRecuperacao = async (tokenRec) => { const r = await chamarAuth('abrirLinkRecuperacao', { token: tokenRec }); if (r.error) return r; gravarSessao(r.data.session); emitir('PASSWORD_RECOVERY', r.data.session); return r; };
  class Consulta {
    constructor(t) { this.req = { tabela: t, filtros: [], ordens: [], faixa: null, op: null }; }
    select(c) { this.req.op = this.req.op || 'select'; this.req.cols = c; return this; }
    upsert(rows, o) { this.req.op = 'upsert'; this.req.rows = Array.isArray(rows) ? rows : [rows]; this.req.opts = o; return this; }
    delete() { this.req.op = 'delete'; return this; }
    update(v) { this.req.op = 'update'; this.req.values = v; return this; }
    eq(c, v) { this.req.filtros.push({ op: 'eq', col: c, val: v }); return this; }
    in(c, vals) { this.req.filtros.push({ op: 'in', col: c, vals }); return this; }
    order(c, o) { this.req.ordens.push([c, !(o && o.ascending === false)]); return this; }
    range(a, b) { this.req.faixa = [a, b]; return this; }
    limit(n) { this.req.faixa = [0, Math.max(0, Number(n) - 1)]; return this; }
    maybeSingle() { this.req.single = true; return this; }
    then(res, rej) { return (async () => { try { return await rpc('db', { token: token(), req: this.req }); } catch (e) { return { data: null, error: { message: 'TypeError: Failed to fetch' } }; } })().then(res, rej); }
  }
  return { auth, from: (t) => new Consulta(t), functions: { invoke: async (nome, o) => { try { return await rpc('functions', { token: token(), nome, body: o && o.body, origem: location.origin }); } catch (e) { return { data: null, error: { message: 'Failed to send a request to the Edge Function' } }; } } }, rpc: async (nome, args) => { try { return await rpc('rpc', { token: token(), nome, args }); } catch (e) { return { data: null, error: { message: 'TypeError: Failed to fetch' } }; } } };
}
