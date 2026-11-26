import { teste, assert, requisicao, pedido, SECRET, AGORA, seg, novoAmbiente, t, DIA } from './ajuda.mjs';
import { centavos, somarMeses, reais } from '../src/core/util.js';
import { verificarWebhook, normalizarEvento } from '../src/core/cakto.js';
import { calcularAcesso, temRecurso } from '../src/core/acesso.js';
import { PLANOS_PADRAO, CONFIG_PADRAO, IDS_RECURSOS } from '../src/core/catalogo.js';

const ver = (req, o = {}) => verificarWebhook({ rawBody: req.rawBody, headers: req.headers, secret: SECRET, agoraMs: Date.parse(AGORA), ...o });

teste('dinheiro em centavos: 79.9→7990, "255.00"→25500, "R$ 1.234,56"→123456; formato estranho → null (não adivinha)', () => {
  assert.equal(centavos(79.9), 7990); assert.equal(centavos('255.00'), 25500); assert.equal(centavos('R$ 1.234,56'), 123456); assert.equal(centavos('79,90'), 7990); assert.equal(centavos(0.1 + 0.2), 30);
  for (const x of [null, undefined, '', 'abc', '1.2.3', NaN, '12,345,67']) assert.equal(centavos(x), null, String(x));
  assert.equal(reais(7990), 'R$ 79,90'); assert.equal(reais(25500), 'R$ 255,00'); assert.equal(reais(123456), 'R$ 1.234,56');
});
teste('somar meses respeita o calendário (31/jan+1=28/fev; ano bissexto; dez→jan)', () => {
  assert.equal(somarMeses('2026-01-31T10:00:00.000Z', 1).slice(0, 10), '2026-02-28'); assert.equal(somarMeses('2028-01-31T10:00:00.000Z', 1).slice(0, 10), '2028-02-29');
  assert.equal(somarMeses('2026-12-15T10:00:00.000Z', 1).slice(0, 10), '2027-01-15'); assert.equal(somarMeses('2026-11-10T12:00:00.000Z', 12).slice(0, 10), '2027-11-10');
});

// ---------- autenticação do webhook ----------
teste('webhook assinado corretamente (v1=HMAC-SHA256 de "{timestamp}.{corpo}") é aceito', () => { assert.deepEqual(ver(requisicao('purchase_approved', pedido())), { ok: true, metodo: 'assinatura' }); });
teste('assinatura com outro segredo, corpo adulterado em 1 caractere ou assinatura trocada são RECUSADOS', () => {
  const r = requisicao('purchase_approved', pedido());
  assert.equal(ver(requisicao('purchase_approved', pedido(), { secret: 'outro-segredo' }), {}).erro, 'assinatura_invalida');
  const adulterado = { ...r, rawBody: Buffer.from(r.rawBody.toString().replace('89.9', '0.01')) }; assert.equal(ver(adulterado).erro, 'assinatura_invalida');
  const outra = requisicao('purchase_approved', pedido({ id: 'ped-2' })); assert.equal(ver({ rawBody: r.rawBody, headers: outra.headers }).erro, 'assinatura_invalida');
});
teste('a assinatura vale para os BYTES recebidos: mudar só os espaços do JSON invalida (prova que não usa JSON reserializado)', () => {
  const r = requisicao('purchase_approved', pedido()); const reformatado = Buffer.from(JSON.stringify(JSON.parse(r.rawBody.toString()), null, 2));
  assert.equal(ver({ rawBody: reformatado, headers: r.headers }).erro, 'assinatura_invalida');
});
teste('sem cabeçalhos de assinatura: recusado por padrão; o "secret" do corpo só vale se a configuração permitir', () => {
  const r = requisicao('purchase_approved', pedido(), { assinar: false });
  assert.equal(ver(r).erro, 'assinatura_ausente');
  assert.deepEqual(ver(r, { exigirAssinatura: false }), { ok: true, metodo: 'secret_corpo' });
  assert.equal(ver(requisicao('purchase_approved', pedido(), { assinar: false, secret: 'errado' }), { exigirAssinatura: false }).erro, 'secret_invalido');
  assert.equal(ver(requisicao('x', {}, { assinar: false, corpoLivre: 'não é json' }), { exigirAssinatura: false }).erro, 'json_invalido');
});
teste('cabeçalhos incompletos, formato inválido e timestamp ruim são recusados (nunca cai para o secret do corpo)', () => {
  const r = requisicao('purchase_approved', pedido());
  assert.equal(ver({ rawBody: r.rawBody, headers: { 'X-Cakto-Timestamp': r.headers['X-Cakto-Timestamp'] } }, { exigirAssinatura: false }).erro, 'cabecalhos_incompletos');
  assert.equal(ver({ rawBody: r.rawBody, headers: { ...r.headers, 'X-Cakto-Signature': 'v2=abc' } }).erro, 'assinatura_formato_invalido');
  assert.equal(ver({ rawBody: r.rawBody, headers: { ...r.headers, 'X-Cakto-Timestamp': 'abc' } }).erro, 'timestamp_invalido');
});
teste('timestamp muito antigo ou do futuro é recusado (janela configurável); nomes de cabeçalho não diferenciam maiúsculas', () => {
  const velho = requisicao('purchase_approved', pedido(), { agora: t(-3 * DIA) }); assert.equal(ver(velho).erro, 'timestamp_fora_da_janela');
  assert.equal(ver(velho, { toleranciaSeg: 5 * 86400 }).ok, true, 'janela maior aceita');
  assert.equal(ver(requisicao('purchase_approved', pedido(), { agora: t(3 * DIA) })).erro, 'timestamp_fora_da_janela');
  const r = requisicao('purchase_approved', pedido()); const minus = Object.fromEntries(Object.entries(r.headers).map(([k, v]) => [k.toLowerCase(), v])); assert.equal(ver({ rawBody: r.rawBody, headers: minus }).ok, true);
});
teste('segredo NÃO configurado => recusa tudo (nunca valida com chave vazia)', () => {
  const r = requisicao('purchase_approved', pedido(), { secret: '' }); assert.equal(verificarWebhook({ rawBody: r.rawBody, headers: r.headers, secret: '', agoraMs: Date.parse(AGORA) }).erro, 'secret_nao_configurado');
});

