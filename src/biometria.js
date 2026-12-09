// Entrar com Face ID / digital (biometria do aparelho), como no iPhone.
//
// COMO FUNCIONA: usa o padrão WebAuthn do navegador com autenticador "de plataforma" — é o próprio Face ID / Touch ID /
// digital / reconhecimento facial do celular que confirma. O INOVA NUNCA vê o rosto nem a digital: só recebe "confirmou" ou "não".
// O QUE É: uma TRAVA DE TELA deste aparelho (abre o app só depois de confirmar). Não substitui o login da conta.
// ONDE NÃO EXISTE: navegadores/aparelhos sem biometria cadastrada, ou conexão sem https. Aí a opção nem aparece.
const CHAVE = 'inova-biometria';
export const SEGUNDOS_PARA_TRAVAR = 30;      // app fica 30 s em segundo plano => pede de novo ao voltar

const aleatorio = (n) => { const a = new Uint8Array(n); (globalThis.crypto || window.crypto).getRandomValues(a); return a; };
export const paraB64 = (buf) => { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const deB64 = (s) => { const t = String(s).replace(/-/g, '+').replace(/_/g, '/'); const bin = atob(t + '==='.slice((t.length + 3) % 4)); const b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); return b; };

export function lerBiometria() {
  try { const v = JSON.parse(localStorage.getItem(CHAVE) || 'null'); return v && typeof v.id === 'string' && v.id ? v : null; } catch (e) { return null; }
}
export function salvarBiometria(v) { try { if (v) localStorage.setItem(CHAVE, JSON.stringify(v)); else localStorage.removeItem(CHAVE); } catch (e) { /* sem armazenamento: segue sem travar */ } }

// A trava vale para a conta que a ativou (outra conta no mesmo aparelho não fica presa na biometria de quem saiu).
export const travaAtiva = (bio, email, logado) => !!(bio && logado && (!bio.email || bio.email === String(email || '').trim().toLowerCase()));

export async function biometriaDisponivel() {
  try {
    if (typeof window === 'undefined' || !window.PublicKeyCredential || !navigator.credentials) return false;
    if (window.isSecureContext === false) return false;
    return !!(await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch (e) { return false; }
}

const rpId = () => { try { return location.hostname || undefined; } catch (e) { return undefined; } };

// Cria a "chave" no aparelho (o sistema mostra o Face ID / digital). Devolve { ok, bio } ou { ok:false, motivo }.
export async function registrarBiometria({ email, nome }) {
  try {
    const cred = await navigator.credentials.create({ publicKey: {
      challenge: aleatorio(32), rp: { name: 'INOVA', id: rpId() },
      user: { id: aleatorio(16), name: String(email || nome || 'inova'), displayName: String(nome || email || 'INOVA') },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60000, attestation: 'none',
    } });
    if (!cred) return { ok: false, motivo: 'cancelado' };
    const bio = { id: paraB64(cred.rawId), email: String(email || '').trim().toLowerCase(), em: Date.now() };
    salvarBiometria(bio); return { ok: true, bio };
  } catch (e) { return { ok: false, motivo: e && e.name === 'NotAllowedError' ? 'cancelado' : 'falha' }; }
}

// Pede o Face ID / digital. true = a pessoa confirmou.
export async function verificarBiometria(bio) {
  try {
    const r = await navigator.credentials.get({ publicKey: {
      challenge: aleatorio(32), rpId: rpId(), userVerification: 'required', timeout: 60000,
      allowCredentials: [{ type: 'public-key', id: deB64(bio.id), transports: ['internal'] }],
    } });
    return !!r;
  } catch (e) { return false; }
}

// "Login fresco": a pessoa ACABOU de entrar com e-mail e senha (ou de se cadastrar). Ela já provou quem é, então o app NÃO pede Face ID em seguida.
// Face ID ou senha — um OU outro, nunca os dois. A marca vale 2 minutos (cobre o recarregamento do app logo após entrar).
const CHAVE_FRESCO = 'inova-login-fresco';
export const marcarLoginFresco = () => { try { localStorage.setItem(CHAVE_FRESCO, String(Date.now())); } catch (e) { /* sem armazenamento */ } };
export const loginFrescoRecente = (agora = Date.now(), ttl = 120000) => { try { const v = Number(localStorage.getItem(CHAVE_FRESCO) || 0); return v > 0 && agora - v >= 0 && agora - v < ttl; } catch (e) { return false; } };
export const limparLoginFresco = () => { try { localStorage.removeItem(CHAVE_FRESCO); } catch (e) { /* segue */ } };
