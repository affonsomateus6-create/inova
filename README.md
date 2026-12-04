# NOVIX — App Android (gerar o .apk)

Este projeto transforma o app NOVIX (feito em React) em um aplicativo
Android de verdade, instalável no celular, usando o **Capacitor** — a
ferramenta padrão para empacotar apps web como apps nativos.

## Por que isso precisa ser feito no seu computador

Gerar um `.apk` exige o **Android SDK** e o **Gradle** baixando e
compilando várias dependências da internet. O ambiente onde preparei este
projeto não tem acesso à internet nem essas ferramentas instaladas — por
isso não consigo entregar o arquivo `.apk` já pronto, mas deixei tudo
organizado para você gerar em poucos comandos.

## O que já está pronto neste projeto

- `src/App.jsx` — o app NOVIX completo (o mesmo que você já vinha usando)
- `src/storage-shim.js` — troca o `window.storage` (que só existe dentro do
  Claude.ai) pelo armazenamento real do celular, usando o plugin
  `@capacitor/preferences`. **Você não precisa mexer no `App.jsx` para
  isso funcionar** — a troca acontece de forma transparente.
- `capacitor.config.json` — configuração do app (nome, ID do pacote)
- `package.json` / `vite.config.js` — projeto React padrão, empacotado com Vite

## Pré-requisitos (instale uma vez só)

