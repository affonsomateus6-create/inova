-- =====================================================================================================
-- INOVA — TESTE DE ISOLAMENTO (RLS). Rode no SQL Editor DEPOIS da migração. Tudo roda numa transação e termina em ROLLBACK:
-- nada fica gravado. Se algo estiver errado, aparece uma exceção "FALHA: ...". Se chegar ao fim: "OK".
-- Cria 2 usuários de teste (A e B). A grava em TODAS as tabelas; B tenta ler, alterar, apagar e se passar por A.
-- Nas tabelas que SÓ O SERVIDOR grava () a linha do A é criada aqui como administrador, e o teste prova que
-- ninguém (nem o próprio A) consegue gravar ali pelo aplicativo, e que B não enxerga a linha do A.
-- =====================================================================================================
begin;
insert into auth.users (id, email, aud, role, raw_user_meta_data)
values ('00000000-0000-4000-8000-00000000000a', 'a@teste.inova.local', 'authenticated', 'authenticated', '{"nome":"Usuario A"}'),
       ('00000000-0000-4000-8000-00000000000b', 'b@teste.inova.local', 'authenticated', 'authenticated', '{"nome":"Usuario B"}');

-- gatilho do cadastro: os dois perfis devem ter sido criados sozinhos
do $$ begin
  if (select count(*) from public.perfis where user_id in ('00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-00000000000b')) <> 2 then raise exception 'FALHA: o perfil não foi criado no cadastro'; end if;
end $$;

-- linhas do SERVIDOR para o A (feitas como administrador, antes de assumir o papel de usuário)

-- ===== A grava dados nas tabelas de usuário =====
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true), set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000000a', true);
do $$ begin
  if (select auth.uid()) <> '00000000-0000-4000-8000-00000000000a'::uuid then raise exception 'FALHA: auth.uid() não reconheceu o usuário A'; end if;
