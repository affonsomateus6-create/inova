// Assinaturas (AbacatePay) — lógica do webhook com o AbacatePay SIMULADO e banco em memória (espelho da migration 0011/0024).
// Cobre: autenticidade (secret + assinatura), cadastro/planos/ciclos, pagamento, liberação, renovação, recusa, cancelamento, reembolso, chargeback,
// teste grátis, origens + segurança (duplicados, fora de ordem, produto desconhecido, usuário errado, concorrência, modo teste).
import { createHmac } from 'node:crypto';
import { tratarWebhook, normalizarEvento, verificarWebhook, resolverPlano, somarMeses, calcularAcesso, centavos, processarEvento } from '../supabase/functions/abacatepay-webhook/logica.mjs';
import { criarMundo, estadoAcesso, PLANOS } from './repo_memoria_assinaturas.mjs';
import { corpoAbacate as corpo, assinarAbacate, SEGREDO_WEBHOOK as SEGREDO, CHAVE_PUBLICA_ABACATEPAY as CHAVE } from './corpo_abacatepay.mjs';

let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const TOK_A = 'a'.repeat(32), TOK_B = 'b'.repeat(32);
const DIA = 86400e3;
const mais = (iso, ms) => new Date(Date.parse(iso) + ms).toISOString();
const PROD = { inicial: 'prod_inicial_m', medio: 'prod_medio_m', avancado: 'prod_avancado_m' };

const tratar = (m, raw, headers, extra = {}) => tratarWebhook({ rawBody: raw, headers, segredo: SEGREDO, chavePublica: CHAVE, repo: m.repo, agora: m.w.agora, ...extra });
async function enviar(m, tipo, o = {}, { headers, raw, extra } = {}) {
  const r = raw ?? JSON.stringify(corpo(tipo, o));
  return tratar(m, r, headers ?? assinarAbacate(r), extra);
}
const mundo = (extra = {}) => criarMundo({ usuarios: [
  { id: 'uA', email: 'maria@exemplo.com', origem: 'site' }, { id: 'uB', email: 'joao@exemplo.com', origem: 'whatsapp' }, { id: 'uC', email: 'novo@exemplo.com', confirmado: false, origem: 'site' }], ...extra });
const avancar = (m, ms) => { m.w.agora = mais(m.w.agora, ms); };
const acesso = (m, u) => estadoAcesso(m.w.perfis[u], m.w.agora);
const subs = (m, u) => m.w.assinaturas.filter(s => s.user_id === u);
const eventos = (m) => Object.values(m.w.eventos);

// ===== 0) utilidades =====
check(centavos(89.9) === 8990 && centavos('175.00') === 17500 && centavos('R$ 89,90') === 8990 && centavos('abc') === null, 'dinheiro em centavos');
check(somarMeses('2026-01-31T10:00:00.000Z', 1) === '2026-02-28T10:00:00.000Z' && somarMeses('2026-12-15T00:00:00.000Z', 1) === '2027-01-15T00:00:00.000Z', 'soma de meses respeita fim de mês');

