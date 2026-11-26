-- =====================================================================================================================
-- 0019 — AUDITORIA DE SEGURANÇA: o que antes dependia só do aparelho passa a ser decidido PELO BANCO.
-- Só ADICIONA proteções (nenhum dado é apagado). Pode ser rodada mais de uma vez. Para desfazer: 0019_desfazer.sql.
--
--  A) Permissões: tabelas criadas depois da 0003 tinham TRUNCATE/TRIGGER/REFERENCES para "authenticated"; função de gatilho aberta ao "anon".
--  B) Trava de acesso (teste vencido / sem assinatura) que faltava em 8 tabelas.
--  C) Plano pago decidido no servidor: telas exclusivas do Médio/Avançado e limites do Inicial/Médio (antes só o app barrava).
--  D) O e-mail do perfil vem SEMPRE da conta de login (não dá para "se passar" por outro e-mail editando o perfil).
--  E) Registro de eventos de segurança (acesso/plano mudou, admin mexeu, teste negado, conta apagada...) + painel do administrador.
--  F) Bloqueio de tentativas de senha por conta ("Password verification hook" do Supabase — ativar no painel; ver SEGURANCA.md).
--  G) Teste grátis: e-mail confirmado, e-mail descartável recusado, "impressão" guardada só como hash (LGPD).
--  H) Excluir a própria conta e os dados (LGPD) e proteção contra enxurrada no formulário público.
-- =====================================================================================================================

-- ---------------------------------------------------------------------------------------------------------------------
-- A) Permissões
-- ---------------------------------------------------------------------------------------------------------------------
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('revoke truncate, trigger, references on public.%I from anon, authenticated, public', t);
  end loop;
end $$;

-- Tabelas e funções futuras já nascem sem TRUNCATE/TRIGGER/REFERENCES e sem acesso do "anon" / "public" (quem precisa pede o grant).
alter default privileges for role postgres in schema public revoke truncate, trigger, references on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke execute on functions from public, anon;

revoke all on function public.inova_tocar() from public, anon, authenticated;   -- é só gatilho: ninguém precisa chamar

-- ---------------------------------------------------------------------------------------------------------------------
-- B) Trava de acesso (mesma regra das outras tabelas: sem teste/assinatura vigente o banco recusa ler e gravar)
-- ---------------------------------------------------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['boletos', 'categorias', 'custos_producao', 'despesas_equipe', 'entradas_caixa', 'orcamentos', 'pedidos_venda', 'retiradas_pessoais'] loop
    if not exists (select 1 from pg_policy where polrelid = ('public.' || t)::regclass and polname = 'inova_acesso_exigido') then
      execute format('create policy inova_acesso_exigido on public.%I as restrictive for all to authenticated using ((select public.inova_acesso_ok())) with check ((select public.inova_acesso_ok()))', t);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------------------------------------------------
-- E) Registro de eventos de segurança (só o banco escreve; só o administrador lê, pelas funções abaixo). Sem senha, sem token, sem dado desnecessário.
-- ---------------------------------------------------------------------------------------------------------------------
create table if not exists public.seguranca_eventos (
  id bigint generated always as identity primary key,
  em timestamptz not null default now(),
  tipo text not null check (char_length(tipo) between 1 and 60),
  gravidade text not null default 'info' check (gravidade in ('info', 'media', 'alta')),
  user_id uuid,
  ator uuid,
  detalhe jsonb not null default '{}'::jsonb check (jsonb_typeof(detalhe) = 'object' and octet_length(detalhe::text) <= 4000)
);
create index if not exists seguranca_eventos_em_idx on public.seguranca_eventos (em desc);
create index if not exists seguranca_eventos_tipo_idx on public.seguranca_eventos (tipo, em desc);
alter table public.seguranca_eventos enable row level security;
revoke all on public.seguranca_eventos from anon, authenticated, public;

