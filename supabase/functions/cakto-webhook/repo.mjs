// Acesso ao banco para o webhook e para as ações de assinatura. Recebe um cliente supabase-js COM chave de serviço
// (só existe dentro da Edge Function; o app nunca vê essa chave). Toda gravação importante passa pela função SQL cakto_aplicar.
const seguro = (v) => (/^[A-Za-z0-9._:-]{1,120}$/.test(String(v ?? '')) ? String(v) : null);
export function criarRepo(db) {
  const ler = async (q) => { const { data, error } = await q; if (error) throw error; return data ?? null; };
  const VIVAS = ['ativa', 'em_atraso', 'pausada'];
  return {
    // uma linha por plano + ciclo: o mensal vem de assinatura_planos; semestral e anual vêm de assinatura_ciclos
    planos: async () => {
      const mensais = (await ler(db.from('assinatura_planos').select('plano,nome,valor_centavos,ofertas,produtos,ativo'))) || [];
      const ciclos = (await ler(db.from('assinatura_ciclos').select('plano,ciclo,valor_centavos,ofertas,produtos,ativo'))) || [];
      return [...mensais.map((p) => ({ ...p, ciclo: 'mensal' })), ...ciclos.map((c) => ({ ...c, nome: (mensais.find((p) => p.plano === c.plano) || {}).nome || c.plano }))];
    },
    checkoutPorToken: (t) => (seguro(t) ? ler(db.from('checkouts').select('user_id,plano,origem,status').eq('token', t).maybeSingle()) : null),
    assinaturaPorCakto: (id) => (seguro(id) ? ler(db.from('assinaturas').select('*').eq('cakto_assinatura_id', id).maybeSingle()) : null),
    assinaturaPorPedido: (id) => (seguro(id) ? ler(db.from('assinaturas').select('*').or(`cakto_pedido_id.eq.${id},cakto_ultimo_pedido_id.eq.${id}`).limit(1).maybeSingle()) : null),
    assinaturaVigenteDoUsuario: (u) => ler(db.from('assinaturas').select('*').eq('user_id', u).in('status', VIVAS).order('atualizado_em', { ascending: false }).limit(1).maybeSingle()),
    assinaturasVigentes: async (u) => (await ler(db.from('assinaturas').select('id,plano,status,acesso_ate').eq('user_id', u).in('status', VIVAS).gt('acesso_ate', new Date().toISOString()))) || [],
    usuarioPorEmailConfirmado: async (e) => { const { data, error } = await db.rpc('cakto_usuario_por_email', { p_email: e }); if (error) throw error; return data || null; },
    pedidoPago: async (p) => !!(seguro(p) && (await ler(db.from('assinatura_pagamentos').select('id').eq('cakto_pedido_id', p).eq('status', 'pago').limit(1).maybeSingle()))),
    origemDoPerfil: async (u) => { const r = await ler(db.from('perfis').select('origem').eq('user_id', u).maybeSingle()); return r ? r.origem : null; },
    usuarioExiste: async (u) => !!(await ler(db.from('perfis').select('user_id').eq('user_id', u).maybeSingle())),
    async aplicar(evento, decisao) {
      const { data, error } = await db.rpc('cakto_aplicar', { p_evento: evento, p_decisao: decisao });
      if (error) throw Object.assign(new Error(error.message), { code: error.code });
      return data;
    },
    async registrarErro({ chave, tipo, ev, erro }) {
      await db.from('cakto_eventos').upsert({ chave, tipo, ev, resultado: 'erro', erro, processado_em: new Date().toISOString() }, { onConflict: 'chave', ignoreDuplicates: true });
    },
    // pagamentos que chegaram SEM cliente identificado (pagou fora do app antes de ter conta) com este e-mail
    pendentesPorEmail: async (e) => (await ler(db.from('cakto_eventos').select('chave,recebido_em').eq('resultado', 'vinculo_pendente').eq('alerta_resolvido', false)
      .eq('ev->>email', String(e || '').trim().toLowerCase()).order('recebido_em', { ascending: true }).limit(20))) || [],
    eventoPorChave: (c) => ler(db.from('cakto_eventos').select('chave,tipo,ev,resultado').eq('chave', c).maybeSingle()),
    cancelamentoRecente: async (u) => !!(await ler(db.from('cancelamentos_solicitados').select('id').eq('user_id', u).gt('criado_em', new Date(Date.now() - 10 * 60e3).toISOString()).limit(1).maybeSingle())),
    registrarCancelamento: async (r) => { await db.from('cancelamentos_solicitados').insert(r); },
  };
}
