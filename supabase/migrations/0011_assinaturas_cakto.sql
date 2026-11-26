-- 0011: ASSINATURAS MENSAIS (Cakto) + liberação automática + teste grátis 1x por pessoa + painel "Clientes e Assinaturas".
-- Só ADICIONA (colunas, tabelas, funções). Não apaga nem altera dados existentes. Pode rodar de novo (idempotente).
--
-- Regra de ouro: o acesso do cliente continua sendo decidido por perfis.assinante_ate / perfis.plano / teste_ate
-- (a política RESTRITIVA "inova_acesso_exigido" da 0005 não muda). A diferença: quem escreve em assinante_ate/plano agora é
-- SÓ o backend (Edge Function do webhook da Cakto, via cakto_aplicar), depois de validar a assinatura do webhook.
-- O app (frontend) não tem permissão de escrita nessas colunas nem nas tabelas novas.
--
-- ATENÇÃO (futuras migrations): não rode de novo o laço da 0005 que cria "inova_acesso_exigido" em TODAS as tabelas:
-- as tabelas novas desta migration precisam continuar legíveis por quem está sem acesso (para ver "Meu plano" e pagar).

-- =====================================================================================================
-- 1) perfis: telefone, origem do cadastro e "teste permitido"
-- =====================================================================================================
alter table public.perfis
  add column if not exists telefone text,
  add column if not exists origem text,
  add column if not exists teste_permitido boolean not null default true;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'perfis_origem_valida') then
    alter table public.perfis add constraint perfis_origem_valida check (origem is null or origem in ('site', 'whatsapp', 'outro'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'perfis_telefone_valido') then
    alter table public.perfis add constraint perfis_telefone_valido check (telefone is null or telefone ~ '^[0-9]{8,15}$');
  end if;
end $$;
-- (o app continua escrevendo só nome, e-mail e dados: as colunas novas NÃO entram no grant da 0005)

-- Cadastro novo: copia telefone e origem do cadastro (validados aqui, no banco) para o perfil.
create or replace function public.inova_novo_usuario() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_origem text; v_tel text;
begin
  v_origem := lower(btrim(coalesce(new.raw_user_meta_data ->> 'origem', '')));
  v_origem := case when v_origem in ('site', 'whatsapp') then v_origem when v_origem = '' then null else 'outro' end;
  v_tel := regexp_replace(coalesce(new.raw_user_meta_data ->> 'telefone', ''), '\D', '', 'g');
  if length(v_tel) < 8 or length(v_tel) > 15 then v_tel := null; end if;
  insert into public.perfis (user_id, nome, email, telefone, origem)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nome', ''), new.email, v_tel, v_origem)
  on conflict (user_id) do nothing;
  return new;
end $$;
revoke all on function public.inova_novo_usuario() from public, anon, authenticated;

-- =====================================================================================================
-- 2) Administrador (quem enxerga "Clientes e Assinaturas"). Só o banco escreve aqui.
-- =====================================================================================================
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  criado_em timestamptz not null default now()
);
alter table public.admins enable row level security;
revoke all on public.admins from public, anon, authenticated;

create or replace function public.inova_sou_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a where a.user_id = (select auth.uid()))
$$;
revoke all on function public.inova_sou_admin() from public, anon;
grant execute on function public.inova_sou_admin() to authenticated;

-- =====================================================================================================
-- 3) Configuração (1 linha) e planos (qual oferta da Cakto = qual plano)
-- =====================================================================================================
create table if not exists public.assinatura_config (
  id boolean primary key default true check (id),
  dias_tolerancia integer not null default 3 check (dias_tolerancia between 0 and 60),         -- dias de acesso depois de uma cobrança recusada
  folga_renovacao_horas integer not null default 24 check (folga_renovacao_horas between 0 and 240), -- folga para o aviso de renovação chegar
  teste_habilitado boolean not null default true,
  teste_dias integer not null default 7 check (teste_dias between 1 and 60),
  limitar_plano_inicial boolean not null default true,   -- true = plano Inicial só abre os módulos do plano (ver planoRecursos.js)
  atualizado_em timestamptz not null default now()
);
insert into public.assinatura_config (id) values (true) on conflict (id) do nothing;
alter table public.assinatura_config enable row level security;
revoke all on public.assinatura_config from public, anon, authenticated;

