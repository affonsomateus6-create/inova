# Scanner de estoque, acesso de funcionários e Configurações

## 1. Scanner de estoque (aba "Scanner", entre Produtos e Investimentos)
Lê o código de barras e vai direto ao estoque do produto.
* **Como ler:** câmera (botão "Ativar câmera"), leitor USB/Bluetooth (ele digita o código e aperta Enter sozinho) ou digitando.
* **Modos:** *Consultar* (só mostra), *Entrada* (cada leitura soma, ex.: recebimento), *Saída* (cada leitura tira), *Contagem* (você digita o contado e o estoque passa a ser esse número). A quantidade por leitura é 1, 5, 10 ou outra.
* **Painel do produto:** foto, nome, código, estoque grande (vermelho se ≤ 5), botões **+ Entrada**, **− Saída**, **= Definir**, "Abrir cadastro do produto".
* **Segurança do estoque:** nunca fica negativo; quantidade só inteira; **Desfazer** devolve o valor anterior, mas **recusa** se o estoque mudou depois (não sobrescreve uma venda).
* **Código não encontrado:** avisa e oferece "Cadastrar produto com este código" (abre o cadastro já com o código). Dois produtos com o mesmo código: pede para escolher.
* **Códigos:** sem diferenciar maiúscula; espaços e quebra de linha do leitor são ignorados; UPC-A (12 dígitos) e EAN-13 (com um zero na frente) acham o mesmo produto. Produtos **sem código** não podem ser lidos (o app avisa quantos são).
* **Câmera:** a câmera traseira, sem áudio, e a mesma leitura parada na frente da câmera conta **uma vez** (só conta de novo depois que o código sai de vista por ~0,8 s). Som e vibração curtos (botão para desligar o som).
* **Histórico:** as últimas leituras ficam no aparelho, com a hora e quem leu.

### Como a câmera lê (e o que ela NÃO prova)
* **Você não precisa criar etiqueta.** Aponte a câmera para o código de barras que já vem na embalagem (EAN-13, EAN-8, UPC-A ou Code 128). O app acha o produto pelo código cadastrado. "Gerar código" e "Imprimir etiquetas" ficam só para produto **sem** código de fábrica.
* **Dois motores:** o leitor nativo do navegador (`BarcodeDetector`, Chrome/Android) e, onde ele não existe (iPhone/Safari, Firefox, Chrome no computador), o **leitor próprio em JavaScript** (`src/leitorImagem.js`). Antes, nesses navegadores a câmera simplesmente não funcionava; agora funciona nos dois.
* **Modo estoque (aba "Escanear produto"):** cada leitura pela câmera soma **+1** no estoque (caixa "Somar +1…" ligada por padrão). Segurar o produto parado conta **uma vez**; tirar da frente e ler de novo conta de novo. Desligando a caixa, volta o fluxo de digitar a quantidade e confirmar.
* **Modo venda (aba "Vender escaneando", ou "Venda com leitor" no Início):** a câmera abre sozinha, cada leitura entra no carrinho (ler de novo aumenta a quantidade) e o **total fica fixo no topo**. No fim: escolha o cliente/forma de pagamento (Dinheiro, Pix, Cartão ou Fiado) e finalize; o estoque só baixa ao confirmar.
* **Cadastro de produto:** botão "Escanear o código do produto com a câmera" preenche o campo do código de fábrica.
* **Confiança:** leitura do motor próprio só vale quando o mesmo código aparece em 2 retas do quadro ou em 2 quadros seguidos; EAN confere o dígito verificador e Code 128 a soma de verificação. Nos testes: **0 leituras erradas**.
* **Dicas de uso real:** boa luz, 15–25 cm, código reto e parado por meio segundo; use a lanterna (botão aparece quando o aparelho permite). Embalagem curva/brilhante é o caso mais difícil.
* **Limites:** a câmera só funciona em **https** (ou no app instalado) e com permissão de câmera. Os testes usam imagens sintéticas e um vídeo falso de um código no lugar da câmera: **a leitura numa câmera física de celular, com embalagem de verdade, só se confirma no aparelho.** No app Capacitor, confirme num aparelho real; se o WebView falhar, o caminho é um plugin nativo (ex.: ML Kit).

## 2. Acesso de funcionários (Configurações → "Acesso de funcionários")
O dono cadastra funcionários com **nome, senha e as áreas que cada um pode abrir**. Ao abrir o app aparece **"Quem vai usar agora?"** (Dono e cada funcionário).
* **Pré-requisito:** a **senha do dono** ("Proteção por senha"). Sem ela, qualquer pessoa poderia entrar como dono, então o cadastro fica bloqueado.
* **Áreas:** padrão = Clientes, Produtos e Scanner. Atalhos: Atendente, Só estoque, Só o Início. O **Início** é sempre liberado (para registrar vendas). Áreas financeiras/gestão aparecem como "sensível".
* **Valores do Início:** por padrão o funcionário os vê ocultos (••••); o dono pode liberar por pessoa.
* **Áreas protegidas pela senha do dono** continuam trancadas para o funcionário, mesmo que ele tenha a aba liberada.
* **O funcionário não vê Configurações.** No lugar aparece o nome dele e "Sair".
* **Senhas:** só o PBKDF2 com sal é gravado. Errar várias vezes gera **espera obrigatória** (a mesma do dono), que não zera ao recarregar a página.
* **Sair sozinho** após 5/10/15/30 min sem uso (ou nunca). Ao sair ou entrar, janelas e aba abertas são fechadas: o próximo não herda a tela do anterior.
* **Pausar / editar / excluir** funcionário (exclusão pede confirmação). Pausado não aparece na entrada.
* **Quem fez:** a venda feita por um funcionário grava `vendedor`; a leitura do scanner mostra quem leu.
* **Plano:** recurso `acesso_funcionarios` (padrão: só Avançado) e aba `scanner` (padrão: todos os planos). Se você já tem planos gravados no Firestore, ative o recurso novo no editor de planos.
* **Esqueceu a senha do dono?** A tela de entrada tem "Esqueci a senha" (código de recuperação, como antes).

### Limites do acesso (leia)
**É uma trava para quem divide o mesmo aparelho, não segurança de servidor.** Os dados continuam gravados no aparelho; quem tiver acesso técnico a ele consegue lê-los. Se o dono **desativar** a senha do dono, o acesso de funcionários também é desligado. A sessão fica só na memória: toda abertura do app pede a senha de novo.

## 3. Configurações embaixo, no lado esquerdo
* **Computador:** no rodapé do menu, no canto inferior esquerdo, junto do nome da conta (avatar + "Configurações" + engrenagem).
* **Celular:** botão **"Ajustes"** fixo no canto inferior esquerdo, ao lado do menu, em **todas** as abas (antes só havia uma engrenagem no Início). As engrenagens do topo foram removidas.

## 4. Testes
| Parte | Teste | Resultado |
|---|---|---|
| Scanner (lógica) | `teste_scanner.js` | 11 |
| Acesso (lógica, senhas, bloqueio) | `teste_acesso.js` | 10 |
| Scanner no navegador (câmera simulada) | `e2e_scanner.js` | 53 |
| Acesso + Configurações embaixo à esquerda | `e2e_acesso.js` | 57 |
Regras críticas foram sabotadas de propósito (saída negativa, desfazer sobrescrevendo, trava sem senha do dono, funcionário vendo tudo, senha errada entrando, etc.): todas detectadas.
**Não testado:** leitura real por câmera; celular real; Android instalado.