-- Quem chama: gatilhos e funções do próprio banco (e a chave de serviço das Edge Functions). Nunca o app.
create or replace function public.inova_registrar_evento(p_tipo text, p_gravidade text, p_user uuid, p_detalhe jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.seguranca_eventos (tipo, gravidade, user_id, ator, detalhe)
  values (left(coalesce(p_tipo, '?'), 60), case when p_gravidade in ('info', 'media', 'alta') then p_gravidade else 'info' end, p_user, (select auth.uid()),
          case when jsonb_typeof(p_detalhe) = 'object' then p_detalhe else '{}'::jsonb end);
  if random() < 0.01 then   -- retenção (LGPD): eventos com mais de 180 dias saem sozinhos
    delete from public.seguranca_eventos where em < now() - interval '180 days';
    delete from public.login_tentativas where em < now() - interval '7 days';
  end if;
end $$;
revoke all on function public.inova_registrar_evento(text, text, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.inova_registrar_evento(text, text, uuid, jsonb) to service_role;

-- ---------------------------------------------------------------------------------------------------------------------
-- F) Tentativas de senha por conta (usado pelo "Password verification hook" do Supabase Auth; ver SEGURANCA.md)
-- ---------------------------------------------------------------------------------------------------------------------
create table if not exists public.login_tentativas (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  em timestamptz not null default now(),
  ok boolean not null
);
create index if not exists login_tentativas_user_idx on public.login_tentativas (user_id, em desc);
alter table public.login_tentativas enable row level security;
revoke all on public.login_tentativas from anon, authenticated, public;

create or replace function public.hook_verificar_senha(event jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := nullif(event ->> 'user_id', '')::uuid; v_ok boolean := coalesce((event ->> 'valid')::boolean, false); v_falhas integer;
begin
  if v_uid is null then return jsonb_build_object('decision', 'continue'); end if;
  select count(*) into v_falhas from public.login_tentativas t where t.user_id = v_uid and not t.ok and t.em > now() - interval '15 minutes';
  if v_falhas >= 5 then
    -- conta travada por 15 minutos: recusa até com a senha certa (e não registra de novo, para o prazo não se renovar sozinho)
    if not exists (select 1 from public.seguranca_eventos e where e.tipo = 'login_bloqueado' and e.user_id = v_uid and e.em > now() - interval '15 minutes') then
      perform public.inova_registrar_evento('login_bloqueado', 'media', v_uid, jsonb_build_object('falhas', v_falhas));
    end if;
    return jsonb_build_object('decision', 'reject', 'message', 'Muitas tentativas de entrada. Aguarde 15 minutos ou use "Esqueci minha senha".');
  end if;
  insert into public.login_tentativas (user_id, ok) values (v_uid, v_ok);
  if v_ok then delete from public.login_tentativas t where t.user_id = v_uid and not t.ok; end if;
  return jsonb_build_object('decision', 'continue');
end $$;
revoke all on function public.hook_verificar_senha(jsonb) from public, anon, authenticated;
grant execute on function public.hook_verificar_senha(jsonb) to supabase_auth_admin;

-- ---------------------------------------------------------------------------------------------------------------------
-- D) O e-mail do perfil é o da conta de login (o app não consegue gravar outro)
-- ---------------------------------------------------------------------------------------------------------------------
create or replace function public.inova_perfil_email_confiavel() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_email text;
begin
  select u.email into v_email from auth.users u where u.id = new.user_id;
  if v_email is not null then
    if new.email is not null and lower(new.email) <> lower(v_email) and (select auth.uid()) is not null then
      perform public.inova_registrar_evento('perfil_email_divergente', 'media', new.user_id, '{}'::jsonb);   -- alguém tentou gravar um e-mail que não é o da conta
    end if;
    new.email := v_email;
  end if;
  return new;
end $$;
revoke all on function public.inova_perfil_email_confiavel() from public, anon, authenticated;
drop trigger if exists inova_perfil_email on public.perfis;
create trigger inova_perfil_email before insert or update on public.perfis for each row execute function public.inova_perfil_email_confiavel();

-- quando a pessoa confirma a troca de e-mail no login, o perfil acompanha
create or replace function public.inova_email_mudou() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.perfis set email = new.email where user_id = new.id and email is distinct from new.email;
  perform public.inova_registrar_evento('email_da_conta_alterado', 'media', new.id, '{}'::jsonb);
  return new;
end $$;
revoke all on function public.inova_email_mudou() from public, anon, authenticated;
drop trigger if exists inova_email_mudou on auth.users;
create trigger inova_email_mudou after update of email on auth.users for each row when (old.email is distinct from new.email) execute function public.inova_email_mudou();

update public.perfis p set email = u.email from auth.users u where u.id = p.user_id and p.email is distinct from u.email;

-- ---------------------------------------------------------------------------------------------------------------------
-- C) Plano pago decidido no servidor
--    inova_plano_limitado(): 'inicial' / 'medio' quando a pessoa é ASSINANTE desses planos e a limitação está ligada; senão NULL (sem restrição:
--    teste grátis, Avançado, administrador desligou a limitação, ou chamada interna do servidor). É a mesma regra de src/planoRecursos.js.
-- ---------------------------------------------------------------------------------------------------------------------
create or replace function public.inova_plano_limitado() returns text
language sql stable security definer set search_path = '' as $$
  select case when p.assinante_ate > now() and p.plano in ('inicial', 'medio')
               and coalesce((select c.limitar_plano_inicial from public.assinatura_config c limit 1), true) then p.plano end
    from public.perfis p where p.user_id = (select auth.uid())
