-- =====================================================================================================
-- 0014: três planos (Inicial R$ 47, Médio R$ 89, Avançado R$ 137).
--  * aceita o plano 'medio' nas quatro tabelas que guardam o plano;
--  * em empate de validade, o plano mais alto vence (avancado > medio > inicial);
--  * o resumo do administrador passa a contar o plano Médio;
--  * cadastra os três planos com os preços novos. Os links/ofertas da Cakto antigos eram de R$ 89,90 e R$ 175,00:
--    ficam VAZIOS até você criar as 3 ofertas novas na Cakto e colar os links em Clientes e Assinaturas > Configurações.
--    (Enquanto vazio, o app responde "pagamento ainda não configurado" e ninguém é cobrado pelo valor errado.)
-- =====================================================================================================
alter table public.perfis drop constraint if exists perfis_plano_valido;
alter table public.perfis add constraint perfis_plano_valido check (plano is null or plano in ('inicial', 'medio', 'avancado'));
alter table public.assinatura_planos drop constraint if exists assinatura_planos_plano_check;
alter table public.assinatura_planos add constraint assinatura_planos_plano_check check (plano in ('inicial', 'medio', 'avancado'));
alter table public.assinaturas drop constraint if exists assinaturas_plano_check;
alter table public.assinaturas add constraint assinaturas_plano_check check (plano in ('inicial', 'medio', 'avancado'));
alter table public.checkouts drop constraint if exists checkouts_plano_check;
alter table public.checkouts add constraint checkouts_plano_check check (plano in ('inicial', 'medio', 'avancado'));

insert into public.assinatura_planos (plano, nome, valor_centavos, ordem, checkout_url, ofertas, produtos) values
  ('inicial', 'Inicial', 4700, 1, '', '{}', '{}'),
  ('medio', 'Médio', 8900, 2, '', '{}', '{}'),
  ('avancado', 'Avançado', 13700, 3, '', '{}', '{}')
on conflict (plano) do update set nome = excluded.nome, valor_centavos = excluded.valor_centavos, ordem = excluded.ordem,
  checkout_url = '', ofertas = '{}', produtos = '{}', atualizado_em = now();

create or replace function public.cakto_recalcular_acesso(p_user uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_cfg public.assinatura_config;
  v_plano text; v_fim timestamptz;
begin
  if not exists (select 1 from public.assinaturas s where s.user_id = p_user) then return; end if;   -- quem nunca teve assinatura Cakto não é tocado (ex.: liberação manual)
  select * into v_cfg from public.assinatura_config limit 1;
  select t.plano, t.fim into v_plano, v_fim from (
    select s.plano,
           case s.status
             when 'ativa' then s.acesso_ate + make_interval(hours => coalesce(v_cfg.folga_renovacao_horas, 24))
             when 'em_atraso' then greatest(s.acesso_ate, coalesce(s.atraso_desde, s.acesso_ate)) + make_interval(days => coalesce(v_cfg.dias_tolerancia, 3))
             when 'cancelada' then s.acesso_ate          -- cancelou: usa até o fim do período que já pagou
             when 'pausada' then s.acesso_ate
             else null                                   -- reembolsada / contestada / encerrada: sem acesso por esta assinatura
           end as fim
      from public.assinaturas s where s.user_id = p_user) t
   where t.fim is not null
   order by t.fim desc, (case t.plano when 'avancado' then 3 when 'medio' then 2 else 1 end) desc limit 1;
  if v_fim is not null then
    update public.perfis set assinante_ate = v_fim, plano = v_plano where user_id = p_user;
  else
    update public.perfis set assinante_ate = least(coalesce(assinante_ate, now()), now()) where user_id = p_user;
  end if;
end $$;

create or replace function public.admin_assinaturas_resumo() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if not public.inova_sou_admin() then raise exception 'sem_permissao'; end if;
  select jsonb_build_object(
    'total_clientes', count(*),
    'em_teste', count(*) filter (where situacao = 'em_teste'),
    'testes_vencendo', count(*) filter (where situacao = 'em_teste' and teste_ate < now() + interval '2 days'),
    'testes_expirados', count(*) filter (where situacao = 'teste_expirado'),
    'aguardando_pagamento', count(*) filter (where aguardando and not vigente),
    'assinaturas_ativas', count(*) filter (where situacao = 'ativa'),
    'plano_inicial', count(*) filter (where vigente and plano_acesso = 'inicial' and situacao in ('ativa', 'em_atraso', 'pausada', 'cancelada')),
    'plano_medio', count(*) filter (where vigente and plano_acesso = 'medio' and situacao in ('ativa', 'em_atraso', 'pausada', 'cancelada')),
    'plano_avancado', count(*) filter (where vigente and plano_acesso = 'avancado' and situacao in ('ativa', 'em_atraso', 'pausada', 'cancelada')),
    'atrasadas', count(*) filter (where situacao = 'em_atraso'),
    'canceladas', count(*) filter (where situacao = 'cancelada'),
    'reembolsadas', count(*) filter (where situacao = 'reembolsada'),
    'contestadas', count(*) filter (where situacao = 'contestada'),
    'mrr_centavos', coalesce(sum(valor_centavos) filter (where situacao = 'ativa'), 0),
    'mrr_em_risco_centavos', coalesce(sum(valor_centavos) filter (where situacao = 'em_atraso'), 0),
    'origens', jsonb_build_object(
      'site', jsonb_build_object('cadastros', count(*) filter (where origem = 'site'), 'assinantes', count(*) filter (where origem = 'site' and status is not null and status not in ('reembolsada', 'contestada'))),
      'whatsapp', jsonb_build_object('cadastros', count(*) filter (where origem = 'whatsapp'), 'assinantes', count(*) filter (where origem = 'whatsapp' and status is not null and status not in ('reembolsada', 'contestada'))),
      'outro', jsonb_build_object('cadastros', count(*) filter (where origem = 'outro'), 'assinantes', count(*) filter (where origem = 'outro' and status is not null and status not in ('reembolsada', 'contestada'))),
      'desconhecida', jsonb_build_object('cadastros', count(*) filter (where origem is null), 'assinantes', count(*) filter (where origem is null and status is not null and status not in ('reembolsada', 'contestada')))
    )
  ) into r from public._inova_clientes_base();
  r := r || jsonb_build_object(
    'reembolsos_valor_centavos', coalesce((select sum(g.valor_centavos) from public.assinatura_pagamentos g where g.status = 'reembolsado'), 0),
    'pendencias', (select count(*) from public.cakto_eventos e where (e.resultado in ('erro', 'vinculo_pendente', 'oferta_desconhecida') or (cardinality(e.alertas) > 0)) and not e.alerta_resolvido));
  return r;
end $$;
