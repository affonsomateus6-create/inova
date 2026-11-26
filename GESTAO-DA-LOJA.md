# Gestão da loja: categorias, fornecedores, mínimo/máximo, giro, busca na venda, retiradas, histórico, entradas de dinheiro e pagamento dividido

Tudo isto fica **dentro das telas que já existem** (não surgiu aba nova no menu).

## Onde está cada coisa

| O que | Onde |
|---|---|
| Categorias, cada uma com seus produtos | **Produtos › Categorias** |
| Fornecedores do produto (ligar, cadastrar na hora, trocar o nome) | dentro do **cadastro do produto** |
| Estoque mínimo e máximo | dentro do **cadastro do produto** |
| Mais vendido, menos vendido, o que repor | **Produtos › Mais e menos vendidos** |
| Pesquisar produto por nome ou código | **Nova venda** (campo "Buscar por nome ou código...") |
| Retiradas para uso pessoal | **Financeiro** (cartão "Retiradas para uso pessoal") |
| Entradas de dinheiro no caixa (troco, reforço) e dinheiro esperado no caixa | **Financeiro** (cartão "Entradas de dinheiro no caixa") |
| Pagamento dividido em duas formas | **Nova venda** (caixinha "Dividir o pagamento em duas formas") |
| Histórico de vendas e "Acrescentar produtos" | **Produtos › Vendas** (atalho no painel: "Histórico de vendas e acrescentar produtos") |

## Como funciona

**Categorias.** As categorias que você já digitou nos produtos aparecem sozinhas. Dá para criar, trocar o nome (os produtos acompanham), excluir (os produtos **não** são apagados, ficam "Sem categoria") e mover produto de uma categoria para outra.

**Fornecedores no produto.** Um produto pode ter vários fornecedores. Escolha um já cadastrado ou digite um nome novo e toque em Cadastrar. "Trocar nome" muda o nome em todo o app (tudo aponta pelo fornecedor, não pelo texto). Nome repetido (mesmo com maiúscula/acento diferente) não duplica. Ao excluir um fornecedor em Fornecedores, o vínculo some dos produtos.

**Mínimo e máximo.** O mínimo faz o produto ficar "Acabando" (e entra nos avisos de estoque baixo). O máximo permite calcular quanto comprar: `máximo − estoque atual`. **Sem mínimo próprio continua valendo a regra antiga: 5 ou menos.** O app não deixa salvar máximo menor que o mínimo.

**Mais e menos vendidos.** Por período (este mês, 30 dias, 90 dias, tudo). Produto que não vendeu nada entra com 0, e é o "menos vendido". Embaixo, a lista "Para repor" com a sugestão de compra.

**Busca na venda.** Procura por nome (sem diferenciar maiúscula nem acento), código, código de barras e categoria. Enter escolhe o primeiro resultado. Código de barras digitado ou lido por leitor USB acha o produto exato.

**Retiradas para uso pessoal.** Registre valor, motivo (Lanche, Almoço, Transporte, Contas de casa, Outros), observação e data. Mostra o total do mês e por motivo, e dá para navegar entre os meses. **Não é venda nem pagamento**: não altera recebido, vendido, lucro nem dívidas.

**Acrescentar produtos a uma venda.** No histórico, abra a venda e toque em "Acrescentar produtos". Busque, escolha a quantidade, confirme. O estoque baixa, o total da venda sobe e, se o pagamento for fiado, a dívida do **mesmo cliente** aumenta. Nada de cadastrar de novo. Regras: valida estoque antes; fiado exige cliente (venda avulsa não aceita fiado); confirmar duas vezes não duplica.

**Entradas de dinheiro no caixa.** Para o troco do dia, um reforço ou um aporte seu: valor, motivo (Troco, Reforço de caixa, Aporte do dono, Outros), observação e data. Mostra o total do mês, por motivo, e navega entre meses. **Não é venda nem lucro**: recebido, vendido e lucro não mudam. Logo abaixo, "Dinheiro esperado no caixa (no mês)" = entradas + vendas recebidas em dinheiro + dívidas pagas em dinheiro − retiradas para uso pessoal. É uma estimativa para conferir a gaveta: não sabe o troco que você devolveu aos clientes.

**Pagamento dividido.** Na Nova venda, marque "Dividir o pagamento em duas formas", escolha as duas (Dinheiro, Pix, Cartão ou Fiado) e digite o valor da primeira: a segunda completa sozinha com o que sobra (e se você mexer na segunda, a primeira ajusta). A soma tem que fechar com o total, as duas formas têm que ser diferentes e nenhuma parte pode ser zero. A venda fica **uma só** (um produto, uma baixa de estoque) e guarda `pagamentos: [{forma, valor}, ...]` com `formaPagamento: "Misto"`. Todas as contas do app olham as partes: só a parte **Fiado** vira dívida do cliente (e exige cliente, ou o nome para cadastrar na hora); as outras contam como recebidas na hora e entram em "recebido por forma de pagamento" cada uma na sua forma; a parte em dinheiro entra no caixa esperado. Venda antiga e venda normal continuam exatamente como eram.
Limites: o pagamento dividido está na **Nova venda** (um produto); o caixa com leitor e o acréscimo de produtos continuam com uma forma só por operação. Pix e cartão dentro de uma venda dividida são registrados como já recebidos (não gera a cobrança automática do Pix nem chama a maquininha).

## Banco de dados (Supabase)

Migrações **`0007_categorias_e_retiradas.sql`** e **`0008_entradas_de_caixa.sql`** (já aplicadas no projeto `meykcckydjhqsqupqdhy`): criam as tabelas `categorias`, `retiradas_pessoais` e `entradas_caixa`, com RLS (cada usuário só vê as próprias linhas) como todas as outras. Não altera nem apaga nada existente. Produto, venda e fornecedor guardam os campos novos (`estoqueMinimo`, `estoqueMaximo`, `fornecedorIds`, `grupoId`, `acrescimo`) no `dados` (jsonb), sem mudar tabelas.

Se for recriar o banco do zero, rode as migrações na ordem (`0001` já inclui as três tabelas; `0007` e `0008` servem para o banco que já existia). O pagamento dividido não precisa de tabela nova: fica dentro da própria venda.

## Testes

- `testes/unit_gestao_loja.mjs`: 71 verificações das regras (categorias, fornecedores, min/max, giro, retiradas, acréscimo, pagamento dividido, entradas e caixa).
- `testes/e2e_pagamento_dividido.cjs`: o app inteiro no Chromium para entradas de dinheiro e venda dividida (inclui fiado dividido, histórico, caixa esperado e telas de 360/420 px).
- `testes/e2e_gestao_loja.cjs`: 73 verificações do app inteiro no Chromium com o Supabase simulado (cliques e digitação de verdade, incluindo tela de 360 px e sem erros de JavaScript).
- `npm run test:supabase` roda tudo.

**Não testado de verdade:** celular físico e o Supabase real com login de pessoa (os testes usam um servidor simulado com as mesmas regras). A migração 0007 foi aplicada no banco real e verificada pelo advisor de segurança.
