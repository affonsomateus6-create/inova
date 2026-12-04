# INOVA — guia para lançar manualmente (GitHub → Vercel → Supabase → Cakto)

Faça na ordem. Marque cada item. **Nunca cole senhas, secrets ou chaves em chat, e-mail, print ou GitHub** — só nos campos indicados dos painéis.

---

## 0. O que tem neste pacote

| Pasta / arquivo | Para quê | Vai no GitHub? |
|---|---|---|
| `index.html`, `package.json`, `vite.config.js`, `vercel.json` | O app em si e a configuração do site | **Sim (obrigatório)** |
| `src/` (50 arquivos) | Código do app | **Sim (obrigatório)** |
| `public/` (6) e `assets/` (7) | Ícones, marca, manifesto do app instalável | **Sim (obrigatório)** |
| `.gitignore`, `.env.example`, `capacitor.config.json` | Proteção contra enviar segredos, modelo de variáveis, APK | **Sim** |
| `supabase/` (41) | Banco (migrações SQL), funções do servidor, testes de segurança | Sim (registro; o banco **já está atualizado**) |
| `*.md` e `TUTORIAL-ASSINATURAS.html` | Guias (segurança, planos, Cakto…) | Sim (recomendado) |
| `scripts/` (2) | Montar o APK Android | Opcional |
| `testes/` (68) | Testes automáticos | Opcional |
| `functions/`, `firebase.json`, `firestore.rules`, `storage.rules`, `.firebaserc`, `src/legado-firebase/` | **Legado do Firebase antigo, não usado** | Pode **não** enviar (veja SEGURANCA.md §7) |

O arquivo **`.env` não existe no pacote** (de propósito: ele tem chaves). Você cria as variáveis direto na Vercel (passo 2).

---

## 1. GitHub (envio manual pelo navegador)

O site do GitHub aceita **até 100 arquivos por envio**. Por isso, 3 lotes:

1. Crie o repositório (github.com → **New repository**; pode ser **Private**). Não marque "Add README".
2. Descompacte o zip no computador.
3. **Lote 1 – obrigatório (≈ 70 arquivos):** no repositório, **Add file → Upload files** e arraste: `index.html`, `package.json`, `vite.config.js`, `vercel.json`, `capacitor.config.json`, `.gitignore`, `.env.example` **e as pastas** `src`, `public`, `assets`. Mensagem: `INOVA - app`. **Commit changes**.
   > `.gitignore` e `.env.example` começam com ponto e às vezes ficam ocultos: ative "mostrar arquivos ocultos" (Mac: `Cmd+Shift+.`; Windows: Exibir → Itens ocultos).
4. **Lote 2 – recomendado:** envie a pasta `supabase`, a pasta `scripts` e todos os `.md` e o `.html` da raiz.
5. **Lote 3 – opcional:** pasta `testes`.
6. **index.html tem de ficar na raiz do repositório** (não dentro de uma pasta). Confira na página inicial do repositório.

> Se você tem Git instalado, é mais rápido: dentro da pasta descompactada
> `git init && git add . && git commit -m "INOVA" && git branch -M main && git remote add origin https://github.com/SEU-USUARIO/SEU-REPO.git && git push -u origin main`

---

## 2. Vercel (publica o site sozinho a partir do GitHub)

1. vercel.com → **Add New → Project** → escolha o repositório → Framework **Vite** (já vem no `vercel.json`).
2. Antes de **Deploy**, em **Environment Variables** (Production, Preview e Development), crie:

| Nome | Valor |
|---|---|
| `VITE_SUPABASE_URL` | `https://meykcckydjhqsqupqdhy.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | a chave **publicável** `sb_publishable_…` (Supabase → Project Settings → API). **Nunca** a `service_role`/`sb_secret` — o app recusa |
| `VITE_APP_URL` | o endereço final do app, ex.: `https://inova01.vercel.app` |

3. **Deploy.** Se mudar as variáveis depois, faça **Redeploy**.
4. Settings → **Deployment Protection**: desligue "Vercel Authentication" (o app é público).

---

## 3. Supabase (projeto `meykcckydjhqsqupqdhy`)

**Banco: já está atualizado** (todas as migrações até a `0021` foram aplicadas, inclusive segurança e links do Cakto). Não precisa rodar SQL de novo.

Falta só configurar no painel (nada disso dá para fazer por fora):

- [ ] **Authentication → URL Configuration:** *Site URL* = endereço do app; adicione o mesmo em *Redirect URLs* (senão o link de "esqueci a senha" e o de confirmação de e-mail não voltam ao app).
- [ ] **Authentication → Providers → Email:** *Confirm email* ligado e **Minimum password length = 8**.
- [ ] **Authentication → Hooks → Password Verification:** apontar para `public.hook_verificar_senha` (trava por conta: 5 erros/15 min).
- [ ] **Authentication → Password security → Leaked password protection:** ligar (exige plano Pro).
- [ ] **Edge Functions → Secrets** (veja passo 4): `CAKTO_WEBHOOK_SECRET`, e, opcionais, `CAKTO_CLIENT_ID` / `CAKTO_CLIENT_SECRET`.
- [ ] **Redeploy da função do webhook** com a versão deste pacote (ela passou a registrar avisos recusados). Pelo computador:
  ```
  supabase functions deploy cakto-webhook --no-verify-jwt --project-ref meykcckydjhqsqupqdhy
  supabase functions deploy assinatura-acoes --project-ref meykcckydjhqsqupqdhy
  ```
  (Hoje no ar: `cakto-webhook` v2, `assinatura-acoes` v2, `whatsapp-enviar` v1.)

