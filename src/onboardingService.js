import { supabase } from "./supabase";
import { montarDocumento } from "./onboardingDoc";

// Respostas do onboarding: configuracoes (chave = 'onboarding'), isoladas por usuário pelo RLS.
export async function salvarOnboarding(uid, payload) {
  const doc = montarDocumento(payload);
  const { error } = await supabase.from("configuracoes").upsert({ chave: "onboarding", valor: doc }, { onConflict: "user_id,chave" });
  if (error) throw error;
  return doc;
}
export async function carregarOnboarding(uid) {
  const { data, error } = await supabase.from("configuracoes").select("valor").eq("user_id", uid).eq("chave", "onboarding").maybeSingle();
  if (error) throw error;
  return data ? data.valor : null;
}
// O app chama window.NOVIX_ONBOARDING_SYNC.save(...) quando as respostas são concluídas ou editadas.
export function instalarSincronizacaoOnboarding() {
  if (typeof window === "undefined") return;
  const usuario = async () => { const { data } = await supabase.auth.getSession(); return data && data.session ? data.session.user : null; };
  window.NOVIX_ONBOARDING_SYNC = {
    save: async (payload) => { const u = await usuario(); if (!u) throw new Error("Usuário não autenticado: respostas mantidas só neste aparelho."); await salvarOnboarding(u.id, payload); },
    load: async () => { const u = await usuario(); return u ? carregarOnboarding(u.id) : null; },
  };
}
