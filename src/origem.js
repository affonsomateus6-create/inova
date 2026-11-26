// ORIGEM DO CADASTRO: "site" (página de vendas) ou "whatsapp" (link que o vendedor manda no X1).
// O link traz ?origem=whatsapp (ou ?origem=site). Guardamos no aparelho para sobreviver até o cadastro, e o cadastro grava no banco
// (perfis.origem). Daí o checkout herda a origem. É só INFORMAÇÃO de marketing: não dá acesso a nada.
export const CHAVE_ORIGEM = "inova-origem";
export const ORIGENS = ["site", "whatsapp", "outro"];

export function normalizarOrigem(v) {
  const s = String(v == null ? "" : v).trim().toLowerCase().slice(0, 40);
  if (!s) return null;
  if (/^(whats|whatsapp|wpp|zap|wa|x1)$/.test(s) || s.startsWith("whats")) return "whatsapp";
  if (/^(site|pagina|página|landing|lp|web)$/.test(s)) return "site";
  return "outro";
}
// Lê da URL (?origem= | ?o= | ?utm_source= | ?src=). Devolve null se não houver.
export function origemDaUrl(search) {
  try {
    const p = new URLSearchParams(String(search || ""));
    for (const k of ["origem", "o", "utm_source", "src"]) { const v = normalizarOrigem(p.get(k)); if (v) return v; }
  } catch (e) { /* url inválida */ }
  return null;
}
// ?cadastro=1 (ou qualquer origem explícita) abre direto a aba "Criar conta".
export function querCadastro(search) {
  try { const p = new URLSearchParams(String(search || "")); return p.get("cadastro") === "1" || p.get("cadastro") === "true" || !!origemDaUrl(search); } catch (e) { return false; }
}
const guardado = (st) => { try { return normalizarOrigem((st || localStorage).getItem(CHAVE_ORIGEM)); } catch (e) { return null; } };
// Chame uma vez ao abrir o app: se a URL trouxe a origem, ela passa a valer (a mais recente escolhida pelo vendedor/link ganha).
export function registrarOrigem(search = (typeof location !== "undefined" ? location.search : ""), st) {
  const o = origemDaUrl(search);
  if (o) { try { (st || localStorage).setItem(CHAVE_ORIGEM, o); } catch (e) { /* sem armazenamento: vale só nesta abertura */ } }
  return origemAtual(st, o);
}
export function origemAtual(st, daUrl) { return daUrl || guardado(st) || "site"; }
