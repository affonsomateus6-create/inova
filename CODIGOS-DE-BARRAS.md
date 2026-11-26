# INOVA — Código de barras, etiquetas e caixa com leitor

Tudo fica dentro de **Produtos** (área "Código de barras e etiquetas", com 4 botões) e em **Início** (botão "Venda com leitor de código de barras").

## O que faz

| Área | O que acontece |
|---|---|
| **Escanear produto** | Lê com a **câmera** (celular ou computador), com **leitor USB/Bluetooth** (o leitor "digita" o código e aperta Enter; funciona sem clicar em nenhum campo) ou digitando. Acha o produto pelo código e mostra nome, foto, preço e estoque. Produto cadastrado: soma a quantidade ao estoque e grava a **entrada no histórico**. Código novo: abre o cadastro de produto **já com o código preenchido**. |
| **Gerar código de barras** | Cria um código **interno** para produto sem código de fábrica: `INV` + 8 dígitos, desenhado em **Code 128**. É único dentro da empresa (confere antes de gravar e o banco recusa repetido). Pode gerar um por produto ou para todos os que estão sem código. **Nunca** inventa EAN/UPC/GTIN: o formato `INV…` não pode ser confundido com código oficial. Produtos que já têm código de fábrica não são mexidos. |
| **Imprimir etiquetas** | Escolhe produtos e quantidade de cada um; mostra a **prévia no tamanho real**; imprime. Tamanhos: 40×30 mm, 50×30 mm, 60×40, 100×50 (rolo/térmica), folha **A4** com 21 por folha (63,5×38,1) ou 36 por folha (40×30), e tamanho personalizado. Mostra nome, código de barras, número do código, preço (opcional) e nome da empresa (opcional). Se a etiqueta for pequena demais para o código ler, **avisa** antes de imprimir. Máximo de 1000 etiquetas por impressão. |
| **Consultar produtos** | Lista com busca por nome, categoria ou código; filtros (todos / com etiqueta / sem código / repetidos); histórico de entradas e saídas de cada produto. |
| **Caixa com leitor** | Ler adiciona ao carrinho; ler de novo o mesmo produto **soma 1**; altera/remove; desconto; total automático. **O estoque só baixa quando a venda é confirmada** (há uma tela "Confirmar a venda?"). Fiado exige cliente. Pix usa o mesmo fluxo de cobrança que o app já tinha. |

Formatos lidos: **EAN-13, EAN-8, UPC-A e Code 128** (UPC-A é tratado como EAN-13 com 0 na frente).

## Banco (Supabase) — migração `0006_codigos_de_barras.sql` (já aplicada no projeto `inova01`)

Nada foi apagado e **nenhuma tabela nova** foi criada: as tabelas `produtos`, `movimentos_estoque` e `vendas` já existiam. A migração só adiciona:

* **Colunas geradas** (derivadas do `dados` do produto, ninguém grava nelas direto): `produtos.barcode`, `barcode_type`, `internal_code`, `label_enabled`; `movimentos_estoque.produto_id`, `tipo`, `origem`, `operacao_id`; `vendas.produto_id`, `operacao_id`.
* **Índice único por empresa** `(user_id, código normalizado)` em `produtos` — duas empresas podem usar o mesmo código de fábrica; a mesma empresa não. UPC-A de 12 dígitos e EAN-13 com 0 na frente contam como o mesmo código; maiúsculas/minúsculas também.
* **Índice único do código interno** por empresa.
* **Índices únicos de operação** em `movimentos_estoque` e `vendas` `(user_id, operacao_id, produto_id[, tipo])`: o mesmo clique/operação nunca soma ou baixa estoque duas vezes, mesmo que o app seja reenviado ou burlado.
* **CHECKs**: formato do código (ASCII visível, 1 a 64), tipo (`EAN13|EAN8|UPCA|CODE128`), código interno (`INV` + 8 dígitos, igual ao barcode, Code 128), tipo de movimento (`entrada|saida|ajuste`).
* **Índices de busca** por empresa + código/produto.
* RLS e a política `inova_acesso_exigido` (teste grátis/assinatura) **continuam as mesmas** (as 95 políticas não mudaram).

Por que não há chave estrangeira de movimento/venda para produto: o histórico precisa sobreviver quando um produto é apagado, e o app é "local primeiro" (pode gravar a venda antes do produto chegar ao servidor). A ligação é feita pela coluna `produto_id`, indexada.

