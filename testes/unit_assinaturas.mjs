// Assinaturas (Cakto) — lógica do webhook com a Cakto SIMULADA e banco em memória (espelho da migration 0011).
// Cobre os 12 cenários obrigatórios (cadastro, planos, pagamento, liberação, renovação, recusa, cancelamento, reembolso, fim do teste, origens)
// + segurança (assinatura inválida, duplicados, fora de ordem, oferta desconhecida, usuário errado, concorrência).
import { createHmac } from 'node:crypto';
import { tratarWebhook, normalizarEvento, verificarWebhook, decidir, resolverPlano, somarMeses, calcularAcesso, centavos } from '../supabase/functions/cakto-webhook/logica.mjs';
import { criarMundo, estadoAcesso, PLANOS } from './repo_memoria_assinaturas.mjs';

let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const SEGREDO = 'segredo-de-teste-cakto-0123456789';
const TOK_A = 'a'.repeat(32), TOK_B = 'b'.repeat(32);
const DIA = 86400e3;
const mais = (iso, ms) => new Date(Date.parse(iso) + ms).toISOString();

let n = 0;
function corpo(tipo, o = {}) {
  const sub = o.semAssinatura ? null : { id: o.assinatura === undefined ? 'SUB-1' : o.assinatura, status: o.assinaturaStatus || 'active', current_period: o.periodo ?? 1, ...(o.proxima ? { next_payment_date: o.proxima } : {}), ...(o.canceladaEm ? { canceledAt: o.canceladaEm } : {}) };
  return { secret: SEGREDO, event: tipo, data: {
    id: o.pedido === undefined ? 'PED-' + (++n) : o.pedido, refId: 'R' + n, status: o.status || 'paid', amount: o.valor ?? 47, paymentMethod: o.metodo || 'credit_card',
    customer: { name: o.nome || 'Maria Souza', email: o.email || 'maria@exemplo.com', phone: '5511988887777' },
    product: { id: 'PROD-1', short_id: 'abc', name: 'INOVA', type: 'subscription' }, offer: { id: o.oferta || 'wizg3pv_1323520', name: 'Inicial', price: 47 },
    subscription: sub, subscription_period: o.periodo ?? 1, sck: o.token ?? null, callback: o.token ?? null,
    card: { lastDigits: '4242', holderName: 'X' }, createdAt: '2026-11-22T11:59:00-03:00', paidAt: o.pagoEm || null } };
}
const assinar = (raw, agora, segredo = SEGREDO) => { const ts = String(Math.floor(Date.parse(agora) / 1000)); return { 'x-cakto-timestamp': ts, 'x-cakto-signature': 'v1=' + createHmac('sha256', segredo).update(ts + '.' + raw).digest('hex') }; };
async function enviar(m, tipo, o = {}, { segredo = SEGREDO, headers, raw } = {}) {
  const r = raw ?? JSON.stringify(corpo(tipo, o));
  return tratarWebhook({ rawBody: r, headers: headers ?? assinar(r, m.w.agora, segredo), segredo: SEGREDO, repo: m.repo, agora: m.w.agora });
}
const mundo = (extra = {}) => criarMundo({ usuarios: [
  { id: 'uA', email: 'maria@exemplo.com', origem: 'site' }, { id: 'uB', email: 'joao@exemplo.com', origem: 'whatsapp' }, { id: 'uC', email: 'novo@exemplo.com', confirmado: false, origem: 'site' }], ...extra });
const avancar = (m, ms) => { m.w.agora = mais(m.w.agora, ms); };
const acesso = (m, u) => estadoAcesso(m.w.perfis[u], m.w.agora);
const subs = (m, u) => m.w.assinaturas.filter(s => s.user_id === u);

// ===== 0) utilidades =====
check(centavos(89.9) === 8990 && centavos('175.00') === 17500 && centavos('R$ 89,90') === 8990 && centavos('abc') === null, 'dinheiro em centavos');
check(somarMeses('2026-01-31T10:00:00.000Z', 1) === '2026-02-28T10:00:00.000Z' && somarMeses('2026-12-15T00:00:00.000Z', 1) === '2027-01-15T00:00:00.000Z', 'soma de meses respeita fim de mês');

