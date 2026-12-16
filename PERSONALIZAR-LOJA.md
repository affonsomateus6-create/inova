# Personalizar loja (Minha loja → Configurar loja → Aparência da loja)

Formato organizado, como uma lista de telas. Cada tela abre sozinha, com a **prévia ao vivo** da loja por cima e o botão de voltar.

| Tela | O que muda |
|---|---|
| **Página inicial** | "Todos os produtos" (a lista de sempre) ou "Personalizada": seções que se ligam/desligam e mudam de ordem pelas setas |
| **Cards dos produtos** | formato da imagem (quadrado/vertical), tamanho (inteira/recortar), cantos (arredondados/retos), grade ou lista |
| **Logo e cor** | cores da marca, capa |
| **Cabeçalho e rodapé** | cabeçalho e rodapé Claro / Cor da marca / Escuro, texto do rodapé, Instagram |
| **Fonte** | fonte da loja |
| **Faixa promocional** | texto da faixa do topo e a cor dela |
| **Banners** | banners da loja |

## Seções da página inicial
`Compre por categoria` · `Vantagens` (até 4, título + texto; vem desligada) · `Novidades` (últimos 8 cadastrados) · `Mais vendidos` (8 que mais saíram, só os que já venderam) · `Nossos produtos` (lista completa).
Seção sem conteúdo some sozinha. Ao buscar ou tocar numa categoria a loja mostra só a lista filtrada.

## Nada muda para quem já tem loja
`lojas.pagina` começa `{}` e o padrão é "Todos os produtos" + cards como antes. Só muda quando o dono escolhe "Personalizada" ou altera uma tela.

## Técnico
- Migration `0036_loja_pagina_inicial.sql`: coluna `lojas.pagina jsonb` com a checagem `loja_pagina_ok` (chaves e tamanhos permitidos, ≤ 3000 bytes) e `loja_publica` devolvendo `tema.pagina` e `destaques {novidades, mais_vendidos}` (ids).
- `src/lojaLogica.js`: `paginaLimpa`, `paginaParaSalvar`, `secoesVisiveis`, `moverSecao`, `ligarSecao`, `coresFaixa`.
- Testes: `e2e_loja_pagina` (40) e `e2e_loja_aparencia` (28), mais o fake Supabase com a mesma checagem do banco.

## Fora desta versão
"Promoções" (o INOVA ainda não tem preço promocional), favicon, mostrar código/variações/estrelas nos cards e "Criar banner com IA".