// ===== 1) Autenticidade: secret + assinatura HMAC (base64) do corpo cru =====
{
  const m = mundo(); const raw = JSON.stringify(corpo('purchase_approved', { token: TOK_A })); const h = assinarAbacate(raw);
  let r = await tratar(m, raw, assinarAbacate(raw, { segredo: 'segredo-errado-0123456789abcdef0123' }));
  check(r.status === 401 && r.corpo.erro === 'secret_invalido' && m.w.chamadasAplicar === 0 && m.w.perfis.uA.assinante_ate === null, 'secret errado: 401 e nada é liberado');
  r = await tratar(m, raw, { 'x-webhook-signature': h['x-webhook-signature'] });
  check(r.status === 401 && r.corpo.erro === 'secret_ausente', 'sem secret: 401');
  r = await tratar(m, raw, { 'x-webhook-secret': SEGREDO });
  check(r.status === 401 && r.corpo.erro === 'assinatura_ausente', 'secret certo mas sem assinatura: 401 (as DUAS provas são obrigatórias)');
  r = await tratar(m, raw, assinarAbacate(raw, { chave: 'outra-chave-qualquer' }));
  check(r.status === 401 && r.corpo.erro === 'assinatura_invalida', 'assinatura feita com outra chave: 401');
  r = await tratar(m, raw.replace('4700', '1'), h);
  check(r.status === 401 && r.corpo.erro === 'assinatura_invalida', 'corpo adulterado depois de assinado: 401');
  r = await tratar(m, JSON.stringify(JSON.parse(raw), null, 2), h);
  check(r.status === 401, 'corpo reserializado (espaços diferentes) não bate com a assinatura: 401 (assina-se o corpo CRU)');
  r = await tratar(m, raw, { 'x-webhook-signature': h['x-webhook-signature'] }, { query: new URLSearchParams({ webhookSecret: SEGREDO }) });
  check(r.status === 200 && r.corpo.resultado === 'aplicado', 'secret vindo na URL (?webhookSecret=) também vale');
  const m2 = mundo();
  r = await tratar(m2, raw, h, { segredo: '' }); check(r.status === 503 && m2.w.perfis.uA.assinante_ate === null, 'secret não configurado no servidor: recusa tudo (503)');
  r = await tratar(m2, raw, h, { chavePublica: '' }); check(r.status === 503, 'chave pública ausente: 503');
  r = await tratar(m2, 'isto não é json', assinarAbacate('isto não é json')); check(r.status === 400, 'corpo assinado que não é JSON: 400');
  const v = await verificarWebhook({ rawBody: new TextEncoder().encode(raw), headers: new Headers(h), segredo: SEGREDO, chavePublica: CHAVE });
  check(v.ok && createHmac('sha256', CHAVE).update(raw).digest('base64') === h['x-webhook-signature'], 'aceita Headers reais e a assinatura é HMAC-SHA256 em base64 do corpo');
  const rawT = JSON.stringify(corpo('purchase_approved', { teste: true })); const t = await tratar(m2, rawT, assinarAbacate(rawT));
  check(t.status === 200 && t.corpo.motivo === 'evento_de_teste' && m2.w.perfis.uA.assinante_ate === null && m2.w.chamadasAplicar === 0, 'evento do MODO TESTE (devMode) nunca libera acesso em produção');
  const rt = JSON.stringify(corpo('purchase_approved', { teste: true, pedido: 'T1', sub: 'subs_t', produto: PROD.inicial })); await tratar(m2, rt, assinarAbacate(rt), { extra: 0, aceitarTeste: true });
  check(acesso(m2, 'uA') === 'assinante' && eventos(m2)[0].alertas.includes('evento_de_teste'), 'com ABACATEPAY_ACEITAR_TESTE=1 o evento de teste é processado e fica marcado com alerta');
}

// ===== 2) Escolher plano -> pagamento aprovado -> liberação automática =====
{
  const m = mundo(); m.w.checkouts[TOK_A] = { user_id: 'uA', plano: 'inicial', origem: 'site', status: 'iniciado' };
  check(acesso(m, 'uA') === 'sem_teste', 'antes de pagar: sem acesso (nada manual)');
  const r = await enviar(m, 'purchase_approved', { token: TOK_A, pedido: 'P1', sub: 'subs_1', produto: PROD.inicial, valor: 47 });
  const s = subs(m, 'uA')[0];
  check(r.status === 200 && r.corpo.resultado === 'aplicado' && acesso(m, 'uA') === 'assinante' && m.w.perfis.uA.plano === 'inicial', 'plano R$ 47: subscription.completed libera sozinho o plano Inicial');
  check(s.valor_centavos === 4700 && s.status === 'ativa' && s.cakto_assinatura_id === 'subs_1' && s.origem === 'site' && m.w.checkouts[TOK_A].status === 'usado', 'assinatura guarda valor, id do AbacatePay, origem e marca o checkout como usado');
  check(Date.parse(m.w.perfis.uA.assinante_ate) > Date.parse(m.w.agora) + 29 * DIA, 'acesso vale ~1 mês (+ folga)');
  const m3 = mundo(); m3.w.checkouts[TOK_B] = { user_id: 'uB', plano: 'avancado', origem: 'whatsapp', status: 'iniciado' };
  await enviar(m3, 'purchase_approved', { token: TOK_B, produto: PROD.avancado, valor: 137, sub: 'subs_2', email: 'joao@exemplo.com' });
  check(acesso(m3, 'uB') === 'assinante' && m3.w.perfis.uB.plano === 'avancado' && subs(m3, 'uB')[0].valor_centavos === 13700 && subs(m3, 'uB')[0].origem === 'whatsapp', 'plano R$ 137: libera o Avançado com a origem do checkout');
  check(acesso(m3, 'uA') === 'sem_teste', 'a compra de um cliente não libera outro');
  const mm = mundo(); await enviar(mm, 'purchase_approved', { produto: PROD.medio, valor: 89, sub: 'subs_m' });
  check(mm.w.perfis.uA.plano === 'medio' && subs(mm, 'uA')[0].valor_centavos === 8900, 'plano R$ 89: libera o Médio');
}

