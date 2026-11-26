import React, { useEffect, useRef, useState } from "react";
import * as store from "./storage-shim";
import { diasRestantes } from "./acessoService";
import { abrirCheckout, listarPlanos, listarCiclos } from "./assinaturaService";
import { LIMITES_POR_PLANO, FUNCOES_DO_PLANO, ORDEM_PLANOS, NOME_PLANO, PRECO_PADRAO_CENTAVOS, CICLOS, MESES_CICLO, descontoCiclo, DESCONTO_CICLO, totalCiclo, porMesCiclo, economiaCiclo } from "./planoRecursos";

// Planos para MOSTRAR (nome e preço oficiais: Inicial R$ 47, Médio R$ 89 e Avançado R$ 137 por mês). Se o banco responder, vale o dele.
// O pagamento NÃO usa estes dados: o link do checkout vem do banco (inova_iniciar_checkout), já amarrado a esta conta.
const brl0 = (c) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\u00a0/g, " ");
export const PLANOS_PAGAMENTO = ORDEM_PLANOS.map((id) => ({ id, nome: NOME_PLANO[id], preco: brl0(PRECO_PADRAO_CENTAVOS[id]), centavos: PRECO_PADRAO_CENTAVOS[id], destaque: id === "medio" }));
const brl = (c) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\u00a0/g, " ");
const ESPERA_MS = 5000, ESPERA_MAX_MS = 15 * 60 * 1000;   // depois de abrir o pagamento, confere a cada 5 s por até 15 min
const T = {
  pt: {
    fn: {"vendas": "Controle de vendas", "produtos": "Cadastro de produtos", "clientes": "Cadastro de clientes", "estoque": "Controle de estoque", "relatorios": "Relatórios", "pagamentos": "Meios de pagamento", "historico": "Histórico de vendas", "registro": "Registro de vendas", "computador": "Integração do INOVA com o computador", "infinitepay": "Integração com a InfinitePay", "leitor": "Leitor de código de barras", "investimentos": "Investimentos", "funcionarios": "Cadastro de funcionários", "senha": "Senha para pessoa com acesso restrito", "fornecedores": "Fornecedores", "simulador": "Simulador", "orcamentos": "Orçamentos"},
    descPlano: {"inicial": "Para organizar vendas, estoque e clientes do seu negócio.", "medio": "Para quem vende mais e quer conectar a maquininha, o computador e o leitor de código de barras.", "avancado": "Para negócios com equipe: acesso com senha, fornecedores, orçamentos e simulador."},
    tudo: {"medio": "Tudo do Inicial", "avancado": "Tudo do Médio"}, novo: {"medio": "Só no Médio (o que muda)", "avancado": "Só no Avançado (o que muda)"},
    incluso: "O que está incluso", novoSel: "NOVO",
    lim: {"inicial": "Limites: até {0} clientes, {1} produtos e {2} vendas por mês.", "medio": "Limites: até {0} clientes, {1} produtos e {2} vendas por mês.", "avancado": "Sem limite de clientes, produtos e vendas."},
    semestral: "Semestral", anual: "Anual", renovadoSem: "Renovado a cada 6 meses", renovadoAnu: "Renovado a cada ano", total: "{0} no total", off: "{0}% OFF", melhorPreco: "Melhor preço", descNota: "Plano anual com {0}% de desconto", economiza: "Você economiza {0}", economizaTotal: "Economia de {0} no plano anual", planoAtual: "Seu plano atual", tituloTela: "Planos", fechar: "Fechar", 
    mensal: "Mensal", renovado: "Renovado a cada mês", selRec: "Selecione uma recorrência:", termos: "Ao assinar, você concorda com os termos de uso e a política de privacidade do INOVA. Você pode cancelar quando quiser e continua usando até o fim do período já pago.", planoDe: "Plano {0}", assinarPlano: "Assinar plano {0}", voltarPlanos: "Voltar para os planos",
    tituloNovo: "Como você quer começar?", subNovo: "Assine um plano agora ou experimente grátis por 7 dias. Depois do teste, é preciso assinar para continuar.",
    tituloNovoSemTeste: "Escolha seu plano", subNovoSemTeste: "Escolha um plano para começar a usar o INOVA. Seu acesso é liberado automaticamente assim que o pagamento é confirmado.",
    tituloFim: "Seu teste grátis terminou", subFim: "Para continuar usando o INOVA, assine um plano. Seus dados continuam guardados e voltam assim que o pagamento for confirmado.",
    tituloAssinou: "Escolha seu plano", subAssinou: "Sua assinatura não está ativa. Assine de novo para voltar a usar o INOVA: seus dados continuam guardados.",
    tituloErro: "Não foi possível verificar seu acesso", subErro: "Verifique a internet e tente de novo.", tituloPlanos: "Escolha seu plano", subPlanos: "Você está no teste grátis. Assine quando quiser: seu acesso continua sem interrupção.", voltar: "Voltar ao app",
    comecar: "Começar teste grátis de 7 dias", comecando: "Começando...", ouAssine: "Ou assine agora", mes: "/mês", assinar: "Assinar", abrindo: "Abrindo pagamento...", maisUsado: "Mais escolhido",
    jaPaguei: "Já paguei: verificar meu acesso", verificando: "Verificando...", aindaNao: "Seu pagamento ainda não foi confirmado. O acesso é liberado automaticamente depois da confirmação.",
    email: "Conta: {0}", sair: "Sair da conta", tentar: "Tentar de novo", falhou: "Não foi possível começar o teste agora. Tente de novo.", testeIndisp: "O teste grátis não está disponível para esta conta. Escolha um plano para continuar.",
    aguardando: "Aguardando a confirmação do pagamento...", aguardandoSub: "Pague na janela que abriu. Esta tela confere sozinha e abre o INOVA assim que o pagamento for confirmado.", abrirLink: "Abrir pagamento de novo", parou: "Ainda não recebemos a confirmação. Se você já pagou, toque em \"Já paguei\" em alguns minutos.",
    nota: "O pagamento é feito na página oficial da Cakto. Seu acesso é liberado automaticamente depois que o pagamento é confirmado (voltar da página de pagamento não libera nada por si só).",
    eAtraso: "Sua última cobrança foi recusada e o prazo de tolerância acabou. Atualize o pagamento para voltar a usar.", eContestada: "Sua assinatura foi contestada no cartão. Fale com o suporte para regularizar.", eReembolsada: "Sua assinatura foi reembolsada. Assine de novo para voltar a usar.",
    checkout_nao_configurado: "O pagamento deste plano ainda não foi configurado. Fale com o suporte.", muitas_tentativas: "Muitas tentativas seguidas. Aguarde um pouco e tente de novo.", plano_invalido: "Este plano não está disponível.", login: "Entre na sua conta de novo.", rede: "Não foi possível abrir o pagamento agora. Verifique a internet e tente de novo.",
  },
  en: {
    fn: {"vendas": "Sales control", "produtos": "Product registration", "clientes": "Customer registration", "estoque": "Stock control", "relatorios": "Reports", "pagamentos": "Payment methods", "historico": "Sales history", "registro": "Sales records", "computador": "INOVA integration with your computer", "infinitepay": "InfinitePay integration", "leitor": "Barcode scanner", "investimentos": "Investments", "funcionarios": "Employee registration", "senha": "Password for restricted-access staff", "fornecedores": "Suppliers", "simulador": "Simulator", "orcamentos": "Quotes"},
    descPlano: {"inicial": "To organize your sales, stock and customers.", "medio": "For those who sell more and want to connect the card machine, the computer and the barcode scanner.", "avancado": "For businesses with a team: password access, suppliers, quotes and simulator."},
    tudo: {"medio": "Everything in Starter", "avancado": "Everything in Medium"}, novo: {"medio": "Only in Medium (what changes)", "avancado": "Only in Advanced (what changes)"},
    incluso: "What is included", novoSel: "NEW",
    lim: {"inicial": "Limits: up to {0} customers, {1} products and {2} sales per month.", "medio": "Limits: up to {0} customers, {1} products and {2} sales per month.", "avancado": "No limit on customers, products and sales."},
    semestral: "Semiannual", anual: "Annual", renovadoSem: "Renews every 6 months", renovadoAnu: "Renews every year", total: "{0} in total", off: "{0}% OFF", melhorPreco: "Best price", descNota: "Annual plan with {0}% off", economiza: "You save {0}", economizaTotal: "Save {0} with the annual plan", planoAtual: "Your current plan", tituloTela: "Plans", fechar: "Close", 
    mensal: "Monthly", renovado: "Renews every month", selRec: "Select a billing period:", termos: "By subscribing, you agree to INOVA's terms of use and privacy policy. You can cancel anytime and keep using it until the end of the period you already paid.", planoDe: "{0} plan", assinarPlano: "Subscribe to {0} plan", voltarPlanos: "Back to plans",
    tituloNovo: "How do you want to start?", subNovo: "Subscribe to a plan now or try it free for 7 days. After the trial you need a plan to keep going.",
    tituloNovoSemTeste: "Choose your plan", subNovoSemTeste: "Choose a plan to start using INOVA. Access is unlocked automatically as soon as the payment is confirmed.",
    tituloFim: "Your free trial has ended", subFim: "To keep using INOVA, subscribe to a plan. Your data stays safe and comes back as soon as the payment is confirmed.",
    tituloAssinou: "Choose your plan", subAssinou: "Your subscription is not active. Subscribe again to keep using INOVA: your data stays safe.",
    tituloErro: "We couldn't check your access", subErro: "Check your internet and try again.", tituloPlanos: "Choose your plan", subPlanos: "You are on the free trial. Subscribe whenever you want: your access continues without interruption.", voltar: "Back to the app",
    comecar: "Start 7-day free trial", comecando: "Starting...", ouAssine: "Or subscribe now", mes: "/month", assinar: "Subscribe", abrindo: "Opening payment...", maisUsado: "Most popular",
    jaPaguei: "I already paid: check my access", verificando: "Checking...", aindaNao: "Your payment hasn't been confirmed yet. Access is unlocked automatically after confirmation.",
    email: "Account: {0}", sair: "Sign out", tentar: "Try again", falhou: "We couldn't start the trial right now. Try again.", testeIndisp: "The free trial is not available for this account. Choose a plan to continue.",
    aguardando: "Waiting for the payment confirmation...", aguardandoSub: "Pay in the window that opened. This screen checks by itself and opens INOVA as soon as the payment is confirmed.", abrirLink: "Open payment again", parou: "We haven't received the confirmation yet. If you already paid, tap \"I already paid\" in a few minutes.",
    nota: "Payment is made on Cakto's official page. Access is unlocked automatically after the payment is confirmed (coming back from the payment page does not unlock anything by itself).",
    eAtraso: "Your last charge was declined and the grace period is over. Update the payment to keep using it.", eContestada: "Your subscription was disputed on the card. Contact support to sort it out.", eReembolsada: "Your subscription was refunded. Subscribe again to keep using it.",
    checkout_nao_configurado: "Payment for this plan has not been set up yet. Contact support.", muitas_tentativas: "Too many attempts in a row. Wait a bit and try again.", plano_invalido: "This plan is not available.", login: "Sign in again.", rede: "We couldn't open the payment now. Check your internet and try again.",
  },
  es: {
    fn: {"vendas": "Control de ventas", "produtos": "Registro de productos", "clientes": "Registro de clientes", "estoque": "Control de stock", "relatorios": "Informes", "pagamentos": "Medios de pago", "historico": "Historial de ventas", "registro": "Registro de ventas", "computador": "Integración de INOVA con la computadora", "infinitepay": "Integración con InfinitePay", "leitor": "Lector de código de barras", "investimentos": "Inversiones", "funcionarios": "Registro de empleados", "senha": "Contraseña para personal con acceso restringido", "fornecedores": "Proveedores", "simulador": "Simulador", "orcamentos": "Presupuestos"},
    descPlano: {"inicial": "Para organizar las ventas, el stock y los clientes de tu negocio.", "medio": "Para quien vende más y quiere conectar la terminal, la computadora y el lector de código de barras.", "avancado": "Para negocios con equipo: acceso con contraseña, proveedores, presupuestos y simulador."},
    tudo: {"medio": "Todo lo del Inicial", "avancado": "Todo lo del Médio"}, novo: {"medio": "Solo en el Médio (lo que cambia)", "avancado": "Solo en el Avanzado (lo que cambia)"},
    incluso: "Qué incluye", novoSel: "NUEVO",
    lim: {"inicial": "Límites: hasta {0} clientes, {1} productos y {2} ventas por mes.", "medio": "Límites: hasta {0} clientes, {1} productos y {2} ventas por mes.", "avancado": "Sin límite de clientes, productos y ventas."},
    semestral: "Semestral", anual: "Anual", renovadoSem: "Se renueva cada 6 meses", renovadoAnu: "Se renueva cada año", total: "{0} en total", off: "{0}% OFF", melhorPreco: "Mejor precio", descNota: "Plan anual con {0}% de descuento", economiza: "Ahorras {0}", economizaTotal: "Ahorro de {0} con el plan anual", planoAtual: "Tu plan actual", tituloTela: "Planes", fechar: "Cerrar", 
    mensal: "Mensual", renovado: "Se renueva cada mes", selRec: "Selecciona una recurrencia:", termos: "Al suscribirte, aceptas los términos de uso y la política de privacidad de INOVA. Puedes cancelar cuando quieras y sigues usando hasta el final del período ya pagado.", planoDe: "Plan {0}", assinarPlano: "Suscribirme al plan {0}", voltarPlanos: "Volver a los planos",
    tituloNovo: "¿Cómo quieres empezar?", subNovo: "Suscríbete a un plan ahora o prueba gratis por 7 días. Después de la prueba necesitas un plan para seguir.",
    tituloNovoSemTeste: "Elige tu plan", subNovoSemTeste: "Elige un plan para empezar a usar INOVA. El acceso se habilita automáticamente en cuanto se confirme el pago.",
    tituloFim: "Tu prueba gratis terminó", subFim: "Para seguir usando INOVA, suscríbete a un plan. Tus datos siguen guardados y vuelven en cuanto se confirme el pago.",
    tituloAssinou: "Elige tu plan", subAssinou: "Tu suscripción no está activa. Suscríbete de nuevo para seguir usando INOVA: tus datos siguen guardados.",
    tituloErro: "No pudimos verificar tu acceso", subErro: "Revisa tu internet e inténtalo de nuevo.", tituloPlanos: "Elige tu plan", subPlanos: "Estás en la prueba gratis. Suscríbete cuando quieras: tu acceso sigue sin interrupción.", voltar: "Volver a la app",
    comecar: "Empezar prueba gratis de 7 días", comecando: "Empezando...", ouAssine: "O suscríbete ahora", mes: "/mes", assinar: "Suscribirme", abrindo: "Abriendo el pago...", maisUsado: "Más elegido",
    jaPaguei: "Ya pagué: verificar mi acceso", verificando: "Verificando...", aindaNao: "Tu pago aún no fue confirmado. El acceso se habilita automáticamente después de la confirmación.",
    email: "Cuenta: {0}", sair: "Cerrar sesión", tentar: "Intentar de nuevo", falhou: "No pudimos empezar la prueba ahora. Inténtalo de nuevo.", testeIndisp: "La prueba gratis no está disponible para esta cuenta. Elige un plan para continuar.",
    aguardando: "Esperando la confirmación del pago...", aguardandoSub: "Paga en la ventana que se abrió. Esta pantalla revisa sola y abre INOVA en cuanto se confirme el pago.", abrirLink: "Abrir el pago de nuevo", parou: "Aún no recibimos la confirmación. Si ya pagaste, toca \"Ya pagué\" en unos minutos.",
    nota: "El pago se hace en la página oficial de Cakto. El acceso se habilita automáticamente después de que se confirme el pago (volver de la página de pago no habilita nada por sí solo).",
    eAtraso: "Tu último cobro fue rechazado y terminó el plazo de tolerancia. Actualiza el pago para volver a usarlo.", eContestada: "Tu suscripción fue disputada en la tarjeta. Habla con soporte para regularizar.", eReembolsada: "Tu suscripción fue reembolsada. Suscríbete de nuevo para volver a usarla.",
    checkout_nao_configurado: "El pago de este plan aún no fue configurado. Habla con soporte.", muitas_tentativas: "Demasiados intentos seguidos. Espera un poco e inténtalo de nuevo.", plano_invalido: "Este plan no está disponible.", login: "Inicia sesión de nuevo.", rede: "No pudimos abrir el pago ahora. Revisa tu internet e inténtalo de nuevo.",
  },
};
// Ícones das funções (traço, 24x24). Cada chave = uma função de FUNCOES_NIVEL.
const ICONES = {
  vendas: '<circle cx="9" cy="20" r="1.6"/><circle cx="18" cy="20" r="1.6"/><path d="M2 3h3l2.4 11.2a1 1 0 0 0 1 .8h9.2a1 1 0 0 0 1-.8L20 7H6"/>',
  produtos: '<path d="M21 8l-9-5-9 5v8l9 5 9-5V8z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  clientes: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.2c2 .7 3.5 2.4 3.5 5.8"/>',
  estoque: '<path d="M12 3l9 4.5-9 4.5-9-4.5L12 3z"/><path d="M3 12l9 4.5 9-4.5M3 16.5L12 21l9-4.5"/>',
  relatorios: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  pagamentos: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6 15h4"/>',
  historico: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  registro: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4h6v3H9zM9 14l2 2 4-4"/>',
  computador: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  infinitepay: '<path d="M9.5 14.5a3 3 0 0 1 0-4.2l2-2a3 3 0 0 1 4.2 4.2l-1 1M14.5 9.5a3 3 0 0 1 0 4.2l-2 2a3 3 0 0 1-4.2-4.2l1-1"/>',
  leitor: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 8v8M11 8v8M15 8v8M18 8v8"/>',
  investimentos: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
  funcionarios: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>',
  senha: '<rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  fornecedores: '<path d="M2 6h11v10H2zM13 9h4.5l3.5 3.5V16h-8"/><circle cx="6.5" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
  simulador: '<rect x="5" y="2.5" width="14" height="19" rx="2.5"/><path d="M8.5 7h7M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01"/>',
  orcamentos: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
};
const Ico = ({ n, cor = "#6B22C9", size = 17 }) => <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={cor} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: ICONES[n] || "" }} />;
const ESTILO_TELA = { position: "fixed", inset: 0, zIndex: 3000, background: "#FFFFFF", overflowY: "auto", WebkitOverflowScrolling: "touch", fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif", boxSizing: "border-box" };
const ESTILO = { minHeight: "100vh", background: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif", padding: 20, boxSizing: "border-box" };
const PRIM = { width: "100%", border: "none", borderRadius: 12, padding: "13px 20px", fontWeight: 700, fontSize: 15, color: "white", background: "#8B2FF5", cursor: "pointer", fontFamily: "inherit" };
const GHOST = { width: "100%", border: "1.5px solid #E4E1F0", borderRadius: 12, padding: "11px 20px", fontWeight: 600, fontSize: 13.5, color: "#1F1B33", background: "white", cursor: "pointer", fontFamily: "inherit" };

// Tela de entrada/bloqueio: aparece ANTES do app quando a conta ainda não tem teste nem plano, quando o teste ou a assinatura acabou, ou quando não deu para verificar.
// O pagamento abre na Cakto com a referência desta conta; o acesso só abre quando o BANCO diz que o pagamento foi confirmado (webhook), nunca pela volta do checkout.
export default function TelaAcesso({ estado, email, acesso, onIniciar, onVerificar, onSair, onVoltar, modo = "inicio", planoAtual = null, subtitulo = "", onFechar }) {
  const overlay = modo === "planos";
  const [lang, setLang] = useState("pt"); const [trab, setTrab] = useState(""); const [aviso, setAviso] = useState(""); const [planos, setPlanos] = useState(PLANOS_PAGAMENTO);
  const [ciclo, setCiclo] = useState("mensal");     // mensal | semestral | anual
  const [ciclos, setCiclos] = useState([]);          // preços oficiais de semestral/anual (banco)
  const [espera, setEspera] = useState(null);        // { link, desde, parou }
  const vivo = useRef(true); const verificando = useRef(false);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);
  useEffect(() => { store.lerJSON("novix-lang").then((l) => { if (T[l]) setLang(l); }).catch(() => {}); }, []);
  useEffect(() => { listarPlanos().then((l) => { if (vivo.current && l.length) setPlanos(l.filter((p) => ORDEM_PLANOS.includes(p.plano)).sort((x, y) => ORDEM_PLANOS.indexOf(x.plano) - ORDEM_PLANOS.indexOf(y.plano)).map((p) => ({ id: p.plano, nome: NOME_PLANO[p.plano] || p.nome, preco: brl(p.valor_centavos), centavos: p.valor_centavos, destaque: p.plano === "medio" }))); }).catch(() => {}); }, []);
  useEffect(() => { listarCiclos().then((l) => { if (vivo.current && l.length) setCiclos(l); }).catch(() => {}); }, []);
  const t = T[lang];
  const erro = estado === "erro"; const emTeste = estado === "teste";
  const testeOk = (estado === "sem_teste" || estado === "sem_perfil") && !(acesso && acesso.testeDisponivel === false);
  const semTeste = (estado === "sem_teste" || estado === "sem_perfil") && !testeOk;
  const st = acesso && acesso.statusAssinatura;
  async function comecar() { setTrab("iniciar"); setAviso(""); const r = await onIniciar(); if (!vivo.current) return; setTrab(""); if (r && r.liberado === false) setAviso(r.testeIndisponivel ? t.testeIndisp : t.falhou); }
  async function verificar(silencioso) {
    if (verificando.current) return; verificando.current = true;
    if (!silencioso) { setTrab("verificar"); setAviso(""); }
    try { const r = await onVerificar(); if (!vivo.current) return; if (r && r.liberado === true && overlay && onFechar) { onFechar(); return; } if (!silencioso) { setTrab(""); if (r && r.liberado === false && !erro) setAviso(t.aindaNao); } } finally { verificando.current = false; }
  }
  async function assinar(id) {
    setTrab("plano-" + id); setAviso("");
    const r = await abrirCheckout(id, ciclo); if (!vivo.current) return; setTrab("");
    if (!r.ok) return setAviso(t[r.erro] || t.rede);
    setEspera({ link: r.url, desde: Date.now(), parou: false });
  }
  // Depois de abrir o pagamento: só LÊ o estado no banco de tempos em tempos (e ao voltar para a aba). Quem libera é o webhook.
  useEffect(() => {
    if (!espera || espera.parou) return undefined;
    const i = setInterval(() => { if (Date.now() - espera.desde > ESPERA_MAX_MS) { setEspera((e) => (e ? { ...e, parou: true } : e)); return; } verificar(true); }, ESPERA_MS);
    const vis = () => { if (document.visibilityState === "visible") verificar(true); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(i); document.removeEventListener("visibilitychange", vis); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [espera]);
  const limTxt = (id) => { const lim = LIMITES_POR_PLANO[id] || {}; return ((t.lim || {})[id] || "").replace("{0}", lim.clientes).replace("{1}", lim.produtos).replace("{2}", lim.vendasMes); };
  const precoDe = (p, c) => {     // total do período e valor por mês (oficial do banco; senão a conta do desconto)
    if (c === "mensal") return { total: p.centavos, porMes: p.centavos };
    const row = ciclos.find((x) => x.plano === p.id && x.ciclo === c);
    const total = row ? row.valor_centavos : totalCiclo(p.centavos, c);
    return { total, porMes: porMesCiclo(p.centavos, c, total) };
  };
  const rotCiclo = { mensal: [t.mensal, t.renovado], semestral: [t.semestral, t.renovadoSem], anual: [t.anual, t.renovadoAnu] };
  // Lista de funções do plano, com ícone. Cada plano mostra o que herdou (normal) e, em DESTAQUE, o que só ele tem (a diferença entre os planos).
  const Item = ({ f, destaque }) => (
    <li data-testid={"acesso-fn-" + f} style={{ display: "flex", alignItems: "center", gap: 10, padding: destaque ? "8px 10px" : "7px 0", fontSize: 13, color: "#2B2640", lineHeight: 1.3, fontWeight: destaque ? 700 : 500, background: destaque ? "#fff" : "transparent", borderRadius: destaque ? 10 : 0, border: destaque ? "1px solid #E4D3FC" : "none", marginBottom: destaque ? 6 : 0 }}>
      <span aria-hidden="true" style={{ flex: "0 0 auto", width: 30, height: 30, borderRadius: 9, background: destaque ? "#8B2FF5" : "#F1E7FE", display: "flex", alignItems: "center", justifyContent: "center" }}><Ico n={f} cor={destaque ? "#fff" : "#6B22C9"} /></span>
      <span style={{ minWidth: 0, flex: 1 }}>{(t.fn || {})[f]}</span>
      {destaque && <span style={{ flex: "0 0 auto", fontSize: 9.5, fontWeight: 800, color: "#fff", background: "#8B2FF5", borderRadius: 999, padding: "2px 7px", letterSpacing: ".04em" }}>{t.novoSel}</span>}
    </li>);
  const Lista = ({ id }) => {
    const niveis = FUNCOES_DO_PLANO(id); const proprio = niveis[niveis.length - 1]; const herdados = niveis.slice(0, -1).flatMap((n) => n.funcoes);
    return (
      <div data-testid={"acesso-inclui-" + id}>
        {id === "inicial"
          ? <><div style={{ fontSize: 12, fontWeight: 800, color: "#6B6580", textTransform: "uppercase", letterSpacing: ".05em", padding: "6px 0 4px" }}>{t.incluso}</div><ul style={{ listStyle: "none", margin: 0, padding: 0 }}>{proprio.funcoes.map((f) => <Item key={f} f={f} />)}</ul></>
          : <>
            <div style={{ fontSize: 12, fontWeight: 800, color: "#6B22C9", padding: "6px 0 4px" }}>{t.tudo[id]}:</div>
            <ul data-testid={"acesso-herdadas-" + id} style={{ listStyle: "none", margin: 0, padding: 0 }}>{herdados.map((f) => <Item key={f} f={f} />)}</ul>
            <div data-testid={"acesso-diferenca-" + id} style={{ marginTop: 10, background: "#F6EEFF", border: "1.5px solid #8B2FF5", borderRadius: 14, padding: "10px 10px 6px" }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: "#5B14C9", padding: "0 2px 8px" }}>{t.novo[id]}</div>
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>{proprio.funcoes.map((f) => <Item key={f} f={f} destaque />)}</ul>
            </div>
          </>}
        <div data-testid={"acesso-limites-" + id} style={{ fontSize: 11.5, color: "#6B6580", lineHeight: 1.45, marginTop: 10 }}>{limTxt(id)}</div>
      </div>);
  };
  let titulo = t.tituloFim, sub = t.subFim;
  if (erro) { titulo = t.tituloErro; sub = t.subErro; }
  else if (emTeste) { titulo = t.tituloPlanos; sub = t.subPlanos; }
  else if (testeOk) { titulo = t.tituloNovo; sub = t.subNovo; }
  else if (semTeste) { titulo = t.tituloNovoSemTeste; sub = t.subNovoSemTeste; }
  else if (st && estado === "expirado") { titulo = t.tituloAssinou; sub = st === "em_atraso" ? t.eAtraso : st === "contestada" ? t.eContestada : st === "reembolsada" ? t.eReembolsada : t.subAssinou; }
  return (
    <div data-testid={overlay ? "tela-planos" : "tela-acesso"} data-estado={estado} style={overlay ? ESTILO_TELA : ESTILO}>
      <div style={overlay ? { width: "100%", maxWidth: 900, margin: "0 auto", padding: "18px 20px 30px", boxSizing: "border-box" } : { width: "100%", maxWidth: 900, background: "white", borderRadius: 24, padding: 26, border: "1px solid #EFE6FD", boxShadow: "0 24px 60px -30px rgba(60,16,150,.28)", boxSizing: "border-box" }}>
        {overlay ? (<>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 6 }}>
          <button data-testid="acesso-fechar" type="button" onClick={onFechar} aria-label={t.fechar} style={{ background: "#F1E7FE", border: "none", borderRadius: 999, width: 38, height: 38, cursor: "pointer", color: "#6B22C9", fontSize: 20, fontWeight: 800, fontFamily: "inherit", flex: "0 0 auto" }}>←</button>
          <div data-testid="acesso-titulo" style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-0.02em", color: "#1F1B33" }}>{t.tituloTela}</div>
        </div>
        <div data-testid="acesso-subtitulo" style={{ fontSize: 13.5, color: "#6B6580", margin: "6px 0 16px", lineHeight: 1.5 }}>{subtitulo || t.subPlanos}</div>
        </>) : (<>
        <div aria-hidden="true" style={{ width: 44, height: 44, borderRadius: 13, background: "linear-gradient(135deg,#8B2FF5,#5B14C9)", color: "white", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, marginBottom: 14 }}>✦</div>
        <div data-testid="acesso-titulo" style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-0.02em", color: "#1F1B33", lineHeight: 1.2 }}>{titulo}</div>
        <div style={{ fontSize: 13.5, color: "#6B6580", margin: "6px 0 16px", lineHeight: 1.5 }}>{sub}</div>
        </>)}
        {espera && (
          <div data-testid="acesso-aguardando" role="status" style={{ background: "#F1E7FE", color: "#4C1D95", borderRadius: 12, padding: "12px 14px", marginBottom: 12, fontSize: 13, lineHeight: 1.5 }}>
            <div style={{ fontWeight: 800, marginBottom: 2 }}>{espera.parou ? t.parou : t.aguardando}</div>
            {!espera.parou && <div>{t.aguardandoSub}</div>}
            <a data-testid="acesso-abrir-link" href={espera.link} target="_blank" rel="noopener noreferrer" style={{ color: "#6B22C9", fontWeight: 800, display: "inline-block", marginTop: 6 }}>{t.abrirLink}</a>
          </div>)}
        {testeOk && <button data-testid="acesso-iniciar" type="button" disabled={!!trab} onClick={comecar} style={{ ...PRIM, opacity: trab ? 0.7 : 1, marginBottom: 6 }}>{trab === "iniciar" ? t.comecando : t.comecar}</button>}
        {erro && <button data-testid="acesso-tentar" type="button" disabled={!!trab} onClick={() => verificar(false)} style={{ ...PRIM, opacity: trab ? 0.7 : 1 }}>{trab === "verificar" ? t.verificando : t.tentar}</button>}
        {aviso && <div data-testid="acesso-aviso" role="alert" style={{ background: "#FFF4E0", color: "#8A5A00", borderRadius: 8, padding: "9px 12px", fontSize: 12.5, fontWeight: 600, margin: "10px 0" }}>{aviso}</div>}
        {!erro && (
          <div style={{ marginTop: 16 }}>
            {testeOk && <div style={{ fontSize: 12, fontWeight: 700, color: "#6B6580", textTransform: "uppercase", letterSpacing: ".06em", margin: "0 0 8px" }}>{t.ouAssine}</div>}
            <div data-testid="acesso-recorrencia" role="radiogroup" aria-label={t.selRec} style={{ display: "flex", gap: 6, background: "#F1E7FE", borderRadius: 14, padding: 4, margin: "0 0 12px", maxWidth: 460 }}>
              {CICLOS.map((c) => { const on = ciclo === c; return (
                <button key={c} type="button" role="radio" aria-checked={on} data-testid={"acesso-ciclo-" + c} data-selecionado={on ? "1" : "0"} disabled={!!trab} onClick={() => { setCiclo(c); setAviso(""); }}
                  style={{ flex: 1, border: "none", cursor: "pointer", borderRadius: 11, padding: "9px 6px", fontFamily: "inherit", fontWeight: 800, fontSize: 13, background: on ? "#8B2FF5" : "transparent", color: on ? "#fff" : "#5B14C9", lineHeight: 1.2 }}>
                  {rotCiclo[c][0]}{c !== "mensal" && <span data-testid={"acesso-off-" + c} style={{ display: "block", fontSize: 10.5, fontWeight: 700, opacity: on ? 0.95 : 0.8 }}>{t.off.replace("{0}", descontoCiclo(c))}</span>}
                </button>); })}
            </div>
            {(
              <div data-testid="acesso-planos" style={{ display: "flex", gap: 12, overflowX: "auto", scrollSnapType: "x mandatory", padding: "4px 2px 12px", margin: "0 -2px", WebkitOverflowScrolling: "touch" }}>
                {planos.map((p) => (
                  <div key={p.id} data-testid={"acesso-plano-" + p.id} data-destaque={p.destaque ? "1" : "0"} style={{ flex: "1 0 236px", maxWidth: 300, scrollSnapAlign: "start", border: p.destaque ? "2px solid #8B2FF5" : "1.5px solid #E4E1F0", borderRadius: 18, padding: "16px 14px 12px", background: "#fff", boxShadow: p.destaque ? "0 14px 34px -22px rgba(107,34,201,.6)" : "none", boxSizing: "border-box", display: "flex", flexDirection: "column" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, minHeight: 26 }}>
                      <div style={{ fontSize: 17, fontWeight: 800, color: "#1F1B33" }}>{p.nome}</div>
                      {p.destaque && <span style={{ fontSize: 10.5, fontWeight: 800, color: "#fff", background: "#8B2FF5", borderRadius: 999, padding: "3px 9px", whiteSpace: "nowrap", textTransform: "uppercase", letterSpacing: ".04em" }}>{t.maisUsado}</span>}
                    </div>
                    <div style={{ margin: "10px 0 14px", color: "#1F1B33" }}>
                      <div data-testid={"acesso-preco-" + p.id}><span data-testid={"acesso-permes-" + p.id} style={{ fontSize: 30, fontWeight: 800, letterSpacing: "-0.03em" }}>{brl(precoDe(p, ciclo).porMes)}</span><span style={{ fontSize: 13, fontWeight: 600, color: "#6B6580" }}>{t.mes}</span></div>
                      {ciclo !== "mensal" && <div style={{ fontSize: 12, color: "#6B6580", marginTop: 2 }}><span data-testid={"acesso-total-" + p.id}>{t.total.replace("{0}", brl(precoDe(p, ciclo).total))}</span> · <span data-testid={"acesso-economia-" + p.id} style={{ fontWeight: 800, color: "#0F6E56" }}>{t.economiza.replace("{0}", brl(economiaCiclo(p.centavos, ciclo, precoDe(p, ciclo).total)))}</span></div>}
                    </div>
                    <div data-testid={"acesso-descricao-" + p.id} style={{ fontSize: 12.5, color: "#4A4560", lineHeight: 1.45, margin: "-6px 0 12px", minHeight: 36 }}>{(t.descPlano || {})[p.id]}</div>
                    <div data-testid={"acesso-desconto-" + p.id} style={{ fontSize: 11.5, fontWeight: 700, color: "#0F6E56", margin: "-8px 0 12px" }}>{t.descNota.replace("{0}", DESCONTO_CICLO.anual)}</div>
                    {overlay && planoAtual === p.id
                      ? <div data-testid={"acesso-atual-" + p.id} style={{ textAlign: "center", fontSize: 13, fontWeight: 800, color: "#6B22C9", background: "#F1E7FE", borderRadius: 12, padding: "13px 16px", marginBottom: 6, textTransform: "uppercase", letterSpacing: ".04em" }}>{t.planoAtual}</div>
                      : <button data-testid={"acesso-assinar-" + p.id} type="button" disabled={!!trab} onClick={() => assinar(p.id)} style={{ ...PRIM, padding: "12px 16px", fontSize: 14, letterSpacing: ".06em", textTransform: "uppercase", opacity: trab ? 0.7 : 1, marginBottom: 6 }}>{trab === "plano-" + p.id ? t.abrindo : t.assinar}</button>}
                    <Lista id={p.id} />
                  </div>))}
              </div>
            )}
            <div style={{ fontSize: 12, color: "#6B6580", lineHeight: 1.5, margin: "2px 0 12px" }}>{t.nota}</div>
            {(overlay ? !!espera : (!testeOk && !emTeste)) && <button data-testid="acesso-verificar" type="button" disabled={!!trab} onClick={() => verificar(false)} style={{ ...PRIM, background: "#1F1B33", opacity: trab ? 0.7 : 1 }}>{trab === "verificar" ? t.verificando : t.jaPaguei}</button>}
            {!overlay && emTeste && <button data-testid="acesso-voltar" type="button" onClick={onVoltar} style={PRIM}>{t.voltar}</button>}
          </div>)}
        {!overlay && <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginTop: 16 }}>
          <span style={{ fontSize: 12, color: "#6B6580", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.email.replace("{0}", email || "")}</span>
          <button data-testid="acesso-sair" type="button" onClick={onSair} style={{ background: "none", border: "none", color: "#6B22C9", fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit", padding: 4, whiteSpace: "nowrap" }}>{t.sair}</button>
        </div>}
      </div>
    </div>
  );
}

// Faixa fina no topo do app durante o teste: quantos dias faltam e como assinar.
export function FaixaTeste({ ate, agora, onVer }) {
  const [lang, setLang] = useState("pt");
  useEffect(() => { store.lerJSON("novix-lang").then((l) => { if (T[l]) setLang(l); }).catch(() => {}); }, []);
  const d = diasRestantes(ate, agora);
  const txt = { pt: d <= 1 ? "Teste grátis: último dia" : `Teste grátis: faltam ${d} dias`, en: d <= 1 ? "Free trial: last day" : `Free trial: ${d} days left`, es: d <= 1 ? "Prueba gratis: último día" : `Prueba gratis: faltan ${d} días` }[lang];
  return (
    <div data-testid="faixa-teste" style={{ background: d <= 2 ? "#FFF4E0" : "#F1E7FE", color: d <= 2 ? "#8A5A00" : "#4C1D95", fontSize: 12.5, fontWeight: 700, padding: "6px 12px", textAlign: "center", fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif" }}>
      {txt}{" · "}<button type="button" data-testid="faixa-teste-ver" onClick={onVer} style={{ background: "none", border: "none", padding: 0, color: "inherit", fontWeight: 800, textDecoration: "underline", cursor: "pointer", fontSize: "inherit", fontFamily: "inherit" }}>{T[lang].assinar}</button>
    </div>
  );
}
