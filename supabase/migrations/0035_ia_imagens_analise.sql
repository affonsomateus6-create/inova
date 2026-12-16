-- "IA de Imagens": além de GERAR imagens, o servidor agora IDENTIFICA o tipo do produto na foto (camiseta, calça, calçado…).
-- Cada tipo de uso tem o seu próprio limite diário (a identificação custa bem menos que uma imagem). Mudança só ADITIVA:
-- coluna nova com padrão 'imagem' (as linhas antigas continuam valendo) e uma função de reserva NOVA, com 3 parâmetros.
-- A função antiga (2 parâmetros) NÃO é apagada: a Edge Function que está no ar continua funcionando até ser trocada.
alter table public.foto_ia_uso add column if not exists tipo text not null default 'imagem';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'foto_ia_uso_tipo_check' and conrelid = 'public.foto_ia_uso'::regclass) then
    alter table public.foto_ia_uso add constraint foto_ia_uso_tipo_check check (tipo in ('imagem', 'analise'));
  end if;
end $$;

-- Reserva um uso: devolve o id da reserva, ou NULL se a pessoa já usou o limite das últimas 24 h daquele tipo
-- (ou passou do ritmo: 3 imagens por minuto / 6 identificações por minuto). O bloqueio por usuário impede estourar o limite com chamadas simultâneas.
create or replace function public.inova_foto_ia_reservar(p_user uuid, p_limite integer, p_tipo text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_dia integer; v_min integer; v_id uuid; v_ritmo integer;
begin
  if p_user is null or p_limite is null or p_limite < 1 or p_tipo not in ('imagem', 'analise') then return null; end if;
  v_ritmo := case when p_tipo = 'analise' then 6 else 3 end;
  perform pg_advisory_xact_lock(hashtext('foto_ia:' || p_user::text));
  select count(*) filter (where criado_em > now() - interval '24 hours'), count(*) filter (where criado_em > now() - interval '1 minute')
    into v_dia, v_min from public.foto_ia_uso where user_id = p_user and tipo = p_tipo and status <> 'falhou' and criado_em > now() - interval '24 hours';
  if v_dia >= p_limite or v_min >= v_ritmo then return null; end if;
  insert into public.foto_ia_uso (user_id, tipo) values (p_user, p_tipo) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.inova_foto_ia_reservar(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.inova_foto_ia_reservar(uuid, integer, text) to service_role;