// ===== 3) Quem comprou? (token/externalId > checkout bill_ > assinatura > e-mail confirmado) =====
{
  const m = mundo(); await enviar(m, 'purchase_approved', { sub: 'subs_s' });
  check(subs(m, 'uA')[0].origem === 'site' && acesso(m, 'uA') === 'assinante', 'sem token: reconhece pelo e-mail confirmado (origem vem do cadastro)');
  const m1 = mundo(); await enviar(m1, 'purchase_approved', { email: 'novo@exemplo.com', sub: 'subs_u' });
  check(acesso(m1, 'uC') === 'sem_teste' && eventos(m1)[0].resultado === 'vinculo_pendente', 'e-mail NÃO confirmado: não libera; fica "vínculo pendente" para o administrador');
  const m2 = mundo(); await enviar(m2, 'purchase_approved', { email: 'ninguem@exemplo.com', sub: 'subs_n' });
  check(eventos(m2)[0].resultado === 'vinculo_pendente' && m2.w.assinaturas.length === 0, 'e-mail sem conta: vínculo pendente, nada criado');
  const chave = Object.keys(m2.w.eventos)[0];
  const r = await processarEvento({ ev: m2.w.eventos[chave].ev, repo: m2.repo, agora: m2.w.agora, usuarioForcado: 'uB' });
  check(r.ok && r.resultado === 'aplicado' && acesso(m2, 'uB') === 'assinante' && m2.w.eventos[chave].resultado === 'aplicado', 'administrador vincula o evento pendente a um cliente: aplica e fecha o pendente');
  const m3 = mundo(); m3.w.checkouts[TOK_A] = { user_id: 'uA', plano: 'inicial', origem: 'site', status: 'iniciado' };
  await enviar(m3, 'purchase_approved', { token: TOK_A, email: 'joao@exemplo.com', sub: 'subs_t' });
  check(subs(m3, 'uA').length === 1 && subs(m3, 'uB').length === 0, 'o externalId (token do checkout) tem prioridade sobre o e-mail digitado no pagamento');
  const m3b = mundo(); m3b.w.checkouts[TOK_A] = { user_id: 'uA', plano: 'inicial', origem: 'site', status: 'iniciado', gateway_checkout_id: 'bill_REAL' };
  await enviar(m3b, 'purchase_approved', { bill: 'bill_REAL', token: undefined, email: 'joao@exemplo.com', sub: 'subs_g' });
  check(subs(m3b, 'uA').length === 1 && subs(m3b, 'uB').length === 0 && m3b.w.checkouts[TOK_A].status === 'usado', 'sem externalId: acha o cliente pelo checkout (bill_) gravado quando o link foi criado');
  const m4 = mundo(); await enviar(m4, 'purchase_approved', { token: 'z'.repeat(32), sub: 'subs_f' });
  check(acesso(m4, 'uA') === 'assinante', 'token desconhecido/forjado é ignorado; cai no e-mail confirmado (não libera conta alheia)');
  check(normalizarEvento(corpo('purchase_approved', { token: "'; drop table x;--" }), '').token === null, 'token com formato estranho é descartado');
}

// ===== 4) Produto desconhecido / valor / ciclo divergente / cobrança não paga =====
{
  const m = mundo(); await enviar(m, 'purchase_approved', { produto: 'prod_OUTRA_COISA', sub: 'subs_o' });
  check(acesso(m, 'uA') === 'sem_teste' && m.w.assinaturas.length === 0 && eventos(m)[0].resultado === 'oferta_desconhecida', 'produto que não está cadastrado NUNCA libera acesso');
  m.w.planos.find((x) => x.plano === 'avancado' && !x.ciclo).produtos.push('prod_OUTRA_COISA');   // admin cadastra o produto e reprocessa
  const r2 = await processarEvento({ ev: eventos(m)[0].ev, repo: m.repo, agora: m.w.agora });
  check(r2.resultado === 'aplicado' && m.w.perfis.uA.plano === 'avancado', 'depois de cadastrar o produto, o evento guardado é reprocessado e libera');
  const m2 = mundo(); await enviar(m2, 'purchase_approved', { valor: 1, sub: 'subs_v', produto: PROD.inicial });
  check(acesso(m2, 'uA') === 'assinante' && eventos(m2)[0].alertas.includes('valor_divergente'), 'valor diferente do plano: libera, mas gera alerta para o administrador');
  const m3 = mundo(); await enviar(m3, 'purchase_approved', { sub: 'subs_c', produto: PROD.inicial, ciclo: 'anual' });
  check(acesso(m3, 'uA') === 'assinante' && eventos(m3)[0].alertas.includes('ciclo_divergente'), 'ciclo do AbacatePay diferente do plano cadastrado: libera pelo plano e alerta');
  check(resolverPlano(PLANOS, { produtoId: 'prod_inicial_sem' })?.ciclo === 'semestral' && resolverPlano(PLANOS, { produtoId: 'prod_avancado_anu' })?.plano === 'avancado' && resolverPlano(PLANOS, { produtoId: 'xxxx' }) === null && resolverPlano(PLANOS, { produtoId: null }) === null, 'o produto diz o plano E o ciclo; desconhecido não resolve');
}