create table if not exists public.assinatura_planos (
  plano text primary key check (plano in ('inicial', 'avancado')),
  nome text not null,
  valor_centavos integer not null check (valor_centavos > 0),
  ordem integer not null default 1,
  ativo boolean not null default true,
  checkout_url text not null default '',
  ofertas text[] not null default '{}',    -- códigos da oferta na Cakto (o final do link de pagamento / offer.id do webhook)
  produtos text[] not null default '{}',   -- ids do produto na Cakto (opcional: segunda forma de reconhecer o plano)
  atualizado_em timestamptz not null default now()
);
-- Valores que já existiam no app (TelaAcesso): Inicial R$ 89,90 e Avançado R$ 175,00, links de pagamento já criados.
insert into public.assinatura_planos (plano, nome, valor_centavos, ordem, checkout_url, ofertas) values
  ('inicial', 'Inicial', 8990, 1, 'https://pay.cakto.com.br/wizg3pv_1323520', array['wizg3pv_1323520']),
  ('avancado', 'Avançado', 17500, 2, 'https://pay.cakto.com.br/39gcapd', array['39gcapd'])
on conflict (plano) do nothing;
alter table public.assinatura_planos enable row level security;
revoke all on public.assinatura_planos from public, anon, authenticated;
grant select (plano, nome, valor_centavos, ordem, ativo) on public.assinatura_planos to authenticated;
drop policy if exists planos_leitura on public.assinatura_planos;
create policy planos_leitura on public.assinatura_planos for select to authenticated using (true);

-- =====================================================================================================
-- 4) Assinaturas, pagamentos, eventos recebidos, checkouts, cancelamentos, testes usados
-- =====================================================================================================
create table if not exists public.assinaturas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  plano text not null check (plano in ('inicial', 'avancado')),
  status text not null check (status in ('ativa', 'em_atraso', 'cancelada', 'pausada', 'reembolsada', 'contestada', 'encerrada')),
  valor_centavos integer,
  cakto_assinatura_id text,
  cakto_pedido_id text,            -- 1º pedido (compra inicial)
  cakto_ultimo_pedido_id text,     -- pedido da última cobrança aprovada
  cakto_oferta_id text,
  cakto_produto_id text,
  origem text check (origem is null or origem in ('site', 'whatsapp', 'outro')),
  contratada_em timestamptz,
  ultima_cobranca_em timestamptz,
  proxima_renovacao timestamptz,
  acesso_ate timestamptz,          -- fim do período JÁ PAGO
  atraso_desde timestamptz,
  cancelada_em timestamptz,
  encerrada_em timestamptz,
  motivo_encerramento text,
  ultimo_evento text,
  ultimo_evento_em timestamptz,
  versao integer not null default 1,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index if not exists assinaturas_cakto_id_uq on public.assinaturas (cakto_assinatura_id) where cakto_assinatura_id is not null;
create unique index if not exists assinaturas_cakto_pedido_uq on public.assinaturas (cakto_pedido_id) where cakto_pedido_id is not null;
create index if not exists assinaturas_user_idx on public.assinaturas (user_id, atualizado_em desc);
alter table public.assinaturas enable row level security;
revoke all on public.assinaturas from public, anon, authenticated;
grant select on public.assinaturas to authenticated;
drop policy if exists assinaturas_select_proprio on public.assinaturas;
create policy assinaturas_select_proprio on public.assinaturas for select to authenticated using (user_id = (select auth.uid()));

