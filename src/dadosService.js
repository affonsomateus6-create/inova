import MAPA from "./tabelasSupabase.json";

// =====================================================================================================================
// MOTOR DE DADOS: o Supabase é a fonte principal; o aparelho guarda uma CÓPIA local (cache) para abrir rápido e funcionar
// sem internet. O app continua lendo/gravando em window.storage; este módulo leva as mudanças ao banco e traz as de outros aparelhos.
//
// REGRAS DE SEGURANÇA DOS DADOS (nada se perde):
//  • Só se APAGA no banco o que a pessoa apagou DEPOIS de uma leitura bem-sucedida (temos a "base" do que existia lá).
//    Aparelho novo/offline com lista vazia NUNCA apaga nada: nesse caso os dados são UNIDOS (união por id).
//  • Mudanças feitas sem internet ficam marcadas como "pendentes" (persistidas) e sobem sozinhas quando a conexão volta.
//  • Nunca se envia user_id: o banco usa o usuário do token (DEFAULT auth.uid()) e o RLS recusa qualquer outro.
//  • Conflito entre aparelhos: vale a última gravação por item (last-write-wins). Documentado em SUPABASE.md.
// =====================================================================================================================
const lotes = (arr, n) => { const r = []; for (let i = 0; i < arr.length; i += n) r.push(arr.slice(i, i + n)); return r; };
const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
export const idDe = (it) => (it && (typeof it.id === "string" || typeof it.id === "number") && String(it.id) ? String(it.id).slice(0, 160) : "h" + hash(JSON.stringify(it)));
const VAZIO = (t) => t == null || ["[]", "{}", "null", '""', ""].includes(String(t).trim());
const parseArr = (t) => { try { const v = JSON.parse(t); return Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []; } catch (e) { return []; } };
const parseObj = (t) => { try { const v = JSON.parse(t); return v && typeof v === "object" && !Array.isArray(v) ? v : null; } catch (e) { return null; } };
// Campos do perfil que NÃO sobem: sessão local e a cobrança (o plano nunca é decidido pelo aparelho).
const VOLATEIS = ["loggedIn", "uid", "provider", "assinaturaAtiva"];
const semVolateis = (c) => { const o = { ...(c || {}) }; for (const k of VOLATEIS) delete o[k]; return o; };
const META_PEND = "__sync_pendentes", META_BASE = "__sync_base";
// Erro de DADO (registro grande demais, violação de regra do banco): vale isolar o registro. Erro de rede/permissão/sessão: tentar de novo depois (nunca descartar).
const erroDeDado = (e) => !!(e && (/^(22|23|54)/.test(String(e.code || "")) || e.status === 413));

