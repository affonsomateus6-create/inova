-- =====================================================================================================
-- INOVA — banco de dados no Supabase (PostgreSQL). Migração 0001.
--
-- COMO USAR: Supabase → SQL Editor → New query → cole TUDO → Run. (Pode rodar de novo: é idempotente.)
-- Depois rode supabase/tests/isolamento.sql (prova que um usuário não enxerga o outro).
--
-- SEGURANÇA
--  • TODAS as tabelas têm Row Level Security (RLS) ligado. Cada pessoa só enxerga, cria, altera e apaga linhas
--    cujo user_id = auth.uid() (o id do usuário autenticado, vindo do token, nunca do que o app manda).
--  • user_id tem DEFAULT auth.uid(): o app nem precisa informar; e não pode ser trocado depois (gatilho inova_tocar).
--  • O papel "anon" (sem login) NÃO tem acesso a nenhuma tabela. Só "authenticated", e só às próprias linhas.
--  • A chave "service_role" (que ignora o RLS) NUNCA vai para o app. Veja SUPABASE.md.
--  • Cada linha tem no máximo ~1 MB (proteção contra abuso).
-- NÃO usamos FORCE ROW LEVEL SECURITY de propósito: o dono da tabela (postgres) precisa criar o perfil no cadastro.
-- =====================================================================================================

-- ---------- funções ----------
create or replace function public.inova_tocar() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'user_id não pode ser alterado' using errcode = '42501';
  end if;
  new.atualizado_em := now();
  return new;
end $$;

-- cria o perfil automaticamente quando alguém se cadastra (Supabase Auth)
create or replace function public.inova_novo_usuario() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.perfis (user_id, nome, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nome', ''), new.email)
  on conflict (user_id) do nothing;
  return new;
end $$;
revoke all on function public.inova_novo_usuario() from public, anon, authenticated;

-- ---------- perfis: dados pessoais e do estabelecimento (1 linha por usuário) ----------
create table if not exists public.perfis (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  nome text,
  email text,
  dados jsonb not null default '{}'::jsonb check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
alter table public.perfis enable row level security;
revoke all on public.perfis from public;
revoke all on public.perfis from anon;
grant select, insert, update on public.perfis to authenticated;
drop policy if exists "perfis_select_proprio" on public.perfis;
create policy "perfis_select_proprio" on public.perfis for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "perfis_insert_proprio" on public.perfis;
create policy "perfis_insert_proprio" on public.perfis for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "perfis_update_proprio" on public.perfis;
create policy "perfis_update_proprio" on public.perfis for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.perfis;
create trigger inova_tocar before update on public.perfis for each row execute function public.inova_tocar();

drop trigger if exists inova_novo_usuario on auth.users;
create trigger inova_novo_usuario after insert on auth.users for each row execute function public.inova_novo_usuario();

-- ---------- configuracoes: configurações da conta (chave/valor): ajustes, proteção por senha, acesso de funcionários, onboarding ----------
create table if not exists public.configuracoes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  chave text not null check (char_length(chave) between 1 and 80),
  valor jsonb not null check (octet_length(valor::text) <= 1000000),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, chave)
);
alter table public.configuracoes enable row level security;
revoke all on public.configuracoes from public;
revoke all on public.configuracoes from anon;
grant select, insert, update, delete on public.configuracoes to authenticated;
drop policy if exists "configuracoes_select_proprio" on public.configuracoes;
create policy "configuracoes_select_proprio" on public.configuracoes for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "configuracoes_insert_proprio" on public.configuracoes;
create policy "configuracoes_insert_proprio" on public.configuracoes for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "configuracoes_update_proprio" on public.configuracoes;
create policy "configuracoes_update_proprio" on public.configuracoes for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "configuracoes_delete_proprio" on public.configuracoes;
create policy "configuracoes_delete_proprio" on public.configuracoes for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.configuracoes;
create trigger inova_tocar before update on public.configuracoes for each row execute function public.inova_tocar();

-- ---------- tabelas de dados do negócio ----------

