// LOJA ONLINE — PAGAMENTO ONLINE PELO ASAAS (regras puras e fluxos, sem Deno nem rede: o index.ts só liga as "portas" abaixo ao Supabase e ao fetch).
// Por ser código comum, roda igual na Edge Function e nos testes (que trocam o Asaas e o banco por simulações).
//
// Portas (objetos passados pelo chamador):
//   db.pedido(id) -> linha do pedido | null          db.lerConexao(userId) -> { chave, token, ambiente, webhook_id } | null
//   db.guardarConexao(userId, chave, token, ambiente, webhookId)      db.removerConexao(userId) -> webhookId | null
//   db.vincular(pedidoId, pagamentoId, faturaUrl) -> id vinculado     db.confirmar(pedidoId, pagamentoId, valorCentavos) -> json
//   db.estornar(pedidoId, pagamentoId) -> json                        db.eventoVisto(eventoId) -> boolean     db.registrarEvento(eventoId, pedidoId, tipo)
//   db.nomeLoja(userId) -> texto
//   asaas(conexao, metodo, caminho, corpo?) -> { status, json }      (conexao = { chave, ambiente })
// Segredos: a chave da API e o token do webhook só passam por aqui no servidor; nada disso volta para o app (as respostas nunca os contêm).

export const URL_ASAAS = { producao: 'https://api.asaas.com/v3', sandbox: 'https://api-sandbox.asaas.com/v3' };
export const EVENTOS_WEBHOOK = ['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED', 'PAYMENT_REFUNDED'];
export const PAGAMENTOS_ONLINE = ['pix_online', 'cartao_online'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ehUuid = (s) => typeof s === 'string' && UUID.test(s);
const so = (s) => String(s == null ? '' : s).replace(/\D/g, '');
const limpo = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

// ---- documento do pagador (o Asaas exige CPF ou CNPJ para emitir a cobrança; não é guardado por nós) ----
export function cpfValido(v) {
  const c = so(v); if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  for (const t of [9, 10]) { let s = 0; for (let i = 0; i < t; i++) s += Number(c[i]) * (t + 1 - i); const d = ((s * 10) % 11) % 10; if (d !== Number(c[t])) return false; }
  return true;
}
export function cnpjValido(v) {
  const c = so(v); if (c.length !== 14 || /^(\d)\1{13}$/.test(c)) return false;
  for (const t of [12, 13]) { let s = 0, p = t - 7; for (let i = 0; i < t; i++) { s += Number(c[i]) * p--; if (p < 2) p = 9; } const d = s % 11 < 2 ? 0 : 11 - (s % 11); if (d !== Number(c[t])) return false; }
  return true;
}
export const documentoValido = (v) => cpfValido(v) || cnpjValido(v);

// ---- comparação sem vazar tamanho/ordem por tempo ----
export function tokenConfere(recebido, esperado) {
  if (typeof recebido !== 'string' || typeof esperado !== 'string' || !esperado) return false;
  const a = new TextEncoder().encode(recebido), b = new TextEncoder().encode(esperado);
  let d = a.length ^ b.length; const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) d |= (a[i] || 0) ^ (b[i] || 0);
  return d === 0;
}
export function gerarToken(cripto = globalThis.crypto) {   // 48 letras/números aleatórios (o Asaas pede 32 a 255, sem espaços)
  const b = new Uint8Array(24); cripto.getRandomValues(b); return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

// ---- montagem dos pedidos ao Asaas ----
export const chaveValida = (k) => typeof k === 'string' && /^\S{20,400}$/.test(k);
export const hojeBrasilia = (agoraMs = Date.now()) => new Date(agoraMs - 3 * 3600e3).toISOString().slice(0, 10);
export const centavosDoValor = (v) => Math.round(Number(v) * 100);
export const corpoWebhook = ({ url, email, token }) => ({ name: 'INOVA Loja online', url, email, enabled: true, interrupted: false, apiVersion: 3, authToken: token, sendType: 'SEQUENTIALLY', events: EVENTOS_WEBHOOK });
export function corpoCliente({ nome, documento, telefone }) {
  let fone = so(telefone); if ((fone.length === 12 || fone.length === 13) && fone.startsWith('55')) fone = fone.slice(2);
  const c = { name: limpo(nome, 100) || 'Cliente', cpfCnpj: so(documento), notificationDisabled: true };
  if (/^\d{10,11}$/.test(fone)) c.mobilePhone = fone;
  return c;
}
export function corpoCobranca({ clienteId, forma, totalCentavos, pedidoId, descricao, agoraMs }) {
  return { customer: clienteId, billingType: forma === 'cartao_online' ? 'CREDIT_CARD' : 'PIX', value: Number((totalCentavos / 100).toFixed(2)), dueDate: hojeBrasilia(agoraMs), externalReference: pedidoId, description: limpo(descricao, 200) };
}
const msgErroAsaas = (r) => { const e = r && r.json && Array.isArray(r.json.errors) && r.json.errors[0]; return e && e.description ? limpo(e.description, 160) : ''; };

// ---- webhook: o que interessa do que chegou ----
export function statusPago(s) { return s === 'CONFIRMED' || s === 'RECEIVED'; }
export function interpretarWebhook(b) {
  if (!b || typeof b !== 'object' || typeof b.event !== 'string' || typeof b.id !== 'string' || !b.id || b.id.length > 120) return { ok: false };
  const tipo = b.event === 'PAYMENT_CONFIRMED' || b.event === 'PAYMENT_RECEIVED' ? 'pago' : b.event === 'PAYMENT_REFUNDED' ? 'estorno' : 'ignorar';
  const p = b.payment;
  if (tipo === 'ignorar') return { ok: true, tipo, eventoId: b.id };
  if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !p.id || p.id.length > 80 || !ehUuid(p.externalReference)) return { ok: false };
  return { ok: true, tipo, eventoId: b.id, evento: b.event, pagamentoId: p.id, pedidoId: p.externalReference.toLowerCase() };
}
// Depois de buscar o pagamento no PRÓPRIO Asaas (nunca se confia só no corpo recebido), decide o que fazer.
export function decidirWebhook(ev, pagamentoApi, pedido) {
  if (!pagamentoApi || pagamentoApi.id !== ev.pagamentoId) return { acao: 'recusar', motivo: 'pagamento_diferente' };
  if (String(pagamentoApi.externalReference || '').toLowerCase() !== String(pedido.id).toLowerCase()) return { acao: 'recusar', motivo: 'pedido_diferente' };
  if (ev.tipo === 'pago') return statusPago(pagamentoApi.status) ? { acao: 'confirmar', valorCentavos: centavosDoValor(pagamentoApi.value) } : { acao: 'ignorar', motivo: 'status_nao_pago' };
  if (ev.tipo === 'estorno') return pagamentoApi.status === 'REFUNDED' ? { acao: 'estornar' } : { acao: 'ignorar', motivo: 'status_nao_estornado' };
  return { acao: 'ignorar', motivo: 'evento' };
}