create table if not exists public.assinatura_pagamentos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  assinatura_id uuid references public.assinaturas (id) on delete set null,
  evento_chave text not null,
  cakto_pedido_id text,
  tipo_evento text,
  status text not null check (status in ('pago', 'recusado', 'pendente', 'reembolsado', 'contestado')),
  valor_centavos integer,
  metodo text,
  plano text,
  em timestamptz not null default now()
);
create unique index if not exists pagamentos_evento_uq on public.assinatura_pagamentos (evento_chave);
-- um mesmo pedido só pode estar "pago" uma vez (impede estender o acesso duas vezes pelo mesmo pagamento)
create unique index if not exists pagamentos_pedido_pago_uq on public.assinatura_pagamentos (cakto_pedido_id) where status = 'pago' and cakto_pedido_id is not null;
create index if not exists pagamentos_user_idx on public.assinatura_pagamentos (user_id, em desc);
alter table public.assinatura_pagamentos enable row level security;
revoke all on public.assinatura_pagamentos from public, anon, authenticated;
grant select on public.assinatura_pagamentos to authenticated;
drop policy if exists pagamentos_select_proprio on public.assinatura_pagamentos;
create policy pagamentos_select_proprio on public.assinatura_pagamentos for select to authenticated using (user_id = (select auth.uid()));

create table if not exists public.cakto_eventos (
  chave text primary key,                   -- idempotência: o mesmo evento reenviado cai aqui e é ignorado
  tipo text not null,
  user_id uuid references auth.users (id) on delete set null,
  ev jsonb,                                  -- evento normalizado (SEM o secret e SEM dados de cartão)
  resultado text,                            -- aplicado | registrado | ignorado | duplicado | vinculo_pendente | oferta_desconhecida | erro
  motivo text,
  alertas text[] not null default '{}',
  alerta_resolvido boolean not null default false,
  erro text,
  tentativas integer not null default 1,
  recebido_em timestamptz not null default now(),
  processado_em timestamptz
);
create index if not exists cakto_eventos_user_idx on public.cakto_eventos (user_id, recebido_em desc);
create index if not exists cakto_eventos_pend_idx on public.cakto_eventos (recebido_em desc) where resultado in ('erro', 'vinculo_pendente', 'oferta_desconhecida');
alter table public.cakto_eventos enable row level security;
revoke all on public.cakto_eventos from public, anon, authenticated;

create table if not exists public.checkouts (
  token text primary key,                    -- referência aleatória que vai no link de pagamento (sck/callback) e volta no webhook
  user_id uuid not null references auth.users (id) on delete cascade,
  plano text not null check (plano in ('inicial', 'avancado')),
  origem text,
  status text not null default 'iniciado' check (status in ('iniciado', 'aguardando_pagamento', 'usado')),
  pedido_id text,
  criado_em timestamptz not null default now(),
  usado_em timestamptz
);
create index if not exists checkouts_user_idx on public.checkouts (user_id, criado_em desc);
alter table public.checkouts enable row level security;
revoke all on public.checkouts from public, anon, authenticated;

create table if not exists public.cancelamentos_solicitados (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  assinatura_id uuid references public.assinaturas (id) on delete set null,
  status text not null default 'pendente' check (status in ('pendente', 'enviado', 'erro')),
  detalhe text,
  criado_em timestamptz not null default now()
);
create index if not exists cancelamentos_user_idx on public.cancelamentos_solicitados (user_id, criado_em desc);
alter table public.cancelamentos_solicitados enable row level security;
revoke all on public.cancelamentos_solicitados from public, anon, authenticated;

-- Teste grátis 1x por pessoa: guarda a "impressão" (e-mail normalizado e telefone). NÃO some se a conta for apagada.
create table if not exists public.testes_gratis (
  chave text primary key,
  user_id uuid,
  criado_em timestamptz not null default now()
);
alter table public.testes_gratis enable row level security;
revoke all on public.testes_gratis from public, anon, authenticated;

