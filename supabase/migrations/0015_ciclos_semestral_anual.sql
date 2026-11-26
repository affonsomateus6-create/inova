-- =====================================================================================================
-- 0015: ciclos de cobrança. Além do plano MENSAL (preço cheio), cada plano passa a ter SEMESTRAL (6 meses) e ANUAL (12 meses),
-- cada um com 9% de desconto sobre o valor mensal x meses:   total = arredondar(mensal x meses x 0,91).
--  * assinatura_planos continua guardando o MENSAL (link/ofertas atuais não mudam);
--  * assinatura_ciclos guarda semestral e anual de cada plano: valor, link do checkout, códigos da oferta/produto na Cakto;
--  * assinaturas e checkouts passam a guardar o ciclo (o webhook reconhece o ciclo pela oferta e soma 1, 6 ou 12 meses de acesso);
--  * o MRR do painel do administrador passa a ser mensalizado (semestral/6, anual/12).
--  Os links dos ciclos novos começam VAZIOS: você cria 6 ofertas na Cakto (Semestral e Anual de cada plano) e cola em Clientes e Assinaturas.
-- =====================================================================================================
alter table public.assinaturas add column if not exists ciclo text not null default 'mensal';
alter table public.assinaturas drop constraint if exists assinaturas_ciclo_check;
alter table public.assinaturas add constraint assinaturas_ciclo_check check (ciclo in ('mensal', 'semestral', 'anual'));
alter table public.checkouts add column if not exists ciclo text not null default 'mensal';
alter table public.checkouts drop constraint if exists checkouts_ciclo_check;
alter table public.checkouts add constraint checkouts_ciclo_check check (ciclo in ('mensal', 'semestral', 'anual'));

create table if not exists public.assinatura_ciclos (
  plano text not null check (plano in ('inicial', 'medio', 'avancado')),
  ciclo text not null check (ciclo in ('semestral', 'anual')),
  valor_centavos integer not null check (valor_centavos > 0),     -- total cobrado a cada 6 / 12 meses
  ativo boolean not null default true,
  checkout_url text not null default '',
  ofertas text[] not null default '{}',
  produtos text[] not null default '{}',
  atualizado_em timestamptz not null default now(),
  primary key (plano, ciclo)
);
insert into public.assinatura_ciclos (plano, ciclo, valor_centavos)
select p.plano, c.ciclo, round(p.valor_centavos * c.meses * 0.91)::integer
  from public.assinatura_planos p cross join (values ('semestral', 6), ('anual', 12)) as c (ciclo, meses)
on conflict (plano, ciclo) do nothing;
alter table public.assinatura_ciclos enable row level security;
revoke all on public.assinatura_ciclos from public, anon, authenticated;
grant select (plano, ciclo, valor_centavos, ativo) on public.assinatura_ciclos to authenticated;
drop policy if exists ciclos_leitura on public.assinatura_ciclos;
create policy ciclos_leitura on public.assinatura_ciclos for select to authenticated using (true);

-- checkout: agora recebe o ciclo (padrão 'mensal', então chamadas antigas continuam funcionando)
drop function if exists public.inova_iniciar_checkout(text);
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

-- MEU PLANO: devolve também o ciclo da assinatura e os preços dos ciclos
create or replace function public.inova_meu_plano() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'acesso', public.inova_meu_acesso(),
    'assinatura', (select to_jsonb(x) from (
        select s.plano, pl.nome, s.status, s.valor_centavos, s.ciclo, s.contratada_em, s.ultima_cobranca_em, s.proxima_renovacao, s.acesso_ate, s.cancelada_em, s.atraso_desde
          from public.assinaturas s join public.assinatura_planos pl on pl.plano = s.plano
         where s.user_id = (select auth.uid())
         order by (s.status in ('ativa', 'em_atraso', 'pausada', 'cancelada')) desc, s.acesso_ate desc nulls last, s.atualizado_em desc limit 1) x),
    'pagamentos', (select coalesce(jsonb_agg(to_jsonb(y) order by y.em desc), '[]'::jsonb) from (
        select g.status, g.valor_centavos, g.metodo, g.tipo_evento, g.em, g.plano from public.assinatura_pagamentos g
         where g.user_id = (select auth.uid()) order by g.em desc limit 24) y),
    'teste', (select jsonb_build_object('inicio', p.teste_inicio, 'ate', p.teste_ate) from public.perfis p where p.user_id = (select auth.uid())),
    'planos', (select coalesce(jsonb_agg(jsonb_build_object('plano', l.plano, 'nome', l.nome, 'valor_centavos', l.valor_centavos) order by l.ordem), '[]'::jsonb)
                 from public.assinatura_planos l where l.ativo),
    'ciclos', (select coalesce(jsonb_agg(jsonb_build_object('plano', c.plano, 'ciclo', c.ciclo, 'valor_centavos', c.valor_centavos) order by c.plano, c.ciclo), '[]'::jsonb)
                 from public.assinatura_ciclos c where c.ativo),
    'cancelamento_solicitado', exists (select 1 from public.cancelamentos_solicitados c where c.user_id = (select auth.uid()) and c.criado_em > now() - interval '45 days'),
    'limitar_plano_inicial', coalesce((select c.limitar_plano_inicial from public.assinatura_config c limit 1), true)
  )