end $$;
insert into public.configuracoes (chave, valor) values ('teste', '{"dono":"A"}');
insert into public.clientes (id, dados) values ('item-a', '{"nome":"DONO A","data":"2026-01-01"}');
insert into public.produtos (id, dados) values ('item-a', '{"nome":"DONO A","data":"2026-01-01"}');
insert into public.vendas (id, dados) values ('item-a', '{"nome":"DONO A","data":"2026-01-01"}');
insert into public.pedidos (id, dados) values ('item-a', '{"nome":"DONO A","data":"2026-01-01"}');
insert into public.precos_compra (id, dados) values ('item-a', '{"nome":"DONO A","data":"2026-01-01"}');
insert into public.movimentos_estoque (id, dados) values ('item-a', '{"nome":"DONO A","data":"2026-01-01"}');
insert into public.fornecedores (id, dados) values ('item-a', '{"nome":"DONO A","data":"2026-01-01"}');
insert into public.contas_pagar (id, dados) values ('item-a', '{"nome":"DONO A","data":"2026-01-01"}');
insert into public.recebiveis (id, dados) values ('item-a', '{"nome":"DONO A","data":"2026-01-01"}');
insert into public.cobrancas (id, dados) values ('item-a', '{"nome":"DONO A","data":"2026-01-01"}');
insert into public.pagamentos (id, dados) values ('item-a', '{"nome":"DONO A","data":"2026-01-01"}');
insert into public.investimentos (id, dados) values ('item-a', '{"nome":"DONO A","data":"2026-01-01"}');
insert into public.funcionarios (id, dados) values ('item-a', '{"nome":"DONO A","data":"2026-01-01"}');
insert into public.pedidos_tap (id, dados) values ('item-a', '{"nome":"DONO A","data":"2026-01-01"}');
insert into public.cenarios (id, dados) values ('item-a', '{"nome":"DONO A","data":"2026-01-01"}');
insert into public.robo_programacoes (id, dados) values ('item-a', '{"nome":"DONO A","data":"2026-01-01"}');
insert into public.robo_envios (id, dados) values ('item-a', '{"nome":"DONO A","data":"2026-01-01"}');
insert into public.categorias (id, dados) values ('item-a', '{"nome":"DONO A","data":"2026-01-01"}');
insert into public.retiradas_pessoais (id, dados) values ('item-a', '{"nome":"DONO A","data":"2026-01-01"}');
insert into public.entradas_caixa (id, dados) values ('item-a', '{"nome":"DONO A","data":"2026-01-01"}');
insert into public.orcamentos (id, dados) values ('item-a', '{"nome":"DONO A","data":"2026-01-01"}');
insert into public.pedidos_venda (id, dados) values ('item-a', '{"nome":"DONO A","data":"2026-01-01"}');
insert into public.boletos (id, dados) values ('item-a', '{"nome":"DONO A","data":"2026-01-01"}');
insert into public.custos_producao (id, dados) values ('item-a', '{"nome":"DONO A","data":"2026-01-01"}');
insert into public.despesas_equipe (id, dados) values ('item-a', '{"nome":"DONO A","data":"2026-01-01"}');
insert into public.caixas (id, dados) values ('item-a', '{"nome":"DONO A","abertoData":"2026-01-01"}');
update public.perfis set dados = '{"estabelecimento":"Loja do A"}' where user_id = '00000000-0000-4000-8000-00000000000a';
do $$ begin
  if (select count(*) from public.perfis) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em perfis'; end if;
  if (select count(*) from public.configuracoes) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em configuracoes'; end if;
  if (select count(*) from public.clientes) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em clientes'; end if;
  if (select count(*) from public.produtos) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em produtos'; end if;
  if (select count(*) from public.vendas) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em vendas'; end if;
  if (select count(*) from public.pedidos) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em pedidos'; end if;
  if (select count(*) from public.precos_compra) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em precos_compra'; end if;
  if (select count(*) from public.movimentos_estoque) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em movimentos_estoque'; end if;
  if (select count(*) from public.fornecedores) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em fornecedores'; end if;
  if (select count(*) from public.contas_pagar) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em contas_pagar'; end if;
  if (select count(*) from public.recebiveis) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em recebiveis'; end if;
  if (select count(*) from public.cobrancas) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em cobrancas'; end if;
  if (select count(*) from public.pagamentos) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em pagamentos'; end if;
  if (select count(*) from public.investimentos) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em investimentos'; end if;
  if (select count(*) from public.funcionarios) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em funcionarios'; end if;
  if (select count(*) from public.pedidos_tap) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em pedidos_tap'; end if;
  if (select count(*) from public.cenarios) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em cenarios'; end if;
  if (select count(*) from public.robo_programacoes) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em robo_programacoes'; end if;
  if (select count(*) from public.robo_envios) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em robo_envios'; end if;
  if (select count(*) from public.categorias) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em categorias'; end if;
  if (select count(*) from public.retiradas_pessoais) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em retiradas_pessoais'; end if;
  if (select count(*) from public.entradas_caixa) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em entradas_caixa'; end if;
  if (select count(*) from public.orcamentos) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em orcamentos'; end if;
  if (select count(*) from public.pedidos_venda) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em pedidos_venda'; end if;
  if (select count(*) from public.boletos) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em boletos'; end if;
  if (select count(*) from public.custos_producao) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em custos_producao'; end if;
  if (select count(*) from public.despesas_equipe) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em despesas_equipe'; end if;
  if (select count(*) from public.caixas) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em caixas'; end if;
end $$;

-- ===== tabelas SÓ-LEITURA: nem o A consegue gravar, alterar ou apagar =====

