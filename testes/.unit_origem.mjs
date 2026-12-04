import {createRequire as __cr} from 'module'; const require=__cr(import.meta.url); globalThis.window=globalThis; globalThis.localStorage={getItem(){return null},setItem(){},removeItem(){}};

// testes/unit_origem_plano.mjs
import fs from "node:fs";
import path from "node:path";

// src/origem.js
var CHAVE_ORIGEM = "inova-origem";
function normalizarOrigem(v) {
  const s = String(v == null ? "" : v).trim().toLowerCase().slice(0, 40);
  if (!s) return null;
  if (/^(whats|whatsapp|wpp|zap|wa|x1)$/.test(s) || s.startsWith("whats")) return "whatsapp";
  if (/^(site|pagina|página|landing|lp|web)$/.test(s)) return "site";
  return "outro";
}
function origemDaUrl(search) {
  try {
    const p = new URLSearchParams(String(search || ""));
    for (const k of ["origem", "o", "utm_source", "src"]) {
      const v = normalizarOrigem(p.get(k));
      if (v) return v;
    }
  } catch (e) {
  }
  return null;
}
function querCadastro(search) {
  try {
    const p = new URLSearchParams(String(search || ""));
    return p.get("cadastro") === "1" || p.get("cadastro") === "true" || !!origemDaUrl(search);
  } catch (e) {
    return false;
  }
}
var guardado = (st) => {
  try {
    return normalizarOrigem((st || localStorage).getItem(CHAVE_ORIGEM));
  } catch (e) {
    return null;
  }
};
function registrarOrigem(search = typeof location !== "undefined" ? location.search : "", st) {
  const o = origemDaUrl(search);
  if (o) {
    try {
      (st || localStorage).setItem(CHAVE_ORIGEM, o);
    } catch (e) {
    }
  }
  return origemAtual(st, o);
}
function origemAtual(st, daUrl) {
  return daUrl || guardado(st) || "site";
}

