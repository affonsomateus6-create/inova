# Boletos dos produtos e cadastro de produto melhorado

## 1. Boletos (Cofre de documentos → aba "Boletos")
- **Como cadastrar:** botão "+ Novo boleto". Três jeitos: **escanear pela câmera** (código de barras do boleto), **foto da imagem/PDF do boleto** ou **digitar/colar a linha digitável** (47 ou 48 números) ou o código de barras (44 números).
- **O app confere o código** antes de aceitar (dígitos verificadores de cada campo e o geral). Código errado/trocado/faltando número é recusado com o motivo. Também avisa se aquele boleto já foi cadastrado.
- **O que ele extrai sozinho:** banco, valor e data de vencimento (boleto de banco). Boleto de convênio (conta de luz, água, gás, começa com 8) traz o valor, mas **não traz vencimento** — fica em "Sem vencimento" até você informar a data.
- **Organização:** agrupado por **ano → mês → dia** (do vencimento), com total de cada ano e mês. Botão alterna "Mais antigos primeiro / Mais recentes primeiro". Filtros: Em aberto, Vencem em 7 dias, Vencidos, Pagos, Todos. Busca por descrição, fornecedor, produtos ou banco.
- **Situações:** vencido (com "há N dias"), vence hoje, em breve, a vencer, pago, sem vencimento. A aba mostra um selo vermelho com a quantidade de vencidos.
- **Ações:** marcar como pago (data e valor pagos), reabrir, copiar código, lançar em **Contas a pagar** (e dar baixa lá junto), editar, excluir.
- **Onde ficam salvos:** na sua conta (tabela `boletos` no Supabase, migração `0013_boletos.sql`, já aplicada no seu projeto). Aparecem em outro aparelho. Os **arquivos** do Cofre (fotos/PDFs) continuam só no aparelho, como antes.

### Limites honestos
- O app **não consulta o banco e não paga** o boleto. Você paga no seu banco e marca como pago aqui.
- A leitura pela câmera foi testada com imagens sintéticas e câmera simulada. Boleto real amassado, com reflexo ou fora de foco só dá para confirmar no seu celular. Se a câmera não ler, use a foto do boleto ou digite.
- Boleto de convênio não tem vencimento no código.

## 2. Produtos
Campos: **nome, código, categoria, subcategoria, marca, localização, código de barras, unidade, estoque, preço de custo, preço de venda** (lucro e margem calculados) e foto.
- **Unidade:** un, cx, pct, fd, dz, par, sc, kg, g, L, ml, m. Em peso/volume/metro o estoque aceita fração (2,5 kg); nas demais, só número inteiro.
- **Preço de custo** é o antigo "valor de compra" e **preço de venda** o antigo "valor de venda" (mesmos dados; só o nome na tela mudou). Produtos antigos continuam funcionando; os campos novos ficam vazios e a unidade vale "un".
- **Lista:** mostra categoria › subcategoria, marca, local e estoque com unidade. Busca por nome, código, categoria, marca ou local (sem acento). Filtros por categoria, marca e localização (inclui "sem localização").

## 3. Imagem do produto com fundo branco
- **Quem coloca a imagem é a pessoa.** O app não cria nem desenha imagem sozinho: sem foto, o produto mostra o ícone padrão.
- Ao escolher uma foto, o app remove o fundo liso e centraliza o produto num quadrado branco de 480×480. Modos: "Fundo branco" (força suave, média ou forte) e "Foto original" (foto inteira no quadrado branco). Em foto já salva, o botão "Deixar fundo branco" refaz o tratamento.
- **Limite honesto:** funciona melhor com fundo liso e boa luz. Em fundo complexo ou com sombra forte o app não força: usa a foto inteira no quadrado branco e diz o motivo. O app **não gera imagem por inteligência artificial**.

## Testes
`node testes/unit_boleto.mjs`, `unit_leitor_boleto.mjs`, `unit_produto_campos.mjs`, `unit_imagem_produto.mjs` e `testes/e2e_boletos_produtos.cjs` (93 verificações no navegador, com Supabase simulado). Todos entram em `npm run test:supabase`.
