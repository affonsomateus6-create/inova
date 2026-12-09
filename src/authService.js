import { supabase, urlDoApp, criarClienteDescartavel } from "./supabase";
import { salvarPerfil } from "./perfilService";
import { marcarLoginFresco } from "./biometria";

// O app exige 8 caracteres ao CRIAR ou TROCAR a senha. Para o servidor fazer o mesmo, ajuste "Minimum password length" no painel do Supabase (Authentication > Sign In / Providers > Email).
export const MIN_SENHA = 8;

// Erro do Supabase Auth -> chave de texto do app (traduzida em PT/EN/ES).
// "E-mail não existe" e "senha errada" viram a MESMA mensagem de propósito: ninguém descobre quais e-mails têm conta.
export function mapearErroAuth(err) {
  const code = (err && (err.code || err.error_code)) || "";
  const status = err && err.status;
  const msg = String((err && err.message) || "").toLowerCase();
  switch (code) {
    case "user_already_exists": case "email_exists": return "authErr.emailInUse";
    case "invalid_credentials": return "authErr.badCredentials";
    case "weak_password": return "authErr.weakPassword";
    case "same_password": return "authErr.samePassword";
    case "email_not_confirmed": return "authErr.confirmEmail";
    case "email_address_invalid": case "validation_failed": return "authErr.invalidEmail";
    case "over_request_rate_limit": case "over_email_send_rate_limit": case "over_sms_send_rate_limit": return "authErr.tooMany";
    case "user_banned": return "authErr.disabled";
    case "signup_disabled": case "provider_disabled": case "email_provider_disabled": return "authErr.unavailable";
    default: break;
  }
  if (status === 429) return "authErr.tooMany";
  if (err && (err.name === "AuthRetryableFetchError" || /failed to fetch|networkerror|network request failed|load failed/.test(msg) || status === 0)) return "authErr.network";
  if (/already (been )?registered/.test(msg)) return "authErr.emailInUse";
  if (/invalid login credentials/.test(msg)) return "authErr.badCredentials";
  if (/password should be at least|weak password/.test(msg)) return "authErr.weakPassword";
  if (/different from the old password/.test(msg)) return "authErr.samePassword";
  return "authErr.generic";
}
const falha = (e) => { if (mapearErroAuth(e) === "authErr.generic") console.error("[INOVA] Erro de autenticação:", e && (e.code || e.status), e && e.message); return { ok: false, errorKey: mapearErroAuth(e), code: e && e.code }; };
export const usuarioDe = (u) => ({ uid: u.id, email: u.email || "", displayName: (u.user_metadata && u.user_metadata.nome) || "" });

