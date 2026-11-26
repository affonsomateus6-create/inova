-- INOVA no projeto inova01 (meykcckydjhqsqupqdhy): mesma estrutura da 0001 + 0003, escrita em laço (mesmo resultado: 19 tabelas, 75 policies).
-- Contas: Supabase Auth (auth.users). Cada cadastro cria uma linha em public.perfis (gatilho) que aparece no Table Editor.
create or replace function public.inova_tocar() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'user_id não pode ser alterado' using errcode = '42501';
  end if;
  new.atualizado_em := now();
  return new;
end $$;

create table if not exists public.perfis (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  nome text,
  email text,
  dados jsonb not null default '{}'::jsonb check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create or replace function public.inova_novo_usuario() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.perfis (user_id, nome, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nome', ''), new.email)
  on conflict (user_id) do nothing;
  return new;
end $$;
revoke all on function public.inova_novo_usuario() from public, anon, authenticated;
drop trigger if exists inova_novo_usuario on auth.users;
create trigger inova_novo_usuario after insert on auth.users for each row execute function public.inova_novo_usuario();

create table if not exists public.configuracoes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  chave text not null check (char_length(chave) between 1 and 80),
  valor jsonb not null check (octet_length(valor::text) <= 1000000),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, chave)
);

do $$
declare
  e record; t text; cols text; verbos text;
begin
  for e in select * from (values
    ('clientes','nome'),('produtos','nome,codigo'),('vendas','data'),('pedidos','data'),('precos_compra','data'),
    ('movimentos_estoque','data'),('fornecedores','nome'),('contas_pagar','vencimento'),('recebiveis','vencimento'),
    ('cobrancas',''),('pagamentos','data'),('investimentos','nome'),('funcionarios','nome'),('pedidos_tap',''),
    ('cenarios','nome'),('robo_programacoes','nome'),('robo_envios','status')
  ) as v(tabela, colunas) loop
    t := e.tabela;
    cols := coalesce((select string_agg(format('%1$I text generated always as (dados ->> %1$L) stored,', c), ' ') from unnest(string_to_array(nullif(e.colunas,''), ',')) c), '');
    execute format($f$create table if not exists public.%1$I (
      user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
      id text not null check (char_length(id) between 1 and 160),
      dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
      %2$s
      criado_em timestamptz not null default now(),
      atualizado_em timestamptz not null default now(),
      primary key (user_id, id))$f$, t, cols);
    execute format('create index if not exists %1$I on public.%2$I (user_id, criado_em)', t || '_user_criado_idx', t);
  end loop;

  for t in select unnest(array['perfis','configuracoes','clientes','produtos','vendas','pedidos','precos_compra','movimentos_estoque','fornecedores','contas_pagar','recebiveis','cobrancas','pagamentos','investimentos','funcionarios','pedidos_tap','cenarios','robo_programacoes','robo_envios']) loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke all on public.%I from authenticated', t);
    verbos := case when t = 'perfis' then 'select, insert, update' else 'select, insert, update, delete' end;
    execute format('grant %s on public.%I to authenticated', verbos, t);
    execute format('drop policy if exists %I on public.%I', t || '_select_proprio', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t || '_select_proprio', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert_proprio', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t || '_insert_proprio', t);
    execute format('drop policy if exists %I on public.%I', t || '_update_proprio', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_update_proprio', t);
    if t <> 'perfis' then
      execute format('drop policy if exists %I on public.%I', t || '_delete_proprio', t);
      execute format('create policy %I on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t || '_delete_proprio', t);
    end if;
    execute format('drop trigger if exists inova_tocar on public.%I', t);
    execute format('create trigger inova_tocar before update on public.%I for each row execute function public.inova_tocar()', t);
  end loop;
end $$;

create or replace function public.inova_versao() returns jsonb
language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare r jsonb := '{}'::jsonb; t text; v jsonb;
begin
  foreach t in array array['configuracoes','perfis','clientes','produtos','vendas','pedidos','precos_compra','movimentos_estoque','fornecedores','contas_pagar','recebiveis','cobrancas','pagamentos','investimentos','funcionarios','pedidos_tap','cenarios','robo_programacoes','robo_envios'] loop
    execute format('select jsonb_build_object(''n'', count(*), ''m'', max(atualizado_em)) from public.%I', t) into v;
    r := r || jsonb_build_object(t, v);
  end loop;
  return r;
end $$;
revoke all on function public.inova_versao() from public, anon;
grant execute on function public.inova_versao() to authenticated;

-- endurecimento (antiga 0003): o Supabase concede ALL a authenticated por padrão
revoke truncate, references, trigger on all tables in schema public from authenticated;
revoke delete on public.perfis from authenticated;
-- as tabelas do formulário público continuam como estavam: anon só lê campos e insere resposta