$$;
revoke all on function public.inova_plano_limitado() from public, anon;
grant execute on function public.inova_plano_limitado() to authenticated;

-- Limites por plano (mesmos números de LIMITES_POR_PLANO em src/planoRecursos.js; o teste unit_seguranca confere os dois lados).
create or replace function public.inova_limite_do_plano(p_plano text, p_tipo text) returns integer
language sql immutable set search_path = '' as $$
  select case p_plano
    when 'inicial' then case p_tipo when 'clientes' then 30 when 'produtos' then 20 when 'vendasMes' then 50 end
    when 'medio' then case p_tipo when 'clientes' then 70 when 'produtos' then 35 when 'vendasMes' then 100 end
  end
$$;
revoke all on function public.inova_limite_do_plano(text, text) from public, anon;
grant execute on function public.inova_limite_do_plano(text, text) to authenticated;

-- Tela exclusiva: gatilho com o plano mínimo no argumento ('medio' ou 'avancado'). Só barra GRAVAR (ler e apagar continuam: quem rebaixa o plano não perde nem exporta o que já tem).
-- Erro 23514 = "erro de dado": o app isola esse registro e segue sincronizando o resto (não trava em loop).
create or replace function public.inova_exigir_plano() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_pl text := public.inova_plano_limitado(); v_min text := tg_argv[0];
begin
  if v_pl is null then return new; end if;
  if v_min = 'avancado' or (v_min = 'medio' and v_pl = 'inicial') then
    perform public.inova_registrar_evento('plano_nao_inclui_recurso', 'info', new.user_id, jsonb_build_object('tabela', tg_table_name, 'plano', v_pl));
    raise exception 'plano_nao_inclui_recurso' using errcode = '23514', detail = format('"%s" faz parte do plano %s.', tg_table_name, v_min);
  end if;
  return new;
end $$;
revoke all on function public.inova_exigir_plano() from public, anon, authenticated;

