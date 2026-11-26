import { supabase } from "./supabase";
import { perfilParaDoc } from "./perfil";

// perfis: 1 linha por usuário (dados pessoais e do estabelecimento). O RLS garante que só o dono lê e escreve;
// o user_id NUNCA é enviado pelo app: o banco usa o da sessão autenticada (DEFAULT auth.uid()).
export async function salvarPerfil(user, conta) {
  const doc = perfilParaDoc(conta, user.email);
  const { error } = await supabase.from("perfis").upsert({ nome: doc.nome || null, email: doc.email || null, dados: doc }, { onConflict: "user_id" })   // user_id: o banco usa o do token (DEFAULT auth.uid());
  if (error) throw error;
}
export async function carregarPerfil(uid) {
  const { data, error } = await supabase.from("perfis").select("nome,email,dados").eq("user_id", uid).maybeSingle();
  if (error) throw error;
  return data ? { ...(data.dados || {}), nome: (data.dados && data.dados.nome) || data.nome || "" } : null;
}