// ===== 5) Eventos que NÃO liberam: teste grátis, checkout.completed, troca de plano =====
{
  const m = mundo();
  let r = await enviar(m, 'subscription.trial_started', { sub: 'subs_tr', produto: PROD.inicial });
  check(acesso(m, 'uA') === 'sem_teste' && m.w.assinaturas.length === 0, 'subscription.trial_started não libera nada (o teste grátis do app é do próprio INOVA)');
  const cc = corpo('purchase_approved', { sub: 'subs_cc', produto: PROD.inicial }); cc.event = 'checkout.completed';
  const raw = JSON.stringify(cc); r = await tratar(m, raw, assinarAbacate(raw));
  check(r.status === 200 && r.corpo.resultado === 'ignorado' && r.corpo.motivo === 'tratado_pelos_eventos_de_assinatura' && m.w.assinaturas.length === 0, 'checkout.completed é ignorado (a assinatura é tratada só pelos eventos subscription.*, sem processar 2x)');
  r = await enviar(m, 'subscription.plan_changed', { sub: 'subs_pc' }); check(r.status === 200 && r.corpo.resultado === 'ignorado', 'subscription.plan_changed: ignorado');
  r = await enviar(m, 'transfer.completed', {}); check(r.status === 200 && r.corpo.resultado === 'ignorado' && m.w.perfis.uA.assinante_ate === null, 'evento desconhecido (ex.: transfer.completed): registra e ignora (200)');
  const co = corpo('purchase_approved', {}); co.event = 'checkout.refunded'; co.data.checkout.frequency = 'ONE_TIME'; const ro = JSON.stringify(co);
  r = await tratar(m, ro, assinarAbacate(ro)); check(r.corpo.resultado === 'ignorado' && r.corpo.motivo === 'checkout_avulso', 'reembolso de checkout AVULSO (não é assinatura) não mexe em nada');
}

// ===== 6) Duplicados e concorrência =====
{
  const m = mundo(); const raw = JSON.stringify(corpo('purchase_approved', { pedido: 'DUP1', sub: 'subs_d', produto: PROD.inicial }));
  await enviar(m, 'x', {}, { raw });
  const a1 = m.w.perfis.uA.assinante_ate; const r = await enviar(m, 'x', {}, { raw });
  check(r.status === 200 && r.corpo.resultado === 'duplicado' && subs(m, 'uA').length === 1 && m.w.pagamentos.length === 1 && m.w.perfis.uA.assinante_ate === a1, 'o mesmo webhook entregue 2x (reenvio) não duplica assinatura, pagamento nem prazo');
  const re = JSON.stringify(corpo('purchase_approved', { pedido: 'DUP1', sub: 'subs_d', produto: PROD.inicial, logId: 'log_NOVO_REENVIO_MANUAL' }));
  const r1 = await enviar(m, 'x', {}, { raw: re });
  check(r1.corpo.resultado === 'duplicado' && m.w.pagamentos.length === 1, 'reenvio manual pelo painel (id de log novo) com o mesmo pagamento também é duplicado');
  const m2 = mundo(); m2.w.falhas.aplicar = 2;
  const r2 = await enviar(m2, 'purchase_approved', { pedido: 'CONC', sub: 'subs_c', produto: PROD.inicial });
  check(r2.status === 200 && acesso(m2, 'uA') === 'assinante' && m2.w.assinaturas.length === 1, 'conflito de versão/concorrência: tenta de novo e aplica uma única vez');
  const m3 = mundo(); m3.w.falhas.aplicar = 9;
  const r3 = await enviar(m3, 'purchase_approved', { pedido: 'FALHA', sub: 'subs_f', produto: PROD.inicial });
  check(r3.status === 500 && eventos(m3)[0].resultado === 'erro' && acesso(m3, 'uA') === 'sem_teste', 'falha persistente: responde 500 (o AbacatePay reenvia sozinho), registra o erro e não libera');
  m3.w.falhas.aplicar = 0; await processarEvento({ ev: eventos(m3)[0].ev, repo: m3.repo, agora: m3.w.agora });
  check(acesso(m3, 'uA') === 'assinante' && m3.w.assinaturas.length === 1, 'evento com erro é reprocessado depois e libera');
}