-- Limite de quantidade: só vale para CADASTRO NOVO (atualizar o que já existe nunca é barrado: quem já passou do limite não perde nada).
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
      perform public.inova_registrar_evento('limite_do_plano', 'info', new.user_id, jsonb_build_object('tabela', tg_table_name, 'plano', v_pl, 'limite', v_lim));
      raise exception 'limite_do_plano' using errcode = '23514', detail = format('O plano %s permite até %s registros em "%s".', v_pl, v_lim, tg_table_name);
    end if;
  elsif tg_table_name = 'vendas' then
    v_lim := public.inova_limite_do_plano(v_pl, 'vendasMes');
    v_op := coalesce(nullif(new.dados ->> 'operacaoId', ''), new.id);
    v_mes := substr(coalesce(new.dados ->> 'data', ''), 1, 7);
    if v_mes !~ '^[0-9]{4}-[0-9]{2}$' then v_mes := to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM'); end if;
    -- uma venda (carrinho com vários produtos) conta UMA vez: se a operação já existe neste mês, só entra mais um item
    if exists (select 1 from public.vendas v where v.user_id = new.user_id and substr(coalesce(v.dados ->> 'data', ''), 1, 7) = v_mes and coalesce(nullif(v.dados ->> 'operacaoId', ''), v.id) = v_op) then return new; end if;
    select count(distinct coalesce(nullif(v.dados ->> 'operacaoId', ''), v.id)) into v_n from public.vendas v
     where v.user_id = new.user_id and substr(coalesce(v.dados ->> 'data', ''), 1, 7) = v_mes;
    if v_n >= v_lim then
      perform public.inova_registrar_evento('limite_do_plano', 'info', new.user_id, jsonb_build_object('tabela', 'vendas', 'plano', v_pl, 'limite', v_lim));
      raise exception 'limite_do_plano' using errcode = '23514', detail = format('O plano %s permite até %s vendas por mês.', v_pl, v_lim);
    end if;
    -- contra "voltar a data para outro mês": cadastros feitos nos últimos 31 dias não passam de 2x o limite mensal
    select count(distinct coalesce(nullif(v.dados ->> 'operacaoId', ''), v.id)) into v_n from public.vendas v
     where v.user_id = new.user_id and v.criado_em > now() - interval '31 days';
    if v_n >= v_lim * 2 then
      perform public.inova_registrar_evento('limite_do_plano_data_manipulada', 'media', new.user_id, jsonb_build_object('plano', v_pl, 'limite', v_lim));
      raise exception 'limite_do_plano' using errcode = '23514', detail = format('O plano %s permite até %s vendas por mês.', v_pl, v_lim);
    end if;
  end if;
  return new;
end $$;
revoke all on function public.inova_limite_plano() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['investimentos', 'custos_producao', 'pedidos_tap'] loop
    execute format('drop trigger if exists inova_exigir_plano on public.%I', t);
    execute format('create trigger inova_exigir_plano before insert or update on public.%I for each row execute function public.inova_exigir_plano(%L)', t, 'medio');
  end loop;
  foreach t in array array['fornecedores', 'pedidos', 'precos_compra', 'contas_pagar', 'recebiveis', 'boletos', 'cenarios', 'orcamentos', 'pedidos_venda', 'funcionarios', 'despesas_equipe', 'robo_programacoes', 'robo_envios'] loop
    execute format('drop trigger if exists inova_exigir_plano on public.%I', t);
    execute format('create trigger inova_exigir_plano before insert or update on public.%I for each row execute function public.inova_exigir_plano(%L)', t, 'avancado');
  end loop;
  foreach t in array array['clientes', 'produtos', 'vendas'] loop
    execute format('drop trigger if exists inova_limite_plano on public.%I', t);
    execute format('create trigger inova_limite_plano before insert on public.%I for each row execute function public.inova_limite_plano()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------------------------------------------------
-- E) Gatilhos que registram o que importa
-- ---------------------------------------------------------------------------------------------------------------------
create or replace function public.inova_log_perfil() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.plano is distinct from old.plano or new.assinante_ate is distinct from old.assinante_ate or new.teste_inicio is distinct from old.teste_inicio
     or new.teste_ate is distinct from old.teste_ate or new.teste_permitido is distinct from old.teste_permitido then
    perform public.inova_registrar_evento('acesso_alterado', case when (select auth.uid()) = new.user_id then 'alta' else 'info' end, new.user_id,
      jsonb_build_object('plano_de', old.plano, 'plano_para', new.plano, 'assinante_ate_de', old.assinante_ate, 'assinante_ate_para', new.assinante_ate,
                         'teste_ate_para', new.teste_ate, 'teste_permitido_para', new.teste_permitido));
  end if;
  return new;
end $$;
revoke all on function public.inova_log_perfil() from public, anon, authenticated;
drop trigger if exists inova_log_perfil on public.perfis;
create trigger inova_log_perfil after update on public.perfis for each row execute function public.inova_log_perfil();

