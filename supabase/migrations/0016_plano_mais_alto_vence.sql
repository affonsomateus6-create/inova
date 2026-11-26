-- =====================================================================================================
-- 0016: com várias assinaturas valendo ao mesmo tempo, o PLANO MAIS ALTO vence (antes vencia a que acabava mais tarde).
-- Por quê: com Semestral e Anual, quem tem o Médio ANUAL em curso e faz upgrade para o Avançado SEMESTRAL ficaria preso ao Médio
-- (o anual acaba mais tarde). Agora: entre as assinaturas que ainda valem, vence o plano mais alto (empate: a que acaba mais tarde);
-- se nenhuma vale mais, vale a que acabou por último (como era antes). O fim do acesso (assinante_ate) é o da assinatura escolhida.
-- =====================================================================================================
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
             when 'cancelada' then s.acesso_ate
             when 'pausada' then s.acesso_ate
             else null                                   -- reembolsada / contestada / encerrada: sem acesso por esta assinatura
           end as fim
      from public.assinaturas s where s.user_id = p_user) t
   where t.fim is not null
   order by (t.fim > now()) desc,
            case when t.fim > now() then (case t.plano when 'avancado' then 3 when 'medio' then 2 else 1 end) else 0 end desc,
            t.fim desc,
            (case t.plano when 'avancado' then 3 when 'medio' then 2 else 1 end) desc
   limit 1;
  if v_fim is not null then
    update public.perfis set assinante_ate = v_fim, plano = v_plano where user_id = p_user;
  else
    update public.perfis set assinante_ate = least(coalesce(assinante_ate, now()), now()) where user_id = p_user;
  end if;
end $$;
