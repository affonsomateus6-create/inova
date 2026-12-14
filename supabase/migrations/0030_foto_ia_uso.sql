-- "Foto profissional" (IA): registro de uso para limitar quantas fotos cada pessoa gera por dia (custo por foto no provedor de imagem).
-- Só a Edge Function "foto-produto" (chave de serviço) lê/grava. O app NÃO tem acesso à tabela nem à função de reserva.
create table if not exists public.foto_ia_uso (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  criado_em timestamptz not null default now(),
  status text not null default 'reservada' check (status in ('reservada', 'ok', 'falhou'))
);
create index if not exists foto_ia_uso_user_em on public.foto_ia_uso (user_id, criado_em desc);
alter table public.foto_ia_uso enable row level security;
revoke all on public.foto_ia_uso from anon, authenticated, public;

-- Reserva uma foto: devolve o id da reserva, ou NULL se a pessoa já usou o limite das últimas 24 h (ou já fez 3 no último minuto).
-- O bloqueio por usuário (advisory lock) impede passar do limite com várias chamadas ao mesmo tempo.
create or replace function public.inova_foto_ia_reservar(p_user uuid, p_limite integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_dia integer; v_min integer; v_id uuid;
begin
  if p_user is null or p_limite is null or p_limite < 1 then return null; end if;
  perform pg_advisory_xact_lock(hashtext('foto_ia:' || p_user::text));
  select count(*) filter (where criado_em > now() - interval '24 hours'), count(*) filter (where criado_em > now() - interval '1 minute')
    into v_dia, v_min from public.foto_ia_uso where user_id = p_user and status <> 'falhou' and criado_em > now() - interval '24 hours';
  if v_dia >= p_limite or v_min >= 3 then return null; end if;
  insert into public.foto_ia_uso (user_id) values (p_user) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.inova_foto_ia_reservar(uuid, integer) from public, anon, authenticated;
grant execute on function public.inova_foto_ia_reservar(uuid, integer) to service_role;
