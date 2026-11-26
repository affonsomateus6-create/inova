import { auth, db, functions } from "./firebase";
import { doc, collection, onSnapshot } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";

// window.NOVIX_PLANOS é o que o app (novix.jsx) enxerga. O app SÓ LÊ o plano (Firestore, somente leitura pelas regras)
// e PEDE ações às Cloud Functions. Nada aqui decide plano, preço ou status: isso é do servidor.
// Sem esta ponte (preview/modo local) o app roda sem cobrança.
function codigoDoErro(e) {
  const tipo = String((e && e.code) || "").replace("functions/", "");
  if (tipo === "unavailable" || tipo === "deadline-exceeded") return "rede";
  return (e && e.message && /^[a-z0-9_]+$/.test(e.message) ? e.message : tipo) || "erro_interno";
}
const chamar = (nome) => async (dados) => {
  try { const r = await httpsCallable(functions, nome)(dados || {}); return { ok: true, dados: r.data }; }
  catch (e) { return { ok: false, erro: codigoDoErro(e), detalhes: e && e.details }; }
};

export function instalarPlanosBridge() {
  window.NOVIX_PLANOS = {
    ativo: true,
    // Assina as 3 fontes do plano e avisa o app a cada mudança. Devolve a função de parar.
    observar(cb) {
      const user = auth.currentUser;
      const est = { assinatura: null, planos: null, config: null, admin: false };
      const chegou = { a: false, p: false, c: false }, erros = { a: null, p: null, c: null };
      let vivo = true;
      const emitir = () => { if (!vivo) return; const erro = erros.a || erros.p || erros.c; cb({ ...est, carregando: !erro && !(chegou.a && chegou.p && chegou.c), erro }); };
      if (!user) { cb({ ...est, carregando: false, erro: "sem_login" }); return () => {}; }
      const falha = (k) => (e) => { chegou[k] = true; erros[k] = e && e.code === "permission-denied" ? "permissao" : "rede"; emitir(); };
      const ok = (k, aplicar) => (snap) => { aplicar(snap); chegou[k] = true; erros[k] = null; emitir(); };
      const paradores = [
        onSnapshot(doc(db, "assinaturas", user.uid), ok("a", (s) => { est.assinatura = s.exists() ? s.data() : null; }), falha("a")),
        onSnapshot(collection(db, "planos"), ok("p", (s) => { est.planos = s.docs.map((d) => d.data()); }), falha("p")),
        onSnapshot(doc(db, "config", "geral"), ok("c", (s) => { est.config = s.exists() ? s.data() : null; }), falha("c")),
      ];
      // O selo de administrador vem NO TOKEN de login (definido só pelo servidor). A tela admin é só conforto: as funções conferem de novo.
      user.getIdTokenResult(true).then((r) => { est.admin = r.claims.admin === true; emitir(); }).catch(() => {});
      return () => { vivo = false; paradores.forEach((p) => p()); };
    },
    criarCheckout: chamar("criarCheckoutPlano"),
    cancelar: chamar("cancelarMinhaAssinatura"),
    admin: {
      assinaturas: chamar("adminListarAssinaturas"), historico: chamar("adminHistoricoCliente"), planos: chamar("adminListarPlanos"),
      salvarPlano: chamar("adminSalvarPlano"), salvarConfig: chamar("adminSalvarConfig"), alertas: chamar("adminAlertas"),
      vincular: chamar("adminVincularCompra"), resolverAlerta: chamar("adminResolverAlerta"),
    },
  };
}