export async function cadastrar({ nome, email, senha, idioma, telefone, origem }) {
  try {
    const { data, error } = await supabase.auth.signUp({ email: String(email).trim(), password: senha, options: { data: { nome: String(nome || "").trim(), idioma: idioma || "pt", telefone: String(telefone || "").replace(/\D/g, "").slice(0, 15), origem: origem || "site" }, emailRedirectTo: urlDoApp() } });
    if (error) return falha(error);
    // E-mail já cadastrado com "confirmar e-mail" ligado: o Supabase devolve um usuário "de mentira" sem identidades (anti-enumeração).
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) return { ok: false, errorKey: "authErr.emailInUse" };
    // "Confirmar e-mail" ligado: a conta foi criada, mas só entra depois de clicar no link do e-mail.
    if (!data.session) return { ok: false, errorKey: "authErr.confirmEmail", precisaConfirmar: true };
    marcarLoginFresco();   // cadastro novo = acabou de entrar: não pede Face ID em seguida
    return { ok: true, user: usuarioDe(data.user) };
  } catch (e) { return falha(e); }
}
// Pausa no aparelho depois de várias senhas erradas seguidas para o mesmo e-mail (conveniência contra "chute" de senha; a trava de verdade
// é a do servidor: limites do Supabase Auth + o hook de senha por conta, ver SEGURANCA.md).
export const LOGIN_MAX_FALHAS = 5;
export const LOGIN_JANELA_MS = 10 * 60 * 1000;
const chaveFalhas = (email) => "inova-login-falhas:" + String(email || "").trim().toLowerCase();
function lerFalhas(email, agora = Date.now()) {
  try { const a = JSON.parse(localStorage.getItem(chaveFalhas(email)) || "[]"); return (Array.isArray(a) ? a : []).filter((t) => typeof t === "number" && agora - t < LOGIN_JANELA_MS); } catch (e) { return []; }
}
function gravarFalhas(email, lista) { try { if (lista.length) localStorage.setItem(chaveFalhas(email), JSON.stringify(lista)); else localStorage.removeItem(chaveFalhas(email)); } catch (e) { /* sem armazenamento: segue sem a pausa local */ } }
export const entradaPausada = (email, agora = Date.now()) => lerFalhas(email, agora).length >= LOGIN_MAX_FALHAS;
export async function entrar({ email, senha }) {
  if (entradaPausada(email)) return { ok: false, errorKey: "authErr.tooMany" };
  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email: String(email).trim(), password: senha });
    if (error) {
      const r = falha(error);
      if (r.errorKey === "authErr.badCredentials") gravarFalhas(email, [...lerFalhas(email), Date.now()]);
      return r;
    }
    gravarFalhas(email, []);
    marcarLoginFresco();   // acabou de entrar com a senha: não pede Face ID em seguida
    return { ok: true, user: usuarioDe(data.user) };
  } catch (e) { return falha(e); }
}
// Entrar com Face ID / digital (passkey): o servidor conferiu a assinatura do aparelho e devolveu um token de uso único; aqui ele vira a sessão.
export async function entrarComTokenPasskey(tokenHash) {
  try {
    const { data, error } = await supabase.auth.verifyOtp({ token_hash: String(tokenHash || ""), type: "magiclink" });
    if (error || !data || !data.session) return falha(error || new Error("sem sessão"));
    return { ok: true, user: usuarioDe(data.session.user) };
  } catch (e) { return falha(e); }
}
// Resposta igual exista ou não a conta (não revela quais e-mails estão cadastrados). O e-mail leva a um link que volta ao app.
export async function recuperarSenha({ email }) {
  try { const { error } = await supabase.auth.resetPasswordForEmail(String(email).trim(), { redirectTo: urlDoApp() }); return error ? falha(error) : { ok: true }; } catch (e) { return falha(e); }
}
// Usado na tela "Criar nova senha" (aparece quando a pessoa chega pelo link do e-mail de recuperação).
export async function definirNovaSenha(senha) {
  if (String(senha || "").length < MIN_SENHA) return { ok: false, errorKey: "authErr.weakPassword" };
  try {
    const { error } = await supabase.auth.updateUser({ password: senha });
    if (error) return falha(error);
    await encerrarOutrasSessoes();   // quem tinha a conta aberta com a senha antiga (ou um ladrão de sessão) perde o acesso
    return { ok: true };
  } catch (e) { return falha(e); }
}
// Depois de trocar/recuperar a senha: derruba as sessões dos OUTROS aparelhos e mantém só esta. Falhar aqui não desfaz a troca.
async function encerrarOutrasSessoes() { try { await supabase.auth.signOut({ scope: "others" }); } catch (e) { /* a senha já foi trocada */ } }
// Sair só DESTE aparelho (o padrão do Supabase é sair de todos). Para todos: sairDeTodosAparelhos().
export async function sair() { await supabase.auth.signOut({ scope: "local" }); }
// Observa a sessão. NÃO se chama o banco dentro do próprio aviso do Supabase (pode travar): por isso o setTimeout.
export function observarSessao(callback) {
  const { data } = supabase.auth.onAuthStateChange((evento, sessao) => {
    setTimeout(() => callback(sessao && sessao.user ? usuarioDe(sessao.user) : null, evento), 0);
  });
  return () => data.subscription.unsubscribe();
}