// ===== 7) Renovação =====
{
  const m = mundo(); await enviar(m, 'purchase_approved', { pedido: 'R0', sub: 'subs_r', produto: PROD.inicial });
  const ate1 = subs(m, 'uA')[0].acesso_ate;
  avancar(m, 30 * DIA); await enviar(m, 'subscription_renewed', { pedido: 'R1', sub: 'subs_r', produto: PROD.inicial });
  const s = subs(m, 'uA')[0];
  check(Date.parse(s.acesso_ate) > Date.parse(ate1) + 29 * DIA && s.status === 'ativa' && acesso(m, 'uA') === 'assinante' && m.w.pagamentos.filter(p => p.status === 'pago').length === 2, 'subscription.renewed: estende a validade, mantém o acesso e registra o pagamento');
  const a2 = s.acesso_ate;
  await enviar(m, 'subscription_renewed', { pedido: 'R1', sub: 'subs_r', produto: PROD.inicial, logId: 'log_outro' });
  check(subs(m, 'uA')[0].acesso_ate === a2 && m.w.pagamentos.filter(p => p.status === 'pago').length === 2, 'a mesma cobrança reenviada não conta em dobro');
  avancar(m, 60 * DIA); check(acesso(m, 'uA') === 'expirado', 'sem nova renovação: o acesso termina sozinho no fim do período (não depende de webhook)');
  const m2 = mundo(); await enviar(m2, 'purchase_approved', { pedido: 'S0', sub: 'subs_s0', produto: PROD.inicial });
  avancar(m2, 20 * DIA); await enviar(m2, 'subscription_renewed', { pedido: 'S1', sub: 'subs_s0', produto: PROD.inicial });
  check(Date.parse(subs(m2, 'uA')[0].acesso_ate) > Date.parse(m2.w.agora) + 39 * DIA, 'renovação antecipada soma 1 mês ao fim do período já pago (cliente não perde dias)');
}

// ===== 8) Cobrança recusada (tolerância configurável) =====
{
  const m = mundo(); await enviar(m, 'purchase_approved', { pedido: 'Q0', sub: 'subs_q', produto: PROD.inicial });
  avancar(m, 29 * DIA); await enviar(m, 'subscription_renewal_refused', { pedido: 'Q1', sub: 'subs_q', tentativa: 1 });
  check(subs(m, 'uA')[0].status === 'em_atraso' && acesso(m, 'uA') === 'assinante' && m.w.pagamentos.at(-1).status === 'recusado', 'subscription.payment_failed: registra, marca em atraso e NÃO bloqueia (ainda dentro do período pago)');
  const r2 = await enviar(m, 'subscription_renewal_refused', { pedido: 'Q1', sub: 'subs_q', tentativa: 2 });
  check(r2.status === 200 && subs(m, 'uA')[0].status === 'em_atraso', 'segunda tentativa recusada: continua em atraso (sem duplicar)');
  avancar(m, 2 * DIA + 12 * 3600e3); check(acesso(m, 'uA') === 'assinante', 'logo depois do vencimento ainda vale a tolerância de 3 dias');
  avancar(m, 3 * DIA); check(acesso(m, 'uA') === 'expirado', 'passada a tolerância sem pagar: acesso encerrado (dados preservados)');
  await enviar(m, 'subscription_renewed', { pedido: 'Q2', sub: 'subs_q', produto: PROD.inicial });
  check(subs(m, 'uA')[0].status === 'ativa' && acesso(m, 'uA') === 'assinante', 'pagamento recuperado (nova renovação paga): reativa o acesso');
  const m2 = mundo({ cfg: { dias_tolerancia: 10 } }); await enviar(m2, 'purchase_approved', { pedido: 'T0', sub: 'subs_t0', produto: PROD.inicial });
  avancar(m2, 31 * DIA); await enviar(m2, 'subscription_late', { sub: 'subs_t0', pedido: 'T1' }); avancar(m2, 8 * DIA);
  check(acesso(m2, 'uA') === 'assinante', 'tolerância é configurável (10 dias)');
}

