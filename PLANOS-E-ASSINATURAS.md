# Planos e assinaturas — INOVA

> **Este arquivo foi reescrito.** A versão antiga descrevia uma integração com Firebase que não é mais usada.
> O sistema atual (Supabase + Cakto, com liberação automática) está em **ASSINATURAS-CAKTO.md** — leia esse.

## Os planos
| | **Inicial** | **Médio** | **Avançado** |
|---|---|---|---|
| Preço | **R$ 47,00 / mês** | **R$ 89,00 / mês** | **R$ 137,00 / mês** |
| Cobrança | Assinatura mensal recorrente na Cakto | idem | idem |
| Abre | Início (painel de faturamento), Clientes, Cobranças (controle de fiado), Produtos | Tudo do Inicial + Financeiro (relatório financeiro), leitor de código de barras, **Investimentos** e **cartão na maquininha (InfinitePay)** | Tudo do INOVA |
| Limites | **30 clientes, 20 produtos, 50 vendas por mês** | **70 clientes, 35 produtos, 100 vendas por mês** | Sem limite |
| Trancado | Financeiro, scanner, Orçamentos, Contas a pagar, Fornecedores, Equipe, Cofre e Boletos, Simulador, Investimentos, cartão na maquininha (InfinitePay), robô de cobrança | Orçamentos e pedidos, Contas a pagar, Fornecedores, Equipe, Cofre e Boletos, Simulador, robô de cobrança | — |

## Tela de planos: funções com ícone e diferenças em destaque
Cada cartão de plano mostra: **descrição do plano** (logo abaixo do preço), a lista **"O que está incluso"** com **um ícone por função**, e os **limites** (30/20/50, 70/35/100, sem limite).
* **Inicial (R$ 47):** Controle de vendas, Cadastro de produtos, Cadastro de clientes, Controle de estoque, Relatórios, Meios de pagamento, Histórico de vendas, Registro de vendas.
* **Médio (R$ 89):** tudo do Inicial + Integração do INOVA com o computador, Integração com a InfinitePay, Leitor de código de barras, Investimentos.
* **Avançado (R$ 137):** tudo do Médio + Cadastro de funcionários, Senha para pessoa com acesso restrito, Fornecedores, Simulador, Orçamentos.
* **Diferença em destaque:** no Médio e no Avançado, o que é *novo em relação ao plano de baixo* fica num bloco roxo ("Só no Médio (o que muda)") com selo **NOVO**; o que já vinha antes aparece separado, em "Tudo do Inicial / Tudo do Médio".
* As listas e os ícones ficam em `FUNCOES_NIVEL` / `FUNCOES_DO_PLANO` (`src/planoRecursos.js`) e `src/TelaAcesso.jsx` (textos em pt/en/es). Teste: `testes/e2e_planos_funcoes.cjs`.
* "Relatórios" do Inicial = relatórios de Início/Clientes/Cobranças; o relatório **Financeiro** completo continua abrindo só do Médio para cima.
* **Mudança de regra:** o plano Médio agora **abre Investimentos e o cartão InfinitePay** (antes eram só do Avançado), para bater com o que a tela de planos promete.

## Cadastro e perguntas iniciais
* O cadastro **não pede mais País nem WhatsApp**: só nome, nome da loja (opcional), ramo (opcional), e-mail e senha. O país fica Brasil e o telefone fica vazio; o banco aceita perfil sem telefone. Na tela de editar conta, o WhatsApp continua como campo **opcional** (a pessoa pode colocar depois). Efeito: a regra "teste grátis 1x por pessoa" passa a se apoiar só no e-mail (o telefone só entra se já estiver gravado no perfil).
* As **perguntas iniciais** (onboarding) só aparecem para **conta criada hoje** que ainda não respondeu nem pulou. Quem já tinha cadastro nunca mais as vê, nem entrando em outro aparelho (`resolverEntrada` em `src/App.jsx`).

