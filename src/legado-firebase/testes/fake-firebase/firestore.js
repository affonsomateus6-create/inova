// Imita o Cloud Firestore + um ESPELHO MANUAL das regras de firestore.rules (para pegar formato de dado recusado).
const K = (p) => 'fake:fs:' + p;
const erro = (code) => Object.assign(new Error('Firestore: ' + code), { code });
const uidAtual = () => { try { const uid = JSON.parse(localStorage.getItem('fake:auth:sessao')); const u = Object.values(JSON.parse(localStorage.getItem('fake:auth:usuarios') || '{}')).find((x) => x.uid === uid); return u ? { uid, email: u.email } : null; } catch (e) { return null; } };
const str = (v, max) => typeof v === 'string' && v.length <= max;
function perfilValido(d, anterior, user) {
  const permitidas = ['email', 'nome', 'nomeLoja', 'ramoAtividade', 'pais', 'whatsapp', 'criadoEm', 'atualizadoEm'];
  if (!Object.keys(d).every((k) => permitidas.includes(k))) return false;
  if (!str(d.email, 254) || !user.email || d.email.toLowerCase() !== user.email.toLowerCase()) return false;
  for (const [k, m] of [['nome', 120], ['nomeLoja', 120], ['ramoAtividade', 60], ['pais', 60], ['whatsapp', 30]]) if (k in d && !str(d[k], m)) return false;
  if ('criadoEm' in d && !(typeof d.criadoEm === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.criadoEm))) return false;
  if (anterior && (anterior.criadoEm || '') !== (d.criadoEm || '')) return false;
  if ('atualizadoEm' in d && typeof d.atualizadoEm !== 'string') return false; // já resolvido do serverTimestamp
  return true;
}
function onboardingValido(d) {
  const top = ['v', 'language', 'answers', 'completedAt', 'skippedAt', 'updatedAt', 'atualizadoEm'];
  if (!Object.keys(d).every((k) => top.includes(k)) || d.v !== 1 || !['pt', 'en', 'es'].includes(d.language) || typeof d.answers !== 'object') return false;
  const a = d.answers;
  if (!Object.keys(a).every((k) => ['hasBusiness', 'businessType', 'companyName', 'teamSize'].includes(k))) return false;
  return ['', 'has', 'starting', 'planning'].includes(a.hasBusiness) && ['', 'store', 'food', 'fashion', 'beauty', 'services', 'online', 'other'].includes(a.businessType) && ['', 'solo', 'small', 'medium', 'large'].includes(a.teamSize) && str(a.companyName, 60);
}
function permitir(op, path, dados, anterior) {
  const user = uidAtual(); const seg = path.split('/');
  // Espelho de firestore.rules: planos e config só LEITURA (logado); assinaturas/{uid} só leitura do dono; NUNCA escrita pelo app.
  if (['planos', 'config', 'assinaturas', 'pagamentos'].includes(seg[0])) {
    if (!user || op !== 'get') return false;
    if (seg[0] === 'assinaturas') return seg[1] === user.uid;
    if (seg[0] === 'config') return seg[1] === 'geral';
    if (seg[0] === 'pagamentos') return !!(window.__fbPagamentoDe && window.__fbPagamentoDe[seg[1]] === user.uid);
    return true;
  }
  if (!user || seg[0] !== 'users' || seg[1] !== user.uid) return false;
  if (seg.length === 2) return op === 'get' || (op === 'write' && perfilValido(dados, anterior, user));
  if (seg[2] === 'onboarding') return op === 'get' || (op === 'write' && seg[3] === 'profile' && onboardingValido(dados));
  return true;
}
export const getFirestore = () => ({});
export const doc = (db, ...segs) => ({ path: segs.join('/') });
export const serverTimestamp = () => ({ __ts: true });
const resolver = (o) => JSON.parse(JSON.stringify(o, (k, v) => (v && v.__ts ? new Date().toISOString() : v)));
export async function setDoc(ref, dados, opts) {
  if (window.__fbFail && window.__fbFail.firestore) throw erro(window.__fbFail.firestore);
  const atual = JSON.parse(localStorage.getItem(K(ref.path)) || 'null');
  const novo = opts && opts.merge ? { ...(atual || {}), ...resolver(dados) } : resolver(dados);
  if (!permitir('write', ref.path, novo, atual)) throw erro('permission-denied');
  localStorage.setItem(K(ref.path), JSON.stringify(novo));
}
export async function getDoc(ref) {
  if (window.__fbFail && window.__fbFail.firestore) throw erro(window.__fbFail.firestore);
  if (!permitir('get', ref.path)) throw erro('permission-denied');
  const v = JSON.parse(localStorage.getItem(K(ref.path)) || 'null');
  return { exists: () => v !== null, data: () => v };
}

// ---- leitura em tempo real (onSnapshot) usada pela ponte de planos ----
export const collection = (db, ...segs) => ({ path: segs.join('/'), __colecao: true });
export const where = (campo, op, valor) => ({ campo, op, valor });
export const limit = (n) => ({ limite: n });
export const query = (ref, ...restricoes) => ({ ...ref, restricoes });
// Padrão de TESTE: config com a chave de lançamento desligada (ninguém é bloqueado) quando o teste não define outra.
const lerBruto = (path) => { const v = localStorage.getItem(K(path)); if (v !== null) return JSON.parse(v); return path === 'config/geral' ? { exigirAssinatura: false, diasCarencia: 3, toleranciaRenovacaoHoras: 24 } : null; };
export function onSnapshot(ref, ok, falha) {
  const rodar = () => {
    try {
      if (window.__fbFail && window.__fbFail.firestore) throw erro(window.__fbFail.firestore);
      if (ref.__colecao) {
        if (!['planos'].includes(ref.path)) throw erro('permission-denied');
        const docs = Object.keys(localStorage).filter((k) => k.startsWith(K(ref.path + '/'))).map((k) => ({ id: k.split('/').pop(), data: () => JSON.parse(localStorage.getItem(k)) }));
        ok({ docs });
      } else {
        if (!permitir('get', ref.path)) throw erro('permission-denied');
        const v = lerBruto(ref.path); ok({ exists: () => v !== null, data: () => v });
      }
    } catch (e) { if (falha) falha(e); }
  };
  setTimeout(rodar, 0); return () => {};
}
