# Marca INOVA: símbolo, ícones e onde ele aparece

## O símbolo
Recriado **em vetor (SVG)** a partir da imagem que você enviou: quadrado roxo **#6D28D9** com cantos de **22,2%**, estrela branca grande e estrela pequena em branco a **85%**. Comparado pixel a pixel com a sua imagem: diferença média de 0,35 em 255 (só a suavização das bordas do JPEG). Por ser vetor, fica nítido em qualquer tamanho e não pesa (≈ 760 bytes).

## Onde ele aparece no app
Menu lateral (computador) • topo do celular • painel do Início (só as estrelas, sobre o roxo do painel) • tela de entrada dos funcionários • login e cadastro • abertura (splash) • boas-vindas e animação de boas-vindas (símbolo acima do nome). Em todos esses pontos antes havia só a letra "I". Está no código como o componente `MarcaINOVA` (em `src/App.jsx`); os caminhos das estrelas ficam em `MARCA_ESTRELA` e `MARCA_ESTRELA_PEQ`.

## Arquivos (pasta do projeto)
| Arquivo | Para quê |
|---|---|
| `public/favicon.svg`, `public/inova-marca.svg` | favicon e marca em vetor (a mesma do app) |
| `public/icon-192.png`, `public/icon-512.png` | ícones do app instalado pelo navegador (cantos arredondados, fundo transparente) |
| `public/apple-touch-icon.png` | ícone do iPhone na tela inicial (opaco, sem cantos: o iOS arredonda sozinho) |
| `public/manifest.webmanifest` | nome, cor (#6D28D9) e ícones para instalar o app |
| `assets/icon-only.png` (1024) | ícone de loja, **quadrado e opaco** (a Apple não aceita cantos transparentes) |
| `assets/icon-foreground.png` + `assets/icon-background.png` | ícone **adaptativo** do Android: estrelas dentro da zona segura (66%) sobre o fundo roxo liso |
| `assets/splash.png`, `assets/splash-dark.png` (2732) | tela de abertura nativa: estrelas centralizadas sobre o roxo |
| `assets/inova-marca.svg`, `assets/inova-simbolo.svg` | marca completa e só as estrelas (vetor) |

`index.html` já aponta para o favicon, o ícone do iPhone, o manifesto e a cor da marca.

## Para gerar os ícones do Android e do iOS
`npm run icones` (usa `@capacitor/assets` e a pasta `assets/`). **Eu não rodei esse comando** (precisa de internet e do projeto Android/iOS criado): os arquivos de origem estão prontos e foram conferidos, mas o resultado final nos aparelhos você confere ao gerar.

## Observações
* O roxo da **marca (#6D28D9)** é um pouco mais escuro que o roxo de **destaque do app (#8B2FF5)**, usado em botões e links. Mantive os dois como estavam. Se quiser, dá para alinhar o app inteiro ao roxo da marca.
* O símbolo dentro do app não muda no modo escuro (continua #6D28D9).
* Para trocar a marca no futuro: troque os dois caminhos em `MARCA_ESTRELA*` e os arquivos em `public/` e `assets/`. Há teste que confere que o app e o SVG são idênticos.

## Testes
`e2e_marca.js`: 22 verificações (mesmo desenho no app e no arquivo, cores e proporções, os 8 pontos de uso, tamanhos no menu e no topo do celular, modo escuro, abertura, arquivos e `index.html`).