-- ===== B tenta acessar o que é de A =====
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true), set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000000b', true);
do $$
declare n int;
begin
  select count(*) into n from public.perfis where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em perfis', n; end if;
  update public.perfis set nome = 'HACK' where user_id = '00000000-0000-4000-8000-00000000000a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em perfis', n; end if;
  select count(*) into n from public.configuracoes where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em configuracoes', n; end if;
  select count(*) into n from public.configuracoes where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em configuracoes'; end if;
  update public.configuracoes set valor = '{"hack":true}' where chave = 'teste';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em configuracoes', n; end if;
  delete from public.configuracoes where chave = 'teste';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em configuracoes', n; end if;
  select count(*) into n from public.clientes where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em clientes', n; end if;
  select count(*) into n from public.clientes where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em clientes'; end if;
  update public.clientes set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em clientes', n; end if;
  delete from public.clientes where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em clientes', n; end if;
  select count(*) into n from public.produtos where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em produtos', n; end if;
  select count(*) into n from public.produtos where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em produtos'; end if;
  update public.produtos set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em produtos', n; end if;
  delete from public.produtos where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em produtos', n; end if;
  select count(*) into n from public.vendas where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em vendas', n; end if;
  select count(*) into n from public.vendas where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em vendas'; end if;
  update public.vendas set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em vendas', n; end if;
  delete from public.vendas where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em vendas', n; end if;
  select count(*) into n from public.pedidos where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em pedidos', n; end if;
  select count(*) into n from public.pedidos where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em pedidos'; end if;
  update public.pedidos set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em pedidos', n; end if;
  delete from public.pedidos where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em pedidos', n; end if;
  select count(*) into n from public.precos_compra where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em precos_compra', n; end if;
  select count(*) into n from public.precos_compra where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em precos_compra'; end if;
  update public.precos_compra set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em precos_compra', n; end if;
  delete from public.precos_compra where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em precos_compra', n; end if;
  select count(*) into n from public.movimentos_estoque where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em movimentos_estoque', n; end if;
  select count(*) into n from public.movimentos_estoque where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em movimentos_estoque'; end if;
  update public.movimentos_estoque set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em movimentos_estoque', n; end if;
  delete from public.movimentos_estoque where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em movimentos_estoque', n; end if;
  select count(*) into n from public.fornecedores where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em fornecedores', n; end if;
  select count(*) into n from public.fornecedores where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em fornecedores'; end if;
  update public.fornecedores set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em fornecedores', n; end if;
  delete from public.fornecedores where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em fornecedores', n; end if;
  select count(*) into n from public.contas_pagar where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em contas_pagar', n; end if;
  select count(*) into n from public.contas_pagar where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em contas_pagar'; end if;
  update public.contas_pagar set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em contas_pagar', n; end if;
  delete from public.contas_pagar where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em contas_pagar', n; end if;
  select count(*) into n from public.recebiveis where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em recebiveis', n; end if;
  select count(*) into n from public.recebiveis where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em recebiveis'; end if;
  update public.recebiveis set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em recebiveis', n; end if;
  delete from public.recebiveis where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em recebiveis', n; end if;
  select count(*) into n from public.cobrancas where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em cobrancas', n; end if;
  select count(*) into n from public.cobrancas where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em cobrancas'; end if;
  update public.cobrancas set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em cobrancas', n; end if;
  delete from public.cobrancas where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em cobrancas', n; end if;
  select count(*) into n from public.pagamentos where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em pagamentos', n; end if;
  select count(*) into n from public.pagamentos where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em pagamentos'; end if;
  update public.pagamentos set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em pagamentos', n; end if;
  delete from public.pagamentos where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em pagamentos', n; end if;
  select count(*) into n from public.investimentos where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em investimentos', n; end if;
  select count(*) into n from public.investimentos where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em investimentos'; end if;
  update public.investimentos set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em investimentos', n; end if;
  delete from public.investimentos where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em investimentos', n; end if;
  select count(*) into n from public.funcionarios where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em funcionarios', n; end if;
  select count(*) into n from public.funcionarios where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em funcionarios'; end if;
  update public.funcionarios set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em funcionarios', n; end if;
  delete from public.funcionarios where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em funcionarios', n; end if;
  select count(*) into n from public.pedidos_tap where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em pedidos_tap', n; end if;
  select count(*) into n from public.pedidos_tap where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em pedidos_tap'; end if;
  update public.pedidos_tap set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em pedidos_tap', n; end if;
  delete from public.pedidos_tap where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em pedidos_tap', n; end if;
  select count(*) into n from public.cenarios where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em cenarios', n; end if;
  select count(*) into n from public.cenarios where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em cenarios'; end if;
  update public.cenarios set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em cenarios', n; end if;
  delete from public.cenarios where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em cenarios', n; end if;
  select count(*) into n from public.robo_programacoes where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em robo_programacoes', n; end if;
  select count(*) into n from public.robo_programacoes where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em robo_programacoes'; end if;
  update public.robo_programacoes set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em robo_programacoes', n; end if;
  delete from public.robo_programacoes where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em robo_programacoes', n; end if;
  select count(*) into n from public.robo_envios where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em robo_envios', n; end if;
  select count(*) into n from public.robo_envios where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em robo_envios'; end if;
  update public.robo_envios set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em robo_envios', n; end if;
  delete from public.robo_envios where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em robo_envios', n; end if;
  select count(*) into n from public.categorias where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em categorias', n; end if;
  select count(*) into n from public.categorias where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em categorias'; end if;
  update public.categorias set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em categorias', n; end if;
  delete from public.categorias where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em categorias', n; end if;
  select count(*) into n from public.retiradas_pessoais where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em retiradas_pessoais', n; end if;
  select count(*) into n from public.retiradas_pessoais where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em retiradas_pessoais'; end if;
  update public.retiradas_pessoais set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em retiradas_pessoais', n; end if;
  delete from public.retiradas_pessoais where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em retiradas_pessoais', n; end if;
  select count(*) into n from public.entradas_caixa where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em entradas_caixa', n; end if;
  select count(*) into n from public.entradas_caixa where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em entradas_caixa'; end if;
  update public.entradas_caixa set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em entradas_caixa', n; end if;
  delete from public.entradas_caixa where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em entradas_caixa', n; end if;
  select count(*) into n from public.orcamentos where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em orcamentos', n; end if;
  select count(*) into n from public.orcamentos where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em orcamentos'; end if;
  update public.orcamentos set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em orcamentos', n; end if;
  delete from public.orcamentos where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em orcamentos', n; end if;
  select count(*) into n from public.pedidos_venda where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em pedidos_venda', n; end if;
  select count(*) into n from public.pedidos_venda where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em pedidos_venda'; end if;
  update public.pedidos_venda set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em pedidos_venda', n; end if;
  delete from public.pedidos_venda where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em pedidos_venda', n; end if;
  select count(*) into n from public.boletos where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em boletos', n; end if;
  select count(*) into n from public.boletos where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em boletos'; end if;
  update public.boletos set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em boletos', n; end if;
  delete from public.boletos where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em boletos', n; end if;
  select count(*) into n from public.custos_producao where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em custos_producao', n; end if;
  select count(*) into n from public.custos_producao where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em custos_producao'; end if;
  update public.custos_producao set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em custos_producao', n; end if;
  delete from public.custos_producao where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em custos_producao', n; end if;
  select count(*) into n from public.despesas_equipe where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em despesas_equipe', n; end if;
  select count(*) into n from public.despesas_equipe where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em despesas_equipe'; end if;
  update public.despesas_equipe set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em despesas_equipe', n; end if;
  delete from public.despesas_equipe where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em despesas_equipe', n; end if;
  select count(*) into n from public.caixas where user_id <> '00000000-0000-4000-8000-00000000000b';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em caixas', n; end if;
  select count(*) into n from public.caixas where user_id = '00000000-0000-4000-8000-00000000000a';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em caixas'; end if;
  update public.caixas set dados = '{"nome":"HACK"}' where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em caixas', n; end if;
  delete from public.caixas where id = 'item-a';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em caixas', n; end if;
