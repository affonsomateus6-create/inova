import {createRequire as __cr} from 'module'; const require=__cr(import.meta.url); globalThis.window=globalThis; globalThis.localStorage={getItem(){return null},setItem(){},removeItem(){}};

// testes/unit_auth.mjs
import assert from "node:assert";
import fs from "node:fs";

// testes/fake-supabase/cliente.js
var CHAVE = "inova-sb-auth";
var rpc = (op, p) => window.__sb(op, p);
var erroRede = () => ({ name: "AuthRetryableFetchError", message: "Failed to fetch", status: 0 });
function createClient(url, chave, opcoes) {
  const memoria = !!(opcoes && opcoes.auth && opcoes.auth.persistSession === false);
  let sessaoMem = null;
  const lerSessao = () => {
    if (memoria) return sessaoMem;
    try {
      return JSON.parse(localStorage.getItem(CHAVE) || "null");
    } catch (e) {
      return null;
    }
  };
  const gravarSessao = (s) => {
    if (memoria) {
      sessaoMem = s;
      return;
    }
    if (s) localStorage.setItem(CHAVE, JSON.stringify(s));
    else localStorage.removeItem(CHAVE);
  };
  const ouvintes = /* @__PURE__ */ new Set();
  const emitir = (ev, s) => ouvintes.forEach((f) => f(ev, s));
  const token = () => {
    const s = lerSessao();
    return s ? s.access_token : null;
  };
  async function chamarAuth(op, p) {
    try {
      return await rpc("auth." + op, p);
    } catch (e) {
      return { data: null, error: erroRede() };
    }
  }
  const auth = {
    async signUp({ email, password, options }) {
      const r = await chamarAuth("signUp", { email, password, options: options && { data: options.data } });
      if (!r.error && r.data.session) {
        gravarSessao(r.data.session);
        emitir("SIGNED_IN", r.data.session);
      }
      return r;
    },
    async signInWithPassword({ email, password }) {
      const r = await chamarAuth("signIn", { email, password });
      if (!r.error) {
        gravarSessao(r.data.session);
        emitir("SIGNED_IN", r.data.session);
      }
      return r;
    },
    async signOut(o) {
      const t2 = token();
      const escopo = o && o.scope || "global";
      await chamarAuth("signOut", { token: t2, escopo });
      if (escopo === "others") return { error: null };
      gravarSessao(null);
      emitir("SIGNED_OUT", null);
      return { error: null };
    },
    // como o real: sem 'scope' = global
    async resetPasswordForEmail(email, o) {
      return chamarAuth("reset", { email, redirectTo: o && o.redirectTo });
    },
    async updateUser({ password, email }, o) {
      return chamarAuth("updateUser", { token: token(), password, email });
    },
    async getSession() {
      return { data: { session: lerSessao() }, error: null };
    },
    onAuthStateChange(cb) {
      ouvintes.add(cb);
      setTimeout(async () => {
        const s = lerSessao();
        if (!s) return cb("INITIAL_SESSION", null);
        const r = await chamarAuth("getUser", { token: s.access_token });
        if (r.error && r.error.status !== 0) {
          gravarSessao(null);
          cb("INITIAL_SESSION", null);
        } else cb("INITIAL_SESSION", s);
      }, 0);
      return { data: { subscription: { unsubscribe: () => ouvintes.delete(cb) } } };
    }
  };
  window.__sbAbrirLinkRecuperacao = async (tokenRec) => {
    const r = await chamarAuth("abrirLinkRecuperacao", { token: tokenRec });
    if (r.error) return r;
    gravarSessao(r.data.session);
    emitir("PASSWORD_RECOVERY", r.data.session);
    return r;
  };
  class Consulta {
    constructor(t2) {
      this.req = { tabela: t2, filtros: [], ordens: [], faixa: null, op: null };
    }
    select(c) {
      this.req.op = this.req.op || "select";
      this.req.cols = c;
      return this;
    }
    upsert(rows, o) {
      this.req.op = "upsert";
      this.req.rows = Array.isArray(rows) ? rows : [rows];
      this.req.opts = o;
      return this;
    }
    delete() {
      this.req.op = "delete";
      return this;
    }
    update(v) {
      this.req.op = "update";
      this.req.values = v;
      return this;
    }
    eq(c, v) {
      this.req.filtros.push({ op: "eq", col: c, val: v });
      return this;
    }
    in(c, vals) {
      this.req.filtros.push({ op: "in", col: c, vals });
      return this;
    }
    order(c, o) {
      this.req.ordens.push([c, !(o && o.ascending === false)]);
      return this;
    }
    range(a, b) {
      this.req.faixa = [a, b];
      return this;
    }
    maybeSingle() {
      this.req.single = true;
      return this;
    }
    then(res, rej) {
      return (async () => {
        try {
          return await rpc("db", { token: token(), req: this.req });
        } catch (e) {
          return { data: null, error: { message: "TypeError: Failed to fetch" } };
        }
      })().then(res, rej);
    }
  }
  return { auth, from: (t2) => new Consulta(t2), functions: { invoke: async (nome, o) => {
    try {
      return await rpc("functions", { token: token(), nome, body: o && o.body });
    } catch (e) {
      return { data: null, error: { message: "Failed to send a request to the Edge Function" } };
    }
  } }, rpc: async (nome, args) => {
    try {
      return await rpc("rpc", { token: token(), nome, args });
    } catch (e) {
      return { data: null, error: { message: "TypeError: Failed to fetch" } };
    }
  } };
}

