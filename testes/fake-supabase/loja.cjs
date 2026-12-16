// LOJA ONLINE SIMULADA (só para testes). Espelha supabase/migrations/0031_loja_online.sql e 0032_loja_pedidos_estoque.sql (7 situações, pagamento pendente/pago, reserva e baixa de estoque): tabelas lojas e pedidos_loja (cada dono só enxerga as suas;
// do pedido só se muda a situação) e as 4 funções loja_publica, loja_fotos, loja_criar_pedido e loja_slug_livre. O banco real é conferido por testes SQL próprios.
const SLUG = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
const UNIDADES = ['un', 'cx', 'pct', 'fd', 'dz', 'par', 'sc', 'kg', 'g', 'l', 'ml', 'm'];
const STATUS = ['novo', 'aguardando_pagamento', 'pago', 'preparando', 'pronto', 'saiu_entrega', 'finalizado', 'cancelado'];
const PASSA = { novo: ['aguardando_pagamento', 'pago', 'preparando', 'pronto', 'saiu_entrega', 'finalizado', 'cancelado'], aguardando_pagamento: ['pago', 'cancelado'], pago: ['preparando', 'pronto', 'saiu_entrega', 'finalizado', 'cancelado'], preparando: ['pronto', 'saiu_entrega', 'finalizado', 'cancelado'], pronto: ['preparando', 'saiu_entrega', 'finalizado', 'cancelado'], saiu_entrega: ['pronto', 'finalizado', 'cancelado'] };   // 0034: saiu_entrega só em pedido de entrega
// 0034: padrões e regras da personalização (espelham os checks do banco)
const TEMA0 = { cor_principal: '#7C3AED', cor_botao: '#7C3AED', cor_fundo: '#FFFFFF', fonte: 'padrao', layout: 'classico', estilo_produtos: 'grade', texto_cabecalho: '', texto_rodape: '', capa: '', endereco_loja: '', horario: '', instagram: '', banners: [], pagina: {} };
const IMG = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
// espelha loja_pagina_ok (0036)
function paginaInvalida(p) {
  const ok = (c) => c === true; const hex = /^#[0-9A-Fa-f]{6}$/; const o = (x) => x && typeof x === 'object' && !Array.isArray(x);
  if (!o(p) || JSON.stringify(p).length > 3000) return true;
  if (Object.keys(p).some((k) => !['modo', 'secoes', 'vantagens', 'cards', 'cabecalho', 'rodape', 'faixa_cor'].includes(k))) return true;
  if ('modo' in p && !['todos', 'personalizada'].includes(p.modo)) return true;
  for (const k of ['cabecalho', 'rodape']) if (k in p && !['claro', 'marca', 'escuro'].includes(p[k])) return true;
  if ('faixa_cor' in p && !hex.test(p.faixa_cor)) return true;
  if ('secoes' in p && (!Array.isArray(p.secoes) || p.secoes.length > 8 || p.secoes.some((e) => !o(e) || Object.keys(e).some((k) => !['id', 'ativo'].includes(k)) || !['categorias', 'vantagens', 'novidades', 'mais_vendidos', 'produtos'].includes(e.id) || typeof e.ativo !== 'boolean'))) return true;
  if ('vantagens' in p && (!Array.isArray(p.vantagens) || p.vantagens.length > 4 || p.vantagens.some((e) => !o(e) || Object.keys(e).some((k) => !['titulo', 'texto'].includes(k)) || typeof e.titulo !== 'string' || e.titulo.length > 40 || ('texto' in e && (typeof e.texto !== 'string' || e.texto.length > 80))))) return true;
  if ('cards' in p) { const c = p.cards; if (!o(c) || Object.keys(c).some((k) => !['formato', 'ajuste', 'cantos'].includes(k)) || ('formato' in c && !['quadrado', 'vertical'].includes(c.formato)) || ('ajuste' in c && !['recortar', 'inteira'].includes(c.ajuste)) || ('cantos' in c && !['arredondados', 'retos'].includes(c.cantos))) return true; }
  return !ok(true);
}
function temaInvalido(v) {
  if (v.pagina != null && paginaInvalida(v.pagina)) return 'lojas_pagina_ok';
  for (const k of ['cor_principal', 'cor_botao', 'cor_fundo']) if (v[k] != null && !/^#[0-9A-Fa-f]{6}$/.test(v[k])) return 'lojas_' + k + '_chk';
  if (v.fonte != null && !['padrao', 'serifada', 'arredondada', 'condensada'].includes(v.fonte)) return 'lojas_fonte_chk';
  if (v.layout != null && !['classico', 'compacto', 'centralizado'].includes(v.layout)) return 'lojas_layout_chk';
  if (v.estilo_produtos != null && !['grade', 'lista', 'grande'].includes(v.estilo_produtos)) return 'lojas_estilo_chk';
  if (v.texto_cabecalho != null && String(v.texto_cabecalho).length > 120) return 'lojas_texto_cabecalho_chk';
  if (v.texto_rodape != null && String(v.texto_rodape).length > 200) return 'lojas_texto_rodape_chk';
  if (v.endereco_loja != null && String(v.endereco_loja).length > 200) return 'lojas_endereco_chk';
  if (v.horario != null && String(v.horario).length > 200) return 'lojas_horario_chk';
  if (v.instagram != null && !/^[A-Za-z0-9._]{0,30}$/.test(v.instagram)) return 'lojas_instagram_chk';
  if (v.capa != null && !(v.capa === '' || (IMG.test(v.capa) && v.capa.length <= 150000))) return 'lojas_capa_chk';
  if (v.banners != null) {
    const b = v.banners;
    if (!Array.isArray(b) || b.length > 3 || JSON.stringify(b).length > 360000) return 'lojas_banners_ok';
    for (const e of b) { if (!e || typeof e !== 'object' || Object.keys(e).some((k) => !['imagem', 'titulo', 'texto'].includes(k)) || typeof e.imagem !== 'string' || !IMG.test(e.imagem) || (e.titulo != null && String(e.titulo).length > 60) || (e.texto != null && String(e.texto).length > 120)) return 'lojas_banners_ok'; }
  }
  return '';
}
const PAGS = ['pix', 'dinheiro', 'cartao', 'pix_online', 'cartao_online'];
const ONLINE = ['pix_online', 'cartao_online'];
const num = (v) => { if (v == null) return null; const s = String(v).trim().replace(',', '.'); return /^-?[0-9]+(\.[0-9]{1,25})?$/.test(s) ? Number(s) : null; };
const limpaCtl = (s) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
const erro = (code, message) => ({ data: null, error: { code, message } });
const ok = (data) => ({ data, error: null });

function criar(S, { uidDoToken, acessoDe, perfilDe, agoraMs }) {
  const L = { lojas: [], pedidos: [], conexoes: new Map(), eventos: new Set() }; S.loja = L;
  const agora = () => new Date(agoraMs()).toISOString();
  const doSlug = (slug) => { const l = L.lojas.find((x) => x.slug === slug); return l && l.ativa && acessoDe(l.user_id).liberado ? l : null; };
  const configDe = (uid) => { const r = S.tabelas.configuracoes.find((x) => x.user_id === uid && x.chave === 'novix-settings'); return r && r.valor && typeof r.valor === 'object' ? r.valor : null; };
  const produtosDe = (uid) => S.tabelas.produtos.filter((p) => p.user_id === uid);
  const visivel = (p) => String((p.dados || {}).lojaOculto == null ? '' : p.dados.lojaOculto) !== 'true';
  const pixDe = (uid) => { const c = configDe(uid); return c && String(c.pixKey || '').trim() ? { chave: String(c.pixKey).slice(0, 100), nome: String(c.pixNome || '').slice(0, 25), cidade: String(c.pixCidade || '').slice(0, 15) } : null; };
  // unidades comprometidas com pedidos em aberto que ainda não foram baixadas do estoque (mesma regra do banco: loja_reservado)
  const reservado = (uid, pid) => L.pedidos.filter((p) => p.user_id === uid && p.status !== 'cancelado' && !p.estoque_baixado_em && (!p.expira_em || Date.parse(p.expira_em) > agoraMs() || p.pagamento_status === 'pago'))
    .reduce((t, p) => t + p.itens.filter((i) => i.id === pid).reduce((a, i) => a + i.qtd, 0), 0);
  // pedidos online sem pagamento no prazo: cancelam e soltam o estoque (loja_expirar)
  const expirar = (uid) => { let n = 0; for (const p of L.pedidos) if (p.user_id === uid && p.status === 'aguardando_pagamento' && p.pagamento_status === 'pendente' && ONLINE.includes(p.pagamento) && p.expira_em && Date.parse(p.expira_em) < agoraMs()) { p.status = 'cancelado'; n++; } return n; };
  const un = (d) => (UNIDADES.includes(d.unidade) ? d.unidade : 'un');

  // 0036: ids de novidades (últimos cadastrados) e mais vendidos (soma de unidades vendidas), só de produtos que aparecem na loja
  function destaques(l, prods) {
    const vis = new Set(prods.map((p) => p.id)); const brutos = produtosDe(l.user_id);
    const nov = brutos.filter((p) => vis.has(p.id)).sort((a, b) => String(b.criado_em || '').localeCompare(String(a.criado_em || '')) || (a.id < b.id ? -1 : 1)).slice(0, 8).map((p) => p.id);
    const q = new Map(); for (const v of S.tabelas.vendas.filter((x) => x.user_id === l.user_id)) { const pid = v.produto_id || (v.dados || {}).produtoId; if (pid && vis.has(pid)) q.set(pid, (q.get(pid) || 0) + (num((v.dados || {}).quantidade) || 0)); }
    const top = [...q.entries()].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 8).map(([id]) => id);
    return { novidades: nov, mais_vendidos: top };
  }
  function publica(slug) {
    const l = doSlug(slug); if (!l) return { ok: false, erro: 'nao_encontrada' };
    const prods = produtosDe(l.user_id).filter((p) => visivel(p) && (num(p.dados.valorVenda) || 0) > 0 && String(p.dados.nome || '').trim() !== '').map((p) => {
      const d = p.dados;
      return { id: p.id, nome: String(d.nome || '').slice(0, 120), categoria: (String(d.categoria || '').trim() || 'Outros').slice(0, 60), marca: String(d.marca || '').slice(0, 60), descricao: limpaCtl(d.descricao).slice(0, 300), preco: Math.round(num(d.valorVenda) * 100), unidade: un(d), estoque: Math.min(Math.max((num(d.estoque) || 0) - reservado(l.user_id, p.id), 0), 999), foto: String(d.foto || '').startsWith('data:image/') };
    }).sort((a, b) => (a.categoria < b.categoria ? -1 : a.categoria > b.categoria ? 1 : a.nome < b.nome ? -1 : a.nome > b.nome ? 1 : 0)).slice(0, 500);
    const pix = l.pagamentos.includes('pix') ? pixDe(l.user_id) : null;
    return { ok: true, loja: { nome: l.nome, descricao: l.descricao, logo: l.logo || '', whatsapp: l.whatsapp, pagamentos: l.pagamentos.filter((x) => (x !== 'pix' || pix) && (!ONLINE.includes(x) || L.conexoes.has(l.user_id))), retirada: l.retirada, entrega: l.entrega, taxa_entrega: l.taxa_entrega_centavos, pedido_minimo: l.pedido_minimo_centavos, area_entrega: l.area_entrega, endereco_loja: l.endereco_loja || '', horario: l.horario || '', instagram: l.instagram || '', tema: { cor_principal: l.cor_principal || TEMA0.cor_principal, cor_botao: l.cor_botao || TEMA0.cor_botao, cor_fundo: l.cor_fundo || TEMA0.cor_fundo, fonte: l.fonte || 'padrao', layout: l.layout || 'classico', estilo_produtos: l.estilo_produtos || 'grade', texto_cabecalho: l.texto_cabecalho || '', texto_rodape: l.texto_rodape || '', tem_capa: !!l.capa, banners: (l.banners || []).length, pagina: l.pagina || {} } }, produtos: prods, destaques: destaques(l, prods) };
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
    const online = ONLINE.includes(pag); if (online && !L.conexoes.has(l.user_id)) return e('pagamento_indisponivel');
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
    expirar(l.user_id);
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
      const est = Math.max((num(d.estoque) || 0) - reservado(l.user_id, p.id), 0); if (q > est) return { ok: false, erro: 'sem_estoque', produto: String(d.nome).slice(0, 120), disponivel: est };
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
    L.pedidos.push({ id: require('crypto').randomUUID(), user_id: l.user_id, numero, status: online ? 'aguardando_pagamento' : 'novo', pagamento_status: 'pendente', pago_em: null, visto_em: null, estoque_baixado_em: null, estoque_devolvido_em: null, expira_em: online ? new Date(agoraMs() + 30 * 60e3).toISOString() : null, asaas_pagamento_id: null, asaas_fatura_url: null, precisa_estorno: false, cliente_nome: nome, cliente_telefone: tel, tipo, endereco, pagamento: pag, troco_para_centavos: trocoOk, obs, itens: linhas, subtotal_centavos: sub, taxa_entrega_centavos: taxa, total_centavos: total, criado_em: agora(), atualizado_em: agora() });
    const criado = L.pedidos[L.pedidos.length - 1];
    return { ok: true, id: criado.id, online, expira_em: criado.expira_em, numero, total, subtotal: sub, taxa_entrega: taxa, tipo, pagamento: pag, itens: linhas, pix: pag === 'pix' ? pixDe(l.user_id) : null };
  }
  // Funções chamáveis sem login (anon) — as mesmas 3 liberadas no banco.
  function rpcPublico(nome, a) {
    if (nome === 'loja_publica') return ok(publica(String(a.p_slug)));
    if (nome === 'loja_fotos') return ok(fotos(String(a.p_slug), a.p_ids));
    if (nome === 'loja_midia') { const l = doSlug(String(a.p_slug)); return ok(l ? { ok: true, capa: l.capa || '', banners: l.banners || [] } : { ok: false, erro: 'nao_encontrada' }); }
    if (nome === 'loja_criar_pedido') return ok(criarPedido(String(a.p_slug), a.p_cliente, a.p_itens, a.p_tipo, a.p_endereco, a.p_pagamento, a.p_troco_para == null ? null : a.p_troco_para, a.p_obs));
    if (nome === 'loja_pedido_situacao') { const p = L.pedidos.find((x) => x.id === String(a.p_id)); return ok(p ? { ok: true, numero: p.numero, status: p.status, pagamento_status: p.pagamento_status, total: p.total_centavos, pagamento: p.pagamento, expirado: (p.status === 'aguardando_pagamento' && p.pagamento_status === 'pendente' && !!p.expira_em && Date.parse(p.expira_em) < agoraMs()) || p.status === 'cancelado' } : { ok: false, erro: 'nao_encontrado' }); }
    return undefined;
  }
  function rpcLogado(nome, a, uid) {
    if (nome === 'loja_slug_livre') { const s = String(a.p_slug); return ok(SLUG.test(s) && !/--/.test(s) && !L.lojas.some((x) => x.slug === s && x.user_id !== uid)); }
    const meu = (id) => L.pedidos.find((p) => p.id === id && p.user_id === uid);
    const copia = (p) => JSON.parse(JSON.stringify(p));
    if (nome === 'loja_pedido_status') {
      const p = meu(a.p_id); if (!p) return ok({ ok: false, erro: 'nao_encontrado' });
      if (!(PASSA[p.status] || []).includes(a.p_status) || (a.p_status === 'saiu_entrega' && p.tipo !== 'entrega') || (ONLINE.includes(p.pagamento) && p.pagamento_status !== 'pago' && a.p_status !== 'cancelado')) return ok({ ok: false, erro: 'passagem_invalida' });
      if (a.p_status === 'pago' || (a.p_status === 'finalizado' && p.pagamento_status === 'pendente')) { p.pagamento_status = 'pago'; p.pago_em = p.pago_em || agora(); }
      p.status = a.p_status; p.visto_em = p.visto_em || agora(); p.atualizado_em = agora(); p.precisa_estorno = a.p_status === 'cancelado' && ONLINE.includes(p.pagamento) && p.pagamento_status === 'pago';
      return ok({ ok: true, pedido: copia(p) });
    }
    if (nome === 'loja_marcar_pago') {
      const p = meu(a.p_id); if (!p) return ok({ ok: false, erro: 'nao_encontrado' });
      if (p.status === 'cancelado') return ok({ ok: false, erro: 'passagem_invalida' });
      if (ONLINE.includes(p.pagamento)) return ok({ ok: false, erro: 'pagamento_online' });
      p.pagamento_status = 'pago'; p.pago_em = p.pago_em || agora(); p.visto_em = p.visto_em || agora();
      if (p.status === 'novo' || p.status === 'aguardando_pagamento') p.status = 'pago';
      p.atualizado_em = agora(); return ok({ ok: true, pedido: copia(p) });
    }
    if (nome === 'loja_asaas_status') { const c = L.conexoes.get(uid); return ok(c ? { conectado: true, ambiente: c.ambiente, conectado_em: agora() } : { conectado: false }); }
    if (nome === 'loja_expirar_meus') return ok(expirar(uid));
    if (nome === 'loja_estoque_pendente') {
      expirar(uid);
      return ok(L.pedidos.filter((p) => p.user_id === uid && ((p.pagamento_status === 'pago' && p.status !== 'cancelado' && !p.estoque_baixado_em) || (p.status === 'cancelado' && p.estoque_baixado_em && !p.estoque_devolvido_em)))
        .sort((x, y) => (x.criado_em < y.criado_em ? -1 : 1)).map((p) => ({ id: p.id, numero: p.numero, acao: p.status === 'cancelado' ? 'devolver' : 'baixar', itens: copia(p.itens), cliente_nome: p.cliente_nome, cliente_telefone: p.cliente_telefone, tipo: p.tipo, pagamento: p.pagamento, endereco: copia(p.endereco || null), subtotal_centavos: p.subtotal_centavos, taxa_entrega_centavos: p.taxa_entrega_centavos, total_centavos: p.total_centavos, pago_em: p.pago_em, criado_em: p.criado_em })));
    }
    if (nome === 'loja_estoque_confirmar') {
      const p = meu(a.p_id); if (a.p_acao !== 'baixar' && a.p_acao !== 'devolver') return ok({ ok: false, erro: 'acao_invalida' });
      if (a.p_acao === 'baixar' && p && p.pagamento_status === 'pago' && p.status !== 'cancelado' && !p.estoque_baixado_em) { p.estoque_baixado_em = agora(); return ok({ ok: true, itens: copia(p.itens) }); }
      if (a.p_acao === 'devolver' && p && p.status === 'cancelado' && p.estoque_baixado_em && !p.estoque_devolvido_em) { p.estoque_devolvido_em = agora(); return ok({ ok: true, itens: copia(p.itens) }); }
      return ok({ ok: false, erro: 'ja_processado' });
    }
    if (nome === 'loja_marcar_visto') {
      const ids = Array.isArray(a.p_ids) ? a.p_ids : []; let n = 0;
      for (const p of L.pedidos) if (p.user_id === uid && ids.includes(p.id) && !p.visto_em) { p.visto_em = agora(); n++; }
      return ok(n);
    }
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
        if (v.logo != null && String(v.logo).length > 60000) return erro('23514', 'violates check constraint "lojas_logo_chk"');
        if (!(v.taxa_entrega_centavos >= 0 && v.taxa_entrega_centavos <= 100000) || !(v.pedido_minimo_centavos >= 0 && v.pedido_minimo_centavos <= 1000000)) return erro('23514', 'violates check constraint');
        { const e = temaInvalido(v); if (e) return erro('23514', `violates check constraint "${e}"`); }
        const i = L.lojas.findIndex((x) => x.user_id === uid);
        const base = { ativa: true, descricao: '', logo: '', whatsapp: '', retirada: true, entrega: false, taxa_entrega_centavos: 0, pedido_minimo_centavos: 0, area_entrega: '', ...TEMA0 };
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
      // 0032: o dono não altera a tabela direto — só pelas funções loja_pedido_status / loja_marcar_pago (UPDATE de status foi revogado)
    }
    return erro('42501', `permission denied for table ${t}`);
  }
  // ---- Edge Function "loja-asaas": roda o CÓDIGO REAL (supabase/functions/loja-asaas/logica.mjs) com o Asaas SIMULADO e as portas de banco abaixo, que espelham a migração 0033 ----
  let ASAAS = null;
  async function pronto() {
    if (ASAAS) return ASAAS;
    const path = require('path'), url = require('url');
    const logica = await import(url.pathToFileURL(path.join(__dirname, '..', '..', 'supabase', 'functions', 'loja-asaas', 'logica.mjs')).href);
    const sim = await import(url.pathToFileURL(path.join(__dirname, 'asaas.mjs')).href);
    ASAAS = { logica, sim: sim.criarAsaasSimulado({ agoraMs }) }; L.asaas = ASAAS.sim; return ASAAS;
  }
  const copia = (x) => JSON.parse(JSON.stringify(x));
  const portaDb = {
    async pedido(id) { const p = L.pedidos.find((x) => x.id === id); return p ? copia(p) : null; },
    async lerConexao(u) { const c = L.conexoes.get(u); return c ? { ...c } : null; },
    async guardarConexao(u, chave, token, ambiente, webhook_id) { L.conexoes.set(u, { chave, token, ambiente, webhook_id }); },
    async removerConexao(u) { const c = L.conexoes.get(u); L.conexoes.delete(u); for (const l of L.lojas) if (l.user_id === u) l.pagamentos = l.pagamentos.filter((x) => !ONLINE.includes(x)); return c ? c.webhook_id : null; },
    async vincular(id, pg, fatura) { const p = L.pedidos.find((x) => x.id === id); if (p && !p.asaas_pagamento_id) { p.asaas_pagamento_id = pg; p.asaas_fatura_url = fatura; } return p ? p.asaas_pagamento_id : null; },
    async confirmar(id, pg, valor) {
      const p = L.pedidos.find((x) => x.id === id); if (!p) return { ok: false, erro: 'pedido_inexistente' };
      if (!ONLINE.includes(p.pagamento) || !p.asaas_pagamento_id || p.asaas_pagamento_id !== pg) return { ok: false, erro: 'pagamento_divergente' };
      if (valor == null || valor < p.total_centavos) return { ok: false, erro: 'valor_menor' };
      if (p.pagamento_status === 'pago' || p.pagamento_status === 'estornado') return { ok: true, repetido: true, status: p.status };
      if (p.status === 'cancelado' && !(p.expira_em && Date.parse(p.expira_em) < agoraMs())) { p.pagamento_status = 'pago'; p.pago_em = agora(); p.precisa_estorno = true; p.visto_em = null; return { ok: true, reaberto: false, precisa_estorno: true }; }   // cancelado à mão pelo dono
      if (p.status === 'cancelado') {   // venceu sozinho e o pagamento chegou depois do prazo: reabre só se ainda houver estoque para tudo
        const falta = p.itens.some((it) => { const pr = produtosDe(p.user_id).find((x) => x.id === it.id); return !pr || Math.max((num(pr.dados.estoque) || 0) - reservado(p.user_id, pr.id), 0) < it.qtd; });
        if (falta) { p.pagamento_status = 'pago'; p.pago_em = agora(); p.precisa_estorno = true; p.visto_em = null; return { ok: true, reaberto: false, precisa_estorno: true }; }
      }
      p.pagamento_status = 'pago'; p.pago_em = agora(); p.status = 'pago'; p.expira_em = null; p.visto_em = null; p.precisa_estorno = false; return { ok: true, status: 'pago' };
    },
    async estornar(id, pg) {
      const p = L.pedidos.find((x) => x.id === id); if (!p) return { ok: false, erro: 'pedido_inexistente' };
      if (!p.asaas_pagamento_id || p.asaas_pagamento_id !== pg) return { ok: false, erro: 'pagamento_divergente' };
      if (p.pagamento_status === 'estornado') return { ok: true, repetido: true };
      p.pagamento_status = 'estornado'; p.precisa_estorno = false; p.visto_em = null; if (!['finalizado', 'cancelado'].includes(p.status)) p.status = 'cancelado'; return { ok: true };
    },
    async eventoVisto(e) { return L.eventos.has(e); },
    async registrarEvento(e) { L.eventos.add(e); },
    async nomeLoja(u) { const l = L.lojas.find((x) => x.user_id === u); return l ? l.nome : ''; },
  };
  async function funcao(uid, body) {
    const { logica, sim } = await pronto(); const b = body && typeof body === 'object' ? body : {};
    if (b.acao === 'cobrar') return ok(await logica.acaoCobrar({ corpo: b, db: portaDb, asaas: sim.asaas, agoraMs: agoraMs() }));
    if (!uid) return { data: null, error: { message: 'Invalid JWT', status: 401 } };
    const email = (S.usuarios && S.usuarios.get(uid) && S.usuarios.get(uid).email) || 'dono@teste.com';
    if (b.acao === 'desconectar') return ok(await logica.acaoDesconectar({ user: { id: uid, email }, db: portaDb, asaas: sim.asaas }));
    if (b.acao === 'conectar') { if (!acessoDe(uid).liberado) return ok({ ok: false, erro: 'sem_acesso' }); return ok(await logica.acaoConectar({ user: { id: uid, email }, corpo: b, urlWebhook: 'https://fake.supabase.co/functions/v1/loja-asaas/webhook', db: portaDb, asaas: sim.asaas })); }
    return ok({ ok: false, erro: 'acao' });
  }
  // chamada do Asaas ao webhook (usada pelos testes): { status, corpo }
  async function webhook(corpo, token) { const { logica, sim } = await pronto(); return logica.tratarWebhook({ token, texto: typeof corpo === 'string' ? corpo : JSON.stringify(corpo), db: portaDb, asaas: sim.asaas }); }
  return { rpcPublico, rpcLogado, db, funcao, webhook, pronto, estado: L };
}
module.exports = { criar };
