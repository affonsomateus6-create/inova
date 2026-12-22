// SERVIDOR SUPABASE SIMULADO (só para testes). Reproduz o que o app usa: Auth (cadastro, login, recuperação), PostgREST (select/upsert/delete)
// e o RLS "cada um só enxerga o que é seu". NÃO é o Supabase de verdade: ele prova os fluxos do APP, não as políticas do banco
// (essas são conferidas por supabase/verificar-sql.mjs e pelo teste SQL rodado no seu projeto).
const MAPA = require('../../src/tabelasSupabase.json');
const ENT = Object.fromEntries(MAPA.entidades.map(e => [e.tabela, e]));
const TABELAS = ['perfis', 'configuracoes', ...MAPA.entidades.map(e => e.tabela)];
// Colunas geradas da migração 0006 (códigos de barras). O mapa oficial (tabelasSupabase.json) não muda; aqui só espelhamos o banco real.
const EXTRA = {
  produtos: { barcode: 'barcode', barcode_type: 'barcodeTipo', internal_code: 'codigoInterno', label_enabled: 'etiqueta' },
  movimentos_estoque: { produto_id: 'produtoId', tipo: 'tipo', origem: 'origem', operacao_id: 'operacaoId' },
  vendas: { produto_id: 'produtoId', operacao_id: 'operacaoId' },
};
const chaveBarcode = (c) => (/^[0-9]{12}$/.test(c) ? '0' + c : String(c).toUpperCase());

