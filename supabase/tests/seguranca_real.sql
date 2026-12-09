-- TESTE DE SEGURANÇA REAL (Supabase SQL Editor → cole tudo → Run). Complementa o isolamento_real.sql.
-- Cria contas de TESTE sintéticas (e-mails @inova.invalid) DENTRO de uma transação e termina com um erro proposital que DESFAZ TUDO:
-- nenhum dado real é lido ou alterado e nada sobra no banco. O resultado aparece na mensagem de erro:
--   RESULTADO_SEGURANCA {"testes": N, "falhas": [], ...}      (aprovado = "falhas": [])
-- Cobre os cenários da auditoria: plano/premium sem pagamento, limites do plano, e-mail forjado, teste grátis repetido, travas de senha,
-- tabelas administrativas, painel do administrador, exclusão da conta (LGPD), segredos/senhas, permissões do banco, arquivos.
do $t$
declare
  r jsonb := '[]'::jsonb; fails jsonb; n int; n2 int; ok boolean; s text; v jsonb; x text; lista text[]; extra jsonb := '{}'::jsonb;
  sw text := 'select set_config(''request.jwt.claims'', json_build_object(''sub'',%L,''role'',''authenticated'')::text, true), set_config(''request.jwt.claim.sub'', %L, true)';
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid(); uc uuid := gen_random_uuid(); ut uuid := gen_random_uuid(); ux uuid := gen_random_uuid();
  uf uuid := gen_random_uuid(); ug uuid := gen_random_uuid(); uh uuid := gen_random_uuid(); ui uuid := gen_random_uuid(); ue uuid := gen_random_uuid();
  uk uuid := gen_random_uuid(); ul uuid := gen_random_uuid(); uj uuid := gen_random_uuid(); uf2 uuid := gen_random_uuid();
  mes text := to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM-DD');
