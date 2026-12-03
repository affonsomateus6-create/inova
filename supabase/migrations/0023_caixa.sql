-- INOVA — migração 0023: aba CAIXA (abrir/fechar o caixa, conferir meios de pagamento, histórico de caixas).
-- Só CRIA uma tabela nova (`caixas`, chave do app: novix-caixas); não altera nem apaga nada que já existe.
-- A tabela antiga `cenarios` (cenários do Simulador, que saiu do app) continua no banco, intacta e sem uso: os dados de quem usou ficam guardados.
-- Mesma segurança das outras: RLS ligado, cada usuário só vê/cria/altera/apaga as próprias linhas, "anon" sem acesso,
-- trava de acesso (sem teste/assinatura vigente o banco recusa) e trava de plano (Caixa = plano Médio ou maior). Pode rodar de novo (idempotente).
-- Cada caixa é UM registro: abertura (troco), quem abriu e, ao fechar, o resumo e o que foi contado (dentro de `dados`).

create table if not exists public.caixas (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  data text generated always as (dados ->> 'abertoData') stored,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists caixas_user_criado_idx on public.caixas (user_id, criado_em);
alter table public.caixas enable row level security;
revoke all on public.caixas from public;
revoke all on public.caixas from anon;
grant select, insert, update, delete on public.caixas to authenticated;
drop policy if exists "caixas_select_proprio" on public.caixas;
create policy "caixas_select_proprio" on public.caixas for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "caixas_insert_proprio" on public.caixas;
create policy "caixas_insert_proprio" on public.caixas for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "caixas_update_proprio" on public.caixas;
create policy "caixas_update_proprio" on public.caixas for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists "caixas_delete_proprio" on public.caixas;
create policy "caixas_delete_proprio" on public.caixas for delete to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.caixas;
create trigger inova_tocar before update on public.caixas for each row execute function public.inova_tocar();

-- trava de acesso: sem teste/assinatura vigente o banco recusa ler e gravar
do $$
begin
  if not exists (select 1 from pg_policy where polrelid = 'public.caixas'::regclass and polname = 'inova_acesso_exigido') then
    create policy inova_acesso_exigido on public.caixas as restrictive for all to authenticated using ((select public.inova_acesso_ok())) with check ((select public.inova_acesso_ok()));
  end if;
end $$;

-- trava de plano: gravar caixa exige Médio ou Avançado (o teste grátis vale como Avançado)
drop trigger if exists inova_exigir_plano on public.caixas;
create trigger inova_exigir_plano before insert or update on public.caixas for each row execute function public.inova_exigir_plano('medio');

-- A "versão" que avisa os outros aparelhos que algo mudou passa a contar também a tabela nova.
create or replace function public.inova_versao() returns jsonb
language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare r jsonb := '{}'::jsonb; t text; v jsonb;
begin
  foreach t in array array['configuracoes','perfis','clientes','produtos','vendas','pedidos','precos_compra','movimentos_estoque','fornecedores','contas_pagar','recebiveis','cobrancas','pagamentos','investimentos','funcionarios','pedidos_tap','cenarios','robo_programacoes','robo_envios','categorias','retiradas_pessoais','entradas_caixa','orcamentos','pedidos_venda','boletos','custos_producao','despesas_equipe','caixas'] loop
    execute format('select jsonb_build_object(''n'', count(*), ''m'', max(atualizado_em)) from public.%I', t) into v;
    r := r || jsonb_build_object(t, v);
  end loop;
  return r;
end $$;
revoke all on function public.inova_versao() from public, anon;
grant execute on function public.inova_versao() to authenticated;
