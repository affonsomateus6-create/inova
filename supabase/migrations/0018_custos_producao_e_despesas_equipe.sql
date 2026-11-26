-- INOVA — migração 0018: custos de produção (aba Investimentos) e despesas da equipe (por funcionário).
-- Só CRIA duas tabelas novas; não altera nem apaga nada que já existe. Mesma segurança de todas as outras: RLS ligado, cada
-- usuário só vê/cria/altera/apaga as próprias linhas, "anon" sem acesso. Pode rodar de novo (idempotente).
-- Os materiais de cada custo de produção ficam DENTRO do registro (jsonb `dados.materiais`): não viram produto nem estoque.
-- As despesas da equipe guardam o id do funcionário em `dados.funcionarioId` (o funcionário continua na tabela `funcionarios`).

-- custos_producao  (chave do app: novix-custos-producao)  um registro por produção: nome, data e materiais com valor
create table if not exists public.custos_producao (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  data text generated always as (dados ->> 'data') stored,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists custos_producao_user_criado_idx on public.custos_producao (user_id, criado_em);
alter table public.custos_producao enable row level security;
revoke all on public.custos_producao from public;
revoke all on public.custos_producao from anon;
grant select, insert, update, delete on public.custos_producao to authenticated;
drop policy if exists "custos_producao_select_proprio" on public.custos_producao;
create policy "custos_producao_select_proprio" on public.custos_producao for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "custos_producao_insert_proprio" on public.custos_producao;
create policy "custos_producao_insert_proprio" on public.custos_producao for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "custos_producao_update_proprio" on public.custos_producao;
create policy "custos_producao_update_proprio" on public.custos_producao for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "custos_producao_delete_proprio" on public.custos_producao;
create policy "custos_producao_delete_proprio" on public.custos_producao for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.custos_producao;
create trigger inova_tocar before update on public.custos_producao for each row execute function public.inova_tocar();

-- despesas_equipe  (chave do app: novix-despesas-equipe)  uma linha por despesa de funcionário
create table if not exists public.despesas_equipe (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  data text generated always as (dados ->> 'data') stored,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists despesas_equipe_user_criado_idx on public.despesas_equipe (user_id, criado_em);
alter table public.despesas_equipe enable row level security;
revoke all on public.despesas_equipe from public;
revoke all on public.despesas_equipe from anon;
grant select, insert, update, delete on public.despesas_equipe to authenticated;
drop policy if exists "despesas_equipe_select_proprio" on public.despesas_equipe;
create policy "despesas_equipe_select_proprio" on public.despesas_equipe for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "despesas_equipe_insert_proprio" on public.despesas_equipe;
create policy "despesas_equipe_insert_proprio" on public.despesas_equipe for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "despesas_equipe_update_proprio" on public.despesas_equipe;
create policy "despesas_equipe_update_proprio" on public.despesas_equipe for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "despesas_equipe_delete_proprio" on public.despesas_equipe;
create policy "despesas_equipe_delete_proprio" on public.despesas_equipe for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.despesas_equipe;
create trigger inova_tocar before update on public.despesas_equipe for each row execute function public.inova_tocar();

-- A "versão" que avisa os outros aparelhos que algo mudou passa a contar TODAS as tabelas (incluindo as duas novas).
create or replace function public.inova_versao() returns jsonb
language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare r jsonb := '{}'::jsonb; t text; v jsonb;
begin
  foreach t in array array['configuracoes','perfis','clientes','produtos','vendas','pedidos','precos_compra','movimentos_estoque','fornecedores','contas_pagar','recebiveis','cobrancas','pagamentos','investimentos','funcionarios','pedidos_tap','cenarios','robo_programacoes','robo_envios','categorias','retiradas_pessoais','entradas_caixa','orcamentos','pedidos_venda','boletos','custos_producao','despesas_equipe'] loop
    execute format('select jsonb_build_object(''n'', count(*), ''m'', max(atualizado_em)) from public.%I', t) into v;
    r := r || jsonb_build_object(t, v);
  end loop;
  return r;
end $$;
revoke all on function public.inova_versao() from public, anon;
grant execute on function public.inova_versao() to authenticated;