$$;

-- webhook: grava também o ciclo da assinatura
create or replace function public.cakto_aplicar(p_evento jsonb, p_decisao jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_chave text := p_evento ->> 'chave';
  v_user uuid := nullif(p_evento ->> 'user_id', '')::uuid;
  v_dec jsonb := coalesce(p_decisao, '{}'::jsonb);
  v_sub jsonb := v_dec -> 'sub';
  v_pag jsonb := v_dec -> 'pagamento';
  v_chk jsonb := v_dec -> 'checkout';
  v_c jsonb; v_id uuid; v_ver integer; v_n integer;
  v_alertas text[];
  v_r public.assinaturas;
begin
  if v_chave is null or btrim(v_chave) = '' then raise exception 'chave_ausente'; end if;
  select coalesce(array_agg(x), '{}') into v_alertas from jsonb_array_elements_text(coalesce(v_dec -> 'alertas', '[]'::jsonb)) x;

  -- 1) IDEMPOTÊNCIA: registra o evento; se já foi processado com sucesso, não faz mais nada.
  insert into public.cakto_eventos (chave, tipo, user_id, ev, resultado, motivo, alertas, tentativas, recebido_em, processado_em)
  values (v_chave, coalesce(p_evento ->> 'tipo', '?'), v_user, p_evento -> 'ev', v_dec ->> 'resultado', v_dec ->> 'motivo', v_alertas, 1, now(), now())
  on conflict (chave) do update set
    user_id = excluded.user_id, ev = excluded.ev, resultado = excluded.resultado, motivo = excluded.motivo, alertas = excluded.alertas,
    erro = null, alerta_resolvido = false, tentativas = public.cakto_eventos.tentativas + 1, processado_em = now()
    where public.cakto_eventos.resultado in ('erro', 'vinculo_pendente', 'oferta_desconhecida');
  get diagnostics v_n = row_count;
  if v_n = 0 then return jsonb_build_object('resultado', 'duplicado', 'motivo', 'evento_ja_processado'); end if;

  -- 2) Assinatura (cria ou atualiza com controle de versão: dois eventos ao mesmo tempo não se atropelam)
  if v_user is not null and jsonb_typeof(v_sub) = 'object' then
    v_c := coalesce(v_sub -> 'campos', '{}'::jsonb);
    v_id := nullif(v_sub ->> 'id', '')::uuid;
    v_r := jsonb_populate_record(null::public.assinaturas, v_c);
    if v_id is null then
      insert into public.assinaturas (user_id, plano, status, valor_centavos, cakto_assinatura_id, cakto_pedido_id, cakto_ultimo_pedido_id, cakto_oferta_id, cakto_produto_id,
        origem, contratada_em, ultima_cobranca_em, proxima_renovacao, acesso_ate, atraso_desde, cancelada_em, encerrada_em, motivo_encerramento, ultimo_evento, ultimo_evento_em, ciclo)
      values (v_user, v_r.plano, v_r.status, v_r.valor_centavos, v_r.cakto_assinatura_id, v_r.cakto_pedido_id, v_r.cakto_ultimo_pedido_id, v_r.cakto_oferta_id, v_r.cakto_produto_id,
        v_r.origem, v_r.contratada_em, v_r.ultima_cobranca_em, v_r.proxima_renovacao, v_r.acesso_ate, v_r.atraso_desde, v_r.cancelada_em, v_r.encerrada_em, v_r.motivo_encerramento, p_evento ->> 'tipo', now(), coalesce(v_r.ciclo, 'mensal'))
      returning id into v_id;
    else
      v_ver := (v_sub ->> 'versao')::integer;
      update public.assinaturas a set
        plano = case when v_c ? 'plano' then v_r.plano else a.plano end,
        ciclo = case when v_c ? 'ciclo' then coalesce(v_r.ciclo, 'mensal') else a.ciclo end,
        status = case when v_c ? 'status' then v_r.status else a.status end,
        valor_centavos = case when v_c ? 'valor_centavos' then v_r.valor_centavos else a.valor_centavos end,
        cakto_assinatura_id = case when v_c ? 'cakto_assinatura_id' then v_r.cakto_assinatura_id else a.cakto_assinatura_id end,
        cakto_ultimo_pedido_id = case when v_c ? 'cakto_ultimo_pedido_id' then v_r.cakto_ultimo_pedido_id else a.cakto_ultimo_pedido_id end,
        ultima_cobranca_em = case when v_c ? 'ultima_cobranca_em' then v_r.ultima_cobranca_em else a.ultima_cobranca_em end,
        proxima_renovacao = case when v_c ? 'proxima_renovacao' then v_r.proxima_renovacao else a.proxima_renovacao end,
        acesso_ate = case when v_c ? 'acesso_ate' then v_r.acesso_ate else a.acesso_ate end,
        atraso_desde = case when v_c ? 'atraso_desde' then v_r.atraso_desde else a.atraso_desde end,
        cancelada_em = case when v_c ? 'cancelada_em' then v_r.cancelada_em else a.cancelada_em end,
        encerrada_em = case when v_c ? 'encerrada_em' then v_r.encerrada_em else a.encerrada_em end,
        motivo_encerramento = case when v_c ? 'motivo_encerramento' then v_r.motivo_encerramento else a.motivo_encerramento end,
        ultimo_evento = p_evento ->> 'tipo', ultimo_evento_em = now(), versao = a.versao + 1, atualizado_em = now()
      where a.id = v_id and a.user_id = v_user and a.versao = v_ver;
      get diagnostics v_n = row_count;
      if v_n = 0 then raise exception 'conflito_versao'; end if;
    end if;
  end if;

  -- 3) Pagamento no histórico
  if v_user is not null and jsonb_typeof(v_pag) = 'object' then
    insert into public.assinatura_pagamentos (user_id, assinatura_id, evento_chave, cakto_pedido_id, tipo_evento, status, valor_centavos, metodo, plano, em)
    values (v_user, coalesce(nullif(v_pag ->> 'assinatura_id', '')::uuid, v_id), v_chave, nullif(v_pag ->> 'pedido', ''), p_evento ->> 'tipo', v_pag ->> 'status',
            nullif(v_pag ->> 'valor', '')::integer, v_pag ->> 'metodo', v_pag ->> 'plano', coalesce(nullif(v_pag ->> 'em', '')::timestamptz, now()))
    on conflict (evento_chave) do nothing;
    if v_pag ? 'marcar_pedido' then
      update public.assinatura_pagamentos set status = v_pag ->> 'marcar_status'
       where user_id = v_user and cakto_pedido_id = v_pag ->> 'marcar_pedido' and status = 'pago' and evento_chave <> v_chave;
    end if;
  end if;

  -- 4) Checkout que originou a compra
  if v_user is not null and jsonb_typeof(v_chk) = 'object' and coalesce(v_chk ->> 'token', '') <> '' then
    update public.checkouts set status = v_chk ->> 'status', pedido_id = coalesce(v_chk ->> 'pedido', pedido_id),
           usado_em = case when v_chk ->> 'status' = 'usado' then now() else usado_em end
     where token = v_chk ->> 'token' and user_id = v_user;
  end if;

  -- 5) Acesso: recalculado SEMPRE no banco, a partir das assinaturas (nunca do que o app diz)
  if v_user is not null and coalesce((v_dec ->> 'recalcular')::boolean, false) then perform public.cakto_recalcular_acesso(v_user); end if;

  return jsonb_build_object('resultado', v_dec ->> 'resultado', 'motivo', v_dec ->> 'motivo', 'assinatura_id', v_id);
