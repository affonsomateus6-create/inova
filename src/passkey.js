// Entrar com Face ID / digital (passkey do aparelho), com a assinatura CONFERIDA NO SERVIDOR (Edge Function "passkey").
//  - O aparelho cria uma chave (WebAuthn, autenticador de plataforma: Face ID no iPhone, digital/rosto no Android). O INOVA guarda só a parte PÚBLICA, no Supabase.
//  - Para entrar, o servidor sorteia um desafio, o aparelho o assina com o Face ID e o servidor confere. Só então devolve um token de uso único que vira a sessão.
//  - No aparelho fica só a "conta salva": nome, e-mail, iniciais e o id da credencial. NUNCA a senha, nunca a chave privada, nunca o rosto/digital.
import { supabase, supabaseConfigurado } from './supabase';
import { paraB64, deB64, biometriaDisponivel } from './biometria';
import { entrarComTokenPasskey } from './authService';

const CHAVE = 'inova-conta-salva';
export const APP_VERSAO = '1.0.0';

export function lerContaSalva() {
  try { const v = JSON.parse(localStorage.getItem(CHAVE) || 'null'); return v && typeof v.email === 'string' && v.email ? v : null; } catch (e) { return null; }
}
export function gravarContaSalva(c) { try { if (c) localStorage.setItem(CHAVE, JSON.stringify(c)); else localStorage.removeItem(CHAVE); } catch (e) { /* sem armazenamento: segue sem conta salva */ } try { window.dispatchEvent(new Event('inova-conta-salva')); } catch (e) { /* sem DOM */ } }   // avisa a tela de entrada para reler (ex.: o Face ID foi ligado/desligado em Ajustes)
export const removerContaSalva = () => gravarContaSalva(null);
// Guarda/atualiza a conta salva ao entrar. Se mudou de conta, o id da credencial (que era da outra) não é herdado.
export function lembrarConta({ uid, nome, email }) {
  const ant = lerContaSalva(); const mail = String(email || '').trim().toLowerCase(); if (!mail) return ant;
  const mesma = ant && ant.uid === uid;
  const nova = { uid, nome: String(nome || '').trim() || (ant && mesma && ant.nome) || nomeDoEmail(mail), email: mail, credId: mesma ? ant.credId || null : null, em: mesma && ant.em ? ant.em : Date.now() };
  gravarContaSalva(nova); return nova;
}
export function definirCredencial(credId) { const c = lerContaSalva(); if (c) gravarContaSalva({ ...c, credId: credId || null }); }

export function nomeDoEmail(email) {
  const local = String(email || '').split('@')[0];
  const partes = local.split(/[._\-+]+/).map((p) => p.replace(/[^\p{L}]/gu, '')).filter((p) => p.length >= 2).slice(0, 2);
  return partes.map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join(' ') || 'INOVA';
}
export function iniciais(nome, email) {
  const partes = String(nome || '').trim().split(/\s+/).filter(Boolean);
  if (partes.length >= 2) return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return String(email || '?').slice(0, 2).toUpperCase();
}
// ma****@gmail.com
export function emailMascarado(email) {
  const [u, d] = String(email || '').split('@'); if (!d) return String(email || '');
  return u.slice(0, Math.min(2, u.length)) + '****@' + d;
}

export const passkeyDisponivel = () => (supabaseConfigurado ? biometriaDisponivel() : Promise.resolve(false));

async function chamar(corpo) {
  try {
    const { data, error } = await supabase.functions.invoke('passkey', { body: corpo });
    if (error || !data) return { ok: false, erro: 'rede' };
    return data;
  } catch (e) { return { ok: false, erro: 'rede' }; }
}
const motivoDe = (e) => (e && (e.name === 'NotAllowedError' || e.name === 'AbortError') ? 'cancelado' : 'falha');
const bytes = (b64) => deB64(b64);

