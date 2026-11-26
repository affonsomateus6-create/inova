# INOVA — Vendas, assinaturas e liberação automática (Cakto + Supabase)

Este é o guia do que **você** precisa fazer. O código, o banco e as duas funções já estão prontos e publicados no seu projeto Supabase
(`meykcckydjhqsqupqdhy`, "inova01"). O que falta depende de contas e senhas que só você tem (Cakto e painel do Supabase).

> **Regra de ouro:** só o **webhook assinado da Cakto** libera acesso. Voltar da página de pagamento, trocar dados no navegador ou
> mexer no app **nunca** libera plano. A tela "Aguardando pagamento" só consulta o banco; quem libera é o servidor.

---

## 0. Como funciona (resumo de 30 segundos)

1. Pessoa abre o link (site ou WhatsApp) → cria conta (nome, e-mail, telefone, senha). A **origem** (`site` ou `whatsapp`) fica gravada.
2. Vê os três planos lado a lado, com o que cada um inclui (Inicial: até 30 clientes, 20 produtos e 50 vendas/mês, fiado e painel; Médio: até 70 clientes, 35 produtos e 100 vendas/mês, financeiro e scanner; Avançado: tudo, sem limites): **Inicial R$ 47/mês, Médio R$ 89/mês e Avançado R$ 137/mês** (ou o teste grátis de 7 dias, se estiver habilitado e ela ainda não usou).
3. Escolhe **Mensal, Semestral ou Anual** no topo da tela de planos e toca em **ASSINAR** no plano → o app pede ao banco um *checkout* (um código ligado ao usuário e ao plano/ciclo) e **abre direto o pagamento da Cakto** (não há mais tela intermediária)
4. Paga. A Cakto envia o aviso (webhook) para a função `cakto-webhook`, que confere a assinatura, acha o cliente, grava a assinatura e o pagamento
   e só então marca o acesso no banco.
5. A tela de espera percebe (consulta a cada 5 s) e abre o painel sozinha. Renovações, recusas, cancelamentos e reembolsos seguem o mesmo caminho.

Origem dos links:

| Canal | Link |
|---|---|
| Página de vendas | `https://inova01.vercel.app/?origem=site` (ou sem nada; o padrão é "site"). O botão "Começar agora" deve apontar para `https://inova01.vercel.app/?cadastro=1` |
| WhatsApp (X1) | `https://inova01.vercel.app/?origem=whatsapp` |

O app guarda a origem do link e a leva até o cadastro e o checkout.

---

## 1. Migrations (banco de dados)

**O que fazer: nada, já foi aplicado** ao projeto `inova01`. Os arquivos ficam no repositório, em `supabase/migrations/`:

* `0011_assinaturas_cakto.sql` — tabelas (assinaturas, pagamentos, eventos, checkouts, testes, admins, config, planos), regras RLS e funções.
* `0012_acesso_limitar_inicial.sql` — informa ao app se os planos têm recursos limitados.
* `0014_tres_planos.sql` — plano Médio (R$ 89) e novos preços: Inicial R$ 47, Médio R$ 89, Avançado R$ 137; links antigos da Cakto apagados.

Para conferir: Supabase → **Database → Migrations** (devem aparecer `assinaturas_cakto`, `acesso_limitar_inicial` e `tres_planos`).
Se algum dia criar um projeto novo, rode os arquivos `0001` … `0012` em ordem em **SQL Editor**.

Seus dados antigos não foram apagados nem alterados (testado: mesma quantidade de perfis antes e depois).

## 2. Tornar você o administrador (1 minuto)

A área **Clientes e Assinaturas** só aparece para administradores. Ninguém vira administrador pelo app — só pelo SQL.

1. Crie sua conta normalmente no INOVA (use o e-mail que quer como administrador).
2. Supabase → **SQL Editor** → cole (trocando pelo seu e-mail) e clique em **Run**:

```sql
insert into public.admins (user_id)
select id from auth.users where email = 'SEU-EMAIL-AQUI'
on conflict do nothing;
```

3. Abra o INOVA → **Configurações → Clientes e Assinaturas**.

## 3. Secrets (senhas das funções)

Secrets ficam **só** no Supabase, nunca no código nem no navegador. Supabase → **Edge Functions → Secrets** (ou *Project Settings → Edge Functions*).