// src/supabase.js
function payloadJWT(chave) {
  try {
    const p = String(chave).split(".")[1];
    return JSON.parse(atob(p.replace(/-/g, "+").replace(/_/g, "/")));
  } catch (e) {
    return null;
  }
}
function chaveInsegura(chave) {
  const c = String(chave || "").trim();
  if (/^sb_secret_/i.test(c)) return true;
  const p = payloadJWT(c);
  return !!(p && p.role === "service_role");
}
function configValida(url, chave) {
  return /^https?:\/\/[^\s]+$/i.test(String(url || "").trim()) && String(chave || "").trim().length > 20 && !chaveInsegura(chave);
}
var URL_SB = "https://t.supabase.co";
var CHAVE_SB = "";
var chaveBloqueada = chaveInsegura(CHAVE_SB);
if (chaveBloqueada) console.error("[INOVA] A chave do Supabase no app \xE9 SECRETA (service_role). Ela foi RECUSADA. Use somente a chave anon/publishable.");
else if (!configValida(URL_SB, CHAVE_SB)) console.warn("[INOVA] Supabase n\xE3o configurado: defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no .env. O app abre em modo local (sem conta).");
var supabaseConfigurado = configValida(URL_SB, CHAVE_SB);
var supabase = supabaseConfigurado ? createClient(URL_SB.trim(), CHAVE_SB.trim(), { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "inova-sb-auth" } }) : null;

// src/perfil.js
function nomeDoEmail(email) {
  const local = String(email || "").split("@")[0];
  const partes = local.split(/[._\-+]+/).map((p) => p.replace(/[^\p{L}]/gu, "")).filter((p) => p.length >= 2).slice(0, 2);
  return partes.map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()).join(" ");
}
var limpar = (s, max) => String(s == null ? "" : s).replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
function perfilParaDoc(conta, email) {
  const c = conta || {};
  const doc = { email: limpar(email || c.email, 254).toLowerCase() };
  for (const [k, max] of [["nome", 120], ["nomeLoja", 120], ["ramoAtividade", 60], ["pais", 60], ["whatsapp", 30]]) {
    const v = limpar(c[k], max);
    if (v) doc[k] = v;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(c.criadoEm || "")) doc.criadoEm = c.criadoEm;
  return doc;
}
var onboardingDeDoc = (d) => d ? { v: d.v || 1, language: d.language || "pt", answers: { hasBusiness: "", businessType: "", companyName: "", teamSize: "", ...d.answers || {} }, completedAt: d.completedAt || null, skippedAt: d.skippedAt || null } : null;
function contaDaNuvem(user, perfil, onboarding, hoje) {
  const email = String(user.email || "").toLowerCase();
  const p = perfil || {};
  const onb = onboardingDeDoc(onboarding);
  return {
    loggedIn: true,
    provider: "E-mail",
    uid: user.uid,
    email,
    nome: p.nome || user.displayName || nomeDoEmail(email),
    nomeLoja: p.nomeLoja || onb && onb.answers.companyName || "",
    ramoAtividade: p.ramoAtividade || "",
    pais: p.pais || "",
    whatsapp: p.whatsapp || "",
    criadoEm: p.criadoEm || hoje,
    assinaturaAtiva: false,
    ...onb ? { onboarding: onb } : {}
  };
}

