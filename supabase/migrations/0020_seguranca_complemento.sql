-- =====================================================================================================================
-- 0020 — Complemento da auditoria de segurança (segunda rodada).
--  1) Webhook da Cakto recusado (assinatura inválida / secret ausente) passa a ficar registrado, com teto de 200 por hora (não enche o banco num ataque).
--  2) As travas de plano (inova_exigir_plano / inova_limite_plano) NÃO tentam mais gravar evento antes de recusar: a própria recusa desfaz a gravação
--     (o Postgres desfaz tudo da instrução que deu erro), então esse registro nunca existiu de fato. Recusas aparecem nos logs do Postgres/Supabase.
-- Pode ser rodada mais de uma vez. Para desfazer: 0019_desfazer.sql.
-- =====================================================================================================================
create or replace function public.inova_registrar_webhook_recusado(p_status integer, p_erro text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.seguranca_eventos e where e.tipo = 'webhook_recusado' and e.em > now() - interval '1 hour') >= 200 then return; end if;
  perform public.inova_registrar_evento('webhook_recusado', case when p_status = 401 then 'media' else 'alta' end, null,
    jsonb_build_object('status', p_status, 'erro', left(coalesce(p_erro, '?'), 60)));
end $$;
revoke all on function public.inova_registrar_webhook_recusado(integer, text) from public, anon, authenticated;
grant execute on function public.inova_registrar_webhook_recusado(integer, text) to service_role;

create or replace function public.inova_exigir_plano() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_pl text := public.inova_plano_limitado(); v_min text := tg_argv[0];
begin
  if v_pl is null then return new; end if;
  if v_min = 'avancado' or (v_min = 'medio' and v_pl = 'inicial') then
    raise exception 'plano_nao_inclui_recurso' using errcode = '23514', detail = format('"%s" faz parte do plano %s.', tg_table_name, v_min);
  end if;
  return new;
end $$;
revoke all on function public.inova_exigir_plano() from public, anon, authenticated;

create or replace function public.inova_limite_plano() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_pl text := public.inova_plano_limitado(); v_lim integer; v_n integer; v_mes text; v_op text; v_existe boolean;
begin
  if v_pl is null then return new; end if;
  execute format('select exists (select 1 from public.%I t where t.user_id = $1 and t.id = $2)', tg_table_name) into v_existe using new.user_id, new.id;
  if v_existe then return new; end if;
  if tg_table_name = 'clientes' or tg_table_name = 'produtos' then
    v_lim := public.inova_limite_do_plano(v_pl, tg_table_name);
    execute format('select count(*) from public.%I t where t.user_id = $1', tg_table_name) into v_n using new.user_id;
    if v_n >= v_lim then
      raise exception 'limite_do_plano' using errcode = '23514', detail = format('O plano %s permite até %s registros em "%s".', v_pl, v_lim, tg_table_name);
    end if;
  elsif tg_table_name = 'vendas' then
    v_lim := public.inova_limite_do_plano(v_pl, 'vendasMes');
    v_op := coalesce(nullif(new.dados ->> 'operacaoId', ''), new.id);
    v_mes := substr(coalesce(new.dados ->> 'data', ''), 1, 7);
    if v_mes !~ '^[0-9]{4}-[0-9]{2}$' then v_mes := to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM'); end if;
    if exists (select 1 from public.vendas v where v.user_id = new.user_id and substr(coalesce(v.dados ->> 'data', ''), 1, 7) = v_mes and coalesce(nullif(v.dados ->> 'operacaoId', ''), v.id) = v_op) then return new; end if;
    select count(distinct coalesce(nullif(v.dados ->> 'operacaoId', ''), v.id)) into v_n from public.vendas v
     where v.user_id = new.user_id and substr(coalesce(v.dados ->> 'data', ''), 1, 7) = v_mes;
    if v_n >= v_lim then
      raise exception 'limite_do_plano' using errcode = '23514', detail = format('O plano %s permite até %s vendas por mês.', v_pl, v_lim);
    end if;
    -- anti-burla: datas falsas (ex.: gravar vendas "de outros meses") não passam de 2x o limite nos últimos 31 dias
    select count(distinct coalesce(nullif(v.dados ->> 'operacaoId', ''), v.id)) into v_n from public.vendas v
     where v.user_id = new.user_id and v.criado_em > now() - interval '31 days';
    if v_n >= v_lim * 2 then
      raise exception 'limite_do_plano' using errcode = '23514', detail = format('O plano %s permite até %s vendas por mês.', v_pl, v_lim);
    end if;
  end if;
  return new;
end $$;
revoke all on function public.inova_limite_plano() from public, anon, authenticated;
