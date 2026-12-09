// Regras do Face ID / digital validado no servidor. Funções puras com o banco injetado (repo) — o mesmo código roda na Edge Function e nos testes.
// Respostas: { ok: true, ... } ou { ok: false, erro: 'codigo' } (o app traduz o código). Erros de conferência são sempre genéricos ("falhou"),
// para ninguém descobrir se um aparelho/e-mail existe.
import { aleatorioB64, deB64, paraB64, rpIdDaOrigem, verificarAssercao, verificarRegistro } from './webauthn.mjs';

export const TTL_DESAFIO_MS = 2 * 60 * 1000;     // o desafio vale 2 min e só 1 vez
export const MAX_PASSKEYS = 5;                    // aparelhos por conta
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ehB64 = (s, max = 4096) => typeof s === 'string' && s.length > 0 && s.length <= max && /^[A-Za-z0-9_-]+$/.test(s);
const FALHOU = { ok: false, erro: 'falhou' };

const origemOk = (origem, permitidas) => typeof origem === 'string' && permitidas.includes(origem);

export async function opcoesRegistro({ repo, usuario, origem, origensPermitidas, agora }) {
  if (!usuario || !usuario.id) return { ok: false, erro: 'login' };
  if (!origemOk(origem, origensPermitidas)) return { ok: false, erro: 'origem' };
  await repo.limparExpirados(new Date(agora).toISOString());
  const challenge = aleatorioB64(32);
  const desafioId = await repo.criarDesafio({ tipo: 'registrar', challenge, user_id: usuario.id, expira_em: new Date(agora + TTL_DESAFIO_MS).toISOString() });
  return { ok: true, desafioId, challenge, rp: { id: rpIdDaOrigem(origem), name: 'INOVA' }, user: { id: paraB64(new TextEncoder().encode(usuario.id)), name: usuario.email || usuario.id, displayName: usuario.nome || usuario.email || 'INOVA' } };
}

export async function concluirRegistro({ repo, usuario, origensPermitidas, agora, p }) {
  if (!usuario || !usuario.id) return { ok: false, erro: 'login' };
  if (!p || !UUID.test(p.desafioId || '') || !ehB64(p.id, 1400) || !ehB64(p.clientDataJSON) || !ehB64(p.publicKey) || ![-7, -257].includes(p.alg)) return { ok: false, erro: 'pedido' };
  const d = await repo.consumirDesafio(p.desafioId, 'registrar');
  if (!d || d.user_id !== usuario.id || Date.parse(d.expira_em) < agora) return FALHOU;
  const v = await verificarRegistro({ clientDataJSON: p.clientDataJSON, desafio: d.challenge, origensPermitidas, publicKey: p.publicKey, alg: p.alg });
  if (!v.ok) return FALHOU;
  const existente = await repo.buscarCredencial(p.id);
  if (existente && existente.user_id !== usuario.id) return FALHOU;              // credencial de outra conta: nunca sobrescreve
  if (!existente && (await repo.contarCredenciais(usuario.id)) >= MAX_PASSKEYS) return { ok: false, erro: 'limite' };
  const transports = Array.isArray(p.transports) ? p.transports.filter((t) => ['internal', 'hybrid', 'usb', 'nfc', 'ble'].includes(t)).slice(0, 5) : [];
  await repo.salvarCredencial({ credential_id: p.id, user_id: usuario.id, public_key: p.publicKey, alg: p.alg, sign_count: 0, transports, apelido: typeof p.apelido === 'string' ? p.apelido.slice(0, 60) : null });
  return { ok: true };
}

export async function opcoesEntrada({ repo, origem, origensPermitidas, agora }) {
  if (!origemOk(origem, origensPermitidas)) return { ok: false, erro: 'origem' };
  await repo.limparExpirados(new Date(agora).toISOString());
  const challenge = aleatorioB64(32);
  const desafioId = await repo.criarDesafio({ tipo: 'entrar', challenge, user_id: null, expira_em: new Date(agora + TTL_DESAFIO_MS).toISOString() });
  return { ok: true, desafioId, challenge, rpId: rpIdDaOrigem(origem) };
}

// Confere a assinatura e, só se estiver tudo certo, pede ao banco um token de entrada de uso único para esta conta.
export async function concluirEntrada({ repo, origensPermitidas, agora, p }) {
  if (!p || !UUID.test(p.desafioId || '') || !ehB64(p.id, 1400) || !ehB64(p.clientDataJSON) || !ehB64(p.authenticatorData) || !ehB64(p.signature)) return { ok: false, erro: 'pedido' };
  const d = await repo.consumirDesafio(p.desafioId, 'entrar');                    // consome ANTES de conferir: cada desafio só tem uma chance
  if (!d || Date.parse(d.expira_em) < agora) return FALHOU;
  const cred = await repo.buscarCredencial(p.id);
  if (!cred) return FALHOU;
  const v = await verificarAssercao({ clientDataJSON: p.clientDataJSON, authenticatorData: p.authenticatorData, signature: p.signature, desafio: d.challenge, origensPermitidas, publicKey: cred.public_key, alg: cred.alg });
  if (!v.ok) return FALHOU;
  const antes = Number(cred.sign_count || 0);
  if ((v.contador !== 0 || antes !== 0) && v.contador <= antes) return FALHOU;   // contador não subiu: a chave pode ter sido copiada
  const u = await repo.usuario(cred.user_id);
  if (!u || !u.email || u.banido) return FALHOU;
  const token = await repo.gerarToken(u.email);
  if (!token) return { ok: false, erro: 'interno' };
  await repo.registrarUso(p.id, v.contador, new Date(agora).toISOString());
  return { ok: true, token_hash: token, email: u.email };
}

export async function removerCredencial({ repo, usuario, id }) {
  if (!usuario || !usuario.id) return { ok: false, erro: 'login' };
  if (!ehB64(id, 1400)) return { ok: false, erro: 'pedido' };
  await repo.removerCredencial(usuario.id, id);
  return { ok: true };
}

export async function minhaCredencial({ repo, usuario, id }) {
  if (!usuario || !usuario.id) return { ok: false, erro: 'login' };
  if (!ehB64(id, 1400)) return { ok: true, ativa: false };
  const c = await repo.buscarCredencial(id);
  return { ok: true, ativa: !!(c && c.user_id === usuario.id) };
}

export function rotear(acao) { return ({ 'registrar-opcoes': 'opcoesRegistro', 'registrar-verificar': 'concluirRegistro', 'entrar-opcoes': 'opcoesEntrada', 'entrar-verificar': 'concluirEntrada', remover: 'removerCredencial', verificar: 'minhaCredencial' })[acao] || null; }
