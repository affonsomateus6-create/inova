-- LOJA ONLINE, parte 3: PAGAMENTO ONLINE (Pix e cartão pelo Asaas), confirmado SÓ pelo webhook do provedor.
-- • Cada lojista conecta a própria conta Asaas (o dinheiro cai direto na conta dele). A chave da API e o token do webhook ficam no COFRE do Supabase (Vault)
--   e só as funções do servidor (service_role) conseguem ler: nem o app, nem o navegador do cliente, nem o próprio dono leem de volta.
-- • Pedido online nasce "Aguardando pagamento" e segura o estoque por 30 minutos; sem pagamento nesse prazo ele é cancelado e o estoque solta.
-- • "Pago" só entra por loja_confirmar_pagamento (chamada pelo webhook depois de conferir o pagamento no próprio Asaas). O dono não consegue marcar um pedido
--   online como pago, e o cliente clicar em "já paguei" não muda nada. Eventos repetidos do provedor não duplicam nada.
-- • Estorno do provedor cancela o pedido (e o estoque volta uma vez, se já tinha sido baixado). Pagamento que chega depois do prazo reabre o pedido se ainda
--   houver estoque; se não houver, o pedido fica cancelado e marcado "precisa devolver o dinheiro".

create table if not exists public.loja_asaas (
  user_id uuid primary key references auth.users (id) on delete cascade,
  chave_id uuid not null,
  token_id uuid not null,
  ambiente text not null check (ambiente in ('producao', 'sandbox')),
  webhook_id text,
  conectado_em timestamptz not null default now()
);
alter table public.loja_asaas enable row level security;
revoke all on public.loja_asaas from public, anon, authenticated;   -- sem nenhuma política: só o servidor (service_role) e as funções abaixo

create table if not exists public.loja_pagamento_eventos (
  evento_id text primary key,
  pedido_id uuid,
  evento text not null,
  recebido_em timestamptz not null default now()
);
alter table public.loja_pagamento_eventos enable row level security;
revoke all on public.loja_pagamento_eventos from public, anon, authenticated;

alter table public.lojas drop constraint lojas_pagamentos_check;
alter table public.lojas add constraint lojas_pagamentos_check check (pagamentos <@ array['pix','dinheiro','cartao','pix_online','cartao_online']::text[]);
alter table public.pedidos_loja drop constraint pedidos_loja_pagamento_check;
alter table public.pedidos_loja add constraint pedidos_loja_pagamento_check check (pagamento in ('pix','dinheiro','cartao','pix_online','cartao_online'));
alter table public.pedidos_loja drop constraint pedidos_loja_pagamento_status_check;
alter table public.pedidos_loja add constraint pedidos_loja_pagamento_status_check check (pagamento_status in ('pendente','pago','estornado'));
alter table public.pedidos_loja
  add column if not exists asaas_pagamento_id text check (asaas_pagamento_id is null or char_length(asaas_pagamento_id) <= 80),
  add column if not exists asaas_fatura_url text check (asaas_fatura_url is null or char_length(asaas_fatura_url) <= 500),
  add column if not exists precisa_estorno boolean not null default false;
create unique index if not exists pedidos_loja_asaas_idx on public.pedidos_loja (asaas_pagamento_id) where asaas_pagamento_id is not null;

