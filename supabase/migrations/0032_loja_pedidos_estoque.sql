-- LOJA ONLINE, parte 2: situação do pedido (7 status), situação do pagamento, estoque seguro, "visto", logotipo e descrição.
-- Regras do estoque (não se baixa duas vezes, nunca passa do disponível):
--  • "Disponível" na loja = estoque do produto − unidades de pedidos em aberto que ainda não foram baixadas.
--  • A baixa só acontece quando o pagamento fica "pago" (confirmação real do provedor, ou o dono marcando que recebeu na loja).
--  • Quem aplica a baixa/devolução é o app do dono (os produtos vivem no aparelho/sincronização dele): o banco só "entrega" cada baixa UMA vez
--    (loja_estoque_confirmar) e guarda quando foi feito. Cancelar depois de baixado devolve UMA vez.
alter table public.lojas add column if not exists logo text not null default '' check (char_length(logo) <= 60000);

alter table public.pedidos_loja drop constraint pedidos_loja_status_check;
update public.pedidos_loja set status = 'finalizado' where status = 'concluido';
alter table public.pedidos_loja add constraint pedidos_loja_status_check check (status in ('novo','aguardando_pagamento','pago','preparando','pronto','finalizado','cancelado'));
alter table public.pedidos_loja
  add column if not exists pagamento_status text not null default 'pendente' check (pagamento_status in ('pendente','pago')),
  add column if not exists pago_em timestamptz,
  add column if not exists visto_em timestamptz,
  add column if not exists estoque_baixado_em timestamptz,
  add column if not exists estoque_devolvido_em timestamptz,
  add column if not exists expira_em timestamptz;
create index if not exists pedidos_loja_estoque_idx on public.pedidos_loja (user_id) where estoque_baixado_em is null and status <> 'cancelado';

-- O dono não altera mais colunas do pedido direto: tudo passa pelas funções abaixo (que conferem as regras).
revoke update (status) on public.pedidos_loja from authenticated;

create or replace function public.loja_reservado(p_user uuid, p_prod text) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum((i->>'qtd')::numeric), 0)
  from public.pedidos_loja p, jsonb_array_elements(p.itens) i
  where p.user_id = p_user and p.status <> 'cancelado' and p.estoque_baixado_em is null
    and (p.expira_em is null or p.expira_em > now() or p.pagamento_status = 'pago') and i->>'id' = p_prod
$$;
revoke all on function public.loja_reservado(uuid, text) from public, anon, authenticated;