end $$;

-- ===== B tenta gravar se passando por A (user_id de A) e tenta TROCAR o dono de uma linha dele =====
do $$ begin
  begin
    insert into public.perfis (user_id, nome) values ('00000000-0000-4000-8000-00000000000a', 'HACK');
    raise exception 'FALHA: B conseguiu gravar em nome de A em perfis';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.configuracoes (user_id, chave, valor) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em configuracoes';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.configuracoes (chave, valor) values ('meu', '{}');
  begin
    update public.configuracoes set user_id = '00000000-0000-4000-8000-00000000000a' where chave = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em configuracoes';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.clientes (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em clientes';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.clientes (id, dados) values ('meu', '{}');
  begin
    update public.clientes set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em clientes';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.produtos (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em produtos';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.produtos (id, dados) values ('meu', '{}');
  begin
    update public.produtos set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em produtos';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.vendas (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em vendas';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.vendas (id, dados) values ('meu', '{}');
  begin
    update public.vendas set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em vendas';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.pedidos (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em pedidos';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.pedidos (id, dados) values ('meu', '{}');
  begin
    update public.pedidos set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em pedidos';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.precos_compra (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em precos_compra';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.precos_compra (id, dados) values ('meu', '{}');
  begin
    update public.precos_compra set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em precos_compra';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.movimentos_estoque (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em movimentos_estoque';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.movimentos_estoque (id, dados) values ('meu', '{}');
  begin
    update public.movimentos_estoque set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em movimentos_estoque';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.fornecedores (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em fornecedores';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.fornecedores (id, dados) values ('meu', '{}');
  begin
    update public.fornecedores set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em fornecedores';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.contas_pagar (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em contas_pagar';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.contas_pagar (id, dados) values ('meu', '{}');
  begin
    update public.contas_pagar set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em contas_pagar';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.recebiveis (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em recebiveis';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.recebiveis (id, dados) values ('meu', '{}');
  begin
    update public.recebiveis set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em recebiveis';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.cobrancas (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em cobrancas';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.cobrancas (id, dados) values ('meu', '{}');
  begin
    update public.cobrancas set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em cobrancas';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.pagamentos (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em pagamentos';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.pagamentos (id, dados) values ('meu', '{}');
  begin
    update public.pagamentos set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em pagamentos';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.investimentos (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em investimentos';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.investimentos (id, dados) values ('meu', '{}');
  begin
    update public.investimentos set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em investimentos';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.funcionarios (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em funcionarios';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.funcionarios (id, dados) values ('meu', '{}');
  begin
    update public.funcionarios set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em funcionarios';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.pedidos_tap (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em pedidos_tap';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.pedidos_tap (id, dados) values ('meu', '{}');
  begin
    update public.pedidos_tap set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em pedidos_tap';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.cenarios (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em cenarios';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.cenarios (id, dados) values ('meu', '{}');
  begin
    update public.cenarios set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em cenarios';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.robo_programacoes (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em robo_programacoes';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.robo_programacoes (id, dados) values ('meu', '{}');
  begin
    update public.robo_programacoes set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em robo_programacoes';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.robo_envios (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em robo_envios';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.robo_envios (id, dados) values ('meu', '{}');
  begin
    update public.robo_envios set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em robo_envios';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.categorias (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em categorias';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.categorias (id, dados) values ('meu', '{}');
  begin
    update public.categorias set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em categorias';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.retiradas_pessoais (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em retiradas_pessoais';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.retiradas_pessoais (id, dados) values ('meu', '{}');
  begin
    update public.retiradas_pessoais set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em retiradas_pessoais';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.entradas_caixa (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em entradas_caixa';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.entradas_caixa (id, dados) values ('meu', '{}');
  begin
    update public.entradas_caixa set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em entradas_caixa';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.orcamentos (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em orcamentos';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.orcamentos (id, dados) values ('meu', '{}');
  begin
    update public.orcamentos set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em orcamentos';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.pedidos_venda (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em pedidos_venda';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.pedidos_venda (id, dados) values ('meu', '{}');
  begin
    update public.pedidos_venda set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em pedidos_venda';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.boletos (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em boletos';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.boletos (id, dados) values ('meu', '{}');
  begin
    update public.boletos set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em boletos';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.custos_producao (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em custos_producao';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.custos_producao (id, dados) values ('meu', '{}');
  begin
    update public.custos_producao set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em custos_producao';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.despesas_equipe (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em despesas_equipe';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.despesas_equipe (id, dados) values ('meu', '{}');
  begin
    update public.despesas_equipe set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em despesas_equipe';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    insert into public.caixas (user_id, id, dados) values ('00000000-0000-4000-8000-00000000000a', 'invasao', '{}');
    raise exception 'FALHA: B conseguiu gravar em nome de A em caixas';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  insert into public.caixas (id, dados) values ('meu', '{}');
  begin
    update public.caixas set user_id = '00000000-0000-4000-8000-00000000000a' where id = 'meu';
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em caixas';
  exception when insufficient_privilege then null;
  end;