begin
  -- ----- contas de teste -----
  insert into auth.users (instance_id,id,aud,role,email,encrypted_password,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,email_change,email_change_token_new,recovery_token)
  select '00000000-0000-0000-0000-000000000000', x.i,'authenticated','authenticated',x.e,'','{}'::jsonb,'{}'::jsonb,now(),now(),'','','',''
  from (values (ua,'a@inova.invalid'),(ub,'b@inova.invalid'),(uc,'c@inova.invalid'),(ut,'t@inova.invalid'),(ux,'x@inova.invalid'),
               (uf,'fulano.silva@gmail.com'),(ug,'descartavel@mailinator.com'),(uh,'fulanosilva+promo@gmail.com'),(ui,'outro.nome@inova.invalid'),
               (ue,'admin@inova.invalid'),(uk,'k@inova.invalid'),(ul,'l@inova.invalid'),(uj,'j@inova.invalid')) x(i,e);
  update public.assinatura_config set limitar_plano_inicial = true;
  update public.perfis set plano='inicial',  assinante_ate=now()+interval '30 days' where user_id=ua;
  update public.perfis set plano='avancado', assinante_ate=now()+interval '30 days' where user_id=ub;
  update public.perfis set plano='medio',    assinante_ate=now()+interval '30 days' where user_id=uc;
  update public.perfis set teste_inicio=now(), teste_ate=now()+interval '5 days' where user_id=ut;
  update public.perfis set teste_inicio=now()-interval '20 days', teste_ate=now()-interval '10 days' where user_id=ux;
  update public.perfis set plano='inicial',  assinante_ate=now()+interval '30 days' where user_id=uj;
  insert into public.admins (user_id) values (ue);
  update public.perfis set telefone='11987654321' where user_id=uf;
  update public.perfis set telefone='(11) 98765-4321' where user_id=ui;
  update auth.users set email_confirmed_at=now() where id in (uf,uh,ui);
  insert into public.fornecedores (user_id,id,dados) values (ua,'forn-antigo','{"nome":"F"}');   -- gravado antes (como se o plano tivesse sido rebaixado)
  insert into public.clientes (user_id,id,dados) values (ux,'cx1','{"nome":"do X"}');

  -- ===== 1. Sessão de visitante (sem login) =====
  execute 'reset role'; perform set_config('request.jwt.claims','',true); perform set_config('request.jwt.claim.sub','',true); execute 'set local role anon';
  begin perform count(*) from public.clientes; ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','login','teste','visitante sem login NAO le clientes','pass',not ok);
  begin perform count(*) from auth.users; ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','login','teste','visitante NAO le a tabela de usuarios (e-mail sozinho nao abre nada)','pass',not ok);
  execute 'reset role';
  r := r || jsonb_build_object('t','login','teste','visitante NAO executa funcoes de acesso/plano/administracao','pass',
        not exists (select 1 from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace where ns.nspname='public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')));
  extra := extra || jsonb_build_object('funcoes_security_definer_do_anon', coalesce((select jsonb_agg(p.proname) from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace where ns.nspname='public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')),'[]'::jsonb));
  extra := extra || jsonb_build_object('funcoes_security_definer_do_authenticated', coalesce((select jsonb_agg(p.proname order by p.proname) from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace where ns.nspname='public' and p.prosecdef and has_function_privilege('authenticated', p.oid, 'execute')),'[]'::jsonb));

  -- ===== 2. Conta logada: segredos, senhas, tabelas internas =====
  execute 'reset role'; execute format(sw, ua, ua); execute 'set local role authenticated';
  foreach x in array array['auth.users','auth.identities','auth.sessions','auth.refresh_tokens','auth.mfa_factors'] loop
    begin execute format('select count(*) from %s', x); ok:=true; exception when others then ok:=false; end;
    r := r || jsonb_build_object('t','senhas','teste','usuario logado NAO le '||x||' (hash de senha, sessoes, tokens)','pass',not ok);
  end loop;
  foreach x in array array['admins','assinatura_config','cakto_eventos','cancelamentos_solicitados','checkouts','dominios_descartaveis','login_tentativas','passkeys','passkey_desafios','seguranca_eventos','testes_gratis','whatsapp_contas','whatsapp_envios'] loop
    ok:=false;
    begin execute format('select count(*) from public.%I', x); ok:=true; exception when others then null; end;
    begin execute format('insert into public.%I default values', x); ok:=true; exception when others then null; end;
    r := r || jsonb_build_object('t','tabelas internas','teste','usuario logado NAO le/grava public.'||x,'pass',not ok);
  end loop;
  begin insert into public.admins (user_id) values (ua); ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','admin','teste','usuario NAO se promove a administrador','pass',not ok);

  -- ===== 3. Plano pago: nao muda pelo app/console =====
  foreach x in array array['plano','assinante_ate','teste_ate','teste_inicio','teste_permitido','user_id','origem'] loop
    begin
      execute format('update public.perfis set %I = %s where user_id = %L', x,
        case x when 'plano' then '''avancado''' when 'user_id' then quote_literal(ub) when 'teste_permitido' then 'true' when 'origem' then '''x''' else 'now() + interval ''400 days''' end, ua);
      ok:=true;
    exception when others then ok:=false; end;
    r := r || jsonb_build_object('t','plano','teste','usuario NAO altera perfis.'||x||' pelo app','pass',not ok);
  end loop;
  select plano into s from public.perfis where user_id = ua;
  r := r || jsonb_build_object('t','plano','teste','plano do A segue "inicial" depois das tentativas','pass',s='inicial');
  begin update public.assinaturas set plano='avancado'; ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','pagamento','teste','usuario NAO altera assinaturas','pass',not ok);
  begin insert into public.assinaturas (user_id,plano,status,ciclo) values (ua,'avancado','ativa','mensal'); ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','pagamento','teste','usuario NAO cria assinatura "ativa" por conta propria','pass',not ok);
  begin insert into public.cakto_eventos default values; ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','pagamento','teste','usuario NAO forja evento de pagamento','pass',not ok);
  begin perform public.cakto_recalcular_acesso(ua); ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','pagamento','teste','usuario NAO chama o recalculo de acesso (so o servidor)','pass',not ok);
  begin perform public.inova_registrar_evento('x','alta',ua,'{}'::jsonb); ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','monitoramento','teste','usuario NAO escreve no registro de seguranca','pass',not ok);
  begin perform public.hook_verificar_senha('{"user_id":"00000000-0000-0000-0000-000000000000","valid":true}'::jsonb); ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','login','teste','usuario NAO chama o hook de senha','pass',not ok);

  -- ===== 4. E-mail forjado =====
  update public.perfis set email='admin@inova.invalid', nome='Nome novo' where user_id = ua;
  select email, nome into s, x from public.perfis where user_id = ua;
  r := r || jsonb_build_object('t','e-mail','teste','e-mail do perfil continua o da conta mesmo se o app tentar gravar outro','pass',s='a@inova.invalid');
  r := r || jsonb_build_object('t','e-mail','teste','nome continua editavel','pass',x='Nome novo');
  begin insert into public.perfis (user_id,email) values (ub,'b@inova.invalid'); ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','e-mail','teste','A NAO cria/forja perfil em nome do B','pass',not ok);

  -- ===== 5. Telas pagas e limites (decididos pelo banco) =====
  -- A = Inicial
  begin insert into public.fornecedores (id,dados) values ('f1','{"nome":"F"}'); ok:=true; s:=''; exception when others then ok:=false; s:=sqlstate||':'||sqlerrm; end;
  r := r || jsonb_build_object('t','plano','teste','Inicial NAO grava Fornecedores (Avancado)','pass',not ok and s like '23514:plano_nao_inclui_recurso%','erro',s);
  begin insert into public.investimentos (id,dados) values ('i1','{}'); ok:=true; s:=''; exception when others then ok:=false; s:=sqlstate||':'||sqlerrm; end;
  r := r || jsonb_build_object('t','plano','teste','Inicial NAO grava Investimentos (Medio)','pass',not ok and s like '23514:%','erro',s);
  begin insert into public.orcamentos (id,dados) values ('o1','{}'); ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','plano','teste','Inicial NAO grava Orcamentos (Avancado)','pass',not ok);
  begin insert into public.caixas (id,dados) values ('cx1','{"abertoData":"2026-01-01"}'); ok:=true; s:=''; exception when others then ok:=false; s:=sqlstate||':'||sqlerrm; end;
  r := r || jsonb_build_object('t','plano','teste','Inicial NAO grava Caixa (Medio)','pass',not ok and s like '23514:plano_nao_inclui_recurso%','erro',s);
  select count(*) into n from public.fornecedores; r := r || jsonb_build_object('t','plano','teste','plano rebaixado continua LENDO o que ja era dele','pass',n=1);
  begin update public.fornecedores set dados='{"nome":"G"}' where id='forn-antigo'; ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','plano','teste','plano rebaixado NAO edita o recurso que saiu do plano','pass',not ok);
  delete from public.fornecedores where id='forn-antigo'; get diagnostics n = row_count;
  r := r || jsonb_build_object('t','plano','teste','plano rebaixado pode APAGAR (e exportar) o que e dele','pass',n=1);
  insert into public.clientes (id,dados) select 'c'||g,'{"nome":"x"}'::jsonb from generate_series(1,30) g;
  begin insert into public.clientes (id,dados) values ('c31','{"nome":"x"}'); ok:=true; s:=''; exception when others then ok:=false; s:=sqlstate||':'||sqlerrm; end;
  r := r || jsonb_build_object('t','limite','teste','Inicial SEM LIMITE: 31o cliente gravado','pass',ok,'erro',s);
  begin update public.clientes set dados='{"nome":"editado"}' where id='c30'; get diagnostics n=row_count; ok:=n=1; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','limite','teste','Inicial no limite ainda EDITA clientes que ja tem','pass',ok);
  insert into public.produtos (id,dados) select 'p'||g,'{"nome":"x"}'::jsonb from generate_series(1,20) g;
  begin insert into public.produtos (id,dados) values ('p21','{}'); ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','limite','teste','Inicial SEM LIMITE: 21o produto gravado','pass',ok);
  insert into public.vendas (id,dados) select 'v'||g, jsonb_build_object('data',mes,'valor',1) from generate_series(1,50) g;
  begin insert into public.vendas (id,dados) values ('v51', jsonb_build_object('data',mes)); ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','limite','teste','Inicial SEM LIMITE: 51a venda do mes gravada','pass',ok);
  -- C = Medio
  execute 'reset role'; execute format(sw, uc, uc); execute 'set local role authenticated';
  begin insert into public.investimentos (id,dados) values ('i1','{}'); ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','plano','teste','Medio grava Investimentos','pass',ok);
  begin insert into public.caixas (id,dados) values ('cx1','{"abertoData":"2026-01-01"}'); ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','plano','teste','Medio grava Caixa','pass',ok);
  begin insert into public.fornecedores (id,dados) values ('f1','{}'); ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','plano','teste','Medio NAO grava Fornecedores (Avancado)','pass',not ok);
  insert into public.clientes (id,dados) select 'c'||g,'{"nome":"x"}'::jsonb from generate_series(1,70) g;
  begin insert into public.clientes (id,dados) values ('c71','{}'); ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','limite','teste','Medio SEM LIMITE: 71o cliente gravado','pass',ok);
  -- B = Avancado
  execute 'reset role'; execute format(sw, ub, ub); execute 'set local role authenticated';
  begin insert into public.fornecedores (id,dados) values ('f1','{}'); insert into public.orcamentos (id,dados) values ('o1','{}'); insert into public.funcionarios (id,dados) values ('fu1','{}'); ok:=true; exception when others then ok:=false; s:=sqlerrm; end;
  r := r || jsonb_build_object('t','plano','teste','Avancado grava Fornecedores, Orcamentos e Funcionarios','pass',ok);
  insert into public.clientes (id,dados) select 'c'||g,'{"nome":"x"}'::jsonb from generate_series(1,120) g;
  select count(*) into n from public.clientes; r := r || jsonb_build_object('t','limite','teste','Avancado sem limite de clientes (120 gravados)','pass',n=120);
  -- T = teste gratis (libera tudo, sem limite)
  execute 'reset role'; execute format(sw, ut, ut); execute 'set local role authenticated';
  begin insert into public.fornecedores (id,dados) values ('f1','{}'); insert into public.clientes (id,dados) select 'c'||g,'{}'::jsonb from generate_series(1,40) g; ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','plano','teste','teste gratis vigente libera tudo e sem limite','pass',ok);
  -- X = teste vencido (sem acesso)
  execute 'reset role'; execute format(sw, ux, ux); execute 'set local role authenticated';
  select count(*) into n from public.clientes; r := r || jsonb_build_object('t','plano','teste','teste VENCIDO: banco nao devolve os dados','pass',n=0);
  begin insert into public.clientes (id,dados) values ('novo','{}'); ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','plano','teste','teste VENCIDO: banco recusa gravar','pass',not ok);
  foreach x in array array['boletos','categorias','custos_producao','despesas_equipe','entradas_caixa','orcamentos','pedidos_venda','retiradas_pessoais'] loop
    begin execute format('insert into public.%I (id,dados) values (%L, %L::jsonb)', x, 'z', '{}'); ok:=true; exception when others then ok:=false; end;
    r := r || jsonb_build_object('t','plano','teste','teste VENCIDO: banco recusa gravar em '||x,'pass',not ok);
  end loop;

  -- ===== 6. Uma empresa NAO ve outra =====
  execute 'reset role'; execute format(sw, ua, ua); execute 'set local role authenticated';
  select count(*) into n2 from public.clientes; r := r || jsonb_build_object('t','isolamento','teste','A ve so os 30 clientes dele (nao os 120 do B / 70 do C / 40 do T)','pass',n2=30);
  begin update public.perfis set nome='HACK' where user_id = ub; get diagnostics n=row_count; exception when others then n:=-1; end;
  r := r || jsonb_build_object('t','isolamento','teste','A NAO altera o perfil do B','pass',n<=0);
  begin delete from public.funcionarios; get diagnostics n=row_count; exception when others then n:=-1; end;
  r := r || jsonb_build_object('t','isolamento','teste','A NAO apaga funcionarios do B (permissoes de equipe)','pass',n<=0);

  -- ===== 7. Administrador =====
  begin perform public.admin_seguranca_resumo(); ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','admin','teste','usuario comum NAO le o resumo de seguranca','pass',not ok);
  begin perform public.admin_seguranca_eventos(10,null); ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','admin','teste','usuario comum NAO le os eventos de seguranca','pass',not ok);
  begin perform public.admin_salvar_config(3,24,true,7,false); ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','admin','teste','usuario comum NAO muda configuracao de assinatura (ex.: desligar limites)','pass',not ok);
  begin perform public.admin_definir_teste(ua,true); ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','admin','teste','usuario comum NAO libera teste gratis de ninguem','pass',not ok);
  begin perform public.admin_clientes_lista(null,null,null,null,null,10,0); ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','admin','teste','usuario comum NAO lista as contas dos clientes','pass',not ok);
  begin perform public.admin_cliente_historico(ub); ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','admin','teste','usuario comum NAO ve o historico de outra conta','pass',not ok);
  execute 'reset role';
  r := r || jsonb_build_object('t','admin','teste','toda funcao admin_* confere inova_sou_admin() dentro dela','pass',
     not exists (select 1 from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace where ns.nspname='public' and p.proname like 'admin\_%' and p.prosrc not like '%inova_sou_admin()%'));
  execute format(sw, ue, ue); execute 'set local role authenticated';
  select public.inova_sou_admin() into ok; r := r || jsonb_build_object('t','admin','teste','administrador legitimo e reconhecido','pass',ok);
  v := public.admin_seguranca_resumo(); r := r || jsonb_build_object('t','admin','teste','administrador le o resumo de seguranca','pass',(v->>'eventos_24h') is not null);
  v := public.admin_seguranca_eventos(200,null);
  r := r || jsonb_build_object('t','monitoramento','teste','mudancas de plano/acesso ficaram registradas (acesso_alterado)','pass',exists (select 1 from jsonb_array_elements(v) e where e->>'tipo'='acesso_alterado'));
  r := r || jsonb_build_object('t','monitoramento','teste','troca de administrador registrada (administrador_alterado)','pass',exists (select 1 from jsonb_array_elements(v) e where e->>'tipo'='administrador_alterado'));
  r := r || jsonb_build_object('t','monitoramento','teste','e-mail divergente registrado (perfil_email_divergente)','pass',exists (select 1 from jsonb_array_elements(v) e where e->>'tipo'='perfil_email_divergente'));
  r := r || jsonb_build_object('t','monitoramento','teste','nenhum evento guarda senha/token','pass',not (v::text ~* '(senha|password|token|secret)"\s*:'));
  execute 'reset role';

  -- ===== 8. Teste gratis =====
  execute format(sw, uf, uf); execute 'set local role authenticated';
  select public.inova_iniciar_teste() into v;
  r := r || jsonb_build_object('t','teste gratis','teste','e-mail confirmado e normal: teste liberado (1x)','pass',(v->>'teste_indisponivel') is null and (select teste_ate from public.perfis where user_id=uf) > now(),'info',v);
  select teste_ate into x from public.perfis where user_id=uf; perform public.inova_iniciar_teste();
  r := r || jsonb_build_object('t','teste gratis','teste','chamar de novo NAO renova o teste','pass',(select teste_ate::text from public.perfis where user_id=uf)=x);
  execute 'reset role';
  select count(*) into n from public.testes_gratis where user_id=uf and char_length(chave)=66 and chave not like '%@%' and chave not like '%gmail%';
  r := r || jsonb_build_object('t','teste gratis','teste','"impressao" do teste e so hash (sem e-mail nem telefone legiveis)','pass',n=2);
  execute format(sw, ug, ug); execute 'set local role authenticated';
  execute 'reset role'; update auth.users set email_confirmed_at = now() where id=ug; execute format(sw, ug, ug); execute 'set local role authenticated';
  select public.inova_iniciar_teste() into v;
  r := r || jsonb_build_object('t','teste gratis','teste','e-mail descartavel (mailinator) NAO ganha teste','pass',v->>'motivo'='email_descartavel','info',v);
  execute 'reset role'; execute format(sw, uh, uh); execute 'set local role authenticated';
  select public.inova_iniciar_teste() into v;
  r := r || jsonb_build_object('t','teste gratis','teste','variacao do mesmo Gmail (pontos / +promo) NAO ganha 2o teste','pass',v->>'motivo'='teste_ja_utilizado','info',v);
  execute 'reset role'; execute format(sw, ui, ui); execute 'set local role authenticated';
  select public.inova_iniciar_teste() into v;
  r := r || jsonb_build_object('t','teste gratis','teste','outro e-mail com o MESMO telefone NAO ganha 2o teste','pass',v->>'motivo'='teste_ja_utilizado','info',v);
  execute 'reset role'; execute format(sw, uk, uk); execute 'set local role authenticated';
  select public.inova_iniciar_teste() into v;
  r := r || jsonb_build_object('t','teste gratis','teste','e-mail NAO confirmado NAO ganha teste','pass',v->>'motivo'='email_nao_confirmado','info',v);
  begin update public.perfis set teste_permitido=true, teste_ate=now()+interval '99 days'; ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','teste gratis','teste','usuario NAO estende nem libera o proprio teste','pass',not ok);

  -- ===== 9. Excluir a conta (LGPD) e nao reaproveitar o teste =====
  execute 'reset role'; execute format(sw, uf, uf); execute 'set local role authenticated';
  insert into public.clientes (id,dados) values ('meu','{"nome":"dado do F"}');
  v := public.inova_excluir_minha_conta();
  execute 'reset role';
  r := r || jsonb_build_object('t','lgpd','teste','usuario exclui a propria conta','pass',(v->>'ok')::boolean is true);
  r := r || jsonb_build_object('t','lgpd','teste','conta, perfil e dados saem do banco','pass',
        not exists (select 1 from auth.users where id=uf) and not exists (select 1 from public.perfis where user_id=uf) and not exists (select 1 from public.clientes where user_id=uf));
  r := r || jsonb_build_object('t','lgpd','teste','so o hash do teste fica (sem ligacao com pessoa)','pass',
        (select count(*) from public.testes_gratis where user_id=uf)=0 and (select count(*) from public.testes_gratis where user_id is null and char_length(chave)=66)>=2);
  r := r || jsonb_build_object('t','lgpd','teste','exclusao registrada no log de seguranca','pass',exists (select 1 from public.seguranca_eventos where tipo='conta_excluida'));
  insert into auth.users (instance_id,id,aud,role,email,encrypted_password,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,email_change,email_change_token_new,recovery_token,email_confirmed_at)
  values ('00000000-0000-0000-0000-000000000000', uf2,'authenticated','authenticated','fulano.silva@gmail.com','','{}'::jsonb,'{}'::jsonb,now(),now(),'','','','',now());
  execute format(sw, uf2, uf2); execute 'set local role authenticated';
  select public.inova_iniciar_teste() into v;
  r := r || jsonb_build_object('t','teste gratis','teste','apagar a conta e recriar com o mesmo e-mail NAO libera novo teste','pass',v->>'motivo'='teste_ja_utilizado','info',v);
  execute 'reset role'; execute format(sw, ue, ue); execute 'set local role authenticated';
  v := public.inova_excluir_minha_conta();
  r := r || jsonb_build_object('t','lgpd','teste','administrador NAO apaga a propria conta por engano','pass',(v->>'ok')::boolean is false and v->>'erro'='administrador');
  execute 'reset role';
  begin
    insert into public.assinaturas (user_id,plano,status,ciclo) values (uj,'inicial','ativa','mensal');
    execute format(sw, uj, uj); execute 'set local role authenticated';
    v := public.inova_excluir_minha_conta(); execute 'reset role';
    r := r || jsonb_build_object('t','lgpd','teste','assinatura ativa: conta NAO e apagada (cancelar antes)','pass',v->>'erro'='assinatura_ativa' and exists (select 1 from auth.users where id=uj));
  exception when others then execute 'reset role'; r := r || jsonb_build_object('t','lgpd','teste','assinatura ativa: conta NAO e apagada (cancelar antes)','pass',false,'erro',sqlerrm); end;

  -- ===== 10. Senha: travas por conta (hook do Supabase Auth) =====
  for n in 1..5 loop perform public.hook_verificar_senha(jsonb_build_object('user_id',uk,'valid',false)); end loop;
  v := public.hook_verificar_senha(jsonb_build_object('user_id',uk,'valid',true));
  r := r || jsonb_build_object('t','forca bruta','teste','5 senhas erradas travam a conta (ate a senha certa e recusada)','pass',v->>'decision'='reject');
  r := r || jsonb_build_object('t','forca bruta','teste','bloqueio fica registrado (login_bloqueado)','pass',exists (select 1 from public.seguranca_eventos where tipo='login_bloqueado' and user_id=uk));
  for n in 1..3 loop perform public.hook_verificar_senha(jsonb_build_object('user_id',ul,'valid',false)); end loop;
  v := public.hook_verificar_senha(jsonb_build_object('user_id',ul,'valid',true));
  r := r || jsonb_build_object('t','forca bruta','teste','3 erros + senha certa entra e zera as falhas','pass',v->>'decision'='continue' and (select count(*) from public.login_tentativas lt where lt.user_id=ul and not lt.ok)=0);
  r := r || jsonb_build_object('t','forca bruta','teste','so o Supabase Auth executa o hook (nem anon nem authenticated)','pass',
        has_function_privilege('supabase_auth_admin','public.hook_verificar_senha(jsonb)','execute') and not has_function_privilege('authenticated','public.hook_verificar_senha(jsonb)','execute') and not has_function_privilege('anon','public.hook_verificar_senha(jsonb)','execute'));

  -- ===== 11. E-mail da conta muda (confirmado no login) =====
  update auth.users set email='b.novo@inova.invalid' where id=ub;
  r := r || jsonb_build_object('t','e-mail','teste','troca de e-mail confirmada acompanha o perfil e fica registrada','pass',
        (select email from public.perfis where user_id=ub)='b.novo@inova.invalid' and exists (select 1 from public.seguranca_eventos where tipo='email_da_conta_alterado' and user_id=ub));

  -- ===== 12. Permissoes gerais do banco / arquivos =====
  r := r || jsonb_build_object('t','grants','teste','"authenticated" sem TRUNCATE/TRIGGER/REFERENCES em nenhuma tabela publica','pass',
        not exists (select 1 from information_schema.role_table_grants where table_schema='public' and grantee in ('authenticated','anon') and privilege_type in ('TRUNCATE','TRIGGER','REFERENCES')));
  r := r || jsonb_build_object('t','grants','teste','"anon" so le campos do formulario publico e so insere dados/origem das respostas (nada mais)','pass',
        not exists (select 1 from information_schema.column_privileges where table_schema='public' and grantee='anon'
                      and not ((table_name='form_campos' and privilege_type='SELECT') or (table_name='form_respostas' and privilege_type='INSERT' and column_name in ('dados','origem')))));
  select array_agg(column_name::text order by column_name) into lista from information_schema.column_privileges where table_schema='public' and table_name='perfis' and grantee='authenticated' and privilege_type='UPDATE';
  r := r || jsonb_build_object('t','grants','teste','usuario so atualiza perfis.dados/email/nome','pass',lista = array['dados','email','nome'],'info',to_jsonb(lista));
  r := r || jsonb_build_object('t','grants','teste','toda tabela publica tem RLS ligado','pass',not exists (select 1 from pg_tables where schemaname='public' and not rowsecurity));
  select count(*) into n from storage.buckets where public is true;
  r := r || jsonb_build_object('t','arquivos','teste','nenhum bucket do Storage e publico (hoje nao ha bucket: fotos e anexos ficam nos registros, limite de 1 MB por registro)','pass',n=0);
  extra := extra || jsonb_build_object('buckets', coalesce((select jsonb_agg(jsonb_build_object('id',id,'public',public,'limite_bytes',file_size_limit,'mime',allowed_mime_types)) from storage.buckets),'[]'::jsonb));
  r := r || jsonb_build_object('t','arquivos','teste','todo bucket que existir tem limite de tamanho e tipos permitidos','pass',not exists (select 1 from storage.buckets where file_size_limit is null or allowed_mime_types is null));

  execute 'reset role';
  select jsonb_agg(e) into fails from jsonb_array_elements(r) e where (e->>'pass')::boolean is not true;
  raise exception 'RESULTADO_SEGURANCA %', jsonb_build_object('testes',jsonb_array_length(r),'falhas',coalesce(fails,'[]'::jsonb),'extra',extra)::text;
end $t$;