1. **Node.js** (versão 18 ou mais recente) — [nodejs.org](https://nodejs.org)
2. **Android Studio** — [developer.android.com/studio](https://developer.android.com/studio)
   (ele já vem com o Android SDK; na primeira abertura, deixe ele baixar os
   componentes que pedir)

## Passo a passo

```bash
# 1. Entre na pasta do projeto e instale as dependências
cd novix-apk
npm install

# 2. Gere a versão de produção do app (HTML/CSS/JS otimizados)
npm run build

# 3. Adicione a plataforma Android ao projeto (baixa o template do Android)
npx cap add android

# 4. Copia os arquivos buildados para dentro do projeto Android
npx cap sync

# 5. Abre o projeto Android no Android Studio
npx cap open android
```

O Android Studio vai abrir sozinho. Dentro dele:

1. Espere o **Gradle sincronizar** (barra de progresso embaixo — pode
   demorar alguns minutos na primeira vez, ele baixa dependências)
2. No menu superior: **Build → Build Bundle(s) / APK(s) → Build APK(s)**
3. Quando terminar, aparece um aviso "APK(s) generated successfully" com
   um link **"locate"** — clique nele para achar o arquivo `.apk`
4. Esse arquivo já pode ser transferido para um celular Android e instalado
   (pode ser preciso permitir "instalar de fontes desconhecidas" nas
   configurações do aparelho, já que não veio da Google Play)

### Build pela linha de comando (alternativa ao Android Studio)

Se preferir não abrir o Android Studio:

```bash
cd android
./gradlew assembleDebug
```

O `.apk` fica em `android/app/build/outputs/apk/debug/app-debug.apk`.

## Esse `.apk` de teste funciona, mas antes de publicar de verdade...

O que sai desse passo a passo é um **APK de debug** — ótimo para testar no
seu celular ou mandar para alguém instalar manualmente. Para publicar na
**Google Play Store**, faltam mais alguns passos:

1. **Assinar o app** com uma chave própria (keystore) — sem isso, a Play
   Store não aceita o envio. O Android Studio tem um assistente para isso em
   **Build → Generate Signed Bundle / APK**.
2. A Play Store hoje prefere o formato **.aab** (Android App Bundle) em vez
   de `.apk` — é a mesma tela do Android Studio, só escolher "Android App
   Bundle" em vez de "APK".
3. Ícone do app e splash screen personalizados — hoje o projeto usa os
   padrões do Capacitor; dá para trocar com o pacote
   `@capacitor/assets` (gera todos os tamanhos automaticamente a partir de
   uma imagem sua).
4. Criar a conta de desenvolvedor na Google Play Console (taxa única de
   USD 25) e preencher a ficha do app (descrição, capturas de tela,
   política de privacidade, classificação indicativa, etc.)

## Uma coisa para ter em mente sobre os dados

Com o `storage-shim.js`, os dados (clientes, vendas, etc.) ficam salvos
**localmente, só naquele celular** — não sincronizam entre aparelhos
diferentes nem fazem backup na nuvem sozinhos. Para isso, o próximo passo é
conectar o app ao backend real que já construímos (`novix-backend`) ou ao
Firebase, trocando as chamadas de `window.storage` por chamadas de rede
para esse backend — aí sim os dados ficam seguros na nuvem e acessíveis de
qualquer aparelho em que a pessoa fizer login.

---

## InfinitePay (cartão por aproximação)

O app agora cobra no cartão pelo InfinitePay (InfiniteTap). `npm run android` já ajusta o
`AndroidManifest.xml`. **Leia `INFINITEPAY.md`**: tem o roteiro de teste em aparelho e as
dúvidas em aberto sobre a documentação.

---

## Firebase: login e cadastro reais (projeto `inova-4d8b5`)

O app agora usa o **Firebase Authentication** (e-mail e senha) e o **Cloud Firestore**, configurados em `src/firebase.js` com o
seu `firebaseConfig`. O que o código já faz: criar conta, entrar, sair, recuperar senha por e-mail (link), manter a sessão ao
recarregar, separar os dados de cada conta no aparelho e gravar o perfil em `users/{uid}`.

### Passo a passo para conectar (você faz uma vez, no Console)
1. **Authentication** → *Começar* → aba **Sign-in method** → **E-mail/senha** → *Ativar* → Salvar.
   (Sem isso o cadastro falha com `auth/operation-not-allowed`.)
2. **Firestore Database** → *Criar banco de dados* → modo **produção** → escolha a região (ex.: `southamerica-east1`, São Paulo).
3. **Regras do Firestore**: abra *Firestore Database → Regras*, cole o conteúdo de `firestore.rules` e clique em **Publicar**.
4. **Domínios autorizados**: *Authentication → Settings → Authorized domains*. `localhost` e `inova-4d8b5.web.app` já vêm; adicione seu domínio próprio, se tiver.
5. (Recomendado) *Authentication → Settings → User actions*: deixe a **proteção contra enumeração de e-mails** ligada;
   *Authentication → Templates → Redefinição de senha*: escolha o idioma e o remetente.
6. No computador: `npm install` e `npm run dev`. Abra o endereço, crie uma conta e confira em **Authentication → Users** e em
   **Firestore → users/{uid}**.
7. Publicar na web: `npm i -g firebase-tools`, `firebase login`, `npm run deploy` (hosting + regras). O `.firebaserc` já aponta para `inova-4d8b5`.
8. Android: `npm run android` (veja o início deste arquivo). E-mail e senha funcionam sem SHA-1 (só Google exigiria).

### Segurança
- A `apiKey` do Firebase identifica o projeto e **não é segredo**; quem protege os dados são o Authentication e `firestore.rules`.
- A senha nunca é guardada pelo app (nem no aparelho, nem no Firestore). A lista local antiga de contas (`novix-users`, com senhas em texto puro) é apagada no primeiro cadastro.
- Uma sessão local antiga (`loggedIn: true`) **não** abre o app: sem usuário no Firebase, quem está de fora vê sempre a tela de entrada.
- "Senha errada" e "e-mail sem conta" dão a mesma mensagem; "Esqueci a senha" responde igual exista ou não a conta.
- O status de assinatura (`assinaturaAtiva`) **não** vai para a nuvem: cobrança precisa ser decidida pelo servidor (webhook), não pelo aparelho.

### O que ainda NÃO está na nuvem
Clientes, produtos, vendas etc. continuam **no aparelho**, separados por conta (`u:<uid>:…`). Sincronizar isso entre aparelhos é o próximo passo
(Firestore com regras próprias para cada coleção). Quem já usava o app só local: a **primeira conta criada** no aparelho herda esses dados.

### Testes
`npm run test:auth` monta o app com um **Firebase simulado** (sem internet, sem tocar no seu projeto) e roda 11 testes unitários + 40 de ponta a ponta.
**Isso prova a integração do app, não o Firebase real**: a conexão com `inova-4d8b5` só se confirma no passo 6 acima.

---

## Planos, assinaturas e controle de acesso
Veja **ASSINATURAS-ABACATEPAY.md** (tutorial: o que configurar no AbacatePay e no Supabase, regras de cada evento, como testar, o que foi e o que NÃO foi testado) e **PLANOS-E-ASSINATURAS.md** (resumo dos planos e dos arquivos).
Testes: `npm run test:planos` (servidor, 65 testes) e `npm run test:auth` (login com Firebase simulado).

## Cofre de documentos e Simulador
Veja **COFRE-E-SIMULADOR.md**.

## Boletos e cadastro de produto
Boletos por código de barras/linha digitável organizados por ano, mês e dia; produto com categoria, subcategoria, marca, localização, unidade e imagem em fundo branco: veja **BOLETOS-E-PRODUTOS.md**. Rode a migração `supabase/migrations/0013_boletos.sql` no seu Supabase (já foi aplicada no projeto inova01).

## Banco de dados e login: Supabase
O Supabase é o banco principal e o login do app. Veja **SUPABASE.md** (passo a passo) e **RELATORIO-SUPABASE.md** (o que foi feito e o que ainda precisa ser validado no seu projeto). Testes: `npm run test:supabase`.

## Conta e segurança
Cadastro completo, trocar senha de login, trocar e-mail, editar dados e sair de todos os aparelhos: veja `CONTA-E-SEGURANCA.md`.

**Para lançar o app passo a passo (GitHub → Vercel → Supabase → AbacatePay): `LANCAR-MANUALMENTE.md`.**

Auditoria completa de segurança (vulnerabilidades, correções, testes, limites e o que você precisa configurar no painel): `SEGURANCA.md`.

## Gestão da loja
Categorias com seus produtos, fornecedores dentro do produto, estoque mínimo/máximo, mais e menos vendidos, busca por nome ou código na venda, retiradas para uso pessoal e acréscimo de produtos numa venda já feita: veja `GESTAO-DA-LOJA.md`.

Orçamentos de venda (cliente, produtos, desconto, status rascunho/enviado/aprovado), PDF com logo e dados da empresa, envio por WhatsApp e aba de pedidos (rascunho/em andamento/finalizado): veja `ORCAMENTOS-E-PEDIDOS.md`.

Envio direto do orçamento para o WhatsApp do cliente (API oficial do WhatsApp Business, opcional): veja `WHATSAPP-DIRETO.md`.

Boas-vindas animada, troca de aba com animação e arrastar para o lado: veja `ANIMACAO-E-GESTOS.md`.

## Configurações (menu organizado)
O ícone de engrenagem abre uma tela cheia no estilo "menu": no topo o cartão com foto, nome, e-mail e plano (botão **Conheça nossos planos** ou **Meu plano**) e, abaixo, a lista de itens agrupados — **Conta** (Minha conta, Clientes e Assinaturas para o administrador), **Meu negócio** (Dados do negócio e idioma, Pix e recebimentos, Conectar ao InfinitePay, Lembretes e avisos), **Equipe e segurança** (Senha do dono e equipe), **Aplicativo** (Aparência, Exportar meus dados) e **Sessão** (Trocar de usuário/conta, Sair da conta). Cada linha abre a sua própria página, com a seta de voltar no topo. Itens que o plano atual ainda não libera mostram a **etiqueta do plano** (por exemplo, AVANÇADO) e, ao tocar, abrem o Meu Plano para o upgrade. O código está em `SettingsScreen` (`src/App.jsx`).


**Plano anual 16%, custos de produção, "Recebi de vendas", despesas da equipe e personalização de etiquetas:** veja **NOVAS-FUNCOES-INVESTIMENTOS-EQUIPE-ETIQUETAS.md** (migrações `0017` e `0018`, já aplicadas no projeto inova01).

**Cadastro sem País/DDD, tela de planos com ícones e diferenças em destaque, perguntas iniciais só para conta nova:** veja a seção "Tela de planos" em **PLANOS-E-ASSINATURAS.md**. O plano Médio agora também abre Investimentos e o cartão InfinitePay.
