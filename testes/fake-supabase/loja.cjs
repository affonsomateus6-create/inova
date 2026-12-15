// LOJA ONLINE SIMULADA (só para testes). Espelha supabase/migrations/0031_loja_online.sql: tabelas lojas e pedidos_loja (cada dono só enxerga as suas;
// do pedido só se muda a situação) e as 4 funções loja_publica, loja_fotos, loja_criar_pedido e loja_slug_livre. O banco real é conferido por testes SQL próprios.
const SLUG = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
const UNIDADES = ['un', 'cx', 'pct', 'fd', 'dz', 'par', 'sc', 'kg', 'g', 'l', 'ml', 'm'];
const STATUS = ['novo', 'preparando', 'pronto', 'concluido', 'cancelado'];
const PAGS = ['pix', 'dinheiro', 'cartao'];
const num = (v) => { if (v == null) return null; const s = String(v).trim().replace(',', '.'); return /^-?[0-9]+(\.[0-9]{1,25})?$/.test(s) ? Number(s) : null; };
const limpaCtl = (s) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
const erro = (code, message) => ({ data: null, error: { code, message } });
const ok = (data) => ({ data, error: null });

function criar(S, { uidDoToken, acessoDe, perfilDe, agoraMs }) {
  const L = { lojas: [], pedidos: [] }; S.loja = L;
  const agora = () => new Date(agoraMs()).toISOString();
  const doSlug = (slug) => { const l = L.lojas.find((x) => x.slug === slug); return l && l.ativa && acessoDe(l.user_id).liberado ? l : null; };
  const configDe = (uid) => { const r = S.tabelas.configuracoes.find((x) => x.user_id === uid && x.chave === 'novix-settings'); return r && r.valor && typeof r.valor === 'object' ? r.valor : null; };
  const produtosDe = (uid) => S.tabelas.produtos.filter((p) => p.user_id === uid);
  const visivel = (p) => String((p.dados || {}).lojaOculto == null ? '' : p.dados.lojaOculto) !== 'true';
  const pixDe = (uid) => { const c = configDe(uid); return c && String(c.pixKey || '').trim() ? { chave: String(c.pixKey).slice(0, 100), nome: String(c.pixNome || '').slice(0, 25), cidade: String(c.pixCidade || '').slice(0, 15) } : null; };
  const un = (d) => (UNIDADES.includes(d.unidade) ? d.unidade : 'un');

  function publica(slug) {
    const l = doSlug(slug); if (!l) return { ok: false, erro: 'nao_encontrada' };
    const prods = produtosDe(l.user_id).filter((p) => visivel(p) && (num(p.dados.valorVenda) || 0) > 0 && String(p.dados.nome || '').trim() !== '').map((p) => {
      const d = p.dados;
      return { id: p.id, nome: String(d.nome || '').slice(0, 120), categoria: (String(d.categoria || '').trim() || 'Outros').slice(0, 60), marca: String(d.marca || '').slice(0, 60), preco: Math.round(num(d.valorVenda) * 100), unidade: un(d), estoque: Math.min(num(d.estoque) || 0, 999), foto: String(d.foto || '').startsWith('data:image/') };
    }).sort((a, b) => (a.categoria < b.categoria ? -1 : a.categoria > b.categoria ? 1 : a.nome < b.nome ? -1 : a.nome > b.nome ? 1 : 0)).slice(0, 500);
    const pix = l.pagamentos.includes('pix') ? pixDe(l.user_id) : null;
    return { ok: true, loja: { nome: l.nome, descricao: l.descricao, whatsapp: l.whatsapp, pagamentos: pix ? l.pagamentos : l.pagamentos.filter((x) => x !== 'pix'), retirada: l.retirada, entrega: l.entrega, taxa_entrega: l.taxa_entrega_centavos, pedido_minimo: l.pedido_minimo_centavos, area_entrega: l.area_entrega }, produtos: prods };
  }
  function fotos(slug, ids) {
    const l = doSlug(slug); if (!l || !Array.isArray(ids) || !ids.length || ids.length > 12) return {};
    const r = {}; for (const p of produtosDe(l.user_id)) { const f = String((p.dados || {}).foto || ''); if (ids.includes(p.id) && visivel(p) && f.startsWith('data:image/') && f.length <= 400000) r[p.id] = f; } return r;
  }
  function criarPedido(slug, cli, itens, tipo, end, pag, troco, obsBruta) {
    const l = doSlug(slug); const e = (x) => ({ ok: false, erro: x });
    if (!l) return e('nao_encontrada');
    if (!['retirada', 'entrega'].includes(tipo) || (tipo === 'retirada' && !l.retirada) || (tipo === 'entrega' && !l.entrega)) return e('tipo_indisponivel');
    if (!pag || !l.pagamentos.includes(pag)) return e('pagamento_indisponivel');
    if (!cli || typeof cli !== 'object' || Array.isArray(cli)) return e('dados_invalidos');
    const nome = limpaCtl(cli.nome), tel = String(cli.telefone == null ? '' : cli.telefone).replace(/[^0-9]/g, '');
    if (nome.length < 2 || nome.length > 80) return e('nome_invalido');
    if (!/^[0-9]{10,13}$/.test(tel)) return e('telefone_invalido');
    const obs = limpaCtl(obsBruta).slice(0, 300);
    if (!Array.isArray(itens) || itens.length < 1 || itens.length > 40) return e('carrinho_invalido');
    const agr = {};
    for (const it of itens) {
      if (!it || typeof it !== 'object' || typeof it.id !== 'string' || typeof it.qtd !== 'number') return e('carrinho_invalido');
      if (!Number.isInteger(it.qtd) || it.qtd < 1 || it.qtd > 99) return e('quantidade_invalida');
      const k = it.id.slice(0, 160); agr[k] = (agr[k] || 0) + it.qtd;
    }
    const t = Date.parse(agora());
    const meus = L.pedidos.filter((x) => x.user_id === l.user_id);
    if (meus.filter((x) => Date.parse(x.criado_em) > t - 3600e3).length >= 60) return e('muitos_pedidos');
    if (meus.filter((x) => x.cliente_telefone === tel && Date.parse(x.criado_em) > t - 600e3).length >= 3) return e('muitos_pedidos');
    let sub = 0; const linhas = [];
    for (const [k, q] of Object.entries(agr)) {
      if (q > 99) return e('quantidade_invalida');
      const p = produtosDe(l.user_id).find((x) => x.id === k && visivel(x)); if (!p) return e('produto_indisponivel');
      const d = p.dados;
      if (!String(d.nome || '').trim() || (num(d.valorVenda) || 0) <= 0) return e('produto_indisponivel');
      const est = num(d.estoque) || 0; if (q > est) return { ok: false, erro: 'sem_estoque', produto: String(d.nome).slice(0, 120), disponivel: est };
      const preco = Math.round(num(d.valorVenda) * 100); sub += preco * q;
      linhas.push({ id: p.id, nome: String(d.nome).slice(0, 120), qtd: q, preco_centavos: preco, unidade: un(d) });
    }
    if (sub < l.pedido_minimo_centavos) return { ok: false, erro: 'abaixo_do_minimo', minimo: l.pedido_minimo_centavos };
    let taxa = 0; let endereco = {};
    if (tipo === 'entrega') {
      if (!end || typeof end !== 'object' || Array.isArray(end)) return e('endereco_invalido');
      for (const f of ['rua', 'numero', 'bairro', 'cidade', 'complemento', 'referencia']) endereco[f] = limpaCtl(end[f]).slice(0, 120);
      if (endereco.rua.length < 2 || endereco.bairro.length < 2) return e('endereco_invalido');
      taxa = l.taxa_entrega_centavos;
    }
    const total = sub + taxa; if (total > 100000000) return e('carrinho_invalido');
    let trocoOk = null;
    if (pag === 'dinheiro' && troco != null) { if (troco < total || troco > 10000000) return e('troco_invalido'); trocoOk = troco; }
    const numero = meus.reduce((m, x) => Math.max(m, x.numero), 0) + 1;
    L.pedidos.push({ id: 'ped-' + (L.pedidos.length + 1) + '-' + Math.random().toString(36).slice(2, 8), user_id: l.user_id, numero, status: 'novo', cliente_nome: nome, cliente_telefone: tel, tipo, endereco, pagamento: pag, troco_para_centavos: trocoOk, obs, itens: linhas, subtotal_centavos: sub, taxa_entrega_centavos: taxa, total_centavos: total, criado_em: agora(), atualizado_em: agora() });
    return { ok: true, numero, total, subtotal: sub, taxa_entrega: taxa, tipo, pagamento: pag, itens: linhas, pix: pag === 'pix' ? pixDe(l.user_id) : null };
  }
  // Funções chamáveis sem login (anon) — as mesmas 3 liberadas no banco.
  function rpcPublico(nome, a) {
    if (nome === 'loja_publica') return ok(publica(String(a.p_slug)));
    if (nome === 'loja_fotos') return ok(fotos(String(a.p_slug), a.p_ids));
    if (nome === 'loja_criar_pedido') return ok(criarPedido(String(a.p_slug), a.p_cliente, a.p_itens, a.p_tipo, a.p_endereco, a.p_pagamento, a.p_troco_para == null ? null : a.p_troco_para, a.p_obs));
    return undefined;
  }
  function rpcLogado(nome, a, uid) {
    if (nome === 'loja_slug_livre') { const s = String(a.p_slug); return ok(SLUG.test(s) && !/--/.test(s) && !L.lojas.some((x) => x.slug === s && x.user_id !== uid)); }
    return undefined;
  }
  // Tabelas (PostgREST). Só o dono logado; o RLS limita ao que é dele.
  function db(token, req) {
    const uid = uidDoToken(token); const t = req.tabela;
    if (!uid) return erro('42501', `permission denied for table ${t}`);
    const filtros = (r) => (req.filtros || []).every((f) => (f.op === 'eq' ? String(r[f.col]) === String(f.val) : f.vals.map(String).includes(String(r[f.col]))));
    const saida = (rs) => ok(req.single ? (rs[0] ? JSON.parse(JSON.stringify(rs[0])) : null) : JSON.parse(JSON.stringify(rs)));
    if (t === 'lojas') {
      if (req.op === 'select') return saida(L.lojas.filter((r) => r.user_id === uid).filter(filtros));
      if (req.op === 'upsert') {
        const v = JSON.parse(JSON.stringify(req.rows[0])); v.user_id = uid;
        if (!SLUG.test(String(v.slug)) || /--/.test(v.slug)) return erro('23514', 'violates check constraint "lojas_slug_chk"');
        if (L.lojas.some((x) => x.slug === v.slug && x.user_id !== uid)) return erro('23505', 'duplicate key value violates unique constraint "lojas_slug_key"');
        if (!Array.isArray(v.pagamentos) || !v.pagamentos.every((p) => PAGS.includes(p))) return erro('23514', 'violates check constraint "lojas_pagamentos_chk"');
        if (!(v.taxa_entrega_centavos >= 0 && v.taxa_entrega_centavos <= 100000) || !(v.pedido_minimo_centavos >= 0 && v.pedido_minimo_centavos <= 1000000)) return erro('23514', 'violates check constraint');
        const i = L.lojas.findIndex((x) => x.user_id === uid);
        const base = { ativa: true, descricao: '', whatsapp: '', retirada: true, entrega: false, taxa_entrega_centavos: 0, pedido_minimo_centavos: 0, area_entrega: '' };
        if (i >= 0) L.lojas[i] = { ...L.lojas[i], ...v, user_id: uid, atualizado_em: agora() }; else L.lojas.push({ ...base, ...v, criado_em: agora(), atualizado_em: agora() });
        return saida(L.lojas.filter((r) => r.user_id === uid));
      }
    }
    if (t === 'pedidos_loja') {
      if (req.op === 'select') {
        let rs = L.pedidos.filter((r) => r.user_id === uid).filter(filtros);
        for (const [col, asc] of [...(req.ordens || [])].reverse()) rs = rs.map((r, i) => [r, i]).sort((a, b) => (a[0][col] < b[0][col] ? -1 : a[0][col] > b[0][col] ? 1 : a[1] - b[1]) * (asc ? 1 : -1)).map((x) => x[0]);
        if (req.faixa) rs = rs.slice(req.faixa[0], req.faixa[1] + 1);
        return saida(rs);
      }
      if (req.op === 'update') {   // só a coluna status (grant update (status))
        const campos = Object.keys(req.values || {}); if (campos.some((c) => c !== 'status')) return erro('42501', 'permission denied for table pedidos_loja');
        if (!STATUS.includes(req.values.status)) return erro('23514', 'violates check constraint "pedidos_loja_status_chk"');
        const alvo = L.pedidos.filter((r) => r.user_id === uid).filter(filtros); for (const r of alvo) { r.status = req.values.status; r.atualizado_em = agora(); }
        return saida(alvo);
      }
    }
    return erro('42501', `permission denied for table ${t}`);
  }
  return { rpcPublico, rpcLogado, db, estado: L };
}
module.exports = { criar };