end $$;

-- painel do administrador
drop function if exists public._inova_clientes_base();
create function public._inova_clientes_base() returns table (
  user_id uuid, nome text, email text, telefone text, origem text, criado_em timestamptz,
  teste_inicio timestamptz, teste_ate timestamptz, assinante_ate timestamptz, plano_acesso text, teste_permitido boolean,
  plano text, status text, valor_centavos integer, ciclo text, proxima_renovacao timestamptz, contratada_em timestamptz, acesso_ate timestamptz,
  aguardando boolean, situacao text, vigente boolean)
language sql stable security definer set search_path = '' as $$
  select b.*,
    case
      when b.status in ('ativa', 'em_atraso', 'pausada', 'cancelada', 'reembolsada', 'contestada', 'encerrada') then b.status
      when b.teste_ate > now() then 'em_teste'
      when b.teste_inicio is not null then 'teste_expirado'
      when b.aguardando then 'aguardando_pagamento'
      else 'sem_plano'
    end as situacao,
    coalesce(b.assinante_ate > now(), false) as vigente
  from (
    select p.user_id, p.nome, p.email,
           coalesce(p.telefone, nullif(regexp_replace(coalesce(p.dados ->> 'whatsapp', ''), '\D', '', 'g'), '')) as telefone,
           p.origem, p.criado_em, p.teste_inicio, p.teste_ate, p.assinante_ate, p.plano as plano_acesso, p.teste_permitido,
           coalesce(s.plano, p.plano) as plano, s.status, s.valor_centavos, coalesce(s.ciclo, 'mensal') as ciclo, s.proxima_renovacao, s.contratada_em, s.acesso_ate,
           exists (select 1 from public.checkouts c where c.user_id = p.user_id and c.status in ('iniciado', 'aguardando_pagamento') and c.criado_em > now() - interval '7 days') as aguardando
      from public.perfis p
      left join lateral (select x.* from public.assinaturas x where x.user_id = p.user_id
                          order by (x.status in ('ativa', 'em_atraso', 'pausada')) desc, x.atualizado_em desc limit 1) s on true
  ) b
