# Cobranças do WhatsApp + Robô: trabalhando juntos

O robô deixou de ser uma aba separada: agora ele vive dentro de **Cobranças**, junto da lista de clientes com o botão **Cobrar**. Os dois dividem a mesma mensagem, o mesmo histórico e a mesma regra de "já cobrei hoje".

## Como funciona (na prática)
| Situação | O que acontece |
|---|---|
| Você salva uma **Mensagem de cobrança** (cartão no topo de Cobranças) | Vale para o botão **Cobrar** e já vem preenchida em toda **nova programação** do robô. Vazio = o texto padrão de sempre. |
| O robô prepara a mensagem de um cliente | A linha do cliente mostra "🤖 Mensagem do robô pronta" e o botão **Cobrar** envia **exatamente essa** mensagem. |
| Você toca em **Cobrar** | O cliente fica "✓ Cobrado em …" e a mensagem pronta do robô para ele **sai da fila** (as dos outros clientes continuam esperando). |
| Você envia pela **fila do robô** ("Enviar no WhatsApp", "Enviar a próxima", "Já enviei") | O cliente também aparece como "✓ Cobrado em … pelo robô" na lista de Cobranças. |
| Chega a hora da rodada do robô (ou você usa "Preparar agora") | Quem **já foi cobrado hoje** (na mão ou pelo robô) **fica de fora**, e o app avisa quantos. Cobrança de ontem não bloqueia. Programação que repete segue para a próxima data normalmente. |

Variáveis da mensagem: `{nome}` `{valor}` `{pix}` `{loja}` `{data}`.

## Planos
* **Inicial**: cobrança manual (botão Cobrar, Pix, mensagem de cobrança) funciona; o robô aparece como cartão **bloqueado** ("faz parte do plano Avançado") e não roda.
* **Avançado**: tudo, incluindo o robô.

## Mudanças que você vai notar
* O item **"Robô"** saiu do menu (11 itens). O pontinho de aviso agora acende em **Cobranças** quando há mensagens prontas.
* Funcionários que tinham acesso à aba "Robô" passam a ter **Cobranças** (migração automática ao carregar).
* O botão **Cobrar** ganhou texto verde-escuro (contraste 6,8:1; o branco sobre o verde do WhatsApp dava 1,98:1).
* Em telas estreitas a linha do cliente quebra e o botão vai para baixo (antes passava 4 px da borda aos 360 px).

## Limite que continua valendo
O WhatsApp só envia com o **toque da pessoa**: o robô **prepara** as mensagens na hora marcada e você confirma o envio. Envio 100% automático exigiria a API oficial do WhatsApp Business, que o app não usa.

## Dados (Supabase)
A mensagem salva fica em `settings.msgCobranca` (tabela `configuracoes`) e o registro de cobrança ganhou o campo `origem` (`manual` ou `robo`, dentro do JSON da tabela `cobrancas`). Nenhuma tabela nova.

## Testes
* `e2e_cobranca_robo.js`: **32** verificações (tela única, mensagem única, baixa nos dois sentidos, "já cobrado hoje", planos, inglês, 360 px, modo escuro).
* `e2e_robo.js`: 48 • unitários do robô: 19 • permissões de funcionários: 4.
* **5 sabotagens** (por exemplo, o robô deixar de pular quem já foi cobrado) foram **detectadas** pelos testes.
* Regressão do app: layout 62, acesso 56, planos 85, vitrine 28, administração 34, idiomas 118, proteção 82, cofre 72, simulador 43, equipe 34, cartão 75, onboarding 76, fluxo principal 52, boas-vindas 45, marca 22; projeto conectado: login 41, planos 19, Supabase 7 e 10; servidor 67; traduções 0 faltando; modo escuro sem contraste crítico e sem blocos claros.

## Não testado
Envio real pelo WhatsApp (os testes interceptam o link do `wa.me`) e a sincronização do campo novo no Supabase **real** (os testes usam o servidor simulado).
