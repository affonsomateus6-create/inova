# Boas-vindas animada, troca de aba e arrastar para o lado

## Tela de boas-vindas (depois das 3 perguntas do primeiro acesso)
Desenho igual ao da imagem que você enviou: fundo branco, símbolo roxo (#6304DA) com a estrela, palavra **INOVA** grande, "Seja bem-vindo, <loja>!", subtítulo e botão **Continuar** em pílula roxa.
A palavra INOVA foi **redesenhada em vetor** a partir da imagem (arquivo `src/marcaPalavra.js`), então não depende de fonte e fica nítida em qualquer tela. Comparada com a imagem: 96% de sobreposição.

Movimento (tudo suave, sem exagero):
- o símbolo "pula" para dentro com uma mola e depois **flutua** devagar, com um brilho roxo que respira atrás;
- a estrela grande cresce girando e depois pulsa; a estrelinha **cintila**;
- as letras de INOVA sobem uma a uma e, de tempos em tempos, uma **faixa de luz** passa por cima delas;
- título e subtítulo aparecem subindo; o botão entra com mola e "pulsa" um anel para chamar o toque.
Quem usa o celular com **"Reduzir movimento"** ligado vê a tela completa e parada.
A tela segue passando sozinha depois de 7 segundos (como antes).

## Início sem a mãozinha
A saudação agora é só **"Olá, Mateus"** (nos três idiomas), sem emoji e sem nada no lugar.

## Troca de aba
- A aba nova **desliza para dentro do lado certo**: avançando no menu ela vem da direita, voltando vem da esquerda, com um leve "quique" no final.
- No menu de baixo, a **barrinha roxa desliza** de um item para o outro e o menu rola suavemente até o item escolhido; o ícone dá um pulinho.

## Arrastar para o lado (celular)
Já existia a troca por arrastar; agora ela tem animação:
- o conteúdo **acompanha o dedo** (com um pouco de resistência e esmaecendo de leve);
- passou de ~70 px (ou foi um **peteleco** rápido): troca para a aba vizinha, que entra deslizando;
- soltou cedo: o conteúdo **volta com uma mola**;
- na primeira/última aba o conteúdo só "estica" um pouco (elástico) e volta;
- dentro do detalhe de um cliente, arrastar para a direita volta para a lista.

O que mudou de regra (melhorias para não trocar de aba sem querer): o gesto precisa ser mais **horizontal que vertical** (rolar a tela para baixo não troca), **não vale** em cima de tabelas/áreas que rolam para o lado, campos de texto, janelas abertas (modais), vídeo/câmera e gesto com dois dedos. A ordem das abas agora é a do **menu que a pessoa enxerga** (antes era uma lista fixa que ignorava Cofre e Simulador e as abas escondidas de funcionários).

## Testes
`unit_gesto_abas.mjs` (19 verificações) e `e2e_animacao_abas.cjs` (35 verificações, com **toque de verdade** simulado no navegador: arrastar, soltar cedo, peteleco, fim da fila, tabela, campo de texto, dois dedos, "reduzir movimento").
**Não testável aqui:** a sensação num iPhone/Android de verdade (fluidez e mola variam com o aparelho).
