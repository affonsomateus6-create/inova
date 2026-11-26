-- INOVA — migração 0013: boletos dos produtos (Cofre de documentos > Boletos).
-- Só CRIA uma tabela nova (não altera nem apaga nada que já existe). Mesma segurança de todas as outras: RLS ligado,
-- cada usuário só vê/cria/altera/apaga as próprias linhas, "anon" sem acesso. Pode rodar de novo (idempotente).
-- Guarda só os dados do boleto (código, valor, vencimento, descrição...), não o PDF/foto.
-- Produtos (subcategoria, marca, localização, unidade) NÃO precisam de tabela nova: o cadastro de produto já é um documento JSON.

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
