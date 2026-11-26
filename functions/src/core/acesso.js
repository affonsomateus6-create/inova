// REGRA DE ACESSO — decide se a pessoa pode usar o sistema e quais recursos. Roda no servidor (bloqueio real)
// e uma cópia idêntica roda no app (só para mostrar/esconder). Os testes garantem que as duas dão o mesmo resultado.
import { IDS_RECURSOS } from './catalogo.js';
// Entrada: assinatura (doc server-only), planos (map id→plano), config, agora (ISO).
export function calcularAcesso({ assinatura, planos, config, agora }) {
  const hoje = new Date(agora).getTime();
  const cfg = config || {};
  const plano = assinatura && assinatura.planoId && planos ? planos[assinatura.planoId] || null : null;
  const todos = {};
  const nega = (motivo, extra = {}) => ({ liberado: false, motivo, planoId: assinatura ? assinatura.planoId || null : null, plano, recursos: {}, status: assinatura ? assinatura.status : 'sem_assinatura', statusPagamento: assinatura ? assinatura.statusPagamento || null : null, acessoAte: assinatura ? assinatura.acessoAte || null : null, avisos: [], ...extra });
  // A config precisa ter chegado. Sem ela, bloqueia (falha fechada), nunca libera por engano.
  if (!config) return nega('config_indisponivel');
  if (cfg.exigirAssinatura === false) {
    // Chave de lançamento desligada: libera TODOS os recursos do catálogo, com ou sem plano.
    for (const id of IDS_RECURSOS) todos[id] = true;
    return { liberado: true, motivo: null, planoId: plano ? plano.id : null, plano, recursos: todos, status: assinatura ? assinatura.status : 'sem_assinatura', statusPagamento: assinatura ? assinatura.statusPagamento || null : null, acessoAte: assinatura ? assinatura.acessoAte || null : null, avisos: ['controle_desligado'] };
  }
  if (!assinatura || assinatura.status === 'sem_assinatura') return nega('sem_assinatura');
  // Plano desativado (ativo:false) só some da vitrine: quem já assinou continua com o que contratou.
  if (!plano) return nega('plano_indisponivel');
  const ate = assinatura.acessoAte ? new Date(assinatura.acessoAte).getTime() : null;
  const folgaRenov = (cfg.toleranciaRenovacaoHoras ?? 24) * 3600e3;
  const carencia = (cfg.diasCarencia ?? 3) * 86400e3;
  const avisos = [];
  let ok = false, motivo = null;
  switch (assinatura.status) {
    case 'ativa': ok = ate === null || hoje <= ate + folgaRenov; if (!ok) motivo = 'periodo_vencido'; break;
    case 'em_atraso': ok = ate !== null && hoje <= ate + carencia; avisos.push('pagamento_em_atraso'); if (!ok) motivo = 'inadimplente'; break;
    case 'cancelada': ok = ate !== null && hoje <= ate; if (ok) avisos.push('cancelamento_agendado'); else motivo = 'cancelada'; break;
    case 'pausada': motivo = 'pausada'; break;
    case 'encerrada': motivo = 'encerrada'; break;
    case 'pendente': motivo = 'pagamento_pendente'; break;
    default: motivo = 'status_desconhecido';
  }
  if (!ok) return nega(motivo);
  const recursos = {};
  for (const [id, v] of Object.entries(plano.recursos || {})) if (v === true) recursos[id] = true;
  return { liberado: true, motivo: null, planoId: plano.id, plano, recursos, status: assinatura.status, statusPagamento: assinatura.statusPagamento || null, acessoAte: assinatura.acessoAte || null, avisos };
}
export const temRecurso = (acesso, id) => !!(acesso && acesso.liberado && acesso.recursos && acesso.recursos[id] === true);
