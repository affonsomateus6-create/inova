-- INOVA — migração 0008: entradas de dinheiro no caixa (troco, reforço de caixa, aporte do dono).
-- Só CRIA uma tabela nova (não altera nem apaga nada que já existe). Mesma segurança de todas as outras: RLS ligado,
-- cada usuário só vê/cria/altera/apaga as próprias linhas, "anon" sem acesso. Pode rodar de novo (idempotente).
-- O pagamento dividido em duas formas NÃO precisa de tabela nova: fica dentro da própria venda (jsonb `dados`).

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
