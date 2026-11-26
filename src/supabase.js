import { createClient } from "@supabase/supabase-js";

// ---------------------------------------------------------------------------------------------------------
// Conexão com o Supabase. Só a chave PÚBLICA (anon/publishable) vai para o app: ela sozinha não dá acesso a nada;
// quem protege os dados é o RLS do banco (supabase/migrations). A chave service_role/secret IGNORA o RLS e jamais
// pode estar aqui: se alguém colocá-la no .env por engano, o app a RECUSA e não conecta.
// ---------------------------------------------------------------------------------------------------------
function payloadJWT(chave) {
  try { const p = String(chave).split(".")[1]; return JSON.parse(atob(p.replace(/-/g, "+").replace(/_/g, "/"))); } catch (e) { return null; }
}
export function chaveInsegura(chave) {
  const c = String(chave || "").trim();
  if (/^sb_secret_/i.test(c)) return true;
  const p = payloadJWT(c);
  return !!(p && p.role === "service_role");
}
export function configValida(url, chave) {
  return /^https?:\/\/[^\s]+$/i.test(String(url || "").trim()) && String(chave || "").trim().length > 20 && !chaveInsegura(chave);
}

const URL_SB = import.meta.env.VITE_SUPABASE_URL || "";
const CHAVE_SB = import.meta.env.VITE_SUPABASE_ANON_KEY || "";
export const chaveBloqueada = chaveInsegura(CHAVE_SB);
if (chaveBloqueada) console.error("[INOVA] A chave do Supabase no app é SECRETA (service_role). Ela foi RECUSADA. Use somente a chave anon/publishable.");
else if (!configValida(URL_SB, CHAVE_SB)) console.warn("[INOVA] Supabase não configurado: defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no .env. O app abre em modo local (sem conta).");

export const supabaseConfigurado = configValida(URL_SB, CHAVE_SB);
// A sessão (token) fica no aparelho e é renovada sozinha: por isso a pessoa continua logada ao fechar e abrir o app.
export const supabase = supabaseConfigurado
  ? createClient(URL_SB.trim(), CHAVE_SB.trim(), { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "inova-sb-auth" } })
  : null;
// Endereço PÚBLICO do app, para onde voltam os links dos e-mails (confirmar conta, recuperar senha, trocar e-mail).
// 1) VITE_APP_URL (definido na Vercel); 2) senão o endereço atual do site; 3) nunca "localhost" em produção (app instalado no celular tem origem
// https://localhost): devolve undefined e o Supabase usa o "Site URL" configurado no painel (Authentication → URL Configuration).
const ehLocal = (u) => /^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(u || "");
export const urlDoApp = () => {
  const cfg = String(import.meta.env.VITE_APP_URL || "").trim().replace(/\/+$/, "");
  if (cfg) return cfg;
  const o = typeof window !== "undefined" ? window.location.origin : undefined;
  return import.meta.env.PROD && ehLocal(o) ? undefined : o;
};
// Cliente DESCARTÁVEL: serve só para conferir a senha atual antes de trocar senha/e-mail. Não guarda sessão nem avisa o cliente principal
// (se usasse o principal, o login de conferência recarregaria o app). Nunca chame signOut nele: o padrão do Supabase é sair de TODOS os aparelhos.
export function criarClienteDescartavel() {
  return supabaseConfigurado
    ? createClient(URL_SB.trim(), CHAVE_SB.trim(), { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "inova-sb-verificacao" } })
    : null;
}
