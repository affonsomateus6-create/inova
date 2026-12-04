import { supabase } from "./supabase";

// TESTE GRÁTIS DE 7 DIAS + ASSINATURA. Quem decide é o BANCO (relógio do servidor): as funções inova_meu_acesso / inova_iniciar_teste
// (supabase/migrations/0005_teste_gratis_7_dias.sql). O app só mostra a tela certa; mesmo que alguém mexa no app ou no relógio do
// celular, o banco recusa ler e gravar depois que o prazo acaba.
//   estado: "sem_teste" | "teste" | "assinante" | "expirado" | "erro" (não deu para verificar)
const chave = (uid) => "inova-acesso:" + uid;
const guardar = (uid, a) => { try { localStorage.setItem(chave(uid), JSON.stringify({ estado: a.estado, liberado: !!a.liberado, ate: a.ate || null, plano: a.plano || null, limitarInicial: a.limitarInicial !== false })); } catch (e) { /* sem armazenamento: segue sem cópia */ } };
const lerCopia = (uid) => { try { return JSON.parse(localStorage.getItem(chave(uid)) || "null"); } catch (e) { return null; } };
export const apagarCopiaAcesso = (uid) => { try { localStorage.removeItem(chave(uid)); } catch (e) { /* nada */ } };

function normalizar(data) {
  const d = data && typeof data === "object" ? data : {};
  const agora = d.agora ? Date.parse(d.agora) : NaN;   // hora do SERVIDOR: a contagem de dias não depende do relógio do celular
  return { estado: String(d.estado || "erro"), liberado: d.liberado === true, ate: d.ate || null, plano: d.plano || null, testeDisponivel: d.teste_disponivel !== false, statusAssinatura: d.status_assinatura || null, origem: d.origem || null, limitarInicial: d.limitar_inicial !== false, testeIndisponivel: d.teste_indisponivel === true, desvioMs: Number.isFinite(agora) ? agora - Date.now() : 0, offline: false };
}

// Pergunta ao banco. Sem internet: usa a última resposta SÓ se ela ainda estiver dentro do prazo (o banco continua mandando quando voltar).
// Pagou FORA do app (link da Cakto direto) antes de ter conta? Encaixa esse pagamento na conta pelo e-mail confirmado.
// No máximo uma tentativa a cada 45 s (a tela "Já paguei" confere sozinha); se falhar, segue normal (o administrador ainda pode vincular pelo painel).
const ultimaReivindicacao = new Map();
async function reivindicarPagamentos(uid) {
  if (Date.now() - (ultimaReivindicacao.get(uid) || 0) < 45000) return 0; ultimaReivindicacao.set(uid, Date.now());
  try { const { data } = await supabase.functions.invoke("assinatura-acoes", { body: { acao: "reivindicar" } }); return (data && data.aplicados) || 0; } catch (e) { return 0; }
}
export async function obterAcesso(uid) {
  try {
    const ler = async () => { const { data, error } = await supabase.rpc("inova_meu_acesso"); if (error) throw error; return normalizar(data); };
    let a = await ler();
    if (a.estado !== "assinante" && (await reivindicarPagamentos(uid)) > 0) a = await ler();
    guardar(uid, a); return a;
  } catch (e) {
    const c = lerCopia(uid);
    if (c && c.liberado && c.ate && Date.parse(c.ate) > Date.now()) return { ...c, offline: true };
    return { estado: "erro", liberado: false, ate: null, plano: null, offline: false };
  }
}

// Começa o teste de 7 dias (uma vez por conta; o banco não deixa reiniciar nem prorrogar).
export async function iniciarTeste(uid) {
  try {
    const { data, error } = await supabase.rpc("inova_iniciar_teste");
    if (error) throw error;
    const a = normalizar(data); guardar(uid, a); return a;
  } catch (e) { return { estado: "erro", liberado: false, ate: null, plano: null, offline: false }; }
}

// Dias que faltam (arredonda para cima: no último dia ainda aparece "1 dia").
export const diasRestantes = (ate, agora = Date.now()) => (ate ? Math.max(0, Math.ceil((Date.parse(ate) - agora) / 86400000)) : 0);