// ===== 1) Autenticidade do webhook =====
{
  const m = mundo(); const raw = JSON.stringify(corpo('purchase_approved', { token: TOK_A }));
  let r = await tratarWebhook({ rawBody: raw, headers: assinar(raw, m.w.agora, 'segredo-errado'), segredo: SEGREDO, repo: m.repo, agora: m.w.agora });
  check(r.status === 401 && r.corpo.erro === 'assinatura_invalida' && m.w.chamadasAplicar === 0 && m.w.perfis.uA.assinante_ate === null, 'assinatura com secret errado: 401 e nada é liberado');
  const h = assinar(raw, m.w.agora);
  r = await tratarWebhook({ rawBody: raw.replace('47', '0.01'), headers: h, segredo: SEGREDO, repo: m.repo, agora: m.w.agora });
  check(r.status === 401, 'corpo adulterado depois de assinado: 401');
  r = await tratarWebhook({ rawBody: raw, headers: { ...h, 'x-cakto-timestamp': String(Math.floor(Date.parse(m.w.agora) / 1000) - 3 * 86400) }, segredo: SEGREDO, repo: m.repo, agora: m.w.agora });
  check(r.status === 401, 'timestamp antigo demais: 401');
  r = await tratarWebhook({ rawBody: raw, headers: { 'x-cakto-signature': h['x-cakto-signature'] }, segredo: SEGREDO, repo: m.repo, agora: m.w.agora });
  check(r.status === 401, 'cabeçalho de assinatura incompleto: 401');
  r = await tratarWebhook({ rawBody: raw, headers: {}, segredo: SEGREDO, repo: m.repo, agora: m.w.agora });
  check(r.status === 200 && r.corpo.resultado === 'aplicado', 'sem cabeçalhos mas com "secret" correto no corpo: aceito (forma oficial alternativa)');
  const m2 = mundo(); const raw2 = JSON.stringify({ ...corpo('purchase_approved', { token: TOK_A }), secret: 'errado' });
  r = await tratarWebhook({ rawBody: raw2, headers: {}, segredo: SEGREDO, repo: m2.repo, agora: m2.w.agora });
  check(r.status === 401 && m2.w.perfis.uA.assinante_ate === null, 'secret errado no corpo: 401');
  r = await tratarWebhook({ rawBody: raw2, headers: {}, segredo: '', repo: m2.repo, agora: m2.w.agora });
  check(r.status === 503, 'secret não configurado no servidor: recusa tudo (503)');
  r = await tratarWebhook({ rawBody: 'isto não é json', headers: {}, segredo: SEGREDO, repo: m2.repo, agora: m2.w.agora });
  check(r.status === 401 || r.status === 400, 'corpo que não é JSON: recusado');
  const sigDupla = { ...h, 'x-cakto-signature': 'v2=' + 'f'.repeat(64) + ', ' + h['x-cakto-signature'] };
  r = await tratarWebhook({ rawBody: raw, headers: sigDupla, segredo: SEGREDO, repo: m2.repo, agora: m2.w.agora });
  check(r.status === 200, 'cabeçalho com várias versões (v2, v1): aceita a v1 válida');
}

// ===== 2) Cenários 2,3,4,5: escolher plano -> pagamento aprovado -> liberação automática =====
{
  const m = mundo(); m.w.checkouts[TOK_A] = { user_id: 'uA', plano: 'inicial', origem: 'site', status: 'iniciado' };
  check(acesso(m, 'uA') === 'sem_teste', 'antes de pagar: sem acesso (nada manual)');
  const r = await enviar(m, 'purchase_approved', { token: TOK_A, pedido: 'P1', proxima: mais(m.w.agora, 30 * DIA) });
  const s = subs(m, 'uA')[0];
  check(r.status === 200 && r.corpo.resultado === 'aplicado' && acesso(m, 'uA') === 'assinante' && m.w.perfis.uA.plano === 'inicial', '[2][4][5] plano R$ 47: pagamento aprovado libera sozinho o plano Inicial');
  check(s.valor_centavos === 4700 && s.status === 'ativa' && s.cakto_assinatura_id === 'SUB-1' && s.origem === 'site' && m.w.checkouts[TOK_A].status === 'usado', 'assinatura guarda valor, id Cakto, origem e marca o checkout como usado');
  check(Date.parse(m.w.perfis.uA.assinante_ate) > Date.parse(m.w.agora) + 29 * DIA, 'acesso vale ~1 mês (+ folga)');

  const m3 = mundo(); m3.w.checkouts[TOK_B] = { user_id: 'uB', plano: 'avancado', origem: 'whatsapp', status: 'iniciado' };
  await enviar(m3, 'purchase_approved', { token: TOK_B, oferta: '39gcapd', valor: 137, assinatura: 'SUB-2', email: 'joao@exemplo.com' });
  check(acesso(m3, 'uB') === 'assinante' && m3.w.perfis.uB.plano === 'avancado' && subs(m3, 'uB')[0].valor_centavos === 13700, '[3][4][5] plano R$ 137: libera o plano Avançado');
  check(acesso(m3, 'uA') === 'sem_teste', 'a compra de um cliente não libera outro');
}

// ===== 3) Origens (11 e 12) =====
{
  const m = mundo(); m.w.checkouts[TOK_B] = { user_id: 'uB', plano: 'avancado', origem: 'whatsapp', status: 'iniciado' };
  await enviar(m, 'purchase_approved', { token: TOK_B, oferta: '39gcapd', valor: 137, assinatura: 'S-W', email: 'joao@exemplo.com' });
  check(subs(m, 'uB')[0].origem === 'whatsapp', '[11] venda originada pelo WhatsApp guarda origem=whatsapp');
  const m2 = mundo(); await enviar(m2, 'purchase_approved', { assinatura: 'S-S' });   // sem token: reconhece pelo e-mail confirmado; origem vem do cadastro (site)
  check(subs(m2, 'uA')[0].origem === 'site' && acesso(m2, 'uA') === 'assinante', '[12] venda originada pela página de vendas guarda origem=site (mesmo sem token, pelo e-mail confirmado)');
}