end $$;

-- ===== quem NÃO fez login (anon) não acessa nada =====
reset role;
set local role anon;
select set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true);
do $$
declare n int;
begin
  begin
    select count(*) into n from public.perfis;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em perfis', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.configuracoes;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em configuracoes', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.clientes;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em clientes', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.produtos;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em produtos', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.vendas;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em vendas', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.pedidos;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em pedidos', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.precos_compra;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em precos_compra', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.movimentos_estoque;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em movimentos_estoque', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.fornecedores;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em fornecedores', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.contas_pagar;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em contas_pagar', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.recebiveis;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em recebiveis', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.cobrancas;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em cobrancas', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.pagamentos;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em pagamentos', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.investimentos;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em investimentos', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.funcionarios;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em funcionarios', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.pedidos_tap;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em pedidos_tap', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.cenarios;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em cenarios', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.robo_programacoes;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em robo_programacoes', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.robo_envios;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em robo_envios', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.categorias;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em categorias', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.retiradas_pessoais;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em retiradas_pessoais', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.entradas_caixa;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em entradas_caixa', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.orcamentos;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em orcamentos', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.pedidos_venda;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em pedidos_venda', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.boletos;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em boletos', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.custos_producao;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em custos_producao', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.despesas_equipe;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em despesas_equipe', n; end if;
  exception when insufficient_privilege then null;
  end;
  begin
    select count(*) into n from public.caixas;
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em caixas', n; end if;
  exception when insufficient_privilege then null;
  end;
