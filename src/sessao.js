import { contaDaNuvem } from "./perfil";

const comTempo = (promessa, ms) => Promise.race([promessa, new Promise((_, rej) => setTimeout(() => rej(new Error("tempo_esgotado")), ms))]);
const hojeISO = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };

// Quem está sem login (ou com a sessão expirada) NUNCA entra no app: a conta do visitante é sempre "deslogada".
// Isso fecha a brecha de uma sessão local antiga continuar "logada" sem passar pelo Firebase.
export async function prepararVisitante({ store }) {
  store.definirNamespace("");
  const c = await store.lerJSON("novix-account");
  if (c && c.loggedIn) await store.gravarJSON("novix-account", { ...c, loggedIn: false });
}

// Monta o espaço da conta que acabou de entrar. `store` e `nuvem` são injetados (assim dá para testar sem Firebase).
export async function prepararSessao({ user, intencao, store, nuvem }) {
  const email = String(user.email || "").toLowerCase();
  store.definirNamespace(user.uid);
  const existente = await store.lerJSON("novix-account");
  const cadastro = !!intencao && intencao.tipo === "cadastro" && String(intencao.email || "").toLowerCase() === email;
  let conta;
  if (!existente && cadastro) {
    await store.adotarDadosLocais();
    conta = { ...intencao.perfil, loggedIn: true, provider: "E-mail", email, uid: user.uid };
    for (const [k, v] of Object.entries(intencao.iniciais || {})) if ((await store.lerJSON(k)) == null) await store.gravarJSON(k, v);
    // Nuvem sem travar a entrada: se estiver offline ou o Firestore ainda não foi criado, o app abre do mesmo jeito.
    nuvem.salvarPerfil(user, conta).catch((e) => console.error("[INOVA] Perfil não salvo no Firestore:", e && e.code, e && e.message));
    if (conta.onboarding) nuvem.salvarOnboarding(user.uid, { onboarding: conta.onboarding, language: conta.onboarding.language }).catch((e) => console.error("[INOVA] Onboarding não salvo no Firestore:", e && e.code, e && e.message));
  } else if (!existente) {
    const [perfil, onb] = await Promise.all([
      comTempo(nuvem.carregarPerfil(user.uid), 6000).catch(() => null),
      comTempo(nuvem.carregarOnboarding(user.uid), 6000).catch(() => null),
    ]);
    conta = contaDaNuvem(user, perfil, onb, hojeISO());
  } else {
    conta = { ...existente, loggedIn: true, provider: "E-mail", email, uid: user.uid };
    if (String(existente.email || "").toLowerCase() !== email) nuvem.salvarPerfil(user, conta).catch(() => {});   // o e-mail foi trocado (link confirmado): o perfil no banco acompanha
  }
  await store.gravarJSON("novix-account", conta);
  for (const k of (intencao && intencao.limpar) || []) await store.removerVisitante(k);
  return conta;
}
