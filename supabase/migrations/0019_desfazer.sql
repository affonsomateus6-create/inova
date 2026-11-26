-- DESFAZER a 0019 (só use se algo der errado; NÃO é uma migração automática: rode no SQL Editor do Supabase).
-- Remove as travas e o registro de segurança. Não apaga dados das pessoas. A versão antiga do teste grátis (chaves em texto) é restaurada,
-- mas as "impressões" já convertidas em hash continuam valendo (o hash não volta a ser e-mail).

-- C) plano no servidor
do $$
declare t text;
begin
  foreach t in array array['investimentos', 'custos_producao', 'pedidos_tap', 'fornecedores', 'pedidos', 'precos_compra', 'contas_pagar', 'recebiveis', 'boletos', 'cenarios', 'orcamentos', 'pedidos_venda', 'funcionarios', 'despesas_equipe', 'robo_programacoes', 'robo_envios'] loop
    execute format('drop trigger if exists inova_exigir_plano on public.%I', t);
  end loop;
  foreach t in array array['clientes', 'produtos', 'vendas'] loop
    execute format('drop trigger if exists inova_limite_plano on public.%I', t);
  end loop;
  foreach t in array array['boletos', 'categorias', 'custos_producao', 'despesas_equipe', 'entradas_caixa', 'orcamentos', 'pedidos_venda', 'retiradas_pessoais'] loop
    execute format('drop policy if exists inova_acesso_exigido on public.%I', t);
  end loop;
  foreach t in array array['admins', 'assinatura_config', 'assinatura_planos', 'assinatura_ciclos'] loop
    execute format('drop trigger if exists inova_log_admin on public.%I', t);
  end loop;
end $$;
drop function if exists public.inova_exigir_plano();
drop function if exists public.inova_limite_plano();
drop function if exists public.inova_plano_limitado();
drop function if exists public.inova_limite_do_plano(text, text);

-- D) e-mail do perfil
drop trigger if exists inova_perfil_email on public.perfis;
drop trigger if exists inova_email_mudou on auth.users;
drop function if exists public.inova_perfil_email_confiavel();
drop function if exists public.inova_email_mudou();

-- E/F/H
drop trigger if exists inova_log_perfil on public.perfis;
drop trigger if exists inova_log_assinatura on public.assinaturas;
drop trigger if exists form_respostas_fluxo on public.form_respostas;
drop function if exists public.inova_log_perfil();
drop function if exists public.inova_log_assinatura();
drop function if exists public.inova_log_admin();
drop function if exists public.form_limitar_fluxo();
drop function if exists public.admin_seguranca_eventos(integer, text);
drop function if exists public.admin_seguranca_resumo();
drop function if exists public.hook_verificar_senha(jsonb);
drop function if exists public.inova_excluir_minha_conta();
-- (as tabelas seguranca_eventos, login_tentativas e dominios_descartaveis ficam: só guardam registros; apague-as à mão se quiser)

-- G) teste grátis como era antes (chaves em texto; sem exigência de e-mail confirmado / descartável)
create or replace function public.inova_iniciar_teste() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_rec public.perfis;
  v_cfg public.assinatura_config;
  v_ke text; v_kt text;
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

-- 0020 (complemento)
drop function if exists public.inova_registrar_webhook_recusado(integer, text);