| Secret | Obrigatório? | Para que serve | Onde pegar |
|---|---|---|---|
| `CAKTO_WEBHOOK_SECRET` | **Sim** | Conferir que o aviso veio mesmo da Cakto | Painel da Cakto, ao criar o webhook (passo 5) |
| `CAKTO_CLIENT_ID` e `CAKTO_CLIENT_SECRET` | Opcional | Cancelar a assinatura **na Cakto** quando o cliente pedir | Cakto → Integrações → API (passo 4) |
| `CAKTO_TOLERANCIA_SEG` | Opcional | Janela de tempo aceita no aviso (padrão 86400 s = 24 h) | Não precisa mexer |

As outras chaves (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`) o Supabase já injeta nas funções sozinho.
**Nunca** cole o secret em chat, e-mail, print ou GitHub.

Sem `CAKTO_CLIENT_ID/SECRET` o botão "Solicitar cancelamento" do cliente **continua funcionando**: vira um *pedido* que aparece para você em
Clientes e Assinaturas, e você cancela na Cakto. Com as credenciais, o cancelamento é automático.

## 4. Credenciais da API da Cakto (opcional, só para cancelamento automático)

1. Entre em **app.cakto.com.br**.
2. Menu **Integrações** → **API** → **Criar credencial** (nome sugerido: `INOVA`).
3. Marque as permissões de **assinaturas/pedidos** (ler e cancelar). Copie **Client ID** e **Client Secret**.
4. Cole em Supabase → Edge Functions → Secrets como `CAKTO_CLIENT_ID` e `CAKTO_CLIENT_SECRET`.

> Os nomes exatos dos menus podem mudar na Cakto. Se não achar, procure por "API" ou "Credenciais" em Integrações/Configurações.
> Eu não consegui entrar na sua conta Cakto, então **este passo não foi testado com a Cakto real**.

## 5. Publicar as Edge Functions

**Já estão publicadas** (ACTIVE) no seu projeto:

| Função | Para quê | JWT |
|---|---|---|
| `cakto-webhook` | Recebe os avisos da Cakto | desligado (a Cakto não tem login; a função valida a assinatura HMAC) |
| `assinatura-acoes` | Cliente pede cancelamento; admin vincula/reprocessa evento | ligado |

Conferir: Supabase → **Edge Functions**. Se precisar publicar de novo pelo computador:

```bash
supabase functions deploy cakto-webhook --no-verify-jwt --project-ref meykcckydjhqsqupqdhy
supabase functions deploy assinatura-acoes --project-ref meykcckydjhqsqupqdhy
```

## 6. Criar o webhook na Cakto

1. **app.cakto.com.br** → **Integrações** → **Webhooks** → **Novo webhook**.
2. **URL:** `https://meykcckydjhqsqupqdhy.supabase.co/functions/v1/cakto-webhook`
3. **Produtos:** marque **os três** planos (Inicial, Médio e Avançado).
4. **Eventos:** marque todos que existirem na lista:
   * `purchase_approved`, `purchase_refused`
   * `subscription_created`, `subscription_renewed`, `subscription_renewal_refused`, `subscription_late`, `subscription_late_recovered`
   * `subscription_canceled`, `subscription_paused`, `subscription_resumed`
   * `refund`, `refund_requested`, `chargeback`
   * `pix_gerado`, `boleto_gerado`, `picpay_gerado` (só ficam no histórico)
5. Salve e **copie o "secret" do webhook**. Cole em Supabase → Secrets como `CAKTO_WEBHOOK_SECRET`.
6. Depois de salvar o secret, **espere 1 minuto** (a função lê o secret ao iniciar).

### Criar as 3 ofertas e colar os links
Os links antigos eram de R$ 89,90 e R$ 175,00, então **foram apagados** do banco (migration `0014`): enquanto não houver link, o app responde "o pagamento deste plano ainda não foi configurado" e ninguém é cobrado pelo valor errado.

1. Na Cakto, crie uma oferta de assinatura **mensal** para cada plano: **Inicial R$ 47,00**, **Médio R$ 89,00** e **Avançado R$ 137,00**.
2. No INOVA → **Clientes e Assinaturas → Configurações**, em cada plano cole o **link de pagamento** (`https://pay.cakto.com.br/...`) e o **código da oferta** (o final do link) em "IDs das ofertas". Salve cada plano.

### Ofertas Semestral (9%) e Anual (16% de desconto)
A Cakto amarra o link ao preço, então para cada plano você cria mais **duas ofertas de assinatura** (recorrência de 6 e de 12 meses) com estes valores (Semestral: mensal × 6 × 0,91; Anual: mensal × 12 × 0,84):

| Plano | Semestral (6 meses) | Anual (12 meses) |
|---|---|---|
| Inicial | R$ 256,62 | R$ 473,76 |
| Médio | R$ 485,94 | R$ 897,12 |
| Avançado | R$ 748,02 | R$ 1.380,96 |

> **Atenção:** o desconto do Anual passou de 9% para 16%. Se você já criou as ofertas anuais na Cakto com os valores antigos (R$ 513,24 / 971,88 / 1.496,04), **crie ofertas novas com os valores acima** e troque o link e o código em Configurações; o app mostra o preço novo, mas quem paga é o valor da oferta da Cakto.

No INOVA → **Clientes e Assinaturas → Configurações**, em cada plano aparecem os blocos **Semestral** e **Anual**: cole o link e o código da oferta e salve. Enquanto o link de um ciclo estiver vazio, o app responde "pagamento ainda não configurado" para aquele ciclo (os demais continuam funcionando). **Importante:** o código da oferta de cada ciclo precisa começar diferente dos demais (o webhook reconhece o plano pelo código da oferta, ou pela parte antes do "_").

No INOVA → **Clientes e Assinaturas → Configurações** confira cada plano. O campo "Ofertas/produtos" precisa conter o **código da oferta/produto
que a Cakto manda no aviso**. Se o código vier diferente, o aviso **não libera ninguém** (vira Alerta); basta corrigir o campo e usar **Reprocessar**.

## 7. Como testar (sem gastar muito)

1. **Teste do aviso (sem pagar):** na Cakto, no webhook, use **Testar/Enviar evento de teste**. Olhe no histórico de entregas da própria Cakto: deve aparecer
   resposta **200**. Se aparecer **401**, o `CAKTO_WEBHOOK_SECRET` está diferente do secret do webhook. Um evento de teste não pertence a nenhum cliente real,
   então ele **não libera ninguém**: pode aparecer em **Clientes e Assinaturas → Alertas** como "sem vínculo" — isso é normal.
2. **Compra real de verdade (a prova final):** crie uma conta de teste com outro e-mail, escolha o plano **Inicial** (R$ 47), pague de verdade
   (Pix é o mais rápido) e **não feche a tela de espera**.
3. Em até ~1 minuto o INOVA deve abrir o painel **sozinho**. Se abrir: a liberação automática está funcionando.
4. Confirme em **Clientes e Assinaturas → Clientes**: situação **Ativa**, plano **Inicial**, origem correta, e o pagamento no histórico do cliente.
5. Peça o **reembolso** dessa compra na Cakto: o acesso deve ser cortado e a situação virar **Reembolsada** (testa o fim do ciclo).
6. Repita com o link `?origem=whatsapp` para conferir que a venda aparece como **WhatsApp** no resumo.

### Como confirmar que o pagamento libera o acesso automaticamente
* Na tela do cliente: ela abre o painel sozinha (ou em **Meu Plano** aparece "Ativa").
* No admin: **Clientes** → abra o cliente → linha do tempo mostra "pagamento aprovado" e "acesso liberado até …".
* Se **não** abrir: vá em **Alertas** (pode ser oferta desconhecida ou cliente sem vínculo), e em Supabase → **Edge Functions → cakto-webhook → Logs**
  veja se o aviso chegou. Na Cakto, o histórico de entregas do webhook mostra o código de resposta (200 = ok, 401 = secret errado).

## 8. O que cada evento faz

| Evento | Resultado |
|---|---|
| Compra aprovada / assinatura criada | Ativa o plano comprado (1 período) |
| Renovação aprovada | Estende o prazo e mantém o acesso |
| Cobrança recusada / assinatura em atraso | Marca **Em atraso**, registra e **mantém o acesso** durante a tolerância (padrão 3 dias; ajustável em Configurações) |
| Pagamento recuperado | Volta para **Ativa** |
| Cancelamento | **Cancelada**, sem nova cobrança; acesso **até o fim do período já pago** |
| Pausa / retomada | Pausa corta ao fim do período pago; retomada reativa |
| Reembolso | **Reembolsada** e acesso cortado |
| Chargeback | **Contestada** e acesso cortado (política de segurança) |
| Aviso repetido | Ignorado (não duplica pagamento nem prazo) |
| Aviso fora de ordem | Guardado/aplicado sem desfazer um estado mais novo; conflito de versão é refeito |
| Assinatura/secret inválido | 401, nada é gravado |

## 9. Teste grátis de 7 dias

* Fica em **Configurações** (liga/desliga e quantos dias). Cada pessoa só tem **um** teste (por e-mail, ignorando pontos/"+" do Gmail, e por telefone).
* O cliente **não consegue** alterar o próprio teste (testado direto no banco: `permission denied`).
* Não é obrigatório: quem quer comprar direto vê só os planos.
* Terminou o teste: o app pede a contratação; **nenhum dado é apagado**.
* Você acompanha em **Clientes e Assinaturas** (em teste / próximos do fim / expirados) e pode liberar/negar teste a um cliente.

## 10. Ajustes finais no Supabase (5 minutos)

1. **Authentication → URL Configuration:** *Site URL* = `https://inova01.vercel.app`; em *Redirect URLs* adicione `https://inova01.vercel.app/**`.
2. **Authentication → Providers → Email:** decida se exige confirmação de e-mail. Se exigir, a pessoa confirma no e-mail e depois volta ao fluxo.
3. **Authentication → Sign In / Providers → Password protection:** ligue **Leaked password protection** (o verificador do Supabase avisou que está desligado).
4. Login com Google/Facebook (pedido antigo) continua dependendo de você criar os apps nesses serviços e ligá-los em **Authentication → Providers**.

## 11. Limites que você precisa saber (honestidade)

* **Nada foi testado com a Cakto real nem com pagamento real.** Os testes usam avisos montados com os nomes de campo da documentação da Cakto.
  Por isso o **passo 7 (compra real pequena)** é obrigatório antes de divulgar.
* O código de oferta e o retorno do `sck`/`callback` (que liga o pagamento ao usuário) **podem variar**. Se o aviso não trouxer esse código, o sistema tenta
  ligar pelo **e-mail confirmado**; se também falhar, o pagamento fica como **vínculo pendente** (Alertas) e você usa o botão **Vincular** — nunca libera por palpite.
* **Upgrade (Inicial → Médio/Avançado, Médio → Avançado)** cria uma segunda assinatura na Cakto. O sistema mostra o alerta; você cancela a antiga manualmente.
* O limite de recursos dos planos Inicial e Médio é aplicado **no app** (esconde/bloqueia telas). Os dados do cliente seguem protegidos por RLS por conta.
* Anti-abuso do teste: e-mail e telefone. Quem usar e-mail e telefone novos consegue outro teste (não existe forma 100% segura sem cartão).
* A versão de demonstração usa Supabase simulado; só o app publicado na Vercel conversa com o banco real.

## 12. Checklist rápido

- [ ] Virar admin (passo 2)
- [ ] `CAKTO_WEBHOOK_SECRET` colocado nos Secrets (passos 3 e 6)
- [ ] Webhook criado com a URL certa, 2 produtos e todos os eventos (passo 6)
- [ ] (Opcional) `CAKTO_CLIENT_ID` / `CAKTO_CLIENT_SECRET` (passo 4)
- [ ] Ofertas conferidas em Configurações (passo 6)
- [ ] URL do site / redirect no Supabase e proteção de senha vazada (passo 10)
- [ ] Compra real pequena + reembolso (passo 7)
- [ ] Botão "Começar agora" da página de vendas apontando para `?cadastro=1` e link do WhatsApp com `?origem=whatsapp`

---

## Links de pagamento já cadastrados (migração 0021)

Os 9 links de checkout informados pelo dono do app já estão gravados no banco (e na migração `supabase/migrations/0021_links_checkout_cakto.sql`, que pode ser refeita sem problema). O **código da oferta** de cada um é o final do link, que é como o webhook reconhece o plano.

| Plano | Mensal | Semestral | Anual |
|---|---|---|---|
| Inicial (R$ 47,00) | `w9782h2` | `4gnsi69` | `3e9iu56` |
| Médio (R$ 89,00) | `breujqj` | `39gcapd` | `wizg3pv_1323520` |
| Avançado (R$ 137,00) | `kfhb39v` | `9xdoypj` | `4ty7vfu` |

Link = `https://pay.cakto.com.br/` + o código da tabela. **Confira na Cakto** que cada oferta cobra o valor do plano/ciclo mostrado no app (o app mostra o preço, quem cobra é a oferta). Faça uma compra de teste e veja em *Clientes e Assinaturas → Alertas* se o pagamento foi reconhecido (se aparecer "oferta desconhecida", o código da oferta no webhook é diferente do final do link: corrija em Configurações).
