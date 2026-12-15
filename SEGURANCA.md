# SEGURANÇA DO INOVA — auditoria, correções, testes e o que ainda depende de você

> Este documento **não** diz que o INOVA é "100% seguro" — nenhum sistema é. Ele diz o que foi examinado,
> o que foi corrigido, **como foi testado** e o que continua sendo risco ou depende de configuração sua.

Data da auditoria: 26/11/2026 · Projeto Supabase: `meykcckydjhqsqupqdhy` · App: https://inova01.vercel.app

---

## 1. Arquitetura analisada

| Parte | Tecnologia | Onde a segurança é decidida |
|---|---|---|
| App (web/PWA/APK via Capacitor) | React + Vite | **Nunca** é a fonte da verdade. Tudo que o app "decide" é repetido no banco. |
| Login | Supabase Auth (e-mail+senha, Google/Facebook) | Servidor do Supabase (hash de senha, JWT, confirmação de e-mail) + *hook* de senha (travamento) |
| Dados do comerciante | Postgres, 27 tabelas, RLS em todas | Políticas RLS comparando `user_id = auth.uid()` |
| Plano / acesso / limites | Triggers + RPCs `security definer` | Banco. Só a função `cakto_recalcular_acesso` (chamada pelo webhook) grava plano |
| Pagamentos | Cakto → Edge Function `cakto-webhook` | Assinatura HMAC + idempotência, no servidor |
| Hospedagem | Vercel (`vercel.json` com cabeçalhos de segurança) | CSP, HSTS, X-Frame-Options etc. |
| Legado | Arquivos do antigo Firebase ainda no projeto | Não usados (ver §7) |

Não existe: IA/chatbot (item 7 do pedido não se aplica), bucket de Storage (fotos e anexos vão dentro dos registros),
logins separados de funcionário/gerente (funcionários são **cadastros** dentro da conta do proprietário).

---

## 2. Vulnerabilidades encontradas

Gravidade: **Crítica** = dinheiro/dados de todos; **Alta** = dado de um usuário ou abuso comercial relevante; **Média**; **Baixa**.

| # | Achado | Gravidade | Situação |
|---|---|---|---|
| V1 | Usuário comum conseguia chamar o banco direto (API REST) e tentar gravar colunas sensíveis de `perfis` (plano, validade, e-mail) | **Crítica** | Corrigida — permissão de coluna só em `dados/email/nome`; plano só via função de servidor |
| V2 | Sem trava de força bruta no servidor (só o limite padrão do Supabase) | Alta | Corrigida no app **e** no banco (hook: 5 erros/15 min). **Falta ligar o hook no painel (§7)** |
| V3 | E-mail do perfil podia divergir do e-mail do login (falsificação de identidade na tela/admin) | Alta | Corrigida — trigger trava/recusa e registra evento |
| V4 | Planos pagos liberados apenas por regra do app (cliente adulterado liberaria Premium) | **Crítica** | Corrigida — gate de plano nos triggers do banco (Médio/Avançado) e limites do Inicial |
| V5 | Teste grátis repetível trocando de e-mail (Gmail com ponto/`+`, e-mail descartável, mesmo telefone) | Alta | Corrigida — chave normalizada + telefone (10 últimos dígitos) + domínios descartáveis; guardado só como hash (LGPD) |
| V6 | Senha mínima de 6 caracteres | Média | Corrigida — 8 caracteres no app; **configurar no Supabase também (§7)** |
| V7 | Sessões antigas continuavam válidas após trocar/redefinir a senha | Alta | Corrigida — `signOut` de outras sessões após a troca |
| V8 | Webhook recusado (assinatura inválida) não deixava rastro | Média | Corrigida — registro limitado a 200/h (**exige redeploy da função, §7**) |
| V9 | Sem rastro de mudanças importantes (plano, admin, assinatura, e-mail) | Média | Corrigida — `seguranca_eventos` (180 dias, sem senha/token) + aba **Segurança** no painel admin |
| V10 | Sem caminho de exclusão de conta (LGPD) | Média | Corrigida — `inova_excluir_minha_conta()` + tela "Excluir minha conta" |
| V11 | `window.open` sem proteção de `opener` (aba aberta podia redirecionar o app) | Baixa | Corrigida |
| V12 | Sem cabeçalhos de segurança (CSP, HSTS, frame, nosniff, referrer, permissions) | Média | Corrigida em `vercel.json` |
| V13 | Tabelas internas (admins, eventos, tentativas…) sem política para usuário comum | Info | Está **correto**: RLS ligado e nenhuma política = ninguém (exceto servidor) acessa. É o que o aviso INFO do Supabase mostra. |
| V14 | Chave do Firebase e regras antigas ainda no projeto | Baixa | Não usadas; **apagar/restringir manualmente (§7)** |