// src/planoRecursos.js
var ORDEM_PLANOS = ["inicial", "medio", "avancado"];
var PRECO_PADRAO_CENTAVOS = { inicial: 4700, medio: 8900, avancado: 13700 };
var BASE = ["dashboard", "clientes", "cobranca", "produtos"];
var RECURSOS_POR_PLANO = { inicial: BASE, medio: [...BASE, "scanner", "financeiro", "investimentos", "cartao_tap"] };
var LIMITES_POR_PLANO = {
  inicial: { clientes: 30, produtos: 20, vendasMes: 50 },
  medio: { clientes: 70, produtos: 35, vendasMes: 100 }
};
var RECURSOS_INICIAL = RECURSOS_POR_PLANO.inicial;
var LIMITES_INICIAL = LIMITES_POR_PLANO.inicial;
var atual = { estado: null, plano: null, limitar: true };
var semLimite = (a) => a.limitar === false || a.limitarInicial === false;
var planoLimitado = (a = atual) => !!a && a.estado === "assinante" && (a.plano === "inicial" || a.plano === "medio") && !semLimite(a);
function recursoLiberado(id, a = atual) {
  return !planoLimitado(a) || RECURSOS_POR_PLANO[a.plano].includes(id);
}
var proximoPlano = (p) => ORDEM_PLANOS[ORDEM_PLANOS.indexOf(p) + 1] || null;
var planoMinimoDoRecurso = (id) => ORDEM_PLANOS.find((p) => p === "avancado" || RECURSOS_POR_PLANO[p].includes(id));
function conferirLimite(tipo, quantidade, a = atual) {
  if (!planoLimitado(a) || !(tipo in LIMITES_POR_PLANO[a.plano])) return { bloqueado: false, limite: null, plano: a ? a.plano || null : null, proximo: null };
  const limite = LIMITES_POR_PLANO[a.plano][tipo];
  return { bloqueado: (Number(quantidade) || 0) >= limite, limite, plano: a.plano, proximo: proximoPlano(a.plano) };
}
function contarVendasDoMes(vendas, mes) {
  const ops = /* @__PURE__ */ new Set();
  for (const v of vendas || []) if (v && String(v.data || "").slice(0, 7) === mes) ops.add(v.operacaoId || v.id);
  return ops.size;
}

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
      const t = token();
      const escopo = o && o.scope || "global";
      await chamarAuth("signOut", { token: t, escopo });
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
    constructor(t) {
      this.req = { tabela: t, filtros: [], ordens: [], faixa: null, op: null };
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
  return { auth, from: (t) => new Consulta(t), functions: { invoke: async (nome, o) => {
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

// src/assinaturaService.js
function montarUrlCheckout(info2, origem) {
  const u2 = new URL(String(info2.url));
  if (u2.protocol !== "https:" || !/(^|\.)cakto\.com\.br$/i.test(u2.hostname)) throw new Error("checkout_invalido");
  const set = (k, v) => {
    if (v) u2.searchParams.set(k, String(v));
  };
  set("sck", info2.token);
  set("callback", info2.token);
  set("utm_source", origem || info2.origem || "site");
  set("email", info2.email);
  set("name", info2.nome);
  set("phone", info2.telefone);
  return u2.toString();
}

// testes/unit_origem_plano.mjs
var ok = 0;
var falhas = 0;
var check = (c, n) => {
  if (c) {
    ok++;
    console.log("OK    " + n);
  } else {
    falhas++;
    console.log("FALHOU " + n);
  }
};
var mem = () => {
  const m = /* @__PURE__ */ new Map();
  return { getItem: (k) => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)) };
};
check(normalizarOrigem("WhatsApp") === "whatsapp" && normalizarOrigem("wpp") === "whatsapp" && normalizarOrigem("x1") === "whatsapp", 'origem: varia\xE7\xF5es de WhatsApp viram "whatsapp"');
check(normalizarOrigem("site") === "site" && normalizarOrigem("landing") === "site" && normalizarOrigem("instagram") === "outro" && normalizarOrigem("") === null, "origem: site, outra e vazia");
check(origemDaUrl("?origem=whatsapp") === "whatsapp" && origemDaUrl("?utm_source=site&x=1") === "site" && origemDaUrl("?nada=1") === null, "origem lida da URL");
check(querCadastro("?cadastro=1") && querCadastro("?origem=whatsapp") && !querCadastro("") && !querCadastro("?x=1"), "link com origem ou cadastro=1 abre o cadastro");
check(normalizarOrigem("a".repeat(5e3) + "<script>") === "outro", 'origem malucha vira "outro" (nunca \xE9 repassada crua)');
{
  const st = mem();
  check(origemAtual(st) === "site", 'sem nada: origem padr\xE3o "site"');
  registrarOrigem("?origem=whatsapp", st);
  check(origemAtual(st) === "whatsapp" && registrarOrigem("", st) === "whatsapp", "origem fica guardada para o cadastro e o checkout");
  registrarOrigem("?origem=site", st);
  check(origemAtual(st) === "site", "o link mais recente vale");
}
var ass = { estado: "assinante", plano: "inicial", limitarInicial: true };
var med = { ...ass, plano: "medio" };
var av = { ...ass, plano: "avancado" };
var livres = ["dashboard", "clientes", "cobranca", "produtos"];
var trancadosInicial = ["financeiro", "scanner", "equipe", "cofre", "orcamentos", "contas", "fornecedores", "investimentos", "simulador", "cartao_tap", "robo_mensagens"];
check(ORDEM_PLANOS.join() === "inicial,medio,avancado" && PRECO_PADRAO_CENTAVOS.inicial === 4700 && PRECO_PADRAO_CENTAVOS.medio === 8900 && PRECO_PADRAO_CENTAVOS.avancado === 13700, "tr\xEAs planos: Inicial R$ 47, M\xE9dio R$ 89, Avan\xE7ado R$ 137");
check(RECURSOS_INICIAL.every((r) => recursoLiberado(r, ass)) && livres.every((r) => recursoLiberado(r, ass)) && trancadosInicial.every((r) => !recursoLiberado(r, ass)), "Inicial abre In\xEDcio, Clientes, Cobran\xE7as e Produtos; o resto fica restrito");
check(["financeiro", "scanner", "investimentos", "cartao_tap"].every((r) => recursoLiberado(r, med)) && livres.every((r) => recursoLiberado(r, med)) && ["equipe", "cofre", "orcamentos", "contas", "fornecedores", "simulador", "protecao_senha", "acesso_funcionarios"].every((r) => !recursoLiberado(r, med)), "M\xE9dio abre o Inicial + Financeiro, Scanner, Investimentos e InfinitePay (cart\xE3o); o resto fica restrito");
check(trancadosInicial.every((r) => recursoLiberado(r, av)) && recursoLiberado("orcamentos", { estado: "teste" }) && recursoLiberado("orcamentos", { ...ass, limitarInicial: false }) && recursoLiberado("orcamentos", null), "Avan\xE7ado, teste, limita\xE7\xE3o desligada e aus\xEAncia de dados: tudo liberado");
check(planoLimitado(ass) && planoLimitado(med) && !planoLimitado(av), "planoLimitado vale para assinante do Inicial e do M\xE9dio, n\xE3o do Avan\xE7ado");
check(planoMinimoDoRecurso("financeiro") === "medio" && planoMinimoDoRecurso("clientes") === "inicial" && planoMinimoDoRecurso("orcamentos") === "avancado" && proximoPlano("inicial") === "medio" && proximoPlano("medio") === "avancado", "plano m\xEDnimo de cada tela e pr\xF3ximo plano para o upgrade");
check(LIMITES_POR_PLANO.inicial.clientes === 30 && LIMITES_POR_PLANO.inicial.produtos === 20 && LIMITES_POR_PLANO.inicial.vendasMes === 50 && LIMITES_POR_PLANO.medio.clientes === 70 && LIMITES_POR_PLANO.medio.produtos === 35 && LIMITES_POR_PLANO.medio.vendasMes === 100 && LIMITES_INICIAL.clientes === 30, "limites: Inicial 30/20/50 e M\xE9dio 70/35/100 (clientes/produtos/vendas por m\xEAs)");
check(!conferirLimite("clientes", 29, ass).bloqueado && conferirLimite("clientes", 30, ass).bloqueado && conferirLimite("clientes", 30, ass).limite === 30 && conferirLimite("clientes", 30, ass).proximo === "medio" && conferirLimite("clientes", 500, ass).bloqueado, "Inicial: libera at\xE9 29 clientes, trava no 30\xBA j\xE1 cadastrado e aponta o M\xE9dio");
check(!conferirLimite("clientes", 69, med).bloqueado && conferirLimite("clientes", 70, med).bloqueado && conferirLimite("clientes", 70, med).proximo === "avancado" && !conferirLimite("clientes", 30, med).bloqueado, "M\xE9dio: libera at\xE9 69 clientes, trava no 70\xBA e aponta o Avan\xE7ado");
check(!conferirLimite("produtos", 19, ass).bloqueado && conferirLimite("produtos", 20, ass).bloqueado && !conferirLimite("produtos", 34, med).bloqueado && conferirLimite("produtos", 35, med).bloqueado && !conferirLimite("vendasMes", 49, ass).bloqueado && conferirLimite("vendasMes", 50, ass).bloqueado && !conferirLimite("vendasMes", 99, med).bloqueado && conferirLimite("vendasMes", 100, med).bloqueado, "produtos (20/35) e vendas do m\xEAs (50/100)");
check(!conferirLimite("clientes", 9999, av).bloqueado && !conferirLimite("produtos", 9999, { estado: "teste" }).bloqueado && !conferirLimite("clientes", 9999, { ...ass, limitarInicial: false }).bloqueado && !conferirLimite("clientes", 9999, null).bloqueado && !conferirLimite("inventado", 9999, ass).bloqueado, "sem limite: Avan\xE7ado, teste, limita\xE7\xE3o desligada, sem dados e tipo desconhecido");
check(contarVendasDoMes([{ id: "a", data: "2026-11-02" }, { id: "b", data: "2026-11-03", operacaoId: "x" }, { id: "c", data: "2026-11-03", operacaoId: "x" }, { id: "d", data: "2026-10-30" }, null, { id: "e" }], "2026-11") === 2, "vendas do m\xEAs: carrinho com v\xE1rios itens conta UMA vez e outro m\xEAs n\xE3o entra");
var info = { url: "https://pay.cakto.com.br/39gcapd", token: "abc123abc123abc123abc123", origem: "whatsapp", email: "a@b.com", nome: "Ana", telefone: "11988887766" };
var u = new URL(montarUrlCheckout(info, "whatsapp"));
check(u.searchParams.get("sck") === info.token && u.searchParams.get("callback") === info.token && u.searchParams.get("utm_source") === "whatsapp" && u.searchParams.get("email") === "a@b.com", "checkout: sck/callback/origem/e-mail na URL");
var barrou = 0;
for (const bad of ["http://pay.cakto.com.br/x", "https://evil.com/x", "https://pay.cakto.com.br.evil.com/x", "javascript:alert(1)"]) {
  try {
    montarUrlCheckout({ ...info, url: bad });
  } catch (e) {
    barrou++;
  }
}
check(barrou === 4, "checkout s\xF3 aceita https da Cakto (recusa http, outro dom\xEDnio, dom\xEDnio disfar\xE7ado e javascript:)");
var raiz = process.cwd();
var arqs = fs.readdirSync(path.join(raiz, "src")).filter((f) => /\.(jsx?|mjs)$/.test(f));
var proibido = arqs.filter((f) => /service_role|SERVICE_ROLE|CAKTO_WEBHOOK_SECRET|CAKTO_CLIENT_SECRET|sb_secret_[A-Za-z0-9]/.test(fs.readFileSync(path.join(raiz, "src", f), "utf8")) && f !== "supabase.js");
check(proibido.length === 0, "nenhum arquivo do app cita chave de servi\xE7o/secret da Cakto" + (proibido.length ? " \u2192 " + proibido : ""));
var escrevePlano = arqs.filter((f) => /from\(["'](assinaturas|assinatura_pagamentos|cakto_eventos|checkouts|assinatura_planos)["']\)\.(insert|update|upsert|delete)/.test(fs.readFileSync(path.join(raiz, "src", f), "utf8")));
check(escrevePlano.length === 0, "o app nunca grava direto nas tabelas de assinatura/pagamento/eventos");
var sql = fs.readFileSync(path.join(raiz, "supabase/migrations/0011_assinaturas_cakto.sql"), "utf8");
check(/revoke all on function public\.cakto_aplicar\(jsonb, jsonb\) from public, anon, authenticated/.test(sql) && /grant execute on function public\.cakto_aplicar\(jsonb, jsonb\) to service_role/.test(sql), "SQL: cakto_aplicar s\xF3 pode ser chamada pela chave de servi\xE7o (Edge Function)");
for (const t of ["assinaturas", "assinatura_pagamentos", "cakto_eventos", "checkouts", "cancelamentos_solicitados", "testes_gratis", "assinatura_config", "assinatura_planos", "admins"]) check(new RegExp("alter table public\\." + t + " enable row level security").test(sql), "SQL: RLS ligado em " + t);
check(!/grant (insert|update|delete)[^;]*on public\.(assinaturas|assinatura_pagamentos|cakto_eventos|checkouts)[^;]*to (anon|authenticated)/i.test(sql), "SQL: nenhum INSERT/UPDATE/DELETE liberado ao cliente nas tabelas de assinatura");
console.log(`
${ok} OK, ${falhas} falharam`);
process.exit(falhas ? 1 : 0);
