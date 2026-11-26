// MÁQUINA DE ESTADOS DA ASSINATURA (pura: recebe dados, devolve a decisão; não toca em banco nem em rede).
// Regras de ouro:
//  1. Só o webhook autenticado muda plano/status. A página de retorno do checkout NUNCA libera nada.
//  2. Evento de OUTRA assinatura/pedido não altera o plano vigente (ex.: o cancelamento da assinatura antiga num upgrade).
//  3. Oferta que não está cadastrada nos planos NUNCA libera acesso.
//  4. Evento fora de ordem ou repetido não reativa uma assinatura encerrada.
import { MESES_POR_PERIODO, somarMeses } from './util.js';
import { calcularAcesso } from './acesso.js';

export const EVENTOS_QUE_PRECISAM_DE_USUARIO = ['purchase_approved', 'purchase_refused', 'pix_gerado', 'boleto_gerado', 'picpay_gerado', 'openfinance_nubank_gerado', 'subscription_created', 'subscription_canceled', 'subscription_renewed', 'subscription_renewal_refused', 'subscription_paused', 'subscription_resumed', 'subscription_late', 'subscription_late_recovered', 'refund', 'chargeback'];
const PENDENTES = ['pix_gerado', 'boleto_gerado', 'picpay_gerado', 'openfinance_nubank_gerado'];
const maxIso = (a, b) => (!a ? b : !b ? a : new Date(a) > new Date(b) ? a : b);

// Descobre a qual plano/período uma oferta da Cakto corresponde (inclui ofertas de upgrade).
export function resolverOferta(planos, ofertaId) {
  if (!ofertaId) return null;
  for (const p of Object.values(planos || {})) {
    for (const [periodo, d] of Object.entries(p.periodos || {})) {
      if (d && d.ofertaId && d.ofertaId === ofertaId) return { plano: p, periodo, upgradeDe: null };
      for (const [de, u] of Object.entries((d && d.upgradeDe) || {})) if (u && u.ofertaId && u.ofertaId === ofertaId) return { plano: p, periodo, upgradeDe: de };
    }
  }
  return null;
}
export function precoEsperado(plano, periodo, upgradeDe) {
  const d = plano && plano.periodos && plano.periodos[periodo];
  if (!d) return null;
  if (upgradeDe && d.upgradeDe && d.upgradeDe[upgradeDe] && Number.isInteger(d.upgradeDe[upgradeDe].precoCentavos)) return d.upgradeDe[upgradeDe].precoCentavos;
  return Number.isInteger(d.precoCentavos) ? d.precoCentavos : null;
}

function docBase(atual, uid, empresaId, agora) {
  if (atual) return { ...atual };
  return { uid, empresaId: empresaId || uid, planoId: null, periodo: null, status: 'sem_assinatura', statusPagamento: null, valorCentavos: null, moeda: 'BRL', provedor: 'cakto', provedorAssinaturaId: null, provedorPedidoId: null, provedorOfertaId: null, provedorProdutoId: null, emailCompra: null, acessoAte: null, acessoAteMs: null, proximaCobranca: null, canceladaEm: null, cancelamentoSolicitadoEm: null, motivoEncerramento: null, checkoutPendente: null, upgradeDe: null, criadoEm: agora };
}
const mesmaAssinatura = (a, ev) => !!a && ((ev.assinaturaId && a.provedorAssinaturaId === ev.assinaturaId) || (!ev.assinaturaId && ev.pedidoId && a.provedorPedidoId === ev.pedidoId));

