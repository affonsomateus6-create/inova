-- 0031: LOJA ONLINE (catálogo por link + pedidos). Só objetos NOVOS; nenhuma tabela existente é alterada.
-- Segurança:
--  • As tabelas `lojas` e `pedidos_loja` têm RLS: o dono só vê/altera as próprias linhas; `anon` não tem acesso nenhum às tabelas.
--  • A página pública fala SÓ com 3 funções (loja_publica, loja_fotos, loja_criar_pedido), todas SECURITY DEFINER, que devolvem apenas
--    campos liberados (nome, categoria, preço de venda, unidade, estoque, foto). Preço de compra, fornecedor, etc. nunca saem.
--  • O preço do pedido é SEMPRE recalculado aqui no banco a partir do produto; o que o navegador manda (preço, total) é ignorado.
--  • Limites: pedidos por hora na loja, por telefone, tamanho dos textos, itens por pedido. Loja de conta sem teste/assinatura ativa não responde.

create table if not exists public.lojas (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  slug text not null check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$' and slug !~ '--'),
  ativa boolean not null default false,
  nome text not null default '' check (char_length(nome) <= 60),
  descricao text not null default '' check (char_length(descricao) <= 200),
  whatsapp text not null default '' check (whatsapp ~ '^[0-9]{0,15}$'),
  pagamentos text[] not null default array['pix','dinheiro']::text[] check (pagamentos <@ array['pix','dinheiro','cartao']::text[]),
  retirada boolean not null default true,
  entrega boolean not null default true,
  taxa_entrega_centavos integer not null default 0 check (taxa_entrega_centavos between 0 and 100000),
  pedido_minimo_centavos integer not null default 0 check (pedido_minimo_centavos between 0 and 1000000),
  area_entrega text not null default '' check (char_length(area_entrega) <= 200),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index if not exists lojas_slug_key on public.lojas (slug);

create table if not exists public.pedidos_loja (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  numero integer not null,
  status text not null default 'novo' check (status in ('novo','preparando','pronto','concluido','cancelado')),
  cliente_nome text not null check (char_length(cliente_nome) between 2 and 80),
  cliente_telefone text not null check (cliente_telefone ~ '^[0-9]{10,13}$'),
  tipo text not null check (tipo in ('retirada','entrega')),
  endereco jsonb not null default '{}'::jsonb check (jsonb_typeof(endereco) = 'object' and octet_length(endereco::text) <= 1500),
  pagamento text not null check (pagamento in ('pix','dinheiro','cartao')),
  troco_para_centavos integer check (troco_para_centavos is null or troco_para_centavos between 1 and 10000000),
  obs text not null default '' check (char_length(obs) <= 300),
  itens jsonb not null check (jsonb_typeof(itens) = 'array' and jsonb_array_length(itens) between 1 and 40 and octet_length(itens::text) <= 20000),
  subtotal_centavos integer not null check (subtotal_centavos >= 0),
  taxa_entrega_centavos integer not null default 0 check (taxa_entrega_centavos >= 0),
  total_centavos integer not null check (total_centavos >= 0),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (user_id, numero)
);
create index if not exists pedidos_loja_user_criado_idx on public.pedidos_loja (user_id, criado_em desc);
create index if not exists pedidos_loja_user_status_idx on public.pedidos_loja (user_id, status);
create index if not exists pedidos_loja_tel_idx on public.pedidos_loja (user_id, cliente_telefone, criado_em desc);

alter table public.lojas enable row level security;
alter table public.pedidos_loja enable row level security;
revoke all on public.lojas from public, anon, authenticated;
revoke all on public.pedidos_loja from public, anon, authenticated;
grant select, insert, update on public.lojas to authenticated;
-- o dono só muda a SITUAÇÃO do pedido (o resto é o que o cliente pediu; não se reescreve)
grant select on public.pedidos_loja to authenticated;
grant update (status) on public.pedidos_loja to authenticated;

create policy lojas_select_proprio on public.lojas for select to authenticated using (user_id = (select auth.uid()));
create policy lojas_insert_proprio on public.lojas for insert to authenticated with check (user_id = (select auth.uid()));
create policy lojas_update_proprio on public.lojas for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy pedidos_loja_select_proprio on public.pedidos_loja for select to authenticated using (user_id = (select auth.uid()));
create policy pedidos_loja_update_proprio on public.pedidos_loja for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create or replace function public.loja_tocar() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.user_id is distinct from old.user_id then raise exception 'user_id não pode ser alterado' using errcode = '42501'; end if;
  new.atualizado_em := now();
  return new;
end $$;
revoke all on function public.loja_tocar() from public, anon, authenticated;
create trigger loja_tocar before update on public.lojas for each row execute function public.loja_tocar();
create trigger loja_tocar before update on public.pedidos_loja for each row execute function public.loja_tocar();

-- ---- helpers internos (não expostos) ----
create or replace function public.loja_num(p text) returns numeric
language sql immutable set search_path = '' as $$
  select case when p ~ '^[0-9]{1,9}(\.[0-9]{1,25})?$' then p::numeric else null end
$$;
revoke all on function public.loja_num(text) from public, anon, authenticated;

-- A loja só responde se estiver ligada E a conta do dono tiver teste ou assinatura em dia.
create or replace function public.loja_do_slug(p_slug text) returns public.lojas
language sql stable security definer set search_path = '' as $$
  select l.* from public.lojas l
  where l.slug = lower(coalesce(p_slug, '')) and l.ativa
    and exists (select 1 from public.perfis p where p.user_id = l.user_id and (p.assinante_ate > now() or p.teste_ate > now()))
$$;
revoke all on function public.loja_do_slug(text) from public, anon, authenticated;

-- ---- dono: o endereço (slug) está livre? ----
create or replace function public.loja_slug_livre(p_slug text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p_slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$' and p_slug !~ '--', false)
     and not exists (select 1 from public.lojas l where l.slug = p_slug and l.user_id is distinct from (select auth.uid()))
$$;
revoke all on function public.loja_slug_livre(text) from public, anon;
grant execute on function public.loja_slug_livre(text) to authenticated;

-- ---- público: dados da loja + produtos (SEM foto, que vem em lotes por loja_fotos) ----
create or replace function public.loja_publica(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare l public.lojas; cfg jsonb; prods jsonb; pix jsonb := null;
begin
  l := public.loja_do_slug(p_slug);
  if l.user_id is null then return jsonb_build_object('ok', false, 'erro', 'nao_encontrada'); end if;
  select coalesce(jsonb_agg(x order by x->>'categoria', x->>'nome'), '[]'::jsonb) into prods from (
    select jsonb_build_object(
      'id', pr.id,
      'nome', left(coalesce(pr.dados->>'nome', ''), 120),
      'categoria', left(coalesce(nullif(btrim(pr.dados->>'categoria'), ''), 'Outros'), 60),
      'marca', left(coalesce(pr.dados->>'marca', ''), 60),
      'preco', round(public.loja_num(pr.dados->>'valorVenda') * 100)::int,
      'unidade', case when pr.dados->>'unidade' in ('un','cx','pct','fd','dz','par','sc','kg','g','l','ml','m') then pr.dados->>'unidade' else 'un' end,
      'estoque', least(coalesce(public.loja_num(pr.dados->>'estoque'), 0), 999),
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
    'loja', jsonb_build_object('nome', l.nome, 'descricao', l.descricao, 'whatsapp', l.whatsapp,
      'pagamentos', to_jsonb(case when pix is null then array_remove(l.pagamentos, 'pix') else l.pagamentos end),
      'retirada', l.retirada, 'entrega', l.entrega, 'taxa_entrega', l.taxa_entrega_centavos, 'pedido_minimo', l.pedido_minimo_centavos, 'area_entrega', l.area_entrega),
    'produtos', prods);
end $$;

-- ---- público: fotos em lotes (até 12) ----
create or replace function public.loja_fotos(p_slug text, p_ids text[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare l public.lojas; r jsonb;
begin
  l := public.loja_do_slug(p_slug);
  if l.user_id is null or p_ids is null or coalesce(array_length(p_ids, 1), 0) = 0 or array_length(p_ids, 1) > 12 then return '{}'::jsonb; end if;
  select coalesce(jsonb_object_agg(pr.id, pr.dados->>'foto'), '{}'::jsonb) into r
  from public.produtos pr
  where pr.user_id = l.user_id and pr.id = any (p_ids) and coalesce(pr.dados->>'lojaOculto', '') <> 'true'
    and left(pr.dados->>'foto', 11) = 'data:image/' and length(pr.dados->>'foto') <= 400000;
  return r;
end $$;

-- ---- público: criar pedido (preço SEMPRE recalculado aqui) ----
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
  -- limites contra spam
  if (select count(*) from public.pedidos_loja x where x.user_id = l.user_id and x.criado_em > now() - interval '1 hour') >= 60 then return jsonb_build_object('ok', false, 'erro', 'muitos_pedidos'); end if;
  if (select count(*) from public.pedidos_loja x where x.user_id = l.user_id and x.cliente_telefone = tel and x.criado_em > now() - interval '10 minutes') >= 3 then return jsonb_build_object('ok', false, 'erro', 'muitos_pedidos'); end if;
  for k in select jsonb_object_keys(agr) loop
    q := (agr->>k)::numeric;
    if q > 99 then return jsonb_build_object('ok', false, 'erro', 'quantidade_invalida'); end if;
    select p.id, p.dados into pr from public.produtos p where p.user_id = l.user_id and p.id = k and coalesce(p.dados->>'lojaOculto', '') <> 'true';
    if not found then return jsonb_build_object('ok', false, 'erro', 'produto_indisponivel'); end if;
    if btrim(coalesce(pr.dados->>'nome', '')) = '' or coalesce(public.loja_num(pr.dados->>'valorVenda'), 0) <= 0 then return jsonb_build_object('ok', false, 'erro', 'produto_indisponivel', 'produto', left(coalesce(pr.dados->>'nome', ''), 120)); end if;
    est := coalesce(public.loja_num(pr.dados->>'estoque'), 0);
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
  perform pg_advisory_xact_lock(hashtextextended('loja_pedido:' || l.user_id::text, 0));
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
revoke all on function public.loja_fotos(text, text[]) from public;
revoke all on function public.loja_criar_pedido(text, jsonb, jsonb, text, jsonb, text, integer, text) from public;
grant execute on function public.loja_publica(text) to anon, authenticated;
grant execute on function public.loja_fotos(text, text[]) to anon, authenticated;
grant execute on function public.loja_criar_pedido(text, jsonb, jsonb, text, jsonb, text, integer, text) to anon, authenticated;
