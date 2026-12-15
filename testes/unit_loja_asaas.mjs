// Regras do PAGAMENTO ONLINE da loja (supabase/functions/loja-asaas/logica.mjs) com Asaas e banco SIMULADOS (testes/fake-supabase/asaas.mjs).
import * as L from '../supabase/functions/loja-asaas/logica.mjs';
import { criarAsaasSimulado, criarDbSimulado } from './fake-supabase/asaas.mjs';
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const CPF = '52998224725', CNPJ = '11222333000181';
const CH = 'chave-valida-producao-0000001', CH_SB = 'chave-valida-sandbox-00000002';
const URL_WH = 'https://abc.supabase.co/functions/v1/loja-asaas/webhook';

// ---- documento ----
check(L.cpfValido(CPF) && L.cpfValido('529.982.247-25') && !L.cpfValido('52998224724') && !L.cpfValido('11111111111') && !L.cpfValido('123') && !L.cpfValido(null), 'CPF: confere os dígitos verificadores');
check(L.cnpjValido(CNPJ) && L.cnpjValido('11.222.333/0001-81') && !L.cnpjValido('11222333000182') && !L.cnpjValido('00000000000000'), 'CNPJ: confere os dígitos verificadores');
check(L.documentoValido(CPF) && L.documentoValido(CNPJ) && !L.documentoValido('abc'), 'documento aceita CPF ou CNPJ');
// ---- token / chave ----
check(L.tokenConfere('abc123', 'abc123') && !L.tokenConfere('abc124', 'abc123') && !L.tokenConfere('abc12', 'abc123') && !L.tokenConfere('', 'abc123') && !L.tokenConfere(undefined, 'abc123') && !L.tokenConfere('x', '') && !L.tokenConfere('x', undefined), 'token do webhook: só o idêntico passa (vazio/ausente nunca)');
{ const t = L.gerarToken(); const t2 = L.gerarToken(); check(/^[0-9a-f]{48}$/.test(t) && t !== t2, 'token do webhook: 48 caracteres aleatórios (o Asaas pede 32 a 255, sem espaços)'); }
check(L.chaveValida('$aact_prod_' + 'a'.repeat(40)) && !L.chaveValida('curta') && !L.chaveValida('com espaco ' + 'a'.repeat(30)) && !L.chaveValida(null), 'formato da chave da API');
check(L.hojeBrasilia(Date.parse('2026-12-15T01:30:00Z')) === '2026-12-14' && L.hojeBrasilia(Date.parse('2026-12-15T12:00:00Z')) === '2026-12-15', 'data de vencimento no fuso de Brasília');
// ---- interpretar webhook ----
const PID = '11111111-1111-4111-8111-000000000001';
check(L.interpretarWebhook({ id: 'evt_1', event: 'PAYMENT_RECEIVED', payment: { id: 'pay_1', externalReference: PID } }).tipo === 'pago' && L.interpretarWebhook({ id: 'evt_1', event: 'PAYMENT_CONFIRMED', payment: { id: 'pay_1', externalReference: PID } }).tipo === 'pago', 'PAYMENT_RECEIVED e PAYMENT_CONFIRMED = pago');
check(L.interpretarWebhook({ id: 'evt_2', event: 'PAYMENT_REFUNDED', payment: { id: 'pay_1', externalReference: PID } }).tipo === 'estorno', 'PAYMENT_REFUNDED = estorno');
check(L.interpretarWebhook({ id: 'evt_3', event: 'PAYMENT_OVERDUE' }).tipo === 'ignorar' && L.interpretarWebhook({ id: 'evt_3', event: 'PAYMENT_CREATED', payment: {} }).tipo === 'ignorar', 'outros eventos são ignorados');
check(!L.interpretarWebhook({ id: 'evt_4', event: 'PAYMENT_RECEIVED', payment: { id: 'pay_1', externalReference: 'nao-e-uuid' } }).ok && !L.interpretarWebhook({ event: 'PAYMENT_RECEIVED', payment: { id: 'p', externalReference: PID } }).ok && !L.interpretarWebhook(null).ok && !L.interpretarWebhook('x').ok && !L.interpretarWebhook({ id: 'e', event: 'PAYMENT_RECEIVED', payment: { id: 'p'.repeat(200), externalReference: PID } }).ok, 'webhook malformado é recusado');

