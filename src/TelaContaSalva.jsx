import React, { useEffect, useRef, useState } from "react";
import { MarcaINOVA, MARCA_ESTRELA, IconeFaceId } from "./App.jsx";
import * as store from "./storage-shim";
import { entrar, recuperarSenha } from "./authService";
import { APP_VERSAO, confirmarPasskeyLocal, definirCredencial, emailMascarado, entrarComPasskey, iniciais, passkeyDisponivel } from "./passkey";

// Primeira tela quando já existe uma CONTA SALVA neste aparelho (estilo Cakto): marca em cima, cartão embaixo com avatar, nome, e-mail mascarado,
// atalhos e "Acessar conta". Acessar conta pede o Face ID / digital NA HORA; se falhar, for cancelado, o aparelho não tiver biometria ou não estiver ativado,
// o cartão se expande e pede só a SENHA (o e-mail já vem preenchido). Depois de 3 falhas do Face ID, só a senha. A senha nunca é guardada no aparelho.
export const LINK_AJUDA = "https://wa.me/message/OFLDKCSMLLBBN1";
const MAX_FALHAS_BIO = 3;
const TEXTOS = {
  pt: { slogan: "Controle seus clientes, vendas e cobranças em um só lugar.", ola: "Olá, {0}", acessar: "Acessar conta", lendo: "Confirmando...", outra: "Entrar com outra conta", remover: "Remover esta conta do aparelho", opcoes: "Opções da conta",
    vendas: "Vendas", clientes: "Clientes", cobrancas: "Cobranças", estoque: "Estoque", senha: "Senha", entrar: "Entrar", entrando: "Entrando...", esqueci: "Esqueci minha senha", ajuda: "Precisa de ajuda?", mostrar: "Mostrar senha", ocultar: "Ocultar senha",
    bioFalhou: "Não deu para confirmar o Face ID. Digite sua senha.", bioRede: "Sem conexão para usar o Face ID agora. Digite sua senha.", bioRecusada: "O Face ID deste aparelho não está mais ativo. Digite sua senha.", digiteSenha: "Digite sua senha.", senhaErrada: "E-mail ou senha incorretos.", muitas: "Muitas tentativas seguidas. Aguarde um pouco e tente de novo.", generico: "Não foi possível entrar agora. Tente de novo.", enviado: "Enviamos um link para redefinir a senha no seu e-mail.", atalhos: "Atalhos" },
  en: { slogan: "Manage your customers, sales and collections in one place.", ola: "Hi, {0}", acessar: "Access account", lendo: "Confirming...", outra: "Sign in with another account", remover: "Remove this account from the device", opcoes: "Account options",
    vendas: "Sales", clientes: "Customers", cobrancas: "Collections", estoque: "Stock", senha: "Password", entrar: "Sign in", entrando: "Signing in...", esqueci: "Forgot my password", ajuda: "Need help?", mostrar: "Show password", ocultar: "Hide password",
    bioFalhou: "Face ID couldn't be confirmed. Enter your password.", bioRede: "No connection to use Face ID right now. Enter your password.", bioRecusada: "Face ID is no longer active on this device. Enter your password.", digiteSenha: "Enter your password.", senhaErrada: "Wrong e-mail or password.", muitas: "Too many attempts in a row. Wait a bit and try again.", generico: "Couldn't sign in right now. Try again.", enviado: "We sent a password reset link to your e-mail.", atalhos: "Shortcuts" },
  es: { slogan: "Controla tus clientes, ventas y cobros en un solo lugar.", ola: "Hola, {0}", acessar: "Acceder a la cuenta", lendo: "Confirmando...", outra: "Entrar con otra cuenta", remover: "Quitar esta cuenta del dispositivo", opcoes: "Opciones de la cuenta",
    vendas: "Ventas", clientes: "Clientes", cobrancas: "Cobros", estoque: "Stock", senha: "Contraseña", entrar: "Entrar", entrando: "Entrando...", esqueci: "Olvidé mi contraseña", ajuda: "¿Necesitas ayuda?", mostrar: "Mostrar contraseña", ocultar: "Ocultar contraseña",
    bioFalhou: "No se pudo confirmar Face ID. Escribe tu contraseña.", bioRede: "Sin conexión para usar Face ID ahora. Escribe tu contraseña.", bioRecusada: "Face ID ya no está activo en este dispositivo. Escribe tu contraseña.", digiteSenha: "Escribe tu contraseña.", senhaErrada: "Correo o contraseña incorrectos.", muitas: "Demasiados intentos seguidos. Espera un poco e inténtalo de nuevo.", generico: "No se pudo entrar ahora. Inténtalo de nuevo.", enviado: "Enviamos un enlace para restablecer la contraseña a tu correo.", atalhos: "Atajos" },
};
const ico = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" };
const ICONES = {
  vendas: <svg width="22" height="22" viewBox="0 0 24 24" {...ico} aria-hidden="true"><circle cx="9" cy="20" r="1.6" /><circle cx="18" cy="20" r="1.6" /><path d="M2 3h3l2.4 11.2a1 1 0 0 0 1 .8h9.2a1 1 0 0 0 1-.8L20 7H6" /></svg>,
  clientes: <svg width="22" height="22" viewBox="0 0 24 24" {...ico} aria-hidden="true"><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" /><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.2c2 .7 3.5 2.4 3.5 5.8" /></svg>,
  cobrancas: <svg width="22" height="22" viewBox="0 0 24 24" {...ico} aria-hidden="true"><path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2V3z" /><path d="M9 8h6M9 12h6" /></svg>,
  estoque: <svg width="22" height="22" viewBox="0 0 24 24" {...ico} aria-hidden="true"><path d="M21 8l-9-5-9 5v8l9 5 9-5V8z" /><path d="M3 8l9 5 9-5M12 13v8" /></svg>,
};
const ATALHOS = ["vendas", "clientes", "cobrancas", "estoque"];
const FONTE = "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif";
const CSS = `
@keyframes inova-cs-sobe { from { opacity: 0; transform: translate3d(0,28px,0); } to { opacity: 1; transform: none; } }
@keyframes inova-cs-brilho { 0%,100% { opacity: .55; } 50% { opacity: .9; } }
.inova-cs { position: fixed; inset: 0; z-index: 300; display: flex; flex-direction: column; justify-content: space-between; background: #05030A; color: #fff; font-family: ${FONTE}; overflow: hidden; overscroll-behavior: none; }
.inova-cs-fundo { position: absolute; inset: 0; pointer-events: none; background: radial-gradient(120% 62% at 82% -4%, rgba(124,58,237,.62), transparent 62%), radial-gradient(90% 55% at -8% 34%, rgba(139,47,245,.30), transparent 62%), radial-gradient(70% 40% at 50% 62%, rgba(76,29,149,.38), transparent 70%), linear-gradient(180deg, #0B0614 0%, #05030A 60%); }
.inova-cs-estrela { position: absolute; right: -70px; top: 70px; width: 330px; height: 330px; opacity: .13; transform: rotate(8deg); pointer-events: none; }
.inova-cs-cima { position: relative; padding: calc(56px + env(safe-area-inset-top, 0px)) 28px 0; display: flex; flex-direction: column; gap: 16px; }
.inova-cs-sheet { position: relative; background: rgba(22,16,34,.9); border: 1px solid rgba(255,255,255,.09); border-bottom: none; border-radius: 30px 30px 0 0; padding: 22px 22px calc(18px + env(safe-area-inset-bottom, 0px)); max-width: 560px; width: 100%; margin: 0 auto; box-sizing: border-box; box-shadow: 0 -24px 60px rgba(0,0,0,.5); -webkit-backdrop-filter: blur(24px) saturate(160%); backdrop-filter: blur(24px) saturate(160%); animation: inova-cs-sobe .45s cubic-bezier(.22,1,.36,1) both; max-height: 88vh; overflow-y: auto; }
.inova-cs button { font-family: inherit; -webkit-tap-highlight-color: transparent; }
.inova-cs-btn { width: 100%; border: none; border-radius: 16px; padding: 15px 18px; font-size: 16px; font-weight: 800; color: #fff; cursor: pointer; background: linear-gradient(135deg, #8B2FF5 0%, #6D28D9 100%); box-shadow: 0 10px 26px -8px rgba(109,40,217,.85); display: flex; align-items: center; justify-content: center; gap: 10px; transition: transform .15s ease, opacity .15s ease; }
.inova-cs-btn:active { transform: scale(.98); }
.inova-cs-btn:disabled { opacity: .6; }
.inova-cs-atalho { flex: 1; min-width: 0; border: 1px solid rgba(255,255,255,.1); background: rgba(255,255,255,.05); color: #E9E0FF; border-radius: 16px; padding: 11px 4px 9px; display: flex; flex-direction: column; align-items: center; gap: 6px; font-size: 11.5px; font-weight: 700; cursor: pointer; transition: transform .15s ease, background .15s ease; }
.inova-cs-atalho:active { transform: scale(.96); background: rgba(139,47,245,.22); }
.inova-cs-campo { width: 100%; box-sizing: border-box; border: 1.5px solid rgba(255,255,255,.14); background: rgba(255,255,255,.06); color: #fff; border-radius: 14px; padding: 14px 46px 14px 16px; font-size: 16px; font-family: inherit; outline: none; }
.inova-cs-campo:focus { border-color: #8B2FF5; background: rgba(139,47,245,.12); }
.inova-cs-link { border: none; background: none; color: #C4A8FF; font-weight: 700; font-size: 13.5px; cursor: pointer; padding: 8px 6px; }
@media (prefers-reduced-motion: reduce) { .inova-cs-sheet { animation: none; } }
`;
// Iniciais do jeito "M.A"
const iniciaisPonto = (nome, email) => iniciais(nome, email).split("").join(".");