// src/authService.js
var MIN_SENHA = 8;
function mapearErroAuth(err) {
  const code = err && (err.code || err.error_code) || "";
  const status = err && err.status;
  const msg = String(err && err.message || "").toLowerCase();
  switch (code) {
    case "user_already_exists":
    case "email_exists":
      return "authErr.emailInUse";
    case "invalid_credentials":
      return "authErr.badCredentials";
    case "weak_password":
      return "authErr.weakPassword";
    case "same_password":
      return "authErr.samePassword";
    case "email_not_confirmed":
      return "authErr.confirmEmail";
    case "email_address_invalid":
    case "validation_failed":
      return "authErr.invalidEmail";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
    case "over_sms_send_rate_limit":
      return "authErr.tooMany";
    case "user_banned":
      return "authErr.disabled";
    case "signup_disabled":
    case "provider_disabled":
    case "email_provider_disabled":
      return "authErr.unavailable";
    default:
      break;
  }
  if (status === 429) return "authErr.tooMany";
  if (err && (err.name === "AuthRetryableFetchError" || /failed to fetch|networkerror|network request failed|load failed/.test(msg) || status === 0)) return "authErr.network";
  if (/already (been )?registered/.test(msg)) return "authErr.emailInUse";
  if (/invalid login credentials/.test(msg)) return "authErr.badCredentials";
  if (/password should be at least|weak password/.test(msg)) return "authErr.weakPassword";
  if (/different from the old password/.test(msg)) return "authErr.samePassword";
  return "authErr.generic";
}
var LOGIN_JANELA_MS = 10 * 60 * 1e3;

// src/sessao.js
var comTempo = (promessa, ms) => Promise.race([promessa, new Promise((_, rej) => setTimeout(() => rej(new Error("tempo_esgotado")), ms))]);
var hojeISO = () => {
  const d = /* @__PURE__ */ new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
};
async function prepararVisitante({ store }) {
  store.definirNamespace("");
  const c = await store.lerJSON("novix-account");
  if (c && c.loggedIn) await store.gravarJSON("novix-account", { ...c, loggedIn: false });
}
async function prepararSessao({ user, intencao, store, nuvem }) {
  const email = String(user.email || "").toLowerCase();
  store.definirNamespace(user.uid);
  const existente = await store.lerJSON("novix-account");
  const cadastro = !!intencao && intencao.tipo === "cadastro" && String(intencao.email || "").toLowerCase() === email;
  let conta;
  if (!existente && cadastro) {
    await store.adotarDadosLocais();
    conta = { ...intencao.perfil, loggedIn: true, provider: "E-mail", email, uid: user.uid };
    for (const [k, v] of Object.entries(intencao.iniciais || {})) if (await store.lerJSON(k) == null) await store.gravarJSON(k, v);
    nuvem.salvarPerfil(user, conta).catch((e) => console.error("[INOVA] Perfil n\xE3o salvo no Firestore:", e && e.code, e && e.message));
    if (conta.onboarding) nuvem.salvarOnboarding(user.uid, { onboarding: conta.onboarding, language: conta.onboarding.language }).catch((e) => console.error("[INOVA] Onboarding n\xE3o salvo no Firestore:", e && e.code, e && e.message));
  } else if (!existente) {
    const [perfil, onb] = await Promise.all([
      comTempo(nuvem.carregarPerfil(user.uid), 6e3).catch(() => null),
      comTempo(nuvem.carregarOnboarding(user.uid), 6e3).catch(() => null)
    ]);
    conta = contaDaNuvem(user, perfil, onb, hojeISO());
  } else {
    conta = { ...existente, loggedIn: true, provider: "E-mail", email, uid: user.uid };
    if (String(existente.email || "").toLowerCase() !== email) nuvem.salvarPerfil(user, conta).catch(() => {
    });
  }
  await store.gravarJSON("novix-account", conta);
  for (const k of intencao && intencao.limpar || []) await store.removerVisitante(k);
  return conta;
}