-- =====================================================================================================
-- 5) Teste grátis: 1x por conta E por pessoa (e-mail normalizado / telefone), prazo vindo da configuração
-- =====================================================================================================
create or replace function public.inova_chave_email(p text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p is null or position('@' in p) = 0 then null
    when split_part(lower(btrim(p)), '@', 2) in ('gmail.com', 'googlemail.com')
      then replace(split_part(split_part(lower(btrim(p)), '@', 1), '+', 1), '.', '') || '@gmail.com'
    else split_part(split_part(lower(btrim(p)), '@', 1), '+', 1) || '@' || split_part(lower(btrim(p)), '@', 2)
  end
$$;
create or replace function public.inova_chave_telefone(p text) returns text
language sql immutable set search_path = '' as $$
  select case when length(regexp_replace(coalesce(p, ''), '\D', '', 'g')) >= 10 then right(regexp_replace(p, '\D', '', 'g'), 10) end
$$;
revoke all on function public.inova_chave_email(text) from public, anon, authenticated;
revoke all on function public.inova_chave_telefone(text) from public, anon, authenticated;

-- Quem já fez teste antes desta migration entra na lista (para não repetir).
insert into public.testes_gratis (chave, user_id)
select 'e:' || public.inova_chave_email(u.email), p.user_id
  from public.perfis p join auth.users u on u.id = p.user_id
 where p.teste_inicio is not null and public.inova_chave_email(u.email) is not null
on conflict (chave) do nothing;
insert into public.testes_gratis (chave, user_id)
select 't:' || public.inova_chave_telefone(p.telefone), p.user_id
  from public.perfis p where p.teste_inicio is not null and public.inova_chave_telefone(p.telefone) is not null
on conflict (chave) do nothing;

-- Situação de acesso (mesmo formato da 0005 + campos novos que o app usa para escolher a tela certa).
create or replace function public.inova_meu_acesso() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select (case
      when p.assinante_ate > now() then jsonb_build_object('estado', 'assinante', 'liberado', true, 'ate', p.assinante_ate, 'plano', p.plano)
      when p.teste_ate > now() then jsonb_build_object('estado', 'teste', 'liberado', true, 'ate', p.teste_ate)
      when p.teste_inicio is not null or p.assinante_ate is not null then jsonb_build_object('estado', 'expirado', 'liberado', false, 'ate', greatest(p.teste_ate, p.assinante_ate))
      else jsonb_build_object('estado', 'sem_teste', 'liberado', false)
    end) || jsonb_build_object(
      'teste_disponivel', (p.teste_inicio is null and p.assinante_ate is null and p.teste_permitido
                           and coalesce((select c.teste_habilitado from public.assinatura_config c limit 1), true)
                           and not exists (select 1 from public.assinaturas s where s.user_id = p.user_id)),
      'status_assinatura', (select s.status from public.assinaturas s where s.user_id = p.user_id order by s.atualizado_em desc limit 1),
      'origem', p.origem)
    from public.perfis p where p.user_id = (select auth.uid())
  ), jsonb_build_object('estado', 'sem_perfil', 'liberado', false)) || jsonb_build_object('agora', now())
$$;

create or replace function public.inova_iniciar_teste() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_rec public.perfis;
  v_cfg public.assinatura_config;
  v_ke text; v_kt text;
begin
  if v_uid is null then raise exception 'nao_autenticado'; end if;
  select * into v_rec from public.perfis where user_id = v_uid for update;
  if not found then return public.inova_meu_acesso(); end if;
  -- já usou o teste, já é/foi assinante: nada muda (chamar de novo não reinicia nem prorroga)
  if v_rec.teste_inicio is not null or v_rec.assinante_ate is not null
     or exists (select 1 from public.assinaturas s where s.user_id = v_uid) then
    return public.inova_meu_acesso();
  end if;
  select * into v_cfg from public.assinatura_config limit 1;
  if not coalesce(v_cfg.teste_habilitado, true) or not v_rec.teste_permitido then
    return public.inova_meu_acesso() || jsonb_build_object('teste_indisponivel', true, 'motivo', 'teste_desabilitado');
  end if;
  v_ke := 'e:' || public.inova_chave_email((select u.email from auth.users u where u.id = v_uid));
  v_kt := case when public.inova_chave_telefone(v_rec.telefone) is not null then 't:' || public.inova_chave_telefone(v_rec.telefone) end;
  if exists (select 1 from public.testes_gratis t where t.chave in (v_ke, coalesce(v_kt, '-')) and t.user_id is distinct from v_uid) then
    return public.inova_meu_acesso() || jsonb_build_object('teste_indisponivel', true, 'motivo', 'teste_ja_utilizado');
  end if;
  insert into public.testes_gratis (chave, user_id) values (v_ke, v_uid) on conflict (chave) do nothing;
  if v_kt is not null then insert into public.testes_gratis (chave, user_id) values (v_kt, v_uid) on conflict (chave) do nothing; end if;
  update public.perfis set teste_inicio = now(), teste_ate = now() + make_interval(days => coalesce(v_cfg.teste_dias, 7)) where user_id = v_uid;
  return public.inova_meu_acesso();