// ===== 4) Quem comprou? (associação segura usuário x transação) =====
{
  const m = mundo(); await enviar(m, 'purchase_approved', { email: 'novo@exemplo.com', assinatura: 'S-U' });
  check(acesso(m, 'uC') === 'sem_teste' && m.w.eventos[Object.keys(m.w.eventos)[0]].resultado === 'vinculo_pendente', 'e-mail NÃO confirmado: não libera; fica "vínculo pendente" para o administrador');
  const m2 = mundo(); await enviar(m2, 'purchase_approved', { email: 'ninguem@exemplo.com', assinatura: 'S-N' });
  check(Object.values(m2.w.eventos)[0].resultado === 'vinculo_pendente' && m2.w.assinaturas.length === 0, 'e-mail sem conta: vínculo pendente, nada criado');
  const chave = Object.keys(m2.w.eventos)[0]; const ev = m2.w.eventos[chave].ev;
  const { processarEvento } = await import('../supabase/functions/cakto-webhook/logica.mjs');
  const r = await processarEvento({ ev, repo: m2.repo, agora: m2.w.agora, usuarioForcado: 'uB' });
  check(r.ok && r.resultado === 'aplicado' && acesso(m2, 'uB') === 'assinante' && m2.w.eventos[chave].resultado === 'aplicado', 'administrador vincula o evento pendente a um cliente: aplica e fecha o pendente');
  const m3 = mundo(); m3.w.checkouts[TOK_A] = { user_id: 'uA', plano: 'inicial', origem: 'site', status: 'iniciado' };
  await enviar(m3, 'purchase_approved', { token: TOK_A, email: 'joao@exemplo.com', assinatura: 'S-T' });
  check(subs(m3, 'uA').length === 1 && subs(m3, 'uB').length === 0, 'token do checkout tem prioridade sobre o e-mail digitado no pagamento');
  const m4 = mundo(); await enviar(m4, 'purchase_approved', { token: 'z'.repeat(32), assinatura: 'S-F' });
  check(acesso(m4, 'uA') === 'assinante', 'token desconhecido/forjado é ignorado; cai no e-mail confirmado (não libera conta alheia)');
  const m5 = mundo(); m5.w.checkouts[TOK_A] = { user_id: 'uA', plano: 'inicial', origem: 'site', status: 'iniciado' };
  await enviar(m5, 'purchase_approved', { assinatura: 'SUB-X', token: "'; drop table x;--" });
  check(normalizarEvento(corpo('purchase_approved', { token: "'; drop table x;--" }), '').token === null, 'token com formato estranho é descartado');
}

// ===== 4b) Plano Médio (R$ 89) =====
{
  const m = mundo(); m.w.checkouts[TOK_A] = { user_id: 'uA', plano: 'medio', origem: 'site', status: 'iniciado' };
  await enviar(m, 'purchase_approved', { token: TOK_A, oferta: 'medio89', valor: 89, assinatura: 'S-MED' });
  check(acesso(m, 'uA') === 'assinante' && m.w.perfis.uA.plano === 'medio' && subs(m, 'uA')[0].valor_centavos === 8900, 'plano R$ 89: pagamento aprovado libera o plano Médio');
  check(resolverPlano(PLANOS, { ofertaId: 'medio89' })?.plano === 'medio', 'a oferta do Médio é reconhecida como Médio');
  await enviar(m, 'purchase_approved', { pedido: 'MED-UP', assinatura: 'S-MED-AV', oferta: '39gcapd', valor: 137 });
  check(m.w.perfis.uA.plano === 'avancado', 'do Médio para o Avançado: passa a valer o Avançado (empate de validade resolvido pelo plano mais alto)');
}