create or replace function public.inova_log_assinatura() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_de text;
begin
  if tg_op = 'UPDATE' then
    v_de := old.status;
    if new.status is not distinct from old.status and new.plano is not distinct from old.plano and new.ciclo is not distinct from old.ciclo then return new; end if;
  end if;
  perform public.inova_registrar_evento('assinatura_alterada', 'info', new.user_id,
    jsonb_build_object('operacao', tg_op, 'plano', new.plano, 'ciclo', new.ciclo, 'status_de', v_de, 'status_para', new.status, 'valor_centavos', new.valor_centavos));
  return new;
end $$;
revoke all on function public.inova_log_assinatura() from public, anon, authenticated;
drop trigger if exists inova_log_assinatura on public.assinaturas;
create trigger inova_log_assinatura after insert or update on public.assinaturas for each row execute function public.inova_log_assinatura();

create or replace function public.inova_log_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
  if tg_table_name = 'admins' then v_user := nullif(coalesce(to_jsonb(new), to_jsonb(old)) ->> 'user_id', '')::uuid; end if;
  perform public.inova_registrar_evento(case tg_table_name when 'admins' then 'administrador_alterado' else 'config_assinatura_alterada' end,
    case tg_table_name when 'admins' then 'alta' else 'media' end, v_user, jsonb_build_object('tabela', tg_table_name, 'operacao', tg_op));
  return null;
end $$;
revoke all on function public.inova_log_admin() from public, anon, authenticated;
do $$
declare t text;
begin
  foreach t in array array['admins', 'assinatura_config', 'assinatura_planos', 'assinatura_ciclos'] loop
    execute format('drop trigger if exists inova_log_admin on public.%I', t);
    execute format('create trigger inova_log_admin after insert or update or delete on public.%I for each row execute function public.inova_log_admin()', t);
  end loop;
end $$;

-- Painel do administrador
create or replace function public.admin_seguranca_eventos(p_limite integer default 50, p_tipo text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.inova_sou_admin() then raise exception 'sem_permissao'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'em', e.em, 'tipo', e.tipo, 'gravidade', e.gravidade, 'user_id', e.user_id, 'ator', e.ator, 'detalhe', e.detalhe) order by e.em desc, e.id desc)
                     from (select * from public.seguranca_eventos x where (p_tipo is null or p_tipo = '' or x.tipo = p_tipo) order by x.em desc, x.id desc limit least(greatest(coalesce(p_limite, 50), 1), 200)) e), '[]'::jsonb);
end $$;
revoke all on function public.admin_seguranca_eventos(integer, text) from public, anon;
grant execute on function public.admin_seguranca_eventos(integer, text) to authenticated;

create or replace function public.admin_seguranca_resumo() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_logins24 integer; v_logins7 integer;
begin
  if not public.inova_sou_admin() then raise exception 'sem_permissao'; end if;
  begin
    select count(*) filter (where a.created_at > now() - interval '24 hours'), count(*) into v_logins24, v_logins7
      from auth.audit_log_entries a where a.payload ->> 'action' = 'login' and a.created_at > now() - interval '7 days';
  exception when others then v_logins24 := null; v_logins7 := null; end;   -- sem acesso ao log do Auth: o painel segue sem esse número
  return jsonb_build_object(
    'eventos_24h', (select count(*) from public.seguranca_eventos where em > now() - interval '24 hours'),
    'alta_7d', (select count(*) from public.seguranca_eventos where gravidade = 'alta' and em > now() - interval '7 days'),
    'media_7d', (select count(*) from public.seguranca_eventos where gravidade = 'media' and em > now() - interval '7 days'),
    'logins_bloqueados_7d', (select count(*) from public.seguranca_eventos where tipo = 'login_bloqueado' and em > now() - interval '7 days'),
    'webhooks_recusados_7d', (select count(*) from public.seguranca_eventos where tipo = 'webhook_recusado' and em > now() - interval '7 days'),
    'logins_24h', v_logins24, 'logins_7d', v_logins7,
    'hook_de_senha_ativo', exists (select 1 from public.login_tentativas where em > now() - interval '30 days'),
    'por_tipo', coalesce((select jsonb_object_agg(x.tipo, x.n) from (select tipo, count(*) n from public.seguranca_eventos where em > now() - interval '7 days' group by tipo) x), '{}'::jsonb));
