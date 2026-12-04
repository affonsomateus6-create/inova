-- 0026: novos links de checkout da Cakto (dez/2026). Os produtos antigos foram excluídos na Cakto.
-- Cada linha leva o código da oferta E o id do produto (conferidos pela API da Cakto), para o webhook reconhecer o plano certo.
update public.assinatura_planos p set checkout_url = v.url, ofertas = array[v.oferta], produtos = array[v.produto], atualizado_em = now()
from (values
  ('inicial',  'https://pay.cakto.com.br/b3fywbu', 'b3fywbu', '2c88ec40-b420-4b93-af17-98813a27a5ed'),
  ('medio',    'https://pay.cakto.com.br/jvsgjdw', 'jvsgjdw', 'e1e27eb7-54f7-4009-bc79-774729b5226e'),
  ('avancado', 'https://pay.cakto.com.br/32itjqz_1414110', '32itjqz', '50b21780-80aa-457e-b0c1-fb1c65a4fac9')
) as v(plano, url, oferta, produto) where p.plano = v.plano;

update public.assinatura_ciclos c set checkout_url = v.url, ofertas = array[v.oferta], produtos = array[v.produto], atualizado_em = now()
from (values
  ('inicial',  'semestral', 'https://pay.cakto.com.br/6zbyf33', '6zbyf33', '21454214-f4c6-44bf-9dd6-b39a460fe11a'),
  ('inicial',  'anual',     'https://pay.cakto.com.br/yt625xq', 'yt625xq', '515af8f1-4635-4756-b0f0-d92811440c5b'),
  ('medio',    'semestral', 'https://pay.cakto.com.br/3ew5d3d', '3ew5d3d', '78647b8c-3810-4ff3-ad57-7ca1ba8b5ddb'),
  ('medio',    'anual',     'https://pay.cakto.com.br/32rih7r', '32rih7r', '4591ca38-71aa-4c22-aecb-bd23e12ca787'),
  ('avancado', 'semestral', 'https://pay.cakto.com.br/z6xes2t', 'z6xes2t', '830ff62c-37ba-4fbd-a176-61792e7b370e'),
  ('avancado', 'anual',     'https://pay.cakto.com.br/76yaxgq', '76yaxgq', '4f9fe2fe-0caf-4808-bb6b-8b3f1b067b13')
) as v(plano, ciclo, url, oferta, produto) where c.plano = v.plano and c.ciclo = v.ciclo;