---

## 3. O que foi implementado (por seção do pedido)

1. **Login/autenticação** — senha ≥ 8; pausa local após 5 erros/10 min; hook no servidor após 5 erros/15 min;
   encerra outras sessões ao trocar senha; recuperação por link de e-mail do Supabase; só o dono altera seus dados de acesso (RLS + permissões de coluna).
2. **APIs** — todas as tabelas com RLS por `auth.uid()`; `user_id` imutável (trigger); RPCs `admin_*` exigem `inova_sou_admin()`; `anon` só vê campos do formulário público e insere respostas (por desenho).
3. **Teste grátis** — decidido no banco (`inova_iniciar_teste`), uma vez por pessoa, independente do e-mail.
4. **Pagamentos** — plano só muda por `cakto_recalcular_acesso`, acionada pelo webhook autenticado (HMAC), idempotente por evento; cancelamento/atraso/reembolso/chargeback recalculam o acesso; histórico em `assinaturas`/`pagamentos`/`cakto_eventos`.
5. **Senhas** — nunca passam pelo INOVA (Supabase Auth guarda o hash); nenhuma tabela pública tem senha; nenhuma credencial administrativa aparece no painel.
6. **Sessões** — expiração/refresh do Supabase; troca de senha derruba as outras sessões. *Limite: um token já emitido continua válido até expirar (≈1 h por padrão) — comportamento padrão de JWT.*
7. **IA** — não existe no INOVA. Se for adicionada, repetir esta auditoria.
8. **Registros excluídos / LGPD** — exclusão de conta apaga dados do usuário; guarda só o hash da chave de teste grátis (impede reabuso sem manter e-mail/telefone). Recusa excluir contas de administrador e com assinatura ativa/em atraso/pausada.
9. **APK** — nenhuma chave privada no app (só a chave *publicável* do Supabase, feita para ser pública); o plano é imposto pelo banco, então APK modificado não libera nada.
10. **E-mail** — confirmação de e-mail obrigatória para teste; e-mail do perfil travado ao do login; admin só pela tabela `admins` (sem escrita pelo usuário).
11. **Código-fonte** — varredura de segredos no projeto: nenhuma chave `service_role`, segredo do Cakto ou chave privada no código do app (as ocorrências de "service_role" são só comentários e testes que *recusam* essa chave se alguém a colocar no app). `.env` real não está no projeto nem entra no zip. **Achado:** a chave web do Firebase antigo (`AIza…`) está em `src/legado-firebase/firebase.js` — chave web não é segredo, mas o arquivo é legado e deve ser apagado e a chave restrita/apagada no Google Cloud (§7).
12. **Banco** — 27 tabelas, 107 políticas, RLS em todas; `anon` sem acesso exceto as 2 políticas do formulário público; `verificar-sql.mjs` valida isso de forma estática.
13. **Fotos/arquivos** — não há bucket; imagens ficam dentro do registro do dono (protegidas pela mesma RLS), são recodificadas em JPEG, comprovantes ≤ 400 KB, cofre validado.
14. **Administração** — administrador geral = tabela `admins` (só servidor grava). Dono = dados da própria conta. **Funcionário/gerente não têm login próprio hoje**; são cadastros do dono, então não há degrau de privilégio a escalar. Se um dia houver login de funcionário, é preciso desenhar papéis no banco antes.
15. **Monitoramento** — `login_tentativas`, `seguranca_eventos` (sem senha/token), painel admin → aba **Segurança**.