end $$;
revoke all on function public.admin_seguranca_resumo() from public, anon;
grant execute on function public.admin_seguranca_resumo() to authenticated;

-- ---------------------------------------------------------------------------------------------------------------------
-- G) Teste grátis: e-mail confirmado, e-mail descartável recusado, "impressão" só como hash (LGPD)
-- ---------------------------------------------------------------------------------------------------------------------
create table if not exists public.dominios_descartaveis (dominio text primary key check (dominio = lower(dominio) and char_length(dominio) between 3 and 100));
alter table public.dominios_descartaveis enable row level security;
revoke all on public.dominios_descartaveis from anon, authenticated, public;
insert into public.dominios_descartaveis (dominio) values
  ('mailinator.com'), ('guerrillamail.com'), ('guerrillamail.net'), ('sharklasers.com'), ('10minutemail.com'), ('10minutemail.net'), ('tempmail.com'), ('temp-mail.org'),
  ('temp-mail.io'), ('yopmail.com'), ('yopmail.net'), ('trashmail.com'), ('throwawaymail.com'), ('getnada.com'), ('maildrop.cc'), ('dispostable.com'), ('fakeinbox.com'),
  ('mintemail.com'), ('mohmal.com'), ('emailondeck.com'), ('burnermail.io'), ('tempail.com'), ('tempmailo.com'), ('moakt.com'), ('mailnesia.com'), ('spamgourmet.com'),
  ('minutemail.com'), ('inboxkitten.com'), ('luxusmail.org'), ('discard.email'), ('grr.la'), ('mailcatch.com'), ('mytemp.email'), ('tmpmail.org'), ('tmpmail.net'), ('anonaddy.me')
on conflict do nothing;

create or replace function public.inova_chave_hash(p text) returns text
language sql immutable set search_path = '' as $$
  select case when p is null then null else encode(sha256(convert_to('inova-teste-v1:' || p, 'UTF8')), 'hex') end
$$;
revoke all on function public.inova_chave_hash(text) from public, anon, authenticated;

-- as "impressões" que já existiam em texto passam a ser hash (mesma regra: e-mail normalizado / últimos 10 dígitos do telefone)
update public.testes_gratis set chave = left(chave, 2) || public.inova_chave_hash(substr(chave, 3)) where char_length(chave) < 60;

create or replace function public.inova_iniciar_teste() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_rec public.perfis;
  v_cfg public.assinatura_config;
  v_email text; v_conf timestamptz; v_ke text; v_kt text;