$$;
revoke all on function public._inova_clientes_base() from public, anon, authenticated;

create or replace function public.admin_assinaturas_resumo() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if not public.inova_sou_admin() then raise exception 'sem_permissao'; end if;
  select jsonb_build_object(
    'total_clientes', count(*),
    'em_teste', count(*) filter (where situacao = 'em_teste'),
    'testes_vencendo', count(*) filter (where situacao = 'em_teste' and teste_ate < now() + interval '2 days'),
    'testes_expirados', count(*) filter (where situacao = 'teste_expirado'),
    'aguardando_pagamento', count(*) filter (where aguardando and not vigente),
    'assinaturas_ativas', count(*) filter (where situacao = 'ativa'),
    'plano_inicial', count(*) filter (where vigente and plano_acesso = 'inicial' and situacao in ('ativa', 'em_atraso', 'pausada', 'cancelada')),
    'plano_medio', count(*) filter (where vigente and plano_acesso = 'medio' and situacao in ('ativa', 'em_atraso', 'pausada', 'cancelada')),
    'plano_avancado', count(*) filter (where vigente and plano_acesso = 'avancado' and situacao in ('ativa', 'em_atraso', 'pausada', 'cancelada')),
    'atrasadas', count(*) filter (where situacao = 'em_atraso'),
    'canceladas', count(*) filter (where situacao = 'cancelada'),
    'reembolsadas', count(*) filter (where situacao = 'reembolsada'),
    'contestadas', count(*) filter (where situacao = 'contestada'),
    'mrr_centavos', coalesce(round(sum((valor_centavos::numeric / (case ciclo when 'semestral' then 6 when 'anual' then 12 else 1 end))) filter (where situacao = 'ativa')), 0)::bigint,
    'mrr_em_risco_centavos', coalesce(round(sum((valor_centavos::numeric / (case ciclo when 'semestral' then 6 when 'anual' then 12 else 1 end))) filter (where situacao = 'em_atraso')), 0)::bigint,
    'origens', jsonb_build_object(
      'site', jsonb_build_object('cadastros', count(*) filter (where origem = 'site'), 'assinantes', count(*) filter (where origem = 'site' and status is not null and status not in ('reembolsada', 'contestada'))),
      'whatsapp', jsonb_build_object('cadastros', count(*) filter (where origem = 'whatsapp'), 'assinantes', count(*) filter (where origem = 'whatsapp' and status is not null and status not in ('reembolsada', 'contestada'))),
      'outro', jsonb_build_object('cadastros', count(*) filter (where origem = 'outro'), 'assinantes', count(*) filter (where origem = 'outro' and status is not null and status not in ('reembolsada', 'contestada'))),
      'desconhecida', jsonb_build_object('cadastros', count(*) filter (where origem is null), 'assinantes', count(*) filter (where origem is null and status is not null and status not in ('reembolsada', 'contestada')))
    )
  ) into r from public._inova_clientes_base();
  r := r || jsonb_build_object(
    'reembolsos_valor_centavos', coalesce((select sum(g.valor_centavos) from public.assinatura_pagamentos g where g.status = 'reembolsado'), 0),
    'pendencias', (select count(*) from public.cakto_eventos e where (e.resultado in ('erro', 'vinculo_pendente', 'oferta_desconhecida') or (cardinality(e.alertas) > 0)) and not e.alerta_resolvido));
  return r;
end $$;

create or replace function public.admin_planos_config() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.inova_sou_admin() then raise exception 'sem_permissao'; end if;
  return jsonb_build_object(
    'planos', (select coalesce(jsonb_agg(to_jsonb(p) order by p.ordem), '[]'::jsonb) from public.assinatura_planos p),
    'ciclos', (select coalesce(jsonb_agg(to_jsonb(c) order by c.plano, c.ciclo), '[]'::jsonb) from public.assinatura_ciclos c),
    'config', (select to_jsonb(c) from public.assinatura_config c limit 1));
end $$;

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