-- ---- cofre: guardar / ler / remover a conexão (só service_role) ----
create or replace function public.loja_asaas_guardar(p_user uuid, p_chave text, p_token text, p_ambiente text, p_webhook_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_old public.loja_asaas; v_chave uuid; v_token uuid; v_sufixo text := floor(extract(epoch from clock_timestamp()) * 1000)::bigint::text;
begin
  if p_ambiente not in ('producao', 'sandbox') then raise exception 'ambiente invalido'; end if;
  select * into v_old from public.loja_asaas where user_id = p_user;
  v_chave := vault.create_secret(p_chave, 'loja_asaas_chave_' || p_user::text || '_' || v_sufixo, 'chave da API do Asaas da loja');
  v_token := vault.create_secret(p_token, 'loja_asaas_token_' || p_user::text || '_' || v_sufixo, 'token do webhook do Asaas da loja');
  insert into public.loja_asaas (user_id, chave_id, token_id, ambiente, webhook_id, conectado_em) values (p_user, v_chave, v_token, p_ambiente, p_webhook_id, now())
    on conflict (user_id) do update set chave_id = excluded.chave_id, token_id = excluded.token_id, ambiente = excluded.ambiente, webhook_id = excluded.webhook_id, conectado_em = now();
  if v_old.user_id is not null then delete from vault.secrets where id in (v_old.chave_id, v_old.token_id); end if;
end $$;

create or replace function public.loja_asaas_ler(p_user uuid) returns table (chave text, token text, ambiente text, webhook_id text)
language sql stable security definer set search_path = '' as $$
  select (select s.decrypted_secret from vault.decrypted_secrets s where s.id = a.chave_id),
         (select s.decrypted_secret from vault.decrypted_secrets s where s.id = a.token_id),
         a.ambiente, a.webhook_id
  from public.loja_asaas a where a.user_id = p_user
$$;

create or replace function public.loja_asaas_remover(p_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_old public.loja_asaas;
begin
  select * into v_old from public.loja_asaas where user_id = p_user;
  if v_old.user_id is null then return null; end if;
  delete from public.loja_asaas where user_id = p_user;
  delete from vault.secrets where id in (v_old.chave_id, v_old.token_id);
  -- lojas que ofereciam pagamento online deixam de oferecer
  update public.lojas set pagamentos = array(select x from unnest(pagamentos) x where x not in ('pix_online', 'cartao_online')) where user_id = p_user;
  return v_old.webhook_id;
end $$;

-- ---- dono: só vê SE está conectado (nunca a chave) ----
create or replace function public.loja_asaas_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('conectado', true, 'ambiente', a.ambiente, 'conectado_em', a.conectado_em) from public.loja_asaas a where a.user_id = auth.uid()), jsonb_build_object('conectado', false))
$$;

-- ---- pedidos online sem pagamento no prazo: cancelam e soltam o estoque ----
create or replace function public.loja_expirar(p_user uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  with u as (update public.pedidos_loja set status = 'cancelado'
    where user_id = p_user and status = 'aguardando_pagamento' and pagamento_status = 'pendente' and pagamento in ('pix_online', 'cartao_online') and expira_em is not null and expira_em < now() returning 1)
  select count(*)::int into n from u;
  return n;
end $$;

create or replace function public.loja_expirar_meus() returns integer
language sql security definer set search_path = '' as $$ select public.loja_expirar(auth.uid()) $$;

-- ---- cliente (sem login): como está o meu pedido? (só o dono do código do pedido, que é um UUID aleatório, consulta) ----
create or replace function public.loja_pedido_situacao(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('ok', true, 'numero', p.numero, 'status', p.status, 'pagamento_status', p.pagamento_status, 'total', p.total_centavos, 'pagamento', p.pagamento,
    'expirado', (p.status = 'aguardando_pagamento' and p.pagamento_status = 'pendente' and p.expira_em is not null and p.expira_em < now()) or p.status = 'cancelado')
    from public.pedidos_loja p where p.id = p_id), jsonb_build_object('ok', false, 'erro', 'nao_encontrado'))
$$;

-- ---- webhook (service_role): vincula a cobrança do provedor ao pedido, uma vez só ----
create or replace function public.loja_vincular_cobranca(p_pedido uuid, p_pagamento text, p_fatura text) returns text
language plpgsql security definer set search_path = '' as $$
declare v_atual text;
begin
  update public.pedidos_loja set asaas_pagamento_id = p_pagamento, asaas_fatura_url = left(p_fatura, 500) where id = p_pedido and asaas_pagamento_id is null;
  select asaas_pagamento_id into v_atual from public.pedidos_loja where id = p_pedido;
  return v_atual;   -- se for diferente de p_pagamento, outra chamada chegou antes: quem chamou apaga a cobrança extra
end $$;