// ===== 5) Oferta desconhecida / valor divergente =====
{
  const m = mundo(); const r = await enviar(m, 'purchase_approved', { oferta: 'OUTRA-COISA', assinatura: 'S-O', valor: 137 });
  check(acesso(m, 'uA') === 'sem_teste' && m.w.assinaturas.length === 0 && Object.values(m.w.eventos)[0].resultado === 'oferta_desconhecida', 'oferta que não está cadastrada NUNCA libera acesso');
  m.w.planos.find((x) => x.plano === 'avancado').ofertas.push('OUTRA-COISA');                      // admin cadastra a oferta e reprocessa
  const ev = Object.values(m.w.eventos)[0].ev; const { processarEvento } = await import('../supabase/functions/cakto-webhook/logica.mjs');
  const r2 = await processarEvento({ ev, repo: m.repo, agora: m.w.agora });
  check(r2.resultado === 'aplicado' && m.w.perfis.uA.plano === 'avancado', 'depois de cadastrar a oferta, o evento guardado é reprocessado e libera');
  const m2 = mundo(); await enviar(m2, 'purchase_approved', { valor: 40, assinatura: 'S-V' });
  check(acesso(m2, 'uA') === 'assinante' && Object.values(m2.w.eventos)[0].alertas.includes('valor_divergente'), 'valor um pouco diferente do plano (cupom parcial): libera, mas gera alerta para o administrador');
  // AUDITORIA: valor muito abaixo do preço (R$ 1, R$ 0) NÃO libera acesso, mesmo com webhook autêntico
  for (const [v, nome] of [[1, 'R$ 1'], [0, 'R$ 0']]) {
    const mz = mundo(); const rz = await enviar(mz, 'purchase_approved', { valor: v, assinatura: 'S-Z' + v });
    const evz = Object.values(mz.w.eventos)[0];
    check(rz.corpo.resultado === 'registrado' && rz.corpo.motivo === 'valor_abaixo_do_plano' && acesso(mz, 'uA') === 'sem_teste' && mz.w.assinaturas.length === 0 && evz.alertas.includes('valor_abaixo_do_plano'), `pagamento aprovado de ${nome} (muito abaixo do plano) NÃO libera acesso e avisa o administrador`);
  }
  const mw = mundo(); await enviar(mw, 'purchase_approved', { assinatura: 'S-OK' });
  check(acesso(mw, 'uA') === 'assinante' && !Object.values(mw.w.eventos)[0].alertas.includes('valor_abaixo_do_plano'), 'valor igual ao do plano continua liberando normalmente');
  const m3 = mundo(); await enviar(m3, 'purchase_approved', { status: 'waiting_payment', assinatura: 'S-W2' });
  check(acesso(m3, 'uA') === 'sem_teste', 'pedido que não está "pago" não libera');
  check(resolverPlano(PLANOS, { ofertaId: 'wizg3pv' })?.plano === 'inicial' && resolverPlano(PLANOS, { ofertaId: '39gcapd_999' })?.plano === 'avancado' && resolverPlano(PLANOS, { ofertaId: 'xxxx' }) === null, 'reconhece a oferta com ou sem sufixo numérico do link');
}

// ===== 6) Pix/boleto gerado não libera =====
{
  const m = mundo(); m.w.checkouts[TOK_A] = { user_id: 'uA', plano: 'inicial', origem: 'site', status: 'iniciado' };
  await enviar(m, 'pix_gerado', { token: TOK_A, pedido: 'PX1', status: 'waiting_payment' });
  check(acesso(m, 'uA') === 'sem_teste' && m.w.checkouts[TOK_A].status === 'aguardando_pagamento' && m.w.pagamentos[0].status === 'pendente', 'Pix gerado: fica "aguardando pagamento" e NÃO libera');
  await enviar(m, 'purchase_approved', { token: TOK_A, pedido: 'PX1' });
  check(acesso(m, 'uA') === 'assinante' && m.w.checkouts[TOK_A].status === 'usado', 'quando o Pix é pago, libera');
}

// ===== 7) Duplicados e concorrência =====
{
  const m = mundo(); const raw = JSON.stringify(corpo('purchase_approved', { pedido: 'DUP1', assinatura: 'S-D' }));
  await enviar(m, 'x', {}, { raw });
  const a1 = m.w.perfis.uA.assinante_ate; const r = await enviar(m, 'x', {}, { raw });
  check(r.status === 200 && r.corpo.resultado === 'duplicado' && subs(m, 'uA').length === 1 && m.w.pagamentos.length === 1 && m.w.perfis.uA.assinante_ate === a1, 'o mesmo webhook entregue 2x não duplica assinatura, pagamento nem prazo');
  const m2 = mundo(); m2.w.falhas.aplicar = 2;
  const r2 = await enviar(m2, 'purchase_approved', { pedido: 'CONC', assinatura: 'S-C' });
  check(r2.status === 200 && acesso(m2, 'uA') === 'assinante' && m2.w.assinaturas.length === 1, 'conflito de versão/concorrência: tenta de novo e aplica uma única vez');
  const m3 = mundo(); m3.w.falhas.aplicar = 9;
  const r3 = await enviar(m3, 'purchase_approved', { pedido: 'FALHA', assinatura: 'S-FALHA' });
  check(r3.status === 500 && Object.values(m3.w.eventos)[0].resultado === 'erro' && acesso(m3, 'uA') === 'sem_teste', 'falha persistente: responde 500, registra o erro (reprocessável) e não libera');
  m3.w.falhas.aplicar = 0; const ev = Object.values(m3.w.eventos)[0].ev; const { processarEvento } = await import('../supabase/functions/cakto-webhook/logica.mjs');
  await processarEvento({ ev, repo: m3.repo, agora: m3.w.agora });
  check(acesso(m3, 'uA') === 'assinante' && m3.w.assinaturas.length === 1, 'evento com erro é reprocessado depois e libera');
}