// ================== fluxos ==================
export async function acaoConectar({ user, corpo, urlWebhook, db, asaas, token = gerarToken() }) {
  if (!user || !user.id) return { ok: false, erro: 'login' };
  const chave = corpo && typeof corpo.chave === 'string' ? corpo.chave.trim() : '';
  const ambiente = corpo && corpo.ambiente === 'sandbox' ? 'sandbox' : corpo && corpo.ambiente === 'producao' ? 'producao' : '';
  if (!chaveValida(chave) || !ambiente) return { ok: false, erro: 'chave_invalida' };
  const novo = { chave, ambiente };
  const teste = await asaas(novo, 'GET', '/customers?limit=1');
  if (teste.status === 401 || teste.status === 403) return { ok: false, erro: 'chave_invalida' };
  if (teste.status !== 200) return { ok: false, erro: 'provedor_indisponivel' };
  const antes = await db.lerConexao(user.id);
  if (antes && antes.webhook_id) { try { await asaas({ chave: antes.chave, ambiente: antes.ambiente }, 'DELETE', '/webhooks/' + encodeURIComponent(antes.webhook_id)); } catch (_e) { /* a chave antiga pode já não valer: segue */ } }
  const wh = await asaas(novo, 'POST', '/webhooks', corpoWebhook({ url: urlWebhook, email: user.email || 'contato@inova.app', token }));
  if (!(wh.status === 200 || wh.status === 201) || !wh.json || !wh.json.id) return { ok: false, erro: 'webhook_falhou', detalhe: msgErroAsaas(wh) };
  try { await db.guardarConexao(user.id, chave, token, ambiente, String(wh.json.id)); }
  catch (_e) { try { await asaas(novo, 'DELETE', '/webhooks/' + encodeURIComponent(String(wh.json.id))); } catch (_e2) { /* melhor esforço */ } return { ok: false, erro: 'interno' }; }
  return { ok: true, ambiente };
}

