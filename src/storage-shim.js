import { Preferences } from '@capacitor/preferences';

// -----------------------------------------------------------------------
// Recria a interface "window.storage" que o app usa, com armazenamento real
// (Capacitor Preferences: no Android grava no aparelho; no navegador usa
// localStorage).
//
// NOVO: os dados são SEPARADOS POR CONTA. Quem está logado no Firebase tem o
// próprio espaço (u:<uid>:chave); o visitante usa as chaves antigas, sem
// prefixo. Só o idioma é compartilhado.
// -----------------------------------------------------------------------
let ns = '';
const GLOBAIS = new Set(['novix-lang', 'novix-tema']); // idioma e tema (claro/escuro) valem para o aparelho, em qualquer conta
// Dados de antes do login real (conta local única). Entram na PRIMEIRA conta criada no aparelho.
const NAO_ADOTAR = new Set(['novix-lang', 'novix-tema', 'novix-onb-draft', 'novix-account', 'novix-users', 'novix-legado-adotado']);
const chaveReal = (key) => (ns && !GLOBAIS.has(key) ? `u:${ns}:${key}` : key);

export function definirNamespace(uid) { ns = uid || ''; }
export function namespaceAtual() { return ns; }

async function get(key) {
  const { value } = await Preferences.get({ key: chaveReal(key) });
  if (value === null || value === undefined) throw new Error(`Chave "${key}" não encontrada`);
  return { key, value };
}
// Sincronização com o Supabase (dadosService): ligada DEPOIS do login. O app continua lendo e gravando aqui como sempre.
let sinc = null;
export function ligarSincronizacao(motor) { sinc = motor; }
async function lerRaw(key) { const { value } = await Preferences.get({ key: chaveReal(key) }); return value === undefined ? null : value; }
// Cópia local da conta, usada pelo motor de sincronização (mesmo espaço u:<uid>:chave).
export const cacheLocal = { ler: lerRaw, gravar: async (key, value) => { await Preferences.set({ key: chaveReal(key), value: String(value) }); }, remover: async (key) => { await Preferences.remove({ key: chaveReal(key) }); } };
async function set(key, value) {
  const anterior = sinc ? await lerRaw(key) : null;
  await Preferences.set({ key: chaveReal(key), value: String(value) });
  if (sinc) sinc.agendar(key, String(value), anterior);
  return { key, value };
}
async function del(key) { await Preferences.remove({ key: chaveReal(key) }); return { key, deleted: true }; }
async function list(prefix) {
  const { keys } = await Preferences.keys();
  const base = ns ? `u:${ns}:` : '';
  const doEspaco = ns ? keys.filter((k) => k.startsWith(base)).map((k) => k.slice(base.length)) : keys.filter((k) => !k.startsWith('u:'));
  return { keys: prefix ? doEspaco.filter((k) => k.startsWith(prefix)) : doEspaco };
}
window.storage = { get, set, delete: del, list };

// ---- auxiliares da sessão (sessao.js) ----
export async function lerJSON(key) { try { const r = await get(key); return JSON.parse(r.value); } catch (e) { return null; } }
export async function gravarJSON(key, valor) { await set(key, JSON.stringify(valor)); }
// Apaga uma chave do espaço do VISITANTE, esteja o namespace que estiver ativo.
export async function removerVisitante(key) { await Preferences.remove({ key }); }
export async function lerVisitante(key) { const { value } = await Preferences.get({ key }); try { return value == null ? null : JSON.parse(value); } catch (e) { return null; } }
export async function gravarVisitante(key, valor) { await Preferences.set({ key, value: JSON.stringify(valor) }); }

// Copia os dados antigos (sem prefixo) para a conta recém-criada, UMA vez por aparelho, e só quando há dado de verdade
// (listas/objetos vazios são o valor inicial do app e não contam). Os dados antigos ficam intactos como cópia;
// só a lista de contas locais (com senhas em texto puro) é apagada.
const VAZIO = new Set(['[]', '{}', 'null', '""', '']);
export async function adotarDadosLocais() {
  if (!ns) throw new Error('Sem conta ativa para receber os dados.');
  await Preferences.remove({ key: 'novix-users' });
  const jaFoi = await Preferences.get({ key: 'novix-legado-adotado' });
  if (jaFoi.value) return { adotou: false, motivo: 'ja_adotado' };
  const { keys } = await Preferences.keys();
  let copiadas = 0;
  for (const k of keys.filter((x) => x.startsWith('novix-') && !NAO_ADOTAR.has(x))) {
    const { value } = await Preferences.get({ key: k });
    if (value == null || VAZIO.has(String(value).trim())) continue;
    const destino = `u:${ns}:${k}`;
    const existe = await Preferences.get({ key: destino });
    if (existe.value != null && !VAZIO.has(String(existe.value).trim())) continue;
    await Preferences.set({ key: destino, value });
    copiadas += 1;
  }
  if (copiadas > 0) await Preferences.set({ key: 'novix-legado-adotado', value: ns });
  return { adotou: copiadas > 0, chaves: copiadas };
}