// ===== 8) [6] Renovação mensal =====
{
  const m = mundo(); await enviar(m, 'purchase_approved', { pedido: 'R0', assinatura: 'S-R', proxima: mais(m.w.agora, 30 * DIA) });
  const ate1 = subs(m, 'uA')[0].acesso_ate;
  avancar(m, 30 * DIA);
  await enviar(m, 'subscription_renewed', { pedido: 'R1', assinatura: 'S-R', periodo: 2, proxima: mais(m.w.agora, 30 * DIA) });
  const s = subs(m, 'uA')[0];
  check(Date.parse(s.acesso_ate) > Date.parse(ate1) + 29 * DIA && s.status === 'ativa' && acesso(m, 'uA') === 'assinante' && m.w.pagamentos.filter(p => p.status === 'pago').length === 2, '[6] renovação aprovada: estende a validade, mantém o acesso e registra o pagamento');
  const a2 = s.acesso_ate;
  await enviar(m, 'purchase_approved', { pedido: 'R1', assinatura: 'S-R', periodo: 2, proxima: mais(m.w.agora, 30 * DIA) });   // mesmo pedido aparece também como compra aprovada
  check(subs(m, 'uA')[0].acesso_ate === a2 && m.w.pagamentos.filter(p => p.status === 'pago').length === 2, 'a mesma cobrança vinda como purchase_approved + subscription_renewed não conta em dobro');
  const rr = await enviar(m, 'subscription_late_recovered', { pedido: 'R1', assinatura: 'S-R', periodo: 2, proxima: mais(m.w.agora, 60 * DIA) });   // outro tipo de evento para o MESMO pedido
  check(rr.status === 200 && rr.corpo.resultado === 'registrado' && subs(m, 'uA')[0].acesso_ate === a2 && m.w.pagamentos.filter(p => p.status === 'pago').length === 2, 'o mesmo pedido chegando por outro tipo de evento também não estende o prazo de novo');
  avancar(m, 60 * DIA);
  check(acesso(m, 'uA') === 'expirado', 'sem nova renovação: o acesso termina sozinho no fim do período (não depende de webhook)');
  const m2 = mundo(); await enviar(m2, 'purchase_approved', { pedido: 'S0', assinatura: 'S-S0' });          // sem next_payment_date: usa +1 mês
  avancar(m2, 20 * DIA); await enviar(m2, 'subscription_renewed', { pedido: 'S1', assinatura: 'S-S0', periodo: 2 });
  check(Date.parse(subs(m2, 'uA')[0].acesso_ate) > Date.parse(m2.w.agora) + 39 * DIA, 'renovação antecipada soma 1 mês ao fim do período já pago (cliente não perde dias)');
}

// ===== 9) [7] Pagamento recusado (tolerância configurável) =====
{
  const m = mundo(); await enviar(m, 'purchase_approved', { pedido: 'Q0', assinatura: 'S-Q', proxima: mais(m.w.agora, 30 * DIA) });
  avancar(m, 29 * DIA);
  await enviar(m, 'subscription_renewal_refused', { pedido: 'Q1', assinatura: 'S-Q', periodo: 2 });
  check(subs(m, 'uA')[0].status === 'em_atraso' && acesso(m, 'uA') === 'assinante' && m.w.pagamentos.at(-1).status === 'recusado', '[7] cobrança recusada: registra, marca em atraso e NÃO bloqueia (ainda dentro do período pago)');
  avancar(m, 2 * DIA + 12 * 3600e3);
  check(acesso(m, 'uA') === 'assinante', 'logo depois do vencimento ainda vale a tolerância de 3 dias');
  avancar(m, 3 * DIA);
  check(acesso(m, 'uA') === 'expirado', 'passada a tolerância sem pagar: acesso encerrado (dados preservados)');
  await enviar(m, 'subscription_late_recovered', { pedido: 'Q2', assinatura: 'S-Q', periodo: 2, proxima: mais(m.w.agora, 30 * DIA) });
  check(subs(m, 'uA')[0].status === 'ativa' && acesso(m, 'uA') === 'assinante', 'pagamento recuperado: reativa o acesso');
  const m2 = mundo({ cfg: { dias_tolerancia: 10 } }); await enviar(m2, 'purchase_approved', { pedido: 'T0', assinatura: 'S-T0', proxima: mais(m2.w.agora, 30 * DIA) });
  avancar(m2, 31 * DIA); await enviar(m2, 'subscription_late', { assinatura: 'S-T0', pedido: 'T1' }); avancar(m2, 8 * DIA);
  check(acesso(m2, 'uA') === 'assinante', 'tolerância é configurável (10 dias)');
  const m3 = mundo(); await enviar(m3, 'purchase_refused', { pedido: 'F0', assinatura: null });
  check(acesso(m3, 'uA') === 'sem_teste' && m3.w.pagamentos[0].status === 'recusado' && m3.w.assinaturas.length === 0, 'compra recusada na 1ª tentativa: registra e não cria assinatura');
}

