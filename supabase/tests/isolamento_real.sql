-- TESTE DE ISOLAMENTO REAL (Supabase SQL Editor → cole tudo → Run).
-- Cria 2 usuários de teste DENTRO de uma transação, tenta ler/alterar/apagar/forjar dados de um pelo outro (tabelas do INOVA,
-- itens, configuracoes, perfis e Storage) e como visitante sem login, e termina com um erro proposital que DESFAZ TUDO
-- (não sobra nada no banco). O resultado aparece na mensagem de erro:  RESULTADO_ISOLAMENTO {"falhas": [], "testes": N, ...}
-- Aprovado = "falhas": [] .  Rodado no projeto real em 09/11/2026: 201 testes; a única falha foi uma verificação do próprio
-- teste (esperava erro, o Postgres devolveu 0 linhas) e as permissões TRUNCATE/TRIGGER/REFERENCES de "authenticated"
-- (migração 0003); revalidado depois com 11/11.
do $t$
declare
  ua uuid := gen_random_uuid(); ub uuid := gen_random_uuid();
  r jsonb := '[]'::jsonb; t text; n int; n2 int; ok boolean; s text; ent text[]; fails jsonb; v jsonb; privs jsonb;
begin
  select array_agg(tb.table_name order by tb.table_name) into ent from information_schema.tables tb
   where tb.table_schema='public' and tb.table_type='BASE TABLE'
     and exists (select 1 from information_schema.columns c where c.table_schema='public' and c.table_name=tb.table_name and c.column_name='dados')
     and exists (select 1 from information_schema.columns c where c.table_schema='public' and c.table_name=tb.table_name and c.column_name='id' and c.data_type='text');
  select jsonb_object_agg(g.table_name, g.p) into privs from (select table_name, string_agg(privilege_type, ',' order by privilege_type) p from information_schema.role_table_grants where table_schema='public' and grantee='authenticated' group by table_name) g;
  r := r || jsonb_build_object('t','grants','teste','perfis: authenticated so tem INSERT,SELECT,UPDATE','pass',privs->>'perfis'='INSERT,SELECT,UPDATE');
  r := r || jsonb_build_object('t','grants','teste','demais tabelas: so DELETE,INSERT,SELECT,UPDATE (sem TRUNCATE/TRIGGER/REFERENCES)','pass',(select count(*) from jsonb_each_text(privs) e where e.key<>'perfis' and e.value<>'DELETE,INSERT,SELECT,UPDATE')=0);
  r := r || jsonb_build_object('t','grants','teste','anon sem nenhuma permissao nas tabelas','pass',(select count(*) from information_schema.role_table_grants where table_schema='public' and grantee='anon')=0);
  insert into auth.users (instance_id,id,aud,role,email,encrypted_password,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,email_change,email_change_token_new,recovery_token)
  select '00000000-0000-0000-0000-000000000000', x.i,'authenticated','authenticated',x.e,'','{}'::jsonb,'{}'::jsonb,now(),now(),'','','',''
  from (values (ua,'teste.a@inova.invalid'),(ub,'teste.b@inova.invalid')) x(i,e);
  r := r || jsonb_build_object('t','auth','teste','cadastro cria o perfil sozinho (2 usuarios)','pass',(select count(*) from public.perfis where user_id in (ua,ub))=2);

  execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',ua,'role','authenticated')::text, true); perform set_config('request.jwt.claim.sub', ua::text, true); execute 'set local role authenticated';
  foreach t in array ent loop
    begin execute format('insert into public.%I (id,dados) values (%L,%L::jsonb)', t,'ta','{"nome":"A","data":"d","vencimento":"v","status":"s"}'); ok:=true; exception when others then ok:=false; s:=sqlerrm; end;
    r := r || jsonb_build_object('t',t,'teste','A cria o proprio registro','pass',ok,'erro',case when ok then null else s end);
  end loop;
  insert into public.itens (titulo) values ('item do A');
  insert into public.configuracoes (chave,valor) values ('k','"A"');
  insert into storage.objects (bucket_id,name,owner_id) values ('arquivos', ua::text||'/docs/a.txt', ua::text);
  begin insert into storage.objects (bucket_id,name,owner_id) values ('arquivos', ub::text||'/docs/forjado.txt', ua::text); ok:=true; exception when others then ok:=false; end;
  r := r || jsonb_build_object('t','storage','teste','A NAO envia arquivo na pasta do B','pass',not ok);

  execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',ub,'role','authenticated')::text, true); perform set_config('request.jwt.claim.sub', ub::text, true); execute 'set local role authenticated';
  foreach t in array ent loop
    execute format('select count(*) from public.%I', t) into n;
    r := r || jsonb_build_object('t',t,'teste','B NAO enxerga nada do A (select)','pass',n=0);
    begin execute format('update public.%I set dados=%L::jsonb where id=%L', t,'{"nome":"HACK"}','ta'); get diagnostics n = row_count; exception when others then n:=-1; end;
    r := r || jsonb_build_object('t',t,'teste','B NAO altera registro do A (update)','pass',n=0);
    begin execute format('delete from public.%I where id=%L', t,'ta'); get diagnostics n = row_count; exception when others then n:=-1; end;
    r := r || jsonb_build_object('t',t,'teste','B NAO apaga registro do A (delete)','pass',n=0);
    begin execute format('insert into public.%I (user_id,id,dados) values (%L,%L,%L::jsonb)', t, ua,'forjado','{"nome":"X"}'); ok:=true; exception when others then ok:=false; end;
    r := r || jsonb_build_object('t',t,'teste','B NAO grava em nome do A (user_id forjado)','pass',not ok);
    begin execute format('insert into public.%I (id,dados) values (%L,%L::jsonb)', t,'ta','{"nome":"B"}'); ok:=true; exception when others then ok:=false; end;
    execute format('select count(*), min(dados->>%L) from public.%I where id=%L', 'nome', t,'ta') into n, s;
    r := r || jsonb_build_object('t',t,'teste','B cria o seu (mesmo id) e so ve o seu','pass',ok and n=1 and s='B');
    begin execute format('update public.%I set user_id=%L where id=%L', t, ua,'ta'); ok:=true; exception when others then ok:=false; end;
    r := r || jsonb_build_object('t',t,'teste','B NAO passa o proprio registro para o A (trocar dono)','pass',not ok);
    begin execute format('truncate public.%I', t); ok:=true; exception when others then ok:=false; end;
    r := r || jsonb_build_object('t',t,'teste','TRUNCATE (ignora RLS) recusado para usuario logado','pass',not ok);
  end loop;
  select count(*) into n from public.itens; r := r || jsonb_build_object('t','itens','teste','B NAO enxerga itens do A','pass',n=0);
  update public.itens set titulo='HACK'; get diagnostics n = row_count; r := r || jsonb_build_object('t','itens','teste','B NAO altera itens do A','pass',n=0);
  delete from public.itens; get diagnostics n = row_count; r := r || jsonb_build_object('t','itens','teste','B NAO apaga itens do A','pass',n=0);
  begin insert into public.itens (user_id,titulo) values (ua,'forjado'); ok:=true; exception when others then ok:=false; end; r := r || jsonb_build_object('t','itens','teste','B NAO cria item em nome do A','pass',not ok);
  select count(*) into n from public.configuracoes; r := r || jsonb_build_object('t','configuracoes','teste','B NAO enxerga configuracoes do A','pass',n=0);
  update public.configuracoes set valor='"HACK"'; get diagnostics n = row_count; r := r || jsonb_build_object('t','configuracoes','teste','B NAO altera configuracoes do A','pass',n=0);
  delete from public.configuracoes; get diagnostics n = row_count; r := r || jsonb_build_object('t','configuracoes','teste','B NAO apaga configuracoes do A','pass',n=0);
  select count(*) into n from public.perfis; r := r || jsonb_build_object('t','perfis','teste','B ve so o proprio perfil','pass',n=1);
  update public.perfis set nome='HACK' where user_id=ua; get diagnostics n = row_count; r := r || jsonb_build_object('t','perfis','teste','B NAO altera o perfil do A','pass',n=0);
  begin delete from public.perfis; get diagnostics n = row_count; ok:=true; exception when others then ok:=false; n:=-1; end; r := r || jsonb_build_object('t','perfis','teste','ninguem apaga perfil pela API (recusado ou 0 linhas)','pass',(not ok) or n=0);
  v := public.inova_versao(); r := r || jsonb_build_object('t','inova_versao','teste','contagens da funcao so contam o que e do B','pass',(v->'clientes'->>'n')::int=1 and (v->'vendas'->>'n')::int=1);
  begin perform 1 from auth.users limit 1; ok:=true; exception when others then ok:=false; end; r := r || jsonb_build_object('t','auth.users','teste','usuario logado NAO le a tabela de usuarios','pass',not ok);
  select count(*) into n from storage.objects where bucket_id='arquivos'; r := r || jsonb_build_object('t','storage','teste','B NAO enxerga arquivos do A','pass',n=0);
  update storage.objects set name = ub::text||'/roubado.txt' where name like ua::text||'/%'; get diagnostics n = row_count; r := r || jsonb_build_object('t','storage','teste','B NAO move arquivo do A','pass',n=0);
  perform set_config('storage.allow_delete_query','true',true);  -- o Supabase bloqueia DELETE direto em storage.objects; a Storage API usa esta flag
  delete from storage.objects where name like ua::text||'/%'; get diagnostics n = row_count; r := r || jsonb_build_object('t','storage','teste','B NAO apaga arquivo do A','pass',n=0);
  begin insert into storage.objects (bucket_id,name,owner_id) values ('arquivos', ua::text||'/docs/invasao.txt', ub::text); ok:=true; exception when others then ok:=false; end; r := r || jsonb_build_object('t','storage','teste','B NAO envia arquivo na pasta do A','pass',not ok);
  begin insert into storage.objects (bucket_id,name,owner_id) values ('arquivos', 'solto.txt', ub::text); ok:=true; exception when others then ok:=false; end; r := r || jsonb_build_object('t','storage','teste','arquivo fora de uma pasta de usuario e recusado','pass',not ok);
  begin insert into storage.objects (bucket_id,name,owner_id) values ('arquivos', ub::text||'/minha/pasta/b.txt', ub::text); ok:=true; exception when others then ok:=false; end; r := r || jsonb_build_object('t','storage','teste','B envia na sua pasta/subpasta','pass',ok);

  execute 'reset role'; perform set_config('request.jwt.claims', json_build_object('sub',ua,'role','authenticated')::text, true); perform set_config('request.jwt.claim.sub', ua::text, true); execute 'set local role authenticated';
  foreach t in array ent loop
    execute format('select count(*), min(dados->>%L) from public.%I', 'nome', t) into n, s;
    r := r || jsonb_build_object('t',t,'teste','A continua com o seu registro intacto (1 registro, nome A)','pass',n=1 and s='A');
  end loop;
  select count(*) into n from public.itens where titulo='item do A'; select count(*) into n2 from public.configuracoes where valor='"A"';
  r := r || jsonb_build_object('t','itens/config','teste','itens e configuracoes do A intactos','pass',n=1 and n2=1);
  select count(*) into n from storage.objects where bucket_id='arquivos' and name=ua::text||'/docs/a.txt'; r := r || jsonb_build_object('t','storage','teste','arquivo do A intacto','pass',n=1);
  begin update public.itens set user_id=ub; ok:=true; exception when others then ok:=false; end; r := r || jsonb_build_object('t','itens','teste','A NAO transfere item para o B','pass',not ok);

  execute 'reset role'; perform set_config('request.jwt.claims', '', true); perform set_config('request.jwt.claim.sub', '', true); execute 'set local role anon';
  foreach t in array ent || array['itens','configuracoes','perfis'] loop
    begin execute format('select count(*) from public.%I', t); ok:=true; exception when others then ok:=false; end;
    r := r || jsonb_build_object('t',t,'teste','visitante sem login NAO le','pass',not ok);
    begin execute format('insert into public.%I default values', t); ok:=true; exception when others then ok:=false; end;
    r := r || jsonb_build_object('t',t,'teste','visitante sem login NAO grava','pass',not ok);
  end loop;
  select count(*) into n from storage.objects where bucket_id='arquivos'; r := r || jsonb_build_object('t','storage','teste','visitante sem login NAO ve arquivos','pass',n=0);
  begin insert into storage.objects (bucket_id,name) values ('arquivos','anon/x.txt'); ok:=true; exception when others then ok:=false; end; r := r || jsonb_build_object('t','storage','teste','visitante sem login NAO envia arquivo','pass',not ok);

  execute 'reset role';
  select jsonb_agg(e) into fails from jsonb_array_elements(r) e where (e->>'pass')::boolean is not true;
  raise exception 'RESULTADO_ISOLAMENTO %', jsonb_build_object('testes',jsonb_array_length(r),'tabelas_entidade',cardinality(ent),'falhas',coalesce(fails,'[]'::jsonb))::text;
end $t$;