begin
  if v_uid is null then raise exception 'nao_autenticado'; end if;
  select * into v_rec from public.perfis where user_id = v_uid for update;
  if not found then return public.inova_meu_acesso(); end if;
  if v_rec.teste_inicio is not null or v_rec.assinante_ate is not null
     or exists (select 1 from public.assinaturas s where s.user_id = v_uid) then
    return public.inova_meu_acesso();
  end if;
  select * into v_cfg from public.assinatura_config limit 1;
  if not coalesce(v_cfg.teste_habilitado, true) or not v_rec.teste_permitido then
    return public.inova_meu_acesso() || jsonb_build_object('teste_indisponivel', true, 'motivo', 'teste_desabilitado');
  end if;
  select u.email, u.email_confirmed_at into v_email, v_conf from auth.users u where u.id = v_uid;
  if v_conf is null then
    perform public.inova_registrar_evento('teste_negado', 'info', v_uid, jsonb_build_object('motivo', 'email_nao_confirmado'));
    return public.inova_meu_acesso() || jsonb_build_object('teste_indisponivel', true, 'motivo', 'email_nao_confirmado');
  end if;
  if exists (select 1 from public.dominios_descartaveis d where d.dominio = split_part(lower(btrim(v_email)), '@', 2)) then
    perform public.inova_registrar_evento('teste_negado', 'media', v_uid, jsonb_build_object('motivo', 'email_descartavel'));
    return public.inova_meu_acesso() || jsonb_build_object('teste_indisponivel', true, 'motivo', 'email_descartavel');
  end if;
  v_ke := 'e:' || public.inova_chave_hash(public.inova_chave_email(v_email));
  v_kt := case when public.inova_chave_telefone(v_rec.telefone) is not null then 't:' || public.inova_chave_hash(public.inova_chave_telefone(v_rec.telefone)) end;
  if exists (select 1 from public.testes_gratis t where t.chave in (v_ke, coalesce(v_kt, '-')) and t.user_id is distinct from v_uid) then
    perform public.inova_registrar_evento('teste_negado', 'media', v_uid, jsonb_build_object('motivo', 'teste_ja_utilizado'));
    return public.inova_meu_acesso() || jsonb_build_object('teste_indisponivel', true, 'motivo', 'teste_ja_utilizado');
  end if;
  insert into public.testes_gratis (chave, user_id) values (v_ke, v_uid) on conflict (chave) do nothing;
  if v_kt is not null then insert into public.testes_gratis (chave, user_id) values (v_kt, v_uid) on conflict (chave) do nothing; end if;
  update public.perfis set teste_inicio = now(), teste_ate = now() + make_interval(days => coalesce(v_cfg.teste_dias, 7)) where user_id = v_uid;
  perform public.inova_registrar_evento('teste_iniciado', 'info', v_uid, '{}'::jsonb);
  return public.inova_meu_acesso();
end $$;
revoke all on function public.inova_iniciar_teste() from public, anon;
grant execute on function public.inova_iniciar_teste() to authenticated;

-- ---------------------------------------------------------------------------------------------------------------------
-- H) Excluir a própria conta e os dados (LGPD, art. 18) + enxurrada no formulário público
-- ---------------------------------------------------------------------------------------------------------------------
create or replace function public.inova_excluir_minha_conta() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'nao_autenticado'; end if;
  if exists (select 1 from public.admins a where a.user_id = v_uid) then return jsonb_build_object('ok', false, 'erro', 'administrador'); end if;
  -- assinatura em andamento: cancela primeiro (senão a cobrança continuaria na Cakto sem conta para usar)
  if exists (select 1 from public.assinaturas s where s.user_id = v_uid and s.status in ('ativa', 'em_atraso', 'pausada')) then
    return jsonb_build_object('ok', false, 'erro', 'assinatura_ativa');
  end if;
  perform public.inova_registrar_evento('conta_excluida', 'info', v_uid, '{}'::jsonb);
  update public.cakto_eventos set ev = ev - 'email' - 'nome' - 'telefone' where user_id = v_uid and ev is not null;   -- tira os dados pessoais do que a Cakto mandou
  update public.testes_gratis set user_id = null where user_id = v_uid;                                               -- fica só o hash (bloqueia novo teste do mesmo e-mail/telefone)
  update public.seguranca_eventos set user_id = null where user_id = v_uid and tipo <> 'conta_excluida';
  delete from public.login_tentativas where user_id = v_uid;
  delete from auth.users where id = v_uid;                                                                           -- o resto (dados, perfil, assinaturas, pagamentos...) sai em cascata
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.inova_excluir_minha_conta() from public, anon;
grant execute on function public.inova_excluir_minha_conta() to authenticated;

create or replace function public.form_limitar_fluxo() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.form_respostas r where r.criado_em > now() - interval '10 minutes') >= 300 then
    raise exception 'Muitas respostas em pouco tempo. Tente novamente em alguns minutos.' using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function public.form_limitar_fluxo() from public, anon, authenticated;
drop trigger if exists form_respostas_fluxo on public.form_respostas;
create trigger form_respostas_fluxo before insert on public.form_respostas for each row execute function public.form_limitar_fluxo();
create index if not exists form_respostas_criado_idx on public.form_respostas (criado_em desc);