// ===== 10) [8] Cancelamento =====
{
  const m = mundo(); await enviar(m, 'purchase_approved', { pedido: 'C0', assinatura: 'S-K', proxima: mais(m.w.agora, 30 * DIA) });
  avancar(m, 10 * DIA); await enviar(m, 'subscription_canceled', { pedido: 'C0', assinatura: 'S-K', periodo: 1, canceladaEm: m.w.agora });
  const s = subs(m, 'uA')[0];
  check(s.status === 'cancelada' && s.cancelada_em && s.proxima_renovacao === null && acesso(m, 'uA') === 'assinante', '[8] cancelamento: registra e MANTÉM o acesso até o fim do período pago');
  avancar(m, 21 * DIA); check(acesso(m, 'uA') === 'expirado', 'terminado o período pago, o acesso encerra');
  const a = m.w.assinaturas.length; await enviar(m, 'subscription_canceled', { pedido: 'C0', assinatura: 'S-K', periodo: 1 });
  check(m.w.assinaturas.length === a && subs(m, 'uA')[0].status === 'cancelada', 'cancelamento repetido não muda nada');
  const m2 = mundo(); await enviar(m2, 'purchase_approved', { pedido: 'C1', assinatura: 'S-K2', proxima: mais(m2.w.agora, 30 * DIA) });
  avancar(m2, 31 * DIA); await enviar(m2, 'subscription_late', { assinatura: 'S-K2', pedido: 'C2' });
  await enviar(m2, 'subscription_canceled', { assinatura: 'S-K2', pedido: 'C3' });
  check(subs(m2, 'uA')[0].motivo_encerramento === 'inadimplencia', 'cancelada estando em atraso: motivo = inadimplência');
}

// ===== 11) [9] Reembolso e chargeback =====
{
  const m = mundo(); await enviar(m, 'purchase_approved', { pedido: 'E0', assinatura: 'S-E', proxima: mais(m.w.agora, 30 * DIA) });
  await enviar(m, 'refund', { pedido: 'E0', assinatura: 'S-E' });
  check(subs(m, 'uA')[0].status === 'reembolsada' && acesso(m, 'uA') === 'expirado' && m.w.pagamentos.some(p => p.status === 'reembolsado'), '[9] reembolso: atualiza a transação e corta o acesso na hora');
  await enviar(m, 'subscription_canceled', { pedido: 'E0', assinatura: 'S-E' });
  await enviar(m, 'subscription_renewed', { pedido: 'E9', assinatura: 'S-E', periodo: 2 });
  check(subs(m, 'uA')[0].status === 'reembolsada' && acesso(m, 'uA') === 'expirado', 'evento atrasado/fora de ordem depois do reembolso não reativa o acesso');
  const m2 = mundo(); await enviar(m2, 'purchase_approved', { pedido: 'G0', assinatura: 'S-G', proxima: mais(m2.w.agora, 30 * DIA) });
  await enviar(m2, 'chargeback', { pedido: 'G0', assinatura: 'S-G' });
  check(subs(m2, 'uA')[0].status === 'contestada' && acesso(m2, 'uA') === 'expirado' && Object.values(m2.w.eventos).some(e => e.alertas?.includes('chargeback')), 'chargeback: registra a disputa, corta o acesso e alerta o administrador');
  const m3 = mundo(); await enviar(m3, 'purchase_approved', { pedido: 'H0', assinatura: 'S-H', proxima: mais(m3.w.agora, 30 * DIA) });
  avancar(m3, 30 * DIA); await enviar(m3, 'subscription_renewed', { pedido: 'H1', assinatura: 'S-H', periodo: 2, proxima: mais(m3.w.agora, 30 * DIA) });
  await enviar(m3, 'refund', { pedido: 'H0', assinatura: 'S-H' });
  check(subs(m3, 'uA')[0].status === 'ativa' && acesso(m3, 'uA') === 'assinante' && Object.values(m3.w.eventos).some(e => e.alertas?.includes('reembolso_de_cobranca_antiga')), 'reembolso de cobrança ANTIGA não derruba a assinatura em dia (só alerta)');
  const m4 = mundo(); await enviar(m4, 'refund_requested', { pedido: 'Z0', assinatura: 'S-Z' });
  check(m4.w.assinaturas.length === 0 && acesso(m4, 'uA') === 'sem_teste', 'pedido de reembolso sem assinatura conhecida: só registra');
}

