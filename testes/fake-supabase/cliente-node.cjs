// Cliente simulado para testes em Node: mesma interface mínima do supabase-js, ligado direto ao servidor simulado.
function clienteNode(servidor, getToken) {
  class Q {
    constructor(t) { this.req = { tabela: t, filtros: [], ordens: [], faixa: null, op: null }; }
    select(c) { this.req.op = this.req.op || 'select'; this.req.cols = c; return this; } upsert(r, o) { this.req.op = 'upsert'; this.req.rows = Array.isArray(r) ? r : [r]; this.req.opts = o; return this; } delete() { this.req.op = 'delete'; return this; } update(v) { this.req.op = 'update'; this.req.values = v; return this; }
    eq(c, v) { this.req.filtros.push({ op: 'eq', col: c, val: v }); return this; } in(c, v) { this.req.filtros.push({ op: 'in', col: c, vals: v }); return this; }
    order(c, o) { this.req.ordens.push([c, !(o && o.ascending === false)]); return this; } range(a, b) { this.req.faixa = [a, b]; return this; } maybeSingle() { this.req.single = true; return this; }
    then(res, rej) { return (async () => { try { return await servidor.rpc('db', { token: getToken(), req: this.req }); } catch (e) { return { data: null, error: { message: 'TypeError: Failed to fetch' } }; } })().then(res, rej); }
  }
  return { from: (t) => new Q(t), rpc: async (nome) => { try { return await servidor.rpc('rpc', { token: getToken(), nome }); } catch (e) { return { data: null, error: { message: 'TypeError: Failed to fetch' } }; } },
    auth: {
      async signUp({ email, password, options }) { return servidor.rpc('auth.signUp', { email, password, options }); },
      async signInWithPassword({ email, password }) { return servidor.rpc('auth.signIn', { email, password }); },
      async signOut() { return { error: null }; },
    } };
}
module.exports = { clienteNode };
