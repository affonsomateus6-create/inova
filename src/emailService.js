// E-mail de boas-vindas (Resend, pela Edge Function "enviar-email"). Melhor esforço: se falhar, o app segue normal e tenta na próxima entrada.
import { supabase, supabaseConfigurado } from "./supabase";

const chaveLocal = (uid) => "inova-boasvindas-" + uid;

export async function enviarBoasVindas(uid) {
  try {
    if (!supabaseConfigurado || !supabase || !uid) return false;
    try { if (localStorage.getItem(chaveLocal(uid)) === "1") return true; } catch (e) { /* sem armazenamento: o servidor também impede repetir */ }
    const { data, error } = await supabase.functions.invoke("enviar-email", { body: { tipo: "boas_vindas" } });
    if (error || !data || data.ok !== true) return false;
    try { localStorage.setItem(chaveLocal(uid), "1"); } catch (e) { /* ok */ }
    return true;
  } catch (e) { return false; }
}