// ===== 12) Pausa/retomada, ordem e isolamento =====
{
  const m = mundo(); await enviar(m, 'purchase_approved', { pedido: 'V0', assinatura: 'S-V1', proxima: mais(m.w.agora, 30 * DIA) });
  await enviar(m, 'subscription_paused', { assinatura: 'S-V1', pedido: 'V1' }); check(subs(m, 'uA')[0].status === 'pausada', 'pausa registrada');
  await enviar(m, 'subscription_resumed', { assinatura: 'S-V1', pedido: 'V2', proxima: mais(m.w.agora, 45 * DIA) }); check(subs(m, 'uA')[0].status === 'ativa', 'retomada registrada');
  const m2 = mundo(); await enviar(m2, 'subscription_canceled', { assinatura: 'S-NAO-EXISTE', pedido: 'W1' });
  check(m2.w.assinaturas.length === 0 && m2.w.perfis.uA.assinante_ate === null, 'cancelamento antes da compra (fora de ordem): não cria nem libera nada');
  const m3 = mundo(); await enviar(m3, 'purchase_approved', { pedido: 'Y0', assinatura: 'S-Y', email: 'maria@exemplo.com' });
  await enviar(m3, 'subscription_canceled', { assinatura: 'S-Y', pedido: 'Y1', email: 'joao@exemplo.com' });
  check(subs(m3, 'uA')[0].status === 'cancelada' && subs(m3, 'uB').length === 0 && acesso(m3, 'uB') === 'sem_teste', 'cancelamento afeta só a assinatura do próprio cliente');
  const m4 = mundo(); await enviar(m4, 'purchase_approved', { pedido: 'D0', assinatura: 'S-D1' }); await enviar(m4, 'purchase_approved', { pedido: 'D1', assinatura: 'S-D2' });
  check(subs(m4, 'uA').length === 2 && Object.values(m4.w.eventos).some(e => e.alertas?.includes('assinatura_duplicada')), 'segunda assinatura em paralelo: alerta de cobrança dupla para o administrador');
  const m5 = mundo(); await enviar(m5, 'purchase_approved', { pedido: 'UP0', assinatura: 'S-UP1' }); avancar(m5, 5 * DIA);
  await enviar(m5, 'purchase_approved', { pedido: 'UP1', assinatura: 'S-UP2', oferta: '39gcapd', valor: 137 });
  check(m5.w.perfis.uA.plano === 'avancado' && acesso(m5, 'uA') === 'assinante', 'contratar o plano maior enquanto tem o menor: passa a valer o plano maior');
}

// ===== 13) Normalização do payload real da Cakto =====
{
  const e = normalizarEvento({ event: 'purchase_approved', secret: SEGREDO, data: [{ id: 'X', amount: 5, customer: { email: ' A@B.com ' }, offer: { id: 'o1' }, product: { id: 'p', short_id: 's', type: 'unique' }, subscription: null, checkoutUrl: 'https://pay.cakto.com.br/o1?callback=' + TOK_A }] }, 'abc');
  check(e.ok && e.email === 'a@b.com' && e.token === TOK_A && e.valorCentavos === 500 && !JSON.stringify(e).includes(SEGREDO), 'payload V2 (data como lista), token vindo do checkoutUrl, secret NÃO é guardado');
  check(normalizarEvento({ event: 'checkout_abandonment', data: { offer: { id: 'o' } } }, 'hash123').chave.includes('hhash123') && !normalizarEvento({ nada: 1 }).ok, 'evento sem data.id usa o hash do corpo como chave; corpo inválido é rejeitado');
  const m = mundo(); const r = await enviar(m, 'evento_novo_que_nao_conhecemos', {});
  check(r.status === 200 && r.corpo.resultado === 'ignorado' && m.w.perfis.uA.assinante_ate === null, 'evento desconhecido: registra e ignora (responde 200)');
}

// ===== 14) Teste grátis x assinatura (espelho do SQL) =====
{
  const m = mundo(); m.w.perfis.uA.teste_inicio = mais(m.w.agora, -1 * DIA); m.w.perfis.uA.teste_ate = mais(m.w.agora, 6 * DIA);
  check(acesso(m, 'uA') === 'teste', 'em teste: acesso liberado');
  avancar(m, 8 * DIA); check(acesso(m, 'uA') === 'expirado', '[10] fim do teste: pede para contratar (dados preservados)');
  await enviar(m, 'purchase_approved', { pedido: 'TT0', assinatura: 'S-TT' }); check(acesso(m, 'uA') === 'assinante', 'ao contratar depois do teste, libera automaticamente');
}

