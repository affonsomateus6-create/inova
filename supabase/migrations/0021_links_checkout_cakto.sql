-- 0021 — Links de pagamento (checkout) da Cakto para cada plano e ciclo, informados pelo dono do app.
-- O "código da oferta" é o final do link (é assim que o webhook reconhece o plano; veja ASSINATURAS-CAKTO.md).
-- Só grava link e código: preços, planos e dos clientes ficam como estão. Pode ser refeita sem problema (idempotente).
update public.assinatura_planos p set checkout_url = v.url, ofertas = array[v.codigo], atualizado_em = now()
  from (values
    ('inicial',  'https://pay.cakto.com.br/w9782h2', 'w9782h2'),
    ('medio',    'https://pay.cakto.com.br/breujqj', 'breujqj'),
    ('avancado', 'https://pay.cakto.com.br/kfhb39v', 'kfhb39v')
  ) as v (plano, url, codigo) where p.plano = v.plano;

update public.assinatura_ciclos c set checkout_url = v.url, ofertas = array[v.codigo], atualizado_em = now()
  from (values
    ('inicial',  'semestral', 'https://pay.cakto.com.br/4gnsi69',            '4gnsi69'),
    ('inicial',  'anual',     'https://pay.cakto.com.br/3e9iu56',            '3e9iu56'),
    ('medio',    'semestral', 'https://pay.cakto.com.br/39gcapd',            '39gcapd'),
    ('medio',    'anual',     'https://pay.cakto.com.br/wizg3pv_1323520',    'wizg3pv_1323520'),
    ('avancado', 'semestral', 'https://pay.cakto.com.br/9xdoypj',            '9xdoypj'),
    ('avancado', 'anual',     'https://pay.cakto.com.br/4ty7vfu',            '4ty7vfu')
  ) as v (plano, ciclo, url, codigo) where c.plano = v.plano and c.ciclo = v.ciclo;