-- ---- webhook (service_role): pagamento CONFIRMADO pelo provedor (já conferido no próprio provedor pela função de borda) ----
create or replace function public.loja_confirmar_pagamento(p_pedido uuid, p_pagamento text, p_valor_centavos integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.pedidos_loja; it jsonb; pr record; falta boolean := false;
begin
  select * into p from public.pedidos_loja where id = p_pedido for update;
  if not found then return jsonb_build_object('ok', false, 'erro', 'pedido_inexistente'); end if;
  if p.pagamento not in ('pix_online', 'cartao_online') or p.asaas_pagamento_id is null or p.asaas_pagamento_id <> p_pagamento then return jsonb_build_object('ok', false, 'erro', 'pagamento_divergente'); end if;
  if p_valor_centavos is null or p_valor_centavos < p.total_centavos then return jsonb_build_object('ok', false, 'erro', 'valor_menor'); end if;
  if p.pagamento_status = 'pago' then return jsonb_build_object('ok', true, 'repetido', true, 'status', p.status); end if;
  if p.pagamento_status = 'estornado' then return jsonb_build_object('ok', true, 'repetido', true, 'status', p.status); end if;
  perform pg_advisory_xact_lock(hashtextextended('loja_pedido:' || p.user_id::text, 0));
  if p.status = 'cancelado' then
    if p.expira_em is null or p.expira_em >= now() then
      falta := true;   -- cancelado À MÃO pelo dono (antes do prazo): nunca reabre sozinho; o dinheiro precisa voltar
    else
      -- chegou depois do prazo (o pedido venceu sozinho): reabre só se ainda houver estoque para tudo
      for it in select * from jsonb_array_elements(p.itens) loop
        select * into pr from public.produtos x where x.user_id = p.user_id and x.id = it->>'id';
        if not found or greatest(coalesce(public.loja_num(pr.dados->>'estoque'), 0) - public.loja_reservado(p.user_id, pr.id), 0) < (it->>'qtd')::numeric then falta := true; end if;
      end loop;
    end if;
    if falta then
      update public.pedidos_loja set pagamento_status = 'pago', pago_em = now(), precisa_estorno = true, visto_em = null where id = p.id;
      return jsonb_build_object('ok', true, 'reaberto', false, 'precisa_estorno', true);
    end if;
  end if;
  update public.pedidos_loja set pagamento_status = 'pago', pago_em = now(), status = 'pago', expira_em = null, visto_em = null, precisa_estorno = false where id = p.id;
  return jsonb_build_object('ok', true, 'status', 'pago');
end $$;

-- ---- webhook (service_role): ESTORNO confirmado pelo provedor ----
create or replace function public.loja_pagamento_estornado(p_pedido uuid, p_pagamento text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.pedidos_loja;
begin
  select * into p from public.pedidos_loja where id = p_pedido for update;
  if not found then return jsonb_build_object('ok', false, 'erro', 'pedido_inexistente'); end if;
  if p.asaas_pagamento_id is null or p.asaas_pagamento_id <> p_pagamento then return jsonb_build_object('ok', false, 'erro', 'pagamento_divergente'); end if;
  if p.pagamento_status = 'estornado' then return jsonb_build_object('ok', true, 'repetido', true); end if;
  -- pedido já entregue (finalizado) continua finalizado: só registra o estorno; os demais cancelam (e o estoque volta uma vez, se já tinha baixado)
  update public.pedidos_loja set pagamento_status = 'estornado', precisa_estorno = false, visto_em = null,
    status = case when status in ('finalizado', 'cancelado') then status else 'cancelado' end where id = p.id;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.loja_registrar_evento(p_evento text, p_pedido uuid, p_tipo text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  insert into public.loja_pagamento_eventos (evento_id, pedido_id, evento) values (left(p_evento, 120), p_pedido, left(p_tipo, 60)) on conflict (evento_id) do nothing;
  get diagnostics n = row_count;
  return n = 1;
end $$;

-- ---- vitrine e criação de pedido (com pagamento online) ----
create or replace function public.loja_publica(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare l public.lojas; cfg jsonb; prods jsonb; pix jsonb := null; rs jsonb; v_pags text[]; v_online boolean;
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
  select exists (select 1 from public.loja_asaas a where a.user_id = l.user_id) into v_online;
  v_pags := array(select x from unnest(l.pagamentos) x where (x <> 'pix' or pix is not null) and (x not in ('pix_online', 'cartao_online') or v_online));
  return jsonb_build_object('ok', true,
    'loja', jsonb_build_object('nome', l.nome, 'descricao', l.descricao, 'logo', l.logo, 'whatsapp', l.whatsapp,
      'pagamentos', to_jsonb(v_pags),
      'retirada', l.retirada, 'entrega', l.entrega, 'taxa_entrega', l.taxa_entrega_centavos, 'pedido_minimo', l.pedido_minimo_centavos, 'area_entrega', l.area_entrega),
    'produtos', prods);
end $$;


create or replace function public.loja_criar_pedido(p_slug text, p_cliente jsonb, p_itens jsonb, p_tipo text, p_endereco jsonb, p_pagamento text, p_troco_para integer, p_obs text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  l public.lojas; nome text; tel text; obs text; it jsonb; pr record; q numeric; qtd_total int := 0;
  agr jsonb := '{}'::jsonb; k text; linhas jsonb := '[]'::jsonb; sub bigint := 0; taxa int := 0; total bigint; end_ jsonb := '{}'::jsonb;
  preco int; num int; est numeric; cfg jsonb; pix jsonb := null; troco int := null; n_it int := 0; f text; v_id uuid; v_online boolean := false; v_expira timestamptz := null;
begin
  l := public.loja_do_slug(p_slug);
  if l.user_id is null then return jsonb_build_object('ok', false, 'erro', 'nao_encontrada'); end if;
  if p_tipo not in ('retirada', 'entrega') or (p_tipo = 'retirada' and not l.retirada) or (p_tipo = 'entrega' and not l.entrega) then return jsonb_build_object('ok', false, 'erro', 'tipo_indisponivel'); end if;
  if p_pagamento is null or not (p_pagamento = any (l.pagamentos)) then return jsonb_build_object('ok', false, 'erro', 'pagamento_indisponivel'); end if;
  v_online := p_pagamento in ('pix_online', 'cartao_online');
  -- pagamento online só vale se a loja tem a conta do provedor conectada
  if v_online and not exists (select 1 from public.loja_asaas a where a.user_id = l.user_id) then return jsonb_build_object('ok', false, 'erro', 'pagamento_indisponivel'); end if;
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
  perform public.loja_expirar(l.user_id);   -- pedidos online sem pagamento no prazo soltam as unidades reservadas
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
  if v_online then v_expira := now() + interval '30 minutes'; end if;
  insert into public.pedidos_loja (user_id, numero, status, cliente_nome, cliente_telefone, tipo, endereco, pagamento, troco_para_centavos, obs, itens, subtotal_centavos, taxa_entrega_centavos, total_centavos, expira_em)
  values (l.user_id, num, case when v_online then 'aguardando_pagamento' else 'novo' end, nome, tel, p_tipo, end_, p_pagamento, troco, obs, linhas, sub::int, taxa, total::int, v_expira)
  returning id into v_id;
  if p_pagamento = 'pix' then
    select c.valor into cfg from public.configuracoes c where c.user_id = l.user_id and c.chave = 'novix-settings';
    if cfg is not null and jsonb_typeof(cfg) = 'object' and coalesce(btrim(cfg->>'pixKey'), '') <> '' then
      pix := jsonb_build_object('chave', left(cfg->>'pixKey', 100), 'nome', left(coalesce(cfg->>'pixNome', ''), 25), 'cidade', left(coalesce(cfg->>'pixCidade', ''), 15));
    end if;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'online', v_online, 'expira_em', v_expira, 'numero', num, 'total', total::int, 'subtotal', sub::int, 'taxa_entrega', taxa, 'tipo', p_tipo, 'pagamento', p_pagamento, 'itens', linhas, 'pix', pix);
end $$;

-- ---- dono: situação do pedido e "recebi" (pedido online só o provedor confirma) ----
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
  -- pedido de pagamento online: só o provedor (webhook) confirma o pagamento; o dono só pode cancelar enquanto não pagou
  if p.pagamento in ('pix_online', 'cartao_online') and p.pagamento_status <> 'pago' and p_status <> 'cancelado' then ok := false; end if;
  if not ok then return jsonb_build_object('ok', false, 'erro', 'passagem_invalida'); end if;
  if p_status = 'pago' or (p_status = 'finalizado' and p.pagamento_status = 'pendente') then
    -- finalizar um pedido pago na loja = o cliente pagou ao retirar
    update public.pedidos_loja set pagamento_status = 'pago', pago_em = coalesce(pago_em, now()) where id = p.id;
  end if;
  update public.pedidos_loja set status = p_status, visto_em = coalesce(visto_em, now()),
    precisa_estorno = (p_status = 'cancelado' and p.pagamento in ('pix_online', 'cartao_online') and p.pagamento_status = 'pago') where id = p.id;
  return jsonb_build_object('ok', true, 'pedido', (select to_jsonb(x) from public.pedidos_loja x where x.id = p.id));
end $$;

create or replace function public.loja_marcar_pago(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.pedidos_loja;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'erro', 'sem_login'); end if;
  select * into p from public.pedidos_loja where id = p_id and user_id = auth.uid() for update;
  if not found then return jsonb_build_object('ok', false, 'erro', 'nao_encontrado'); end if;
  if p.status in ('cancelado') then return jsonb_build_object('ok', false, 'erro', 'passagem_invalida'); end if;
  if p.pagamento in ('pix_online', 'cartao_online') then return jsonb_build_object('ok', false, 'erro', 'pagamento_online'); end if;   -- só o provedor confirma
  update public.pedidos_loja set pagamento_status = 'pago', pago_em = coalesce(pago_em, now()), visto_em = coalesce(visto_em, now()),
    status = case when status in ('novo','aguardando_pagamento') then 'pago' else status end where id = p.id;
  return jsonb_build_object('ok', true, 'pedido', (select to_jsonb(x) from public.pedidos_loja x where x.id = p.id));
end $$;

-- ---- dono: o que falta baixar/devolver (agora também solta os pedidos online vencidos) ----
create or replace function public.loja_estoque_pendente() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return '[]'::jsonb; end if;
  perform public.loja_expirar(auth.uid());
  return (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'numero', p.numero, 'acao',
    case when p.status = 'cancelado' then 'devolver' else 'baixar' end, 'itens', p.itens) order by p.criado_em), '[]'::jsonb)
  from public.pedidos_loja p
  where p.user_id = auth.uid() and (
    (p.pagamento_status = 'pago' and p.status <> 'cancelado' and p.estoque_baixado_em is null)
    or (p.status = 'cancelado' and p.estoque_baixado_em is not null and p.estoque_devolvido_em is null)));
end $$;

-- ---- permissões ----
revoke all on function public.loja_publica(text) from public;
revoke all on function public.loja_criar_pedido(text, jsonb, jsonb, text, jsonb, text, integer, text) from public;
grant execute on function public.loja_publica(text) to anon, authenticated;
grant execute on function public.loja_criar_pedido(text, jsonb, jsonb, text, jsonb, text, integer, text) to anon, authenticated;
revoke all on function public.loja_pedido_situacao(uuid) from public;
grant execute on function public.loja_pedido_situacao(uuid) to anon, authenticated;
revoke all on function public.loja_pedido_status(uuid, text) from public, anon;
revoke all on function public.loja_marcar_pago(uuid) from public, anon;
revoke all on function public.loja_estoque_pendente() from public, anon;
grant execute on function public.loja_pedido_status(uuid, text) to authenticated;
grant execute on function public.loja_marcar_pago(uuid) to authenticated;
grant execute on function public.loja_estoque_pendente() to authenticated;
revoke all on function public.loja_asaas_status() from public, anon;
revoke all on function public.loja_expirar_meus() from public, anon;
grant execute on function public.loja_asaas_status() to authenticated;
grant execute on function public.loja_expirar_meus() to authenticated;
revoke all on function public.loja_expirar(uuid) from public, anon, authenticated;
revoke all on function public.loja_asaas_guardar(uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.loja_asaas_ler(uuid) from public, anon, authenticated;
revoke all on function public.loja_asaas_remover(uuid) from public, anon, authenticated;
revoke all on function public.loja_vincular_cobranca(uuid, text, text) from public, anon, authenticated;
revoke all on function public.loja_confirmar_pagamento(uuid, text, integer) from public, anon, authenticated;
revoke all on function public.loja_pagamento_estornado(uuid, text) from public, anon, authenticated;
revoke all on function public.loja_registrar_evento(text, uuid, text) from public, anon, authenticated;
grant execute on function public.loja_asaas_guardar(uuid, text, text, text, text) to service_role;
grant execute on function public.loja_asaas_ler(uuid) to service_role;
grant execute on function public.loja_asaas_remover(uuid) to service_role;
grant execute on function public.loja_vincular_cobranca(uuid, text, text) to service_role;
grant execute on function public.loja_confirmar_pagamento(uuid, text, integer) to service_role;
grant execute on function public.loja_pagamento_estornado(uuid, text) to service_role;
grant execute on function public.loja_registrar_evento(text, uuid, text) to service_role;
