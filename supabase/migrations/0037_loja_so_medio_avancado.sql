-- LOJA ONLINE — 0037: a loja só vale a partir do plano Médio (R$ 89) e do Avançado (R$ 137).
-- Mesma regra do app (planoRecursos.js): só quem é ASSINANTE do plano Inicial, com a limitação de plano ligada em assinatura_config,
-- fica sem loja. Teste grátis de 7 dias, Médio e Avançado seguem iguais. Toda leitura/pedido público passa por esta função, então o link de quem é Inicial sai do ar sozinho.
-- Só troca o corpo de uma função existente (create or replace): nada é apagado e os dados da loja ficam guardados para quando a pessoa subir de plano.
create or replace function public.loja_do_slug(p_slug text) returns public.lojas
language sql stable security definer set search_path = '' as $$
  select l.* from public.lojas l
  where l.slug = lower(coalesce(p_slug, '')) and l.ativa
    and exists (
      select 1 from public.perfis p
      where p.user_id = l.user_id
        and (
          (p.assinante_ate > now()
            and not (p.plano = 'inicial' and coalesce((select c.limitar_plano_inicial from public.assinatura_config c limit 1), true)))
          or (coalesce(p.assinante_ate, 'epoch'::timestamptz) <= now() and p.teste_ate > now())
        )
    )
$$;
revoke all on function public.loja_do_slug(text) from public, anon, authenticated;
