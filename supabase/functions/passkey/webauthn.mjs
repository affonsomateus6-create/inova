// WebAuthn (passkeys) só com WebCrypto: roda igual no Deno (Edge Function) e no Node (testes). Nenhuma biblioteca.
// Aqui só existem funções PURAS que conferem o que o aparelho mandou. Quem decide o que fazer depois é logica.mjs.
const dec = new TextDecoder();
const sub = () => (globalThis.crypto && globalThis.crypto.subtle);

export const paraB64 = (buf) => { const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const deB64 = (s) => {
  const t = String(s ?? '').replace(/-/g, '+').replace(/_/g, '/'); if (!/^[A-Za-z0-9+/]*$/.test(t)) throw new Error('b64');
  const bin = atob(t + '==='.slice((t.length + 3) % 4)); const b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); return b;
};
export const aleatorioB64 = (n = 32) => { const a = new Uint8Array(n); globalThis.crypto.getRandomValues(a); return paraB64(a); };
const sha256 = async (bytes) => new Uint8Array(await sub().digest('SHA-256', bytes));
const iguais = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
export const rpIdDaOrigem = (origem) => { try { return new URL(origem).hostname; } catch (e) { return ''; } };

// Assinatura ECDSA do WebAuthn vem em DER (SEQUENCE { r, s }); o WebCrypto quer r||s (32+32 bytes).
export function derParaRaw(der, tam = 32) {
  const b = der; let i = 0;
  if (b[i++] !== 0x30) throw new Error('der');
  let len = b[i++]; if (len & 0x80) { const n = len & 0x7f; len = 0; for (let k = 0; k < n; k++) len = (len << 8) | b[i++]; }
  const le = (rotulo) => { if (b[i++] !== 0x02) throw new Error('der'); let l = b[i++]; if (l & 0x80) { const n = l & 0x7f; l = 0; for (let k = 0; k < n; k++) l = (l << 8) | b[i++]; } let v = b.slice(i, i + l); i += l; while (v.length > 0 && v[0] === 0) v = v.slice(1); if (v.length > tam) throw new Error('der'); const o = new Uint8Array(tam); o.set(v, tam - v.length); return o; };
  const r = le(), s = le(); const raw = new Uint8Array(tam * 2); raw.set(r, 0); raw.set(s, tam); return raw;
}

const parseClientData = (b64) => {
  try { const raw = deB64(b64); const j = JSON.parse(dec.decode(raw)); return { raw, j }; } catch (e) { return null; }
};
export async function importarChave(spkiB64, alg) {
  if (alg === -7) return sub().importKey('spki', deB64(spkiB64), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  if (alg === -257) return sub().importKey('spki', deB64(spkiB64), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  throw new Error('alg');
}

// Registro: confere o desafio e a origem do que o aparelho mandou e se a chave pública é uma chave válida (ES256 ou RS256).
export async function verificarRegistro({ clientDataJSON, desafio, origensPermitidas, publicKey, alg }) {
  const cd = parseClientData(clientDataJSON); if (!cd) return { ok: false, erro: 'pedido' };
  if (cd.j.type !== 'webauthn.create') return { ok: false, erro: 'tipo' };
  if (cd.j.challenge !== desafio) return { ok: false, erro: 'desafio' };
  if (!origensPermitidas.includes(cd.j.origin) || cd.j.crossOrigin === true) return { ok: false, erro: 'origem' };
  try { await importarChave(publicKey, alg); } catch (e) { return { ok: false, erro: 'chave' }; }
  return { ok: true };
}

// Entrada: confere TUDO que o WebAuthn manda conferir: tipo, desafio, origem, rpIdHash, "usuário presente" + "verificado" (Face ID / digital),
// e a ASSINATURA sobre authenticatorData || sha256(clientDataJSON) com a chave pública guardada. Devolve o contador do aparelho.
export async function verificarAssercao({ clientDataJSON, authenticatorData, signature, desafio, origensPermitidas, publicKey, alg }) {
  const cd = parseClientData(clientDataJSON); if (!cd) return { ok: false, erro: 'pedido' };
  if (cd.j.type !== 'webauthn.get') return { ok: false, erro: 'tipo' };
  if (cd.j.challenge !== desafio) return { ok: false, erro: 'desafio' };
  if (!origensPermitidas.includes(cd.j.origin) || cd.j.crossOrigin === true) return { ok: false, erro: 'origem' };
  let ad, sig;
  try { ad = deB64(authenticatorData); sig = deB64(signature); } catch (e) { return { ok: false, erro: 'pedido' }; }
  if (ad.length < 37) return { ok: false, erro: 'pedido' };
  if (!iguais(ad.slice(0, 32), await sha256(new TextEncoder().encode(rpIdDaOrigem(cd.j.origin))))) return { ok: false, erro: 'rp' };
  const flags = ad[32];
  if (!(flags & 0x01)) return { ok: false, erro: 'presenca' };      // UP: a pessoa estava presente
  if (!(flags & 0x04)) return { ok: false, erro: 'verificacao' };   // UV: o aparelho confirmou (Face ID / digital), não só um toque
  const contador = ((ad[33] << 24) | (ad[34] << 16) | (ad[35] << 8) | ad[36]) >>> 0;
  const dados = new Uint8Array(ad.length + 32); dados.set(ad, 0); dados.set(await sha256(cd.raw), ad.length);
  let valido = false;
  try {
    const chave = await importarChave(publicKey, alg);
    valido = alg === -7 ? await sub().verify({ name: 'ECDSA', hash: 'SHA-256' }, chave, derParaRaw(sig), dados) : await sub().verify({ name: 'RSASSA-PKCS1-v1_5' }, chave, sig, dados);
  } catch (e) { valido = false; }
  return valido ? { ok: true, contador } : { ok: false, erro: 'assinatura' };
}
