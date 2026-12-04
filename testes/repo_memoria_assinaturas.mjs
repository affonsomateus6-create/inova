// Banco "de mentira" em memória que se comporta como as funções SQL da migration 0011 (cakto_aplicar / cakto_recalcular_acesso, hoje usadas pelo AbacatePay):
// idempotência por chave, índices únicos, controle de versão, atomicidade e recálculo do acesso. Só para testar a lógica.
import { calcularAcesso } from '../supabase/functions/abacatepay-webhook/logica.mjs';
const REPROCESSAVEIS = ['erro', 'vinculo_pendente', 'oferta_desconhecida'];
export const PLANOS = [
  { plano: 'inicial', nome: 'Inicial', valor_centavos: 4700, ordem: 1, ativo: true, ofertas: [], produtos: ['prod_inicial_m'] },
  { plano: 'medio', nome: 'Médio', valor_centavos: 8900, ordem: 2, ativo: true, ofertas: [], produtos: ['prod_medio_m'] },
  { plano: 'avancado', nome: 'Avançado', valor_centavos: 13700, ordem: 3, ativo: true, ofertas: [], produtos: ['prod_avancado_m'] },
  // semestral (9%) e anual (16%) de desconto sobre mensal x meses (mesmas contas das migrations 0015 e 0017)
  ...[['inicial', 'Inicial', 4700, 1], ['medio', 'Médio', 8900, 2], ['avancado', 'Avançado', 13700, 3]].flatMap(([plano, nome, v, ordem]) => [['semestral', 6, 'sem'], ['anual', 12, 'anu']].map(([ciclo, m, k]) => (
    { plano, ciclo, nome, valor_centavos: Math.round(v * m * (ciclo === 'anual' ? 0.84 : 0.91)), ordem, ativo: true, ofertas: [], produtos: ['prod_' + plano + '_' + k] }))),
];
export function criarMundo({ agora = '2026-11-22T12:00:00.000Z', usuarios = [], planos = PLANOS, cfg = {} } = {}) {
  const w = {
    agora, cfg: { dias_tolerancia: 3, folga_renovacao_horas: 24, ...cfg }, planos: structuredClone(planos),
    perfis: {}, assinaturas: [], pagamentos: [], eventos: {}, checkouts: {}, falhas: { aplicar: 0 }, chamadasAplicar: 0, seq: 0,
  };
  for (const u of usuarios) w.perfis[u.id] = { user_id: u.id, email: u.email, email_confirmado: u.confirmado !== false, origem: u.origem ?? null, teste_inicio: u.teste_inicio ?? null, teste_ate: u.teste_ate ?? null, assinante_ate: null, plano: null };
  const vivo = (s) => ['ativa', 'em_atraso', 'pausada', 'cancelada'].includes(s.status);
  const repo = {
    planos: async () => w.planos,
    config: async () => w.cfg,
    checkoutPorGateway: async (id) => { const e = Object.entries(w.checkouts).find(([, c]) => c.gateway_checkout_id === id); return e ? { token: e[0], ...e[1] } : null; },
    checkoutPorToken: async (t) => (w.checkouts[t] ? { token: t, ...w.checkouts[t] } : null),
    assinaturaPorCakto: async (id) => structuredClone(w.assinaturas.find(s => s.cakto_assinatura_id === id) || null),
    assinaturaPorPedido: async (id) => structuredClone(w.assinaturas.find(s => s.cakto_pedido_id === id || s.cakto_ultimo_pedido_id === id) || null),
    assinaturaVigenteDoUsuario: async (u) => structuredClone(w.assinaturas.filter(s => s.user_id === u && ['ativa', 'em_atraso', 'pausada'].includes(s.status)).at(-1) || null),
    assinaturasVigentes: async (u) => structuredClone(w.assinaturas.filter(s => s.user_id === u && ['ativa', 'em_atraso', 'pausada'].includes(s.status) && Date.parse(s.acesso_ate) > Date.parse(w.agora))),
    usuarioPorEmailConfirmado: async (e) => (Object.values(w.perfis).find(p => p.email.toLowerCase() === e && p.email_confirmado) || {}).user_id || null,
    pedidoPago: async (p) => w.pagamentos.some(g => g.cakto_pedido_id === p && g.status === 'pago'),
    origemDoPerfil: async (u) => (w.perfis[u] ? w.perfis[u].origem : null),
    registrarErro: async ({ chave, tipo, ev, erro }) => { if (!w.eventos[chave] || REPROCESSAVEIS.includes(w.eventos[chave].resultado)) w.eventos[chave] = { chave, tipo, ev, resultado: 'erro', erro, tentativas: (w.eventos[chave]?.tentativas || 0) + 1 }; },
    async aplicar(evento, dec) {
      w.chamadasAplicar++;
      if (w.falhas.aplicar > 0) { w.falhas.aplicar--; throw new Error('conflito_versao'); }
      const snap = structuredClone({ a: w.assinaturas, p: w.pagamentos, e: w.eventos, c: w.checkouts, pf: w.perfis });
      try {
        const ex = w.eventos[evento.chave];
        if (ex && !REPROCESSAVEIS.includes(ex.resultado)) return { resultado: 'duplicado', motivo: 'evento_ja_processado' };
        w.eventos[evento.chave] = { chave: evento.chave, tipo: evento.tipo, user_id: evento.user_id, ev: evento.ev, resultado: dec.resultado, motivo: dec.motivo, alertas: dec.alertas, tentativas: (ex?.tentativas || 0) + 1 };
        const u = evento.user_id; let id = null;
        if (u && dec.sub) {
          if (!dec.sub.id) {
            const c = dec.sub.campos;
            if (c.cakto_assinatura_id && w.assinaturas.some(s => s.cakto_assinatura_id === c.cakto_assinatura_id)) throw Object.assign(new Error('duplicate key'), { code: '23505' });
            if (c.cakto_pedido_id && w.assinaturas.some(s => s.cakto_pedido_id === c.cakto_pedido_id)) throw Object.assign(new Error('duplicate key'), { code: '23505' });
            id = 'sub' + (++w.seq); w.assinaturas.push({ id, user_id: u, versao: 1, atraso_desde: null, cancelada_em: null, encerrada_em: null, motivo_encerramento: null, ...c });
          } else {
            const s = w.assinaturas.find(x => x.id === dec.sub.id && x.user_id === u && x.versao === dec.sub.versao);
            if (!s) throw new Error('conflito_versao');
            Object.assign(s, dec.sub.campos, { versao: s.versao + 1 }); id = s.id;
          }
        }
        if (u && dec.pagamento) {
          const p = dec.pagamento;
          if (p.status === 'pago' && p.pedido && w.pagamentos.some(g => g.cakto_pedido_id === p.pedido && g.status === 'pago')) throw Object.assign(new Error('duplicate key'), { code: '23505' });
          w.pagamentos.push({ user_id: u, assinatura_id: p.assinatura_id || id, evento_chave: evento.chave, cakto_pedido_id: p.pedido, status: p.status, valor_centavos: p.valor, metodo: p.metodo, plano: p.plano, em: p.em, tipo_evento: evento.tipo });
        }
        if (u && dec.checkout && w.checkouts[dec.checkout.token] && w.checkouts[dec.checkout.token].user_id === u) Object.assign(w.checkouts[dec.checkout.token], { status: dec.checkout.status, pedido_id: dec.checkout.pedido });
        if (u && dec.recalcular) {
          const subs = w.assinaturas.filter(s => s.user_id === u);
          if (subs.length) {
            const r = calcularAcesso(subs, w.cfg, w.agora);
            if (r.assinanteAte) { w.perfis[u].assinante_ate = r.assinanteAte; w.perfis[u].plano = r.plano; }
            else { const at = w.perfis[u].assinante_ate || w.agora; w.perfis[u].assinante_ate = Date.parse(at) < Date.parse(w.agora) ? at : w.agora; }
          }
        }
        return { resultado: dec.resultado, motivo: dec.motivo, assinatura_id: id };
      } catch (e) { w.assinaturas = snap.a; w.pagamentos = snap.p; w.eventos = snap.e; w.checkouts = snap.c; w.perfis = snap.pf; throw e; }   // rollback
    },
  };
  return { w, repo };
}
// Espelho de public.inova_meu_acesso() (que decide qual tela o app mostra)
export function estadoAcesso(p, agora) {
  const t = Date.parse(agora);
  if (p.assinante_ate && Date.parse(p.assinante_ate) > t) return 'assinante';
  if (p.teste_ate && Date.parse(p.teste_ate) > t) return 'teste';
  if (p.teste_inicio || p.assinante_ate) return 'expirado';
  return 'sem_teste';
}
