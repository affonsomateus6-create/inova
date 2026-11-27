-- 0022 — TODOS OS PLANOS SEM LIMITE de clientes, produtos e vendas por mês.
-- Antes: Inicial 30/20/50 e Médio 70/35/100 (a trava ficava em inova_limite_plano, ligada por 0019/0020).
-- Agora a trava existe mas deixa tudo passar (os gatilhos continuam instalados; só a contagem saiu).
-- As travas de TELA por plano (Médio = Investimentos/Custos/Cartão; Avançado = Fornecedores, Orçamentos, Equipe...) NÃO mudam.
-- Para voltar a limitar: reaplicar o corpo de inova_limite_plano da migração 0020.
create or replace function public.inova_limite_plano() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  return new;
end $$;
revoke all on function public.inova_limite_plano() from public, anon, authenticated;