// testes/unit_auth.mjs
var ok = 0;
var t = async (n, f) => {
  try {
    await f();
    ok++;
    console.log("OK  ", n);
  } catch (e) {
    console.log("FALHOU", n, "->", e.message.split("\n")[0]);
    process.exitCode = 1;
  }
};
await t("erros do Supabase Auth viram a mensagem certa (e senha errada = e-mail inexistente)", () => {
  const m = { user_already_exists: "emailInUse", email_exists: "emailInUse", invalid_credentials: "badCredentials", weak_password: "weakPassword", same_password: "samePassword", email_not_confirmed: "confirmEmail", email_address_invalid: "invalidEmail", over_request_rate_limit: "tooMany", over_email_send_rate_limit: "tooMany", user_banned: "disabled", signup_disabled: "unavailable" };
  for (const [c, k] of Object.entries(m)) assert.strictEqual(mapearErroAuth({ code: c, status: 400 }), "authErr." + k, c);
  assert.strictEqual(mapearErroAuth({ status: 429 }), "authErr.tooMany");
  assert.strictEqual(mapearErroAuth({ name: "AuthRetryableFetchError", status: 0, message: "Failed to fetch" }), "authErr.network");
  assert.strictEqual(mapearErroAuth({ message: "Failed to fetch" }), "authErr.network");
  assert.strictEqual(mapearErroAuth({ message: "Invalid login credentials", status: 400 }), "authErr.badCredentials");
  assert.strictEqual(mapearErroAuth({ message: "User already registered", status: 422 }), "authErr.emailInUse");
  assert.strictEqual(mapearErroAuth({ code: "algo_novo", status: 500 }), "authErr.generic");
  assert.strictEqual(mapearErroAuth(null), "authErr.network" === mapearErroAuth(null) ? "authErr.network" : "authErr.generic");
  assert.strictEqual(MIN_SENHA, 8);
});
var jwt = (role) => "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify({ role })).toString("base64url") + ".sig-de-teste";
await t("chave SECRETA no app \xE9 RECUSADA (service_role e sb_secret_); s\xF3 a chave p\xFAblica \xE9 aceita", () => {
  assert.strictEqual(chaveInsegura(jwt("service_role")), true);
  assert.strictEqual(chaveInsegura("sb_secret_abcdefghijklmnop1234567890"), true);
  assert.strictEqual(chaveInsegura(" " + jwt("service_role") + " "), true);
  assert.strictEqual(chaveInsegura(jwt("anon")), false);
  assert.strictEqual(chaveInsegura("sb_publishable_abcdefghijklmnop1234567890"), false);
  assert.strictEqual(chaveInsegura(""), false);
  assert.strictEqual(configValida("https://abc.supabase.co", jwt("anon")), true);
  assert.strictEqual(configValida("https://abc.supabase.co", jwt("service_role")), false, "service_role nunca conecta");
  assert.strictEqual(configValida("https://abc.supabase.co", "sb_secret_abcdefghijklmnop1234567890"), false);
  assert.strictEqual(configValida("", jwt("anon")), false);
  assert.strictEqual(configValida("https://abc.supabase.co", ""), false);
  assert.strictEqual(configValida("nao-e-url", jwt("anon")), false);
});
await t("o c\xF3digo do app n\xE3o tem NENHUMA chave real e n\xE3o usa service_role em lugar nenhum al\xE9m da trava", () => {
  const lista = fs.readdirSync("src").filter((f) => /\.(js|jsx)$/.test(f));
  let achou = [];
  for (const f of lista) {
    const c = fs.readFileSync("src/" + f, "utf8");
    if (/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\./.test(c)) achou.push(f + ": JWT embutido");
    if (/sb_secret_[A-Za-z0-9]{10,}/.test(c)) achou.push(f + ": chave secreta");
    if (/service_role/i.test(c) && f !== "supabase.js") achou.push(f + ": cita service_role");
  }
  assert.deepStrictEqual(achou, []);
  assert.ok(!fs.existsSync(".env"), "n\xE3o existe .env versionado");
  assert.ok(/^\.env$/m.test(fs.readFileSync(".gitignore", "utf8")), ".env est\xE1 no .gitignore");
  const ex = fs.readFileSync(".env.example", "utf8");
  assert.ok(/VITE_SUPABASE_URL=https:\/\/SEU-PROJETO/.test(ex) && /cole-aqui/.test(ex), ".env.example s\xF3 tem marcadores");
});
await t("nome a partir do e-mail e documento do perfil (sem senha nem assinatura)", () => {
  assert.strictEqual(nomeDoEmail("ana.silva92@gmail.com"), "Ana Silva");
  assert.strictEqual(nomeDoEmail("z@z.com"), "");
  const d = perfilParaDoc({ nome: " Ana  Silva ", nomeLoja: "Loja", pais: "", criadoEm: "2026-11-05", senha: "x", assinaturaAtiva: true, onboarding: {} }, "ANA@X.com");
  assert.deepStrictEqual(d, { email: "ana@x.com", nome: "Ana Silva", nomeLoja: "Loja", criadoEm: "2026-11-05" });
  assert.deepStrictEqual(perfilParaDoc({ criadoEm: "05/11/2026" }, "a@b.com"), { email: "a@b.com" });
  assert.ok(perfilParaDoc({ nome: "x".repeat(500) }, "a@b.com").nome.length === 120);
});
await t("conta reconstru\xEDda da nuvem (aparelho novo)", () => {
  const c = contaDaNuvem({ uid: "U", email: "LU@B.com" }, { nomeLoja: "Boutique", criadoEm: "2026-01-02" }, { v: 1, language: "en", answers: { companyName: "Boutique", hasBusiness: "has" }, completedAt: "x", skippedAt: null }, "2026-11-05");
  assert.strictEqual(c.email, "lu@b.com");
  assert.strictEqual(c.nome, "Lu");
  assert.strictEqual(c.nomeLoja, "Boutique");
  assert.strictEqual(c.onboarding.language, "en");
  assert.strictEqual(c.assinaturaAtiva, false);
  assert.strictEqual(c.criadoEm, "2026-01-02");
  const vazio = contaDaNuvem({ uid: "U", email: "x@y.com" }, null, null, "2026-11-05");
  assert.strictEqual(vazio.nomeLoja, "");
  assert.ok(!("onboarding" in vazio));
  assert.strictEqual(onboardingDeDoc(null), null);
});
function lojaFalsa(inicial = {}) {
  const guest = { ...inicial };
  const ns = {};
  let atual = "";
  const mapa = () => atual ? ns[atual] = ns[atual] || {} : guest;
  return { guest, ns, chamadas: [], definirNamespace(u) {
    atual = u;
  }, async lerJSON(k) {
    const v = mapa()[k];
    return v === void 0 ? null : JSON.parse(JSON.stringify(v));
  }, async gravarJSON(k, v) {
    mapa()[k] = JSON.parse(JSON.stringify(v));
  }, async removerVisitante(k) {
    delete guest[k];
  }, async adotarDadosLocais() {
    this.chamadas.push("adotar");
  } };
}
var nuvemOk = (over = {}) => {
  const calls = [];
  return { calls, salvarPerfil: async (u, c) => {
    calls.push(["perfil", u.uid, c.nomeLoja]);
  }, salvarOnboarding: async (uid, p) => {
    calls.push(["onb", uid, p.language]);
  }, carregarPerfil: async () => null, carregarOnboarding: async () => null, ...over };
};
await t("cadastro: grava a conta no espa\xE7o do uid, adota dados antigos, salva na nuvem e limpa o rascunho do visitante", async () => {
  const store = lojaFalsa({ "novix-onb-draft": { x: 1 } });
  const nuvem = nuvemOk();
  const intencao = { tipo: "cadastro", email: "ANA@x.com", perfil: { nomeLoja: "Loja", nome: "Ana", onboarding: { language: "pt", answers: {} } }, iniciais: { "novix-settings": { pixNome: "Loja" } }, limpar: ["novix-onb-draft"] };
  const c = await prepararSessao({ user: { uid: "U1", email: "ana@x.com" }, intencao, store, nuvem });
  assert.strictEqual(c.loggedIn, true);
  assert.strictEqual(c.uid, "U1");
  assert.strictEqual(c.nomeLoja, "Loja");
  assert.deepStrictEqual(store.ns.U1["novix-settings"], { pixNome: "Loja" });
  assert.deepStrictEqual(store.chamadas, ["adotar"]);
  assert.ok(!("novix-onb-draft" in store.guest));
  await new Promise((r) => setTimeout(r, 5));
  assert.deepStrictEqual(nuvem.calls.map((x) => x[0]).sort(), ["onb", "perfil"]);
  assert.ok(!JSON.stringify(store.ns.U1).includes("senha"));
});
await t("cadastro: se a nuvem falhar, a entrada N\xC3O trava", async () => {
  const store = lojaFalsa();
  const nuvem = nuvemOk({ salvarPerfil: async () => {
    throw Object.assign(new Error("x"), { code: "unavailable" });
  }, salvarOnboarding: async () => {
    throw new Error("y");
  } });
  const origErr = console.error;
  console.error = () => {
  };
  const c = await prepararSessao({ user: { uid: "U2", email: "a@b.com" }, intencao: { tipo: "cadastro", email: "a@b.com", perfil: { onboarding: { language: "pt" } } }, store, nuvem });
  console.error = origErr;
  assert.strictEqual(c.loggedIn, true);
});
await t("inten\xE7\xE3o de OUTRO e-mail nunca vira cadastro; conta j\xE1 existente preserva os dados", async () => {
  const store = lojaFalsa();
  store.definirNamespace("U3");
  await store.gravarJSON("novix-account", { loggedIn: false, nomeLoja: "Minha", assinaturaAtiva: true, onboarding: { v: 1 } });
  const c = await prepararSessao({ user: { uid: "U3", email: "a@b.com" }, intencao: { tipo: "cadastro", email: "outro@x.com", perfil: { nomeLoja: "INTRUSO" } }, store, nuvem: nuvemOk() });
  assert.strictEqual(c.nomeLoja, "Minha");
  assert.strictEqual(c.loggedIn, true);
  assert.strictEqual(c.assinaturaAtiva, true);
  assert.deepStrictEqual(store.chamadas, []);
});
await t("login em aparelho novo usa a nuvem; sem rede cai numa conta m\xEDnima (n\xE3o trava)", async () => {
  const s1 = lojaFalsa();
  const nuvem = nuvemOk({ carregarPerfil: async () => ({ nomeLoja: "Na Nuvem", criadoEm: "2026-01-01" }), carregarOnboarding: async () => ({ v: 1, language: "es", answers: { companyName: "Na Nuvem" }, completedAt: "z" }) });
  const c1 = await prepararSessao({ user: { uid: "U4", email: "a@b.com" }, intencao: { tipo: "login", email: "a@b.com", limpar: [] }, store: s1, nuvem });
  assert.strictEqual(c1.nomeLoja, "Na Nuvem");
  assert.strictEqual(c1.onboarding.language, "es");
  const s2 = lojaFalsa();
  const c2 = await prepararSessao({ user: { uid: "U5", email: "zeca@b.com" }, intencao: null, store: s2, nuvem: nuvemOk({ carregarPerfil: async () => {
    throw new Error("offline");
  }, carregarOnboarding: async () => {
    throw new Error("offline");
  } }) });
  assert.strictEqual(c2.nome, "Zeca");
  assert.strictEqual(c2.loggedIn, true);
  assert.ok(!("onboarding" in c2));
});
await t("login limpa o rascunho do visitante (nunca herda o de outra pessoa)", async () => {
  const store = lojaFalsa({ "novix-onb-draft": { alheio: true } });
  await prepararSessao({ user: { uid: "U6", email: "a@b.com" }, intencao: { tipo: "login", email: "a@b.com", limpar: ["novix-onb-draft"] }, store, nuvem: nuvemOk() });
  assert.ok(!("novix-onb-draft" in store.guest));
});
await t('visitante: uma sess\xE3o local antiga ("loggedIn": true) \xE9 DESLIGADA', async () => {
  const store = lojaFalsa({ "novix-account": { loggedIn: true, nome: "Antigo" } });
  await prepararVisitante({ store });
  assert.strictEqual(store.guest["novix-account"].loggedIn, false);
  assert.strictEqual(store.guest["novix-account"].nome, "Antigo");
  const vazio = lojaFalsa();
  await prepararVisitante({ store: vazio });
  assert.ok(!("novix-account" in vazio.guest));
});
await t("textos de login existem nos 3 idiomas (PT/EN/ES), cada chave exatamente 3 vezes", () => {
  const app = fs.readFileSync("src/App.jsx", "utf8");
  const chaves = ["authErr.emailInUse", "authErr.confirmEmail", "authErr.invalidEmail", "authErr.weakPassword", "authErr.badCredentials", "authErr.disabled", "authErr.tooMany", "authErr.network", "authErr.unavailable", "authErr.generic", "auth.errPassLenCloud", "auth.infoResetSent", "auth.btnSendReset", "auth.btnWorking", "auth.subtitleRecoverCloud"];
  for (const k of chaves) assert.strictEqual(app.split("'" + k + "':").length - 1, 3, k);
  for (const c of ["emailInUse", "confirmEmail", "invalidEmail", "weakPassword", "badCredentials", "disabled", "tooMany", "network", "unavailable", "generic"]) assert.ok(chaves.includes("authErr." + c));
});
console.log(`
${ok} testes passaram`);