end $$;

revoke all on function public.inova_meu_acesso() from public, anon;
revoke all on function public.inova_iniciar_teste() from public, anon;
grant execute on function public.inova_meu_acesso() to authenticated;
grant execute on function public.inova_iniciar_teste() to authenticated;

-- =====================================================================================================
-- 6) Cliente: iniciar checkout (gera a referência que identifica quem está comprando) e "Meu plano"
-- =====================================================================================================
create or replace function public.inova_iniciar_checkout(p_plano text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_pl public.assinatura_planos;
  v_p public.perfis;
  v_tok text;
begin
  if v_uid is null then raise exception 'nao_autenticado'; end if;
  select * into v_pl from public.assinatura_planos where plano = p_plano and ativo;
  if not found then raise exception 'plano_invalido'; end if;
  if coalesce(btrim(v_pl.checkout_url), '') !~ '^https://' then raise exception 'checkout_nao_configurado'; end if;
  if (select count(*) from public.checkouts c where c.user_id = v_uid and c.criado_em > now() - interval '1 hour') >= 20 then raise exception 'muitas_tentativas'; end if;
  select * into v_p from public.perfis where user_id = v_uid;
  v_tok := replace(gen_random_uuid()::text, '-', '');
  insert into public.checkouts (token, user_id, plano, origem) values (v_tok, v_uid, v_pl.plano, v_p.origem);
  return jsonb_build_object('token', v_tok, 'url', v_pl.checkout_url, 'plano', v_pl.plano, 'nome_plano', v_pl.nome, 'valor_centavos', v_pl.valor_centavos,
    'origem', v_p.origem, 'email', (select u.email from auth.users u where u.id = v_uid), 'nome', v_p.nome, 'telefone', v_p.telefone);
end $$;

create or replace function public.inova_meu_plano() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'acesso', public.inova_meu_acesso(),
    'assinatura', (select to_jsonb(x) from (
        select s.plano, pl.nome, s.status, s.valor_centavos, s.contratada_em, s.ultima_cobranca_em, s.proxima_renovacao, s.acesso_ate, s.cancelada_em, s.atraso_desde
          from public.assinaturas s join public.assinatura_planos pl on pl.plano = s.plano
         where s.user_id = (select auth.uid())
         order by (s.status in ('ativa', 'em_atraso', 'pausada', 'cancelada')) desc, s.acesso_ate desc nulls last, s.atualizado_em desc limit 1) x),
    'pagamentos', (select coalesce(jsonb_agg(to_jsonb(y) order by y.em desc), '[]'::jsonb) from (
        select g.status, g.valor_centavos, g.metodo, g.tipo_evento, g.em, g.plano from public.assinatura_pagamentos g
         where g.user_id = (select auth.uid()) order by g.em desc limit 24) y),
    'teste', (select jsonb_build_object('inicio', p.teste_inicio, 'ate', p.teste_ate) from public.perfis p where p.user_id = (select auth.uid())),
    'planos', (select coalesce(jsonb_agg(jsonb_build_object('plano', l.plano, 'nome', l.nome, 'valor_centavos', l.valor_centavos) order by l.ordem), '[]'::jsonb)
                 from public.assinatura_planos l where l.ativo),
    'cancelamento_solicitado', exists (select 1 from public.cancelamentos_solicitados c where c.user_id = (select auth.uid()) and c.criado_em > now() - interval '45 days'),
    'limitar_plano_inicial', coalesce((select c.limitar_plano_inicial from public.assinatura_config c limit 1), true)
  )
