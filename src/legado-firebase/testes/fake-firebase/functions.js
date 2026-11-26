// Cloud Functions SIMULADAS (testes offline). A lógica real está em functions/ (testada à parte).
// window.__fbFuncoes = { nomeDaFuncao: respostaOu{ __erro: { code, message } } } define o que cada função devolve.
export const getFunctions = () => ({});
export const httpsCallable = (f, nome) => async (dados) => {
  (window.__fbCalls = window.__fbCalls || []).push([nome, dados]);
  const r = (window.__fbFuncoes || {})[nome];
  if (r && r.__erro) throw Object.assign(new Error(r.__erro.message), { code: r.__erro.code, details: r.__erro.details });
  return { data: r || {} };
};
