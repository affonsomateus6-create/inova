-- 0012: o app precisa saber, junto com o acesso, se o plano Inicial é limitado (config do admin). Só ADICIONA uma chave ao JSON.
create or replace function public.inova_meu_acesso() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select (case
      when p.assinante_ate > now() then jsonb_build_object('estado', 'assinante', 'liberado', true, 'ate', p.assinante_ate, 'plano', p.plano)
      when p.teste_ate > now() then jsonb_build_object('estado', 'teste', 'liberado', true, 'ate', p.teste_ate)
      when p.teste_inicio is not null or p.assinante_ate is not null then jsonb_build_object('estado', 'expirado', 'liberado', false, 'ate', greatest(p.teste_ate, p.assinante_ate))
      else jsonb_build_object('estado', 'sem_teste', 'liberado', false)
    end) || jsonb_build_object(
      'teste_disponivel', (p.teste_inicio is null and p.assinante_ate is null and p.teste_permitido
                           and coalesce((select c.teste_habilitado from public.assinatura_config c limit 1), true)
                           and not exists (select 1 from public.assinaturas s where s.user_id = p.user_id)),
      'status_assinatura', (select s.status from public.assinaturas s where s.user_id = p.user_id order by s.atualizado_em desc limit 1),
      'origem', p.origem,
      'limitar_inicial', coalesce((select c.limitar_plano_inicial from public.assinatura_config c limit 1), true))
    from public.perfis p where p.user_id = (select auth.uid())
  ), jsonb_build_object('estado', 'sem_perfil', 'liberado', false)) || jsonb_build_object('agora', now())
$$;
revoke all on function public.inova_meu_acesso() from public, anon;
grant execute on function public.inova_meu_acesso() to authenticated;