$$;

revoke all on function public.inova_iniciar_checkout(text) from public, anon;
revoke all on function public.inova_meu_plano() from public, anon;
grant execute on function public.inova_iniciar_checkout(text) to authenticated;
grant execute on function public.inova_meu_plano() to authenticated;

-- =====================================================================================================
-- 7) BACKEND: recalcular o acesso e aplicar um evento da Cakto (só service_role = Edge Function)
-- =====================================================================================================
create or replace function public.cakto_recalcular_acesso(p_user uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_cfg public.assinatura_config;
  v_plano text; v_fim timestamptz;
begin
  if not exists (select 1 from public.assinaturas s where s.user_id = p_user) then return; end if;   -- quem nunca teve assinatura Cakto não é tocado (ex.: liberação manual)
  select * into v_cfg from public.assinatura_config limit 1;
  select t.plano, t.fim into v_plano, v_fim from (
    select s.plano,
           case s.status
             when 'ativa' then s.acesso_ate + make_interval(hours => coalesce(v_cfg.folga_renovacao_horas, 24))
             when 'em_atraso' then greatest(s.acesso_ate, coalesce(s.atraso_desde, s.acesso_ate)) + make_interval(days => coalesce(v_cfg.dias_tolerancia, 3))
             when 'cancelada' then s.acesso_ate          -- cancelou: usa até o fim do período que já pagou
             when 'pausada' then s.acesso_ate
             else null                                   -- reembolsada / contestada / encerrada: sem acesso por esta assinatura
           end as fim
      from public.assinaturas s where s.user_id = p_user) t
   where t.fim is not null
   order by t.fim desc, (t.plano = 'avancado') desc limit 1;
  if v_fim is not null then
    update public.perfis set assinante_ate = v_fim, plano = v_plano where user_id = p_user;
  else
    update public.perfis set assinante_ate = least(coalesce(assinante_ate, now()), now()) where user_id = p_user;
  end if;
end $$;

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
        origem, contratada_em, ultima_cobranca_em, proxima_renovacao, acesso_ate, atraso_desde, cancelada_em, encerrada_em, motivo_encerramento, ultimo_evento, ultimo_evento_em)
      values (v_user, v_r.plano, v_r.status, v_r.valor_centavos, v_r.cakto_assinatura_id, v_r.cakto_pedido_id, v_r.cakto_ultimo_pedido_id, v_r.cakto_oferta_id, v_r.cakto_produto_id,
        v_r.origem, v_r.contratada_em, v_r.ultima_cobranca_em, v_r.proxima_renovacao, v_r.acesso_ate, v_r.atraso_desde, v_r.cancelada_em, v_r.encerrada_em, v_r.motivo_encerramento, p_evento ->> 'tipo', now())
      returning id into v_id;
    else
      v_ver := (v_sub ->> 'versao')::integer;
      update public.assinaturas a set
        plano = case when v_c ? 'plano' then v_r.plano else a.plano end,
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