// ---- montagem dos pedidos ao Asaas ----
{ const c = L.corpoCobranca({ clienteId: 'cus_1', forma: 'pix_online', totalCentavos: 3205, pedidoId: PID, descricao: 'Pedido 7 - Loja <b>X</b>', agoraMs: Date.parse('2026-12-15T15:00:00Z') });
  check(c.billingType === 'PIX' && c.value === 32.05 && c.dueDate === '2026-12-15' && c.externalReference === PID && !/[<>]/.test(c.description) && L.corpoCobranca({ clienteId: 'c', forma: 'cartao_online', totalCentavos: 100, pedidoId: PID, descricao: '' }).billingType === 'CREDIT_CARD', 'cobrança: valor em reais (R$ 32,05), tipo, vencimento, referência do pedido'); }
{ const c = L.corpoCliente({ nome: 'Ana  Paula\n', documento: '529.982.247-25', telefone: '5521988887766' }); check(c.cpfCnpj === CPF && c.mobilePhone === '21988887766' && c.name === 'Ana Paula' && c.notificationDisabled === true, 'cliente: CPF só números, telefone sem 55, nome limpo, sem notificações do Asaas'); }

// ---- conectar / desconectar ----
{ const A = criarAsaasSimulado(); const { db, D } = criarDbSimulado(); const user = { id: 'u1', email: 'dono@x.com' };
  let r = await L.acaoConectar({ user, corpo: { chave: 'curta', ambiente: 'producao' }, urlWebhook: URL_WH, db, asaas: A.asaas }); check(r.erro === 'chave_invalida' && A.S.chamadas.length === 0, 'chave com formato errado nem chega ao Asaas');
  r = await L.acaoConectar({ user, corpo: { chave: 'chave-errada-que-nao-existe-123', ambiente: 'producao' }, urlWebhook: URL_WH, db, asaas: A.asaas }); check(r.erro === 'chave_invalida' && !D.conexoes.size, 'chave recusada pelo Asaas: nada é guardado');
  r = await L.acaoConectar({ user, corpo: { chave: CH, ambiente: 'sandbox' }, urlWebhook: URL_WH, db, asaas: A.asaas }); check(r.erro === 'chave_invalida', 'chave de produção usada como sandbox é recusada');
  A.S.fora = true; r = await L.acaoConectar({ user, corpo: { chave: CH, ambiente: 'producao' }, urlWebhook: URL_WH, db, asaas: A.asaas }); check(r.erro === 'provedor_indisponivel' && !D.conexoes.size, 'Asaas fora do ar: avisa e não guarda'); A.S.fora = false;
  r = await L.acaoConectar({ user: null, corpo: { chave: CH, ambiente: 'producao' }, urlWebhook: URL_WH, db, asaas: A.asaas }); check(r.erro === 'login', 'sem login não conecta');
  r = await L.acaoConectar({ user, corpo: { chave: CH, ambiente: 'producao' }, urlWebhook: URL_WH, db, asaas: A.asaas });
  const cx = D.conexoes.get('u1'); const wh = [...A.S.webhooks.values()][0];
  check(r.ok === true && r.ambiente === 'producao' && !JSON.stringify(r).includes(CH) && !JSON.stringify(r).includes(cx.token), 'conectou — e a resposta NÃO devolve a chave nem o token');
  check(cx.chave === CH && cx.token.length >= 32 && wh && wh.authToken === cx.token && wh.url === URL_WH && wh.email === 'dono@x.com' && wh.enabled && wh.apiVersion === 3 && wh.events.join() === 'PAYMENT_CONFIRMED,PAYMENT_RECEIVED,PAYMENT_REFUNDED', 'webhook criado no Asaas com o token guardado e os 3 eventos');
  check(cx.webhook_id === wh.id && A.S.chamadas.filter((c) => c.metodo === 'POST' && c.caminho === '/webhooks').every((c) => c.chave === CH), 'id do webhook guardado; webhook criado com a chave do lojista');
  const velho = wh.id; r = await L.acaoConectar({ user, corpo: { chave: CH, ambiente: 'producao' }, urlWebhook: URL_WH, db, asaas: A.asaas });
  check(r.ok && A.S.webhooks.size === 1 && !A.S.webhooks.has(velho) && D.conexoes.get('u1').token !== cx.token, 'reconectar troca o webhook (o antigo é apagado) e gera token novo');
  const falhaGuardar = { ...db, guardarConexao: async () => { throw new Error('x'); } }; const antes = A.S.webhooks.size;
  r = await L.acaoConectar({ user: { id: 'u2', email: 'b@x.com' }, corpo: { chave: CH, ambiente: 'producao' }, urlWebhook: URL_WH, db: falhaGuardar, asaas: A.asaas }); check(r.erro === 'interno' && A.S.webhooks.size === antes, 'se não conseguir guardar a chave, desfaz o webhook que criou');
  r = await L.acaoDesconectar({ user, db, asaas: A.asaas }); check(r.ok && !D.conexoes.size && A.S.webhooks.size === 0, 'desconectar apaga a conexão e o webhook'); }

