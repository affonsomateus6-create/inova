// -----------------------------------------------------------------------
// Monta o documento de onboarding que vai para o Firestore.
// Módulo PURO (sem importar o Firebase) para poder ser testado isoladamente.
// Só passam valores conhecidos: nada vindo do app entra sem validação — e as
// regras do Firestore (firestore.rules) repetem a mesma validação no servidor.
// -----------------------------------------------------------------------
export const IDIOMAS = ["pt", "en", "es"];
export const HAS = ["has", "starting", "planning"];
export const TIPOS = ["store", "food", "fashion", "beauty", "services", "online", "other"];
export const EQUIPE = ["solo", "small", "medium", "large"];
export const CAMPOS_DOC = ["v", "language", "answers", "completedAt", "skippedAt", "updatedAt"];

export function limparTexto(s, max = 60) {
  return String(s == null ? "" : s).replace(/[\u0000-\u001F\u007F]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
}

export function montarDocumento(payload) {
  const o = (payload && payload.onboarding) || {};
  const a = o.answers || {};
  const idioma = o.language || (payload && payload.language);
  const nome = limparTexto(a.companyName, 60);
  return {
    v: 1,
    language: IDIOMAS.includes(idioma) ? idioma : "pt",
    answers: {
      hasBusiness: HAS.includes(a.hasBusiness) ? a.hasBusiness : "",
      businessType: TIPOS.includes(a.businessType) ? a.businessType : "",
      companyName: /[\p{L}\p{N}]/u.test(nome) ? nome : "",
      teamSize: EQUIPE.includes(a.teamSize) ? a.teamSize : "",
    },
    completedAt: typeof o.completedAt === "string" ? o.completedAt : null,
    skippedAt: typeof o.skippedAt === "string" ? o.skippedAt : null,
    updatedAt: new Date().toISOString(),
  };
}
