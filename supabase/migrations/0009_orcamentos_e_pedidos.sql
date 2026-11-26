-- INOVA — migração 0009: orçamentos de venda e pedidos.
-- Só CRIA duas tabelas novas (não altera nem apaga nada que já existe). Mesma segurança de todas as outras: RLS ligado,
-- cada usuário só vê/cria/altera/apaga as próprias linhas, "anon" sem acesso. Pode rodar de novo (idempotente).
-- Os dados da empresa (logo, nome, CNPJ...) NÃO precisam de tabela nova: ficam nas configurações do próprio usuário.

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