// ===== 9) Cancelamento =====
{
  const m = mundo(); await enviar(m, 'purchase_approved', { pedido: 'C0', sub: 'subs_k', produto: PROD.inicial });
  avancar(m, 10 * DIA); await enviar(m, 'subscription_canceled', { sub: 'subs_k', politica: 'NEXT_CYCLE', causa: 'Cancelada pelo cliente no portal: caro', canceladaEm: m.w.agora });
  const s = subs(m, 'uA')[0];
  check(s.status === 'cancelada' && s.cancelada_em && s.proxima_renovacao === null && acesso(m, 'uA') === 'assinante', 'subscription.cancelled (cliente, no fim do ciclo): registra e MANTÉM o acesso até o fim do período pago');
  avancar(m, 22 * DIA); check(acesso(m, 'uA') === 'expirado', 'terminado o período pago, o acesso encerra');
  const a = m.w.assinaturas.length; await enviar(m, 'subscription_canceled', { sub: 'subs_k', logId: 'log_x2' });
  check(m.w.assinaturas.length === a && subs(m, 'uA')[0].status === 'cancelada', 'cancelamento repetido não muda nada');
  const m1 = mundo(); await enviar(m1, 'purchase_approved', { pedido: 'C5', sub: 'subs_k5', produto: PROD.inicial }); await enviar(m1, 'subscription_canceled', { sub: 'subs_k5' });
  check(subs(m1, 'uA')[0].status === 'cancelada' && acesso(m1, 'uA') === 'assinante' && subs(m1, 'uA')[0].motivo_encerramento === 'cancelamento', 'cancelamento feito por nós (API/painel, política NOW): o cliente já pagou o ciclo e continua até o fim dele');
  const m2 = mundo(); await enviar(m2, 'purchase_approved', { pedido: 'C1', sub: 'subs_k2', produto: PROD.inicial });
  avancar(m2, 31 * DIA); await enviar(m2, 'subscription_late', { sub: 'subs_k2', pedido: 'C2' });
  await enviar(m2, 'subscription_canceled', { sub: 'subs_k2', causa: 'max_payment_retries_exceeded', semCheckout: true });
  check(subs(m2, 'uA')[0].motivo_encerramento === 'inadimplencia', 'cancelada estando em atraso: motivo = inadimplência');
  const m3 = mundo(); await enviar(m3, 'purchase_approved', { pedido: 'C3', sub: 'subs_k3', produto: PROD.inicial });
  await enviar(m3, 'subscription_canceled', { sub: 'subs_k3', causa: 'max_payment_retries_exceeded', semCheckout: true });
  check(subs(m3, 'uA')[0].motivo_encerramento === 'inadimplencia', 'tentativas esgotadas (max_payment_retries_exceeded) mesmo sem o aviso de atraso antes: inadimplência');
  const m4 = mundo(); await enviar(m4, 'subscription_canceled', { sub: 'subs_nao_existe' });
  check(m4.w.assinaturas.length === 0 && m4.w.perfis.uA.assinante_ate === null, 'cancelamento antes da compra (fora de ordem): não cria nem libera nada');
}

// ===== 10) Reembolso e chargeback =====
{
  const m = mundo(); await enviar(m, 'purchase_approved', { pedido: 'E0', sub: 'subs_e', produto: PROD.inicial });
  await enviar(m, 'refund', { sub: 'subs_e' });
  check(subs(m, 'uA')[0].status === 'reembolsada' && acesso(m, 'uA') === 'expirado' && m.w.pagamentos.some(p => p.status === 'reembolsado'), 'reembolso pedido pelo cliente no portal: atualiza a transação e corta o acesso na hora');
  await enviar(m, 'subscription_canceled', { sub: 'subs_e', logId: 'log_y' }); await enviar(m, 'subscription_renewed', { pedido: 'E9', sub: 'subs_e' });
  check(subs(m, 'uA')[0].status === 'reembolsada' && acesso(m, 'uA') === 'expirado', 'evento atrasado/fora de ordem depois do reembolso não reativa o acesso');
  const m2 = mundo(); await enviar(m2, 'purchase_approved', { pedido: 'G0', sub: 'subs_g', produto: PROD.inicial });
  await enviar(m2, 'chargeback', { sub: 'subs_g' });
  check(subs(m2, 'uA')[0].status === 'contestada' && acesso(m2, 'uA') === 'expirado' && eventos(m2).some(e => e.alertas?.includes('chargeback')), 'disputa (dispute_opened): registra, corta o acesso e alerta o administrador');
  const m3 = mundo(); await enviar(m3, 'purchase_approved', { pedido: 'H0', sub: 'subs_h', produto: PROD.inicial, bill: 'bill_H' });
  const co = corpo('purchase_approved', { bill: 'bill_H', semAssinatura: true }); co.event = 'checkout.refunded'; const raw = JSON.stringify(co);
  const r = await tratar(m3, raw, assinarAbacate(raw));
  check(r.corpo.resultado === 'aplicado' && subs(m3, 'uA')[0].status === 'reembolsada' && acesso(m3, 'uA') === 'expirado', 'checkout.refunded de ASSINATURA (sem id da assinatura): acha a assinatura vigente do cliente e corta o acesso');
  const m4 = mundo(); await enviar(m4, 'refund', { sub: 'subs_z' });
  check(m4.w.assinaturas.length === 0 && acesso(m4, 'uA') === 'sem_teste', 'reembolso sem assinatura conhecida: só registra');
}

