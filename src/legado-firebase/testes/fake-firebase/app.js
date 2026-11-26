// Firebase SIMULADO (só para testes offline). Não fala com a internet.
export function initializeApp(config) { window.__fbConfig = config; return { options: config }; }
