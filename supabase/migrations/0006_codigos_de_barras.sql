-- INOVA — códigos de barras e etiquetas (migração 0006).
-- NÃO cria tabela nova e NÃO apaga nada: só acrescenta colunas GERADAS (calculadas do `dados` jsonb, como `nome`/`codigo` já eram),
-- restrições e índices nas tabelas que já existem (produtos, movimentos_estoque, vendas). O RLS por conta (user_id = auth.uid()) continua valendo:
-- as colunas novas ficam nas mesmas linhas, então uma empresa nunca enxerga o código de outra. Pode ser rodada de novo sem efeito (idempotente).
--
--   produtos.barcode        ← dados.barcode        código lido pelo leitor / impresso na etiqueta (de fábrica ou interno)
--   produtos.barcode_type   ← dados.barcodeTipo    EAN13 | EAN8 | UPCA | CODE128
--   produtos.internal_code  ← dados.codigoInterno  preenchido só quando o INOVA gerou o código (Code 128, "INV" + 8 dígitos)
--   produtos.label_enabled  ← dados.etiqueta       true = etiqueta habilitada
--   movimentos_estoque / vendas: produto_id, operacao_id (+ tipo, origem) ← dados.produtoId / operacaoId / tipo / origem
--
-- Por que NÃO há chave estrangeira de movimentos_estoque/vendas para produtos: o histórico deve sobreviver à exclusão do produto, e o app
-- grava offline (a linha do movimento pode chegar antes da do produto). O vínculo é por produto_id (indexado) e, por empresa, pelo user_id.

alter table public.produtos
  add column if not exists barcode text generated always as (nullif(btrim(dados ->> 'barcode'), '')) stored,
  add column if not exists barcode_type text generated always as (nullif(btrim(dados ->> 'barcodeTipo'), '')) stored,
  add column if not exists internal_code text generated always as (nullif(btrim(dados ->> 'codigoInterno'), '')) stored,
  add column if not exists label_enabled boolean generated always as (coalesce(dados ->> 'etiqueta', '') = 'true') stored;

alter table public.movimentos_estoque
  add column if not exists produto_id text generated always as (nullif(dados ->> 'produtoId', '')) stored,
  add column if not exists tipo text generated always as (nullif(dados ->> 'tipo', '')) stored,
  add column if not exists origem text generated always as (nullif(dados ->> 'origem', '')) stored,
  add column if not exists operacao_id text generated always as (nullif(dados ->> 'operacaoId', '')) stored;

alter table public.vendas
  add column if not exists produto_id text generated always as (nullif(dados ->> 'produtoId', '')) stored,
  add column if not exists operacao_id text generated always as (nullif(dados ->> 'operacaoId', '')) stored;

-- Restrições (validam o dado antes de gravar; a violação volta como erro 23514/23505 e o app mostra o aviso).
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'produtos_barcode_formato_chk') then
    alter table public.produtos add constraint produtos_barcode_formato_chk check (barcode is null or barcode ~ '^[!-~]{1,64}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'produtos_barcode_tipo_chk') then
    alter table public.produtos add constraint produtos_barcode_tipo_chk check (barcode_type is null or barcode_type in ('EAN13', 'EAN8', 'UPCA', 'CODE128'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'produtos_barcode_com_tipo_chk') then
    alter table public.produtos add constraint produtos_barcode_com_tipo_chk check ((barcode is null) = (barcode_type is null));
  end if;
  -- código interno: formato do INOVA, igual ao barcode e Code 128. "INV" + 8 dígitos nunca é um GTIN (tem letras), então não imita código oficial.
  if not exists (select 1 from pg_constraint where conname = 'produtos_codigo_interno_chk') then
    alter table public.produtos add constraint produtos_codigo_interno_chk check (internal_code is null or (internal_code ~ '^INV[0-9]{8}$' and barcode = internal_code and barcode_type = 'CODE128'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'movimentos_estoque_tipo_chk') then
    alter table public.movimentos_estoque add constraint movimentos_estoque_tipo_chk check (tipo is null or tipo in ('entrada', 'saida', 'ajuste'));
  end if;
end $$;

-- Sem duplicidade POR EMPRESA (o user_id entra no índice, então empresas diferentes podem ter o mesmo código sem conflito).
-- Maiúsculas não diferenciam, e UPC-A (12 dígitos) é o mesmo código que o EAN-13 com um 0 na frente.
create unique index if not exists produtos_barcode_unico_idx on public.produtos
  (user_id, (case when barcode ~ '^[0-9]{12}$' then '0' || barcode else upper(barcode) end)) where barcode is not null;
create unique index if not exists produtos_internal_code_unico_idx on public.produtos (user_id, internal_code) where internal_code is not null;
-- Idempotência: uma operação (entrada/venda) só pode gravar uma vez por produto, mesmo que o aparelho reenvie.
create unique index if not exists movimentos_estoque_operacao_unica_idx on public.movimentos_estoque (user_id, operacao_id, produto_id, tipo) where operacao_id is not null;
create unique index if not exists vendas_operacao_unica_idx on public.vendas (user_id, operacao_id, produto_id) where operacao_id is not null;

-- Busca rápida
create index if not exists produtos_user_barcode_idx on public.produtos (user_id, barcode) where barcode is not null;
create index if not exists produtos_user_codigo_idx on public.produtos (user_id, codigo) where codigo is not null;
create index if not exists produtos_user_etiqueta_idx on public.produtos (user_id) where label_enabled;
create index if not exists movimentos_estoque_user_produto_idx on public.movimentos_estoque (user_id, produto_id, criado_em);
create index if not exists vendas_user_produto_idx on public.vendas (user_id, produto_id);
