import { teste, assert, pedido, novoAmbiente, enviar, checkout, contar, caktoFalsa, requisicao, AGORA, t, DIA, SECRET } from './ajuda.mjs';
import { calcularAcesso } from '../src/core/acesso.js';
import { processarWebhook } from '../src/core/webhook.js';
import { vincularPendente } from '../src/core/admin.js';
import { seg } from './ajuda.mjs';

const acesso = async (amb, uid, agora = AGORA) => { const a = await amb.repo.ler('assinaturas', uid); return calcularAcesso({ assinatura: a, planos: amb.planos, config: { ...(await amb.repo.lerConfig()) }, agora }); };
// Compra aprovada com checkout criado pelo próprio fluxo (callback real do nosso servidor).
async function comprar(amb, uid = 'u1', plano = 'inicial', o = {}) {
  const c = await checkout(amb, uid, plano);
  const r = await enviar(amb, 'purchase_approved', pedido({ callback: c.token, oferta: plano === 'inicial' ? 'OFERTA_INICIAL' : 'OFERTA_AVANCADO', preco: plano === 'inicial' ? 89.9 : 175, amount: plano === 'inicial' ? 89.9 : 175, ...o }));
  return { c, r };
}

teste('COMPRA: pagamento aprovado + callback do nosso checkout => assinatura ativa, paga, com próxima cobrança; histórico gravado', async () => {
  const amb = await novoAmbiente(); const { c, r } = await comprar(amb);
  assert.equal(r.status, 200); assert.equal(r.corpo.resultado, 'aplicado');
  const a = await amb.repo.ler('assinaturas', 'u1');
  assert.deepEqual([a.status, a.statusPagamento, a.planoId, a.periodo, a.valorCentavos, a.provedorAssinaturaId, a.empresaId, a.checkoutPendente], ['ativa', 'pago', 'inicial', 'mensal', 8990, 'sub-1', 'u1', null]);
  assert.equal(a.acessoAte, '2026-12-10T15:00:00.000Z'); assert.equal(a.proximaCobranca, a.acessoAte);
  assert.equal(await contar(amb, 'pagamentos'), 1); assert.equal((await amb.repo.ler('checkouts', c.token)).status, 'usado'); assert.equal((await amb.repo.ler('assinaturasProvedor', 'sub-1')).uid, 'u1');
  const ac = await acesso(amb, 'u1'); assert.ok(ac.liberado && ac.recursos.clientes && !ac.recursos.equipe);
});
teste('ANTES de pagar nada é liberado: só abrir o checkout não dá acesso', async () => {
  const amb = await novoAmbiente(); await checkout(amb, 'u1', 'inicial');
  const a = await amb.repo.ler('assinaturas', 'u1'); assert.equal(a.status, 'sem_assinatura'); assert.equal(a.checkoutPendente.status, 'aberto'); assert.equal((await acesso(amb, 'u1')).liberado, false);
});
teste('NOTIFICAÇÃO REPETIDA: o mesmo evento 5x em sequência e 5x ao mesmo tempo gera UM pagamento, UM registro e UMA ativação', async () => {
  const amb = await novoAmbiente(); const c = await checkout(amb, 'u1', 'inicial'); const dados = pedido({ callback: c.token });
  const r1 = await enviar(amb, 'purchase_approved', dados); assert.equal(r1.corpo.resultado, 'aplicado');
  for (let i = 0; i < 4; i++) assert.equal((await enviar(amb, 'purchase_approved', dados)).corpo.resultado, 'duplicado');
  const paralelo = await Promise.all(Array.from({ length: 5 }, () => enviar(amb, 'purchase_approved', dados))); assert.ok(paralelo.every(x => x.status === 200 && x.corpo.resultado === 'duplicado'));
  assert.equal(await contar(amb, 'pagamentos'), 1); assert.equal(await contar(amb, 'eventosPagamento'), 1);
  // e em PARALELO desde o primeiro (corrida real): só um aplica
  const amb2 = await novoAmbiente(); const c2 = await checkout(amb2, 'u2', 'inicial'); const d2 = pedido({ callback: c2.token, id: 'ped-9', sub: 'sub-9' });
  const corr = await Promise.all(Array.from({ length: 6 }, () => enviar(amb2, 'purchase_approved', d2)));
  assert.equal(corr.filter(x => x.corpo.resultado === 'aplicado').length, 1); assert.equal(await contar(amb2, 'pagamentos'), 1);
});
teste('Assinatura INVÁLIDA => 401 e NADA é gravado', async () => {
  const amb = await novoAmbiente(); const antes = await contar(amb, 'eventosPagamento');
  const r = await enviar(amb, 'purchase_approved', pedido({ callback: 'x'.repeat(20) }), { secret: 'segredo-errado' }); assert.equal(r.status, 401);
  const s = await enviar(amb, 'purchase_approved', pedido(), { assinar: false }); assert.equal(s.status, 401);
  assert.equal(await contar(amb, 'eventosPagamento'), antes); assert.equal(await contar(amb, 'assinaturas'), 0);
});
teste('JSON quebrado e evento sem nome => 400 (não 200, para não esconder erro)', async () => {
  const amb = await novoAmbiente(); const a = requisicao('x', {}, { corpoLivre: '{quebrado' });
  assert.equal((await processarWebhook({ ...a, repo: amb.repo, caktoApi: caktoFalsa(), seg })).status, 400);
  const b = requisicao('x', {}, { corpoLivre: JSON.stringify({ data: {} }) }); assert.equal((await processarWebhook({ ...b, repo: amb.repo, caktoApi: caktoFalsa(), seg })).status, 400);
});
teste('OFERTA DESCONHECIDA nunca libera acesso (fica registrado e vira alerta para o administrador)', async () => {
  const amb = await novoAmbiente(); const c = await checkout(amb, 'u1', 'inicial');
  const r = await enviar(amb, 'purchase_approved', pedido({ callback: c.token, oferta: 'OFERTA_QUE_NAO_EXISTE' }));
  assert.equal(r.corpo.motivo, 'oferta_desconhecida'); assert.equal((await acesso(amb, 'u1')).liberado, false);
  assert.ok((await amb.repo.listarColecao('alertasAdmin')).some(a => a.tipo === 'oferta_desconhecida' && a.status === 'aberto'));
});
teste('VALOR diferente do cadastrado (cupom, parcelamento): libera pelo que o provedor cobrou, mas avisa o administrador', async () => {
  const amb = await novoAmbiente(); const c = await checkout(amb, 'u1', 'inicial');
  await enviar(amb, 'purchase_approved', pedido({ callback: c.token, amount: 49.9 }));
  assert.equal((await acesso(amb, 'u1')).liberado, true); assert.equal((await amb.repo.ler('assinaturas', 'u1')).valorCentavos, 4990); assert.ok((await amb.repo.listarColecao('alertasAdmin')).some(a => a.tipo === 'valor_divergente'));
});
teste('QUEM É O CLIENTE: sem callback usa o e-mail só se for VERIFICADO; senão fica pendente (não libera) até o administrador vincular', async () => {
  const ok = await novoAmbiente({ emails: { 'cliente@teste.com': 'u7' } });
  assert.equal((await enviar(ok, 'purchase_approved', pedido())).corpo.resultado, 'aplicado'); assert.equal((await ok.repo.ler('assinaturas', 'u7')).status, 'ativa');
  const sem = await novoAmbiente(); const r = await enviar(sem, 'purchase_approved', pedido());
  assert.equal(r.corpo.resultado, 'vinculo_pendente'); assert.equal(await contar(sem, 'assinaturas'), 0); assert.equal(await contar(sem, 'vinculosPendentes'), 1);
  assert.equal((await enviar(sem, 'purchase_approved', pedido())).corpo.resultado, 'duplicado');
  const chave = (await sem.repo.listarColecao('vinculosPendentes'))[0].id;
  const v = await vincularPendente({ repo: sem.repo, caktoApi: caktoFalsa(), adminUid: 'adm', chave, uid: 'u5', agora: AGORA }); assert.equal(v.resultado, 'aplicado');
  assert.equal((await sem.repo.ler('assinaturas', 'u5')).status, 'ativa'); assert.equal((await sem.repo.ler('vinculosPendentes', chave)).status, 'resolvido');
  await assert.rejects(() => vincularPendente({ repo: sem.repo, caktoApi: caktoFalsa(), adminUid: 'adm', chave, uid: 'u5', agora: AGORA }), /vinculo_ja_resolvido/);
  assert.equal(await contar(sem, 'pagamentos'), 1);
});
teste('CALLBACK malicioso (tentando apontar para outro caminho do banco) é descartado sem efeito', async () => {
  const amb = await novoAmbiente({ emails: { 'cliente@teste.com': 'u3' } });
  const r = await enviar(amb, 'purchase_approved', pedido({ callback: '../../assinaturas/vitima' }));
  assert.equal(r.status, 200); assert.equal((await amb.repo.ler('assinaturas', 'u3')).status, 'ativa'); assert.equal(await amb.repo.ler('assinaturas', 'vitima'), null);
});
teste('RENOVAÇÃO paga estende o acesso e registra o pagamento; renovação de assinatura que não conhecemos NÃO libera nada', async () => {
  const amb = await novoAmbiente(); await comprar(amb);
  const r = await enviar(amb, 'subscription_renewed', pedido({ id: 'ped-2', periodo: 2, pagos: 2, proxima: '2027-01-10T12:00:00-03:00' }), { agora: t(30 * DIA) });
  assert.equal(r.corpo.motivo, 'renovacao'); const a = await amb.repo.ler('assinaturas', 'u1'); assert.equal(a.acessoAte, '2027-01-10T15:00:00.000Z'); assert.equal(await contar(amb, 'pagamentos'), 2);
  const estranha = await enviar(await novoAmbiente(), 'subscription_renewed', pedido({ sub: 'sub-fantasma', email: 'ninguem@x.com' })); assert.equal(estranha.corpo.resultado, 'vinculo_pendente');
});
teste('INADIMPLÊNCIA: renovação recusada => em atraso com carência de 3 dias; passou a carência => bloqueado; pagamento recuperado => volta', async () => {
  const amb = await novoAmbiente(); await comprar(amb); // acessoAte = 2026-12-10T15:00Z
  const r = await enviar(amb, 'subscription_renewal_refused', pedido({ id: 'ped-2', periodo: 2, pagos: 1 }), { agora: t(30 * DIA) });
  assert.equal(r.corpo.motivo, 'renovacao_recusada'); const a = await amb.repo.ler('assinaturas', 'u1'); assert.deepEqual([a.status, a.statusPagamento], ['em_atraso', 'recusado']);
  const fim = Date.parse(a.acessoAte); const ate = (ms) => new Date(fim + ms).toISOString();
  assert.equal((await acesso(amb, 'u1', ate(2 * DIA))).liberado, true, 'dentro da carência'); assert.equal((await acesso(amb, 'u1', ate(4 * DIA))).motivo, 'inadimplente');
  await enviar(amb, 'subscription_late_recovered', pedido({ id: 'ped-3', periodo: 2, pagos: 2, proxima: '2027-01-12T12:00:00-03:00' }), { agora: t(33 * DIA) });
  const b = await amb.repo.ler('assinaturas', 'u1'); assert.deepEqual([b.status, b.statusPagamento, b.acessoAte], ['ativa', 'pago', '2027-01-12T15:00:00.000Z']);
});
teste('subscription_late também põe em atraso; cancelamento do provedor por inadimplência CORTA o acesso na hora', async () => {
  const amb = await novoAmbiente(); await comprar(amb);
  await enviar(amb, 'subscription_late', pedido({ id: 'ped-2', periodo: 2 }), { agora: t(30 * DIA) }); assert.equal((await amb.repo.ler('assinaturas', 'u1')).status, 'em_atraso');
  await enviar(amb, 'subscription_canceled', pedido({ id: 'ped-2', periodo: 2, subStatus: 'canceled' }), { agora: t(34 * DIA) });
  const a = await amb.repo.ler('assinaturas', 'u1'); assert.deepEqual([a.status, a.motivoEncerramento, a.acessoAte], ['cancelada', 'inadimplencia', t(34 * DIA)]); assert.equal((await acesso(amb, 'u1', t(34 * DIA + 1000))).liberado, false);
});
teste('CANCELAMENTO pelo cliente: segue com acesso até o fim do período PAGO e depois bloqueia; evento repetido não muda nada', async () => {
  const amb = await novoAmbiente(); await comprar(amb);
  const r = await enviar(amb, 'subscription_canceled', pedido({ periodo: 1, subStatus: 'canceled', proxima: null, canceladaEm: AGORA }), { agora: t(5 * DIA) });
  assert.equal(r.corpo.motivo, 'cancelamento'); const a = await amb.repo.ler('assinaturas', 'u1'); assert.deepEqual([a.status, a.acessoAte, a.proximaCobranca, a.motivoEncerramento], ['cancelada', '2026-12-10T15:00:00.000Z', null, 'cancelamento']);
  assert.ok((await acesso(amb, 'u1', t(20 * DIA))).liberado); assert.ok((await acesso(amb, 'u1', t(20 * DIA))).avisos.includes('cancelamento_agendado')); assert.equal((await acesso(amb, 'u1', t(31 * DIA))).liberado, false);
  const dup = await enviar(amb, 'subscription_canceled', pedido({ periodo: 1, subStatus: 'canceled', proxima: null, canceladaEm: AGORA }), { agora: t(5 * DIA) }); assert.equal(dup.corpo.resultado, 'duplicado');
  const outro = await enviar(amb, 'subscription_canceled', pedido({ id: 'outro-id', periodo: 1, subStatus: 'canceled', proxima: null }), { agora: t(6 * DIA) }); assert.equal(outro.corpo.motivo, 'ja_cancelada');
});
teste('REEMBOLSO e CHARGEBACK cortam o acesso NA HORA; uma renovação atrasada/fora de ordem NÃO reativa', async () => {
  for (const [evento, pagamento, motivo] of [['refund', 'reembolsado', 'reembolso'], ['chargeback', 'contestado', 'chargeback']]) {
    const amb = await novoAmbiente(); await comprar(amb);
    await enviar(amb, evento, pedido(), { agora: t(2 * DIA) });
    const a = await amb.repo.ler('assinaturas', 'u1'); assert.deepEqual([a.status, a.statusPagamento, a.motivoEncerramento, a.acessoAte], ['encerrada', pagamento, motivo, t(2 * DIA)]);
    assert.equal((await acesso(amb, 'u1', t(2 * DIA + 1))).liberado, false);
    const volta = await enviar(amb, 'subscription_renewed', pedido({ id: 'ped-x', periodo: 2, pagos: 2 }), { agora: t(3 * DIA) }); assert.equal(volta.corpo.motivo, 'fora_de_ordem');
    assert.equal((await amb.repo.ler('assinaturas', 'u1')).status, 'encerrada');
  }
});
teste('PAUSAR bloqueia; RETOMAR volta; "reembolso solicitado" só registra (ainda não é reembolso)', async () => {
  const amb = await novoAmbiente(); await comprar(amb);
  await enviar(amb, 'subscription_paused', pedido({ periodo: 1 }), { agora: t(3 * DIA) }); assert.equal((await acesso(amb, 'u1', t(3 * DIA))).motivo, 'pausada');
  await enviar(amb, 'subscription_resumed', pedido({ periodo: 1, proxima: '2027-01-05T12:00:00-03:00' }), { agora: t(4 * DIA) }); assert.equal((await acesso(amb, 'u1', t(4 * DIA))).liberado, true);
  const r = await enviar(amb, 'refund_requested', pedido()); assert.equal(r.corpo.motivo, 'reembolso_solicitado'); assert.equal((await amb.repo.ler('assinaturas', 'u1')).status, 'ativa');
});
teste('PIX/boleto GERADO e compra RECUSADA não liberam nada; só a aprovação libera', async () => {
  const amb = await novoAmbiente(); const c = await checkout(amb, 'u1', 'inicial');
  await enviar(amb, 'pix_gerado', pedido({ callback: c.token, metodo: 'pix' })); let a = await amb.repo.ler('assinaturas', 'u1'); assert.equal(a.checkoutPendente.status, 'aguardando_pagamento'); assert.equal((await acesso(amb, 'u1')).liberado, false);
  await enviar(amb, 'purchase_refused', pedido({ callback: c.token, id: 'ped-r' })); a = await amb.repo.ler('assinaturas', 'u1'); assert.equal(a.checkoutPendente.status, 'recusado'); assert.equal((await acesso(amb, 'u1')).liberado, false);
  await enviar(amb, 'purchase_approved', pedido({ callback: c.token })); assert.equal((await acesso(amb, 'u1')).liberado, true); assert.equal((await amb.repo.ler('assinaturas', 'u1')).checkoutPendente, null);
});
teste('EVENTO DESCONHECIDO ou abandono de checkout: responde 200, fica registrado, não muda nada', async () => {
  const amb = await novoAmbiente(); await comprar(amb);
  const a = await enviar(amb, 'evento_novo_da_cakto', pedido({ id: 'zz' })); assert.deepEqual([a.status, a.corpo.motivo], [200, 'evento_desconhecido']);
  const b = await enviar(amb, 'checkout_abandonment', pedido({ id: 'yy' })); assert.equal(b.corpo.motivo, 'abandono_de_checkout'); assert.equal((await amb.repo.ler('assinaturas', 'u1')).status, 'ativa');
});
teste('FALHA NO MEIO da gravação: nada fica pela metade e o REENVIO da Cakto funciona depois', async () => {
  const amb = await novoAmbiente(); const c = await checkout(amb, 'u1', 'inicial'); const dados = pedido({ callback: c.token });
  amb.repo.gancho.antesDoCommit = async () => { throw new Error('queda do banco'); };
  await assert.rejects(() => enviar(amb, 'purchase_approved', dados), /queda do banco/);   // o endpoint responderia 500 e a Cakto tentaria de novo
  assert.equal(await contar(amb, 'eventosPagamento'), 0); assert.equal(await contar(amb, 'pagamentos'), 0); assert.equal((await amb.repo.ler('assinaturas', 'u1')).status, 'sem_assinatura');
  amb.repo.gancho.antesDoCommit = null; const r = await enviar(amb, 'purchase_approved', dados); assert.equal(r.corpo.resultado, 'aplicado'); assert.equal((await acesso(amb, 'u1')).liberado, true);
});
teste('COMPRA DUPLICADA do mesmo plano com acesso vigente não troca nada e gera alerta (para reembolsar/cancelar)', async () => {
  const amb = await novoAmbiente({ emails: { 'cliente@teste.com': 'u1' } }); await comprar(amb);
  const r = await enviar(amb, 'purchase_approved', pedido({ id: 'ped-dup', sub: 'sub-dup', callback: null }));
  assert.equal(r.corpo.motivo, 'compra_duplicada'); assert.equal((await amb.repo.ler('assinaturas', 'u1')).provedorAssinaturaId, 'sub-1'); assert.ok((await amb.repo.listarColecao('alertasAdmin')).some(a => a.tipo === 'compra_duplicada'));
});
