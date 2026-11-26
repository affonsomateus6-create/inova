-- =====================================================================================================
-- 0017: o plano ANUAL passa a ter 16% de desconto (o Semestral continua com 9%).
--   total anual = arredondar(mensal x 12 x 0,84):   Inicial R$ 473,76 | Médio R$ 897,12 | Avançado R$ 1.380,96
-- Só muda o PREÇO do ciclo anual. Link e código de oferta da Cakto já salvos NÃO são apagados, mas a Cakto
-- amarra o link ao preço: se você já criou ofertas anuais com o valor antigo (9%), crie as novas com o valor
-- novo e cole de novo o link e o código em Clientes e Assinaturas > Configurações.
-- Assinaturas anuais já pagas continuam valendo até o fim do período que a pessoa pagou.
-- =====================================================================================================
update public.assinatura_ciclos c
   set valor_centavos = round(p.valor_centavos * 12 * 0.84)::integer, atualizado_em = now()
  from public.assinatura_planos p
 where c.plano = p.plano and c.ciclo = 'anual';