// ===== 13) Ciclos: Semestral (6 meses) e Anual (12 meses): Semestral 9% e Anual 16% de desconto =====
{
  const vs = (v, m, f = 0.91) => Math.round(v * m * f);
  check(PLANOS.filter(x => x.ciclo).length === 6 && PLANOS.find(x => x.plano === 'inicial' && x.ciclo === 'semestral').valor_centavos === 25662 && PLANOS.find(x => x.plano === 'medio' && x.ciclo === 'anual').valor_centavos === 89712 && vs(13700, 6) === 74802 && vs(13700, 12, 0.84) === 138096, 'valores dos ciclos: mensal x meses x 0,91 (Inicial 256,62 / Médio 971,88 / Avançado 748,02 e 1.496,04)');
  check(resolverPlano(PLANOS, { ofertaId: 'semmedio' }).ciclo === 'semestral' && resolverPlano(PLANOS, { ofertaId: 'anuavancado' }).plano === 'avancado' && (resolverPlano(PLANOS, { ofertaId: 'medio89' }).ciclo || 'mensal') === 'mensal', 'a oferta da Cakto diz o plano E o ciclo');
  // semestral: soma 6 meses de acesso e guarda o ciclo
  const m = mundo(); m.w.checkouts[TOK_A] = { user_id: 'uA', plano: 'medio', ciclo: 'semestral', origem: 'site', status: 'iniciado' };
  const r = await enviar(m, 'purchase_approved', { token: TOK_A, pedido: 'S6', assinatura: 'SUB-S6', oferta: 'semmedio', valor: 485.94 });
  const s6 = subs(m, 'uA')[0];
  check(r.corpo.resultado === 'aplicado' && s6.plano === 'medio' && s6.ciclo === 'semestral' && s6.valor_centavos === 48594, 'semestral: plano Médio, ciclo semestral, valor R$ 485,94');
  check(s6.acesso_ate === somarMeses(m.w.agora, 6) && m.w.perfis.uA.plano === 'medio', 'semestral: acesso por 6 meses (e o plano do perfil vira Médio)');
  check(!m.w.eventos || !Object.values(m.w.eventos).some(e => (e.alertas || []).includes('valor_divergente')), 'semestral: valor pago bate com o valor do ciclo (sem alerta de divergência)');
  // renovação do semestral: +6 meses a partir do fim do período já pago
  avancar(m, 6 * 30 * DIA);
  const ate0 = s6.acesso_ate;
  await enviar(m, 'subscription_renewed', { assinatura: 'SUB-S6', pedido: 'S6-R1', oferta: 'semmedio', valor: 485.94 });
  check(subs(m, 'uA')[0].acesso_ate === somarMeses(ate0 > m.w.agora ? ate0 : m.w.agora, 6), 'renovação do semestral soma mais 6 meses (ciclo da assinatura)');
  // anual: 12 meses
  const m2 = mundo(); m2.w.checkouts[TOK_B] = { user_id: 'uB', plano: 'avancado', ciclo: 'anual', origem: 'whatsapp', status: 'iniciado' };
  await enviar(m2, 'purchase_approved', { token: TOK_B, pedido: 'A12', assinatura: 'SUB-A12', oferta: 'anuavancado', valor: 1380.96, email: 'joao@exemplo.com' });
  const a12 = subs(m2, 'uB')[0];
  check(a12.ciclo === 'anual' && a12.valor_centavos === 138096 && a12.acesso_ate === somarMeses(m2.w.agora, 12) && acesso(m2, 'uB') === 'assinante', 'anual: 12 meses de acesso, valor R$ 1.380,96, libera na hora');
  // mensal continua igual (1 mês) e vem com ciclo mensal
  const m3 = mundo(); await enviar(m3, 'purchase_approved', { pedido: 'M1', assinatura: 'SUB-M1', email: 'maria@exemplo.com' });
  const mm = subs(m3, 'uA')[0]; check(mm.ciclo === 'mensal' && mm.acesso_ate === somarMeses(m3.w.agora, 1), 'mensal continua: 1 mês de acesso, ciclo mensal');
  // upgrade com assinaturas sobrepostas: o plano mais alto vence, mesmo que o outro dure mais
  const agoraX = '2026-11-22T12:00:00.000Z';
  const ac = calcularAcesso([{ plano: 'medio', status: 'ativa', acesso_ate: somarMeses(agoraX, 12) }, { plano: 'avancado', status: 'ativa', acesso_ate: somarMeses(agoraX, 6) }], {}, agoraX);
  check(ac.plano === 'avancado' && ac.liberado && ac.assinanteAte === new Date(Date.parse(somarMeses(agoraX, 6)) + 24 * 3600e3).toISOString(), 'upgrade: Avançado SEMESTRAL vence o Médio ANUAL que ainda está em curso (o plano mais alto manda)');
  const ac2 = calcularAcesso([{ plano: 'avancado', status: 'cancelada', acesso_ate: somarMeses(agoraX, -1) }, { plano: 'medio', status: 'ativa', acesso_ate: somarMeses(agoraX, 5) }], {}, agoraX);
  check(ac2.plano === 'medio' && ac2.liberado, 'se o plano mais alto já acabou, vale o que ainda está em curso');
  // valor errado para o ciclo gera alerta (não bloqueia)
  const m4 = mundo(); const r4 = await enviar(m4, 'purchase_approved', { pedido: 'D1', assinatura: 'SUB-D1', oferta: 'anuinicial', valor: 300, email: 'maria@exemplo.com' });
  check(r4.corpo.resultado === 'aplicado' && (Object.values(m4.w.eventos).at(-1).alertas || []).includes('valor_divergente'), 'valor diferente do ciclo anual: libera mas avisa "valor_divergente"');
}

console.log(`\n${ok} ok, ${falhas} falhas`);
process.exit(falhas ? 1 : 0);
