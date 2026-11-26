-- INOVA — migração 0007: categorias e retiradas para uso pessoal.
-- Só CRIA duas tabelas novas (não altera nem apaga nada que já existe). Mesma segurança de todas as outras: RLS ligado,
-- cada usuário só vê/cria/altera/apaga as próprias linhas, "anon" sem acesso. Pode rodar de novo (idempotente).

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
