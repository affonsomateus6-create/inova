# Loja online (link para o cliente pedir)

O dono cadastra os produtos como sempre. Na aba **Loja** ele cria a loja, copia o link e manda no WhatsApp (ou em qualquer lugar).
O cliente abre `https://<site>/loja/<nome-da-loja>` **sem login**, vê os produtos separados por categoria, põe no carrinho,
escolhe **retirar na loja** ou **receber em casa**, escolhe a forma de pagamento e envia o pedido. O pedido aparece para o dono
na aba **Loja → Pedidos**, separado por situação (Novos, Em andamento, Concluídos, Cancelados).

## O que mudou no app
- A aba **Orçamentos** saiu do menu. Os dados e o código continuam no app (nada foi apagado); só não aparece mais.
- Entrou a aba **Loja** (todos os planos) e um atalho "Sua loja online" na tela de Produtos.
- No formulário do produto: **"Mostrar na loja online"** (ligado por padrão). Desligado = o produto some da loja (`lojaOculto` no produto).

## Para o cliente
- Página leve e separada do app (`src/lojaMain.jsx` + `src/LojaPublica.jsx`): quem abre o link não baixa o app inteiro. Só em português.
- Aparecem produtos com **nome e preço de venda**. Sem estoque aparece "Esgotado". Fotos carregam aos poucos (12 por vez) quando o produto aparece na tela.
- Busca, filtro por categoria, carrinho (guardado no aparelho), nome + WhatsApp, endereço (se for entrega), forma de pagamento, troco, observação.
- Depois de enviar: número do pedido, **Pix copia e cola** (com o valor), botão "Avisar a loja no WhatsApp" com o resumo.

## Para o dono (aba Loja)
- **Minha loja**: link (copiar, enviar no WhatsApp, ver loja), abrir/fechar, configurar: nome, endereço do link, descrição, WhatsApp, formas de pagamento (Pix, dinheiro, cartão na entrega/retirada), retirar/entregar, taxa de entrega, pedido mínimo, área de entrega.
- **Pedidos**: Novos → Em preparo → Pronto → Concluído (ou Cancelado), botão "Avisar no WhatsApp" com texto pronto para o cliente, lista que se atualiza sozinha a cada 20 s e um pontinho no menu quando chega pedido novo.
- O Pix só aparece na loja se o dono tiver a chave cadastrada em Configurações → Pix.

## Limites desta versão (de propósito)
- Quantidades **inteiras** (1 a 99 por item). Produto vendido por peso/fração ainda não.
- O pedido **não baixa o estoque nem cria venda sozinho**: é um pedido para atender. A venda é registrada em Nova venda, como sempre.
- O pagamento **não é cobrado online**: Pix copia e cola (o dono confere no banco), dinheiro ou cartão na entrega/retirada.
- Sem captcha: a proteção contra spam é por limite (60 pedidos/hora por loja e 3 por telefone a cada 10 min).
- A loja só responde se o teste grátis/assinatura do dono estiver ativo.

## Segurança (migração `supabase/migrations/0031_loja_online.sql`)
- Quem não tem login (`anon`) **nunca lê tabela**. Só pode chamar 3 funções: `loja_publica`, `loja_fotos`, `loja_criar_pedido` (SECURITY DEFINER, `search_path` vazio).
- O catálogo público **não expõe** custo, fornecedor, chave Pix nem id do dono. A chave Pix só sai no pedido enviado com Pix.
- O **preço é sempre recalculado no banco**; o app do cliente nem manda preço. Quantidade, estoque, produto escondido, pedido mínimo, endereço, troco e tipo/pagamento aceitos são conferidos no banco.
- Textos do cliente são limpos (sem caracteres de controle, tamanhos limitados) e mostrados como texto puro.
- Tabelas `lojas` e `pedidos_loja` com RLS: o dono só vê o que é dele; do pedido o dono só altera a **situação** (grant por coluna); ninguém apaga pelo app.
- O aviso do Supabase "função executável por anon" para essas 3 funções é **esperado**. Qualquer outra função liberada para `anon` seria um problema.

## Testes
`testes/unit_loja_logica.mjs` (regras puras), `testes/e2e_loja.cjs` (dono cria a loja, cliente compra de outro aparelho, dono atende, ataques) com o servidor simulado `testes/fake-supabase/loja.cjs`.
As regras do banco de verdade foram testadas no Postgres do projeto (24 ataques bloqueados, isolamento entre donos, limites de spam) com tudo desfeito no fim.
