-- 0025 — Volta para a Cakto como checkout (o AbacatePay da migração 0024 deixa de ser usado).
-- Restaura as funções do banco (checkout com link, admin com link/oferta) e os links dos 3 planos x 3 ciclos. Idempotente.
-- As colunas gateway_checkout_id / gateway_customer_id da 0024 ficam (inofensivas, vazias).

create or replace function public.inova_iniciar_checkout(p_plano text, p_ciclo text default 'mensal') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_pl public.assinatura_planos;
  v_ci public.assinatura_ciclos;
  v_ciclo text := coalesce(nullif(btrim(p_ciclo), ''), 'mensal');
  v_url text; v_valor integer;
  v_p public.perfis;
  v_tok text;
begin
  if v_uid is null then raise exception 'nao_autenticado'; end if;
  if v_ciclo not in ('mensal', 'semestral', 'anual') then raise exception 'plano_invalido'; end if;
  select * into v_pl from public.assinatura_planos where plano = p_plano and ativo;
  if not found then raise exception 'plano_invalido'; end if;
  if v_ciclo = 'mensal' then v_url := v_pl.checkout_url; v_valor := v_pl.valor_centavos;
  else
    select * into v_ci from public.assinatura_ciclos where plano = p_plano and ciclo = v_ciclo and ativo;
    if not found then raise exception 'plano_invalido'; end if;
    v_url := v_ci.checkout_url; v_valor := v_ci.valor_centavos;
  end if;
  if coalesce(btrim(v_url), '') !~ '^https://' then raise exception 'checkout_nao_configurado'; end if;
  if (select count(*) from public.checkouts c where c.user_id = v_uid and c.criado_em > now() - interval '1 hour') >= 20 then raise exception 'muitas_tentativas'; end if;
  select * into v_p from public.perfis where user_id = v_uid;
  v_tok := replace(gen_random_uuid()::text, '-', '');
  insert into public.checkouts (token, user_id, plano, origem, ciclo) values (v_tok, v_uid, v_pl.plano, v_p.origem, v_ciclo);
  return jsonb_build_object('token', v_tok, 'url', v_url, 'plano', v_pl.plano, 'ciclo', v_ciclo, 'nome_plano', v_pl.nome, 'valor_centavos', v_valor,
    'origem', v_p.origem, 'email', (select u.email from auth.users u where u.id = v_uid), 'nome', v_p.nome, 'telefone', v_p.telefone);
end $$;
revoke all on function public.inova_iniciar_checkout(text, text) from public, anon;
grant execute on function public.inova_iniciar_checkout(text, text) to authenticated;

create or replace function public.admin_salvar_plano(p_plano text, p_checkout_url text, p_ofertas text[], p_produtos text[], p_ativo boolean default true) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.inova_sou_admin() then raise exception 'sem_permissao'; end if;
  if btrim(coalesce(p_checkout_url, '')) !~ '^https://pay\.cakto\.com\.br/[A-Za-z0-9_-]+' then raise exception 'link_invalido'; end if;
  update public.assinatura_planos set checkout_url = btrim(p_checkout_url),
         ofertas = coalesce((select array_agg(distinct btrim(x)) from unnest(p_ofertas) x where btrim(x) <> ''), '{}'),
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
  if btrim(coalesce(p_checkout_url, '')) !~ '^https://pay\.cakto\.com\.br/[A-Za-z0-9_-]+' then raise exception 'link_invalido'; end if;
  update public.assinatura_ciclos set checkout_url = btrim(p_checkout_url),
         ofertas = coalesce((select array_agg(distinct btrim(x)) from unnest(p_ofertas) x where btrim(x) <> ''), '{}'),
         produtos = coalesce((select array_agg(distinct btrim(x)) from unnest(p_produtos) x where btrim(x) <> ''), '{}'),
         ativo = coalesce(p_ativo, true), atualizado_em = now()
   where plano = p_plano and ciclo = p_ciclo;
  if not found then raise exception 'plano_invalido'; end if;
end $$;
revoke all on function public.admin_salvar_ciclo(text, text, text, text[], text[], boolean) from public, anon;
grant execute on function public.admin_salvar_ciclo(text, text, text, text[], text[], boolean) to authenticated;

-- links e códigos de oferta (iguais aos da 0021); produtos do AbacatePay saem
update public.assinatura_planos p set checkout_url = v.url, ofertas = array[v.codigo], atualizado_em = now()
  from (values
    ('inicial',  'https://pay.cakto.com.br/32itjqz_1414110', '32itjqz_1414110'),
    ('medio',    'https://pay.cakto.com.br/breujqj', 'breujqj'),
    ('avancado', 'https://pay.cakto.com.br/kfhb39v', 'kfhb39v')
  ) as v (plano, url, codigo) where p.plano = v.plano;

update public.assinatura_ciclos c set checkout_url = v.url, ofertas = array[v.codigo], atualizado_em = now()
  from (values
    ('inicial',  'semestral', 'https://pay.cakto.com.br/4gnsi69',            '4gnsi69'),
    ('inicial',  'anual',     'https://pay.cakto.com.br/3e9iu56',            '3e9iu56'),
    ('medio',    'semestral', 'https://pay.cakto.com.br/39gcapd',            '39gcapd'),
    ('medio',    'anual',     'https://pay.cakto.com.br/wizg3pv_1323520',    'wizg3pv_1323520'),
    ('avancado', 'semestral', 'https://pay.cakto.com.br/9xdoypj',            '9xdoypj'),
    ('avancado', 'anual',     'https://pay.cakto.com.br/4ty7vfu',            '4ty7vfu')
  ) as v (plano, ciclo, url, codigo) where c.plano = v.plano and c.ciclo = v.ciclo;

update public.assinatura_planos set produtos = '{}', atualizado_em = now() where produtos <> '{}';
update public.assinatura_ciclos set produtos = '{}', atualizado_em = now() where produtos <> '{}';
