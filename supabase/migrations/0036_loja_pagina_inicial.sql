-- LOJA ONLINE — 0036: "Personalizar loja" estilo organizado: página inicial por seções (ligar/desligar/reordenar), cards dos produtos,
-- cabeçalho e rodapé (claro / cor da marca / escuro), cor da faixa promocional e "vantagens". Tudo em UMA coluna `pagina` (jsonb), conferida pelo banco.
-- loja_publica passa a devolver tema.pagina e `destaques` (ids de novidades e de mais vendidos). Só acrescenta: nada existente é removido.
-- A coluna `pagina` fica de fora de qualquer grant novo: a tabela lojas já é do dono (RLS) e a função loja_publica já é a leitura pública.

create or replace function public.loja_pagina_ok(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'object' and octet_length(p::text) <= 3000
    and not exists (select 1 from jsonb_object_keys(p) k where k not in ('modo', 'secoes', 'vantagens', 'cards', 'cabecalho', 'rodape', 'faixa_cor'))
    and (not (p ? 'modo') or p->>'modo' in ('todos', 'personalizada'))
    and (not (p ? 'cabecalho') or p->>'cabecalho' in ('claro', 'marca', 'escuro'))
    and (not (p ? 'rodape') or p->>'rodape' in ('claro', 'marca', 'escuro'))
    and (not (p ? 'faixa_cor') or p->>'faixa_cor' ~ '^#[0-9A-Fa-f]{6}$')
    and (not (p ? 'secoes') or (jsonb_typeof(p->'secoes') = 'array' and jsonb_array_length(p->'secoes') <= 8 and not exists (
      select 1 from jsonb_array_elements(p->'secoes') e
      where jsonb_typeof(e) <> 'object' or exists (select 1 from jsonb_object_keys(e) k where k not in ('id', 'ativo'))
         or e->>'id' is null or e->>'id' not in ('categorias', 'vantagens', 'novidades', 'mais_vendidos', 'produtos')
         or jsonb_typeof(e->'ativo') is distinct from 'boolean')))
    and (not (p ? 'vantagens') or (jsonb_typeof(p->'vantagens') = 'array' and jsonb_array_length(p->'vantagens') <= 4 and not exists (
      select 1 from jsonb_array_elements(p->'vantagens') e
      where jsonb_typeof(e) <> 'object' or exists (select 1 from jsonb_object_keys(e) k where k not in ('titulo', 'texto'))
         or jsonb_typeof(e->'titulo') is distinct from 'string' or char_length(e->>'titulo') > 40
         or (e ? 'texto' and (jsonb_typeof(e->'texto') <> 'string' or char_length(e->>'texto') > 80)))))
    and (not (p ? 'cards') or (jsonb_typeof(p->'cards') = 'object' and not exists (select 1 from jsonb_object_keys(p->'cards') k where k not in ('formato', 'ajuste', 'cantos'))
      and (not (p->'cards' ? 'formato') or p->'cards'->>'formato' in ('quadrado', 'vertical'))
      and (not (p->'cards' ? 'ajuste') or p->'cards'->>'ajuste' in ('recortar', 'inteira'))
      and (not (p->'cards' ? 'cantos') or p->'cards'->>'cantos' in ('arredondados', 'retos'))))
$$;

alter table public.lojas add column if not exists pagina jsonb not null default '{}'::jsonb;
do $c$ begin
  if not exists (select 1 from pg_constraint where conname = 'lojas_pagina_ok' and conrelid = 'public.lojas'::regclass) then
    alter table public.lojas add constraint lojas_pagina_ok check (public.loja_pagina_ok(pagina));
  end if;
end $c$;

create or replace function public.loja_publica(p_slug text) returns jsonb
language plpgsql stable security definer set search_path = '' as $function$
declare l public.lojas; cfg jsonb; prods jsonb; v_nov jsonb; v_top jsonb; pix jsonb := null; rs jsonb; v_pags text[]; v_online boolean;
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
  -- 0036: Novidades (últimos cadastrados) e Mais vendidos (mais unidades vendidas) para a página inicial por seções. Só ids de produtos que já aparecem na loja.
  select coalesce(jsonb_agg(t.id), '[]'::jsonb) into v_nov from (
    select pr.id from public.produtos pr
    where pr.user_id = l.user_id and coalesce(pr.dados->>'lojaOculto', '') <> 'true' and coalesce(public.loja_num(pr.dados->>'valorVenda'), 0) > 0 and btrim(coalesce(pr.dados->>'nome', '')) <> ''
    order by pr.criado_em desc nulls last, pr.id limit 8) t;
  select coalesce(jsonb_agg(t.id), '[]'::jsonb) into v_top from (
    select pr.id from public.produtos pr
    join (select v.produto_id, sum(coalesce(public.loja_num(v.dados->>'quantidade'), 0)) q from public.vendas v where v.user_id = l.user_id and v.produto_id is not null group by 1) s on s.produto_id = pr.id
    where pr.user_id = l.user_id and s.q > 0 and coalesce(pr.dados->>'lojaOculto', '') <> 'true' and coalesce(public.loja_num(pr.dados->>'valorVenda'), 0) > 0 and btrim(coalesce(pr.dados->>'nome', '')) <> ''
    order by s.q desc, pr.id limit 8) t;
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
        'texto_cabecalho', l.texto_cabecalho, 'texto_rodape', l.texto_rodape, 'tem_capa', l.capa <> '', 'banners', jsonb_array_length(l.banners), 'pagina', l.pagina)),
    'produtos', prods, 'destaques', jsonb_build_object('novidades', v_nov, 'mais_vendidos', v_top));
end $function$;