---

## 4. Testes realizados (controlados, sem tocar dados reais)

Método: blocos SQL no banco real que criam contas sintéticas `@inova.invalid`, executam o ataque e terminam com
`raise exception` proposital — **tudo é desfeito** (rollback). Conferido depois: **0 contas de teste restantes**.
Arquivo: `supabase/tests/seguranca_real.sql`. No app: Playwright contra um Supabase simulado + testes unitários.

| # | Cenário pedido | Resultado |
|---|---|---|
| 1 | Entrar só com e-mail, sem autenticação | **Aprovado** — sem senha/JWT válido a API devolve nada |
| 2 | Acessar conta sem autorização | **Aprovado** |
| 3 | Acessar a API de outro usuário (ler/gravar/apagar) | **Aprovado** — isolamento em todas as tabelas |
| 4 | Liberar premium sem pagamento (UPDATE em `perfis`, RPCs, tabelas de assinatura) | **Aprovado** — negado; plano não muda |
| 5 | Reutilizar teste grátis (outro e-mail, Gmail com ponto/`+`, descartável, mesmo telefone) | **Aprovado** |
| 6 | Ver senhas/credenciais/hash | **Aprovado** — tabelas internas inacessíveis ao usuário |
| 7 | Usar sessão revogada | **Parcial** — logout das outras sessões foi testado no app (simulado); o token JWT já emitido vale até expirar (limite do Supabase). Não dá para provar isso em SQL |
| 8 | Acessar dados de outra empresa | **Aprovado** |
| 9 | Manipular requisições pelo navegador (trocar `user_id`, plano, e-mail, campos) | **Aprovado** — `user_id` imutável, colunas travadas, limites no banco |
| 10 | Acessar arquivos privados | **Aprovado/N-A** — não há bucket; anexos seguem a RLS do dono |
| 11 | Alterar permissões de funcionários / virar admin | **Aprovado** — não há como se promover (`admins` sem escrita) |
| 12 | Manipular status de pagamento | **Aprovado** — tabelas de pagamento só pelo servidor; webhook sem assinatura é recusado |
| 13 | Extrair dados via IA | **Não se aplica** — o INOVA não tem IA |

Resumo numérico: ≈103 verificações no banco real + testes do app (conta 82, CSP 7, segurança estática 7, webhook 9, painel admin 94)
+ a suíte completa do projeto. Falhas encontradas durante o processo foram **corrigidas** (lista no histórico: telefone com máscara,
alias ambíguo no SQL, `window.open` sem `opener`, ausência de cabeçalhos, `signOut` simulado) e duas expectativas de teste estavam
erradas (formulário público do `anon` é intencional; não há bucket) — foram corrigidas e documentadas, **não** foram "aprovadas por afrouxar a proteção".

### Segunda auditoria (depois de implementar)
- Advisor de segurança do Supabase: **0 ERRO**. Restam 11 INFO (tabelas internas sem política = proposital), 20 WARN
  (funções `security definer` executáveis por usuário logado — todas as `admin_*` checam `inova_sou_admin()`; as `inova_*` só devolvem dados do próprio `auth.uid()`) e **1 WARN real: proteção contra senha vazada desligada** (§7).
- Nenhuma tabela sem RLS; apenas 2 políticas para `anon` (formulário público).
- Nenhuma conta de teste sobrou no banco.
- **Pendente de você (1 minuto):** depois da migração 0020 tentei reexecutar um teste curto de regressão (planos/limites/isolamento) no banco real, mas a confirmação da execução foi cancelada automaticamente pelo ambiente e **nada foi executado**. Para fechar essa checagem, cole `supabase/tests/seguranca_real.sql` no SQL Editor do Supabase e rode: o resultado aparece como `RESULTADO_SEGURANCA {"falhas": []}` (aprovado quando `falhas` está vazio) e nada fica gravado.

---

## 5. Limitações e riscos que continuam (honestidade)

