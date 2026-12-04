import { supabase } from "./supabase";
import { origemAtual } from "./origem";

// Tudo aqui conversa com o BANCO por funções (RPC) que conferem o usuário logado. Nenhuma chave administrativa existe no app,
// e NADA aqui libera acesso: quem libera é a Edge Function "cakto-webhook" quando a Cakto confirma o pagamento.
const msg = (e) => String((e && (e.message || e.error_description)) || e || "");
export function erroDeCheckout(e) {
  const m = msg(e);
  if (/checkout_nao_configurado/.test(m)) return "checkout_nao_configurado";
  if (/muitas_tentativas/.test(m)) return "muitas_tentativas";
  if (/plano_invalido/.test(m)) return "plano_invalido";
  if (/nao_autenticado/.test(m)) return "login";
  return "rede";
}

// Monta o link final do checkout: referência "sck" + "callback" (nosso token, que o webhook devolve para identificar quem pagou),
// origem (utm_source) e os dados da pessoa para a Cakto já vir preenchida. Aceita só links https da Cakto.
export function montarUrlCheckout(info, origem) {
  const u = new URL(String(info.url));
  if (u.protocol !== "https:" || !/(^|\.)cakto\.com\.br$/i.test(u.hostname)) throw new Error("checkout_invalido");
  const set = (k, v) => { if (v) u.searchParams.set(k, String(v)); };
  set("sck", info.token); set("callback", info.token); set("utm_source", origem || info.origem || "site");
  set("email", info.email); set("name", info.nome); set("phone", info.telefone);
  return u.toString();
}
// Pede ao banco um checkout (gera o token ligado ao usuário e ao plano). Devolve {ok, url, plano} ou {ok:false, erro}.
export async function iniciarCheckout(plano, ciclo = "mensal") {
  try {
    const { data, error } = await supabase.rpc("inova_iniciar_checkout", { p_plano: plano, p_ciclo: ciclo || "mensal" });
    if (error) throw error;
    return { ok: true, url: montarUrlCheckout(data, data.origem || origemAtual()), plano: data.plano, ciclo: data.ciclo || "mensal", nome: data.nome_plano, valorCentavos: data.valor_centavos };
  } catch (e) { return { ok: false, erro: erroDeCheckout(e) }; }
}
// Abre o checkout da Cakto. A janela é aberta ANTES de chamar o banco (senão o navegador bloqueia o pop-up); se não der, devolve o link.
export async function abrirCheckout(plano, ciclo = "mensal") {
  let w = null; try { w = window.open('', '_blank'); if (w) w.opener = null; } catch (e) { w = null; }   // 'noopener' faria o window.open devolver null (e a janela não poderia ser redirecionada); zerar o opener dá o mesmo isolamento
  const r = await iniciarCheckout(plano, ciclo);
  if (!r.ok) { try { if (w) w.close(); } catch (e) { /* nada */ } return r; }
  if (w) { try { w.opener = null; w.location.href = r.url; return { ...r, aberto: true }; } catch (e) { /* cai no link */ } }
  return { ...r, aberto: false };
}

export async function listarPlanos() {
  try { const { data, error } = await supabase.from("assinatura_planos").select("plano,nome,valor_centavos,ordem,ativo").eq("ativo", true).order("ordem"); if (error) throw error; return data || []; } catch (e) { return []; }
}
// Preços de Semestral e Anual de cada plano (total por período). Se o banco não responder, a tela usa a conta do desconto (Semestral 9%, Anual 16%).
export async function listarCiclos() {
  try { const { data, error } = await supabase.from("assinatura_ciclos").select("plano,ciclo,valor_centavos,ativo").eq("ativo", true); if (error) throw error; return data || []; } catch (e) { return []; }
}
export async function meuPlano() {
  try { const { data, error } = await supabase.rpc("inova_meu_plano"); if (error) throw error; return { ok: true, ...data }; } catch (e) { return { ok: false }; }
}
// Pedido de cancelamento: a função só PEDE à Cakto; o status só muda quando o webhook "subscription_canceled" chegar.
export async function pedirCancelamento() {
  try {
    const { data, error } = await supabase.functions.invoke("assinatura-acoes", { body: { acao: "cancelar" } });
    if (error) throw error; return data && typeof data === "object" ? data : { ok: false, erro: "interno" };
  } catch (e) { return { ok: false, erro: "rede" }; }
}

// ---------- ADMIN ("Clientes e Assinaturas"): todas as funções conferem no banco se quem chama é administrador ----------
async function rpc(nome, args) { const { data, error } = await supabase.rpc(nome, args); if (error) throw error; return data; }
export async function souAdmin() { try { return (await supabase.rpc("inova_sou_admin")).data === true; } catch (e) { return false; } }
export const adminResumo = () => rpc("admin_assinaturas_resumo");
export const adminClientes = (f = {}) => rpc("admin_clientes_lista", { p_busca: f.busca || null, p_plano: f.plano || null, p_situacao: f.situacao || null, p_desde: f.desde || null, p_ate: f.ate || null, p_limite: f.limite || 50, p_offset: f.offset || 0 });
export const adminHistorico = (uid) => rpc("admin_cliente_historico", { p_user: uid });
export const adminAlertas = () => rpc("admin_alertas");
export const adminSegurancaResumo = () => rpc("admin_seguranca_resumo");
export const adminSegurancaEventos = (limite = 60, tipo = null) => rpc("admin_seguranca_eventos", { p_limite: limite, p_tipo: tipo });
export const adminResolverAlerta = (chave) => rpc("admin_resolver_alerta", { p_chave: chave });
export const adminConfig = () => rpc("admin_planos_config");
export const adminSalvarCiclo = (p) => rpc("admin_salvar_ciclo", { p_plano: p.plano, p_ciclo: p.ciclo, p_checkout_url: p.checkout_url, p_ofertas: p.ofertas, p_produtos: p.produtos, p_ativo: p.ativo !== false });
export const adminSalvarPlano = (p) => rpc("admin_salvar_plano", { p_plano: p.plano, p_checkout_url: p.checkout_url, p_ofertas: p.ofertas, p_produtos: p.produtos, p_ativo: p.ativo !== false });
export const adminSalvarConfig = (c) => rpc("admin_salvar_config", { p_dias_tolerancia: c.dias_tolerancia, p_folga_horas: c.folga_renovacao_horas, p_teste_habilitado: c.teste_habilitado, p_teste_dias: c.teste_dias, p_limitar_inicial: c.limitar_plano_inicial });
export const adminDefinirTeste = (uid, permitido) => rpc("admin_definir_teste", { p_user: uid, p_permitido: permitido });
export async function adminAcaoEvento(acao, chave, userId) {
  try {
    const { data, error } = await supabase.functions.invoke("assinatura-acoes", { body: { acao, chave, ...(userId ? { user_id: userId } : {}) } });
    if (error) throw error; return data && typeof data === "object" ? data : { ok: false, erro: "interno" };
  } catch (e) { return { ok: false, erro: "rede" }; }
}
export const brl = (c) => (Number(c || 0) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
