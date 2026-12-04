// Parte do servidor SIMULADO que cuida de assinaturas. O webhook é o CÓDIGO REAL (supabase/functions/abacatepay-webhook/logica.mjs) rodando
// sobre um banco em memória (testes/repo_memoria_assinaturas.mjs) cujos perfis SÃO as linhas do servidor simulado. As funções admin
// aqui são simplificações para provar as TELAS; as funções SQL reais foram testadas à parte no banco do projeto (com rollback).
const path = require('path'); const url = require('url');
const imp = (...p) => import(url.pathToFileURL(path.join(__dirname, '..', '..', ...p)).href);


async function criar(S, { perfilDe, agoraMs, uidDoToken }) {
  const L = await imp('supabase', 'functions', 'abacatepay-webhook', 'logica.mjs');
  const A = await imp('supabase', 'functions', 'assinatura-acoes', 'acoes.mjs');
  const M = await imp('testes', 'repo_memoria_assinaturas.mjs');
  const CA = await imp('testes', 'corpo_abacatepay.mjs'); const SEGREDO = CA.SEGREDO_WEBHOOK;
  const { w, repo } = M.criarMundo({ usuarios: [] });
  const sync = () => { w.agora = new Date(agoraMs()).toISOString(); w.cfg.dias_tolerancia = S.config.tolerancia; for (const p of S.tabelas.perfis) if (!w.perfis[p.user_id] || w.perfis[p.user_id] !== p) w.perfis[p.user_id] = p; };
  const ctx = { L, A, w, repo, SEGREDO, sync };
  ctx.planos = () => w.planos;
  // ---- webhook: assina como o AbacatePay (secret + HMAC-SHA256 base64 do corpo cru) e chama o tratador real
  ctx.corpo = CA.corpoAbacate;
  ctx.webhook = async (corpo, { assinar = true, segredo = SEGREDO } = {}) => {
    sync(); const bruto = JSON.stringify(corpo); const headers = assinar ? CA.assinarAbacate(bruto, { segredo }) : {};
    return L.tratarWebhook({ rawBody: bruto, headers, segredo: SEGREDO, chavePublica: CA.CHAVE_PUBLICA_ABACATEPAY, repo, agora: w.agora });
  };
  // ---- RPCs do cliente
  ctx.rpc = (nome, args, uid) => {
    sync(); const p = perfilDe(uid);
    switch (nome) {
      case 'inova_iniciar_checkout': {
        const ciclo = args.p_ciclo || 'mensal'; if (!['mensal', 'semestral', 'anual'].includes(ciclo)) return { data: null, error: { message: 'plano_invalido' } };
        const pl = w.planos.find((x) => x.plano === args.p_plano && (x.ciclo || 'mensal') === ciclo && x.ativo); if (!pl) return { data: null, error: { message: 'plano_invalido' } };
        const produto = (S.config.ciclosSemLink && ciclo !== 'mensal') ? null : (pl.produtos || [])[0];
        if (!produto) return { data: null, error: { message: 'checkout_nao_configurado' } };
        const tok = ('tk' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2) + 'aaaaaaaaaaaaaaaa').slice(0, 32);
        w.checkouts[tok] = { user_id: uid, plano: pl.plano, ciclo, origem: p.origem || null, status: 'iniciado' };
        return { data: { token: tok, produto, plano: pl.plano, ciclo, nome_plano: pl.nome, valor_centavos: pl.valor_centavos, origem: p.origem || null, email: p.email, nome: p.nome, telefone: p.telefone || null }, error: null };
      }
      case 'inova_meu_plano': {
        const subs = w.assinaturas.filter((s) => s.user_id === uid); const s = subs.at(-1);
        return { data: {
          acesso: null, assinatura: s ? { plano: s.plano, nome: w.planos.find((x) => x.plano === s.plano).nome, status: s.status, valor_centavos: s.valor_centavos, ciclo: s.ciclo || 'mensal', contratada_em: s.contratada_em, ultima_cobranca_em: s.ultima_cobranca_em, proxima_renovacao: s.proxima_renovacao, acesso_ate: s.acesso_ate, cancelada_em: s.cancelada_em, atraso_desde: s.atraso_desde } : null,
          pagamentos: w.pagamentos.filter((g) => g.user_id === uid).map((g) => ({ status: g.status, valor_centavos: g.valor_centavos, metodo: g.metodo, tipo_evento: null, em: g.em, plano: g.plano })).reverse(),
          teste: { inicio: p.teste_inicio || null, ate: p.teste_ate || null }, planos: w.planos.filter((x) => x.ativo && !x.ciclo).map((x) => ({ plano: x.plano, nome: x.nome, valor_centavos: x.valor_centavos })), ciclos: w.planos.filter((x) => x.ativo && x.ciclo).map((x) => ({ plano: x.plano, ciclo: x.ciclo, valor_centavos: x.valor_centavos })),
          cancelamento_solicitado: (S.cancelamentos || []).some((c) => c.user_id === uid), limitar_plano_inicial: S.config.limitarInicial }, error: null };
      }
      case 'inova_sou_admin': return { data: S.config.admins.includes(uid), error: null };
    }
    if (/^admin_/.test(nome)) {
      if (!S.config.admins.includes(uid)) return { data: null, error: { message: 'sem_permissao' } };
      const base = () => S.tabelas.perfis.map((q) => {
        const s = w.assinaturas.filter((x) => x.user_id === q.user_id).at(-1); const t = Date.parse(w.agora);
        let situacao = s ? s.status : q.teste_ate && Date.parse(q.teste_ate) > t ? 'em_teste' : q.teste_inicio ? 'teste_expirado' : Object.values(w.checkouts).some((c) => c.user_id === q.user_id) ? 'aguardando_pagamento' : 'sem_plano';
        return { user_id: q.user_id, nome: q.nome, email: q.email, telefone: q.telefone || null, origem: q.origem || null, criado_em: q.criado_em, teste_inicio: q.teste_inicio || null, teste_ate: q.teste_ate || null, assinante_ate: q.assinante_ate || null, plano: s ? s.plano : q.plano || null, plano_acesso: q.plano || null, valor_centavos: s ? s.valor_centavos : null, ciclo: s ? s.ciclo || 'mensal' : null, status: s ? s.status : null, situacao, vigente: !!q.assinante_ate && Date.parse(q.assinante_ate) > t, teste_permitido: q.teste_permitido !== false, proxima_renovacao: s ? s.proxima_renovacao : null };
      });
      if (nome === 'admin_assinaturas_resumo') {
        const b = base(); const c = (f) => b.filter(f).length; const org = (o) => ({ cadastros: c((x) => x.origem === o), assinantes: c((x) => x.origem === o && x.status && !['reembolsada', 'contestada'].includes(x.status)) });
        return { data: { total_clientes: b.length, em_teste: c((x) => x.situacao === 'em_teste'), testes_vencendo: c((x) => x.situacao === 'em_teste' && Date.parse(x.teste_ate) < Date.parse(w.agora) + 2 * 86400000), testes_expirados: c((x) => x.situacao === 'teste_expirado'), aguardando_pagamento: c((x) => x.situacao === 'aguardando_pagamento' && !x.vigente), assinaturas_ativas: c((x) => x.situacao === 'ativa'),
          plano_inicial: c((x) => x.vigente && x.plano_acesso === 'inicial'), plano_medio: c((x) => x.vigente && x.plano_acesso === 'medio'), plano_avancado: c((x) => x.vigente && x.plano_acesso === 'avancado'), atrasadas: c((x) => x.situacao === 'em_atraso'), canceladas: c((x) => x.situacao === 'cancelada'), reembolsadas: c((x) => x.situacao === 'reembolsada'), contestadas: c((x) => x.situacao === 'contestada'),
          mrr_centavos: b.filter((x) => x.situacao === 'ativa').reduce((a, x) => a + Math.round((x.valor_centavos || 0) / ({ semestral: 6, anual: 12 }[x.ciclo] || 1)), 0), mrr_em_risco_centavos: 0, origens: { site: org('site'), whatsapp: org('whatsapp'), outro: org('outro'), desconhecida: { cadastros: c((x) => !x.origem), assinantes: 0 } },
          reembolsos_valor_centavos: w.pagamentos.filter((g) => g.status === 'reembolsado').reduce((a, g) => a + (g.valor_centavos || 0), 0), pendencias: Object.values(w.eventos).filter((e) => ['erro', 'vinculo_pendente', 'oferta_desconhecida'].includes(e.resultado) && !e.resolvido).length }, error: null };
      }
      if (nome === 'admin_clientes_lista') {
        const bu = String(args.p_busca || '').toLowerCase(); const dig = bu.replace(/\D/g, '');
        const f = base().filter((x) => (!bu || (x.nome || '').toLowerCase().includes(bu) || (x.email || '').toLowerCase().includes(bu) || (dig && (x.telefone || '').includes(dig))) && (!args.p_plano || x.plano === args.p_plano) && (!args.p_situacao || x.situacao === args.p_situacao) && (!args.p_desde || x.criado_em >= args.p_desde) && (!args.p_ate || x.criado_em <= args.p_ate));
        return { data: { total: f.length, itens: f.slice(args.p_offset || 0, (args.p_offset || 0) + (args.p_limite || 50)) }, error: null };
      }
      if (nome === 'admin_cliente_historico') {
        const u = args.p_user; return { data: { cliente: base().find((x) => x.user_id === u) || null, assinaturas: w.assinaturas.filter((s) => s.user_id === u).map((s) => ({ ...s, criado_em: s.contratada_em })), pagamentos: w.pagamentos.filter((g) => g.user_id === u), eventos: Object.values(w.eventos).filter((e) => e.user_id === u).map((e) => ({ chave: e.chave, tipo: e.tipo, resultado: e.resultado, motivo: e.motivo, alertas: e.alertas, em: w.agora })),
          checkouts: Object.values(w.checkouts).filter((c) => c.user_id === u).map((c) => ({ plano: c.plano, origem: c.origem, status: c.status, em: w.agora })), cancelamentos: (S.cancelamentos || []).filter((c) => c.user_id === u).map((c) => ({ status: c.status, em: w.agora })) }, error: null };
      }
      if (nome === 'admin_alertas') return { data: Object.values(w.eventos).filter((e) => (['erro', 'vinculo_pendente', 'oferta_desconhecida'].includes(e.resultado) || (e.alertas || []).length) && !e.resolvido).map((e) => ({ chave: e.chave, tipo: e.tipo, resultado: e.resultado, motivo: e.motivo, alertas: e.alertas || [], erro: e.erro || null, em: w.agora, user_id: e.user_id || null, email: e.ev && e.ev.email, nome: e.ev && e.ev.nome, oferta: e.ev && e.ev.ofertaId, produto: e.ev && e.ev.produtoId, valor_centavos: e.ev && e.ev.valorCentavos, assinatura: e.ev && e.ev.assinaturaId })), error: null };
      if (nome === 'admin_seguranca_resumo') { const ev = S.segEventos || (S.segEventos = [{ id: 2, em: w.agora, tipo: 'acesso_alterado', gravidade: 'alta', user_id: 'aaaaaaaa-1111-2222-3333-444444444444', ator: null, detalhe: { plano: 'avancado', origem: 'cakto' } }, { id: 1, em: w.agora, tipo: 'login_bloqueado', gravidade: 'media', user_id: null, ator: null, detalhe: { falhas: 5 } }]);
        return { data: { eventos_24h: ev.length, alta_7d: ev.filter((e) => e.gravidade === 'alta').length, media_7d: ev.filter((e) => e.gravidade === 'media').length, logins_bloqueados_7d: ev.filter((e) => e.tipo === 'login_bloqueado').length, webhooks_recusados_7d: 0, logins_24h: 3, logins_7d: 9, hook_de_senha_ativo: false, por_tipo: {} }, error: null }; }
      if (nome === 'admin_seguranca_eventos') { const ev = S.segEventos || []; return { data: ev.filter((e) => !args.p_tipo || e.tipo === args.p_tipo).slice(0, args.p_limite || 50), error: null }; }
      if (nome === 'admin_resolver_alerta') { if (w.eventos[args.p_chave]) w.eventos[args.p_chave].resolvido = true; return { data: null, error: null }; }
      if (nome === 'admin_planos_config') return { data: { planos: w.planos.filter((x) => !x.ciclo).map((x) => ({ ...x, checkout_url: x.checkout_url || '' })), ciclos: w.planos.filter((x) => x.ciclo).map((x) => ({ ...x, checkout_url: x.checkout_url || '' })), config: { dias_tolerancia: S.config.tolerancia, folga_renovacao_horas: 24, teste_habilitado: S.config.testeHabilitado, teste_dias: 7, limitar_plano_inicial: S.config.limitarInicial } }, error: null };
      if (nome === 'admin_salvar_plano') { if ((args.p_produtos || []).some((x) => x && !/^[A-Za-z0-9_-]{4,80}$/.test(String(x).trim()))) return { data: null, error: { message: 'produto_invalido' } }; const x = w.planos.find((q) => q.plano === args.p_plano && !q.ciclo); Object.assign(x, { checkout_url: '', ofertas: [], produtos: args.p_produtos.map((s) => s.trim()), ativo: args.p_ativo }); return { data: null, error: null }; }
      if (nome === 'admin_salvar_ciclo') { if ((args.p_produtos || []).some((x) => x && !/^[A-Za-z0-9_-]{4,80}$/.test(String(x).trim()))) return { data: null, error: { message: 'produto_invalido' } }; const x = w.planos.find((q) => q.plano === args.p_plano && q.ciclo === args.p_ciclo); if (!x) return { data: null, error: { message: 'plano_invalido' } }; Object.assign(x, { checkout_url: '', ofertas: [], produtos: args.p_produtos.map((s) => s.trim()), ativo: args.p_ativo }); return { data: null, error: null }; }
      if (nome === 'admin_salvar_config') { S.config.tolerancia = args.p_dias_tolerancia; S.config.testeHabilitado = args.p_teste_habilitado; S.config.limitarInicial = args.p_limitar_inicial; return { data: null, error: null }; }
      if (nome === 'admin_definir_teste') { const q = perfilDe(args.p_user); if (q) q.teste_permitido = args.p_permitido; return { data: null, error: null }; }
    }
    return undefined;
  };
  // ---- Edge Function assinatura-acoes (código REAL de acoes.mjs)
  ctx.funcao = async (uid, body) => {
    sync(); S.cancelamentos = S.cancelamentos || [];
    const admin = S.config.admins.includes(uid);
    if (body.acao === 'cancelar') {
      const api = { configurada: !!S.config.abacateApi, cancelarAssinatura: async (id) => { S.cancelamentosApi = (S.cancelamentosApi || []).concat(id); return { ok: true }; } };
      const r2 = { ...repo, cancelamentoRecente: async (u) => S.cancelamentos.some((c) => c.user_id === u), registrarCancelamento: async (c) => { S.cancelamentos.push(c); } };
      return A.cancelarMinhaAssinatura({ uid, repo: r2, api });
    }
    if (body.acao === 'vincular' || body.acao === 'reprocessar') {
      if (!admin) return { ok: false, erro: 'sem_permissao' };
      return A.reprocessarEvento({ chave: body.chave, usuarioId: body.acao === 'vincular' ? body.user_id : null, repo: { ...repo, eventoPorChave: async (c) => w.eventos[c] || null, usuarioExiste: async (u) => !!perfilDe(u) }, processarEvento: L.processarEvento, agora: w.agora });
    }
    return { ok: false, erro: 'acao' };
  };
  // ---- Edge Function abacatepay-checkout: o banco gera o token e o "servidor" devolve o link do AbacatePay (aqui simulado)
  ctx.checkoutFuncao = async (uid, body) => {
    const r = ctx.rpc('inova_iniciar_checkout', { p_plano: body.plano, p_ciclo: body.ciclo || 'mensal' }, uid);
    if (r.error) return { ok: false, erro: /nao_configurado|plano_invalido|muitas/.test(r.error.message) ? r.error.message : 'interno' };
    const d = r.data; w.checkouts[d.token].produto = d.produto; w.checkouts[d.token].gateway_checkout_id = 'bill_' + d.token; w.checkouts[d.token].gateway_cliente_email = d.email;
    return { ok: true, url: 'https://app.abacatepay.com/pay/bill_' + d.token, plano: d.plano, ciclo: d.ciclo, nome_plano: d.nome_plano, valor_centavos: d.valor_centavos };
  };
  ctx.setupFuncao = async (uid) => {
    if (!S.config.admins.includes(uid)) return { ok: false, erro: 'sem_permissao' };
    if (!S.config.abacateApi) return { ok: false, erro: 'abacatepay_sem_chave' };
    const itens = w.planos.map((p) => { p.produtos = ['prod_' + p.plano + '_' + (p.ciclo || 'mensal') + '_ok']; return { plano: p.plano, ciclo: p.ciclo || 'mensal', situacao: 'criado', produto: p.produtos[0] }; });
    return { ok: true, itens };
  };
  return ctx;
}
module.exports = { criar };
