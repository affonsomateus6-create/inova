import React, { useEffect, useRef, useState } from "react";
import App from "./App.jsx";
import { observarSessao, definirNovaSenha, MIN_SENHA } from "./authService";
import { pegarIntencao, limparIntencao, renovarIntencao } from "./authBridge";
import { obterAcesso, iniciarTeste, apagarCopiaAcesso } from "./acessoService";
import { sair as sairDaConta } from "./authService";
import TelaAcesso, { FaixaTeste } from "./TelaAcesso.jsx";
import { definirAcessoAtual } from "./planoRecursos";
import { prepararSessao, prepararVisitante } from "./sessao";
import { salvarPerfil, carregarPerfil } from "./perfilService";
import { salvarOnboarding, carregarOnboarding } from "./onboardingService";
import { dados } from "./dadosAtivo";
import { supabaseConfigurado } from "./supabase";
import * as store from "./storage-shim";
import Splash from "./Splash.jsx";
import Carregando from "./Carregando.jsx";
import TelaContaSalva from "./TelaContaSalva.jsx";
import { lerContaSalva, lembrarConta, removerContaSalva, desativarPasskey } from "./passkey";
import { loginFrescoRecente } from "./biometria";
import { enviarBoasVindas } from "./emailService";

const nuvem = { salvarPerfil, carregarPerfil, salvarOnboarding, carregarOnboarding };
const PAUSA_VERIFICAR_MS = 60000;   // enquanto o app está aberto, confere o prazo a cada 1 min (o teste pode acabar com o app aberto)
const ESTILO = { minHeight: "100vh", background: "#F6F5FC", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif", padding: 20 };
const TEXTOS = {
  pt: { carregando: "Carregando seus dados...", titulo: "Criar nova senha", sub: "Escolha a nova senha da sua conta INOVA.", nova: "Nova senha", repita: "Repita a senha", salvar: "Salvar nova senha", curta: "A senha precisa ter pelo menos {0} caracteres.", diferente: "As senhas não são iguais.", falhou: "Não foi possível salvar. Tente de novo ou peça um novo link." },
  en: { carregando: "Loading your data...", titulo: "Create a new password", sub: "Choose the new password for your INOVA account.", nova: "New password", repita: "Repeat the password", salvar: "Save new password", curta: "The password must have at least {0} characters.", diferente: "The passwords do not match.", falhou: "Could not save. Try again or request a new link." },
  es: { carregando: "Cargando tus datos...", titulo: "Crear nueva contraseña", sub: "Elige la nueva contraseña de tu cuenta INOVA.", nova: "Nueva contraseña", repita: "Repite la contraseña", salvar: "Guardar nueva contraseña", curta: "La contraseña debe tener al menos {0} caracteres.", diferente: "Las contraseñas no coinciden.", falhou: "No se pudo guardar. Inténtalo de nuevo o pide un nuevo enlace." },
};

// Tela "Criar nova senha": aparece só quando a pessoa chega pelo link do e-mail de recuperação.
function NovaSenha({ onConcluir }) {
  const [lang, setLang] = useState("pt"); const [senha, setSenha] = useState(""); const [rep, setRep] = useState(""); const [erro, setErro] = useState(""); const [trab, setTrab] = useState(false);
  useEffect(() => { store.lerJSON("novix-lang").then((l) => { if (TEXTOS[l]) setLang(l); }); }, []);
  const t = TEXTOS[lang];
  async function salvar() {
    if (senha.length < MIN_SENHA) { setErro(t.curta.replace("{0}", MIN_SENHA)); return; }
    if (senha !== rep) { setErro(t.diferente); return; }
    setTrab(true); setErro(""); const r = await definirNovaSenha(senha); setTrab(false);
    if (!r.ok) { setErro(t.falhou); return; }
    onConcluir();
  }
  const campo = { width: "100%", boxSizing: "border-box", border: "1.5px solid #E4E1F0", borderRadius: 12, padding: "11px 14px", fontSize: 14, marginBottom: 10, fontFamily: "inherit" };
  return (
    <div data-testid="tela-nova-senha" style={ESTILO}>
      <div style={{ width: "100%", maxWidth: 400, background: "white", borderRadius: 24, padding: 26, border: "1px solid #EFE6FD", boxShadow: "0 30px 70px -24px rgba(60,16,150,.35)" }}>
        <img src="/favicon.svg" alt="INOVA" width="44" height="44" style={{ display: "block", marginBottom: 14 }} />
        <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-0.02em", color: "#1F1B33" }}>{t.titulo}</div>
        <div style={{ fontSize: 13.5, color: "#6B6580", margin: "4px 0 16px" }}>{t.sub}</div>
        <input data-testid="nova-senha" type="password" autoComplete="new-password" placeholder={t.nova} value={senha} onChange={(e) => { setSenha(e.target.value); setErro(""); }} style={campo} />
        <input data-testid="nova-senha-repita" type="password" autoComplete="new-password" placeholder={t.repita} value={rep} onChange={(e) => { setRep(e.target.value); setErro(""); }} onKeyDown={(e) => { if (e.key === "Enter") salvar(); }} style={campo} />
        {erro && <div data-testid="nova-senha-erro" role="alert" style={{ background: "#FDEEE9", color: "#B0472D", borderRadius: 8, padding: "9px 12px", fontSize: 12.5, fontWeight: 600, marginBottom: 10 }}>{erro}</div>}
        <button data-testid="nova-senha-salvar" type="button" disabled={trab} onClick={salvar} style={{ width: "100%", border: "none", borderRadius: 12, padding: "12px 20px", fontWeight: 700, fontSize: 14, color: "white", background: "#8B2FF5", cursor: "pointer", opacity: trab ? 0.6 : 1 }}>{t.salvar}</button>
      </div>
    </div>
  );
}

// Fica ENTRE o Supabase e o app: descobre quem está logado, baixa os dados da conta e só então abre o app.
// O app é remontado a cada troca de conta (key), então nenhum dado de uma conta vaza para outra.
export default function AuthHost() {
  const [estado, setEstado] = useState({ fase: "carregando", uid: null, acesso: null, email: "" });
  const [verPlanos, setVerPlanos] = useState(false);
  const usuario = useRef(null);
  const entrarRef = useRef(null);
  const [versao, setVersao] = useState(0);
  const atual = useRef({ chave: "", pronto: false });
  const recuperando = useRef(false);
  const ultimaVerificacao = useRef(Date.now());
  // ---- Abertura animada + CONTA SALVA neste aparelho (nome, e-mail, iniciais e id da credencial do Face ID; nunca a senha)
  const [splashFeito, setSplashFeito] = useState(false);
  const [conta, setConta] = useState(() => lerContaSalva());
  useEffect(() => { const reler = () => setConta(lerContaSalva()); window.addEventListener("inova-conta-salva", reler); return () => window.removeEventListener("inova-conta-salva", reler); }, []);
  const [desbloqueado, setDesbloqueado] = useState(false);     // já passou pela tela da conta salva (Face ID ou senha) nesta abertura
  const [outraConta, setOutraConta] = useState(false);         // "Entrar com outra conta": mostra o login normal
  const [sucesso, setSucesso] = useState(false);               // Face ID/senha deu certo: espera o app abrir por baixo e some com fade
  const [saindoTela, setSaindoTela] = useState(false);
  const trocandoConta = useRef(false);
  const viaFace = useRef(false);
  const saiuEm = useRef(0);

  useEffect(() => {
    let vivo = true;
    if (!supabaseConfigurado) { prepararVisitante({ store }).finally(() => vivo && setEstado({ fase: "pronto", uid: null })); return () => { vivo = false; }; }
    const entrarNoApp = async (user) => {
      const chave = user ? user.uid : "visitante";
      atual.current = { chave, pronto: false };
      usuario.current = user || null;
      setEstado({ fase: "carregando", uid: null, acesso: null, email: "" }); // desmonta o app ANTES de trocar o espaço de dados
      let acesso = null;
      try {
        if (user) {
          // TESTE GRÁTIS / ASSINATURA: antes de baixar qualquer dado, o banco diz se a conta pode usar o app.
          acesso = await obterAcesso(user.uid);
          // Cadastro novo: a tela de cadastro promete "7 dias grátis, sem cartão", então o teste começa sozinho (sem mais um passo para o lojista que veio de um anúncio).
          // Se o banco não deixar (e-mail descartável, teste já usado…), cai na tela de escolha como antes.
          if (!acesso.liberado && acesso.estado === "sem_teste" && acesso.testeDisponivel !== false) {
            const i0 = pegarIntencao(user);
            if (i0 && i0.tipo === "cadastro") { try { const a2 = await iniciarTeste(user.uid); if (a2 && a2.liberado) acesso = a2; } catch (e) { /* segue para a tela de escolha */ } }
          }
          enviarBoasVindas(user.uid);                                       // e-mail de boas-vindas (Resend): só conta nova, uma vez, e sem esperar nem atrapalhar a entrada
          if (!acesso.liberado) {
            if (!vivo || atual.current.chave !== chave) return;
            // Cadastro novo: guarda já o perfil (nome, negócio) para não se perder enquanto a pessoa decide. O resto espera o teste começar.
            const i = pegarIntencao(user);
            if (i && i.tipo === "cadastro" && i.perfil) nuvem.salvarPerfil(user, { ...i.perfil, loggedIn: true, provider: "E-mail", email: String(user.email || "").toLowerCase(), uid: user.uid }).catch(() => {});
            atual.current.pronto = true;
            setEstado({ fase: "acesso", uid: user.uid, acesso, email: user.email || "" });
            return;
          }
          store.definirNamespace(user.uid);
          await dados.hidratar(user.uid);                                   // baixa os dados da conta (sem internet: abre com a cópia local)
          await prepararSessao({ user, intencao: pegarIntencao(user), store, nuvem });
          await dados.varrerLocal();                                        // o que já existia no aparelho sobe para o banco
        } else await prepararVisitante({ store });
      } catch (e) { console.error("[INOVA] Falha ao preparar a sessão:", e); }
      limparIntencao();
      if (!vivo || atual.current.chave !== chave) return;
      atual.current.pronto = true;
      setVerPlanos(false);
      setEstado({ fase: "pronto", uid: user ? user.uid : null, acesso, email: user ? user.email || "" : "" });
    };
    entrarRef.current = entrarNoApp;
    const parar = observarSessao(async (user, evento) => {
      if (evento === "PASSWORD_RECOVERY") { recuperando.current = true; setEstado({ fase: "recuperacao", uid: null }); return; }
      if (recuperando.current) return;                                       // durante a troca de senha o app NÃO abre
      const chave = user ? user.uid : "visitante";
      if (user) { setConta(lembrarConta({ uid: user.uid, nome: user.displayName, email: user.email })); setOutraConta(false); }
      else if (!trocandoConta.current) { setDesbloqueado(false); setSucesso(false); setSaindoTela(false); setOutraConta(false); viaFace.current = false; }
      if (!user) trocandoConta.current = false;
      if (user) { try { localStorage.setItem("inova-ja-entrou", "1"); } catch (e) { /* sem armazenamento: só perde o atalho */ } }   // quem sair da conta volta para o LOGIN (não para o cadastro de visitante novo), mesmo se parou na tela do teste grátis
      if (atual.current.chave === chave && atual.current.pronto) return;     // aviso repetido do mesmo estado
      await entrarNoApp(user);
    });
    window.__inovaConcluirRecuperacao = () => { recuperando.current = false; atual.current = { chave: "", pronto: false }; window.history.replaceState({}, "", window.location.pathname); window.location.reload(); };
    return () => { vivo = false; parar(); };
  }, []);

  useEffect(() => { if (!desbloqueado && estado.uid && loginFrescoRecente()) setDesbloqueado(true); }, [estado.fase, estado.uid]);   // acabou de entrar com e-mail e senha: não pede de novo
  useEffect(() => {   // terminou de entrar pela tela da conta salva: quando o app já está pronto por baixo, ela some com fade
    if (!sucesso || !["pronto", "acesso"].includes(estado.fase) || !estado.uid) return undefined;
    setSaindoTela(true); const i = setTimeout(() => { setDesbloqueado(true); setSucesso(false); setSaindoTela(false); }, 330); return () => clearTimeout(i);
  }, [sucesso, estado.fase, estado.uid]);
  useEffect(() => {   // entrou com Face ID e ficou 30 s em segundo plano: pede de novo ao voltar (quem entrou com a senha não é trancado de novo)
    const h = () => { if (document.hidden) saiuEm.current = Date.now(); else if (viaFace.current && saiuEm.current && Date.now() - saiuEm.current > 30000) { saiuEm.current = 0; setDesbloqueado(false); } };
    document.addEventListener("visibilitychange", h); return () => document.removeEventListener("visibilitychange", h);
  }, []);

  // O prazo é conferido com o banco a cada 1 min e ao voltar para o app: se o teste acabou com o app aberto, a tela de assinatura assume.
  useEffect(() => {
    if (!supabaseConfigurado) return undefined;
    const conferir = async () => {
      const u = usuario.current; if (!u || estado.fase !== "pronto" || estado.uid !== u.uid) return;
      const a = await obterAcesso(u.uid);
      if (a.estado === "erro") return;                                       // não deu para verificar agora: não derruba quem está usando
      if (!a.liberado) { setVerPlanos(false); setEstado({ fase: "acesso", uid: u.uid, acesso: a, email: u.email || "" }); }
      else if (a.estado !== (estado.acesso && estado.acesso.estado) || a.ate !== (estado.acesso && estado.acesso.ate) || a.plano !== (estado.acesso && estado.acesso.plano) || a.limitarInicial !== (estado.acesso && estado.acesso.limitarInicial)) setEstado((e) => ({ ...e, acesso: a }));
    };
    const i = setInterval(conferir, PAUSA_VERIFICAR_MS);
    const vis = () => { if (document.visibilityState === "visible") conferir(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(i); document.removeEventListener("visibilitychange", vis); };
  }, [estado.fase, estado.uid, estado.acesso]);

  // Voltou para o app (ou a internet voltou): tenta enviar o que ficou pendente e vê se outro aparelho alterou algo.
  useEffect(() => {
    if (!dados) return undefined;
    const verificar = async () => {
      if (document.visibilityState && document.visibilityState !== "visible") return;
      await dados.retomar();
      if (Date.now() - ultimaVerificacao.current < 45000) return;
      ultimaVerificacao.current = Date.now();
      if (await dados.atualizarSeMudou()) setVersao((v) => v + 1);          // dados mudaram em outro aparelho: reabre o app com eles
    };
    const aoMudar = dados.aoMudar(() => setVersao((v) => v + 1));          // o motor trouxe dados novos (ex.: voltou a internet e há itens de outro aparelho): reabre o app com eles
    document.addEventListener("visibilitychange", verificar); window.addEventListener("online", verificar);
    return () => { aoMudar(); document.removeEventListener("visibilitychange", verificar); window.removeEventListener("online", verificar); };
  }, []);

  const querCadastro = typeof location !== "undefined" && /[?&]cadastro=/.test(location.search || "");
  const sessaoMesmaConta = !!(estado.uid && conta && conta.uid === estado.uid);
  // A tela da conta salva é a primeira tela a partir do 2º acesso. Sem sessão (saiu da conta): sempre. Com sessão aberta: só se o Face ID estiver ativo (o app abre trancado).
  const gate = supabaseConfigurado && !!conta && !desbloqueado && !outraConta && !querCadastro && ["pronto", "acesso"].includes(estado.fase)
    && (estado.uid ? sessaoMesmaConta && !!conta.credId && !loginFrescoRecente() : true);
  const aoLiberar = ({ atalho, via }) => {
    if (atalho) { try { sessionStorage.setItem("inova-atalho", JSON.stringify({ a: atalho, em: Date.now() })); } catch (e) { /* sem atalho */ } }
    viaFace.current = via === "face"; setSucesso(true);
  };
  const sairAgora = async () => { try { if (window.NOVIX_AUTH) await window.NOVIX_AUTH.signOut(); else await sairDaConta(); } catch (e) { await sairDaConta().catch(() => {}); } };
  const telaConta = gate ? <TelaContaSalva conta={conta} sessaoAtiva={!!estado.uid} saindo={saindoTela} bloqueado={sucesso} onSucesso={aoLiberar}
    onOutraConta={async () => { setOutraConta(true); if (estado.uid) { trocandoConta.current = true; await sairAgora(); } }}
    onRemover={async () => { if (estado.uid) { await desativarPasskey().catch(() => {}); trocandoConta.current = true; } removerContaSalva(); setConta(null); if (estado.uid) await sairAgora(); }} /> : null;
  const splash = splashFeito ? null : <Splash onFim={() => setSplashFeito(true)} />;
  const corpo = (() => {
  if (estado.fase === "recuperacao") return <NovaSenha onConcluir={() => window.__inovaConcluirRecuperacao && window.__inovaConcluirRecuperacao()} />;
  if (estado.fase === "carregando") return <Carregando texto={TEXTOS.pt.carregando} />;
  if (estado.fase === "acesso") {
    const u = usuario.current;
    const reentrar = async () => { renovarIntencao(); atual.current = { chave: "", pronto: false }; if (u && entrarRef.current) await entrarRef.current(u); };
    return <TelaAcesso estado={estado.acesso ? estado.acesso.estado : "erro"} email={estado.email} acesso={estado.acesso}
      onIniciar={async () => { const a = await iniciarTeste(estado.uid); if (a.liberado) { await reentrar(); } return a; }}
      onVerificar={async () => { const a = await obterAcesso(estado.uid); if (a.liberado) { await reentrar(); } else setEstado((e) => ({ ...e, acesso: a })); return a; }}
      onSair={async () => { apagarCopiaAcesso(estado.uid); try { if (window.NOVIX_AUTH) await window.NOVIX_AUTH.signOut(); else await sairDaConta(); } catch (e) { await sairDaConta(); } }} />;
  }
  definirAcessoAtual(estado.fase === "pronto" ? estado.acesso : null);   // o app lê daqui o que o plano atual abre (só mostra/esconde telas; o banco continua decidindo o acesso aos dados)
  if (verPlanos && estado.acesso && estado.acesso.estado === "teste") return <TelaAcesso estado="teste" email={estado.email} acesso={estado.acesso}
    onVerificar={async () => { const a = await obterAcesso(estado.uid); if (a.estado === "assinante") { setVerPlanos(false); setEstado((e) => ({ ...e, acesso: a })); } return a; }} onVoltar={() => setVerPlanos(false)} onSair={() => { setVerPlanos(false); window.NOVIX_AUTH && window.NOVIX_AUTH.signOut(); }} />;
  const faixa = estado.acesso && estado.acesso.estado === "teste" && !estado.acesso.offline ? <FaixaTeste ate={estado.acesso.ate} agora={Date.now() + (estado.acesso.desvioMs || 0)} onVer={() => setVerPlanos(true)} /> : null;
  return <>{faixa}<App key={(estado.uid || "visitante") + ":" + versao} /></>;
  })();
  return <>{splash}{corpo}{telaConta}</>;
}
