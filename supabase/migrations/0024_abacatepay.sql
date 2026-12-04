-- 0024 — Troca do checkout: sai a Cakto, entra o AbacatePay (assinaturas Mensal / Semestral / Anual).
-- O checkout agora é criado PELO SERVIDOR (Edge Function abacatepay-checkout) a partir do produto cadastrado em cada plano+ciclo
-- (coluna "produtos"). O acesso continua sendo liberado SÓ pelo webhook autenticado (abacatepay-webhook). Idempotente.
-- Obs.: colunas/funções "cakto_*" mantêm o nome por compatibilidade; hoje guardam os IDs do AbacatePay.

-- 1) o checkout guarda os IDs do AbacatePay (bill_... e cust_...): o webhook usa o bill_ como 2ª forma de achar o cliente certo
alter table public.checkouts add column if not exists gateway_checkout_id text;
alter table public.checkouts add column if not exists gateway_customer_id text;
create index if not exists checkouts_gateway_idx on public.checkouts (gateway_checkout_id) where gateway_checkout_id is not null;

-- 2) links/ofertas da Cakto saem dos planos (nenhuma assinatura existia; os IDs de produto do AbacatePay entram em "produtos")
update public.assinatura_planos set checkout_url = '', ofertas = '{}', atualizado_em = now() where checkout_url <> '' or coalesce(array_length(ofertas, 1), 0) > 0;
update public.assinatura_ciclos set checkout_url = '', ofertas = '{}', atualizado_em = now() where checkout_url <> '' or coalesce(array_length(ofertas, 1), 0) > 0;

-- 3) iniciar checkout: confere login, plano e ciclo, limita tentativas e devolve o PRODUTO do AbacatePay (sem link: o link nasce no servidor)
create or replace function public.inova_iniciar_checkout(p_plano text, p_ciclo text default 'mensal') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_pl public.assinatura_planos;
  v_ci public.assinatura_ciclos;
  v_ciclo text := coalesce(nullif(btrim(p_ciclo), ''), 'mensal');
  v_prod text; v_valor integer;
  v_p public.perfis;
  v_tok text;
begin
  if v_uid is null then raise exception 'nao_autenticado'; end if;
  if v_ciclo not in ('mensal', 'semestral', 'anual') then raise exception 'plano_invalido'; end if;
  select * into v_pl from public.assinatura_planos where plano = p_plano and ativo;
  if not found then raise exception 'plano_invalido'; end if;
  if v_ciclo = 'mensal' then v_prod := v_pl.produtos[1]; v_valor := v_pl.valor_centavos;
  else
    select * into v_ci from public.assinatura_ciclos where plano = p_plano and ciclo = v_ciclo and ativo;
    if not found then raise exception 'plano_invalido'; end if;
    v_prod := v_ci.produtos[1]; v_valor := v_ci.valor_centavos;
  end if;
  if coalesce(btrim(v_prod), '') !~ '^[A-Za-z0-9_-]{4,80}$' then raise exception 'checkout_nao_configurado'; end if;
  if (select count(*) from public.checkouts c where c.user_id = v_uid and c.criado_em > now() - interval '1 hour') >= 20 then raise exception 'muitas_tentativas'; end if;
  select * into v_p from public.perfis where user_id = v_uid;
  v_tok := replace(gen_random_uuid()::text, '-', '');
  insert into public.checkouts (token, user_id, plano, origem, ciclo) values (v_tok, v_uid, v_pl.plano, v_p.origem, v_ciclo);
  return jsonb_build_object('token', v_tok, 'produto', btrim(v_prod), 'plano', v_pl.plano, 'ciclo', v_ciclo, 'nome_plano', v_pl.nome, 'valor_centavos', v_valor,
    'origem', v_p.origem, 'email', (select u.email from auth.users u where u.id = v_uid), 'nome', v_p.nome, 'telefone', v_p.telefone);
end $$;
revoke all on function public.inova_iniciar_checkout(text, text) from public, anon;
grant execute on function public.inova_iniciar_checkout(text, text) to authenticated;

-- 4) painel do administrador: o link de checkout deixa de ser obrigatório (não é mais usado); "produtos" = IDs dos produtos no AbacatePay
create or replace function public.admin_salvar_plano(p_plano text, p_checkout_url text, p_ofertas text[], p_produtos text[], p_ativo boolean default true) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.inova_sou_admin() then raise exception 'sem_permissao'; end if;
  if exists (select 1 from unnest(coalesce(p_produtos, '{}')) x where btrim(x) <> '' and btrim(x) !~ '^[A-Za-z0-9_-]{4,80}$') then raise exception 'produto_invalido'; end if;
  update public.assinatura_planos set checkout_url = '', ofertas = '{}',
         produtos = coalesce((select array_agg(distinct btrim(x)) from unnest(p_produtos) x where btrim(x) <> ''), '{}'),
         ativo = coalesce(p_ativo, true), atualizado_em = now()
   where plano = p_plano;
  if not found then raise exception 'plano_invalido'; end if;
end $$;
revoke all on function public.admin_salvar_plano(text, text, text[], text[], boolean) from public, anon;
grant execute on function public.admin_salvar_plano(text, text, text[], text[], boolean) to authenticated;

create or replace function public.admin_salvar_ciclo(p_plano text, p_ciclo text, p_checkout_url text, p_ofertas text[], p_produtos text[], p_ativo boolean default true) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.inova_sou_admin() then raise exception 'sem_permissao'; end if;
  if exists (select 1 from unnest(coalesce(p_produtos, '{}')) x where btrim(x) <> '' and btrim(x) !~ '^[A-Za-z0-9_-]{4,80}$') then raise exception 'produto_invalido'; end if;
  update public.assinatura_ciclos set checkout_url = '', ofertas = '{}',
         produtos = coalesce((select array_agg(distinct btrim(x)) from unnest(p_produtos) x where btrim(x) <> ''), '{}'),
         ativo = coalesce(p_ativo, true), atualizado_em = now()
   where plano = p_plano and ciclo = p_ciclo;
  if not found then raise exception 'plano_invalido'; end if;
end $$;
revoke all on function public.admin_salvar_ciclo(text, text, text, text[], text[], boolean) from public, anon;
grant execute on function public.admin_salvar_ciclo(text, text, text, text[], text[], boolean) to authenticated;
