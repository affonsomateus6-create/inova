// LÓGICA PURA do webhook da AbacatePay (sem rede, sem banco): roda igual na Edge Function (Deno) e nos testes (Node).
// Regras de ouro:
//  1. Só o webhook AUTENTICADO (secret + assinatura HMAC) muda plano/status. A página de retorno do checkout NUNCA libera nada.
//  2. O mesmo evento reenviado não faz nada duas vezes (chave de idempotência + índice único no banco).
//  3. Evento fora de ordem não "ressuscita" assinatura encerrada; produto desconhecido NUNCA libera acesso.
//  4. Recusa de cobrança não bloqueia na hora: marca atraso e vale a tolerância configurada (padrão 3 dias).
//  5. Evento de TESTE (devMode) é ignorado em produção, a menos que ABACATEPAY_ACEITAR_TESTE=1.
// Documentação usada (docs.abacatepay.com): eventos subscription.* e checkout.*, X-Webhook-Secret + X-Webhook-Signature (base64),
// resposta 2xx em até 30 s, reenvio automático só em 5xx/408/429/timeout (401/4xx NÃO são reenviados), o mesmo "id" nos reenvios.
// Obs.: os nomes das colunas "cakto_*" do banco foram mantidos por compatibilidade; hoje guardam os IDs do AbacatePay (subs_..., pagamento).

export const EVENTOS_CONHECIDOS = ['purchase_approved', 'purchase_refused', 'pix_gerado', 'boleto_gerado', 'picpay_gerado', 'openfinance_nubank_gerado',
  'refund', 'refund_requested', 'chargeback', 'dispute_defense_requested', 'subscription_created', 'subscription_canceled', 'subscription_renewed',
  'subscription_renewal_refused', 'subscription_paused', 'subscription_resumed', 'subscription_late', 'subscription_late_recovered', 'checkout_abandonment'];
const PENDENTES = ['pix_gerado', 'boleto_gerado', 'picpay_gerado', 'openfinance_nubank_gerado'];
const TERMINAIS = ['reembolsada', 'contestada', 'encerrada'];
const EXIGEM_USUARIO = ['purchase_approved', 'purchase_refused', 'subscription_created', 'subscription_canceled', 'subscription_renewed', 'subscription_renewal_refused',
  'subscription_paused', 'subscription_resumed', 'subscription_late', 'subscription_late_recovered', 'refund', 'chargeback', ...PENDENTES];

// ---------- utilidades ----------
const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
export async function sha256Hex(dados) { return hex(await crypto.subtle.digest('SHA-256', typeof dados === 'string' ? enc.encode(dados) : dados)); }
export async function hmacHex(segredo, dados) {
  const k = await crypto.subtle.importKey('raw', enc.encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, dados));
}
export function igualSeguro(a, b) {            // tempo constante (não vaza onde a comparação falhou)
  a = String(a); b = String(b); let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}
export function somarMeses(dataIso, n) {        // 31/jan + 1 mês = 28 ou 29/fev (UTC)
  const d = new Date(dataIso); const dia = d.getUTCDate();
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n);
  const ultimo = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(dia, ultimo));
  return d.toISOString();
}
export function centavos(v) {                    // dinheiro em centavos inteiros; formato desconhecido => null (nunca "adivinha")
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 100) : null;
  const s = String(v).trim().replace(/^R\$\s*/i, '');
  if (/^-?\d+(\.\d+)?$/.test(s)) return Math.round(parseFloat(s) * 100);
  if (/^-?\d{1,3}(\.\d{3})*,\d{1,2}$/.test(s) || /^-?\d+,\d{1,2}$/.test(s)) return Math.round(parseFloat(s.replace(/\./g, '').replace(',', '.')) * 100);
  return null;
}
const ehObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const txt = (v) => (v === null || v === undefined || v === '' ? null : String(v));
const dataIso = (v) => { if (!v) return null; const d = new Date(v); return Number.isNaN(d.getTime()) ? null : d.toISOString(); };
const maxIso = (a, b) => (!a ? b : !b ? a : new Date(a) > new Date(b) ? a : b);
const emailNorm = (e) => String(e || '').trim().toLowerCase();
const TOKEN_OK = /^[A-Za-z0-9]{16,64}$/;