function criarServidor() {
  const S = { usuarios: new Map(), porEmail: new Map(), sessoes: new Map(), tabelas: Object.fromEntries(TABELAS.map(t => [t, []])), emails: [], chamadas: [], rec: new Map(), seq: 0,
    config: { acessoFora: false, testeGratis: false, testeHabilitado: true, limitarInicial: true, caktoApi: false, admins: [], tolerancia: 3, deslocamentoMs: 0, confirmarEmail: false, offline: false, dbOffline: false, semRLS: false, limiteEmails: 0, furos: {} }, contagemEmails: 0 };
  const rede = () => Object.assign(new Error('Failed to fetch'), { rede: true });
  const erroAuth = (status, code, message) => ({ error: { name: 'AuthApiError', status, code, message } });
  const novoId = () => { S.seq += 1; return `00000000-0000-4000-8000-${String(S.seq).padStart(12, '0')}`; };
  const uidDoToken = (t) => (t && S.sessoes.has(t) ? S.sessoes.get(t) : null);
  const sessaoDe = (u) => { const token = 'tok_' + Math.random().toString(36).slice(2) + Date.now().toString(36); S.sessoes.set(token, u.id); return { access_token: token, refresh_token: 'ref_' + token, expires_in: 3600, user: userObj(u) }; };
  const userObj = (u) => ({ id: u.id, email: u.email, user_metadata: u.meta, identities: [{ id: u.id }], email_confirmed_at: u.confirmado ? 'x' : null });
  const agora = () => new Date().toISOString();

  // TESTE GRÁTIS (espelha supabase/migrations/0005): com config.testeGratis=false todo mundo é "assinante" (os testes antigos seguem iguais).
  const agoraMs = () => Date.now() + S.config.deslocamentoMs;
  const perfilDe = (uid) => S.tabelas.perfis.find((r) => r.user_id === uid);
  function acessoBase(uid) {
    if (!S.config.testeGratis) return { estado: 'assinante', liberado: true, ate: new Date(agoraMs() + 365 * 86400000).toISOString(), plano: 'avancado' };
    const p = perfilDe(uid); const t = agoraMs();
    if (!p) return { estado: 'sem_perfil', liberado: false };
    if (p.assinante_ate && Date.parse(p.assinante_ate) > t) return { estado: 'assinante', liberado: true, ate: p.assinante_ate, plano: p.plano || null };
    if (p.teste_ate && Date.parse(p.teste_ate) > t) return { estado: 'teste', liberado: true, ate: p.teste_ate };
    if (p.teste_inicio || p.assinante_ate) return { estado: 'expirado', liberado: false, ate: p.teste_ate || p.assinante_ate };
    return { estado: 'sem_teste', liberado: false };
  }
  const subsDe = (uid) => (S.mundo ? S.mundo.w.assinaturas.filter((s) => s.user_id === uid) : []);
  function acessoDe(uid) {
    const a = acessoBase(uid); const p = perfilDe(uid);
    return { ...a, teste_disponivel: !!p && !p.teste_inicio && !p.assinante_ate && p.teste_permitido !== false && S.config.testeHabilitado && subsDe(uid).length === 0, status_assinatura: (subsDe(uid).at(-1) || {}).status || null, origem: p ? p.origem || null : null, limitar_inicial: S.config.limitarInicial };
  }
  function auth(op, p) {
    if (S.config.offline) throw rede();
    switch (op) {
      case 'signUp': {
        const email = String(p.email || '').trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return erroAuth(400, 'email_address_invalid', `Email address "${email}" is invalid`);
        if (String(p.password || '').length < 6) return erroAuth(422, 'weak_password', 'Password should be at least 6 characters.');
        if (S.porEmail.has(email)) { if (S.config.confirmarEmail) return { data: { user: { id: novoId(), email, identities: [] }, session: null }, error: null }; return erroAuth(422, 'user_already_exists', 'User already registered'); }
        const u = { id: novoId(), email, senha: p.password, meta: (p.options && p.options.data) || {}, confirmado: !S.config.confirmarEmail };
        S.usuarios.set(u.id, u); S.porEmail.set(email, u.id);
        { const o = String(u.meta.origem || '').toLowerCase(); const tel = String(u.meta.telefone || '').replace(/\D/g, ''); S.tabelas.perfis.push({ user_id: u.id, nome: u.meta.nome || '', email, dados: {}, telefone: tel.length >= 8 && tel.length <= 15 ? tel : null, origem: o === 'site' || o === 'whatsapp' ? o : o ? 'outro' : null, teste_permitido: true, email_confirmado: true, criado_em: agora(), atualizado_em: agora() }); }   // gatilho inova_novo_usuario
        if (S.config.confirmarEmail) { S.emails.push({ tipo: 'confirmacao', para: email }); return { data: { user: { ...userObj(u), identities: [{ id: u.id }] }, session: null }, error: null }; }
        return { data: { user: userObj(u), session: sessaoDe(u) }, error: null };
      }
      case 'signIn': {
        const id = S.porEmail.get(String(p.email || '').trim().toLowerCase()); const u = id && S.usuarios.get(id);
        if (!u || u.senha !== p.password) return erroAuth(400, 'invalid_credentials', 'Invalid login credentials');
        if (!u.confirmado) return erroAuth(400, 'email_not_confirmed', 'Email not confirmed');
        return { data: { user: userObj(u), session: sessaoDe(u) }, error: null };
      }
      case 'signOut': { const uid = uidDoToken(p.token); const esc = p.escopo || (p.todos ? 'global' : 'local'); if (esc === 'global' && uid) { for (const [t, u] of [...S.sessoes]) if (u === uid) S.sessoes.delete(t); } else if (esc === 'others' && uid) { for (const [t, u] of [...S.sessoes]) if (u === uid && t !== p.token) S.sessoes.delete(t); } else S.sessoes.delete(p.token); return { error: null }; }   // global (padrão do Supabase) derruba todos os aparelhos
      case 'verifyOtp': { const id = PK.tokens.get(p.token_hash); if (!id) return erroAuth(403, 'otp_expired', 'Token has expired or is invalid'); PK.tokens.delete(p.token_hash); return { data: { user: userObj(S.usuarios.get(id)), session: sessaoDe(S.usuarios.get(id)) }, error: null }; }
      case 'getUser': { const uid = uidDoToken(p.token); return uid ? { data: { user: userObj(S.usuarios.get(uid)) }, error: null } : erroAuth(401, 'bad_jwt', 'invalid JWT'); }
      case 'reset': {
        S.contagemEmails += 1; if (S.config.limiteEmails && S.contagemEmails > S.config.limiteEmails) return erroAuth(429, 'over_email_send_rate_limit', 'email rate limit exceeded');
        const id = S.porEmail.get(String(p.email || '').trim().toLowerCase());
        if (id) { const token = 'rec_' + Math.random().toString(36).slice(2); S.rec.set(token, id); S.emails.push({ tipo: 'recuperacao', para: String(p.email).trim().toLowerCase(), token, redirectTo: p.redirectTo }); }
        return { data: {}, error: null };   // resposta igual exista ou não a conta
      }
      case 'abrirLinkRecuperacao': { const id = S.rec.get(p.token); if (!id) return erroAuth(403, 'otp_expired', 'Email link is invalid or has expired'); S.rec.delete(p.token); return { data: { session: sessaoDe(S.usuarios.get(id)) }, error: null }; }
      case 'updateUser': {
        const uid = uidDoToken(p.token); if (!uid) return erroAuth(401, 'session_not_found', 'Auth session missing!');
        const u = S.usuarios.get(uid);
        if (p.email) {   // troca de e-mail: só vale depois do clique no link enviado ao endereço NOVO
          const novo = String(p.email).trim().toLowerCase();
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(novo)) return erroAuth(400, 'email_address_invalid', `Email address "${novo}" is invalid`);
          if (S.porEmail.has(novo)) return erroAuth(422, 'email_exists', 'A user with this email address has already been registered');
          u.novoEmail = novo; S.emails.push({ tipo: 'troca-email', para: novo }); return { data: { user: { ...userObj(u), new_email: novo } }, error: null };
        }
        if (String(p.password || '').length < 6) return erroAuth(422, 'weak_password', 'Password should be at least 6 characters.');
        if (p.password === u.senha) return erroAuth(422, 'same_password', 'New password should be different from the old password.');
        u.senha = p.password; return { data: { user: userObj(u) }, error: null };
      }
      default: throw new Error('auth op desconhecida: ' + op);
    }
  }
  const permNegada = (t) => ({ data: null, error: { code: '42501', message: `permission denied for table ${t}` } });
  const rls = (t) => ({ data: null, error: { code: '42501', message: `new row violates row-level security policy for table "${t}"` } });
  function gerar(t, row) {
    const e = ENT[t]; if (e) for (const [col, k] of Object.entries(e.colunas)) row[col] = row.dados && row.dados[k] != null ? String(row.dados[k]) : null;
    for (const [col, k] of Object.entries(EXTRA[t] || {})) row[col] = row.dados && row.dados[k] != null ? String(row.dados[k]) : null;
    if (t === 'produtos') row.label_enabled = row.dados && row.dados.etiqueta != null ? String(row.dados.etiqueta) === 'true' : null;
    return row;
  }
  // CHECKs e índices únicos da migração 0006. Devolve o erro do Postgres (23514 / 23505) ou null.
  function regras0006(t, linhas, r) {
    const d = r.dados || {};
    if (t === 'produtos') {
      if (d.barcode != null && !/^[!-~]{1,64}$/.test(String(d.barcode))) return { code: '23514', message: 'violates check constraint "produtos_barcode_formato_chk"' };
      if (d.barcode != null && !['EAN13', 'EAN8', 'UPCA', 'CODE128'].includes(d.barcodeTipo)) return { code: '23514', message: 'violates check constraint "produtos_barcode_com_tipo_chk"' };
      if (d.codigoInterno != null && !(/^INV[0-9]{8}$/.test(String(d.codigoInterno)) && d.codigoInterno === d.barcode && d.barcodeTipo === 'CODE128')) return { code: '23514', message: 'violates check constraint "produtos_codigo_interno_chk"' };
      if (d.barcode != null && linhas.some(x => x.user_id === r.user_id && x.id !== r.id && x.dados && x.dados.barcode != null && chaveBarcode(x.dados.barcode) === chaveBarcode(d.barcode))) return { code: '23505', message: 'duplicate key value violates unique constraint "produtos_barcode_unico_idx"' };
      if (d.codigoInterno != null && linhas.some(x => x.user_id === r.user_id && x.id !== r.id && x.dados && x.dados.codigoInterno === d.codigoInterno)) return { code: '23505', message: 'duplicate key value violates unique constraint "produtos_internal_code_unico_idx"' };
    }
    if (t === 'movimentos_estoque') {
      if (d.tipo != null && !['entrada', 'saida', 'ajuste'].includes(d.tipo)) return { code: '23514', message: 'violates check constraint "movimentos_estoque_tipo_chk"' };
      if (d.operacaoId != null && linhas.some(x => x.user_id === r.user_id && x.id !== r.id && x.dados && x.dados.operacaoId === d.operacaoId && x.dados.produtoId === d.produtoId && x.dados.tipo === d.tipo)) return { code: '23505', message: 'duplicate key value violates unique constraint "movimentos_estoque_operacao_unica_idx"' };
    }
    if (t === 'vendas' && d.operacaoId != null && linhas.some(x => x.user_id === r.user_id && x.id !== r.id && x.dados && x.dados.operacaoId === d.operacaoId && x.dados.produtoId === d.produtoId)) return { code: '23505', message: 'duplicate key value violates unique constraint "vendas_operacao_unica_idx"' };
    return null;
  }
  const LOJA = require('./loja.cjs').criar(S, { uidDoToken, acessoDe: (u) => acessoDe(u), perfilDe, agoraMs });
  function db(token, req) {
    if (S.config.offline || S.config.dbOffline) throw rede();
    if (req.tabela === 'lojas' || req.tabela === 'pedidos_loja') return LOJA.db(token, req);
    const t = req.tabela; const linhas = S.tabelas[t];
    if (t === 'assinatura_ciclos') { if (!uidDoToken(token)) return permNegada(t); return { data: PLANOS_FAKE().filter((x) => x.ativo && x.ciclo).map((x) => ({ plano: x.plano, ciclo: x.ciclo, valor_centavos: x.valor_centavos, ativo: x.ativo })), error: null }; }
    if (t === 'assinatura_planos') { if (!uidDoToken(token)) return permNegada(t); return { data: PLANOS_FAKE().filter((x) => x.ativo && !x.ciclo).map((x) => ({ plano: x.plano, nome: x.nome, valor_centavos: x.valor_centavos, ordem: x.ordem, ativo: x.ativo })), error: null }; }
    if (!linhas) return { data: null, error: { code: '42P01', message: `relation "public.${t}" does not exist` } };
    const uid = uidDoToken(token);
    if (!uid && !S.config.furos.anon) return permNegada(t);                           // anon: sem acesso a nada
    if (uid && t !== 'perfis' && !acessoDe(uid).liberado) { if (req.op === 'select') return { data: req.single ? null : [], error: null }; return rls(t); }   // política restritiva inova_acesso_exigido
    const meu = (r) => S.config.semRLS || (S.config.furos.select && req.op === 'select') || (S.config.furos.delete && req.op === 'delete') || (S.config.furos.update && req.op === 'update') || r.user_id === uid;
    const ehCfg = t === 'configuracoes', ehPerfil = t === 'perfis';
    const chaveDe = (r) => (ehPerfil ? r.user_id : ehCfg ? r.user_id + '|' + r.chave : r.user_id + '|' + r.id);
    const casa = (r) => (req.filtros || []).every(f => (f.op === 'eq' ? String(r[f.col]) === String(f.val) : f.vals.map(String).includes(String(r[f.col]))));
    if (req.op === 'select') {
      let rs = linhas.filter(meu).filter(casa);
      for (const [col, asc] of [...(req.ordens || [])].reverse()) rs = rs.map((r, i) => [r, i]).sort((a, b) => (a[0][col] < b[0][col] ? -1 : a[0][col] > b[0][col] ? 1 : a[1] - b[1]) * (asc ? 1 : -1)).map(x => x[0]);
      if (req.faixa) rs = rs.slice(req.faixa[0], req.faixa[1] + 1);
      const cols = String(req.cols || '*').split(',').map(c => c.trim());
      const proj = (r) => JSON.parse(JSON.stringify(cols[0] === '*' ? r : Object.fromEntries(cols.map(c => [c, r[c]]))));
      const out = rs.map(proj); return { data: req.single ? (out[0] || null) : out, error: null };
    }
    if (req.op === 'upsert') {
      for (const bruto of req.rows) {
        const r = JSON.parse(JSON.stringify(bruto));
        if (r.user_id && r.user_id !== uid && !S.config.semRLS && !S.config.furos.insert) return rls(t);          // WITH CHECK (user_id = auth.uid())
        r.user_id = r.user_id || uid;
        if (!ehPerfil && !ehCfg && (!r.id || String(r.id).length > 160)) return { data: null, error: { code: '23514', message: 'check constraint violated (id)' } };
        if (!ehCfg && !ehPerfil && (typeof r.dados !== 'object' || r.dados === null || Array.isArray(r.dados))) return { data: null, error: { code: '23514', message: 'dados deve ser objeto' } };
        if (JSON.stringify(r.dados || r.valor || {}).length > 1000000) return { data: null, error: { code: '23514', message: 'new row violates check constraint (limite de 1 MB por registro)' } };
        const k = chaveDe(r); const i = linhas.findIndex(x => chaveDe(x) === k);
        if (!ehCfg && !ehPerfil) { const e0006 = regras0006(t, linhas, r); if (e0006) return { data: null, error: e0006 }; }
        if (i >= 0 && uid !== linhas[i].user_id && !S.config.semRLS && !S.config.furos.update) { /* RLS: não é dono: ignora */ }
        else if (i >= 0) { Object.assign(linhas[i], r, { user_id: linhas[i].user_id }); gerar(t, linhas[i]); linhas[i].atualizado_em = agora(); }
        else { r.criado_em = r.criado_em || agora(); r.atualizado_em = agora(); linhas.push(gerar(t, r)); }
      }
      return { data: null, error: null };
    }
    if (req.op === 'update') {
      const alvo = linhas.filter(meu).filter(casa);
      if (req.values && 'user_id' in req.values && alvo.some(r => r.user_id !== req.values.user_id)) return { data: null, error: { code: '42501', message: 'user_id não pode ser alterado' } };   // gatilho inova_tocar
      for (const r of alvo) { Object.assign(r, req.values); gerar(t, r); r.atualizado_em = agora(); }
      return { data: null, error: null, count: alvo.length };
    }
    if (req.op === 'delete') {
      const alvo = linhas.filter(meu).filter(casa); S.tabelas[t] = linhas.filter(r => !alvo.includes(r)); return { data: null, error: null, count: alvo.length };
    }
    throw new Error('db op desconhecida');
  }
  const PLANOS_FAKE = () => (S.mundo ? S.mundo.planos() : []);
  function rpc(token, nome, args) {
    if (S.config.offline || (S.config.dbOffline && !/^inova_(meu_acesso|iniciar_teste)$/.test(nome))) throw rede();   // dbOffline = só a leitura/gravação das TABELAS falha (a verificação de acesso responde)
    const publico = LOJA.rpcPublico(nome, args || {}); if (publico !== undefined) return publico;   // loja online: as 3 funções liberadas sem login
    const uid = uidDoToken(token); if (!uid) return permNegada(nome);
    const logado = LOJA.rpcLogado(nome, args || {}, uid); if (logado !== undefined) return logado;
    if (S.config.acessoFora && /^inova_(meu_acesso|iniciar_teste)$/.test(nome)) throw rede();
    if (nome === 'inova_meu_acesso') return { data: { ...acessoDe(uid), agora: new Date(agoraMs()).toISOString() }, error: null };
    if (nome === 'inova_iniciar_teste') { const p = perfilDe(uid); const a0 = acessoDe(uid); if (S.config.testeGratis && p && !p.teste_inicio && !p.assinante_ate && !a0.teste_disponivel) return { data: { ...a0, teste_indisponivel: true, motivo: 'teste_desabilitado', agora: new Date(agoraMs()).toISOString() }, error: null }; if (S.config.testeGratis && p && !p.teste_inicio && !p.assinante_ate) { const ini = agoraMs(); p.teste_inicio = new Date(ini).toISOString(); p.teste_ate = new Date(ini + 7 * 86400000).toISOString(); } return { data: { ...acessoDe(uid), agora: new Date(agoraMs()).toISOString() }, error: null }; }
    if (nome === 'inova_excluir_minha_conta') {   // espelha supabase/migrations/0019 (seção H)
      if (S.config.admins.includes(uid)) return { data: { ok: false, erro: 'administrador' }, error: null };
      if (subsDe(uid).some((x) => ['ativa', 'em_atraso', 'pausada'].includes(x.status))) return { data: { ok: false, erro: 'assinatura_ativa' }, error: null };
      const u = S.usuarios.get(uid); S.excluidas = (S.excluidas || 0) + 1;
      for (const t of TABELAS) S.tabelas[t] = S.tabelas[t].filter((r) => r.user_id !== uid);
      for (const [t, id] of [...S.sessoes]) if (id === uid) S.sessoes.delete(t);
      if (u) { S.porEmail.delete(u.email); S.usuarios.delete(uid); }
      return { data: { ok: true }, error: null };
    }
    if (S.mundo) { const x = S.mundo.rpc(nome, args || {}, uid); if (x !== undefined) return x; }
    if (nome !== 'inova_versao') return { data: null, error: { code: 'PGRST202', message: 'function not found' } };
    const v = {}; for (const t of TABELAS) { const rs = S.tabelas[t].filter(r => S.config.semRLS || r.user_id === uid); v[t] = { n: rs.length, m: rs.reduce((m, r) => (r.atualizado_em > m ? r.atualizado_em : m), null) }; }
    return { data: v, error: null };
  }
  // ---- Edge Function "whatsapp-enviar": roda o CÓDIGO REAL (supabase/functions/whatsapp-enviar/logica.mjs) com a Meta SIMULADA
  const WA = { contas: new Map(), envios: [], meta: [], modo: {}, naoImplantada: false };
  const TOKEN_WA = 'EAAG' + 'x'.repeat(40);
  async function metaFalsa(url, init = {}) {
    const corpo = init.body && typeof init.body === 'object' && typeof init.body.entries === 'function' ? { form: Object.fromEntries([...init.body.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : { nome: v.name, tipo: v.type, tam: v.size }])) } : init.body ? JSON.parse(init.body) : null;
    WA.meta.push({ url, metodo: init.method || 'GET', auth: init.headers && init.headers.Authorization, corpo });
    const res = (status, j) => ({ ok: status < 400, status, json: async () => j });
    if (WA.modo.rede) throw new Error('queda');
    if (!init.headers || init.headers.Authorization !== 'Bearer ' + TOKEN_WA) return res(401, { error: { code: 190, message: 'Invalid OAuth access token.' } });
    if (/\/media$/.test(url)) return WA.modo.upload ? res(400, WA.modo.upload) : res(200, { id: 'MEDIA-' + (WA.meta.length) });
    if (/\/messages$/.test(url)) { if (WA.modo.mensagem) return res(400, WA.modo.mensagem); return res(200, { messages: [{ id: 'wamid.' + WA.meta.length }] }); }
    return res(200, { display_phone_number: '+55 11 90000-1111', verified_name: 'Mercadinho Bom Preço' });
  }
  // ---- Edge Function "passkey": roda o CÓDIGO REAL (supabase/functions/passkey/logica.mjs + webauthn.mjs) com um banco em memória. A assinatura é conferida de verdade.
  const PK = { desafios: new Map(), creds: new Map(), tokens: new Map(), seq: 0, chamadas: [] };
  async function passkeyFn(token, body, origem) {
    if (S.config.offline) throw rede();
    const L = await import(require('url').pathToFileURL(require('path').join(__dirname, '..', '..', 'supabase', 'functions', 'passkey', 'logica.mjs')).href);
    const uid = uidDoToken(token); const u = uid && S.usuarios.get(uid);
    const usuario = u ? { id: u.id, email: u.email, nome: (u.meta && u.meta.nome) || '' } : null;
    const nomeFn = L.rotear(body && body.acao); PK.chamadas.push({ acao: body && body.acao, origem });
    if (!nomeFn) return { data: { ok: false, erro: 'acao' }, error: null };
    if (!['entrar-opcoes', 'entrar-verificar'].includes(body.acao) && !usuario) return { data: null, error: { message: 'Unauthorized', status: 401 } };
    const repo = {
      async limparExpirados(iso) { for (const [k, d] of PK.desafios) if (d.expira_em < iso) PK.desafios.delete(k); },
      async criarDesafio(row) { const id = '00000000-0000-4000-9000-' + String(++PK.seq).padStart(12, '0'); PK.desafios.set(id, { id, ...row }); return id; },
      async consumirDesafio(id, tipo) { const d = PK.desafios.get(id); if (!d || d.tipo !== tipo) return null; PK.desafios.delete(id); return d; },
      async buscarCredencial(id) { return PK.creds.get(id) || null; },
      async contarCredenciais(uidx) { return [...PK.creds.values()].filter((c) => c.user_id === uidx).length; },
      async salvarCredencial(r) { PK.creds.set(r.credential_id, { ...r }); },
      async registrarUso(id, n) { const c = PK.creds.get(id); if (c) c.sign_count = n; },
      async removerCredencial(uidx, id) { const c = PK.creds.get(id); if (c && c.user_id === uidx) PK.creds.delete(id); },
      async usuario(uidx) { const x = S.usuarios.get(uidx); return x ? { id: x.id, email: x.email, banido: !!x.banido } : null; },
      async gerarToken(email) { const id = S.porEmail.get(String(email).toLowerCase()); if (!id) return null; const h = 'ph_' + Math.random().toString(36).slice(2) + Date.now().toString(36); PK.tokens.set(h, id); return h; },
    };
    const permitidas = S.config.passkeyOrigens || [origem];
    return { data: await L[nomeFn]({ repo, usuario, origem, origensPermitidas: permitidas, agora: Date.now(), p: body, id: body.id }), error: null };
  }
  // ---- Edge Function "foto-produto": roda o CÓDIGO REAL (supabase/functions/foto-produto/logica.mjs) com o modelo de imagem SIMULADO (devolve um PNG branco com um "produto" roxo)
  // e a reserva diária em memória (o banco real faz o mesmo em inova_foto_ia_reservar). S.fotoIA = { plano, limite, falhar, atrasoMs, usos, chamadas }.
  const FOTO = { plano: 'avancado', creditos: undefined, limite: null, falhar: null, atrasoMs: 400, usos: new Map(), chamadas: [], analises: [], tipoAnalise: 'camiseta', generoAnalise: 'masculino', falharAnalise: null, atrasoAnaliseMs: 150 };
  S.fotoIA = FOTO;
  function pngSimulado(W, H) {
    const { deflateSync } = require('zlib'); const tabela = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
    const crc = (b) => { let c = 0xffffffff; for (const x of b) c = tabela[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
    const parte = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
    const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2; const raw = Buffer.alloc((W * 3 + 1) * H, 255);
    for (let y = 0; y < H; y++) { raw[y * (W * 3 + 1)] = 0; for (let x = 0; x < W; x++) { const i = y * (W * 3 + 1) + 1 + x * 3; const dentro = x > W * 0.3 && x < W * 0.7 && y > H * 0.25 && y < H * 0.75; raw[i] = dentro ? 120 + (x % 7) : 255; raw[i + 1] = dentro ? 20 + (y % 5) : 255; raw[i + 2] = dentro ? 140 : 255; } }
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), parte('IHDR', ih), parte('IDAT', deflateSync(raw)), parte('IEND', Buffer.alloc(0))]).toString('base64');
  }
  async function fotoProdutoFn(uid, body) {
    const L = await import(require('url').pathToFileURL(require('path').join(__dirname, '..', '..', 'supabase', 'functions', 'foto-produto', 'logica.mjs')).href);
    const v = L.validarPedido(body); if (!v.ok) return { data: { ok: false, erro: v.erro }, error: null };
    // créditos da conta (mesma regra do servidor): FOTO.creditos (número ou null) tem prioridade; senão vem do plano (inicial 1, médio 5, avançado sem total)
    const total = FOTO.creditos !== undefined ? FOTO.creditos : (L.CREDITOS_POR_PLANO[FOTO.plano] === undefined ? L.CREDITOS_TESTE : L.CREDITOS_POR_PLANO[FOTO.plano]);
    if (v.acao === 'creditos') { const u = FOTO.usos.get(uid) || 0; return { data: { ok: true, total, usados: u, restantes: total === null ? null : Math.max(0, total - u) }, error: null }; }
    if (v.acao === 'analisar') {   // identificação do produto (o modelo de texto é simulado; a leitura da resposta é o código real)
      FOTO.analises.push({ uid, bytes: v.imagem.bytes, prompt: L.montarCorpoAnalise({ mime: v.imagem.mime, base64: v.imagem.base64 }).contents[0].parts[0].text });
      await new Promise((r) => setTimeout(r, FOTO.atrasoAnaliseMs));
      if (FOTO.falharAnalise) return { data: { ok: false, erro: FOTO.falharAnalise }, error: null };
      const a = L.interpretarAnalise({ candidates: [{ content: { parts: [{ text: JSON.stringify({ tipo: FOTO.tipoAnalise, genero: FOTO.generoAnalise }) }] } }] });
      return { data: a ? { ok: true, tipo: a.tipo, genero: a.genero } : { ok: false, erro: 'ia_sem_resposta' }, error: null };
    }
    if (FOTO.falhar) return { data: { ok: false, erro: FOTO.falhar }, error: null };
    const limite = FOTO.limite ?? L.LIMITE_DIARIO.avancado; const usadas = FOTO.usos.get(uid) || 0;
    if (total !== null && usadas >= total) return { data: { ok: false, erro: 'sem_creditos', total }, error: null };
    if (usadas >= limite) return { data: { ok: false, erro: 'limite_diario', limite }, error: null };
    FOTO.usos.set(uid, usadas + 1);
    const corpo = L.montarCorpoModelo({ prompt: L.montarPromptIA({ estilo: v.estilo, variacao: v.variacao, opcoes: v.opcoes }), mime: v.imagem ? v.imagem.mime : '', base64: v.imagem ? v.imagem.base64 : '' });
    FOTO.chamadas.push({ uid, estilo: v.estilo, variacao: v.variacao, opcoes: v.opcoes, doZero: !v.imagem, partes: corpo.contents[0].parts.length, prompt: corpo.contents[0].parts[0].text, bytes: v.imagem ? v.imagem.bytes : 0 });
    await new Promise((r) => setTimeout(r, FOTO.atrasoMs));
    const img = L.extrairImagem({ candidates: [{ content: { parts: [{ text: 'ok' }, { inlineData: { mimeType: 'image/png', data: pngSimulado(240, v.opcoes.finalidade === 'redes' ? 300 : 240) } }] } }] });
    return { data: { ok: true, imagem: `data:${img.mime};base64,${img.base64}`, restantes: total === null ? null : Math.max(0, total - usadas - 1), total }, error: null };
  }
  async function funcao(token, nome, body, origem) {
    if (nome === 'passkey') return passkeyFn(token, body, origem);
    if (nome === 'loja-asaas') { if (S.config.offline) throw rede(); return LOJA.funcao(uidDoToken(token), body); }   // cliente da loja chama 'cobrar' sem login
    if (S.config.offline) throw rede();
    const uid = uidDoToken(token); if (!uid) return { data: null, error: { message: 'Invalid JWT', status: 401 } };
    if (nome === 'assinatura-acoes' && S.mundo) { if (S.config.funcaoFora) return { data: null, error: { message: 'Function not found', status: 404 } }; return { data: await S.mundo.funcao(uid, body || {}), error: null }; }
    if (nome === 'foto-produto') return fotoProdutoFn(uid, body);
    if (nome !== 'whatsapp-enviar' || WA.naoImplantada) return { data: null, error: { message: 'Function not found', status: 404 } };
    const L = await import(require('url').pathToFileURL(require('path').join(__dirname, '..', '..', 'supabase', 'functions', 'whatsapp-enviar', 'logica.mjs')).href);
    const db = {
      lerConta: async () => WA.contas.get(uid) || null, salvarConta: async (c) => { WA.contas.set(uid, { ...c }); }, removerConta: async () => { WA.contas.delete(uid); },
      contarEnvios: async () => WA.envios.filter(e => e.user_id === uid).length, registrarEnvio: async (r) => { WA.envios.push({ user_id: uid, ...r }); },
    };
    return { data: await L.tratar(body, { usuarioId: uid, fetch: metaFalsa, db }), error: null };
  }
  return {
    S, async iniciar() { S.mundo = await require('./assinaturas.cjs').criar(S, { perfilDe, agoraMs, uidDoToken }); return S.mundo; }, get cakto() { return S.mundo; },
    // chamada vinda da página (page.exposeFunction)
    rpc(op, p) { S.chamadas.push({ op, token: p && p.token, dono: uidDoToken(p && p.token), req: p && p.req }); if (op.startsWith('auth.')) return auth(op.slice(5), p); if (op === 'db') return db(p.token, p.req); if (op === 'rpc') return rpc(p.token, p.nome, p.args); if (op === 'functions') return funcao(p.token, p.nome, p.body, p.origem); throw new Error('op desconhecida ' + op); },
    whatsapp: WA, TOKEN_WA, passkeys: PK, loja: LOJA.estado, lojaSrv: LOJA,
    // utilitários dos testes
    linhas: (t, uid) => S.tabelas[t].filter(r => !uid || r.user_id === uid), uidPorEmail: (e) => S.porEmail.get(String(e).toLowerCase()), configurar: (o) => Object.assign(S.config, o),
    ultimoEmail: (tipo, para) => [...S.emails].reverse().find(e => e.tipo === tipo && (!para || e.para === para.toLowerCase())), tabelas: TABELAS,
    liberarAssinante: (email, dias = 31) => { const p = S.tabelas.perfis.find((r) => r.email === String(email).toLowerCase()); if (p) { p.assinante_ate = new Date(agoraMs() + dias * 86400000).toISOString(); p.plano = 'avancado'; } return !!p; },
    // simula o clique no link da troca de e-mail
    confirmarTrocaEmail: (email) => { const u = [...S.usuarios.values()].find(x => x.novoEmail === String(email).toLowerCase()); if (!u) return false; S.porEmail.delete(u.email); u.email = u.novoEmail; delete u.novoEmail; S.porEmail.set(u.email, u.id); return true; },
    verificarEmail: (email) => { const u = S.usuarios.get(S.porEmail.get(email.toLowerCase())); if (u) u.confirmado = true; },
  };
}
module.exports = { criarServidor, TABELAS };