// ---------- leitura do evento ----------
teste('evento documentado da Cakto (subscription_canceled) é lido; o secret NÃO sai dele', () => {
  const corpo = { secret: SECRET, event: 'subscription_canceled', data: { id: '2a348a25', refId: '6JPuFrA', customer: { name: 'Teste', email: 'Teste@Gmail.com', phone: '222', docNumber: '222' }, offer: { id: '7oYLwWh', name: 'Novo produto', price: 25 }, product: { name: 'P', id: 'fe46', type: 'subscription' }, subscription: { id: '21401964', status: 'canceled', current_period: 11, paid_payments_quantity: 11, next_payment_date: null, canceledAt: '2025-05-15T16:19:33.336005-03:00' }, status: 'scheduled', amount: 25, paymentMethod: 'credit_card', card: { holderName: 'x', lastDigits: '4242' } } };
  const ev = normalizarEvento(corpo, JSON.stringify(corpo));
  assert.equal(ev.ok, true); assert.equal(ev.tipo, 'subscription_canceled'); assert.equal(ev.assinaturaId, '21401964'); assert.equal(ev.email, 'teste@gmail.com'); assert.equal(ev.valorCentavos, 2500); assert.equal(ev.proximaCobranca, null); assert.ok(ev.canceladaEm.startsWith('2025-05-15'));
  assert.ok(!JSON.stringify(ev).includes(SECRET) && !JSON.stringify(ev).includes('4242') && !JSON.stringify(ev).includes('holderName'), 'sem segredo nem dados de cartão');
});
teste('chave de idempotência: mesmo evento = mesma chave; renovação de outro período = outra chave; Webhook V2 (data em lista) funciona', () => {
  const ev = (d, e = 'subscription_renewed') => normalizarEvento({ event: e, data: d }, JSON.stringify(d));
  const a = ev(pedido({ periodo: 2, pagos: 2 })), b = ev(pedido({ periodo: 2, pagos: 2 })), c = ev(pedido({ periodo: 3, pagos: 3 }));
  assert.equal(a.chave, b.chave); assert.notEqual(a.chave, c.chave);
  assert.equal(normalizarEvento({ event: 'purchase_approved', data: [pedido()] }, '{}').pedidoId, 'ped-1');
  assert.match(normalizarEvento({ event: 'purchase_approved', data: {} }, '{"x":1}').chave, /^cakto_purchase_approved_h[0-9a-f]{24}$/, 'sem id => hash do corpo');
  assert.equal(normalizarEvento({ data: {} }, '').ok, false); assert.equal(normalizarEvento(null, '').ok, false); assert.equal(normalizarEvento({ event: 'evento_novo', data: {} }, '{}').conhecido, false);
});
teste('callback: lido de data.callback; chave nunca contém caracteres de caminho', () => {
  const ev = normalizarEvento({ event: 'purchase_approved', data: { ...pedido({ callback: 'abc123DEF456ghi789' }), id: 'x/../y' } }, '{}');
  assert.equal(ev.callback, 'abc123DEF456ghi789'); assert.ok(!ev.chave.includes('/') && !ev.chave.includes('.'));
});

