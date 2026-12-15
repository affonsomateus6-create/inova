// O QUE CADA PLANO ABRE E QUANTO CADA UM PERMITE (lado do app; o banco decide QUEM tem plano, o app só decide o que mostrar).
//  • teste grátis e Avançado: tudo, sem limite.
//  • Inicial (R$ 47):  Início, Clientes, Cobranças (fiado), Produtos e Loja online (link com carrinho e pedidos).
//  • Médio (R$ 89):    tudo do Inicial + Scanner, Financeiro, Investimentos, Caixa e InfinitePay (cobrança no cartão).
//  • Avançado (R$ 137): tudo do INOVA.
//  • NENHUM plano tem limite de clientes, produtos ou vendas (a mudança vale também no banco: migração 0022).
// O administrador pode desligar a limitação em "Clientes e Assinaturas > Configurações" (assinatura_config.limitar_plano_inicial; vale para Inicial e Médio).
// Para mudar uma tela: mude só aqui (a tela de planos e as mensagens leem daqui).
export const ORDEM_PLANOS = ["inicial", "medio", "avancado"];
export const NOME_PLANO = { inicial: "Inicial", medio: "Médio", avancado: "Avançado" };
export const PRECO_PADRAO_CENTAVOS = { inicial: 4700, medio: 8900, avancado: 13700 };
// CICLOS DE COBRANÇA: Mensal (1 mês, sem desconto), Semestral (6 meses, 9% de desconto) e Anual (12 meses, 16% de desconto), sempre sobre o mensal x meses.
// O valor oficial vem do banco (assinatura_ciclos); esta conta é só para mostrar enquanto o banco não responde (é a mesma conta da migration 0015).
export const CICLOS = ["mensal", "semestral", "anual"];
export const MESES_CICLO = { mensal: 1, semestral: 6, anual: 12 };
export const DESCONTO_CICLO = { mensal: 0, semestral: 9, anual: 16 };   // % de desconto de cada ciclo
export const descontoCiclo = (ciclo) => DESCONTO_CICLO[ciclo] || 0;
export const totalCiclo = (mensalCentavos, ciclo) => Math.round((Number(mensalCentavos) || 0) * (MESES_CICLO[ciclo] || 1) * (100 - descontoCiclo(ciclo)) / 100);   // o que a pessoa paga a cada período
// quanto a pessoa economiza no período, comparado a pagar mês a mês (centavos)
export const economiaCiclo = (mensalCentavos, ciclo, totalCentavos) => Math.max(0, (Number(mensalCentavos) || 0) * (MESES_CICLO[ciclo] || 1) - (totalCentavos ?? totalCiclo(mensalCentavos, ciclo)));
export const porMesCiclo = (mensalCentavos, ciclo, totalCentavos) => Math.round((totalCentavos ?? totalCiclo(mensalCentavos, ciclo)) / (MESES_CICLO[ciclo] || 1));
// FUNÇÕES MOSTRADAS NA TELA DE PLANOS (o que cada plano anuncia). Cada plano inclui as funções dos anteriores; `ULTIMO` = o que só ele tem.
export const FUNCOES_NIVEL = {
  inicial: ["vendas", "produtos", "clientes", "estoque", "relatorios", "pagamentos", "historico", "registro", "loja"],
  medio: ["computador", "infinitepay", "leitor", "investimentos", "caixa"],
  avancado: ["funcionarios", "senha", "fornecedores"],
};
// Funções acumuladas de um plano, separadas por nível: [{ plano, funcoes }] do Inicial até o próprio plano.
export const FUNCOES_DO_PLANO = (id) => ORDEM_PLANOS.slice(0, ORDEM_PLANOS.indexOf(id) + 1).map((n) => ({ plano: n, funcoes: FUNCOES_NIVEL[n] }));
const BASE = ["dashboard", "clientes", "cobranca", "produtos", "loja"];
export const RECURSOS_POR_PLANO = { inicial: BASE, medio: [...BASE, "scanner", "financeiro", "investimentos", "cartao_tap", "caixa"] };   // Avançado: tudo (não precisa de lista)
// Limites de quantidade: NENHUM (todos os planos são sem limite). Para voltar a limitar, preencha aqui e desfaça a migração 0022 no banco.
export const LIMITES_POR_PLANO = { inicial: {}, medio: {} };
export const RECURSOS_INICIAL = RECURSOS_POR_PLANO.inicial;
export const LIMITES_INICIAL = LIMITES_POR_PLANO.inicial;

let atual = { estado: null, plano: null, limitar: true };
export function definirAcessoAtual(a) { atual = a ? { estado: a.estado || null, plano: a.plano || null, limitar: a.limitarInicial !== false } : { estado: null, plano: null, limitar: true }; }
export function acessoAtual() { return atual; }
const semLimite = (a) => a.limitar === false || a.limitarInicial === false;
// Só limita quem é ASSINANTE do Inicial ou do Médio (teste, Avançado e ausência de dados nunca limitam aqui).
export const planoLimitado = (a = atual) => !!a && a.estado === "assinante" && (a.plano === "inicial" || a.plano === "medio") && !semLimite(a);
// true = pode usar.
export function recursoLiberado(id, a = atual) { return !planoLimitado(a) || RECURSOS_POR_PLANO[a.plano].includes(id); }
// Pede à tela principal para abrir a escolha de planos (quem não tem acesso ao controle de planos, como os cartões de código de barras, avisa por aqui).
export function pedirPlano(foco = null) { try { window.dispatchEvent(new CustomEvent('inova:abrir-planos', { detail: { foco } })); } catch (e) { /* sem janela: nada a fazer */ } }
export const proximoPlano = (p) => ORDEM_PLANOS[ORDEM_PLANOS.indexOf(p) + 1] || null;
// Menor plano que abre esse recurso (para dizer "faz parte do plano Médio / Avançado").
export const planoMinimoDoRecurso = (id) => ORDEM_PLANOS.find((p) => p === "avancado" || RECURSOS_POR_PLANO[p].includes(id));

// Limite de quantidade: {bloqueado, limite, plano, proximo}. `quantidade` = quantos já existem (para vendasMes: quantas vendas no mês).
export function conferirLimite(tipo, quantidade, a = atual) {
  if (!planoLimitado(a) || !LIMITES_POR_PLANO[a.plano] || !(tipo in LIMITES_POR_PLANO[a.plano])) return { bloqueado: false, limite: null, plano: a ? a.plano || null : null, proximo: null };
  const limite = LIMITES_POR_PLANO[a.plano][tipo];
  return { bloqueado: (Number(quantidade) || 0) >= limite, limite, plano: a.plano, proximo: proximoPlano(a.plano) };
}
// Vendas do mês = operações distintas (um carrinho com vários produtos conta como UMA venda). `mes` = "AAAA-MM".
export function contarVendasDoMes(vendas, mes) {
  const ops = new Set(); for (const v of vendas || []) if (v && String(v.data || "").slice(0, 7) === mes) ops.add(v.operacaoId || v.id); return ops.size;
}