- **Token JWT roubado** vale até expirar; não há como invalidar um token específico sem derrubar a sessão no Supabase.
- **Rate limit por requisição** além do padrão do Supabase Auth/Vercel não foi criado; considere o *WAF/Rate limiting* da Vercel.
- **Formulário público** (`form_respostas`) é aberto por desenho; há trava global de 300 envios/10 min — que também pode ser usada para "entupir" o formulário (negação de serviço leve).
- **Teste grátis**: quem criar e-mails *novos e reais* (não descartáveis) e telefones diferentes ainda consegue outro teste. Nenhum controle sem cobrar cartão elimina isso.
- **Tokens do WhatsApp** ficam em texto numa tabela só de servidor (sem acesso do usuário). Se quiser mais proteção, usar o Vault do Supabase.
- **QR do Pix** usa `api.qrserver.com` (terceiro recebe o código Pix). Alternativa: gerar o QR no próprio app.
- **CSP** usa `*.supabase.co`; pode ser restrita ao host exato do projeto.
- **Cota por usuário** (quantidade total de linhas) não existe; há limite de 1 MB por registro e limites de plano.
- Funcionário/gerente com login próprio **não existe**; se for criado, precisa de modelagem de papéis no banco.

---

## 6. Como ver o que está acontecendo

Painel administrador → aba **Segurança**: eventos de 24 h, gravidade alta (7 dias), contas travadas, pagamentos recusados,
entradas, aviso se a trava de senha por conta ainda não foi ligada e a lista dos últimos eventos.

---

## 7. LISTA DE CONFIGURAÇÕES QUE SÓ VOCÊ PODE FAZER (nada disso foi inventado ou feito por mim)

1. **Ligar o hook de verificação de senha** — Supabase → Authentication → Hooks → *Password Verification* → função `public.hook_verificar_senha`. Sem isso só vale o limite padrão do Supabase (a aba Segurança avisa).
2. **Proteção contra senha vazada** — Authentication → Providers/Password → *Leaked password protection* (exige plano Pro).
3. **Tamanho mínimo da senha = 8** — Authentication → Sign In / Providers → Email → *Minimum password length*.
4. **Confirmação de e-mail ligada** — Authentication → Providers → Email → *Confirm email*.
5. **Redeploy da função do webhook** (para registrar webhooks recusados):
   `supabase functions deploy cakto-webhook --no-verify-jwt`
6. **Segredo do webhook do Cakto** — conferir que está cadastrado em Supabase → Edge Functions → Secrets (você mesmo; não cole no chat).
7. **Firebase legado** — apagar `firebase.json`, `.firebaserc`, `firestore.rules`, `storage.rules`, `functions/`, `src/legado-firebase/` do repositório e, no Google Cloud, **restringir ou apagar** a chave de API antiga.
8. **Google/Facebook** — no console de cada um, deixe somente a URL de retorno do Supabase como autorizada.
9. **Se usar servidor de Pix próprio** — acrescentar o host do `VITE_API_URL` ao `connect-src` do CSP em `vercel.json`.
10. **Rate limiting** — ativar regras no Firewall/WAF da Vercel para `/` e para as chamadas à Edge Function, se quiser mais proteção.

## 8. Arquivos desta entrega

`supabase/migrations/0019_seguranca_servidor.sql`, `0019_desfazer.sql` (como desfazer), `0020_seguranca_complemento.sql`,
`supabase/backups/antes-da-0019.json` (cópia da configuração anterior), `supabase/tests/seguranca_real.sql`,
`src/authService.js`, `src/AssinaturaUI.jsx` (aba Segurança), `vercel.json`, `supabase/functions/cakto-webhook/index.ts`,
testes em `testes/` (`unit_seguranca.mjs`, `e2e_conta.cjs`, `e2e_csp.cjs`, `unit_edge_webhook_wrapper.mjs`).

---

## 9. Auditoria completa de 12/12/2026 (resumo)

