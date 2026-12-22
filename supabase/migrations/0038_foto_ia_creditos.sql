-- "IA de Imagens" por CRÉDITOS: cada conta tem um total de imagens para a vida toda do plano (Inicial 1, Médio 5, Avançado sem total; teste grátis = 1).
-- O total é decidido pela Edge Function a partir de inova_meu_acesso() (nunca vem do app) e chega aqui em p_creditos (NULL = sem total).
-- Mudança só ADITIVA: função NOVA. A reserva antiga (inova_foto_ia_reservar) continua existindo e valendo para as identificações ('analise').
-- Conta só imagens que não falharam (falha do provedor devolve o crédito). O bloqueio por usuário impede gastar além do total com chamadas simultâneas.
create or replace function public.inova_foto_ia_reservar_creditos(p_user uuid, p_creditos integer, p_diario integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_usados integer; v_dia integer; v_min integer; v_id uuid;
begin
  if p_user is null or (p_creditos is not null and p_creditos < 0) or p_diario is null or p_diario < 1 then return jsonb_build_object('ok', false, 'erro', 'pedido'); end if;
  perform pg_advisory_xact_lock(hashtext('foto_ia:' || p_user::text));
  select count(*), count(*) filter (where criado_em > now() - interval '24 hours'), count(*) filter (where criado_em > now() - interval '1 minute')
    into v_usados, v_dia, v_min from public.foto_ia_uso where user_id = p_user and tipo = 'imagem' and status <> 'falhou';
  if p_creditos is not null and v_usados >= p_creditos then return jsonb_build_object('ok', false, 'erro', 'sem_creditos', 'total', p_creditos, 'usados', v_usados); end if;
  if v_min >= 3 then return jsonb_build_object('ok', false, 'erro', 'ritmo'); end if;
  if v_dia >= p_diario then return jsonb_build_object('ok', false, 'erro', 'limite_diario', 'limite', p_diario); end if;
  insert into public.foto_ia_uso (user_id, tipo) values (p_user, 'imagem') returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'total', p_creditos, 'usados', v_usados + 1);
end $$;
revoke all on function public.inova_foto_ia_reservar_creditos(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.inova_foto_ia_reservar_creditos(uuid, integer, integer) to service_role;

-- Quantas imagens a conta já gastou (para mostrar o saldo no app). Só o servidor chama.
create or replace function public.inova_foto_ia_creditos_usados(p_user uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.foto_ia_uso where user_id = p_user and tipo = 'imagem' and status <> 'falhou'
$$;
revoke all on function public.inova_foto_ia_creditos_usados(uuid) from public, anon, authenticated;
grant execute on function public.inova_foto_ia_creditos_usados(uuid) to service_role;