export default function TelaContaSalva({ conta, sessaoAtiva, onSucesso, onOutraConta, onRemover, saindo = false, bloqueado = false }) {
  const [lang, setLang] = useState("pt");
  useEffect(() => { store.lerJSON("novix-lang").then((l) => { if (TEXTOS[l]) setLang(l); }); }, []);
  const t = TEXTOS[lang];
  const [bioOk, setBioOk] = useState(false);          // aparelho tem Face ID / digital (WebAuthn)
  const [falhas, setFalhas] = useState(0);
  const [lendo, setLendo] = useState(false);
  const [senhaAberta, setSenhaAberta] = useState(false);
  const [senha, setSenha] = useState(""); const [ver, setVer] = useState(false);
  const [entrando, setEntrando] = useState(false);
  const [erro, setErro] = useState(""); const [info, setInfo] = useState("");
  const [menu, setMenu] = useState(false);
  const atalho = useRef(null);
  const ocupado = useRef(false);
  useEffect(() => { let vivo = true; passkeyDisponivel().then((v) => { if (vivo) setBioOk(v); }); return () => { vivo = false; }; }, []);
  const nome = conta.nome || "";
  const primeiro = (nome.split(/\s+/)[0] || nome || conta.email);
  const faceAtivo = !!conta.credId && bioOk && falhas < MAX_FALHAS_BIO;

  const abrirSenha = (msg) => { setSenhaAberta(true); if (msg) setErro(msg); };
  async function iniciar(qual) {
    if (ocupado.current) return; ocupado.current = true;
    atalho.current = qual || null; setErro(""); setInfo("");
    try {
      if (!faceAtivo) { abrirSenha(""); return; }
      setLendo(true);
      const r = sessaoAtiva ? await confirmarPasskeyLocal(conta.credId) : await entrarComPasskey(conta.credId);
      setLendo(false);
      if (r.ok) { onSucesso({ atalho: atalho.current, via: "face" }); return; }
      setFalhas((n) => n + 1);
      if (r.motivo === "recusado") { definirCredencial(null); abrirSenha(t.bioRecusada); }
      else abrirSenha(r.motivo === "rede" ? t.bioRede : t.bioFalhou);
    } finally { setLendo(false); ocupado.current = false; }
  }
  async function entrarComSenha() {
    if (entrando) return; if (!senha) { setErro(t.digiteSenha); return; }
    setEntrando(true); setErro(""); setInfo("");
    const r = await entrar({ email: conta.email, senha });
    setEntrando(false);
    if (r.ok) { onSucesso({ atalho: atalho.current, via: "senha" }); return; }
    setErro(r.errorKey === "authErr.tooMany" ? t.muitas : r.errorKey === "authErr.badCredentials" ? t.senhaErrada : t.generico);
  }
  async function esqueci() { setErro(""); const r = await recuperarSenha({ email: conta.email }); if (r.ok) setInfo(t.enviado); else setErro(t.generico); }

  return (
    <div className="inova-cs" data-testid="conta-salva" role="dialog" aria-modal="true" aria-label="INOVA" style={{ opacity: saindo ? 0 : 1, transition: "opacity .3s ease", pointerEvents: saindo ? "none" : "auto" }}>
      <style>{CSS}</style>
      <div className="inova-cs-fundo" aria-hidden="true" />
      <svg className="inova-cs-estrela" viewBox="0 0 1080 1080" aria-hidden="true"><path d={MARCA_ESTRELA} fill="#A678FF" /></svg>
      <div className="inova-cs-cima">
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <MarcaINOVA size={46} />
          <div style={{ fontSize: 26, fontWeight: 900, letterSpacing: ".12em" }}>INOVA</div>
        </div>
        <div style={{ fontSize: 19, fontWeight: 700, lineHeight: 1.35, maxWidth: 300, color: "#E9E0FF", textWrap: "balance" }}>{t.slogan}</div>
      </div>

      <div className="inova-cs-sheet" data-testid="conta-salva-card" data-expandido={senhaAberta ? "1" : "0"}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, position: "relative" }}>
          <div data-testid="conta-salva-iniciais" aria-hidden="true" style={{ width: 56, height: 56, borderRadius: "50%", background: "linear-gradient(135deg, #8B2FF5, #5B1FB8)", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 800, fontSize: 17, letterSpacing: ".04em", flexShrink: 0, boxShadow: "0 8px 20px -6px rgba(109,40,217,.8)" }}>{iniciaisPonto(nome, conta.email)}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div data-testid="conta-salva-ola" style={{ fontWeight: 800, fontSize: 18, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.ola.replace("{0}", primeiro)}</div>
            <div data-testid="conta-salva-email" style={{ fontSize: 13.5, color: "#B7ABD3", marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{emailMascarado(conta.email)}</div>
          </div>
          <button type="button" data-testid="conta-salva-menu" aria-label={t.opcoes} aria-expanded={menu} onClick={() => setMenu((v) => !v)} style={{ width: 40, height: 40, borderRadius: 999, border: "1px solid rgba(255,255,255,.12)", background: "rgba(255,255,255,.06)", color: "#E9E0FF", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}>
            <svg width="18" height="18" viewBox="0 0 24 24" {...ico} style={{ transform: menu ? "rotate(180deg)" : "none", transition: "transform .2s ease" }} aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
          </button>
          {menu && (
            <div role="menu" data-testid="conta-salva-opcoes" style={{ position: "absolute", right: 0, top: 48, zIndex: 3, minWidth: 250, background: "#1C1430", border: "1px solid rgba(255,255,255,.12)", borderRadius: 16, padding: 6, boxShadow: "0 18px 40px rgba(0,0,0,.55)" }}>
              <button type="button" role="menuitem" data-testid="conta-salva-outra" onClick={() => { setMenu(false); onOutraConta(); }} style={{ display: "block", width: "100%", textAlign: "left", border: "none", background: "none", color: "#fff", padding: "12px 14px", borderRadius: 12, fontSize: 14, fontWeight: 600, cursor: "pointer" }}>{t.outra}</button>
              <button type="button" role="menuitem" data-testid="conta-salva-remover" onClick={() => { setMenu(false); onRemover(); }} style={{ display: "block", width: "100%", textAlign: "left", border: "none", background: "none", color: "#FF9C8A", padding: "12px 14px", borderRadius: 12, fontSize: 14, fontWeight: 600, cursor: "pointer" }}>{t.remover}</button>
            </div>
          )}
        </div>

        <div role="group" aria-label={t.atalhos} style={{ display: "flex", gap: 8, margin: "18px 0 16px" }}>
          {ATALHOS.map((k) => (
            <button key={k} type="button" className="inova-cs-atalho" data-testid={"conta-salva-atalho-" + k} onClick={() => iniciar(k)} disabled={lendo || entrando || bloqueado}>{ICONES[k]}<span>{t[k]}</span></button>
          ))}
        </div>

        {senhaAberta && (
          <div data-testid="conta-salva-senha-area" style={{ marginBottom: 12 }}>
            <div style={{ position: "relative" }}>
              <input data-testid="conta-salva-senha" className="inova-cs-campo" type={ver ? "text" : "password"} autoComplete="current-password" placeholder={t.senha} aria-label={t.senha} value={senha} autoFocus
                onChange={(e) => { setSenha(e.target.value); setErro(""); }} onKeyDown={(e) => { if (e.key === "Enter") entrarComSenha(); }} />
              <button type="button" data-testid="conta-salva-olho" aria-label={ver ? t.ocultar : t.mostrar} aria-pressed={ver} onClick={() => setVer((v) => !v)} style={{ position: "absolute", right: 6, top: 6, width: 40, height: 40, border: "none", background: "none", color: "#C4A8FF", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                {ver ? <svg width="20" height="20" viewBox="0 0 24 24" {...ico} aria-hidden="true"><path d="M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 8.5 4.2 9.5 6-.4.8-1.3 2-2.6 3.2M6.5 7.6C4.3 9 3 11 2.5 12c1 1.8 4.5 6 9.5 6 1.4 0 2.7-.3 3.8-.8" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></svg>
                  : <svg width="20" height="20" viewBox="0 0 24 24" {...ico} aria-hidden="true"><path d="M2.5 12C3.5 10.2 7 6 12 6s8.5 4.2 9.5 6c-1 1.8-4.5 6-9.5 6s-8.5-4.2-9.5-6z" /><circle cx="12" cy="12" r="3" /></svg>}
              </button>
            </div>
            <button type="button" data-testid="conta-salva-entrar" className="inova-cs-btn" onClick={entrarComSenha} disabled={entrando || bloqueado} style={{ marginTop: 10 }}>{entrando ? t.entrando : t.entrar}</button>
            <div style={{ textAlign: "center", marginTop: 2 }}><button type="button" data-testid="conta-salva-esqueci" className="inova-cs-link" onClick={esqueci}>{t.esqueci}</button></div>
          </div>
        )}
        {erro && <div data-testid="conta-salva-erro" role="alert" style={{ background: "rgba(255,120,100,.14)", color: "#FFB4A6", borderRadius: 12, padding: "10px 12px", fontSize: 13, fontWeight: 600, marginBottom: 12 }}>{erro}</div>}
        {info && <div data-testid="conta-salva-info" role="status" style={{ background: "rgba(139,47,245,.18)", color: "#DCC9FF", borderRadius: 12, padding: "10px 12px", fontSize: 13, fontWeight: 600, marginBottom: 12 }}>{info}</div>}

        {!senhaAberta && (
          <button type="button" data-testid="conta-salva-acessar" className="inova-cs-btn" onClick={() => iniciar(null)} disabled={lendo || entrando || bloqueado}>
            {faceAtivo && <IconeFaceId size={22} />}{lendo ? t.lendo : t.acessar}
          </button>
        )}
        <div style={{ textAlign: "center", marginTop: 6 }}>
          <a data-testid="conta-salva-ajuda" className="inova-cs-link" href={LINK_AJUDA} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none", display: "inline-block" }}>{t.ajuda}</a>
        </div>
        <div data-testid="conta-salva-versao" style={{ textAlign: "center", fontSize: 10.5, color: "#7D7298", marginTop: 2 }}>v{APP_VERSAO}</div>
      </div>
    </div>
  );
}