// ---- cobrar ----
async function cenario() {
  const A = criarAsaasSimulado(); const m = criarDbSimulado(); const user = { id: 'u1', email: 'dono@x.com' };
  m.D.lojas.set('u1', 'Mercadinho do Zé'); await L.acaoConectar({ user, corpo: { chave: CH, ambiente: 'producao' }, urlWebhook: URL_WH, db: m.db, asaas: A.asaas });
  return { A, ...m, cobrar: (corpo, extra = {}) => L.acaoCobrar({ corpo, db: m.db, asaas: A.asaas, ...extra }) };
}
{ const { A, D, novoPedido, cobrar } = await cenario(); const p = novoPedido();
  check((await cobrar({ pedido: 'x', documento: CPF })).erro === 'pedido_invalido' && (await cobrar({ pedido: PID.replace('0001', '9999'), documento: CPF })).erro === 'pedido_invalido', 'pedido inexistente / código inválido');
  check((await cobrar({ pedido: p.id, documento: '123' })).erro === 'documento_invalido' && A.S.cobrancas.size === 0, 'CPF/CNPJ inválido: nem chama o Asaas');
  const r = await cobrar({ pedido: p.id, documento: '529.982.247-25' });
  const cob = [...A.S.cobrancas.values()][0];
  check(r.ok && r.forma === 'pix' && r.payload.startsWith('00020126') && r.imagem && r.expira_em, 'Pix: devolve o copia e cola e o QR');
  check(cob.value === 32 && cob.billingType === 'PIX' && cob.externalReference === p.id && /Pedido 1 - Mercadinho do Zé/.test(cob.description) && D.pedidos.get(p.id).asaas_pagamento_id === cob.id, 'cobrança criada com o valor do PEDIDO no banco (R$ 32,00) e ligada ao pedido');
  check([...A.S.clientes.values()][0].cpfCnpj === CPF && !JSON.stringify(D.pedidos.get(p.id)).includes(CPF), 'o CPF vai só para o Asaas (não fica no nosso banco)');
  const r2 = await cobrar({ pedido: p.id, documento: CPF }); check(r2.ok && r2.payload === r.payload && A.S.cobrancas.size === 1 && A.S.clientes.size === 1, 'chamar de novo (recarregar a página) não cria outra cobrança');
  check(A.S.chamadas.every((c) => c.chave === CH), 'cobrança feita com a chave do lojista');
  // valor que o cliente tente mandar é ignorado
  const p2 = novoPedido({ total_centavos: 1999 }); await cobrar({ pedido: p2.id, documento: CPF, valor: 1, total: 1 }); check([...A.S.cobrancas.values()].find((c) => c.externalReference === p2.id).value === 19.99, 'valor vem do pedido salvo, nunca do que o navegador manda'); }
{ const { A, D, novoPedido, cobrar } = await cenario(); const p = novoPedido({ pagamento: 'cartao_online' });
  const r = await cobrar({ pedido: p.id, documento: CNPJ }); check(r.ok && r.forma === 'cartao' && /^https:\/\//.test(r.url) && [...A.S.cobrancas.values()][0].billingType === 'CREDIT_CARD', 'cartão: devolve o link seguro do Asaas (os dados do cartão nunca passam por aqui)'); }
{ const { A, novoPedido, cobrar } = await cenario();
  check((await cobrar({ pedido: novoPedido({ pagamento: 'dinheiro' }).id, documento: CPF })).erro === 'pedido_invalido', 'pedido de pagamento na loja não gera cobrança online');
  check((await cobrar({ pedido: novoPedido({ expira_em: new Date(Date.now() - 1000).toISOString() }).id, documento: CPF })).erro === 'pedido_expirado', 'pedido vencido não gera cobrança');
  check((await cobrar({ pedido: novoPedido({ status: 'cancelado' }).id, documento: CPF })).erro === 'pedido_expirado', 'pedido cancelado não gera cobrança');
  check((await cobrar({ pedido: novoPedido({ pagamento_status: 'pago', status: 'pago' }).id, documento: CPF })).ja_pago === true, 'pedido já pago: avisa e não cobra de novo');
  check((await cobrar({ pedido: novoPedido({ user_id: 'u-sem-conexao' }).id, documento: CPF })).erro === 'loja_sem_pagamento_online' && A.S.cobrancas.size === 0, 'loja sem Asaas conectado: não cobra');
  A.S.falhaPagamento = 500; check((await cobrar({ pedido: novoPedido().id, documento: CPF })).erro === 'provedor_indisponivel', 'Asaas com erro 500: "provedor indisponível"'); A.S.falhaPagamento = 400; const r = await cobrar({ pedido: novoPedido().id, documento: CPF }); check(r.erro === 'provedor_recusou' && r.detalhe === 'Falha simulada.', 'Asaas recusou (400): devolve o motivo'); A.S.falhaPagamento = null;
  A.S.fora = true; check((await cobrar({ pedido: novoPedido().id, documento: CPF })).erro === 'provedor_indisponivel', 'Asaas fora do ar'); A.S.fora = false; }
{ // corrida: duas chamadas ao mesmo tempo -> uma só cobrança fica
  const { A, D, novoPedido, cobrar } = await cenario(); const p = novoPedido();
  const [a, b] = await Promise.all([cobrar({ pedido: p.id, documento: CPF }), cobrar({ pedido: p.id, documento: CPF })]);
  check(a.ok && b.ok && a.payload === b.payload && A.S.cobrancas.size === 1 && D.pedidos.get(p.id).asaas_pagamento_id === [...A.S.cobrancas.keys()][0], 'duas chamadas ao mesmo tempo: sobra UMA cobrança (a extra é apagada)'); }

// ---- webhook ----
async function comPagamento(opc = {}) {
  const c = await cenario(); const p = c.novoPedido(opc); const r = await c.cobrar({ pedido: p.id, documento: CPF }); const pid = c.D.pedidos.get(p.id).asaas_pagamento_id;
  const token = c.D.conexoes.get('u1').token;
  const enviar = (corpo, t = token) => L.tratarWebhook({ token: t, texto: typeof corpo === 'string' ? corpo : JSON.stringify(corpo), db: c.db, asaas: c.A.asaas });
  return { ...c, p, pid, token, enviar, r };
}
{ const w = await comPagamento();
  w.A.pagar(w.pid); const corpo = w.A.corpoWebhook('PAYMENT_RECEIVED', w.pid);
  check((await w.enviar(corpo, 'token-errado')).status === 401 && (await w.enviar(corpo, '')).status === 401 && (await w.enviar(corpo, null)).status === 401 && w.D.pedidos.get(w.p.id).pagamento_status === 'pendente', 'token errado, vazio ou ausente: 401 e nada muda');
  const r = await w.enviar(corpo); const ped = w.D.pedidos.get(w.p.id);
  check(r.status === 200 && ped.pagamento_status === 'pago' && ped.status === 'pago' && w.D.confirmacoes === 1, 'pagamento confirmado pelo Asaas: o pedido vira Pago');
  const r2 = await w.enviar(corpo); check(r2.status === 200 && r2.corpo.repetido === true && w.D.confirmacoes === 1, 'o mesmo evento chegando de novo não faz nada (sem duplicar)');
  const r3 = await w.enviar(w.A.corpoWebhook('PAYMENT_CONFIRMED', w.pid)); check(r3.status === 200 && w.D.confirmacoes === 1 && ped.pagamento_status === 'pago', 'outro evento do mesmo pagamento (CONFIRMED depois do RECEIVED): continua um só pagamento'); }
{ const w = await comPagamento(); // evento FALSO: diz "recebido", mas o Asaas diz que está pendente
  const falso = w.A.corpoWebhook('PAYMENT_RECEIVED', w.pid, { payment: { status: 'RECEIVED', value: 32 } });
  const r = await w.enviar(falso); check(r.status === 200 && r.corpo.acao === 'ignorar' && w.D.pedidos.get(w.p.id).pagamento_status === 'pendente', 'webhook dizendo "pago" mas o Asaas diz pendente: NÃO confirma (confere no provedor)'); }
{ const w = await comPagamento({ total_centavos: 5000 }); w.A.pagar(w.pid); w.A.S.cobrancas.get(w.pid).value = 10; // valor menor que o do pedido
  const r = await w.enviar(w.A.corpoWebhook('PAYMENT_RECEIVED', w.pid)); check(r.status === 200 && w.D.pedidos.get(w.p.id).pagamento_status === 'pendente' && r.corpo.resultado && r.corpo.resultado.erro === 'valor_menor', 'valor pago menor que o do pedido: não confirma'); }
{ const w = await comPagamento(); w.A.pagar(w.pid);
  const outro = w.novoPedido(); const r = await w.enviar(w.A.corpoWebhook('PAYMENT_RECEIVED', w.pid, { payment: { externalReference: outro.id } }));
  check(r.status === 200 && w.D.pedidos.get(outro.id).pagamento_status === 'pendente' && w.D.pedidos.get(w.p.id).pagamento_status === 'pendente', 'pagamento de um pedido apontando para outro pedido: nenhum dos dois é confirmado'); }
{ const w = await comPagamento(); w.A.pagar(w.pid); const c = w.A.corpoWebhook('PAYMENT_RECEIVED', w.pid, { payment: { id: 'pay_inventado' } });
  const r = await w.enviar(c); check(r.status === 200 && r.corpo.ignorado === 'pagamento_diferente' && w.D.pedidos.get(w.p.id).pagamento_status === 'pendente', 'cobrança que não é a do pedido: ignorada'); }
{ const w = await comPagamento(); w.A.pagar(w.pid); const c2 = await cenario(); // token de OUTRA loja não vale
  const r = await L.tratarWebhook({ token: c2.D.conexoes.get('u1').token, texto: JSON.stringify(w.A.corpoWebhook('PAYMENT_RECEIVED', w.pid)), db: w.db, asaas: w.A.asaas }); check(r.status === 401, 'token de outra loja não vale'); }
{ const w = await comPagamento(); w.A.pagar(w.pid); w.A.S.fora = true; const r = await w.enviar(w.A.corpoWebhook('PAYMENT_RECEIVED', w.pid)); check(r.status === 502 && w.D.pedidos.get(w.p.id).pagamento_status === 'pendente', 'não deu para conferir no Asaas: responde erro para ele tentar de novo (não confirma às cegas)'); w.A.S.fora = false;
  const r2 = await w.enviar(w.A.corpoWebhook('PAYMENT_RECEIVED', w.pid)); check(r2.status === 200 && w.D.pedidos.get(w.p.id).pagamento_status === 'pago', 'na tentativa seguinte confirma'); }
{ const w = await comPagamento(); check((await w.enviar('{ isto nao e json')).status === 400 && (await w.enviar('x'.repeat(70000))).status === 400, 'corpo inválido ou enorme: 400');
  check((await w.enviar({ id: 'evt_x', event: 'PAYMENT_OVERDUE', payment: { id: w.pid } })).corpo.ignorado === 'evento' && (await w.enviar({ id: 'e', event: 'PAYMENT_RECEIVED', payment: { id: w.pid, externalReference: 'zzz' } })).corpo.ignorado === 'formato', 'eventos sem interesse e formato estranho: 200 sem efeito');
  check((await w.enviar(w.A.corpoWebhook('PAYMENT_RECEIVED', w.pid, { payment: { externalReference: '99999999-9999-4999-8999-999999999999' } }))).corpo.ignorado === 'pedido', 'pedido que não existe: 200 sem efeito'); }
{ const w = await comPagamento(); w.A.pagar(w.pid); await w.enviar(w.A.corpoWebhook('PAYMENT_RECEIVED', w.pid)); w.A.estornar(w.pid);
  const ev = w.A.corpoWebhook('PAYMENT_REFUNDED', w.pid); const r = await w.enviar(ev); const ped = w.D.pedidos.get(w.p.id);
  check(r.status === 200 && ped.pagamento_status === 'estornado' && ped.status === 'cancelado' && w.D.estornos === 1, 'estorno confirmado: pedido cancelado e pagamento "estornado"');
  await w.enviar(ev); check(w.D.estornos === 1, 'estorno repetido não duplica');
  const r2 = await w.enviar(w.A.corpoWebhook('PAYMENT_RECEIVED', w.pid, { payment: { status: 'RECEIVED' } })); check(ped.pagamento_status === 'estornado' && w.D.confirmacoes === 1, 'depois do estorno, um "recebido" atrasado não reabre o pedido'); }
{ const w = await comPagamento(); w.A.pagar(w.pid); const r = await w.enviar(w.A.corpoWebhook('PAYMENT_REFUNDED', w.pid)); check(w.D.pedidos.get(w.p.id).pagamento_status === 'pendente' && r.corpo.acao === 'ignorar', 'evento de estorno mas o Asaas não diz REFUNDED: ignora'); }

console.log(`\nunit_loja_asaas: ${ok} OK, ${falhas} falhas`); process.exit(falhas ? 1 : 0);