## Permissões de funcionários

O INOVA controla funcionário por **abas liberadas** (a aba **Produtos** só aparece para quem o dono liberou). A área de códigos está dentro de Produtos e o caixa com leitor está no Início ao lado de "Nova venda", então **seguem exatamente a regra que já existia**. O nome do funcionário fica gravado como `usuario` na entrada de estoque e como `vendedor` na venda. O app não tem permissão por botão; não criei uma nova para não mudar o que já funciona.

## Como testar

```bash
node testes/unit_codigos.mjs            # desenho/validação dos códigos
node testes/unit_estoque_codigos.mjs    # estoque, carrinho, venda, duplicidade
node testes/rodar.mjs                   # a suíte inteira (inclui e2e_codigos_barras, e2e_camera_leitor e unit_leitor_imagem)
```

O e2e do módulo (`testes/e2e_codigos_barras.cjs`) abre o app num Chromium, usa leitor de teclado real, câmera falsa, **imprime em PDF** (confere o tamanho da página em mm), rasteriza o PDF e **relê os códigos** com decodificadores que não são do INOVA (precisa de `pdftoppm`, `pdfinfo`, `pdftotext`, Python com `opencv-contrib` e `reportlab`). O Supabase dos testes é simulado; as regras reais do banco foram testadas à parte em `supabase/testes/codigos_barras.sql` (rodado no projeto e desfeito, 39 verificações).

## O que NÃO foi possível provar aqui (teste você, no aparelho)

1. **Câmera de verdade**: testei com um vídeo falso (Y4M) de um código de barras no lugar da câmera, passando pelo leitor próprio em JavaScript, e com imagens sintéticas (borrão, ruído, inclinação). Não testei numa câmera física. Abra o app por **https** num celular, aponte para uma embalagem real e confirme (iPhone/Safari agora usa o leitor próprio). Veja `ESCANER-E-ACESSO.md`.
2. **Impressora térmica de verdade**: o PDF sai com o tamanho certo e os códigos releem, mas só a sua impressora confirma. Na janela de impressão use: papel = tamanho da etiqueta, margens **Nenhuma**, escala **100%**. Imprima 1 etiqueta de teste e leia com o celular antes de imprimir um rolo.
3. **Leitor USB/Bluetooth real**: testei o comportamento "digita rápido e termina com Enter". Leitores configurados para **não** terminar com Enter precisam ser ajustados (modo "teclado + Enter").
4. A busca é feita na cópia do aparelho (o app é local primeiro e sincroniza): não há consulta ao servidor a cada leitura.
5. Códigos antigos digitados no campo "Código" (antes desta versão) que se repetem entre produtos **não** podem ser barrados pelo banco; a tela "Consultar" avisa e a leitura pede para escolher.


## Personalizar a etiqueta (Produtos › Etiquetas, ou "Salvar e personalizar etiqueta" no cadastro do produto)

A tela **Imprimir etiquetas** ganhou a área **Personalizar etiqueta**, com **prévia ao vivo** que fica no topo enquanto você mexe nas opções (no tamanho real, em milímetros):

* **Tamanho:** os que já existiam (térmicas 40×30, 50×30, 60×40, 100×50, folhas A4) e **tamanho personalizado** (20 a 150 mm de largura, 15 a 150 mm de altura).
* **O que aparece:** nome do produto, preço, código de barras (as barras), número do código e nome da empresa. Pelo menos uma informação precisa ficar marcada (senão o app avisa e bloqueia a impressão).
* **Aparência:** tamanho do texto (pequeno/médio/grande), letra (simples, clássica, máquina de escrever), alinhamento (esquerda/centro/direita), borda (sem, fina, grossa, arredondada) e estilo do preço (normal, negrito, destaque com fundo preto).
* O app confere se o código cabe na etiqueta e avisa quando fica apertado demais para ler; nada passa da borda em nenhum tamanho.
* **Fica salvo na conta** (tabela `configuracoes`, campo `etiquetaModelo`): ao sair e entrar de novo, ou em outro aparelho, o modelo é o mesmo. "Voltar ao modelo padrão" restaura as opções (mantém o tamanho escolhido). A lógica pura está em `src/modeloEtiqueta.js` (testada em `testes/unit_modelo_etiqueta.mjs`); a tela em `src/CodigosBarrasUI.jsx`; o teste de ponta a ponta, com PDF de impressão, em `testes/e2e_etiqueta_modelo.cjs`.
