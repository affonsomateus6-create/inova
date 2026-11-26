import { teste, assert, pedido, novoAmbiente, enviar, checkout, contar, caktoFalsa, AGORA, t, DIA } from './ajuda.mjs';
import { calcularAcesso } from '../src/core/acesso.js';
import { criarCheckout } from '../src/core/checkout.js';

const acesso = async (amb, uid, agora = AGORA) => calcularAcesso({ assinatura: await amb.repo.ler('assinaturas', uid), planos: amb.planos, config: await amb.repo.lerConfig(), agora });
async function inicialAtivo(amb, uid = 'u1') { const c = await checkout(amb, uid, 'inicial'); await enviar(amb, 'purchase_approved', pedido({ callback: c.token })); }
const pedidoAvancado = (token, o = {}) => pedido({ id: 'ped-adv', sub: 'sub-adv', oferta: 'OFERTA_AVANCADO', preco: 175, amount: 175, callback: token, proxima: '2026-12-15T12:00:00-03:00', ...o });

teste('UPGRADE completo: Inicial ativo → checkout de upgrade → pagamento do Avançado confirmado → Avançado liberado e Inicial antigo cancelado UMA vez', async () => {
  const amb = await novoAmbiente(); await inicialAtivo(amb); const cakto = caktoFalsa();
  const c = await checkout(amb, 'u1', 'avancado', t(5 * DIA)); assert.equal(c.tipo, 'upgrade'); assert.ok(c.url.startsWith('https://pay.cakto.com.br/OFERTA_AVANCADO?callback='));
  assert.ok(!(await acesso(amb, 'u1', t(5 * DIA))).recursos.equipe, 'ANTES de pagar continua Inicial (sem Equipe)');
  const r = await enviar(amb, 'purchase_approved', pedidoAvancado(c.token), { agora: t(5 * DIA), caktoApi: cakto });
  assert.equal(r.corpo.motivo, 'upgrade');
  const a = await amb.repo.ler('assinaturas', 'u1'); assert.deepEqual([a.planoId, a.status, a.valorCentavos, a.provedorAssinaturaId], ['avancado', 'ativa', 17500, 'sub-adv']);
  assert.deepEqual([a.upgradeDe.planoId, a.upgradeDe.provedorAssinaturaId, a.upgradeDe.cancelamento], ['inicial', 'sub-1', 'feito']);
  assert.deepEqual(cakto.chamadas, ['sub-1'], 'cancelou SÓ a assinatura antiga');
  assert.equal(a.acessoAte, '2026-12-15T15:00:00.000Z', 'novo ciclo = próxima cobrança informada pelo provedor (sem crédito do período antigo)');
  const ac = await acesso(amb, 'u1', t(5 * DIA)); assert.ok(ac.recursos.equipe && ac.recursos.cartao_tap && ac.recursos.investimentos);
});
teste('o cancelamento da assinatura ANTIGA (que nós mesmos pedimos) NÃO derruba o Avançado; renovação/reembolso do pedido antigo também não', async () => {
  const amb = await novoAmbiente(); await inicialAtivo(amb); const c = await checkout(amb, 'u1', 'avancado', t(5 * DIA));
  await enviar(amb, 'purchase_approved', pedidoAvancado(c.token), { agora: t(5 * DIA) });
  const cancel = await enviar(amb, 'subscription_canceled', pedido({ sub: 'sub-1', subStatus: 'canceled', proxima: null }), { agora: t(5 * DIA + 1000) });
  assert.equal(cancel.corpo.motivo, 'cancelamento_anterior_confirmado'); let a = await amb.repo.ler('assinaturas', 'u1'); assert.deepEqual([a.planoId, a.status], ['avancado', 'ativa']);
  const ref = await enviar(amb, 'refund', pedido({ id: 'ped-1', sub: 'sub-1' }), { agora: t(6 * DIA) }); assert.equal(ref.corpo.motivo, 'outra_assinatura');
  const ren = await enviar(amb, 'subscription_renewed', pedido({ id: 'ped-1b', sub: 'sub-1', periodo: 2, pagos: 2 }), { agora: t(6 * DIA) }); assert.equal(ren.corpo.motivo, 'outra_assinatura');
  a = await amb.repo.ler('assinaturas', 'u1'); assert.deepEqual([a.planoId, a.status, a.provedorAssinaturaId], ['avancado', 'ativa', 'sub-adv']);
});
teste('notificação REPETIDA do upgrade não libera duas vezes nem cancela a antiga de novo', async () => {
  const amb = await novoAmbiente(); await inicialAtivo(amb); const cakto = caktoFalsa(); const c = await checkout(amb, 'u1', 'avancado', t(5 * DIA));
  for (let i = 0; i < 4; i++) await enviar(amb, 'purchase_approved', pedidoAvancado(c.token), { agora: t(5 * DIA), caktoApi: cakto });
  await Promise.all(Array.from({ length: 4 }, () => enviar(amb, 'purchase_approved', pedidoAvancado(c.token), { agora: t(5 * DIA), caktoApi: cakto })));
  assert.deepEqual(cakto.chamadas, ['sub-1']); assert.equal(await contar(amb, 'pagamentos'), 2, '1 do Inicial + 1 do Avançado');
});
teste('upgrade quando o cancelamento da antiga FALHA: Avançado vale (o cliente pagou), mas vira alerta para não cobrar em dobro', async () => {
  const amb = await novoAmbiente(); await inicialAtivo(amb); const c = await checkout(amb, 'u1', 'avancado', t(5 * DIA));
  const r = await enviar(amb, 'purchase_approved', pedidoAvancado(c.token), { agora: t(5 * DIA), caktoApi: caktoFalsa({ falhar: true }) });
  assert.equal(r.status, 200); const a = await amb.repo.ler('assinaturas', 'u1'); assert.equal(a.planoId, 'avancado'); assert.equal(a.upgradeDe.cancelamento, 'falhou');
  assert.ok((await amb.repo.listarColecao('alertasAdmin')).some(x => x.tipo === 'cancelamento_anterior_falhou' && x.assinaturaId === 'sub-1' && x.status === 'aberto'));
});
teste('upgrade pago por PIX: gerar o Pix NÃO libera o Avançado; só a aprovação libera', async () => {
  const amb = await novoAmbiente(); await inicialAtivo(amb); const c = await checkout(amb, 'u1', 'avancado', t(5 * DIA));
  await enviar(amb, 'pix_gerado', pedidoAvancado(c.token, { metodo: 'pix' }), { agora: t(5 * DIA) });
  let a = await amb.repo.ler('assinaturas', 'u1'); assert.deepEqual([a.planoId, a.checkoutPendente.status], ['inicial', 'aguardando_pagamento']); assert.ok(!(await acesso(amb, 'u1', t(5 * DIA))).recursos.equipe);
  await enviar(amb, 'purchase_approved', pedidoAvancado(c.token, { metodo: 'pix' }), { agora: t(5 * DIA + 3600e3) });
  a = await amb.repo.ler('assinaturas', 'u1'); assert.equal(a.planoId, 'avancado'); assert.equal(a.checkoutPendente, null);
});
teste('OFERTA ESPECIAL de upgrade (preço da diferença configurado pelo dono): usa o link dela e não acusa divergência', async () => {
  const amb = await novoAmbiente(); amb.planos.avancado.periodos.mensal.upgradeDe = { inicial: { ofertaId: 'OFERTA_UPG', checkoutUrl: 'https://pay.cakto.com.br/OFERTA_UPG', precoCentavos: 17000 } }; await amb.repo.gravar('planos', 'avancado', amb.planos.avancado);
  await inicialAtivo(amb); const c = await checkout(amb, 'u1', 'avancado', t(5 * DIA)); assert.ok(c.url.startsWith('https://pay.cakto.com.br/OFERTA_UPG?callback='));
  await enviar(amb, 'purchase_approved', pedidoAvancado(c.token, { oferta: 'OFERTA_UPG', amount: 170, preco: 170 }), { agora: t(5 * DIA) });
  const a = await amb.repo.ler('assinaturas', 'u1'); assert.deepEqual([a.planoId, a.valorCentavos], ['avancado', 17000]); assert.ok(!(await amb.repo.listarColecao('alertasAdmin')).some(x => x.tipo === 'valor_divergente'));
});
teste('regras do checkout: mesmo plano => já assina; Avançado→Inicial => sem downgrade automático; plano/oferta/URL inválidos recusados', async () => {
  const amb = await novoAmbiente(); await inicialAtivo(amb);
  await assert.rejects(() => checkout(amb, 'u1', 'inicial', t(DIA)), /ja_assinante/);
  const c = await checkout(amb, 'u1', 'avancado', t(5 * DIA)); await enviar(amb, 'purchase_approved', pedidoAvancado(c.token), { agora: t(5 * DIA) });
  await assert.rejects(() => checkout(amb, 'u1', 'inicial', t(6 * DIA)), /downgrade_nao_suportado/);
  await assert.rejects(() => checkout(amb, 'u1', 'fantasma', t(6 * DIA)), /plano_indisponivel/);
  await assert.rejects(() => criarCheckout({ repo: amb.repo, uid: 'u1', planoId: 'avancado', periodo: 'anual', agora: t(6 * DIA) }), /periodo_indisponivel/);
  const amb2 = await novoAmbiente(); amb2.planos.inicial.periodos.mensal.ofertaId = ''; await amb2.repo.gravar('planos', 'inicial', amb2.planos.inicial); await assert.rejects(() => checkout(amb2, 'x', 'inicial'), /oferta_nao_configurada/);
  const amb3 = await novoAmbiente(); amb3.planos.inicial.periodos.mensal.checkoutUrl = 'http://pay.cakto.com.br/X'; await amb3.repo.gravar('planos', 'inicial', amb3.planos.inicial); await assert.rejects(() => checkout(amb3, 'x', 'inicial'), /checkout_url_invalida/);
});
teste('checkout: token único e imprevisível por tentativa, link com callback (mesmo se a URL já tem parâmetros), duplo clique reaproveita, validade configurada', async () => {
  const amb = await novoAmbiente(); amb.planos.inicial.periodos.mensal.checkoutUrl = 'https://pay.cakto.com.br/OFERTA_INICIAL?ref=site'; await amb.repo.gravar('planos', 'inicial', amb.planos.inicial);
  const a = await checkout(amb, 'u1', 'inicial'); const u = new URL(a.url); assert.equal(u.searchParams.get('ref'), 'site'); assert.equal(u.searchParams.get('callback'), a.token); assert.match(a.token, /^[A-Za-z0-9_-]{30,}$/);
  const b = await checkout(amb, 'u1', 'inicial', t(10 * 1000)); assert.equal(b.token, a.token); assert.equal(b.reutilizado, true);
  const c = await checkout(amb, 'u1', 'inicial', t(5 * 60 * 1000)); assert.notEqual(c.token, a.token);
  const doc = await amb.repo.ler('checkouts', c.token); assert.deepEqual([doc.uid, doc.tipo, doc.status], ['u1', 'novo', 'aberto']); assert.equal(Date.parse(doc.expiraEm) - Date.parse(doc.criadoEm), 72 * 3600e3);
  assert.ok(!JSON.stringify(doc).includes('@'), 'o token e o documento não carregam dado pessoal');
});
teste('segunda compra com Inicial JÁ VENCIDO é ativação nova (não upgrade) e não tenta cancelar nada', async () => {
  const amb = await novoAmbiente(); await inicialAtivo(amb); const cakto = caktoFalsa();
  const c = await checkout(amb, 'u1', 'avancado', t(60 * DIA)); assert.equal(c.tipo, 'novo', 'Inicial venceu: não há assinatura vigente');
  await enviar(amb, 'purchase_approved', pedidoAvancado(c.token), { agora: t(60 * DIA), caktoApi: cakto }); const a = await amb.repo.ler('assinaturas', 'u1');
  assert.deepEqual([a.planoId, a.upgradeDe, cakto.chamadas], ['avancado', null, []]);
});