revoke all on function public.cakto_recalcular_acesso(uuid) from public, anon, authenticated;
revoke all on function public.cakto_aplicar(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.cakto_recalcular_acesso(uuid) to service_role;
grant execute on function public.cakto_aplicar(jsonb, jsonb) to service_role;

-- =====================================================================================================
-- 8) PAINEL ADMIN "Clientes e Assinaturas" (todas conferem inova_sou_admin() dentro da função)
-- =====================================================================================================
create or replace function public._inova_clientes_base() returns table (
  user_id uuid, nome text, email text, telefone text, origem text, criado_em timestamptz,
  teste_inicio timestamptz, teste_ate timestamptz, assinante_ate timestamptz, plano_acesso text, teste_permitido boolean,
  plano text, status text, valor_centavos integer, proxima_renovacao timestamptz, contratada_em timestamptz, acesso_ate timestamptz,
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
           coalesce(s.plano, p.plano) as plano, s.status, s.valor_centavos, s.proxima_renovacao, s.contratada_em, s.acesso_ate,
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
    'plano_avancado', count(*) filter (where vigente and plano_acesso = 'avancado' and situacao in ('ativa', 'em_atraso', 'pausada', 'cancelada')),
    'atrasadas', count(*) filter (where situacao = 'em_atraso'),
    'canceladas', count(*) filter (where situacao = 'cancelada'),
    'reembolsadas', count(*) filter (where situacao = 'reembolsada'),
    'contestadas', count(*) filter (where situacao = 'contestada'),
    'mrr_centavos', coalesce(sum(valor_centavos) filter (where situacao = 'ativa'), 0),
    'mrr_em_risco_centavos', coalesce(sum(valor_centavos) filter (where situacao = 'em_atraso'), 0),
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

create or replace function public.admin_clientes_lista(p_busca text default null, p_plano text default null, p_situacao text default null,
  p_desde timestamptz default null, p_ate timestamptz default null, p_limite integer default 50, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_busca text := nullif(btrim(coalesce(p_busca, '')), ''); v_dig text; v_total integer; v_itens jsonb;
begin
  if not public.inova_sou_admin() then raise exception 'sem_permissao'; end if;
  v_dig := nullif(regexp_replace(coalesce(v_busca, ''), '\D', '', 'g'), '');
  p_limite := least(greatest(coalesce(p_limite, 50), 1), 200);
  p_offset := greatest(coalesce(p_offset, 0), 0);
  select count(*) into v_total from public._inova_clientes_base() b
   where (v_busca is null or b.nome ilike '%' || v_busca || '%' or b.email ilike '%' || v_busca || '%' or (v_dig is not null and b.telefone like '%' || v_dig || '%'))
     and (p_plano is null or p_plano = '' or b.plano = p_plano)
     and (p_situacao is null or p_situacao = '' or b.situacao = p_situacao)
     and (p_desde is null or b.criado_em >= p_desde) and (p_ate is null or b.criado_em <= p_ate);
  select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) into v_itens from (
    select b.user_id, b.nome, b.email, b.telefone, b.origem, b.criado_em, b.situacao, b.plano, b.valor_centavos, b.teste_inicio, b.teste_ate, b.assinante_ate,
           b.proxima_renovacao, b.contratada_em, b.status as status_assinatura, b.teste_permitido
      from public._inova_clientes_base() b
     where (v_busca is null or b.nome ilike '%' || v_busca || '%' or b.email ilike '%' || v_busca || '%' or (v_dig is not null and b.telefone like '%' || v_dig || '%'))
       and (p_plano is null or p_plano = '' or b.plano = p_plano)
       and (p_situacao is null or p_situacao = '' or b.situacao = p_situacao)
       and (p_desde is null or b.criado_em >= p_desde) and (p_ate is null or b.criado_em <= p_ate)
     order by b.criado_em desc limit p_limite offset p_offset) t;
  return jsonb_build_object('total', v_total, 'itens', v_itens);
end $$;

create or replace function public.admin_cliente_historico(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.inova_sou_admin() then raise exception 'sem_permissao'; end if;
  return jsonb_build_object(
    'cliente', (select to_jsonb(b) from public._inova_clientes_base() b where b.user_id = p_user),
    'assinaturas', (select coalesce(jsonb_agg(to_jsonb(s) order by s.criado_em desc), '[]'::jsonb) from public.assinaturas s where s.user_id = p_user),
    'pagamentos', (select coalesce(jsonb_agg(to_jsonb(g) order by g.em desc), '[]'::jsonb) from public.assinatura_pagamentos g where g.user_id = p_user),
    'eventos', (select coalesce(jsonb_agg(jsonb_build_object('chave', e.chave, 'tipo', e.tipo, 'resultado', e.resultado, 'motivo', e.motivo, 'alertas', e.alertas, 'em', e.recebido_em) order by e.recebido_em desc), '[]'::jsonb)
                  from (select * from public.cakto_eventos x where x.user_id = p_user order by x.recebido_em desc limit 100) e),
    'checkouts', (select coalesce(jsonb_agg(jsonb_build_object('plano', c.plano, 'origem', c.origem, 'status', c.status, 'em', c.criado_em) order by c.criado_em desc), '[]'::jsonb)
                   from (select * from public.checkouts x where x.user_id = p_user order by x.criado_em desc limit 20) c),
    'cancelamentos', (select coalesce(jsonb_agg(jsonb_build_object('status', c.status, 'em', c.criado_em) order by c.criado_em desc), '[]'::jsonb) from public.cancelamentos_solicitados c where c.user_id = p_user));
end $$;

create or replace function public.admin_alertas() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.inova_sou_admin() then raise exception 'sem_permissao'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('chave', e.chave, 'tipo', e.tipo, 'resultado', e.resultado, 'motivo', e.motivo, 'alertas', e.alertas, 'erro', e.erro,
           'em', e.recebido_em, 'user_id', e.user_id, 'email', e.ev ->> 'email', 'nome', e.ev ->> 'nome', 'oferta', e.ev ->> 'ofertaId', 'produto', e.ev ->> 'produtoId',
           'valor_centavos', e.ev ->> 'valorCentavos', 'assinatura', e.ev ->> 'assinaturaId') order by e.recebido_em desc)
      from (select * from public.cakto_eventos x where (x.resultado in ('erro', 'vinculo_pendente', 'oferta_desconhecida') or cardinality(x.alertas) > 0) and not x.alerta_resolvido
             order by x.recebido_em desc limit 100) e), '[]'::jsonb);
