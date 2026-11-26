// Funções PURAS do perfil do usuário (sem Firebase): fáceis de testar.
export function nomeDoEmail(email) {
  const local = String(email || "").split("@")[0];
  const partes = local.split(/[._\-+]+/).map((p) => p.replace(/[^\p{L}]/gu, "")).filter((p) => p.length >= 2).slice(0, 2);
  return partes.map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join(" ");
}
const limpar = (s, max) => String(s == null ? "" : s).replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

// O que vai para users/{uid}. NÃO inclui senha nem "assinaturaAtiva" (cobrança não pode ser decidida pelo próprio aparelho).
export function perfilParaDoc(conta, email) {
  const c = conta || {};
  const doc = { email: limpar(email || c.email, 254).toLowerCase() };
  for (const [k, max] of [["nome", 120], ["nomeLoja", 120], ["ramoAtividade", 60], ["pais", 60], ["whatsapp", 30]]) { const v = limpar(c[k], max); if (v) doc[k] = v; }
  if (/^\d{4}-\d{2}-\d{2}$/.test(c.criadoEm || "")) doc.criadoEm = c.criadoEm;
  return doc;
}
export const onboardingDeDoc = (d) => (d ? { v: d.v || 1, language: d.language || "pt", answers: { hasBusiness: "", businessType: "", companyName: "", teamSize: "", ...(d.answers || {}) }, completedAt: d.completedAt || null, skippedAt: d.skippedAt || null } : null);

// Conta local montada a partir do que existe na nuvem (login em aparelho novo).
export function contaDaNuvem(user, perfil, onboarding, hoje) {
  const email = String(user.email || "").toLowerCase();
  const p = perfil || {};
  const onb = onboardingDeDoc(onboarding);
  return {
    loggedIn: true, provider: "E-mail", uid: user.uid, email,
    nome: p.nome || user.displayName || nomeDoEmail(email),
    nomeLoja: p.nomeLoja || (onb && onb.answers.companyName) || "", ramoAtividade: p.ramoAtividade || "", pais: p.pais || "", whatsapp: p.whatsapp || "",
    criadoEm: p.criadoEm || hoje, assinaturaAtiva: false,
    ...(onb ? { onboarding: onb } : {}),
  };
}