// ===== 11) Isolamento e duplicidade =====
{
  const m3 = mundo(); await enviar(m3, 'purchase_approved', { pedido: 'Y0', sub: 'subs_y', produto: PROD.inicial, email: 'maria@exemplo.com' });
  await enviar(m3, 'subscription_canceled', { sub: 'subs_y', email: 'joao@exemplo.com' });
  check(subs(m3, 'uA')[0].status === 'cancelada' && subs(m3, 'uB').length === 0 && acesso(m3, 'uB') === 'sem_teste', 'cancelamento afeta só a assinatura do próprio cliente');
  const m4 = mundo(); await enviar(m4, 'purchase_approved', { pedido: 'D0', sub: 'subs_d1', produto: PROD.inicial }); await enviar(m4, 'purchase_approved', { pedido: 'D1', sub: 'subs_d2', produto: PROD.inicial });
  check(subs(m4, 'uA').length === 2 && eventos(m4).some(e => e.alertas?.includes('assinatura_duplicada')), 'segunda assinatura em paralelo: alerta de cobrança dupla para o administrador');
  const m5 = mundo(); await enviar(m5, 'purchase_approved', { pedido: 'UP0', sub: 'subs_up1', produto: PROD.inicial }); avancar(m5, 5 * DIA);
  await enviar(m5, 'purchase_approved', { pedido: 'UP1', sub: 'subs_up2', produto: PROD.avancado, valor: 137 });
  check(m5.w.perfis.uA.plano === 'avancado' && acesso(m5, 'uA') === 'assinante', 'contratar o plano maior enquanto tem o menor: passa a valer o plano maior');
}

// ===== 12) Normalização do payload real =====
{
  const e = normalizarEvento(corpo('purchase_approved', { email: ' A@B.com ', token: TOK_A, valor: 47.5, pedido: 'card_9', sub: 'subs_9', produto: 'prod_x', bill: 'bill_9' }), 'abc');
  check(e.ok && e.tipo === 'purchase_approved' && e.email === 'a@b.com' && e.token === TOK_A && e.valorCentavos === 4750 && e.pedidoId === 'card_9' && e.assinaturaId === 'subs_9' && e.produtoId === 'prod_x' && e.gatewayCheckoutId === 'bill_9' && e.ciclo === 'mensal', 'payload de subscription.completed: e-mail, externalId, valor em centavos, pagamento, assinatura, produto e checkout');
  check(!JSON.stringify(e).includes(SEGREDO) && !JSON.stringify(e).includes('4242'), 'nada de secret nem de cartão é guardado');
  check(normalizarEvento({ event: 'subscription.cancelled', data: { subscription: { id: 'subs_1', cancelledDueTo: 'dispute_opened' }, customer: { email: 'a@b.com' } } }, 'h').tipo === 'chargeback' && normalizarEvento({ event: 'subscription.cancelled', data: { subscription: { id: 'subs_1', cancelledDueTo: 'Cancelada pelo reembolso pedido pelo cliente no portal' } } }, 'h').tipo === 'refund', 'subscription.cancelled vira chargeback / reembolso conforme cancelledDueTo');
  const e2 = normalizarEvento({ event: 'subscription.cancelled', data: { subscription: { id: 'subs_1' } } }, 'hash123');
  check(e2.chave === 'abacatepay:subscription.cancelled:subs_1' && !normalizarEvento({ nada: 1 }).ok, 'cancelamento: chave por assinatura (um só por assinatura); corpo inválido é rejeitado');
  check(normalizarEvento({ event: 'subscription.payment_failed', id: 'log_1', data: { retryNumber: 2, payment: { id: 'card_5' } } }, 'h').chave.endsWith(':r2'), 'cada tentativa recusada tem a sua chave (retryNumber)');
}

// ===== 13) Teste grátis x assinatura (espelho do SQL) =====
{
  const m = mundo(); m.w.perfis.uA.teste_inicio = mais(m.w.agora, -1 * DIA); m.w.perfis.uA.teste_ate = mais(m.w.agora, 6 * DIA);
  check(acesso(m, 'uA') === 'teste', 'em teste: acesso liberado');
  avancar(m, 8 * DIA); check(acesso(m, 'uA') === 'expirado', 'fim do teste: pede para contratar (dados preservados)');
  await enviar(m, 'purchase_approved', { pedido: 'TT0', sub: 'subs_tt', produto: PROD.inicial }); check(acesso(m, 'uA') === 'assinante', 'ao contratar depois do teste, libera automaticamente');
}

