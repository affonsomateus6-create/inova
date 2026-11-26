import { cadastrar, entrar, recuperarSenha, sair, MIN_SENHA, trocarSenhaConta, trocarEmailConta, sairDeTodosAparelhos, salvarMeuPerfil, excluirMinhaConta } from "./authService";
import { dados } from "./dadosAtivo";
import { origemAtual } from "./origem";

// "Intenção": o que o app queria fazer quando chamou o login/cadastro. É registrada ANTES de falar com o
// Supabase, porque o aviso de "usuário entrou" pode chegar antes da resposta da chamada.
let intencao = null;
const VALIDADE_MS = 5 * 60 * 1000;
export function pegarIntencao(user) {
  const i = intencao;
  if (!i || Date.now() - i.em > VALIDADE_MS || String(i.email).toLowerCase() !== String(user.email || "").toLowerCase()) return null;
  return i;
}
export function limparIntencao() { intencao = null; }
// A pessoa pode demorar na tela do teste grátis: renova o prazo da intenção de cadastro para o perfil e as respostas iniciais não se perderem.
export function renovarIntencao() { if (intencao) intencao.em = Date.now(); }
export const temIntencao = () => !!intencao;

// window.NOVIX_AUTH é o que o app (novix.jsx) enxerga. Sem ele o app usa a conta local simulada (preview).
export function instalarAuthBridge() {
  window.NOVIX_AUTH = {
    ativo: true,
    minSenha: MIN_SENHA,
    async signUp({ email, senha, perfil, iniciais, limpar, idioma }) {
      intencao = { tipo: "cadastro", email: String(email).trim(), perfil, iniciais: iniciais || {}, limpar: limpar || [], em: Date.now() };
      const r = await cadastrar({ nome: perfil && perfil.nome, email, senha, idioma, telefone: perfil && perfil.whatsapp, origem: origemAtual() });
      if (!r.ok) intencao = null;
      return r.ok ? { ok: true } : { ok: false, errorKey: r.errorKey };
    },
    async signIn({ email, senha, limpar, idioma }) {
      intencao = { tipo: "login", email: String(email).trim(), limpar: limpar || [], em: Date.now() };
      const r = await entrar({ email, senha, idioma });
      if (!r.ok) intencao = null;
      return r.ok ? { ok: true } : { ok: false, errorKey: r.errorKey };
    },
    async resetPassword({ email, idioma }) {
      const r = await recuperarSenha({ email, idioma });
      return r.ok ? { ok: true } : { ok: false, errorKey: r.errorKey };
    },
    // Minha conta (pessoa logada). Trocar senha e e-mail pedem a senha atual.
    async changePassword({ atual, nova }) { return trocarSenhaConta({ atual, nova }); },
    async changeEmail({ novoEmail, atual }) { return trocarEmailConta({ novoEmail, atual }); },
    async saveProfile(conta) { return salvarMeuPerfil(conta); },
    // Excluir a conta: o banco apaga tudo em cascata; aqui só some a cópia local (não há mais para onde subir).
    async deleteAccount({ senha }) { const r = await excluirMinhaConta({ senha }); if (r.ok) { limparIntencao(); if (dados) await dados.descartarLocal().catch(() => {}); await sair(); } return r; },
    async signOutAll() { limparIntencao(); const r = await sairDeTodosAparelhos(); if (r.ok && dados) await dados.sairComSeguranca().catch(() => {}); return r; },
    // Sair: primeiro sobe o que ainda não subiu e apaga a cópia local da conta (se não der para subir, a cópia FICA e sobe no próximo login).
    async signOut() { limparIntencao(); if (dados) await dados.sairComSeguranca().catch(() => {}); await sair(); },
  };
}
