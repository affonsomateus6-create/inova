# InfinitePay — cartão por aproximação (InfiniteTap) no INOVA

Fonte oficial seguida: https://www.infinitepay.io/checkout-tap

## Como funciona
1. Na venda, o lojista escolhe **Cartão → Pagar com cartão → Débito/Crédito (1x a 12x)**.
2. O INOVA grava a cobrança como **pendente** no aparelho (id imprevisível `tap…`, expira em 15 min).
3. Só então abre o InfinitePay por `infinitepaydash://infinitetap-app?amount=…&payment_method=…&installments=…&order_id=…&result_url=inova%3A%2F%2Ftap%2Fresult&app_client_referrer=INOVA&handle=…&doc_number=…`
   (`amount` em centavos; `installments` só no crédito; `af_force_deeplink=true` só no iOS).
4. O cliente aproxima o cartão no InfinitePay, que chama `inova://tap/result?order_id=…&nsu=…&aut=…&card_brand=…&handle=…`.
5. O INOVA **valida** o retorno (pedido conhecido e pendente, no prazo, NSU em UUID, autorização, bandeira, sem `warning`, conta igual à configurada, NSU nunca usado).
6. Só depois disso cria a venda (id = `order_id`), baixa o estoque e atualiza o histórico. Abrir o aplicativo, ou receber um retorno duplicado, **nunca** registra venda.

## Preparação
**Lojista** (conforme a documentação): ter o aplicativo InfinitePay, fazer uma venda de baixo valor no próprio app (pode cancelar) e, no iPhone, aceitar os termos da Apple. Cada lojista usa a **própria conta**: o handle/CPF-CNPJ ficam na conta dele no INOVA (Configurações → **Conectar ao InfinitePay**: passo 1 instalar o aplicativo InfinitePay, passo 2 entrar na conta dele, passo 3 vincular o handle ao INOVA; há botão Desconectar). "Vincular" aqui significa **guardar o handle (e o CPF/CNPJ opcional) e conferir que cada pagamento volta dessa conta** — o InfinitePay não oferece login/OAuth para o INOVA, então não existe uma conexão por API. Não há chave de API nem senha guardada.

**Projeto** (precisa de internet, Node e Android Studio):
```
npm install
npm run build
npm run android          # cap add android + patch do manifest + cap sync
npm run android:open
```
`npm run android:patch` reaplica o ajuste do manifest (esquema `inova://tap` e `<queries>` para `infinitepaydash`). É idempotente; `npm run test:manifest` testa o script.

## ROTEIRO DE TESTE NO APARELHO (obrigatório antes de usar de verdade)
Nada abaixo pôde ser testado fora de um celular com o InfinitePay instalado. Use **R$ 1,00** e cancele depois no InfinitePay.
1. Débito R$ 1,00 aprovado → o INOVA volta sozinho, mostra "PAGAMENTO APROVADO", 1 venda, estoque −1.
2. Crédito 2x de R$ 2,00 → `installments=2` chega ao InfinitePay.
3. **Cancelar a venda dentro do InfinitePay** → anote o que o INOVA mostra (esperado: ficar "aguardando" até expirar).
4. **Cartão recusado** → anote se o INOVA recebe retorno e qual (esperado: nenhuma venda).
5. **Fechar o INOVA à força durante o pagamento** e concluir no InfinitePay → o retorno deve reabrir o INOVA e registrar uma única venda.
6. Conta InfinitePay diferente da configurada → deve ser recusado.
7. InfinitePay desinstalado → mensagem "Não foi possível abrir o aplicativo InfinitePay".
8. Valor menor que R$ 1,00 e 12x em valor pequeno → recusados antes de abrir o InfinitePay.

## O que a documentação NÃO define (perguntar a parcerias@cloudwalk.io)
- Como o retorno indica **recusa/cancelamento** (o exemplo de "erro" traz os mesmos campos do sucesso, mais `warning`; não há campo de status).
- O que acontece quando o usuário volta/cancela dentro do InfinitePay (o `result_url` é chamado?).
- Se o `result_url` aceita `https` (App Link verificado), que é mais seguro que um esquema próprio.
- Se existe forma de o servidor confirmar o NSU (hoje não há API nem assinatura).
Enquanto isso o INOVA é conservador: sem dados válidos, nada vira venda.

## Segurança e limites
- Esquemas próprios (`inova://`, `infinitepaydash://`) podem ser registrados por outro app no mesmo celular; por isso o `order_id` é aleatório e há validação do retorno. Não substitui confirmação do InfinitePay: use **"Exigir minha conferência"** (Configurações) em lojas de maior valor.
- O INOVA registra o valor **bruto**; a taxa da InfinitePay não vem no retorno.
- **iOS não está implementado nem testado.** Exigiria `LSApplicationQueriesSchemes` (`infinitepaydash`), `CFBundleURLTypes` (`inova`) no Info.plist e um Mac.
- Fora do aplicativo (site/preview) o pagamento real não existe; há apenas um **modo de teste** que simula o retorno e marca a venda como "Simulado".