-- clientes  (chave do app: novix-clients)
create table if not exists public.clientes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  nome text generated always as (dados ->> 'nome') stored,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists clientes_user_criado_idx on public.clientes (user_id, criado_em);
alter table public.clientes enable row level security;
revoke all on public.clientes from public;
revoke all on public.clientes from anon;
grant select, insert, update, delete on public.clientes to authenticated;
drop policy if exists "clientes_select_proprio" on public.clientes;
create policy "clientes_select_proprio" on public.clientes for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "clientes_insert_proprio" on public.clientes;
create policy "clientes_insert_proprio" on public.clientes for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "clientes_update_proprio" on public.clientes;
create policy "clientes_update_proprio" on public.clientes for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "clientes_delete_proprio" on public.clientes;
create policy "clientes_delete_proprio" on public.clientes for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.clientes;
create trigger inova_tocar before update on public.clientes for each row execute function public.inova_tocar();

-- produtos  (chave do app: novix-products)
create table if not exists public.produtos (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  nome text generated always as (dados ->> 'nome') stored,
  codigo text generated always as (dados ->> 'codigo') stored,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists produtos_user_criado_idx on public.produtos (user_id, criado_em);
alter table public.produtos enable row level security;
revoke all on public.produtos from public;
revoke all on public.produtos from anon;
grant select, insert, update, delete on public.produtos to authenticated;
drop policy if exists "produtos_select_proprio" on public.produtos;
create policy "produtos_select_proprio" on public.produtos for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "produtos_insert_proprio" on public.produtos;
create policy "produtos_insert_proprio" on public.produtos for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "produtos_update_proprio" on public.produtos;
create policy "produtos_update_proprio" on public.produtos for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "produtos_delete_proprio" on public.produtos;
create policy "produtos_delete_proprio" on public.produtos for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.produtos;
create trigger inova_tocar before update on public.produtos for each row execute function public.inova_tocar();

-- vendas  (chave do app: novix-sales)
create table if not exists public.vendas (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  data text generated always as (dados ->> 'data') stored,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists vendas_user_criado_idx on public.vendas (user_id, criado_em);
alter table public.vendas enable row level security;
revoke all on public.vendas from public;
revoke all on public.vendas from anon;
grant select, insert, update, delete on public.vendas to authenticated;
drop policy if exists "vendas_select_proprio" on public.vendas;
create policy "vendas_select_proprio" on public.vendas for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "vendas_insert_proprio" on public.vendas;
create policy "vendas_insert_proprio" on public.vendas for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "vendas_update_proprio" on public.vendas;
create policy "vendas_update_proprio" on public.vendas for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "vendas_delete_proprio" on public.vendas;
create policy "vendas_delete_proprio" on public.vendas for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.vendas;
create trigger inova_tocar before update on public.vendas for each row execute function public.inova_tocar();

-- pedidos  (chave do app: novix-pedidos)
create table if not exists public.pedidos (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  data text generated always as (dados ->> 'data') stored,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists pedidos_user_criado_idx on public.pedidos (user_id, criado_em);
alter table public.pedidos enable row level security;
revoke all on public.pedidos from public;
revoke all on public.pedidos from anon;
grant select, insert, update, delete on public.pedidos to authenticated;
drop policy if exists "pedidos_select_proprio" on public.pedidos;
create policy "pedidos_select_proprio" on public.pedidos for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "pedidos_insert_proprio" on public.pedidos;
create policy "pedidos_insert_proprio" on public.pedidos for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "pedidos_update_proprio" on public.pedidos;
create policy "pedidos_update_proprio" on public.pedidos for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "pedidos_delete_proprio" on public.pedidos;
create policy "pedidos_delete_proprio" on public.pedidos for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.pedidos;
create trigger inova_tocar before update on public.pedidos for each row execute function public.inova_tocar();

-- precos_compra  (chave do app: novix-precos-compra)
create table if not exists public.precos_compra (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  data text generated always as (dados ->> 'data') stored,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists precos_compra_user_criado_idx on public.precos_compra (user_id, criado_em);
alter table public.precos_compra enable row level security;
revoke all on public.precos_compra from public;
revoke all on public.precos_compra from anon;
grant select, insert, update, delete on public.precos_compra to authenticated;
drop policy if exists "precos_compra_select_proprio" on public.precos_compra;
create policy "precos_compra_select_proprio" on public.precos_compra for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "precos_compra_insert_proprio" on public.precos_compra;
create policy "precos_compra_insert_proprio" on public.precos_compra for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "precos_compra_update_proprio" on public.precos_compra;
create policy "precos_compra_update_proprio" on public.precos_compra for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "precos_compra_delete_proprio" on public.precos_compra;
create policy "precos_compra_delete_proprio" on public.precos_compra for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.precos_compra;
create trigger inova_tocar before update on public.precos_compra for each row execute function public.inova_tocar();

-- movimentos_estoque  (chave do app: novix-mov-estoque)
create table if not exists public.movimentos_estoque (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  data text generated always as (dados ->> 'data') stored,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists movimentos_estoque_user_criado_idx on public.movimentos_estoque (user_id, criado_em);
alter table public.movimentos_estoque enable row level security;
revoke all on public.movimentos_estoque from public;
revoke all on public.movimentos_estoque from anon;
grant select, insert, update, delete on public.movimentos_estoque to authenticated;
drop policy if exists "movimentos_estoque_select_proprio" on public.movimentos_estoque;
create policy "movimentos_estoque_select_proprio" on public.movimentos_estoque for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "movimentos_estoque_insert_proprio" on public.movimentos_estoque;
create policy "movimentos_estoque_insert_proprio" on public.movimentos_estoque for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "movimentos_estoque_update_proprio" on public.movimentos_estoque;
create policy "movimentos_estoque_update_proprio" on public.movimentos_estoque for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "movimentos_estoque_delete_proprio" on public.movimentos_estoque;
create policy "movimentos_estoque_delete_proprio" on public.movimentos_estoque for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.movimentos_estoque;
create trigger inova_tocar before update on public.movimentos_estoque for each row execute function public.inova_tocar();

-- fornecedores  (chave do app: novix-fornecedores)
create table if not exists public.fornecedores (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  nome text generated always as (dados ->> 'nome') stored,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists fornecedores_user_criado_idx on public.fornecedores (user_id, criado_em);
alter table public.fornecedores enable row level security;
revoke all on public.fornecedores from public;
revoke all on public.fornecedores from anon;
grant select, insert, update, delete on public.fornecedores to authenticated;
drop policy if exists "fornecedores_select_proprio" on public.fornecedores;
create policy "fornecedores_select_proprio" on public.fornecedores for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "fornecedores_insert_proprio" on public.fornecedores;
create policy "fornecedores_insert_proprio" on public.fornecedores for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "fornecedores_update_proprio" on public.fornecedores;
create policy "fornecedores_update_proprio" on public.fornecedores for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "fornecedores_delete_proprio" on public.fornecedores;
create policy "fornecedores_delete_proprio" on public.fornecedores for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.fornecedores;
create trigger inova_tocar before update on public.fornecedores for each row execute function public.inova_tocar();

-- contas_pagar  (chave do app: novix-contas-pagar)
create table if not exists public.contas_pagar (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  vencimento text generated always as (dados ->> 'vencimento') stored,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists contas_pagar_user_criado_idx on public.contas_pagar (user_id, criado_em);
alter table public.contas_pagar enable row level security;
revoke all on public.contas_pagar from public;
revoke all on public.contas_pagar from anon;
grant select, insert, update, delete on public.contas_pagar to authenticated;
drop policy if exists "contas_pagar_select_proprio" on public.contas_pagar;
create policy "contas_pagar_select_proprio" on public.contas_pagar for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "contas_pagar_insert_proprio" on public.contas_pagar;
create policy "contas_pagar_insert_proprio" on public.contas_pagar for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "contas_pagar_update_proprio" on public.contas_pagar;
create policy "contas_pagar_update_proprio" on public.contas_pagar for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "contas_pagar_delete_proprio" on public.contas_pagar;
create policy "contas_pagar_delete_proprio" on public.contas_pagar for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.contas_pagar;
create trigger inova_tocar before update on public.contas_pagar for each row execute function public.inova_tocar();

-- recebiveis  (chave do app: novix-recebiveis)
create table if not exists public.recebiveis (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  vencimento text generated always as (dados ->> 'vencimento') stored,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists recebiveis_user_criado_idx on public.recebiveis (user_id, criado_em);
alter table public.recebiveis enable row level security;
revoke all on public.recebiveis from public;
revoke all on public.recebiveis from anon;
grant select, insert, update, delete on public.recebiveis to authenticated;
drop policy if exists "recebiveis_select_proprio" on public.recebiveis;
create policy "recebiveis_select_proprio" on public.recebiveis for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "recebiveis_insert_proprio" on public.recebiveis;
create policy "recebiveis_insert_proprio" on public.recebiveis for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "recebiveis_update_proprio" on public.recebiveis;
create policy "recebiveis_update_proprio" on public.recebiveis for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "recebiveis_delete_proprio" on public.recebiveis;
create policy "recebiveis_delete_proprio" on public.recebiveis for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.recebiveis;
create trigger inova_tocar before update on public.recebiveis for each row execute function public.inova_tocar();

-- cobrancas  (chave do app: novix-cobrancas)
create table if not exists public.cobrancas (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists cobrancas_user_criado_idx on public.cobrancas (user_id, criado_em);
alter table public.cobrancas enable row level security;
revoke all on public.cobrancas from public;
revoke all on public.cobrancas from anon;
grant select, insert, update, delete on public.cobrancas to authenticated;
drop policy if exists "cobrancas_select_proprio" on public.cobrancas;
create policy "cobrancas_select_proprio" on public.cobrancas for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "cobrancas_insert_proprio" on public.cobrancas;
create policy "cobrancas_insert_proprio" on public.cobrancas for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "cobrancas_update_proprio" on public.cobrancas;
create policy "cobrancas_update_proprio" on public.cobrancas for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "cobrancas_delete_proprio" on public.cobrancas;
create policy "cobrancas_delete_proprio" on public.cobrancas for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.cobrancas;
create trigger inova_tocar before update on public.cobrancas for each row execute function public.inova_tocar();

-- pagamentos  (chave do app: novix-payments)
create table if not exists public.pagamentos (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  data text generated always as (dados ->> 'data') stored,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists pagamentos_user_criado_idx on public.pagamentos (user_id, criado_em);
alter table public.pagamentos enable row level security;
revoke all on public.pagamentos from public;
revoke all on public.pagamentos from anon;
grant select, insert, update, delete on public.pagamentos to authenticated;
drop policy if exists "pagamentos_select_proprio" on public.pagamentos;
create policy "pagamentos_select_proprio" on public.pagamentos for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "pagamentos_insert_proprio" on public.pagamentos;
create policy "pagamentos_insert_proprio" on public.pagamentos for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "pagamentos_update_proprio" on public.pagamentos;
create policy "pagamentos_update_proprio" on public.pagamentos for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "pagamentos_delete_proprio" on public.pagamentos;
create policy "pagamentos_delete_proprio" on public.pagamentos for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.pagamentos;
create trigger inova_tocar before update on public.pagamentos for each row execute function public.inova_tocar();

-- investimentos  (chave do app: novix-investments)
create table if not exists public.investimentos (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  nome text generated always as (dados ->> 'nome') stored,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists investimentos_user_criado_idx on public.investimentos (user_id, criado_em);
alter table public.investimentos enable row level security;
revoke all on public.investimentos from public;
revoke all on public.investimentos from anon;
grant select, insert, update, delete on public.investimentos to authenticated;
drop policy if exists "investimentos_select_proprio" on public.investimentos;
create policy "investimentos_select_proprio" on public.investimentos for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "investimentos_insert_proprio" on public.investimentos;
create policy "investimentos_insert_proprio" on public.investimentos for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "investimentos_update_proprio" on public.investimentos;
create policy "investimentos_update_proprio" on public.investimentos for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "investimentos_delete_proprio" on public.investimentos;
create policy "investimentos_delete_proprio" on public.investimentos for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.investimentos;
create trigger inova_tocar before update on public.investimentos for each row execute function public.inova_tocar();

-- funcionarios  (chave do app: novix-funcionarios)
create table if not exists public.funcionarios (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  nome text generated always as (dados ->> 'nome') stored,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists funcionarios_user_criado_idx on public.funcionarios (user_id, criado_em);
alter table public.funcionarios enable row level security;
revoke all on public.funcionarios from public;
revoke all on public.funcionarios from anon;
grant select, insert, update, delete on public.funcionarios to authenticated;
drop policy if exists "funcionarios_select_proprio" on public.funcionarios;
create policy "funcionarios_select_proprio" on public.funcionarios for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "funcionarios_insert_proprio" on public.funcionarios;
create policy "funcionarios_insert_proprio" on public.funcionarios for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "funcionarios_update_proprio" on public.funcionarios;
create policy "funcionarios_update_proprio" on public.funcionarios for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "funcionarios_delete_proprio" on public.funcionarios;
create policy "funcionarios_delete_proprio" on public.funcionarios for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.funcionarios;
create trigger inova_tocar before update on public.funcionarios for each row execute function public.inova_tocar();

-- pedidos_tap  (chave do app: novix-tap-orders)
create table if not exists public.pedidos_tap (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists pedidos_tap_user_criado_idx on public.pedidos_tap (user_id, criado_em);
alter table public.pedidos_tap enable row level security;
revoke all on public.pedidos_tap from public;
revoke all on public.pedidos_tap from anon;
grant select, insert, update, delete on public.pedidos_tap to authenticated;
drop policy if exists "pedidos_tap_select_proprio" on public.pedidos_tap;
create policy "pedidos_tap_select_proprio" on public.pedidos_tap for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "pedidos_tap_insert_proprio" on public.pedidos_tap;
create policy "pedidos_tap_insert_proprio" on public.pedidos_tap for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "pedidos_tap_update_proprio" on public.pedidos_tap;
create policy "pedidos_tap_update_proprio" on public.pedidos_tap for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "pedidos_tap_delete_proprio" on public.pedidos_tap;
create policy "pedidos_tap_delete_proprio" on public.pedidos_tap for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.pedidos_tap;
create trigger inova_tocar before update on public.pedidos_tap for each row execute function public.inova_tocar();

-- cenarios  (chave do app: novix-cenarios)
create table if not exists public.cenarios (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  nome text generated always as (dados ->> 'nome') stored,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists cenarios_user_criado_idx on public.cenarios (user_id, criado_em);
alter table public.cenarios enable row level security;
revoke all on public.cenarios from public;
revoke all on public.cenarios from anon;
grant select, insert, update, delete on public.cenarios to authenticated;
drop policy if exists "cenarios_select_proprio" on public.cenarios;
create policy "cenarios_select_proprio" on public.cenarios for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "cenarios_insert_proprio" on public.cenarios;
create policy "cenarios_insert_proprio" on public.cenarios for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "cenarios_update_proprio" on public.cenarios;
create policy "cenarios_update_proprio" on public.cenarios for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "cenarios_delete_proprio" on public.cenarios;
create policy "cenarios_delete_proprio" on public.cenarios for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.cenarios;
create trigger inova_tocar before update on public.cenarios for each row execute function public.inova_tocar();

-- robo_programacoes  (chave do app: novix-robo-programacoes)
create table if not exists public.robo_programacoes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  nome text generated always as (dados ->> 'nome') stored,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists robo_programacoes_user_criado_idx on public.robo_programacoes (user_id, criado_em);
alter table public.robo_programacoes enable row level security;
revoke all on public.robo_programacoes from public;
revoke all on public.robo_programacoes from anon;
grant select, insert, update, delete on public.robo_programacoes to authenticated;
drop policy if exists "robo_programacoes_select_proprio" on public.robo_programacoes;
create policy "robo_programacoes_select_proprio" on public.robo_programacoes for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "robo_programacoes_insert_proprio" on public.robo_programacoes;
create policy "robo_programacoes_insert_proprio" on public.robo_programacoes for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "robo_programacoes_update_proprio" on public.robo_programacoes;
create policy "robo_programacoes_update_proprio" on public.robo_programacoes for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "robo_programacoes_delete_proprio" on public.robo_programacoes;
create policy "robo_programacoes_delete_proprio" on public.robo_programacoes for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.robo_programacoes;
create trigger inova_tocar before update on public.robo_programacoes for each row execute function public.inova_tocar();

-- robo_envios  (chave do app: novix-robo-envios)
create table if not exists public.robo_envios (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  status text generated always as (dados ->> 'status') stored,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists robo_envios_user_criado_idx on public.robo_envios (user_id, criado_em);
alter table public.robo_envios enable row level security;
revoke all on public.robo_envios from public;
revoke all on public.robo_envios from anon;
grant select, insert, update, delete on public.robo_envios to authenticated;
drop policy if exists "robo_envios_select_proprio" on public.robo_envios;
create policy "robo_envios_select_proprio" on public.robo_envios for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "robo_envios_insert_proprio" on public.robo_envios;
create policy "robo_envios_insert_proprio" on public.robo_envios for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "robo_envios_update_proprio" on public.robo_envios;
create policy "robo_envios_update_proprio" on public.robo_envios for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "robo_envios_delete_proprio" on public.robo_envios;
create policy "robo_envios_delete_proprio" on public.robo_envios for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.robo_envios;
create trigger inova_tocar before update on public.robo_envios for each row execute function public.inova_tocar();

-- categorias  (chave do app: novix-categorias)
create table if not exists public.categorias (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  nome text generated always as (dados ->> 'nome') stored,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists categorias_user_criado_idx on public.categorias (user_id, criado_em);
alter table public.categorias enable row level security;
revoke all on public.categorias from public;
revoke all on public.categorias from anon;
grant select, insert, update, delete on public.categorias to authenticated;
drop policy if exists "categorias_select_proprio" on public.categorias;
create policy "categorias_select_proprio" on public.categorias for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "categorias_insert_proprio" on public.categorias;
create policy "categorias_insert_proprio" on public.categorias for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "categorias_update_proprio" on public.categorias;
create policy "categorias_update_proprio" on public.categorias for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "categorias_delete_proprio" on public.categorias;
create policy "categorias_delete_proprio" on public.categorias for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.categorias;
create trigger inova_tocar before update on public.categorias for each row execute function public.inova_tocar();

-- retiradas_pessoais  (chave do app: novix-retiradas)
create table if not exists public.retiradas_pessoais (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  data text generated always as (dados ->> 'data') stored,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists retiradas_pessoais_user_criado_idx on public.retiradas_pessoais (user_id, criado_em);
alter table public.retiradas_pessoais enable row level security;
revoke all on public.retiradas_pessoais from public;
revoke all on public.retiradas_pessoais from anon;
grant select, insert, update, delete on public.retiradas_pessoais to authenticated;
drop policy if exists "retiradas_pessoais_select_proprio" on public.retiradas_pessoais;
create policy "retiradas_pessoais_select_proprio" on public.retiradas_pessoais for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "retiradas_pessoais_insert_proprio" on public.retiradas_pessoais;
create policy "retiradas_pessoais_insert_proprio" on public.retiradas_pessoais for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "retiradas_pessoais_update_proprio" on public.retiradas_pessoais;
create policy "retiradas_pessoais_update_proprio" on public.retiradas_pessoais for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "retiradas_pessoais_delete_proprio" on public.retiradas_pessoais;
create policy "retiradas_pessoais_delete_proprio" on public.retiradas_pessoais for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.retiradas_pessoais;
create trigger inova_tocar before update on public.retiradas_pessoais for each row execute function public.inova_tocar();

-- entradas_caixa  (chave do app: novix-entradas-caixa)
create table if not exists public.entradas_caixa (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  data text generated always as (dados ->> 'data') stored,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists entradas_caixa_user_criado_idx on public.entradas_caixa (user_id, criado_em);
alter table public.entradas_caixa enable row level security;
revoke all on public.entradas_caixa from public;
revoke all on public.entradas_caixa from anon;
grant select, insert, update, delete on public.entradas_caixa to authenticated;
drop policy if exists "entradas_caixa_select_proprio" on public.entradas_caixa;
create policy "entradas_caixa_select_proprio" on public.entradas_caixa for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "entradas_caixa_insert_proprio" on public.entradas_caixa;
create policy "entradas_caixa_insert_proprio" on public.entradas_caixa for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "entradas_caixa_update_proprio" on public.entradas_caixa;
create policy "entradas_caixa_update_proprio" on public.entradas_caixa for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "entradas_caixa_delete_proprio" on public.entradas_caixa;
create policy "entradas_caixa_delete_proprio" on public.entradas_caixa for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.entradas_caixa;
create trigger inova_tocar before update on public.entradas_caixa for each row execute function public.inova_tocar();

-- orcamentos  (chave do app: novix-orcamentos)
create table if not exists public.orcamentos (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  data text generated always as (dados ->> 'criadoEm') stored,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists orcamentos_user_criado_idx on public.orcamentos (user_id, criado_em);
alter table public.orcamentos enable row level security;
revoke all on public.orcamentos from public;
revoke all on public.orcamentos from anon;
grant select, insert, update, delete on public.orcamentos to authenticated;
drop policy if exists "orcamentos_select_proprio" on public.orcamentos;
create policy "orcamentos_select_proprio" on public.orcamentos for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "orcamentos_insert_proprio" on public.orcamentos;
create policy "orcamentos_insert_proprio" on public.orcamentos for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "orcamentos_update_proprio" on public.orcamentos;
create policy "orcamentos_update_proprio" on public.orcamentos for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "orcamentos_delete_proprio" on public.orcamentos;
create policy "orcamentos_delete_proprio" on public.orcamentos for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.orcamentos;
create trigger inova_tocar before update on public.orcamentos for each row execute function public.inova_tocar();

-- pedidos_venda  (chave do app: novix-pedidos-venda)
create table if not exists public.pedidos_venda (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  data text generated always as (dados ->> 'criadoEm') stored,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists pedidos_venda_user_criado_idx on public.pedidos_venda (user_id, criado_em);
alter table public.pedidos_venda enable row level security;
revoke all on public.pedidos_venda from public;
revoke all on public.pedidos_venda from anon;
grant select, insert, update, delete on public.pedidos_venda to authenticated;
drop policy if exists "pedidos_venda_select_proprio" on public.pedidos_venda;
create policy "pedidos_venda_select_proprio" on public.pedidos_venda for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "pedidos_venda_insert_proprio" on public.pedidos_venda;
create policy "pedidos_venda_insert_proprio" on public.pedidos_venda for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "pedidos_venda_update_proprio" on public.pedidos_venda;
create policy "pedidos_venda_update_proprio" on public.pedidos_venda for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "pedidos_venda_delete_proprio" on public.pedidos_venda;
create policy "pedidos_venda_delete_proprio" on public.pedidos_venda for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.pedidos_venda;
create trigger inova_tocar before update on public.pedidos_venda for each row execute function public.inova_tocar();

-- boletos  (chave do app: novix-boletos)
create table if not exists public.boletos (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  vencimento text generated always as (dados ->> 'vencimento') stored,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists boletos_user_criado_idx on public.boletos (user_id, criado_em);
alter table public.boletos enable row level security;
revoke all on public.boletos from public;
revoke all on public.boletos from anon;
grant select, insert, update, delete on public.boletos to authenticated;
drop policy if exists "boletos_select_proprio" on public.boletos;
create policy "boletos_select_proprio" on public.boletos for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "boletos_insert_proprio" on public.boletos;
create policy "boletos_insert_proprio" on public.boletos for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "boletos_update_proprio" on public.boletos;
create policy "boletos_update_proprio" on public.boletos for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "boletos_delete_proprio" on public.boletos;
create policy "boletos_delete_proprio" on public.boletos for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.boletos;
create trigger inova_tocar before update on public.boletos for each row execute function public.inova_tocar();

-- custos_producao  (chave do app: novix-custos-producao)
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

-- despesas_equipe  (chave do app: novix-despesas-equipe)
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

-- ---------- inova_versao(): assinatura leve (contagem + última alteração por tabela) para o app saber, com UMA chamada,
-- se outro aparelho alterou algo. Roda com os direitos de quem chama (RLS vale): cada um só "vê" a própria versão. ----------
create or replace function public.inova_versao() returns jsonb
language sql stable security invoker set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'configuracoes', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.configuracoes),
    'perfis', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.perfis),
    'clientes', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.clientes),
    'produtos', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.produtos),
    'vendas', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.vendas),
    'pedidos', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.pedidos),
    'precos_compra', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.precos_compra),
    'movimentos_estoque', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.movimentos_estoque),
    'fornecedores', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.fornecedores),
    'contas_pagar', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.contas_pagar),
    'recebiveis', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.recebiveis),
    'cobrancas', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.cobrancas),
    'pagamentos', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.pagamentos),
    'investimentos', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.investimentos),
    'funcionarios', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.funcionarios),
    'pedidos_tap', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.pedidos_tap),
    'cenarios', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.cenarios),
    'robo_programacoes', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.robo_programacoes),
    'robo_envios', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.robo_envios),
    'categorias', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.categorias),
    'retiradas_pessoais', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.retiradas_pessoais),
    'entradas_caixa', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.entradas_caixa),
    'orcamentos', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.orcamentos),
    'pedidos_venda', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.pedidos_venda),
    'boletos', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.boletos),
    'custos_producao', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.custos_producao),
    'despesas_equipe', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.despesas_equipe)
  )
$$;
revoke all on function public.inova_versao() from public, anon;
grant execute on function public.inova_versao() to authenticated;
