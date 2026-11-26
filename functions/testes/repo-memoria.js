// Banco EM MEMÓRIA só para os testes. Imita regras do Firestore que causam bugs "só em produção":
//  • rejeita valores undefined; • leitura DEPOIS de escrita na mesma transação é proibida;
//  • create() falha se o documento já existe; • transações são atômicas e serializadas.
export function criarRepoMemoria({ emailsVerificados = {} } = {}) {
  const dados = new Map(); let fila = Promise.resolve(); const gancho = { antesDoCommit: null };
  const col = (c) => { if (!dados.has(c)) dados.set(c, new Map()); return dados.get(c); };
  const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
  const semUndefined = (v, caminho) => {
    if (v === undefined) throw new Error(`Firestore recusa undefined em ${caminho}`);
    if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) semUndefined(x, `${caminho}.${k}`);
  };
  const repo = {
    _dados: dados, gancho,
    async ler(c, id) { const d = col(c).get(id); return d === undefined ? null : clone(d); },
    async gravar(c, id, d) { semUndefined(d, `${c}/${id}`); col(c).set(id, clone(d)); },
    async listarPlanos() { return [...col('planos').values()].map(clone); },
    async lerConfig() { const c = col('config').get('geral'); return c ? clone(c) : null; },
    async uidPorEmailVerificado(email) { return emailsVerificados[email] || null; },
    async listarColecao(c) { return [...col(c).entries()].map(([id, d]) => ({ id, ...clone(d) })); },
    transacao(fn) {
      const exec = async () => {
        const escritas = []; let escreveu = false;
        const tx = {
          async ler(c, id) { if (escreveu) throw new Error('Firestore: leitura depois de escrita na transação'); return repo.ler(c, id); },
          criar(c, id, d) { semUndefined(d, `${c}/${id}`); escreveu = true; escritas.push({ op: 'criar', c, id, d: clone(d) }); },
          gravar(c, id, d) { semUndefined(d, `${c}/${id}`); escreveu = true; escritas.push({ op: 'gravar', c, id, d: clone(d) }); },
        };
        const r = await fn(tx);
        if (gancho.antesDoCommit) await gancho.antesDoCommit();
        for (const w of escritas) if (w.op === 'criar' && col(w.c).has(w.id)) throw Object.assign(new Error('ja_existe'), { code: 'ja_existe' });
        for (const w of escritas) col(w.c).set(w.id, w.d);
        return r;
      };
      const p = fila.then(exec, exec); fila = p.catch(() => {}); return p;
    },
  };
  return repo;
}