export async function acaoDesconectar({ user, db, asaas }) {
  if (!user || !user.id) return { ok: false, erro: 'login' };
  const cx = await db.lerConexao(user.id);
  if (cx && cx.webhook_id) { try { await asaas({ chave: cx.chave, ambiente: cx.ambiente }, 'DELETE', '/webhooks/' + encodeURIComponent(cx.webhook_id)); } catch (_e) { /* segue */ } }
  await db.removerConexao(user.id);
  return { ok: true };
}

// Cliente (sem login) pede a cobrança do pedido dele: o código do pedido é um UUID aleatório. Repetir a chamada não cria cobrança nova.
export async function acaoCobrar({ corpo, db, asaas, agoraMs = Date.now() }) {
  const id = corpo && typeof corpo.pedido === 'string' ? corpo.pedido.toLowerCase() : '';
  if (!ehUuid(id)) return { ok: false, erro: 'pedido_invalido' };
  if (!documentoValido(corpo.documento)) return { ok: false, erro: 'documento_invalido' };
  const ped = await db.pedido(id);
  if (!ped || !PAGAMENTOS_ONLINE.includes(ped.pagamento)) return { ok: false, erro: 'pedido_invalido' };
  if (ped.pagamento_status === 'pago') return { ok: true, ja_pago: true };
  if (ped.pagamento_status !== 'pendente' || ped.status !== 'aguardando_pagamento' || !ped.expira_em || Date.parse(ped.expira_em) <= agoraMs) return { ok: false, erro: 'pedido_expirado' };
  const cx = await db.lerConexao(ped.user_id);
  if (!cx) return { ok: false, erro: 'loja_sem_pagamento_online' };
  const conexao = { chave: cx.chave, ambiente: cx.ambiente };
  let pag = null;
  if (ped.asaas_pagamento_id) {
    const r = await asaas(conexao, 'GET', '/payments/' + encodeURIComponent(ped.asaas_pagamento_id));
    if (r.status !== 200 || !r.json) return { ok: false, erro: 'provedor_indisponivel' };
    pag = r.json;
  } else {
    const cli = await asaas(conexao, 'POST', '/customers', corpoCliente({ nome: ped.cliente_nome, documento: corpo.documento, telefone: ped.cliente_telefone }));
    if (!(cli.status === 200 || cli.status === 201) || !cli.json || !cli.json.id) return { ok: false, erro: cli.status >= 500 || !cli.status ? 'provedor_indisponivel' : 'provedor_recusou', detalhe: msgErroAsaas(cli) };
    const loja = await db.nomeLoja(ped.user_id);
    const nova = await asaas(conexao, 'POST', '/payments', corpoCobranca({ clienteId: cli.json.id, forma: ped.pagamento, totalCentavos: ped.total_centavos, pedidoId: ped.id, descricao: `Pedido ${ped.numero} - ${loja || 'loja'}`, agoraMs }));
    if (!(nova.status === 200 || nova.status === 201) || !nova.json || !nova.json.id) return { ok: false, erro: nova.status >= 500 || !nova.status ? 'provedor_indisponivel' : 'provedor_recusou', detalhe: msgErroAsaas(nova) };
    const vinculado = await db.vincular(ped.id, nova.json.id, nova.json.invoiceUrl || '');
    if (vinculado !== nova.json.id) {   // outra chamada chegou antes: apaga a cobrança extra e usa a primeira
      try { await asaas(conexao, 'DELETE', '/payments/' + encodeURIComponent(nova.json.id)); } catch (_e) { /* melhor esforço */ }
      const r = await asaas(conexao, 'GET', '/payments/' + encodeURIComponent(vinculado));
      if (r.status !== 200 || !r.json) return { ok: false, erro: 'provedor_indisponivel' };
      pag = r.json;
    } else pag = nova.json;
  }
  if (statusPago(pag.status)) return { ok: true, ja_pago: true };   // o webhook ainda vai confirmar no pedido
  if (pag.status !== 'PENDING' && pag.status !== 'AWAITING_RISK_ANALYSIS') return { ok: false, erro: 'cobranca_encerrada' };
  if (ped.pagamento === 'cartao_online') return pag.invoiceUrl && /^https:\/\//.test(pag.invoiceUrl) ? { ok: true, forma: 'cartao', url: pag.invoiceUrl, expira_em: ped.expira_em } : { ok: false, erro: 'provedor_indisponivel' };
  const qr = await asaas(conexao, 'GET', '/payments/' + encodeURIComponent(pag.id) + '/pixQrCode');
  if (qr.status !== 200 || !qr.json || typeof qr.json.payload !== 'string' || !qr.json.payload) return { ok: false, erro: 'provedor_indisponivel' };
  return { ok: true, forma: 'pix', payload: qr.json.payload, imagem: typeof qr.json.encodedImage === 'string' ? qr.json.encodedImage : '', expira_em: ped.expira_em };
}

