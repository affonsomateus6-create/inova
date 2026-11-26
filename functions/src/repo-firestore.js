// Adaptador FINO entre o núcleo (testado) e o Firestore/Auth reais (Admin SDK). Não tem regra de negócio.
// ATENÇÃO: este arquivo só roda dentro do Firebase; não foi possível executá-lo no ambiente de desenvolvimento.
export function criarRepoFirestore(db, auth) {
  const jaExiste = (e) => e && (e.code === 6 || e.code === 'already-exists' || /ALREADY_EXISTS/.test(String(e.message)));
  const repo = {
    async ler(c, id) { const s = await db.collection(c).doc(id).get(); return s.exists ? s.data() : null; },
    async gravar(c, id, d) { await db.collection(c).doc(id).set(d); },
    async listarPlanos() { return (await db.collection('planos').get()).docs.map(d => d.data()); },
    async lerConfig() { return repo.ler('config', 'geral'); },
    // Só considera o e-mail se o Firebase Authentication o marcou como VERIFICADO.
    async uidPorEmailVerificado(email) {
      try { const u = await auth.getUserByEmail(email); return u.emailVerified ? u.uid : null; }
      catch (e) { if (e && e.code === 'auth/user-not-found') return null; throw e; }
    },
    async listarColecao(c, { onde = [], limite = 200 } = {}) {
      let q = db.collection(c); for (const [campo, op, valor] of onde) q = q.where(campo, op, valor);
      return (await q.limit(limite).get()).docs.map(d => ({ id: d.id, ...d.data() }));
    },
    async transacao(fn) {
      try {
        return await db.runTransaction(async (t) => fn({
          ler: async (c, id) => { const s = await t.get(db.collection(c).doc(id)); return s.exists ? s.data() : null; },
          criar: (c, id, d) => t.create(db.collection(c).doc(id), d),
          gravar: (c, id, d) => t.set(db.collection(c).doc(id), d),
        }));
      } catch (e) { if (jaExiste(e)) throw Object.assign(new Error('ja_existe'), { code: 'ja_existe' }); throw e; }
    },
  };
  return repo;
}