**Achados e correções**
| # | Achado | Gravidade | Situação |
|---|---|---|---|
| A1 | Webhook autêntico com valor MUITO abaixo do plano (R$ 0, R$ 1) liberava acesso e só gerava alerta | Alta | Corrigido — abaixo de 50% do preço do plano fica `registrado` + alerta `valor_abaixo_do_plano` (compra e renovação). Funções `cakto-webhook` v4 e `assinatura-acoes` v8 publicadas |
| A2 | `pagamentos_pendentes` com INSERT/UPDATE/DELETE concedidos a `authenticated` (o RLS barrava, mas era permissão a mais) | Média | Corrigido — migração `0029` (backup antes em `backup_seg_20261212`) |
| A3 | Funções `abacatepay-*` antigas ainda no ar (webhook sem JWT) | Média | Neutralizadas — respondem 410. Para apagar de vez: painel Supabase → Edge Functions |
| A4 | Hook de verificação de senha parece NÃO estar ligado (`login_tentativas` vazia) | Alta | **Manual** — §7 item 1 |
| A5 | Proteção contra senha vazada desligada | Média | **Manual** — §7 item 2 (plano Pro) |

**Testes de ataque (contas fictícias, tudo desfeito com ROLLBACK)** — 25/25 bloqueados: escalar plano/validade/teste no próprio perfil, trocar `user_id`,
virar admin, ler `admins`, executar RPCs de admin, gravar/ler/alterar/apagar dados de outra conta, criar assinatura/pagamento, chamar `cakto_aplicar`,
`cakto_recalcular_acesso`, `inova_registrar_evento`, ler `cakto_eventos`, mexer em `perfis.dados`, acesso anônimo a tabelas e RPCs.
Webhook: 85 verificações em `testes/unit_assinaturas.mjs` (inclui R$ 0 e R$ 1 sem liberar).

**Riscos que continuam:** cupons e limites de uso ficam na Cakto (o INOVA não tem sistema de cupom); a Edge Function `passkey` é pública
(necessário para login) e cria um desafio por chamada — vale um limite no Firewall da Vercel/Supabase; CSP ainda permite `style-src 'unsafe-inline'`;
sem MFA obrigatório para administrador (ainda não existe nenhum admin cadastrado); chaves/senhas coladas em chat devem ser trocadas.

## Loja online (migração 0031)
Funções liberadas para `anon` de propósito: `loja_publica`, `loja_fotos`, `loja_midia`, `loja_criar_pedido` e `loja_pedido_situacao` (a página da loja não tem login). Elas não leem nada além do catálogo permitido, recalculam preço no banco e têm limites contra spam. Detalhes e testes em `LOJA-ONLINE.md`. Qualquer outra função executável por `anon` continua sendo um problema.

### Loja online — personalização (migração 0034)
Cores só `#RRGGBB`; fonte, layout e estilo são listas fechadas (a página usa fontes do sistema, nada de fonte/CSS externo); textos têm limite e são mostrados como texto (React escapa); capa e banners só `data:image/jpeg|png|webp;base64` com limite de tamanho (função `loja_banners_ok`, até 3 banners, só as chaves `imagem/titulo/texto`); Instagram só `[A-Za-z0-9._]{0,30}`. `loja_midia` só devolve imagens de loja **ativa** com acesso em dia. `loja_publica` não carrega as imagens grandes. Testado no Postgres real (rollback): valores inválidos recusados, outro lojista não edita a loja alheia.

### Loja online — pagamento online (migração 0033, Asaas)
Quem confirma pagamento é **só** o webhook do provedor, depois de o servidor conferir o pagamento no próprio Asaas (`GET /payments/{id}`). Chave de API e token do webhook ficam no Vault; as funções `loja_confirmar_pagamento`, `loja_pagamento_estornado`, `loja_vincular_cobranca`, `loja_registrar_evento` e `loja_asaas_*` são **só `service_role`**. Para `anon` ficam liberadas apenas `loja_publica`, `loja_fotos`, `loja_criar_pedido` e `loja_pedido_situacao` (esperado nos avisos do Supabase). Limite: ainda não validado contra o Asaas real (usar o sandbox primeiro).