// ---------------------------------------------------------------------------------------------------------
// MINHA CONTA (pessoa já logada): trocar a senha de login, trocar o e-mail, sair de todos os aparelhos, salvar o perfil.
// Trocar senha/e-mail exige a SENHA ATUAL (quem pegou o celular desbloqueado não consegue tomar a conta).
// ---------------------------------------------------------------------------------------------------------
async function emailDaSessao() {
  const { data } = await supabase.auth.getSession();
  const u = data && data.session && data.session.user;
  return u ? { email: u.email || "", user: usuarioDe(u) } : null;
}
async function conferirSenhaAtual(email, atual) {
  const v = criarClienteDescartavel(); if (!v) return { ok: false, errorKey: "authErr.unavailable" };
  const { error } = await v.auth.signInWithPassword({ email, password: String(atual || "") });
  if (error) { const k = mapearErroAuth(error); return { ok: false, errorKey: k === "authErr.badCredentials" ? "authErr.wrongCurrent" : k }; }
  return { ok: true };
}
export async function trocarSenhaConta({ atual, nova }) {
  if (!String(atual || "")) return { ok: false, errorKey: "authErr.wrongCurrent" };
  if (String(nova || "").length < MIN_SENHA) return { ok: false, errorKey: "authErr.weakPassword" };
  if (atual === nova) return { ok: false, errorKey: "authErr.samePassword" };
  try {
    const s = await emailDaSessao(); if (!s) return { ok: false, errorKey: "authErr.noSession" };
    const c = await conferirSenhaAtual(s.email, atual); if (!c.ok) return c;
    const { error } = await supabase.auth.updateUser({ password: nova });
    if (error) return falha(error);
    await encerrarOutrasSessoes();
    return { ok: true, outrasSessoesEncerradas: true };
  } catch (e) { return falha(e); }
}
// O e-mail só MUDA depois que a pessoa clica no link enviado ao endereço novo (o Supabase faz isso). Até lá o antigo continua valendo.
export async function trocarEmailConta({ novoEmail, atual }) {
  const novo = String(novoEmail || "").trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(novo)) return { ok: false, errorKey: "authErr.invalidEmail" };
  try {
    const s = await emailDaSessao(); if (!s) return { ok: false, errorKey: "authErr.noSession" };
    if (s.email.toLowerCase() === novo.toLowerCase()) return { ok: false, errorKey: "authErr.sameEmail" };
    const c = await conferirSenhaAtual(s.email, atual); if (!c.ok) return c;
    const { error } = await supabase.auth.updateUser({ email: novo }, { emailRedirectTo: urlDoApp() });
    return error ? falha(error) : { ok: true, precisaConfirmar: true };
  } catch (e) { return falha(e); }
}
// Encerra a sessão em TODOS os aparelhos (inclusive este).
export async function sairDeTodosAparelhos() {
  try { const { error } = await supabase.auth.signOut({ scope: "global" }); return error ? falha(error) : { ok: true }; } catch (e) { return falha(e); }
}
// Excluir a própria conta e os dados (LGPD, art. 18). Pede a senha; o banco recusa se houver assinatura em andamento (cancelar antes) e para administradores.
export async function excluirMinhaConta({ senha }) {
  if (!String(senha || "")) return { ok: false, errorKey: "authErr.wrongCurrent" };
  try {
    const s = await emailDaSessao(); if (!s) return { ok: false, errorKey: "authErr.noSession" };
    const c = await conferirSenhaAtual(s.email, senha); if (!c.ok) return c;
    const { data, error } = await supabase.rpc("inova_excluir_minha_conta");
    if (error) return falha(error);
    if (!data || data.ok !== true) return { ok: false, errorKey: data && data.erro === "assinatura_ativa" ? "authErr.deleteActiveSub" : data && data.erro === "administrador" ? "authErr.deleteAdmin" : "authErr.generic" };
    return { ok: true };   // quem chamou apaga a cópia local e encerra a sessão deste aparelho
  } catch (e) { return falha(e); }
}
export async function salvarMeuPerfil(conta) {
  try { const s = await emailDaSessao(); if (!s) return { ok: false, errorKey: "authErr.noSession" }; await salvarPerfil(s.user, conta); return { ok: true }; } catch (e) { return falha(e); }
}
