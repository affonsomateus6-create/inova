// Imita o Firebase Authentication: mesmos nomes de função e MESMOS códigos de erro.
const K = (n) => 'fake:auth:' + n;
const ler = (n, pad) => { try { return JSON.parse(localStorage.getItem(K(n))) ?? pad; } catch (e) { return pad; } };
const gravar = (n, v) => localStorage.setItem(K(n), JSON.stringify(v));
const erro = (code) => Object.assign(new Error('Firebase: Error (' + code + ').'), { code });
const auth = { currentUser: null, languageCode: null };
const ouvintes = new Set();
let contador = ler('contador', 0);
function usuarioAtual() { const uid = ler('sessao', null); if (!uid) return null; const u = Object.values(ler('usuarios', {})).find((x) => x.uid === uid); return u ? { uid, email: u.email, displayName: null, metadata: {}, getIdTokenResult: async () => ({ claims: JSON.parse(localStorage.getItem('fake:auth:claims') || '{}') }) } : null; }
function avisar() { auth.currentUser = usuarioAtual(); setTimeout(() => ouvintes.forEach((cb) => cb(auth.currentUser)), 0); }
const falhaForcada = () => { const f = window.__fbFail; if (f && f.auth) { throw erro(f.auth); } };
export const getAuth = () => { auth.currentUser = usuarioAtual(); return auth; };
export async function createUserWithEmailAndPassword(a, email, senha) {
  falhaForcada();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || '')) throw erro('auth/invalid-email');
  if (String(senha || '').length < 6) throw erro('auth/weak-password');
  const us = ler('usuarios', {}); const k = email.toLowerCase();
  if (us[k]) throw erro('auth/email-already-in-use');
  contador += 1; gravar('contador', contador);
  us[k] = { uid: 'uid' + contador + 'x', email: k, senha }; gravar('usuarios', us); gravar('sessao', us[k].uid);
  avisar();
  return { user: usuarioAtual() };
}
export async function signInWithEmailAndPassword(a, email, senha) {
  falhaForcada();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || '')) throw erro('auth/invalid-email');
  const k = String(email).toLowerCase(); const falhas = ler('falhas', {});
  if ((falhas[k] || 0) >= 5) throw erro('auth/too-many-requests');
  const u = ler('usuarios', {})[k];
  if (!u || u.senha !== senha) { falhas[k] = (falhas[k] || 0) + 1; gravar('falhas', falhas); throw erro('auth/invalid-credential'); } // igual para "não existe" e "senha errada"
  delete falhas[k]; gravar('falhas', falhas); gravar('sessao', u.uid); avisar();
  return { user: usuarioAtual() };
}
export async function signOut() { gravar('sessao', null); avisar(); }
export function onAuthStateChanged(a, cb) { ouvintes.add(cb); setTimeout(() => cb(usuarioAtual()), 0); return () => ouvintes.delete(cb); }
export async function sendPasswordResetEmail(a, email) {
  falhaForcada();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || '')) throw erro('auth/invalid-email');
  if (ler('usuarios', {})[String(email).toLowerCase()]) gravar('resets', [...ler('resets', []), { email: String(email).toLowerCase(), idioma: auth.languageCode }]);
}