export function criarDados({ supabase, cache, mapa = MAPA, atrasoMs = 700, esperas = [2000, 5000, 15000, 30000, 60000], agora = () => Date.now(), setT = setTimeout, clearT = clearTimeout }) {
  const entidades = new Map(mapa.entidades.map((e) => [e.chave, e])); const configs = new Set(mapa.config); const PERFIL = mapa.perfil;
  const sincroniza = (k) => entidades.has(k) || configs.has(k) || k === PERFIL;
  const chavesSinc = () => [...entidades.keys(), ...configs, PERFIL];
  const est = { rejeitados: new Map(), uid: null, hidratado: false, pendentes: new Set(), base: new Set(), snapshot: new Map(), cfgRemoto: new Set(), timers: new Map(), tentativas: new Map(), fila: Promise.resolve(), versao: null, erro: null, ouvintes: new Set() };
  const emitir = (alterou) => { for (const f of est.ouvintes) { try { f(alterou); } catch (e) { /* ouvinte com erro não derruba o motor */ } } };

  async function persistir() { await cache.gravar(META_PEND, JSON.stringify([...est.pendentes])); await cache.gravar(META_BASE, JSON.stringify([...est.base])); }
  function iniciar(uid) {
    for (const t of est.timers.values()) clearT(t);
    Object.assign(est, { rejeitados: new Map(), uid, hidratado: false, snapshot: new Map(), cfgRemoto: new Set(), timers: new Map(), tentativas: new Map(), versao: null, erro: null });
    est.pendentes = new Set(); est.base = new Set();
    return Promise.all([cache.ler(META_PEND), cache.ler(META_BASE)]).then(([p, b]) => { try { (JSON.parse(p || "[]")).forEach((k) => sincroniza(k) && est.pendentes.add(k)); (JSON.parse(b || "[]")).forEach((k) => sincroniza(k) && est.base.add(k)); } catch (e) { /* meta corrompida: começa limpa */ } });
  }
  const marcarSujo = (k) => { if (!est.pendentes.has(k)) { est.pendentes.add(k); persistir().catch(() => {}); } };

  // ---------------- leitura do servidor ----------------
  async function buscarTudo(tabela, colunas, ordem) {
    const todos = [];
    for (let de = 0; ; de += 1000) {
      let q = supabase.from(tabela).select(colunas);
      for (const [col, asc] of ordem) q = q.order(col, { ascending: asc });
      const { data, error } = await q.range(de, de + 999);
      if (error) throw error;
      todos.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    return todos;
  }
  const buscarEntidade = (tabela, colunas) => buscarTudo(tabela, colunas, [["criado_em", true], ["id", true]]);

  // As leituras no servidor saem JUNTAS (no máximo 8 ao mesmo tempo): antes eram uma tabela por vez (26 idas e voltas em fila = ~10 s numa rede móvel).
  // Só a LEITURA é paralela; a comparação e a gravação local continuam na mesma ordem de antes.
  function limitar(n) {
    let ativos = 0; const fila = [];
    const proximo = () => { if (ativos >= n || !fila.length) return; ativos++; const { f, ok, erro } = fila.shift(); Promise.resolve().then(f).then(ok, erro).finally(() => { ativos--; proximo(); }); };
    return (f) => new Promise((ok, erro) => { fila.push({ f, ok, erro }); proximo(); });
  }
  async function puxarTudo() {
    const alterou = new Set();
    const lim = limitar(8);
    const [linhas, cfg, perfilRes] = await Promise.all([
      Promise.all(mapa.entidades.map((e) => lim(() => buscarEntidade(e.tabela, "id,dados")))),
      lim(() => buscarTudo("configuracoes", "chave,valor", [["chave", true]])),
      lim(() => supabase.from("perfis").select("nome,email,dados").maybeSingle()),
    ]);
    for (let i = 0; i < mapa.entidades.length; i++) {
      const e = mapa.entidades[i]; const rows = linhas[i]; const chave = e.chave;
      const remoto = new Map(rows.map((r) => [r.id, JSON.stringify(r.dados)]));
      const localTxt = await cache.ler(chave); const localArr = parseArr(localTxt); const sujo = est.pendentes.has(chave);
      if (!sujo) {
        if (rows.length === 0 && localArr.length > 0) { est.snapshot.set(chave, new Map()); est.base.add(chave); marcarSujo(chave); }   // dados locais que nunca subiram (ex.: o que já existia no aparelho antes da conta)
        else {
          const txt = JSON.stringify(rows.map((r) => r.dados));
          if (txt !== (localTxt == null ? "[]" : JSON.stringify(parseArr(localTxt))) || localTxt == null) { await cache.gravar(chave, txt); if (!(VAZIO(localTxt) && rows.length === 0)) alterou.add(chave); }
          est.snapshot.set(chave, remoto); est.base.add(chave);
        }
      } else {
        est.snapshot.set(chave, remoto);
        if (!est.base.has(chave)) {   // nunca se leu o servidor para esta lista: UNIÃO por id, sem apagar nada
          const idsLocais = new Set(localArr.map(idDe)); const extras = rows.filter((r) => !idsLocais.has(r.id)).map((r) => r.dados);
          const txt = JSON.stringify([...extras, ...localArr]); if (txt !== localTxt) { await cache.gravar(chave, txt); alterou.add(chave); }
          est.base.add(chave);
        }
      }
    }
    const cfgMap = new Map(cfg.map((r) => [r.chave, r.valor]));
    est.cfgRemoto = new Set(cfgMap.keys());
    for (const chave of configs) {
      const localTxt = await cache.ler(chave);
      if (est.pendentes.has(chave)) continue;
      if (cfgMap.has(chave)) { const txt = JSON.stringify(cfgMap.get(chave)); if (txt !== localTxt) { await cache.gravar(chave, txt); alterou.add(chave); } } else if (!VAZIO(localTxt)) marcarSujo(chave);
    }
    const { data: p, error } = perfilRes;
    if (error) throw error;
    const localTxt = await cache.ler(PERFIL); const local = parseObj(localTxt); const remotoDados = p && p.dados && Object.keys(p.dados).length ? p.dados : null;
    if (!est.pendentes.has(PERFIL)) {
      if (remotoDados) { if (JSON.stringify(semVolateis(local)) !== JSON.stringify(remotoDados)) { const novo = { ...(local || {}), ...remotoDados, loggedIn: local ? !!local.loggedIn : false }; await cache.gravar(PERFIL, JSON.stringify(novo)); alterou.add(PERFIL); } }
      else if (local && Object.keys(semVolateis(local)).length) marcarSujo(PERFIL);
    }
    await persistir();
    return alterou;
  }
  async function lerVersao() { const { data, error } = await supabase.rpc("inova_versao"); if (error) throw error; return JSON.stringify(data); }

  // ---------------- envio ao servidor ----------------
  async function enviarEntidade(e, valor) {
    const chave = e.chave; const itens = new Map();
    (Array.isArray(valor) ? valor : []).filter((x) => x && typeof x === "object").forEach((it) => itens.set(idDe(it), it));   // id repetido: vale o último
    let snap = est.snapshot.get(chave);
    if (!snap) { const rows = await buscarEntidade(e.tabela, "id,dados"); snap = new Map(rows.map((r) => [r.id, JSON.stringify(r.dados)])); est.snapshot.set(chave, snap); }
    const podeApagar = est.base.has(chave);
    const novos = [], alterados = [];
    for (const [id, it] of itens) { const j = JSON.stringify(it); if (!snap.has(id)) novos.push({ id, dados: it }); else if (snap.get(id) !== j) alterados.push({ id, dados: it }); }
    const t0 = agora();
    // registros que o banco já recusou (ex.: grandes demais) só são tentados de novo se a pessoa mudar o conteúdo
    const rej = est.rejeitados.get(chave) || new Map(); est.rejeitados.set(chave, rej);
    const pular = (r) => rej.get(r.id) === JSON.stringify(r.dados);
    const nNovos = novos.filter((r) => !pular(r)); const nAlt = alterados.filter((r) => !pular(r));
    nNovos.forEach((r, i) => { r.criado_em = new Date(t0 + i).toISOString(); });   // preserva a ORDEM de criação nas listas
    const aceitos = new Set();
    // Um registro recusado por DADO não pode travar os outros: se o lote falha por erro de dado, tenta um a um e isola quem o banco não aceita.
    async function subir(lote) {
      const { error } = await supabase.from(e.tabela).upsert(lote, { onConflict: "user_id,id", defaultToNull: false });
      if (!error) { lote.forEach((r) => aceitos.add(r.id)); return; }
      if (!erroDeDado(error)) throw error;
      if (lote.length > 1) { for (const r of lote) await subir([r]); return; }
      rej.set(lote[0].id, JSON.stringify(lote[0].dados)); console.error("[INOVA] Registro NÃO aceito pelo banco e isolado (" + e.tabela + "/" + lote[0].id + "): " + (error.message || error.code));
    }
    for (const lote of lotes(nNovos, 200)) await subir(lote);
    for (const lote of lotes(nAlt, 200)) await subir(lote);
    for (const id of aceitos) rej.delete(id);
    const apagar = podeApagar ? [...snap.keys()].filter((id) => !itens.has(id)) : [];
    for (const lote of lotes(apagar, 100)) { const { error } = await supabase.from(e.tabela).delete().in("id", lote); if (error) throw error; }
    const novoSnap = new Map(snap); [...nNovos, ...nAlt].filter((r) => aceitos.has(r.id)).forEach((r) => novoSnap.set(r.id, JSON.stringify(r.dados))); apagar.forEach((id) => novoSnap.delete(id));
    est.snapshot.set(chave, novoSnap);
  }
  async function enviarConfig(chave, valor) {
    if (valor === null || valor === undefined) { const { error } = await supabase.from("configuracoes").delete().eq("chave", chave); if (error) throw error; est.cfgRemoto.delete(chave); return; }
    const { error } = await supabase.from("configuracoes").upsert({ chave, valor }, { onConflict: "user_id,chave" }); if (error) throw error; est.cfgRemoto.add(chave);
  }
  async function enviarPerfil(conta) {
    const dados = semVolateis(conta);
    const { error } = await supabase.from("perfis").upsert({ nome: dados.nome || null, email: dados.email || null, dados }, { onConflict: "user_id" }); if (error) throw error;
  }
  function enviarChave(chave) {
    est.fila = est.fila.then(async () => {
      if (!est.uid || !est.pendentes.has(chave)) return;
      const texto = await cache.ler(chave);
      try {
        const valor = texto == null ? null : JSON.parse(texto);
        if (entidades.has(chave)) await enviarEntidade(entidades.get(chave), valor);
        else if (configs.has(chave)) await enviarConfig(chave, valor);
        else if (valor) await enviarPerfil(valor);
        if ((await cache.ler(chave)) === texto) { est.pendentes.delete(chave); await persistir(); } else agendarEnvio(chave, 0);   // mudou durante o envio: manda de novo
        est.erro = null; est.tentativas.delete(chave);
      } catch (e) {
        est.erro = e; const n = (est.tentativas.get(chave) || 0) + 1; est.tentativas.set(chave, n);
        agendarEnvio(chave, esperas[Math.min(n - 1, esperas.length - 1)]);   // sem internet/erro: tenta de novo com espera crescente (a mudança continua guardada)
      }
    });
    return est.fila;
  }
  function agendarEnvio(chave, ms) { const t = est.timers.get(chave); if (t) clearT(t); est.timers.set(chave, setT(() => { est.timers.delete(chave); enviarChave(chave); }, ms)); }

  return {
    estado: () => ({ uid: est.uid, hidratado: est.hidratado, pendentes: est.pendentes.size, chavesPendentes: [...est.pendentes], erro: est.erro, rejeitados: [...est.rejeitados.values()].reduce((n, m) => n + m.size, 0) }),
    aoMudar(f) { est.ouvintes.add(f); return () => est.ouvintes.delete(f); },
    // Chamado no login: baixa tudo do servidor para o aparelho. Se estiver sem internet, o app abre com a cópia local.
    async hidratar(uid) {
      await iniciar(uid);
      try { est.versao = null; const alterou = await puxarTudo(); est.versao = await lerVersao().catch(() => null); est.hidratado = true; est.erro = null; for (const k of est.pendentes) agendarEnvio(k, 0); return { ok: true, alterou: [...alterou] }; }
      catch (e) { est.erro = e; for (const k of est.pendentes) agendarEnvio(k, esperas[0]); return { ok: false, offline: true, erro: e }; }
    },
    // Depois de adotar dados antigos do aparelho para a conta nova: o que existe aqui e não existe no banco vai para o banco.
    async varrerLocal() {
      if (!est.uid) return;
      for (const chave of chavesSinc()) {
        const txt = await cache.ler(chave); if (VAZIO(txt) || est.pendentes.has(chave)) continue;
        if (entidades.has(chave)) { const snap = est.snapshot.get(chave); if (parseArr(txt).some((it) => !snap || !snap.has(idDe(it)))) { marcarSujo(chave); agendarEnvio(chave, 0); } }
        else if (configs.has(chave)) { if (!est.cfgRemoto.has(chave)) { marcarSujo(chave); agendarEnvio(chave, 0); } }
      }
    },
    // Chamado pelo window.storage a cada gravação do app. `anterior` = valor antes da gravação (igual => nada mudou).
    agendar(chave, texto, anterior) {
      if (!est.uid || !sincroniza(chave) || texto === anterior) return;
      marcarSujo(chave); agendarEnvio(chave, atrasoMs);
    },
    // Envia tudo que está pendente (usado ao sair da conta). Devolve se terminou sem pendências.
    async esvaziar({ timeoutMs = 6000 } = {}) {
      for (const k of [...est.pendentes]) { const t = est.timers.get(k); if (t) clearT(t); est.timers.delete(k); enviarChave(k); }
      const limite = new Promise((r) => setT(() => r("tempo"), timeoutMs));
      await Promise.race([est.fila, limite]);
      return { ok: est.pendentes.size === 0, pendentes: est.pendentes.size };
    },
    // Volta a internet / volta ao app: tenta de novo o que ficou pendente e, se nunca leu o servidor, lê agora.
    async retomar() {
      if (!est.uid) return;
      if (!est.hidratado) { try { const a = await puxarTudo(); est.versao = await lerVersao().catch(() => null); est.hidratado = true; est.erro = null; if (a.size) emitir([...a]); } catch (e) { est.erro = e; } }
      for (const k of est.pendentes) agendarEnvio(k, 0);
    },
    // Outro aparelho mexeu? UMA chamada leve (inova_versao). Se mudou e não há pendências locais, baixa e avisa.
    async atualizarSeMudou() {
      if (!est.uid || !est.hidratado || est.pendentes.size > 0) return false;
      let v; try { v = await lerVersao(); } catch (e) { return false; }
      if (est.versao === null) { est.versao = v; return false; }
      if (v === est.versao) return false;
      try { const a = await puxarTudo(); est.versao = v; if (a.size) { emitir([...a]); return true; } } catch (e) { est.erro = e; }
      return false;
    },
    // Conta excluída no servidor: apaga a cópia local SEM tentar subir nada (a conta não existe mais).
    async descartarLocal() {
      for (const k of [...chavesSinc(), META_PEND, META_BASE]) await cache.remover(k);
      for (const t of est.timers.values()) clearT(t);
      est.uid = null; est.hidratado = false; est.pendentes = new Set();
      return { ok: true };
    },
    // Logout: sobe o que falta e, se subiu tudo, APAGA a cópia local desta conta (aparelho compartilhado não guarda dados de ninguém).
    async sairComSeguranca() {
      const r = await this.esvaziar({ timeoutMs: 6000 });
      if (r.ok) { for (const k of [...chavesSinc(), META_PEND, META_BASE]) await cache.remover(k); }
      for (const t of est.timers.values()) clearT(t);
      est.uid = null; est.hidratado = false; est.pendentes = new Set();
      return r;
    },
  };
}
export const dados = { _real: null };