---

## 4. Cakto (pagamentos)

**Links de checkout dos 3 planos × 3 ciclos já estão gravados no banco** (migração 0021). Falta conectar o aviso de pagamento:

1. Cakto → **Integrações → Webhooks → Novo webhook**.
2. **URL:** `https://meykcckydjhqsqupqdhy.supabase.co/functions/v1/cakto-webhook`
3. **Produtos:** os planos Inicial, Médio e Avançado (todas as ofertas, inclusive semestral e anual).
4. **Eventos:** marque todos os de compra, assinatura (criada, renovada, atrasada, cancelada, pausada, retomada), reembolso e chargeback.
5. Salve e **copie o "secret" do webhook** → Supabase → **Edge Functions → Secrets** → nome `CAKTO_WEBHOOK_SECRET`. Espere 1 minuto.
   **Sem esse secret, o pagamento NÃO libera o acesso** (todo aviso é recusado de propósito).
6. (Opcional – cancelar na Cakto direto pelo app) Cakto → Integrações → API → criar credencial (assinaturas: ler e cancelar) → Secrets `CAKTO_CLIENT_ID` e `CAKTO_CLIENT_SECRET`. Sem isso, o pedido de cancelamento fica na fila para você cancelar na Cakto.
7. **Conferir as ofertas:** cada oferta na Cakto precisa cobrar o valor do plano/ciclo:

| Plano | Mensal | Semestral | Anual | Códigos (final do link) |
|---|---|---|---|---|
| Inicial | R$ 47,00 | R$ 256,62 | R$ 473,76 | `32itjqz_1414110` / `4gnsi69` / `3e9iu56` |
| Médio | R$ 89,00 | R$ 485,94 | R$ 897,12 | `breujqj` / `39gcapd` / `wizg3pv_1323520` |
| Avançado | R$ 137,00 | R$ 748,02 | R$ 1.380,96 | `kfhb39v` / `9xdoypj` / `4ty7vfu` |

   (Se o plano Avançado deve custar R$ 135 em vez de R$ 137, é preciso mudar o preço no app/banco — me avise.)

---

## 5. Primeiro teste de ponta a ponta (faça antes de divulgar)

1. Abra o site → **Crie sua conta** → confirme o e-mail → faça login.
2. Na tela de planos escolha **Mensal** e toque em **ASSINAR** num plano → deve abrir o checkout da Cakto.
3. Faça uma **compra de teste** (ou o menor valor possível e depois reembolse).
4. Em até alguns segundos o app deve liberar o plano sozinho (ou ao tocar "Já paguei").
5. Painel administrador (conta que está na tabela `admins`) → **Clientes e Assinaturas → Alertas**: se aparecer "oferta desconhecida", o código da oferta no aviso é diferente do final do link → corrija em *Configurações* e use **Reprocessar**. Aba **Segurança**: deve mostrar o aviso de hook até você ligá-lo (passo 3).
6. Em **Configurações → Meu plano** confira: ver planos, trocar de plano e cancelar.
7. Teste o cancelamento de uma conta de teste; **trocar de plano** exige que alguém cancele o plano antigo na Cakto (não é automático).

---

## 6. Rodar o teste de segurança no banco (1 minuto)

Supabase → **SQL Editor** → cole `supabase/tests/seguranca_real.sql` → Run. Resultado esperado: `RESULTADO_SEGURANCA {"falhas": []}`. O teste não grava nada (desfaz tudo).

---

## 7. Se algo der errado

| Sintoma | Causa mais provável |
|---|---|
| Site abre em branco | Variáveis `VITE_*` não cadastradas / Redeploy esquecido |
| "Chave service_role recusada" | Você colocou a chave secreta; use a `sb_publishable_…` |
| Pagamento feito e plano não libera | `CAKTO_WEBHOOK_SECRET` ausente/errado (a Cakto mostra 401 no histórico do webhook) ou oferta desconhecida (aba Alertas) |
| "O pagamento deste plano ainda não foi configurado" | Link do plano/ciclo vazio no banco (Clientes e Assinaturas → Configurações) |
| Link do e-mail (confirmar/esqueci a senha) abre erro | *Site URL* / *Redirect URLs* do Supabase sem o endereço do app |
| Conta bloqueada por senhas erradas | Normal: espere 15 minutos |

Documentos detalhados: `SEGURANCA.md`, `ASSINATURAS-CAKTO.md`, `PLANOS-E-ASSINATURAS.md`, `DEPLOY-VERCEL.md`, `SUPABASE.md`.

> **Aviso:** o login com **Google/Facebook** (que estava na ideia original do app) **ainda não está implementado**: hoje a entrada é por e-mail e senha. Se quiser, é um próximo passo (exige criar o app no Google Cloud/Meta e ativar o provedor no Supabase).
