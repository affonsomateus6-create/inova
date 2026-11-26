-- 0005: TESTE GRÁTIS DE 7 DIAS e bloqueio de acesso depois dele.
-- Fluxo: a pessoa cria a conta -> clica "Começar teste grátis" -> usa por 7 dias -> acabou o prazo: sem acesso até assinar.
-- Quem decide é o BANCO (relógio do servidor, não do celular) e o bloqueio vale para TODAS as tabelas de dados:
--  * o app não consegue estender o próprio prazo (as colunas de prazo não têm permissão de escrita para "authenticated");
--  * o teste só começa uma vez por conta (iniciar_teste não reinicia);
--  * "assinante" é liberado por inova_liberar_assinante(), que só o dono do projeto (SQL editor / service_role) executa.
-- Idempotente.

alter table public.perfis
  add column if not exists teste_inicio timestamptz,
  add column if not exists teste_ate timestamptz,
  add column if not exists assinante_ate timestamptz,
  add column if not exists plano text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'perfis_plano_valido') then
    alter table public.perfis add constraint perfis_plano_valido check (plano is null or plano in ('inicial', 'avancado'));
  end if;
end $$;

-- A pessoa só escreve nome, e-mail e dados do próprio perfil. Prazos e plano: somente o banco/dono.
revoke insert, update on public.perfis from authenticated;
grant insert (user_id, nome, email, dados) on public.perfis to authenticated;
grant update (nome, email, dados) on public.perfis to authenticated;

-- Tem acesso agora? (teste em andamento OU assinatura em dia)
create or replace function public.inova_acesso_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select greatest(coalesce(p.assinante_ate, '-infinity'::timestamptz), coalesce(p.teste_ate, '-infinity'::timestamptz)) > now()
                   from public.perfis p where p.user_id = (select auth.uid())), false)
$$;

-- Situação para o app mostrar a tela certa: sem_teste | teste | assinante | expirado.
create or replace function public.inova_meu_acesso() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when p.assinante_ate > now() then jsonb_build_object('estado', 'assinante', 'liberado', true, 'ate', p.assinante_ate, 'plano', p.plano)
      when p.teste_ate > now() then jsonb_build_object('estado', 'teste', 'liberado', true, 'ate', p.teste_ate)
      when p.teste_inicio is not null or p.assinante_ate is not null then jsonb_build_object('estado', 'expirado', 'liberado', false, 'ate', greatest(p.teste_ate, p.assinante_ate))
      else jsonb_build_object('estado', 'sem_teste', 'liberado', false)
    end
    from public.perfis p where p.user_id = (select auth.uid())
  ), jsonb_build_object('estado', 'sem_perfil', 'liberado', false)) || jsonb_build_object('agora', now())
$$;

-- Começa o teste de 7 dias. Só funciona uma vez por conta (chamar de novo não reinicia nem prorroga).
create or replace function public.inova_iniciar_teste() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'nao_autenticado'; end if;
  update public.perfis set teste_inicio = now(), teste_ate = now() + interval '7 days'
   where user_id = (select auth.uid()) and teste_inicio is null and assinante_ate is null;
  return public.inova_meu_acesso();
end $$;

-- DONO: libera (ou renova) uma assinatura pelo e-mail da conta. Ex.: select public.inova_liberar_assinante('cliente@email.com', 31, 'avancado');
create or replace function public.inova_liberar_assinante(p_email text, p_dias integer default 31, p_plano text default 'avancado') returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare n integer;
begin
  if p_dias is null or p_dias < 1 or p_dias > 400 then raise exception 'dias_invalidos'; end if;
  update public.perfis set assinante_ate = greatest(coalesce(assinante_ate, now()), now()) + make_interval(days => p_dias), plano = p_plano
   where lower(email) = lower(trim(p_email));
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.inova_acesso_ok() from public, anon;
revoke all on function public.inova_meu_acesso() from public, anon;
revoke all on function public.inova_iniciar_teste() from public, anon;
revoke all on function public.inova_liberar_assinante(text, integer, text) from public, anon, authenticated;
grant execute on function public.inova_acesso_ok() to authenticated;
grant execute on function public.inova_meu_acesso() to authenticated;
grant execute on function public.inova_iniciar_teste() to authenticated;

-- BLOQUEIO: política RESTRITIVA em toda tabela de dados da conta (vale junto com a de "só o dono") — sem teste nem assinatura, nada lê nem grava.
-- Ficam de fora: perfis (a pessoa precisa ler o próprio perfil para ver o prazo) e as tabelas do formulário público (form_*).
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename <> 'perfis' and tablename not like 'form\_%' loop
    execute format('drop policy if exists inova_acesso_exigido on public.%I', t);
    execute format('create policy inova_acesso_exigido on public.%I as restrictive for all to authenticated using ((select public.inova_acesso_ok())) with check ((select public.inova_acesso_ok()))', t);
  end loop;
end $$;