export function decidir({ ev, atual, uid, empresaId, planos, config, checkout, agora }) {
  const out = { resultado: 'ignorado', motivo: null, patch: null, pagamento: null, efeitos: [], alertas: [], checkout: null, indices: [] };
  const fim = (r, m) => { out.resultado = r; out.motivo = m || null; return out; };
  if (!ev.conhecido) return fim('ignorado', 'evento_desconhecido');
  const meus = mesmaAssinatura(atual, ev);
  const doc = docBase(atual, uid, empresaId, agora);
  const cfg = { ...(config || {}), exigirAssinatura: true };
  const meses = (periodo) => MESES_POR_PERIODO[periodo] || 1;
  const pag = (status, extra = {}) => ({ id: ev.chave, uid, tipoEvento: ev.tipo, pedidoId: ev.pedidoId, assinaturaId: ev.assinaturaId, refId: ev.refId, planoId: doc.planoId, periodo: doc.periodo, valorCentavos: ev.valorCentavos, metodo: ev.metodo, status, em: agora, ...extra });
  const aplicar = (campos) => {
    const novo = { ...doc, ...campos, uid, atualizadoEm: agora, ultimoEvento: { chave: ev.chave, tipo: ev.tipo, em: agora } };
    novo.acessoAteMs = novo.acessoAte ? Date.parse(novo.acessoAte) : null;   // as regras do Firestore comparam NÚMERO, não texto
    out.patch = novo;
  };
  const indexar = () => { if (ev.assinaturaId && uid) out.indices.push({ id: ev.assinaturaId, uid }); };

  switch (ev.tipo) {
    case 'purchase_approved': {
      const of = resolverOferta(planos, ev.ofertaId);
      if (!of) { out.alertas.push('oferta_desconhecida'); return fim('ignorado', 'oferta_desconhecida'); }
      if (atual && ev.pedidoId && atual.provedorPedidoId === ev.pedidoId && atual.planoId === of.plano.id) return fim('duplicado', 'pedido_ja_aplicado');
      const vigente = !!atual && calcularAcesso({ assinatura: atual, planos, config: cfg, agora }).liberado;
      let upgrade = null;
      if (vigente && atual.provedorAssinaturaId !== ev.assinaturaId) {
        const sobe = of.plano.ordem > ((planos[atual.planoId] && planos[atual.planoId].ordem) || 0);
        if (!sobe) { // já tem acesso e comprou de novo (mesmo plano ou menor): NÃO troca; avisa o administrador
          out.alertas.push('compra_duplicada'); out.pagamento = pag('pago', { semEfeito: true, planoId: of.plano.id, periodo: of.periodo });
          return fim('ignorado', 'compra_duplicada');
        }
        upgrade = { planoId: atual.planoId, provedorAssinaturaId: atual.provedorAssinaturaId || null, cancelamento: atual.provedorAssinaturaId ? 'pendente' : 'nao_aplicavel', em: agora };
        if (atual.provedorAssinaturaId) out.efeitos.push({ tipo: 'cancelar_assinatura_anterior', assinaturaId: atual.provedorAssinaturaId });
      }
      const acessoAte = ev.proximaCobranca || somarMeses(agora, meses(of.periodo));
      const esperado = precoEsperado(of.plano, of.periodo, of.upgradeDe);
      if (esperado !== null && ev.valorCentavos !== null && ev.valorCentavos !== esperado) out.alertas.push('valor_divergente');
      if (ev.produtoTipo && ev.produtoTipo !== 'subscription') out.alertas.push('produto_sem_recorrencia');
      aplicar({ planoId: of.plano.id, periodo: of.periodo, status: 'ativa', statusPagamento: 'pago', valorCentavos: ev.valorCentavos ?? ev.ofertaPrecoCentavos, provedorAssinaturaId: ev.assinaturaId, provedorPedidoId: ev.pedidoId, provedorOfertaId: ev.ofertaId, provedorProdutoId: ev.produtoId, emailCompra: ev.email, acessoAte, proximaCobranca: ev.proximaCobranca || acessoAte, canceladaEm: null, cancelamentoSolicitadoEm: null, motivoEncerramento: null, checkoutPendente: null, upgradeDe: upgrade });
      out.pagamento = pag('pago', { planoId: of.plano.id, periodo: of.periodo, upgrade: !!upgrade });
      if (checkout) out.checkout = { token: checkout.token, status: 'usado', pedidoId: ev.pedidoId };
      indexar();
      return fim('aplicado', upgrade ? 'upgrade' : 'ativacao');
    }
    case 'subscription_created': {
      indexar();
      if (atual && !atual.provedorAssinaturaId && ev.pedidoId && atual.provedorPedidoId === ev.pedidoId) { aplicar({ provedorAssinaturaId: ev.assinaturaId }); return fim('aplicado', 'assinatura_vinculada'); }
      return fim('registrado', 'sem_liberacao_de_acesso'); // criar assinatura não significa pagamento aprovado
    }
    case 'pix_gerado': case 'boleto_gerado': case 'picpay_gerado': case 'openfinance_nubank_gerado': {
      if (!checkout) return fim('registrado', 'sem_checkout');
      aplicar({ checkoutPendente: { token: checkout.token, planoId: checkout.planoId, periodo: checkout.periodo, tipo: checkout.tipo, status: 'aguardando_pagamento', metodo: ev.metodo || ev.tipo, atualizadoEm: agora } });
      return fim('aplicado', 'pagamento_pendente'); // aguardando pagamento: NÃO libera nada
    }
    case 'purchase_refused': {
      if (!checkout || !atual) { out.pagamento = pag('recusado'); return fim('registrado', 'compra_recusada'); }
      aplicar({ checkoutPendente: { ...(atual.checkoutPendente || { token: checkout.token, planoId: checkout.planoId, periodo: checkout.periodo, tipo: checkout.tipo }), status: 'recusado', atualizadoEm: agora } });
      out.pagamento = pag('recusado');
      return fim('aplicado', 'compra_recusada');
    }
    case 'checkout_abandonment': return fim('ignorado', 'abandono_de_checkout');
    case 'refund_requested': return fim('registrado', 'reembolso_solicitado');
    default: break;
  }

  // ---- eventos de uma assinatura que JÁ existe ----
  if (!atual) { out.alertas.push('assinatura_desconhecida'); return fim('ignorado', 'assinatura_desconhecida'); }
  if (!meus) {
    if (ev.tipo === 'subscription_canceled' && atual.upgradeDe && ev.assinaturaId && atual.upgradeDe.provedorAssinaturaId === ev.assinaturaId) {
      aplicar({ upgradeDe: { ...atual.upgradeDe, cancelamento: 'feito' } });
      return fim('aplicado', 'cancelamento_anterior_confirmado');
    }
    return fim('ignorado', 'outra_assinatura'); // regra 2
  }
  const bloqueada = ['encerrada'].includes(atual.status);
  switch (ev.tipo) {
    case 'subscription_renewed': {
      if (bloqueada) return fim('ignorado', 'fora_de_ordem');
      if (atual.status === 'cancelada' && ev.assinaturaStatus !== 'active') return fim('ignorado', 'fora_de_ordem');
      if (ev.assinaturaStatus && !['active', 'trial'].includes(ev.assinaturaStatus)) return fim('ignorado', 'status_do_provedor_nao_ativo');
      const ate = ev.proximaCobranca || somarMeses(maxIso(agora, atual.acessoAte), meses(atual.periodo));
      aplicar({ status: 'ativa', statusPagamento: 'pago', acessoAte: ate, proximaCobranca: ate, valorCentavos: ev.valorCentavos ?? atual.valorCentavos, provedorPedidoId: ev.pedidoId || atual.provedorPedidoId, canceladaEm: null, motivoEncerramento: null });
      out.pagamento = pag('pago');
      return fim('aplicado', 'renovacao');
    }
    case 'subscription_renewal_refused': case 'subscription_late': {
      if (bloqueada || ['cancelada', 'pausada'].includes(atual.status)) return fim('ignorado', 'fora_de_ordem');
      aplicar({ status: 'em_atraso', statusPagamento: 'recusado' });
      out.pagamento = pag('recusado');
      return fim('aplicado', ev.tipo === 'subscription_late' ? 'atraso' : 'renovacao_recusada');
    }
    case 'subscription_late_recovered': {
      if (bloqueada || atual.status === 'cancelada') return fim('ignorado', 'fora_de_ordem');
      const ate = ev.proximaCobranca || somarMeses(maxIso(agora, atual.acessoAte), meses(atual.periodo));
      aplicar({ status: 'ativa', statusPagamento: 'pago', acessoAte: ate, proximaCobranca: ate });
      out.pagamento = pag('pago');
      return fim('aplicado', 'atraso_recuperado');
    }
    case 'subscription_canceled': {
      if (atual.status === 'cancelada' || bloqueada) return fim('duplicado', 'ja_cancelada');
      const porInadimplencia = atual.status === 'em_atraso';
      // Cancelou: o acesso vai até o fim do período JÁ PAGO. Cancelamento por inadimplência corta na hora.
      aplicar({ status: 'cancelada', canceladaEm: ev.canceladaEm || agora, motivoEncerramento: porInadimplencia ? 'inadimplencia' : 'cancelamento', acessoAte: porInadimplencia ? agora : atual.acessoAte, proximaCobranca: null });
      return fim('aplicado', porInadimplencia ? 'cancelada_por_inadimplencia' : 'cancelamento');
    }
    case 'subscription_paused': { if (bloqueada || atual.status === 'cancelada') return fim('ignorado', 'fora_de_ordem'); aplicar({ status: 'pausada' }); return fim('aplicado', 'pausada'); }
    case 'subscription_resumed': {
      if (bloqueada || atual.status === 'cancelada') return fim('ignorado', 'fora_de_ordem');
      aplicar({ status: 'ativa', ...(ev.proximaCobranca ? { acessoAte: ev.proximaCobranca, proximaCobranca: ev.proximaCobranca } : {}) });
      return fim('aplicado', 'retomada');
    }
    case 'refund': { aplicar({ status: 'encerrada', statusPagamento: 'reembolsado', acessoAte: agora, proximaCobranca: null, motivoEncerramento: 'reembolso' }); out.pagamento = pag('reembolsado'); return fim('aplicado', 'reembolso'); }
    case 'chargeback': { aplicar({ status: 'encerrada', statusPagamento: 'contestado', acessoAte: agora, proximaCobranca: null, motivoEncerramento: 'chargeback' }); out.pagamento = pag('contestado'); return fim('aplicado', 'chargeback'); }
    default: return fim('ignorado', 'evento_sem_regra');
  }
}
