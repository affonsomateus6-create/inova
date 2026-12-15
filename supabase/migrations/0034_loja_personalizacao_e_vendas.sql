-- LOJA ONLINE — 0034: personalização da loja (cores, capa, banners, fonte, layout, textos), horários/endereço/Instagram,
-- situação "Saiu para entrega" e dados do pedido para o app registrar a venda no INOVA (origem "loja online").
-- Imagens grandes (capa e banners) NÃO vão em loja_publica: vêm de loja_midia, depois da primeira tela.

alter table public.lojas
  add column if not exists cor_principal text not null default '#7C3AED' check (cor_principal ~ '^#[0-9A-Fa-f]{6}$'),
  add column if not exists cor_botao text not null default '#7C3AED' check (cor_botao ~ '^#[0-9A-Fa-f]{6}$'),
  add column if not exists cor_fundo text not null default '#FFFFFF' check (cor_fundo ~ '^#[0-9A-Fa-f]{6}$'),
  add column if not exists fonte text not null default 'padrao' check (fonte in ('padrao','serifada','arredondada','condensada')),
  add column if not exists layout text not null default 'classico' check (layout in ('classico','compacto','centralizado')),
  add column if not exists estilo_produtos text not null default 'grade' check (estilo_produtos in ('grade','lista','grande')),
  add column if not exists texto_cabecalho text not null default '' check (char_length(texto_cabecalho) <= 120),
  add column if not exists texto_rodape text not null default '' check (char_length(texto_rodape) <= 200),
  add column if not exists capa text not null default '' check (char_length(capa) <= 150000 and capa ~ '^(data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+)?$'),
  add column if not exists endereco_loja text not null default '' check (char_length(endereco_loja) <= 200),
  add column if not exists horario text not null default '' check (char_length(horario) <= 200),
  add column if not exists instagram text not null default '' check (instagram ~ '^[A-Za-z0-9._]{0,30}$');

-- banners promocionais: até 3, cada um { imagem (data URL), titulo, texto }
create or replace function public.loja_banners_ok(b jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(b) = 'array' and jsonb_array_length(b) <= 3 and octet_length(b::text) <= 360000
    and not exists (
      select 1 from jsonb_array_elements(b) e
      where jsonb_typeof(e) <> 'object'
         or exists (select 1 from jsonb_object_keys(e) k where k not in ('imagem', 'titulo', 'texto'))
         or jsonb_typeof(e->'imagem') is distinct from 'string'
         or (e->>'imagem') !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$'
         or ((e ? 'titulo') and (jsonb_typeof(e->'titulo') <> 'string' or char_length(e->>'titulo') > 60))
         or ((e ? 'texto') and (jsonb_typeof(e->'texto') <> 'string' or char_length(e->>'texto') > 120)))
$$;
alter table public.lojas add column if not exists banners jsonb not null default '[]'::jsonb;
alter table public.lojas drop constraint if exists lojas_banners_ok;
alter table public.lojas add constraint lojas_banners_ok check (public.loja_banners_ok(banners));

-- nova situação: saiu para entrega
alter table public.pedidos_loja drop constraint pedidos_loja_status_check;
alter table public.pedidos_loja add constraint pedidos_loja_status_check check (status in ('novo','aguardando_pagamento','pago','preparando','pronto','saiu_entrega','finalizado','cancelado'));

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
      'retirada', l.retirada, 'entrega', l.entrega, 'taxa_entrega', l.taxa_entrega_centavos, 'pedido_minimo', l.pedido_minimo_centavos, 'area_entrega', l.area_entrega,
      'endereco_loja', l.endereco_loja, 'horario', l.horario, 'instagram', l.instagram,
      'tema', jsonb_build_object('cor_principal', l.cor_principal, 'cor_botao', l.cor_botao, 'cor_fundo', l.cor_fundo, 'fonte', l.fonte, 'layout', l.layout, 'estilo_produtos', l.estilo_produtos,
        'texto_cabecalho', l.texto_cabecalho, 'texto_rodape', l.texto_rodape, 'tem_capa', l.capa <> '', 'banners', jsonb_array_length(l.banners))),
    'produtos', prods);
