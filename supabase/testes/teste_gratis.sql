-- Teste do teste grátis (rodar DEPOIS da migração 0005). Tudo é desfeito no fim (raise exception), nada fica no banco.
do $$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); r jsonb; n int; log text := ''; ok boolean;
  procedure_dummy int;
begin
  insert into auth.users (id, instance_id, aud, role, email) values (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a_teste@x.com'), (b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b_teste@x.com');
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  r := public.inova_meu_acesso(); log := log || E'\n1 sem_teste: ' || (r->>'estado');
  begin insert into public.configuracoes (chave, valor) values ('x', '{}'); log := log || E'\n2 gravar sem teste: PERMITIU (ERRO)'; exception when others then log := log || E'\n2 gravar sem teste: bloqueado OK (' || sqlstate || ')'; end;
  select count(*) into n from public.configuracoes; log := log || E'\n3 ler sem teste: ' || n || ' linhas';
  begin update public.perfis set teste_ate = now() + interval '99 days' where user_id = a; log := log || E'\n4 estender prazo: PERMITIU (ERRO)'; exception when others then log := log || E'\n4 estender prazo: negado OK (' || sqlstate || ')'; end;
  begin update public.perfis set assinante_ate = now() + interval '99 days' where user_id = a; log := log || E'\n5 virar assinante sozinho: PERMITIU (ERRO)'; exception when others then log := log || E'\n5 virar assinante sozinho: negado OK (' || sqlstate || ')'; end;
  update public.perfis set nome = 'Ana' where user_id = a; log := log || E'\n6 editar nome do perfil: OK';
  r := public.inova_iniciar_teste(); log := log || E'\n7 iniciar teste: ' || (r->>'estado') || ' liberado=' || (r->>'liberado');
  insert into public.configuracoes (chave, valor) values ('x', '{"a":1}'); select count(*) into n from public.configuracoes; log := log || E'\n8 gravar/ler no teste: ' || n || ' linha OK';
  declare ate1 text := r->>'ate'; begin r := public.inova_iniciar_teste(); log := log || E'\n9 iniciar de novo não prorroga: ' || (ate1 = r->>'ate'); end;
  begin perform public.inova_liberar_assinante('a_teste@x.com', 30); log := log || E'\n10 liberar_assinante pelo usuário: PERMITIU (ERRO)'; exception when others then log := log || E'\n10 liberar_assinante pelo usuário: negado OK (' || sqlstate || ')'; end;
  execute 'reset role';
  update public.perfis set teste_ate = now() - interval '1 second' where user_id = a;   -- simula 7 dias passados
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  r := public.inova_meu_acesso(); log := log || E'\n11 após 7 dias: ' || (r->>'estado') || ' liberado=' || (r->>'liberado');
  select count(*) into n from public.configuracoes; log := log || E'\n12 ler após 7 dias: ' || n || ' linhas (esperado 0)';
  begin insert into public.configuracoes (chave, valor) values ('y', '{}'); log := log || E'\n13 gravar após 7 dias: PERMITIU (ERRO)'; exception when others then log := log || E'\n13 gravar após 7 dias: bloqueado OK'; end;
  r := public.inova_iniciar_teste(); log := log || E'\n14 tentar novo teste: ' || (r->>'estado') || ' (esperado expirado)';
  execute 'reset role';
  perform public.inova_liberar_assinante('A_TESTE@x.com', 31, 'avancado');
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  r := public.inova_meu_acesso(); log := log || E'\n15 após assinar: ' || (r->>'estado') || ' plano=' || (r->>'plano');
  select count(*) into n from public.configuracoes; log := log || E'\n16 dados voltam: ' || n || ' linha (esperado 1)';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  r := public.inova_meu_acesso(); log := log || E'\n17 outro usuário B: ' || (r->>'estado') || ' (isolado de A)';
  select count(*) into n from public.configuracoes; log := log || E'\n18 B não vê dados de A: ' || n;
  execute 'reset role'; execute 'set local role anon';
  begin perform public.inova_meu_acesso(); log := log || E'\n19 anon chama meu_acesso: PERMITIU (ERRO)'; exception when others then log := log || E'\n19 anon sem acesso OK (' || sqlstate || ')'; end;
  execute 'reset role';
  raise exception E'RESULTADO:%', log;
end $$;