// Webhook do Asaas. Devolve { status, corpo }. 2xx = "recebi" (o Asaas não repete); 401 = token errado; 5xx = tente de novo.
export async function tratarWebhook({ token, texto, db, asaas }) {
  if (typeof texto !== 'string' || texto.length > 60000) return { status: 400, corpo: { ok: false } };
  let b; try { b = JSON.parse(texto); } catch (_e) { return { status: 400, corpo: { ok: false } }; }
  const ev = interpretarWebhook(b);
  if (!ev.ok) return { status: 200, corpo: { ok: true, ignorado: 'formato' } };
  if (ev.tipo === 'ignorar') return { status: 200, corpo: { ok: true, ignorado: 'evento' } };
  const ped = await db.pedido(ev.pedidoId);
  if (!ped) return { status: 200, corpo: { ok: true, ignorado: 'pedido' } };
  const cx = await db.lerConexao(ped.user_id);
  if (!cx) return { status: 200, corpo: { ok: true, ignorado: 'sem_conexao' } };
  if (!tokenConfere(token, cx.token)) return { status: 401, corpo: { ok: false } };   // só depois de saber de qual loja é o pedido
  if (await db.eventoVisto(ev.eventoId)) return { status: 200, corpo: { ok: true, repetido: true } };
  if (!ped.asaas_pagamento_id || ped.asaas_pagamento_id !== ev.pagamentoId) return { status: 200, corpo: { ok: true, ignorado: 'pagamento_diferente' } };
  const r = await asaas({ chave: cx.chave, ambiente: cx.ambiente }, 'GET', '/payments/' + encodeURIComponent(ev.pagamentoId));
  if (r.status !== 200 || !r.json) return { status: 502, corpo: { ok: false } };   // não deu para conferir no provedor: o Asaas tenta de novo
  const d = decidirWebhook(ev, r.json, ped);
  let resultado = null;
  if (d.acao === 'confirmar') resultado = await db.confirmar(ped.id, ev.pagamentoId, d.valorCentavos);
  else if (d.acao === 'estornar') resultado = await db.estornar(ped.id, ev.pagamentoId);
  if (d.acao === 'recusar') return { status: 200, corpo: { ok: true, ignorado: d.motivo } };
  await db.registrarEvento(ev.eventoId, ped.id, ev.evento);
  return { status: 200, corpo: { ok: true, acao: d.acao, resultado: resultado && resultado.ok === false ? { erro: resultado.erro } : undefined } };
}