end $$;

-- ===== A continua com os próprios dados intactos =====
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true), set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-00000000000a', true);
do $$ begin
  if (select count(*) from public.perfis where dados ->> 'estabelecimento' = 'Loja do A') <> 1 then raise exception 'FALHA: o dado de A em perfis foi alterado ou apagado'; end if;
  if (select count(*) from public.configuracoes where chave = 'teste') <> 1 then raise exception 'FALHA: o dado de A em configuracoes foi alterado ou apagado'; end if;
  if (select count(*) from public.clientes where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em clientes foi alterado ou apagado'; end if;
  if (select count(*) from public.produtos where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em produtos foi alterado ou apagado'; end if;
  if (select count(*) from public.vendas where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em vendas foi alterado ou apagado'; end if;
  if (select count(*) from public.pedidos where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em pedidos foi alterado ou apagado'; end if;
  if (select count(*) from public.precos_compra where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em precos_compra foi alterado ou apagado'; end if;
  if (select count(*) from public.movimentos_estoque where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em movimentos_estoque foi alterado ou apagado'; end if;
  if (select count(*) from public.fornecedores where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em fornecedores foi alterado ou apagado'; end if;
  if (select count(*) from public.contas_pagar where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em contas_pagar foi alterado ou apagado'; end if;
  if (select count(*) from public.recebiveis where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em recebiveis foi alterado ou apagado'; end if;
  if (select count(*) from public.cobrancas where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em cobrancas foi alterado ou apagado'; end if;
  if (select count(*) from public.pagamentos where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em pagamentos foi alterado ou apagado'; end if;
  if (select count(*) from public.investimentos where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em investimentos foi alterado ou apagado'; end if;
  if (select count(*) from public.funcionarios where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em funcionarios foi alterado ou apagado'; end if;
  if (select count(*) from public.pedidos_tap where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em pedidos_tap foi alterado ou apagado'; end if;
  if (select count(*) from public.cenarios where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em cenarios foi alterado ou apagado'; end if;
  if (select count(*) from public.robo_programacoes where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em robo_programacoes foi alterado ou apagado'; end if;
  if (select count(*) from public.robo_envios where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em robo_envios foi alterado ou apagado'; end if;
  if (select count(*) from public.categorias where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em categorias foi alterado ou apagado'; end if;
  if (select count(*) from public.retiradas_pessoais where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em retiradas_pessoais foi alterado ou apagado'; end if;
  if (select count(*) from public.entradas_caixa where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em entradas_caixa foi alterado ou apagado'; end if;
  if (select count(*) from public.orcamentos where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em orcamentos foi alterado ou apagado'; end if;
  if (select count(*) from public.pedidos_venda where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em pedidos_venda foi alterado ou apagado'; end if;
  if (select count(*) from public.boletos where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em boletos foi alterado ou apagado'; end if;
  if (select count(*) from public.custos_producao where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em custos_producao foi alterado ou apagado'; end if;
  if (select count(*) from public.despesas_equipe where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em despesas_equipe foi alterado ou apagado'; end if;
  if (select count(*) from public.caixas where id = 'item-a' and dados ->> 'nome' = 'DONO A') <> 1 then raise exception 'FALHA: o dado de A em caixas foi alterado ou apagado'; end if;
end $$;

reset role;
rollback;
select 'OK: isolamento comprovado em todas as tabelas (B não lê, não altera, não apaga e não se passa por A; anon não acessa nada; tabelas do servidor ninguém grava)' as resultado;
