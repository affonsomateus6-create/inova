# INOVA — assinaturas com AbacatePay (checkout + liberação automática)

O INOVA vende 3 planos (Inicial R$ 47, Médio R$ 89, Avançado R$ 137 por mês) em 3 ciclos (Mensal, Semestral −9%, Anual −16%). O pagamento é feito no checkout do **AbacatePay**; o cliente volta para o seu domínio e **o acesso só é liberado quando o webhook autenticado do AbacatePay chega** — nunca pela página de retorno.

## Como funciona

1. A pessoa cria a conta no INOVA e toca em **ASSINAR** (plano + ciclo).
2. O app chama a Edge Function `abacatepay-checkout` (exige login). O **banco** confere plano/ciclo, limita tentativas e devolve o produto do AbacatePay daquele plano+ciclo; a função cria o cliente (e-mail da conta) e o checkout de assinatura e devolve o link `app.abacatepay.com`. O token do checkout vai como `externalId`, então o pagamento sempre cai na conta certa.
3. O cliente paga e volta para `https://inova-blue.vercel.app/?assinatura=retorno`. A tela "Aguardando pagamento" só confere o banco a cada 5 s.
4. O AbacatePay chama `abacatepay-webhook`. A função valida **secret + assinatura HMAC**, evita evento duplicado, acha a conta (token → assinatura → checkout → e-mail confirmado) e grava a assinatura pela função SQL `cakto_aplicar` (o nome `cakto_*` das tabelas/funções foi mantido por compatibilidade; hoje guarda os IDs do AbacatePay).

## O que configurar (uma vez)

1. **Chave de API (secreta)** — AbacatePay → Integrações → chaves. Precisa das permissões de produto e assinatura (criar produto, criar/cancelar assinatura). Guarde em Supabase → Edge Functions → Secrets com o nome **`ABACATEPAY_API_KEY`**. A chave `pk_…` é pública e **não** substitui a secreta; ela não é usada no código.
2. **Segredo do webhook** — invente um texto longo (32+ caracteres). Guarde em Secrets como **`ABACATEPAY_WEBHOOK_SECRET`** e use o **mesmo** texto ao criar o webhook no AbacatePay.
3. **Webhook no AbacatePay** — URL: `https://meykcckydjhqsqupqdhy.supabase.co/functions/v1/abacatepay-webhook`. Eventos: `subscription.completed`, `subscription.renewed`, `subscription.payment_failed`, `subscription.cancelled`, `subscription.trial_started`, `checkout.refunded`, `checkout.disputed`.
4. **Produtos** — entre no INOVA como administrador → aba **Configurações** → botão **Criar produtos no AbacatePay**. Ele cria (ou reaproveita) os 9 produtos `inova-<plano>-<ciclo>` com os preços do banco e grava os IDs. Pode apertar de novo sem duplicar. Também dá para colar o ID de um produto que você já criou no painel do AbacatePay no campo do plano/ciclo.
5. Opcionais (Secrets): `SITE_URL` (padrão `https://inova-blue.vercel.app`), `ABACATEPAY_METODOS` (`CARD` por padrão; `CARD,PIX` só se o Pix Automático estiver ativo na sua conta), `ABACATEPAY_PUBLIC_KEY` (só se o AbacatePay trocar a chave pública da assinatura).

Enquanto `ABACATEPAY_WEBHOOK_SECRET` não existir, o webhook responde 503 e nada é liberado.

## Regras dos eventos

| AbacatePay | O que o INOVA faz |
|---|---|
| `subscription.completed` | 1º pagamento: cria a assinatura e libera o plano (Mensal 1 mês, Semestral 6, Anual 12) |
| `subscription.renewed` | renova o período; tira do atraso |
| `subscription.payment_failed` | marca **em atraso**; o acesso continua até o fim do período pago + tolerância (3 dias, configurável) |
| `subscription.cancelled` | cancela a renovação; o cliente **mantém o acesso até o fim do período já pago**. Se o motivo for reembolso ou disputa, corta o acesso na hora |
| `checkout.refunded` / `checkout.disputed` (de assinatura) | reembolso / chargeback: corta o acesso na hora |
| `subscription.trial_started` | só registra; **não libera** |
| `checkout.completed`, `subscription.plan_changed`, desconhecidos | ignorados (200) |

Segurança e proteção: reenvio do mesmo evento não faz nada duas vezes (chave de idempotência + índice único); produto desconhecido nunca libera acesso (vira alerta no painel do admin); pagamentos e eventos ficam registrados; eventos de teste (`devMode`) são ignorados em produção.

## Cancelamento pelo cliente

O botão "Cancelar" chama `assinatura-acoes` → `POST /v2/subscriptions/cancel`. O status só muda quando o webhook `subscription.cancelled` chegar. Sem a chave de API, o pedido vira "pendente" para você cancelar no painel.

## Como testar sem cobrar de verdade

Use o modo de desenvolvimento do AbacatePay e, **só durante o teste**, crie o Secret `ABACATEPAY_ACEITAR_TESTE=1` (os eventos de teste passam a liberar acesso e geram o alerta "evento de teste"). Depois **apague** esse Secret.

## Arquivos

* `supabase/functions/abacatepay-webhook/` — webhook (logica.mjs, repo.mjs, chave_publica.mjs, index.ts; `verify_jwt` desligado)
* `supabase/functions/abacatepay-checkout/` — cria o checkout (exige login)
* `supabase/functions/abacatepay-setup/` — cria os produtos (só admin)
* `supabase/functions/assinatura-acoes/` — cancelar assinatura / reprocessar evento
* `supabase/migrations/0024_abacatepay.sql` — colunas do checkout e funções do banco
* Testes: `testes/unit_assinaturas.mjs`, `unit_abacatepay_checkout.mjs`, `unit_assinatura_acoes.mjs`, `unit_edge_webhook_wrapper.mjs`, `e2e_assinaturas.cjs`, `e2e_ciclos.cjs`