// ---------- 1) Autenticidade (AbacatePay: secret do webhook + assinatura HMAC-SHA256 em base64 do corpo CRU) ----------
// Duas provas, as duas obrigatórias (docs.abacatepay.com/pages/notificacoes/seguranca):
//   a) SECRET: header X-Webhook-Secret (ou ?webhookSecret= na URL) igual ao que você definiu ao criar o webhook => prova a ORIGEM;
//   b) ASSINATURA: header X-Webhook-Signature = base64(HMAC-SHA256(corpo cru, chave pública da AbacatePay)) => prova que o corpo NÃO foi alterado.
// rawBody = bytes EXATOS recebidos (nunca o JSON reserializado). Qualquer falha => 401 e nada é liberado.
export async function hmacBase64(chave, dados) {
  const k = await crypto.subtle.importKey('raw', enc.encode(chave), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const b = new Uint8Array(await crypto.subtle.sign('HMAC', k, dados));
  let s = ''; for (const x of b) s += String.fromCharCode(x);
  return btoa(s);
}
export async function verificarWebhook({ rawBody, headers, query, segredo, chavePublica }) {
  if (!segredo) return { ok: false, erro: 'secret_nao_configurado' };
  if (!chavePublica) return { ok: false, erro: 'chave_publica_nao_configurada' };
  const h = {};
  for (const [k, v] of (headers instanceof Headers ? headers.entries() : Object.entries(headers || {}))) h[k.toLowerCase()] = Array.isArray(v) ? v[0] : v;
  const bruto = typeof rawBody === 'string' ? enc.encode(rawBody) : rawBody;
  const recebido = h['x-webhook-secret'] ?? (query && (query.webhookSecret ?? (typeof query.get === 'function' ? query.get('webhookSecret') : undefined)));
  if (typeof recebido !== 'string' || !recebido) return { ok: false, erro: 'secret_ausente' };
  if (!igualSeguro(recebido, segredo)) return { ok: false, erro: 'secret_invalido' };
  const sig = h['x-webhook-signature'];
  if (typeof sig !== 'string' || !sig.trim()) return { ok: false, erro: 'assinatura_ausente' };
  const esperado = await hmacBase64(chavePublica, bruto);
  return igualSeguro(esperado, sig.trim()) ? { ok: true, metodo: 'secret+assinatura' } : { ok: false, erro: 'assinatura_invalida' };
}

// ---------- 2) Evento normalizado (NUNCA guarda o secret nem dados de cartão) ----------
// Os eventos da AbacatePay são traduzidos para os tipos internos que as regras de decidir() já entendem:
//   subscription.completed -> purchase_approved (1ª cobrança paga: ativa)       subscription.renewed -> subscription_renewed
//   subscription.payment_failed -> subscription_renewal_refused (marca atraso)  subscription.trial_started -> subscription_created (NÃO libera)
//   subscription.cancelled -> subscription_canceled | refund (reembolso pelo portal) | chargeback (disputa)
//   checkout.refunded / checkout.disputed de assinatura -> refund / chargeback; checkout.completed é IGNORADO (a assinatura é tratada só pelos eventos subscription.*)
const FREQ_CICLO = { MONTHLY: 'mensal', SEMIANNUALLY: 'semestral', ANNUALLY: 'anual' };
const CAUSA_REEMBOLSO = /reembolso/i;
export function normalizarEvento(corpo, hashCorpo = '') {
  if (!ehObj(corpo) || typeof corpo.event !== 'string') return { ok: false, erro: 'corpo_sem_evento' };
  const data = ehObj(corpo.data) ? corpo.data : {};
  const sub = ehObj(data.subscription) ? data.subscription : {};
  const cli = ehObj(data.customer) ? data.customer : {};
  const chk = ehObj(data.checkout) ? data.checkout : {};
  const pag = ehObj(data.payment) ? data.payment : {};
  const nome = corpo.event;
  const item = Array.isArray(chk.items) && ehObj(chk.items[0]) ? chk.items[0] : {};
  const ehAssinaturaChk = chk.frequency === 'SUBSCRIPTION';
  const causa = txt(sub.cancelledDueTo);
  let tipo = nome, motivoIgnorar = null;
  switch (nome) {
    case 'subscription.completed': tipo = 'purchase_approved'; break;
    case 'subscription.trial_started': tipo = 'subscription_created'; break;
    case 'subscription.renewed': tipo = 'subscription_renewed'; break;
    case 'subscription.payment_failed': tipo = 'subscription_renewal_refused'; break;
    case 'subscription.cancelled':
      tipo = causa && /^dispute_opened$/i.test(causa) ? 'chargeback' : causa && CAUSA_REEMBOLSO.test(causa) ? 'refund' : 'subscription_canceled'; break;
    case 'checkout.refunded': if (ehAssinaturaChk) tipo = 'refund'; else motivoIgnorar = 'checkout_avulso'; break;
    case 'checkout.disputed': if (ehAssinaturaChk) tipo = 'chargeback'; else motivoIgnorar = 'checkout_avulso'; break;
    case 'checkout.completed': motivoIgnorar = 'tratado_pelos_eventos_de_assinatura'; break;
    case 'subscription.plan_changed': motivoIgnorar = 'troca_de_plano_nao_usada'; break;
    default: break;
  }
  const idLog = txt(corpo.id);
  const periodoRef = txt(pag.id) || txt(chk.id) || txt(sub.id);
  const tentativa = data.retryNumber !== undefined && data.retryNumber !== null ? ':r' + data.retryNumber : '';
  const base = nome === 'subscription.cancelled' ? (txt(sub.id) || idLog) : (periodoRef || idLog || ('h' + String(hashCorpo).slice(0, 24)));
  const chave = `abacatepay:${nome}:${base}${tentativa}`.replace(/[^A-Za-z0-9:_.-]/g, '-').slice(0, 200);
  let token = txt(chk.externalId) || txt(pag.externalId) || (ehObj(chk.metadata) ? txt(chk.metadata.token) : null);
  if (token && !TOKEN_OK.test(token)) token = null;                   // vem de fora: só aceita o formato que NÓS geramos
  const metodo = txt(sub.method) || (Array.isArray(pag.methods) ? txt(pag.methods[0]) : null);
  const valor = Number.isInteger(sub.amount) ? sub.amount : Number.isInteger(pag.paidAmount) ? pag.paidAmount : Number.isInteger(pag.amount) ? pag.amount : Number.isInteger(chk.amount) ? chk.amount : null;
  const paga = ['completed', 'renewed'].includes(nome.split('.')[1]) && nome.startsWith('subscription.');
  return {
    ok: true, evento: nome, tipo, conhecido: !motivoIgnorar && EVENTOS_CONHECIDOS.includes(tipo), motivoIgnorar, chave, teste: corpo.devMode === true,
    pedidoId: ['purchase_approved', 'subscription_renewed', 'subscription_renewal_refused'].includes(tipo) ? txt(pag.id) : null,
    refId: idLog, statusPedido: paga ? 'paid' : txt(pag.status),
    assinaturaId: txt(sub.id), assinaturaStatus: txt(sub.status), periodo: null,
    proximaCobranca: null, canceladaEm: dataIso(sub.canceledAt),
    ofertaId: null, produtoId: txt(item.id), produtoCurto: null, produtoTipo: 'subscription',
    ciclo: FREQ_CICLO[String(sub.frequency || chk.frequency || '').toUpperCase()] || null,
    cancelPolicy: txt(sub.cancelPolicy), causaCancelamento: causa,
    valorCentavos: valor, metodo: metodo ? metodo.toLowerCase() : null,
    gatewayCheckoutId: txt(chk.id), gatewayClienteId: txt(cli.id) || txt(chk.customerId),
    email: emailNorm(cli.email) || null, nome: txt(cli.name), telefone: null,
    token, pagoEm: paga ? (dataIso(pag.updatedAt) || dataIso(pag.createdAt)) : null, criadoEm: dataIso(sub.createdAt),
    assinatura: Object.keys(sub).length ? Object.fromEntries(Object.entries(sub).filter(([k, v]) => v === null || ['string', 'number', 'boolean'].includes(typeof v)).slice(0, 25)) : null,
  };
}

// ---------- 3) Qual plano? (oferta/produto cadastrados; sem cadastro = NÃO libera) ----------
const base = (s) => String(s || '').trim().toLowerCase().split('_')[0];
// Ciclos de cobrança: cada oferta da Cakto é Mensal (1), Semestral (6) ou Anual (12 meses de acesso por pagamento). A lista de "planos" traz uma linha por plano+ciclo (campo ciclo; sem ele = mensal).
export const MESES_CICLO = { mensal: 1, semestral: 6, anual: 12 };
export const mesesDoCiclo = (c) => MESES_CICLO[c] || 1;
export function resolverPlano(planos, ev) {
  const achados = [];
  for (const p of planos || []) {
    const porOferta = ev.ofertaId && (p.ofertas || []).some(o => String(o).trim().toLowerCase() === String(ev.ofertaId).trim().toLowerCase() || (base(o) && base(o) === base(ev.ofertaId)));
    const porProduto = (p.produtos || []).some(x => x && (x === ev.produtoId || x === ev.produtoCurto));
    if (porOferta || porProduto) achados.push(p);
  }
  return achados.length === 1 ? achados[0] : null;
}

// ---------- 4) Acesso (espelho da função SQL cakto_recalcular_acesso; usado nos testes) ----------
export function calcularAcesso(assinaturas, cfg, agora) {
  const folga = (cfg.folga_renovacao_horas ?? 24) * 3600e3, tol = (cfg.dias_tolerancia ?? 3) * 86400e3;
  const pesoPlano = (p) => (p === 'avancado' ? 3 : p === 'medio' ? 2 : 1);
  const lista = [];
  for (const s of assinaturas) {
    let fim = null; const ate = s.acesso_ate ? Date.parse(s.acesso_ate) : null;
    if (ate === null) continue;
    if (s.status === 'ativa') fim = ate + folga;
    else if (s.status === 'em_atraso') fim = Math.max(ate, s.atraso_desde ? Date.parse(s.atraso_desde) : ate) + tol;
    else if (s.status === 'cancelada' || s.status === 'pausada') fim = ate;
    if (fim === null) continue;
    lista.push({ fim, plano: s.plano });
  }
  // Com assinaturas valendo ao mesmo tempo (ex.: Médio ANUAL ainda em curso + upgrade para o Avançado SEMESTRAL), o plano MAIS ALTO vence, mesmo que o outro dure mais:
  // quem faz upgrade para um ciclo mais curto não pode ficar preso ao plano antigo. Empate de plano: vence o que acaba mais tarde.
  // Se nenhuma está valendo, vale a que acabou por último (empate: plano mais alto).
  const validas = lista.filter((x) => x.fim > Date.parse(agora));
  const melhor = validas.length
    ? validas.reduce((m, x) => (!m || pesoPlano(x.plano) > pesoPlano(m.plano) || (pesoPlano(x.plano) === pesoPlano(m.plano) && x.fim > m.fim) ? x : m), null)
    : lista.reduce((m, x) => (!m || x.fim > m.fim || (x.fim === m.fim && pesoPlano(x.plano) > pesoPlano(m.plano)) ? x : m), null);
  const nova = melhor ? new Date(melhor.fim).toISOString() : null;
  return { assinanteAte: nova, plano: melhor ? melhor.plano : null, liberado: !!melhor && melhor.fim > Date.parse(agora) };
}

// ---------- 5) A DECISÃO (pura): dado o evento e o estado atual, o que gravar ----------
const proximaValida = (iso, agora, minimo) => !!iso && Date.parse(iso) > Date.parse(minimo || agora) && Date.parse(iso) < Date.parse(agora) + 400 * 86400e3;

export function decidir({ ev, userId, plano, atual, pedidoPago, checkout, origemPerfil, vigentes = [], agora }) {
  const out = { resultado: 'ignorado', motivo: null, alertas: [], sub: null, pagamento: null, checkout: null, recalcular: false };
  const fim = (r, m) => { out.resultado = r; out.motivo = m || null; return out; };
  const mesesDe = (c) => mesesDoCiclo(c);
  const ciclo0 = (atual && atual.ciclo) || (plano && plano.ciclo) || 'mensal';   // renovação: vale o ciclo que a pessoa já contratou
  const meses = mesesDe(ciclo0);
  const pag = (status, extra = {}) => ({ status, valor: ev.valorCentavos, metodo: ev.metodo, pedido: ev.pedidoId, plano: (atual && atual.plano) || (plano && plano.plano) || null, em: agora, assinatura_id: atual ? atual.id : null, ...extra });
  const atualizar = (campos) => ({ id: atual.id, versao: atual.versao, campos });

  if (!ev.conhecido) return fim('ignorado', ev.motivoIgnorar || 'evento_desconhecido');
  if (EXIGEM_USUARIO.includes(ev.tipo) && !userId) return fim('vinculo_pendente', 'cliente_nao_identificado');

  const renovar = (motivo) => {
    if (TERMINAIS.includes(atual.status)) return fim('registrado', 'fora_de_ordem');
    if (ev.pedidoId && pedidoPago) return fim('registrado', 'pedido_ja_aplicado');
    const ate0 = atual.acesso_ate || agora;
    const prox = ev.proximaCobranca;
    const novoAte = proximaValida(prox, agora, ate0) ? prox : somarMeses(maxIso(agora, ate0), meses);
    const cancelada = atual.status === 'cancelada';
    out.sub = atualizar({ status: cancelada ? 'cancelada' : 'ativa', acesso_ate: novoAte, proxima_renovacao: cancelada ? null : novoAte, ultima_cobranca_em: agora,
      cakto_ultimo_pedido_id: ev.pedidoId || atual.cakto_ultimo_pedido_id || null, atraso_desde: null, valor_centavos: ev.valorCentavos ?? atual.valor_centavos });
    out.pagamento = pag('pago'); out.recalcular = true;
    if (cancelada) out.alertas.push('renovacao_apos_cancelamento');
    return fim('aplicado', motivo);
  };

  switch (ev.tipo) {
    case 'purchase_approved': {
      if (ev.statusPedido && !['paid', 'approved', 'aprovado', 'pago'].includes(String(ev.statusPedido).toLowerCase())) { out.alertas.push('status_do_pedido_inesperado'); return fim('registrado', 'pedido_nao_pago'); }
      if (!plano) { out.alertas.push('oferta_desconhecida'); return fim('oferta_desconhecida', 'oferta_sem_plano'); }
      if (atual && (atual.cakto_assinatura_id ? atual.cakto_assinatura_id === ev.assinaturaId : true)) {
        if (ev.pedidoId && (atual.cakto_pedido_id === ev.pedidoId || atual.cakto_ultimo_pedido_id === ev.pedidoId) && pedidoPago) return fim('registrado', 'pedido_ja_aplicado');
        return renovar('renovacao_via_compra');
      }
      if (ev.pedidoId && pedidoPago) return fim('registrado', 'pedido_ja_aplicado');
      if (plano.valor_centavos && ev.valorCentavos !== null && ev.valorCentavos !== plano.valor_centavos) out.alertas.push('valor_divergente');
      if (ev.ciclo && ev.ciclo !== (plano.ciclo || 'mensal')) out.alertas.push('ciclo_divergente');
      if (ev.teste) out.alertas.push('evento_de_teste');
      if (ev.produtoTipo && !['subscription', 'recurring'].includes(ev.produtoTipo)) out.alertas.push('produto_sem_recorrencia');
      if (vigentes.length) out.alertas.push('assinatura_duplicada');
      const mesesNovo = mesesDe(plano.ciclo);
      const novoAte = proximaValida(ev.proximaCobranca, agora) ? ev.proximaCobranca : somarMeses(agora, mesesNovo);
      out.sub = { id: null, versao: null, campos: {
        plano: plano.plano, ciclo: plano.ciclo || 'mensal', status: 'ativa', valor_centavos: ev.valorCentavos ?? plano.valor_centavos, cakto_assinatura_id: ev.assinaturaId, cakto_pedido_id: ev.pedidoId, cakto_ultimo_pedido_id: ev.pedidoId,
        cakto_oferta_id: ev.ofertaId, cakto_produto_id: ev.produtoId, origem: (checkout && checkout.origem) || origemPerfil || null,
        contratada_em: ev.pagoEm || agora, ultima_cobranca_em: agora, proxima_renovacao: novoAte, acesso_ate: novoAte } };
      out.pagamento = pag('pago', { plano: plano.plano, assinatura_id: null });
      if (checkout) out.checkout = { token: checkout.token, status: 'usado', pedido: ev.pedidoId };
      out.recalcular = true;
      return fim('aplicado', 'ativacao');
    }
    case 'subscription_created': {
      if (atual && !atual.cakto_assinatura_id && ev.assinaturaId) { out.sub = atualizar({ cakto_assinatura_id: ev.assinaturaId }); return fim('aplicado', 'assinatura_vinculada'); }
      return fim('registrado', 'criar_assinatura_nao_libera_acesso');
    }
    case 'pix_gerado': case 'boleto_gerado': case 'picpay_gerado': case 'openfinance_nubank_gerado': {
      if (checkout && checkout.status !== 'usado') out.checkout = { token: checkout.token, status: 'aguardando_pagamento', pedido: ev.pedidoId };
      out.pagamento = pag('pendente', { assinatura_id: null });
      return fim('registrado', 'aguardando_pagamento');                    // NÃO libera nada
    }
    case 'purchase_refused': { out.pagamento = pag('recusado', { assinatura_id: null }); return fim('registrado', 'compra_recusada'); }
    case 'subscription_renewed': {
      if (!atual) {
        if (!plano) { out.alertas.push('oferta_desconhecida'); return fim('oferta_desconhecida', 'oferta_sem_plano'); }
        const ate = proximaValida(ev.proximaCobranca, agora) ? ev.proximaCobranca : somarMeses(agora, mesesDe(plano.ciclo));
        out.alertas.push('renovacao_sem_compra_previa');
        out.sub = { id: null, versao: null, campos: { plano: plano.plano, ciclo: plano.ciclo || 'mensal', status: 'ativa', valor_centavos: ev.valorCentavos ?? plano.valor_centavos, cakto_assinatura_id: ev.assinaturaId, cakto_pedido_id: ev.pedidoId, cakto_ultimo_pedido_id: ev.pedidoId,
          cakto_oferta_id: ev.ofertaId, cakto_produto_id: ev.produtoId, origem: (checkout && checkout.origem) || origemPerfil || null, contratada_em: agora, ultima_cobranca_em: agora, proxima_renovacao: ate, acesso_ate: ate } };
        out.pagamento = pag('pago', { plano: plano.plano, assinatura_id: null }); out.recalcular = true;
        return fim('aplicado', 'renovacao_sem_compra_previa');
      }
      return renovar('renovacao');
    }
    case 'subscription_late_recovered': { if (!atual) { out.alertas.push('assinatura_desconhecida'); return fim('registrado', 'assinatura_desconhecida'); } return renovar('atraso_recuperado'); }
    case 'subscription_renewal_refused': case 'subscription_late': {
      if (!atual) { out.alertas.push('assinatura_desconhecida'); return fim('registrado', 'assinatura_desconhecida'); }
      if (ev.tipo === 'subscription_renewal_refused') out.pagamento = pag('recusado');
      if (TERMINAIS.includes(atual.status) || ['cancelada', 'pausada'].includes(atual.status)) return fim('registrado', 'sem_efeito_no_status_atual');
      if (atual.status === 'em_atraso') return fim('registrado', 'ja_em_atraso');
      out.sub = atualizar({ status: 'em_atraso', atraso_desde: agora }); out.recalcular = true;   // acesso segue até o fim do período pago + tolerância
      return fim('aplicado', ev.tipo === 'subscription_late' ? 'atraso' : 'renovacao_recusada');
    }
    case 'subscription_canceled': {
      if (!atual) { out.alertas.push('cancelamento_sem_assinatura'); return fim('registrado', 'assinatura_desconhecida'); }
      if (atual.status === 'cancelada' || TERMINAIS.includes(atual.status)) return fim('registrado', 'ja_encerrada');
      const inadimplente = atual.status === 'em_atraso' || ev.causaCancelamento === 'max_payment_retries_exceeded';
      out.sub = atualizar({ status: 'cancelada', cancelada_em: ev.canceladaEm || agora, proxima_renovacao: null, motivo_encerramento: inadimplente ? 'inadimplencia' : 'cancelamento' });
      out.recalcular = true;                                              // acesso mantido até o fim do período pago
      return fim('aplicado', inadimplente ? 'cancelada_por_inadimplencia' : 'cancelamento');
    }
    case 'subscription_paused': {
      if (!atual) return fim('registrado', 'assinatura_desconhecida');
      if (TERMINAIS.includes(atual.status) || atual.status === 'cancelada') return fim('registrado', 'fora_de_ordem');
      out.sub = atualizar({ status: 'pausada' }); out.recalcular = true; return fim('aplicado', 'pausada');
    }
    case 'subscription_resumed': {
      if (!atual) return fim('registrado', 'assinatura_desconhecida');
      if (TERMINAIS.includes(atual.status) || atual.status === 'cancelada') return fim('registrado', 'fora_de_ordem');
      const c = { status: 'ativa', atraso_desde: null }; if (proximaValida(ev.proximaCobranca, agora, atual.acesso_ate)) { c.acesso_ate = ev.proximaCobranca; c.proxima_renovacao = ev.proximaCobranca; }
      out.sub = atualizar(c); out.recalcular = true; return fim('aplicado', 'retomada');
    }
    case 'refund': case 'chargeback': {
      const cb = ev.tipo === 'chargeback';
      if (!atual) { out.pagamento = pag(cb ? 'contestado' : 'reembolsado', { assinatura_id: null }); out.alertas.push(cb ? 'chargeback_sem_assinatura' : 'reembolso_sem_assinatura'); return fim('registrado', 'assinatura_desconhecida'); }
      if (TERMINAIS.includes(atual.status)) return fim('registrado', 'ja_encerrada');
      out.pagamento = pag(cb ? 'contestado' : 'reembolsado');
      if (!ev.assinaturaId) out.alertas.push('assinatura_deduzida_pelo_cliente');
      const antigo = !!ev.pedidoId && !!atual.cakto_ultimo_pedido_id && ev.pedidoId !== atual.cakto_ultimo_pedido_id;
      if (antigo && !cb) { out.alertas.push('reembolso_de_cobranca_antiga'); return fim('registrado', 'reembolso_de_cobranca_antiga'); }   // não corta o acesso da cobrança mais recente
      out.sub = atualizar({ status: cb ? 'contestada' : 'reembolsada', encerrada_em: agora, acesso_ate: agora, proxima_renovacao: null, motivo_encerramento: cb ? 'chargeback' : 'reembolso' });
      if (cb) out.alertas.push('chargeback');
      out.recalcular = true;                                              // reembolso/chargeback: corta o acesso na hora
      return fim('aplicado', cb ? 'chargeback' : 'reembolso');
    }
    case 'refund_requested': out.alertas.push('reembolso_solicitado'); return fim('registrado', 'reembolso_solicitado');
    case 'dispute_defense_requested': out.alertas.push('disputa_em_defesa'); return fim('registrado', 'disputa_em_defesa');
    case 'checkout_abandonment': return fim('ignorado', 'abandono_de_checkout');
    default: return fim('ignorado', 'evento_sem_regra');
  }
}

// ---------- 6) Orquestrador: autenticar -> achar o cliente -> decidir -> gravar (atômico no banco) ----------
const ehConflito = (e) => /conflito_versao/.test(String(e && e.message)) || (e && (e.code === '23505' || /duplicate key/i.test(String(e.message))));

export async function resolverUsuario(ev, repo, forcado) {
  if (forcado) return { uid: forcado, por: 'manual', checkout: ev.token ? await repo.checkoutPorToken(ev.token) : null };
  if (ev.token) { const c = await repo.checkoutPorToken(ev.token); if (c && c.user_id) return { uid: c.user_id, por: 'checkout', checkout: { ...c, token: ev.token } }; }
  if (ev.assinaturaId) { const s = await repo.assinaturaPorCakto(ev.assinaturaId); if (s) return { uid: s.user_id, por: 'assinatura', checkout: null }; }
  if (ev.gatewayCheckoutId && repo.checkoutPorGateway) { const c = await repo.checkoutPorGateway(ev.gatewayCheckoutId); if (c && c.user_id) return { uid: c.user_id, por: 'checkout_gateway', checkout: c }; }
  if (ev.pedidoId) { const s = await repo.assinaturaPorPedido(ev.pedidoId); if (s) return { uid: s.user_id, por: 'pedido', checkout: null }; }
  if (ev.email) { const u = await repo.usuarioPorEmailConfirmado(ev.email); if (u) return { uid: u, por: 'email', checkout: null }; }
  return { uid: null, por: null, checkout: null };
}

export async function processarEvento({ ev, repo, agora = new Date().toISOString(), usuarioForcado = null, tentativas = 4 }) {
  let ultimo;
  for (let i = 0; i < tentativas; i++) {
    try {
      const planos = await repo.planos();
      const plano = resolverPlano(planos, ev);
      const r = await resolverUsuario(ev, repo, usuarioForcado);
      let atual = null, pedidoPago = false, vigentes = [], origemPerfil = null;
      if (r.uid) {
        if (ev.assinaturaId) atual = await repo.assinaturaPorCakto(ev.assinaturaId);
        if (!atual && ev.pedidoId) atual = await repo.assinaturaPorPedido(ev.pedidoId);
        if (!atual && !ev.assinaturaId && !ev.pedidoId && ['subscription_renewed', 'subscription_canceled', 'subscription_late', 'subscription_renewal_refused', 'subscription_late_recovered', 'subscription_paused', 'subscription_resumed', 'refund', 'chargeback'].includes(ev.tipo)) atual = await repo.assinaturaVigenteDoUsuario(r.uid);
        if (atual && atual.user_id !== r.uid) atual = null;                 // assinatura de OUTRO usuário nunca é alterada por este evento
        if (ev.pedidoId) pedidoPago = await repo.pedidoPago(ev.pedidoId);
        vigentes = (await repo.assinaturasVigentes(r.uid)).filter(s => !atual || s.id !== atual.id);
        origemPerfil = await repo.origemDoPerfil(r.uid);
      }
      const dec = decidir({ ev, userId: r.uid, plano, atual, pedidoPago, checkout: r.checkout, origemPerfil, vigentes, agora });
      if (r.uid && r.por) dec.alertas = dec.alertas.concat(r.por === 'email' ? ['vinculado_por_email'] : []);
      const res = await repo.aplicar({ chave: ev.chave, tipo: ev.tipo, user_id: r.uid, ev }, dec);
      return { ok: true, resultado: res.resultado || dec.resultado, motivo: res.motivo || dec.motivo, decisao: dec };
    } catch (e) { ultimo = e; if (!ehConflito(e)) break; }
  }
  try { await repo.registrarErro({ chave: ev.chave, tipo: ev.tipo, ev, erro: String((ultimo && ultimo.message) || ultimo).slice(0, 300) }); } catch { /* sem banco não dá para registrar */ }
  return { ok: false, erro: 'falha_ao_processar' };
}

export async function tratarWebhook({ rawBody, headers, query, segredo, chavePublica, aceitarTeste = false, repo, agora = new Date().toISOString() }) {
  const v = await verificarWebhook({ rawBody, headers, query, segredo, chavePublica });
  if (!v.ok) return { status: ['secret_nao_configurado', 'chave_publica_nao_configurada'].includes(v.erro) ? 503 : 401, corpo: { ok: false, erro: v.erro } };
  const bruto = typeof rawBody === 'string' ? enc.encode(rawBody) : rawBody;
  let corpo; try { corpo = JSON.parse(new TextDecoder().decode(bruto)); } catch { return { status: 400, corpo: { ok: false, erro: 'json_invalido' } }; }
  const ev = normalizarEvento(corpo, await sha256Hex(bruto));
  if (!ev.ok) return { status: 400, corpo: { ok: false, erro: ev.erro } };
  if (ev.teste && !aceitarTeste) return { status: 200, corpo: { ok: true, resultado: 'ignorado', motivo: 'evento_de_teste' } };   // modo teste da AbacatePay nunca libera acesso em produção
  const r = await processarEvento({ ev, repo, agora });
  if (!r.ok) return { status: 500, corpo: { ok: false, erro: r.erro } };      // 5xx => a AbacatePay reenvia sozinha (até ~18 h); o erro também fica registrado
  return { status: 200, corpo: { ok: true, resultado: r.resultado, motivo: r.motivo } };
}