end $$;

create or replace function public.loja_pedido_status(p_id uuid, p_status text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.pedidos_loja; ok boolean;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'erro', 'sem_login'); end if;
  select * into p from public.pedidos_loja where id = p_id and user_id = auth.uid() for update;
  if not found then return jsonb_build_object('ok', false, 'erro', 'nao_encontrado'); end if;
  ok := case p.status
    when 'novo' then p_status in ('aguardando_pagamento','pago','preparando','pronto','finalizado','cancelado') or (p_status = 'saiu_entrega' and p.tipo = 'entrega')
    when 'aguardando_pagamento' then p_status in ('pago','cancelado')
    when 'pago' then p_status in ('preparando','pronto','finalizado','cancelado') or (p_status = 'saiu_entrega' and p.tipo = 'entrega')
    when 'preparando' then p_status in ('pronto','finalizado','cancelado') or (p_status = 'saiu_entrega' and p.tipo = 'entrega')
    when 'pronto' then p_status in ('preparando','finalizado','cancelado') or (p_status = 'saiu_entrega' and p.tipo = 'entrega')
    when 'saiu_entrega' then p_status in ('pronto','finalizado','cancelado')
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

create or replace function public.loja_estoque_pendente() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return '[]'::jsonb; end if;
  perform public.loja_expirar(auth.uid());
  return (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'numero', p.numero, 'acao',
    case when p.status = 'cancelado' then 'devolver' else 'baixar' end, 'itens', p.itens,
    'cliente_nome', p.cliente_nome, 'cliente_telefone', p.cliente_telefone, 'tipo', p.tipo, 'pagamento', p.pagamento, 'endereco', p.endereco,
    'subtotal_centavos', p.subtotal_centavos, 'taxa_entrega_centavos', p.taxa_entrega_centavos, 'total_centavos', p.total_centavos, 'pago_em', p.pago_em, 'criado_em', p.criado_em) order by p.criado_em), '[]'::jsonb)
  from public.pedidos_loja p
  where p.user_id = auth.uid() and (
    (p.pagamento_status = 'pago' and p.status <> 'cancelado' and p.estoque_baixado_em is null)
    or (p.status = 'cancelado' and p.estoque_baixado_em is not null and p.estoque_devolvido_em is null)));
end $$;

create or replace function public.loja_pedido_situacao(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('ok', true, 'numero', p.numero, 'status', p.status, 'pagamento_status', p.pagamento_status, 'total', p.total_centavos, 'pagamento', p.pagamento, 'tipo', p.tipo,
    'expirado', (p.status = 'aguardando_pagamento' and p.pagamento_status = 'pendente' and p.expira_em is not null and p.expira_em < now()) or p.status = 'cancelado')
    from public.pedidos_loja p where p.id = p_id), jsonb_build_object('ok', false, 'erro', 'nao_encontrado'))
$$;


-- imagens da loja (capa e banners): leitura pública só de loja ativa e com acesso em dia
create or replace function public.loja_midia(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare l public.lojas;
begin
  l := public.loja_do_slug(p_slug);
  if l.user_id is null then return jsonb_build_object('ok', false, 'erro', 'nao_encontrada'); end if;
  return jsonb_build_object('ok', true, 'capa', l.capa, 'banners', l.banners);
end $$;
revoke all on function public.loja_midia(text) from public;
grant execute on function public.loja_midia(text) to anon, authenticated;

revoke all on function public.loja_banners_ok(jsonb) from public;
grant execute on function public.loja_banners_ok(jsonb) to authenticated;
revoke all on function public.loja_publica(text) from public;
grant execute on function public.loja_publica(text) to anon, authenticated;
revoke all on function public.loja_pedido_situacao(uuid) from public;
grant execute on function public.loja_pedido_situacao(uuid) to anon, authenticated;
revoke all on function public.loja_pedido_status(uuid, text) from public, anon;
grant execute on function public.loja_pedido_status(uuid, text) to authenticated;
revoke all on function public.loja_estoque_pendente() from public, anon;
grant execute on function public.loja_estoque_pendente() to authenticated;