end $$;

create or replace function public.admin_resolver_alerta(p_chave text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.inova_sou_admin() then raise exception 'sem_permissao'; end if;
  update public.cakto_eventos set alerta_resolvido = true where chave = p_chave;
end $$;

create or replace function public.admin_planos_config() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.inova_sou_admin() then raise exception 'sem_permissao'; end if;
  return jsonb_build_object(
    'planos', (select coalesce(jsonb_agg(to_jsonb(p) order by p.ordem), '[]'::jsonb) from public.assinatura_planos p),
    'config', (select to_jsonb(c) from public.assinatura_config c limit 1));
end $$;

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

create or replace function public.admin_salvar_config(p_dias_tolerancia integer, p_folga_horas integer, p_teste_habilitado boolean, p_teste_dias integer, p_limitar_inicial boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.inova_sou_admin() then raise exception 'sem_permissao'; end if;
  update public.assinatura_config set dias_tolerancia = p_dias_tolerancia, folga_renovacao_horas = p_folga_horas, teste_habilitado = p_teste_habilitado,
         teste_dias = p_teste_dias, limitar_plano_inicial = p_limitar_inicial, atualizado_em = now() where id;
end $$;

create or replace function public.admin_definir_teste(p_user uuid, p_permitido boolean) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.inova_sou_admin() then raise exception 'sem_permissao'; end if;
  update public.perfis set teste_permitido = coalesce(p_permitido, true) where user_id = p_user;
end $$;

do $$ declare f text; begin
  foreach f in array array[
    'admin_assinaturas_resumo()', 'admin_clientes_lista(text,text,text,timestamptz,timestamptz,integer,integer)', 'admin_cliente_historico(uuid)', 'admin_alertas()',
    'admin_resolver_alerta(text)', 'admin_planos_config()', 'admin_salvar_plano(text,text,text[],text[],boolean)',
    'admin_salvar_config(integer,integer,boolean,integer,boolean)', 'admin_definir_teste(uuid,boolean)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- =====================================================================================================
-- 9) Reconhecer o cliente pelo e-mail da compra — SOMENTE contas com e-mail CONFIRMADO (só service_role)
-- =====================================================================================================
create or replace function public.cakto_usuario_por_email(p_email text) returns uuid
language sql stable security definer set search_path = '' as $$
  select u.id from auth.users u where lower(u.email) = lower(btrim(p_email)) and u.email_confirmed_at is not null limit 1
$$;
revoke all on function public.cakto_usuario_por_email(text) from public, anon, authenticated;
grant execute on function public.cakto_usuario_por_email(text) to service_role;