// ===== 14) Ciclos: Semestral (6 meses, -9%) e Anual (12 meses, -16%) =====
{
  const vs = (v, mm, f = 0.91) => Math.round(v * mm * f);
  check(PLANOS.filter(x => x.ciclo).length === 6 && PLANOS.find(x => x.plano === 'inicial' && x.ciclo === 'semestral').valor_centavos === 25662 && PLANOS.find(x => x.plano === 'medio' && x.ciclo === 'anual').valor_centavos === 89712 && vs(13700, 6) === 74802 && vs(13700, 12, 0.84) === 138096, 'valores dos ciclos: mensal x meses x 0,91 / 0,84 (iguais aos do banco)');
  const m = mundo(); m.w.checkouts[TOK_A] = { user_id: 'uA', plano: 'medio', ciclo: 'semestral', origem: 'site', status: 'iniciado' };
  const r = await enviar(m, 'purchase_approved', { token: TOK_A, pedido: 'S6', sub: 'subs_s6', produto: 'prod_medio_sem', valor: 485.94, ciclo: 'semestral' });
  const s6 = subs(m, 'uA')[0];
  check(r.corpo.resultado === 'aplicado' && s6.plano === 'medio' && s6.ciclo === 'semestral' && s6.valor_centavos === 48594 && s6.acesso_ate === somarMeses(m.w.agora, 6), 'semestral: plano Médio, ciclo semestral, R$ 485,94, acesso por 6 meses');
  check(!eventos(m).some(e => (e.alertas || []).length), 'semestral: valor e ciclo batem com o cadastro (sem alertas)');
  avancar(m, 6 * 30 * DIA); const ate0 = s6.acesso_ate;
  await enviar(m, 'subscription_renewed', { sub: 'subs_s6', pedido: 'S6-R1', produto: 'prod_medio_sem', valor: 485.94, ciclo: 'semestral' });
  check(subs(m, 'uA')[0].acesso_ate === somarMeses(ate0 > m.w.agora ? ate0 : m.w.agora, 6), 'renovação do semestral soma mais 6 meses');
  const m2 = mundo(); m2.w.checkouts[TOK_B] = { user_id: 'uB', plano: 'avancado', ciclo: 'anual', origem: 'whatsapp', status: 'iniciado' };
  await enviar(m2, 'purchase_approved', { token: TOK_B, pedido: 'A12', sub: 'subs_a12', produto: 'prod_avancado_anu', valor: 1380.96, ciclo: 'anual', email: 'joao@exemplo.com' });
  const a12 = subs(m2, 'uB')[0];
  check(a12.ciclo === 'anual' && a12.valor_centavos === 138096 && a12.acesso_ate === somarMeses(m2.w.agora, 12) && acesso(m2, 'uB') === 'assinante', 'anual: 12 meses de acesso, R$ 1.380,96, libera na hora');
  const m3 = mundo(); await enviar(m3, 'purchase_approved', { pedido: 'M1', sub: 'subs_m1', produto: PROD.inicial });
  check(subs(m3, 'uA')[0].ciclo === 'mensal' && subs(m3, 'uA')[0].acesso_ate === somarMeses(m3.w.agora, 1), 'mensal: 1 mês de acesso, ciclo mensal');
  const agoraX = '2026-11-22T12:00:00.000Z';
  const ac = calcularAcesso([{ plano: 'medio', status: 'ativa', acesso_ate: somarMeses(agoraX, 12) }, { plano: 'avancado', status: 'ativa', acesso_ate: somarMeses(agoraX, 6) }], {}, agoraX);
  check(ac.plano === 'avancado' && ac.liberado, 'upgrade: Avançado SEMESTRAL vence o Médio ANUAL que ainda está em curso (o plano mais alto manda)');
  const ac2 = calcularAcesso([{ plano: 'avancado', status: 'cancelada', acesso_ate: somarMeses(agoraX, -1) }, { plano: 'medio', status: 'ativa', acesso_ate: somarMeses(agoraX, 5) }], {}, agoraX);
  check(ac2.plano === 'medio' && ac2.liberado, 'se o plano mais alto já acabou, vale o que ainda está em curso');
}

console.log(`\n${ok} ok, ${falhas} falhas`);
process.exit(falhas ? 1 : 0);