* A tela trancada diz **qual plano libera aquilo** ("faz parte do plano Médio" ou "do plano Avançado").
* Quando o plano chega ao limite, o app avisa, abre o **Meu Plano** para o upgrade e **não grava** o item novo. Quem já passou do limite (por exemplo, veio de teste grátis) **não perde nada**: só não consegue cadastrar mais.
* Vendas por mês: um carrinho com vários produtos conta como **uma** venda. Acréscimos em venda já feita não contam de novo.
* **Os números de limite do Inicial (30/20/50) e do Médio (70/35/100) e a divisão das telas entre os planos foram uma proposta minha**: ajuste em `src/planoRecursos.js` (`LIMITES_POR_PLANO` e `RECURSOS_POR_PLANO`, um lugar só).
* **Os limites são aplicados no app**, não no banco. O banco decide **quem tem plano**; o app decide o que mostrar e quantos itens deixa cadastrar. Quem ler/gravar direto na API do Supabase, fora do app, não esbarra nos limites de quantidade.
* Teste grátis de 7 dias: opcional, uma vez por pessoa, liga/desliga em **Clientes e Assinaturas → Configurações**. Durante o teste tudo fica liberado.
* A limitação dos planos Inicial e Médio pode ser desligada em Configurações (`limitar_plano_inicial`).
* Cobrança **Mensal, Semestral ou Anual**. O **Mensal não tem desconto**; o **Semestral tem 9%** e o **Anual tem 16%** de desconto sobre o mensal: total = mensal × meses × (100 − desconto) ÷ 100, em centavos (Inicial: R$ 256,62 em 6 meses ou **R$ 473,76 em 12**; Médio: R$ 485,94 ou **R$ 897,12**; Avançado: R$ 748,02 ou **R$ 1.380,96**). A tela mostra o equivalente por mês no anual (R$ 39,48 / R$ 74,76 / R$ 115,08), o total da cobrança e **quanto o cliente economiza** (Inicial R$ 90,24, Médio R$ 170,88, Avançado R$ 263,04 por ano). Os valores mudam na hora ao trocar de plano ou de ciclo. O cálculo está em `totalCiclo`, `descontoCiclo`, `economiaCiclo` e `porMesCiclo` (`src/planoRecursos.js`) e no banco (`assinatura_ciclos`, migrations `0015` e `0017`).
* **Toda entrada de "escolher plano"** (Meu Plano, "Conheça nossos planos", upgrade, tela trancada, limite atingido) abre a **mesma tela cheia de planos da abertura do app**, com a opção de Mensal/Semestral/Anual e a confirmação antes de ir para o pagamento. Código: `TelaAcesso.jsx` (modo `planos`) usado por `TelaPlanosSb` em `AssinaturaUI.jsx`.
* Quem tem um plano mais baixo vigente pode contratar um mais alto: entre assinaturas ainda válidas, **vale o plano mais alto** (migration `0016`).
* Preços e links da Cakto ficam na tabela `assinatura_planos` (editável no admin).

## Liberação automática depois do pagamento
Pagou na Cakto → a Cakto avisa o webhook `cakto-webhook` → o banco grava a assinatura e libera o plano → a tela "Aguardando pagamento" abre o app sozinha (confere a cada 5 s). Passo a passo para ligar o webhook: **ASSINATURAS-CAKTO.md**, seções 3 e 6.

## Onde está cada coisa
| Parte | Arquivo |
|---|---|
| Banco, RLS, funções | `supabase/migrations/0011_assinaturas_cakto.sql`, `0012_acesso_limitar_inicial.sql` |
| Webhook da Cakto | `supabase/functions/cakto-webhook/` |
| Cancelamento / vincular / reprocessar | `supabase/functions/assinatura-acoes/` |
| Tela de planos e pagamento | `src/TelaAcesso.jsx`, `src/assinaturaService.js` |
| Meu Plano e Clientes e Assinaturas | `src/AssinaturaUI.jsx` |
| Origem do cadastro (site / WhatsApp) | `src/origem.js` |
| Regras de recursos por plano | `src/planoRecursos.js` |
| Testes | `testes/unit_assinaturas.mjs`, `testes/e2e_assinaturas.cjs`, `testes/unit_origem_plano.mjs` |

O código antigo em Firebase (`planosBridge`) continua no projeto apenas como legado e **não é usado** quando o app roda com Supabase.

## Fluxo de assinar e a área "Meu plano" (Configurações)

* **Assinar:** na tela de planos a pessoa escolhe **Mensal, Semestral ou Anual** (no topo; os preços dos cartões mudam junto) e toca em **ASSINAR** no plano. O app abre **direto o checkout da Cakto** daquele plano/ciclo, sem tela de confirmação no meio. O acesso só é liberado quando a Cakto confirma o pagamento (webhook).
* **Configurações › Meu plano:** mostra plano, valor, próxima cobrança e histórico de pagamentos, e tem sempre as opções:
  * **Ver planos** (quem ainda não assina) / **Ver planos e trocar de plano** (quem já assina, para subir, descer ou mudar o ciclo);
  * **Cancelar assinatura** (para quem tem assinatura vigente): continua usando até o fim do período já pago, sem nova cobrança, e os dados ficam guardados.
* **Trocar de plano** = contratar o novo plano pelo checkout; o app avisa que, depois que o pagamento do novo for confirmado, **a equipe cancela o plano antigo** para não haver cobrança dupla (isso **não é automático**: alguém precisa cancelar o antigo na Cakto). Enquanto os dois valem, o plano **mais alto** manda no acesso.