// Cria a chave neste aparelho (o sistema mostra o Face ID / digital) e registra a parte pública no servidor. Exige estar logado.
export async function ativarPasskey() {
  if (!(await passkeyDisponivel())) return { ok: false, motivo: 'sem_suporte' };
  const o = await chamar({ acao: 'registrar-opcoes' });
  if (!o.ok) return { ok: false, motivo: 'falha' };
  let cred;
  try {
    cred = await navigator.credentials.create({ publicKey: {
      challenge: bytes(o.challenge), rp: { id: o.rp.id, name: o.rp.name },
      user: { id: bytes(o.user.id), name: o.user.name, displayName: o.user.displayName },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
      timeout: 60000, attestation: 'none',
    } });
  } catch (e) { return { ok: false, motivo: motivoDe(e) }; }
  if (!cred || !cred.response || typeof cred.response.getPublicKey !== 'function') return { ok: false, motivo: 'sem_suporte' };
  const pk = cred.response.getPublicKey(); const alg = cred.response.getPublicKeyAlgorithm ? cred.response.getPublicKeyAlgorithm() : -7;
  if (!pk) return { ok: false, motivo: 'sem_suporte' };
  const credId = paraB64(cred.rawId);
  const r = await chamar({ acao: 'registrar-verificar', desafioId: o.desafioId, id: credId, clientDataJSON: paraB64(cred.response.clientDataJSON), publicKey: paraB64(pk), alg, transports: cred.response.getTransports ? cred.response.getTransports() : ['internal'] });
  if (!r.ok) return { ok: false, motivo: r.erro === 'limite' ? 'limite' : 'falha' };
  definirCredencial(credId);
  return { ok: true, credId };
}

// Pede o Face ID / digital. Devolve a "assertion" assinada ou { motivo }.
async function pedirAssinatura({ credId, desafio, rpId }) {
  try {
    const a = await navigator.credentials.get({ publicKey: { challenge: bytes(desafio), rpId, userVerification: 'required', timeout: 60000, allowCredentials: [{ type: 'public-key', id: bytes(credId), transports: ['internal'] }] } });
    if (!a) return { motivo: 'cancelado' };
    return { a };
  } catch (e) { return { motivo: motivoDe(e) }; }
}

// SEM sessão (saiu da conta): Face ID => servidor confere => token => sessão. Devolve { ok } ou { ok:false, motivo: 'cancelado' | 'rede' | 'recusado' | 'falha' }.
export async function entrarComPasskey(credId) {
  if (!credId) return { ok: false, motivo: 'falha' };
  const o = await chamar({ acao: 'entrar-opcoes' });
  if (!o.ok) return { ok: false, motivo: o.erro === 'rede' ? 'rede' : 'falha' };
  const { a, motivo } = await pedirAssinatura({ credId, desafio: o.challenge, rpId: o.rpId });
  if (!a) return { ok: false, motivo };
  const r = await chamar({ acao: 'entrar-verificar', desafioId: o.desafioId, id: paraB64(a.rawId), clientDataJSON: paraB64(a.response.clientDataJSON), authenticatorData: paraB64(a.response.authenticatorData), signature: paraB64(a.response.signature) });
  if (!r.ok || !r.token_hash) return { ok: false, motivo: r.erro === 'rede' ? 'rede' : 'recusado' };
  const s = await entrarComTokenPasskey(r.token_hash);
  return s.ok ? { ok: true } : { ok: false, motivo: 'falha' };
}

// COM sessão aberta (app trancado ao abrir): só confirma o Face ID / digital deste aparelho para a mesma credencial. Funciona sem internet.
export async function confirmarPasskeyLocal(credId) {
  if (!credId) return { ok: false, motivo: 'falha' };
  const desafio = paraB64(crypto.getRandomValues(new Uint8Array(32)));
  const { a, motivo } = await pedirAssinatura({ credId, desafio, rpId: location.hostname });
  return a ? { ok: true } : { ok: false, motivo };
}

// Desativar: apaga a credencial no servidor (precisa estar logado) e tira o id desta conta salva.
export async function desativarPasskey() {
  const c = lerContaSalva(); if (!c || !c.credId) return { ok: true };
  const r = await chamar({ acao: 'remover', id: c.credId });
  if (!r.ok && r.erro !== 'rede') return { ok: false };
  definirCredencial(null); return { ok: true };
}