create or replace function public.loja_publica(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare l public.lojas; cfg jsonb; prods jsonb; pix jsonb := null; rs jsonb;
begin
  l := public.loja_do_slug(p_slug);
  if l.user_id is null then return jsonb_build_object('ok', false, 'erro', 'nao_encontrada'); end if;
  -- unidades já comprometidas com pedidos em aberto (ainda não baixadas do estoque): não se vendem de novo
  select coalesce(jsonb_object_agg(t.id, t.q), '{}'::jsonb) into rs from (
    select i->>'id' as id, sum((i->>'qtd')::numeric) as q
    from public.pedidos_loja p, jsonb_array_elements(p.itens) i
    where p.user_id = l.user_id and p.status <> 'cancelado' and p.estoque_baixado_em is null
      and (p.expira_em is null or p.expira_em > now() or p.pagamento_status = 'pago')
    group by 1) t;
  select coalesce(jsonb_agg(x order by x->>'categoria', x->>'nome'), '[]'::jsonb) into prods from (
    select jsonb_build_object(
      'id', pr.id,
      'nome', left(coalesce(pr.dados->>'nome', ''), 120),
      'categoria', left(coalesce(nullif(btrim(pr.dados->>'categoria'), ''), 'Outros'), 60),
      'marca', left(coalesce(pr.dados->>'marca', ''), 60),
      'descricao', left(btrim(regexp_replace(coalesce(pr.dados->>'descricao', ''), '[[:cntrl:]]+', ' ', 'g')), 300),
      'preco', round(public.loja_num(pr.dados->>'valorVenda') * 100)::int,
      'unidade', case when pr.dados->>'unidade' in ('un','cx','pct','fd','dz','par','sc','kg','g','l','ml','m') then pr.dados->>'unidade' else 'un' end,
      'estoque', least(greatest(coalesce(public.loja_num(pr.dados->>'estoque'), 0) - coalesce((rs->>pr.id)::numeric, 0), 0), 999),
      'foto', coalesce(left(pr.dados->>'foto', 11) = 'data:image/', false)
    ) as x
    from public.produtos pr
    where pr.user_id = l.user_id
      and coalesce(pr.dados->>'lojaOculto', '') <> 'true'
      and coalesce(public.loja_num(pr.dados->>'valorVenda'), 0) > 0
      and btrim(coalesce(pr.dados->>'nome', '')) <> ''
    order by pr.dados->>'categoria', pr.dados->>'nome'
    limit 500
  ) t;
  if 'pix' = any (l.pagamentos) then
    select c.valor into cfg from public.configuracoes c where c.user_id = l.user_id and c.chave = 'novix-settings';
    if cfg is not null and jsonb_typeof(cfg) = 'object' and coalesce(btrim(cfg->>'pixKey'), '') <> '' then
      pix := jsonb_build_object('chave', left(cfg->>'pixKey', 100), 'nome', left(coalesce(cfg->>'pixNome', ''), 25), 'cidade', left(coalesce(cfg->>'pixCidade', ''), 15));
    end if;
  end if;
  return jsonb_build_object('ok', true,
    'loja', jsonb_build_object('nome', l.nome, 'descricao', l.descricao, 'logo', l.logo, 'whatsapp', l.whatsapp,
      'pagamentos', to_jsonb(case when pix is null then array_remove(l.pagamentos, 'pix') else l.pagamentos end),
      'retirada', l.retirada, 'entrega', l.entrega, 'taxa_entrega', l.taxa_entrega_centavos, 'pedido_minimo', l.pedido_minimo_centavos, 'area_entrega', l.area_entrega),
    'produtos', prods);
end $$;


create or replace function public.loja_criar_pedido(p_slug text, p_cliente jsonb, p_itens jsonb, p_tipo text, p_endereco jsonb, p_pagamento text, p_troco_para integer, p_obs text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  l public.lojas; nome text; tel text; obs text; it jsonb; pr record; q numeric; qtd_total int := 0;
  agr jsonb := '{}'::jsonb; k text; linhas jsonb := '[]'::jsonb; sub bigint := 0; taxa int := 0; total bigint; end_ jsonb := '{}'::jsonb;
  preco int; num int; est numeric; cfg jsonb; pix jsonb := null; troco int := null; n_it int := 0; f text;
begin
  l := public.loja_do_slug(p_slug);
  if l.user_id is null then return jsonb_build_object('ok', false, 'erro', 'nao_encontrada'); end if;
  if p_tipo not in ('retirada', 'entrega') or (p_tipo = 'retirada' and not l.retirada) or (p_tipo = 'entrega' and not l.entrega) then return jsonb_build_object('ok', false, 'erro', 'tipo_indisponivel'); end if;
  if p_pagamento is null or not (p_pagamento = any (l.pagamentos)) then return jsonb_build_object('ok', false, 'erro', 'pagamento_indisponivel'); end if;
  if p_cliente is null or jsonb_typeof(p_cliente) <> 'object' then return jsonb_build_object('ok', false, 'erro', 'dados_invalidos'); end if;
  nome := btrim(regexp_replace(coalesce(p_cliente->>'nome', ''), '[[:cntrl:]]+', ' ', 'g'));
  tel := regexp_replace(coalesce(p_cliente->>'telefone', ''), '[^0-9]', '', 'g');
  if char_length(nome) < 2 or char_length(nome) > 80 then return jsonb_build_object('ok', false, 'erro', 'nome_invalido'); end if;
  if tel !~ '^[0-9]{10,13}$' then return jsonb_build_object('ok', false, 'erro', 'telefone_invalido'); end if;
  obs := left(btrim(regexp_replace(coalesce(p_obs, ''), '[[:cntrl:]]+', ' ', 'g')), 300);
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) < 1 or jsonb_array_length(p_itens) > 40 then return jsonb_build_object('ok', false, 'erro', 'carrinho_invalido'); end if;
  -- agrupa por produto (o mesmo produto repetido soma)
  for it in select * from jsonb_array_elements(p_itens) loop
    if jsonb_typeof(it) <> 'object' or jsonb_typeof(it->'id') <> 'string' or jsonb_typeof(it->'qtd') <> 'number' then return jsonb_build_object('ok', false, 'erro', 'carrinho_invalido'); end if;
    q := (it->>'qtd')::numeric;
    if q <> trunc(q) or q < 1 or q > 99 then return jsonb_build_object('ok', false, 'erro', 'quantidade_invalida'); end if;
    k := left(it->>'id', 160);
    agr := jsonb_set(agr, array[k], to_jsonb(coalesce((agr->>k)::numeric, 0) + q));
  end loop;
  -- Tudo daqui em diante roda um pedido por vez por loja: duas pessoas não compram a última unidade ao mesmo tempo.
  perform pg_advisory_xact_lock(hashtextextended('loja_pedido:' || l.user_id::text, 0));
  -- limites contra spam
  if (select count(*) from public.pedidos_loja x where x.user_id = l.user_id and x.criado_em > now() - interval '1 hour') >= 60 then return jsonb_build_object('ok', false, 'erro', 'muitos_pedidos'); end if;
  if (select count(*) from public.pedidos_loja x where x.user_id = l.user_id and x.cliente_telefone = tel and x.criado_em > now() - interval '10 minutes') >= 3 then return jsonb_build_object('ok', false, 'erro', 'muitos_pedidos'); end if;
  for k in select jsonb_object_keys(agr) loop
    q := (agr->>k)::numeric;
    if q > 99 then return jsonb_build_object('ok', false, 'erro', 'quantidade_invalida'); end if;
    select p.id, p.dados into pr from public.produtos p where p.user_id = l.user_id and p.id = k and coalesce(p.dados->>'lojaOculto', '') <> 'true';
    if not found then return jsonb_build_object('ok', false, 'erro', 'produto_indisponivel'); end if;
    if btrim(coalesce(pr.dados->>'nome', '')) = '' or coalesce(public.loja_num(pr.dados->>'valorVenda'), 0) <= 0 then return jsonb_build_object('ok', false, 'erro', 'produto_indisponivel', 'produto', left(coalesce(pr.dados->>'nome', ''), 120)); end if;
    est := greatest(coalesce(public.loja_num(pr.dados->>'estoque'), 0) - public.loja_reservado(l.user_id, pr.id), 0);
    if q > est then return jsonb_build_object('ok', false, 'erro', 'sem_estoque', 'produto', left(coalesce(pr.dados->>'nome', ''), 120), 'disponivel', est); end if;
    preco := round(public.loja_num(pr.dados->>'valorVenda') * 100)::int;
    sub := sub + (preco * q)::bigint;
    n_it := n_it + 1;
    linhas := linhas || jsonb_build_object('id', pr.id, 'nome', left(coalesce(pr.dados->>'nome', ''), 120), 'qtd', q::int, 'preco_centavos', preco,
      'unidade', case when pr.dados->>'unidade' in ('un','cx','pct','fd','dz','par','sc','kg','g','l','ml','m') then pr.dados->>'unidade' else 'un' end);
  end loop;
  if sub < l.pedido_minimo_centavos then return jsonb_build_object('ok', false, 'erro', 'abaixo_do_minimo', 'minimo', l.pedido_minimo_centavos); end if;
  if p_tipo = 'entrega' then
    if p_endereco is null or jsonb_typeof(p_endereco) <> 'object' then return jsonb_build_object('ok', false, 'erro', 'endereco_invalido'); end if;
    for f in select unnest(array['rua', 'numero', 'bairro', 'cidade', 'complemento', 'referencia']) loop
      end_ := end_ || jsonb_build_object(f, left(btrim(regexp_replace(coalesce(p_endereco->>f, ''), '[[:cntrl:]]+', ' ', 'g')), 120));
    end loop;
    if char_length(end_->>'rua') < 2 or char_length(end_->>'bairro') < 2 then return jsonb_build_object('ok', false, 'erro', 'endereco_invalido'); end if;
    taxa := l.taxa_entrega_centavos;
  end if;
  total := sub + taxa;
  if total > 100000000 then return jsonb_build_object('ok', false, 'erro', 'carrinho_invalido'); end if;
  if p_pagamento = 'dinheiro' and p_troco_para is not null then
    if p_troco_para < total or p_troco_para > 10000000 then return jsonb_build_object('ok', false, 'erro', 'troco_invalido'); end if;
    troco := p_troco_para;
  end if;
  select coalesce(max(x.numero), 0) + 1 into num from public.pedidos_loja x where x.user_id = l.user_id;
  insert into public.pedidos_loja (user_id, numero, cliente_nome, cliente_telefone, tipo, endereco, pagamento, troco_para_centavos, obs, itens, subtotal_centavos, taxa_entrega_centavos, total_centavos)
  values (l.user_id, num, nome, tel, p_tipo, end_, p_pagamento, troco, obs, linhas, sub::int, taxa, total::int);
  if p_pagamento = 'pix' then
    select c.valor into cfg from public.configuracoes c where c.user_id = l.user_id and c.chave = 'novix-settings';
    if cfg is not null and jsonb_typeof(cfg) = 'object' and coalesce(btrim(cfg->>'pixKey'), '') <> '' then
      pix := jsonb_build_object('chave', left(cfg->>'pixKey', 100), 'nome', left(coalesce(cfg->>'pixNome', ''), 25), 'cidade', left(coalesce(cfg->>'pixCidade', ''), 15));
    end if;
  end if;
  return jsonb_build_object('ok', true, 'numero', num, 'total', total::int, 'subtotal', sub::int, 'taxa_entrega', taxa, 'tipo', p_tipo, 'pagamento', p_pagamento, 'itens', linhas, 'pix', pix);
end $$;

revoke all on function public.loja_publica(text) from public;
revoke all on function public.loja_criar_pedido(text, jsonb, jsonb, text, jsonb, text, integer, text) from public;
grant execute on function public.loja_publica(text) to anon, authenticated;
grant execute on function public.loja_criar_pedido(text, jsonb, jsonb, text, jsonb, text, integer, text) to anon, authenticated;

-- ---- dono: mudar a situação do pedido (só as passagens permitidas) ----
create or replace function public.loja_pedido_status(p_id uuid, p_status text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.pedidos_loja; ok boolean;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'erro', 'sem_login'); end if;
  select * into p from public.pedidos_loja where id = p_id and user_id = auth.uid() for update;
  if not found then return jsonb_build_object('ok', false, 'erro', 'nao_encontrado'); end if;
  ok := case p.status
    when 'novo' then p_status in ('aguardando_pagamento','pago','preparando','pronto','finalizado','cancelado')
    when 'aguardando_pagamento' then p_status in ('pago','cancelado')
    when 'pago' then p_status in ('preparando','pronto','finalizado','cancelado')
    when 'preparando' then p_status in ('pronto','finalizado','cancelado')
    when 'pronto' then p_status in ('preparando','finalizado','cancelado')
    else false end;
  if not ok then return jsonb_build_object('ok', false, 'erro', 'passagem_invalida'); end if;
  if p_status = 'pago' or (p_status = 'finalizado' and p.pagamento_status = 'pendente') then
    -- finalizar um pedido pago na loja = o cliente pagou ao retirar
    update public.pedidos_loja set pagamento_status = 'pago', pago_em = coalesce(pago_em, now()) where id = p.id;
  end if;
  update public.pedidos_loja set status = p_status, visto_em = coalesce(visto_em, now()) where id = p.id;
  return jsonb_build_object('ok', true, 'pedido', (select to_jsonb(x) from public.pedidos_loja x where x.id = p.id));
end $$;

-- ---- dono: "recebi o pagamento" (pagamento na loja ou Pix manual) ----
create or replace function public.loja_marcar_pago(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.pedidos_loja;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'erro', 'sem_login'); end if;
  select * into p from public.pedidos_loja where id = p_id and user_id = auth.uid() for update;
  if not found then return jsonb_build_object('ok', false, 'erro', 'nao_encontrado'); end if;
  if p.status in ('cancelado') then return jsonb_build_object('ok', false, 'erro', 'passagem_invalida'); end if;
  update public.pedidos_loja set pagamento_status = 'pago', pago_em = coalesce(pago_em, now()), visto_em = coalesce(visto_em, now()),
    status = case when status in ('novo','aguardando_pagamento') then 'pago' else status end where id = p.id;
  return jsonb_build_object('ok', true, 'pedido', (select to_jsonb(x) from public.pedidos_loja x where x.id = p.id));
end $$;

-- ---- dono: o que falta baixar/devolver do estoque ----
create or replace function public.loja_estoque_pendente() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'numero', p.numero, 'acao',
    case when p.status = 'cancelado' then 'devolver' else 'baixar' end, 'itens', p.itens) order by p.criado_em), '[]'::jsonb)
  from public.pedidos_loja p
  where p.user_id = auth.uid() and (
    (p.pagamento_status = 'pago' and p.status <> 'cancelado' and p.estoque_baixado_em is null)
    or (p.status = 'cancelado' and p.estoque_baixado_em is not null and p.estoque_devolvido_em is null))