// ---------- regra de acesso ----------
const P = JSON.parse(JSON.stringify(PLANOS_PADRAO)); const cfg = { ...CONFIG_PADRAO, exigirAssinatura: true };
const ass = (o) => ({ planoId: 'inicial', status: 'ativa', statusPagamento: 'pago', acessoAte: t(10 * DIA), ...o });
const ac = (assinatura, o = {}) => calcularAcesso({ assinatura, planos: P, config: o.config === undefined ? cfg : o.config, agora: o.agora || AGORA });
teste('acesso: cada status — ativa libera; pausada, encerrada, pendente e desconhecido bloqueiam', () => {
  assert.equal(ac(ass()).liberado, true); assert.equal(ac(ass({ status: 'pausada' })).motivo, 'pausada'); assert.equal(ac(ass({ status: 'encerrada' })).motivo, 'encerrada'); assert.equal(ac(ass({ status: 'pendente' })).motivo, 'pagamento_pendente'); assert.equal(ac(ass({ status: 'xyz' })).motivo, 'status_desconhecido');
  assert.equal(ac(null).motivo, 'sem_assinatura'); assert.equal(ac(ass({ status: 'sem_assinatura' })).motivo, 'sem_assinatura'); assert.equal(ac(ass({ planoId: 'fantasma' })).motivo, 'plano_indisponivel');
});
teste('acesso: período vencido tem folga de renovação (24 h); em atraso tem carência (3 dias); cancelada vale até o fim do período pago', () => {
  assert.equal(ac(ass({ acessoAte: t(-2 * 3600e3) })).liberado, true, 'venceu há 2 h: dentro da folga'); assert.equal(ac(ass({ acessoAte: t(-25 * 3600e3) })).motivo, 'periodo_vencido');
  assert.equal(ac(ass({ status: 'em_atraso', acessoAte: t(-2 * DIA) })).liberado, true); assert.ok(ac(ass({ status: 'em_atraso', acessoAte: t(-2 * DIA) })).avisos.includes('pagamento_em_atraso')); assert.equal(ac(ass({ status: 'em_atraso', acessoAte: t(-4 * DIA) })).motivo, 'inadimplente');
  const c = ac(ass({ status: 'cancelada', acessoAte: t(5 * DIA) })); assert.ok(c.liberado && c.avisos.includes('cancelamento_agendado')); assert.equal(ac(ass({ status: 'cancelada', acessoAte: t(-1000) })).motivo, 'cancelada');
});
teste('acesso: libera SÓ os recursos do plano (Inicial não tem Equipe; Avançado tem tudo); plano desativado não tira de quem já assina', () => {
  const i = ac(ass()), a = ac(ass({ planoId: 'avancado' }));
  assert.ok(temRecurso(i, 'clientes') && !temRecurso(i, 'equipe') && !temRecurso(i, 'cartao_tap') && !temRecurso(i, 'inexistente'));
  assert.ok(IDS_RECURSOS.every(id => temRecurso(a, id)));
  P.inicial.ativo = false; assert.equal(ac(ass()).liberado, true); P.inicial.ativo = true;
  assert.ok(!temRecurso(ac(ass({ status: 'pausada' })), 'clientes'), 'bloqueado não tem recurso nenhum');
});
teste('acesso: config ausente BLOQUEIA (falha fechada); exigirAssinatura=false libera tudo (chave de lançamento)', () => {
  assert.equal(ac(ass(), { config: null }).motivo, 'config_indisponivel');
  const aberto = ac(null, { config: { ...cfg, exigirAssinatura: false } }); assert.ok(aberto.liberado && IDS_RECURSOS.every(id => temRecurso(aberto, id)) && aberto.avisos.includes('controle_desligado'));
});
