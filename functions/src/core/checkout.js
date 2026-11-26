// CHECKOUT, UPGRADE E CANCELAMENTO (lado servidor). O app nunca decide plano: pede aqui, e o plano só muda
// quando o webhook autenticado da Cakto confirmar o pagamento.
import { calcularAcesso } from './acesso.js';
import { CONFIG_PADRAO } from './catalogo.js';
import { tokenAleatorio } from './util.js';

const mapaPlanos = (lista) => Object.fromEntries((lista || []).map(p => [p.id, p]));
const erro = (codigo, extra = {}) => Object.assign(new Error(codigo), { codigo, ...extra });

export async function criarCheckout({ repo, uid, planoId, periodo, agora = new Date().toISOString(), token = tokenAleatorio() }) {
  const planos = mapaPlanos(await repo.listarPlanos());
  const config = { ...CONFIG_PADRAO, ...((await repo.lerConfig()) || {}) };
  const plano = planos[planoId];
  if (!plano || plano.ativo === false) throw erro('plano_indisponivel');
  const dados = plano.periodos && plano.periodos[periodo];
  if (!dados) throw erro('periodo_indisponivel');
  const atual = await repo.ler('assinaturas', uid);
  const acesso = atual ? calcularAcesso({ assinatura: atual, planos, config: { ...config, exigirAssinatura: true }, agora }) : { liberado: false };
  let tipo = 'novo', url = dados.checkoutUrl, ofertaId = dados.ofertaId;
  if (acesso.liberado) {
    const ordemAtual = (planos[atual.planoId] && planos[atual.planoId].ordem) || 0;
    if (atual.planoId === planoId && atual.status !== 'cancelada') throw erro('ja_assinante');
    if (plano.ordem <= ordemAtual) throw erro('downgrade_nao_suportado'); // a Cakto não troca plano: para reduzir, cancele e assine depois
    tipo = 'upgrade';
    const esp = dados.upgradeDe && dados.upgradeDe[atual.planoId];
    if (esp && esp.checkoutUrl && esp.ofertaId) { url = esp.checkoutUrl; ofertaId = esp.ofertaId; }
  }
  if (!ofertaId || !url) throw erro('oferta_nao_configurada');
  let u; try { u = new URL(url); } catch { throw erro('checkout_url_invalida'); }
  if (u.protocol !== 'https:') throw erro('checkout_url_invalida');
  // Mesma escolha repetida em menos de 1 minuto: reaproveita o link (evita criar vários tokens por duplo clique).
  const p = atual && atual.checkoutPendente;
  if (p && p.status === 'aberto' && p.planoId === planoId && p.periodo === periodo && p.tipo === tipo && Date.parse(agora) - Date.parse(p.atualizadoEm) < 60000) {
    u.searchParams.set('callback', p.token);
    return { url: u.toString(), token: p.token, tipo, reutilizado: true };
  }
  const expiraEm = new Date(Date.parse(agora) + config.checkoutValidadeHoras * 3600e3).toISOString();
  u.searchParams.set('callback', token);  // identificador NOSSO (sem dado pessoal) que a Cakto devolve no webhook
  await repo.transacao(async (tx) => {
    const a = await tx.ler('assinaturas', uid);
    tx.criar('checkouts', token, { uid, empresaId: uid, planoId, periodo, tipo, ofertaId, status: 'aberto', criadoEm: agora, expiraEm });
    const base = a || { uid, empresaId: uid, planoId: null, periodo: null, status: 'sem_assinatura', statusPagamento: null, valorCentavos: null, moeda: 'BRL', provedor: 'cakto', provedorAssinaturaId: null, provedorPedidoId: null, provedorOfertaId: null, provedorProdutoId: null, emailCompra: null, acessoAte: null, acessoAteMs: null, proximaCobranca: null, canceladaEm: null, cancelamentoSolicitadoEm: null, motivoEncerramento: null, upgradeDe: null, criadoEm: agora };
    tx.gravar('assinaturas', uid, { ...base, checkoutPendente: { token, planoId, periodo, tipo, status: 'aberto', atualizadoEm: agora }, atualizadoEm: agora });
  });
  return { url: u.toString(), token, tipo, reutilizado: false };
}

// Pede à Cakto para encerrar as cobranças. O ACESSO continua até o fim do período já pago; quem muda o status
// no sistema é o webhook "subscription_canceled".
export async function cancelarAssinatura({ repo, caktoApi, uid, agora = new Date().toISOString() }) {
  const a = await repo.ler('assinaturas', uid);
  if (!a || !a.provedorAssinaturaId) throw erro('sem_assinatura');
  if (!['ativa', 'em_atraso', 'pausada'].includes(a.status)) throw erro('nada_a_cancelar');
  try { await caktoApi.cancelarAssinatura(a.provedorAssinaturaId); }
  catch (e) { throw erro(e && e.semCredenciais ? 'cancelamento_indisponivel' : 'falha_ao_cancelar', { status: e && e.status }); }
  await repo.transacao(async (tx) => {
    const cur = await tx.ler('assinaturas', uid);
    if (cur) tx.gravar('assinaturas', uid, { ...cur, cancelamentoSolicitadoEm: agora, atualizadoEm: agora });
    tx.criar('eventosPagamento', `solic_cancel_${uid}_${Date.parse(agora)}`.slice(0, 200), { provedor: 'cakto', tipo: 'cancelamento_solicitado', uid, resultado: 'registrado', recebidoEm: agora, origem: 'cliente', alertas: [], resumo: { assinaturaId: a.provedorAssinaturaId } });
  });
  return { ok: true, acessoAte: a.acessoAte };
}