$$;

-- ---- dono: "peguei esta baixa/devolução" — cada uma só é entregue UMA vez, mesmo com dois aparelhos ao mesmo tempo ----
create or replace function public.loja_estoque_confirmar(p_id uuid, p_acao text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_itens jsonb;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'erro', 'sem_login'); end if;
  if p_acao = 'baixar' then
    update public.pedidos_loja set estoque_baixado_em = now()
      where id = p_id and user_id = auth.uid() and pagamento_status = 'pago' and status <> 'cancelado' and estoque_baixado_em is null returning itens into v_itens;
  elsif p_acao = 'devolver' then
    update public.pedidos_loja set estoque_devolvido_em = now()
      where id = p_id and user_id = auth.uid() and status = 'cancelado' and estoque_baixado_em is not null and estoque_devolvido_em is null returning itens into v_itens;
  else return jsonb_build_object('ok', false, 'erro', 'acao_invalida'); end if;
  if v_itens is null then return jsonb_build_object('ok', false, 'erro', 'ja_processado'); end if;
  return jsonb_build_object('ok', true, 'itens', v_itens);
end $$;

-- ---- dono: marcar pedidos como vistos ----
create or replace function public.loja_marcar_visto(p_ids uuid[]) returns integer
language sql security definer set search_path = '' as $$
  with u as (update public.pedidos_loja set visto_em = now() where user_id = auth.uid() and visto_em is null and id = any (coalesce(p_ids, '{}')) returning 1)
  select count(*)::int from u
$$;

revoke all on function public.loja_pedido_status(uuid, text) from public, anon;
revoke all on function public.loja_marcar_pago(uuid) from public, anon;
revoke all on function public.loja_estoque_pendente() from public, anon;
revoke all on function public.loja_estoque_confirmar(uuid, text) from public, anon;
revoke all on function public.loja_marcar_visto(uuid[]) from public, anon;
grant execute on function public.loja_pedido_status(uuid, text) to authenticated;
grant execute on function public.loja_marcar_pago(uuid) to authenticated;
grant execute on function public.loja_estoque_pendente() to authenticated;
grant execute on function public.loja_estoque_confirmar(uuid, text) to authenticated;
grant execute on function public.loja_marcar_visto(uuid[]) to authenticated;
