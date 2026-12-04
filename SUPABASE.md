# INOVA + Supabase: guia de implantação

O Supabase (PostgreSQL) é o **banco principal**; o login é o **Supabase Auth**. O app guarda no aparelho só uma **cópia** para abrir rápido e funcionar sem internet.

```
App (React/Capacitor) ──window.storage──▶ cópia local do aparelho ──dadosService──▶ Supabase (Auth + PostgreSQL com RLS)
         só a chave PÚBLICA (anon)                                               cada linha tem user_id = auth.uid()
```

## 1) Colocar no ar (passo a passo)
1. **Crie um projeto** em supabase.com.
2. **Tabelas e segurança:** SQL Editor → New query → cole **todo** `supabase/migrations/0001_inova_dados.sql` → Run. (Pode rodar de novo: é idempotente.)
3. **Prova do isolamento no banco:** SQL Editor → cole `supabase/tests/isolamento.sql` → Run. Tem que terminar em *"OK: isolamento comprovado..."*. Roda numa transação e termina em ROLLBACK (não deixa nada). Se aparecer *"FALHA: ..."*, **não use em produção**.
4. **Autenticação** (Authentication):
   * *URL Configuration*: **Site URL** = o endereço do app (`VITE_APP_URL`); em **Redirect URLs** inclua o mesmo endereço e `http://localhost:5173` (desenvolvimento). Sem isso o link do e-mail de "Esqueci a senha" não volta ao app.
   * *Providers → Email*: escolha **Confirm email** (recomendado em produção: a pessoa precisa clicar no link antes de entrar; o app já trata isso) e aumente o **tamanho mínimo da senha** (o app aceita a partir de 6).
   * *SMTP*: o envio padrão do Supabase é só para testes e tem limite baixo. **Configure um SMTP próprio** antes de lançar.
   * *Email Templates*: traduza para português (confirmação e recuperação de senha).
5. **Chaves:** Project Settings → API. Copie a URL e a chave **anon / publishable** para o `.env` (`cp .env.example .env`). **NUNCA** coloque a `service_role` / `sb_secret_`: ela ignora o RLS. Se colocar por engano, o app a **recusa** e não conecta.
6. `npm install` (traz o `@supabase/supabase-js`) → `npm run dev`.
7. **Prova do isolamento pelo aplicativo (obrigatória antes de lançar):** `npm run supabase:testar-isolamento`. Cria 2 usuários de teste e tenta, em todas as tabelas, ler/alterar/apagar/se passar pelo outro. Precisa de "Confirm email" **desligado** durante o teste (ou usuários já confirmados em `ISOLAMENTO_EMAIL_A/SENHA_A/EMAIL_B/SENHA_B`). Depois apague os 2 usuários em Authentication → Users.
8. `npm run build` (as variáveis `VITE_*` são embutidas na hora do build). Android: `npm run android`.

## 2) Tabelas (18, todas com RLS)
| Tabela | Guarda | Chave do app |
|---|---|---|
| `perfis` | dados pessoais e do estabelecimento (nome, e-mail, loja, ramo, país, WhatsApp, onboarding). Criada sozinha no cadastro | `novix-account` |
| `configuracoes` | ajustes (chave Pix), proteção por senha (só o hash), acesso de funcionários (só hashes), onboarding | `novix-settings`, `novix-protecao`, `novix-acessos` |
| `clientes` | clientes cadastrados (com foto reduzida) | `novix-clients` |
| `produtos` | produtos e estoque | `novix-products` |
| `vendas` | vendas | `novix-sales` |
| `pedidos` | pedidos de compra a fornecedores | `novix-pedidos` |
| `precos_compra` | histórico de compras (preço pago por produto e fornecedor) | `novix-precos-compra` |
| `movimentos_estoque` | entradas/saídas de estoque | `novix-mov-estoque` |
| `fornecedores` | fornecedores | `novix-fornecedores` |
| `contas_pagar` | despesas / contas a pagar | `novix-contas-pagar` |
| `recebiveis` | contas a receber | `novix-recebiveis` |
| `cobrancas` | cobranças a clientes | `novix-cobrancas` |
| `pagamentos` | pagamentos recebidos | `novix-payments` |
| `investimentos` | investimentos | `novix-investments` |
| `funcionarios` | funcionários, **salários, bônus, lançamentos e pagamentos** (dentro de cada registro) | `novix-funcionarios` |
| `pedidos_tap` | cobranças no cartão (Tap to Pay) | `novix-tap-orders` |
| `cenarios` | cenários do simulador | `novix-cenarios` |
| `leituras_scanner` | histórico do scanner de estoque | `novix-scan-log` |

Os **relatórios** são calculados pelo app a partir dessas tabelas. Cada tabela de dados tem `user_id` (dono), `id`, `dados` (jsonb com o registro do app), colunas de apoio geradas (ex.: `nome`, `codigo`, `data`), `criado_em` e `atualizado_em`. A fonte única do mapa é `src/tabelasSupabase.json` (o SQL é gerado dele por `npm run supabase:gerar-sql`).
**Ficam só no aparelho (de propósito):** idioma e tema, rascunho do onboarding, cache de plano, contas locais antigas.

## 3) Segurança
* **RLS ligado em todas as tabelas.** Políticas de SELECT, INSERT, UPDATE e DELETE: `user_id = (select auth.uid())`. O `user_id` vem do **token** de quem está logado, nunca do que o app manda: o app nem envia `user_id` (o banco usa `DEFAULT auth.uid()`).
* **`user_id` não muda:** gatilho `inova_tocar` recusa trocar o dono de uma linha.
* **Quem não fez login (`anon`) não acessa nada.** Só o papel `authenticated`, e só as próprias linhas.
* **Sem `service_role` no app:** trava no código (`src/supabase.js`) + teste que procura chaves no código.
* **O plano não é decidido pelo aparelho:** `assinaturaAtiva` e a sessão local nunca sobem para o banco.
* **Linhas de até ~1 MB** (proteção contra abuso). Fotos são reduzidas no app antes de guardar.
* Verificações: `npm run supabase:verificar` (confere o SQL), `supabase/tests/isolamento.sql` (no banco), `npm run supabase:testar-isolamento` (pela API, como um usuário de verdade).

## 4) Como o app se comporta
* **Cadastro** (nome, e-mail, senha, dados da loja) → cria a conta e o perfil. Com "Confirm email" ligado, o app avisa para confirmar o e-mail.
* **Login/logout:** a sessão fica guardada e renova sozinha (continua logado ao reabrir). **Esqueci a senha:** e-mail com link → tela "Criar nova senha" no app.
* **Outro aparelho:** o mesmo login baixa tudo do banco. Ao voltar para o app (a cada 45 s no mínimo), uma chamada leve (`inova_versao`) vê se outro aparelho mexeu e, se sim, recarrega os dados.
* **Sem internet:** tudo funciona com a cópia local; as mudanças ficam **pendentes** (guardadas no aparelho) e sobem sozinhas ao voltar a conexão. Fechar o app antes de subir não perde nada.
* **Nada é apagado por engano:** só se apaga no banco o que a pessoa apagou **depois de ler o banco**. Aparelho novo/vazio sem conseguir ler os dados **une** (não apaga).
* **Sair da conta:** primeiro sobe o que falta; se subiu tudo, **apaga a cópia local** (aparelho compartilhado não guarda dados). Sem internet, a cópia fica e sobe no próximo login.
* **Conflitos:** dois aparelhos mexendo no **mesmo item** ao mesmo tempo: vale a última gravação (por item). Itens diferentes não se atrapalham.

## 5) O que ainda NÃO está feito (e o que precisa de você)
* **Cobrança / planos (histórico: Cakto, substituída pelo AbacatePay na migração 0024):** o código de planos e assinaturas (Cloud Functions + Firestore) depende do login do **Firebase** e **não está mais ligado** ao app. Com o login no Supabase, o app mostra a vitrine de planos em modo local ("Pagamento em breve"). Para cobrar de verdade é preciso migrar o webhook da Cakto e a tabela de assinaturas para o Supabase (Edge Function + tabelas `planos`/`assinaturas` só de escrita do servidor). O código antigo está em `src/legado-firebase/` e em `functions/`.
* **Contas antigas do Firebase** não foram migradas: quem já tinha conta precisa se cadastrar de novo no Supabase.
* **Cofre de documentos** (arquivos grandes) continua só no aparelho (IndexedDB). Para nuvem: Supabase Storage com políticas por pasta `user_id` (próximo passo).
* **Fotos** ficam dentro do registro (reduzidas a ~480 px). O ideal a longo prazo é o Supabase Storage.
* **Tempo real** (atualização instantânea entre aparelhos) não foi ligado: a atualização acontece ao voltar para o app.
* **Link de recuperação no app Android:** o e-mail abre o endereço `VITE_APP_URL` (versão web). Abrir direto dentro do app instalado exige configurar um *deep link* (não feito).
* **Backups:** use o backup automático do plano do Supabase (ou `pg_dump`).

---
## Projeto `inova01` (meykcckydjhqsqupqdhy) — contas ligadas

- Banco aplicado: `supabase/migrations/0004_inova_dados_compacta.sql` (mesmo resultado de 0001+0003: 19 tabelas do app, RLS em todas, 75 policies; as 2 tabelas do formulário público continuam).
- Cada cadastro aparece em **Authentication → Users** e em **Table Editor → perfis** (nome, e-mail, data).
- `.env` (não vai para o Git) já aponta para este projeto com a chave publicável. Rode `npm install` e `npm run dev`.
- Configure no painel (o assistente não consegue mudar): **Authentication → URL Configuration**: Site URL = o endereço do app e adicione-o em Redirect URLs (senão o link de "Esqueci a senha" não volta ao app). **Authentication → Sign In / Providers → Email**: decida se exige confirmar o e-mail (com ligado, a pessoa só entra depois de clicar no link; o app já trata os dois casos).
- Google/Facebook: ainda NÃO ligados. Precisam de um app no Google Cloud / Meta e do Client ID/Secret em Authentication → Providers.

## Teste grátis de 7 dias e assinatura (migração 0005, já aplicada no projeto inova01)
**Fluxo:** cria a conta → tela "Experimente o INOVA grátis por 7 dias" → botão **Começar teste grátis** → usa por 7 dias (faixa "faltam N dias" no topo) → acabou: tela "Seu teste grátis terminou" com os dois planos (links da Cakto) → sem acesso até assinar.
**Quem manda é o banco** (relógio do servidor): o bloqueio vale para TODAS as tabelas de dados (política restritiva `inova_acesso_exigido`), então mexer no app ou no relógio do celular não adianta. O teste só começa **uma vez por conta**; o app não consegue estender o prazo (as colunas `teste_*`, `assinante_ate` e `plano` não têm permissão de escrita para o usuário).
**Liberar quem pagou (por enquanto manual):** no Supabase → SQL Editor:
```sql
select public.inova_liberar_assinante('email-da-conta@exemplo.com', 31, 'avancado');  -- ou 'inicial'
```
Soma 31 dias a partir de hoje (ou do fim do período atual, se ainda vigente). Para ver quem está em teste/assinante: `select email, teste_ate, assinante_ate, plano from public.perfis order by criado_em desc;`
**Atualização (migrações 0011/0012):** a liberação automática pelo pagamento já existe (webhook do AbacatePay → Edge Function `abacatepay-webhook` → banco). Veja **ASSINATURAS-ABACATEPAY.md**. (Texto antigo, ignore: quem paga ficava na tela de bloqueio até você rodar o comando acima.
**Limite conhecido:** quem cria outra conta com outro e-mail ganha outro teste (para reduzir, ligue a confirmação de e-mail no Supabase → Authentication).
**Testes:** `supabase/testes/teste_gratis.sql` (19 verificações no banco real, desfeitas no fim) e `testes/e2e_teste_gratis.cjs` (24 verificações do app com o Supabase simulado).

## Códigos de barras, etiquetas e caixa com leitor (migração 0006, já aplicada no projeto inova01)

Sem tabelas novas. Colunas geradas em `produtos` (`barcode`, `barcode_type`, `internal_code`, `label_enabled`), `movimentos_estoque` (`produto_id`, `tipo`, `origem`, `operacao_id`) e `vendas` (`produto_id`, `operacao_id`); índices únicos **por empresa** para código de barras, código interno e operação (estoque nunca soma/baixa duas vezes); CHECKs de formato. Detalhes e limites: `CODIGOS-DE-BARRAS.md`. Teste do banco real (desfeito no fim): `supabase/testes/codigos_barras.sql`.


## Categorias e retiradas para uso pessoal (migração 0007, já aplicada no projeto inova01)

Duas tabelas novas, `categorias` e `retiradas_pessoais`, com RLS por usuário como as demais (só criam; não alteram nada existente). Detalhes: `GESTAO-DA-LOJA.md`.

## Entradas de dinheiro no caixa (migração 0008, já aplicada no projeto inova01)

Uma tabela nova, `entradas_caixa` (troco, reforço, aporte), com RLS por usuário. O pagamento dividido em duas formas não precisa de tabela: fica na própria venda (`dados`). Detalhes: `GESTAO-DA-LOJA.md`.

## Orçamentos e pedidos (migração 0009, já aplicada no projeto inova01)

Duas tabelas novas, `orcamentos` e `pedidos_venda`, com RLS por usuário como as demais (só criam; não alteram nada existente). Os dados da empresa (logo, CNPJ...) ficam em `configuracoes`, que já existia. Detalhes: `ORCAMENTOS-E-PEDIDOS.md`.

## Envio direto pelo WhatsApp Business (migração 0010 + função `whatsapp-enviar`, já publicadas no projeto inova01)

Duas tabelas novas, `whatsapp_contas` e `whatsapp_envios`, com RLS ligado e **sem políticas** (só a função acessa, com a chave de serviço do próprio Supabase; o app não lê nem escreve nelas). A função `supabase/functions/whatsapp-enviar` exige login (verify_jwt). Detalhes e passo a passo da Meta: `WHATSAPP-DIRETO.md`. Para publicar de novo a partir do seu computador: `supabase functions deploy whatsapp-enviar`.

## Link do e-mail abrindo em "localhost:3000" (confirmar conta, recuperar senha, trocar e-mail)
Esse endereço vem do **Site URL do Supabase**, que já nasce como `http://localhost:3000`. Não é o código do app: ele só pede que o link volte para `VITE_APP_URL` (e, se faltar, para o endereço do site; nunca para localhost em produção). Mas **o Supabase só aceita esse pedido se o endereço estiver na lista de permitidos**; senão ele ignora e usa o Site URL.

No painel do Supabase (projeto `meykcckydjhqsqupqdhy`) → **Authentication → URL Configuration**:
1. **Site URL**: `https://inova01.vercel.app` (ou o seu domínio próprio, o mesmo de `VITE_APP_URL` na Vercel).
2. **Redirect URLs** (Add URL): `https://inova01.vercel.app`, `https://inova01.vercel.app/**` e, só para desenvolvimento, `http://localhost:5173`.
3. Salve. Depois teste com um e-mail NOVO (links de e-mails antigos continuam com o endereço antigo).

Também confira na Vercel (Settings → Environment Variables) que `VITE_APP_URL` está igual ao Site URL e **refaça o deploy** depois de mudar variáveis.

## Cobrança Pix automática (`VITE_API_URL`)
Era fixo em `http://localhost:3001`. Agora só existe se você definir `VITE_API_URL` (servidor próprio de Pix). Sem ela, o Pix usa a chave cadastrada em Ajustes (QR e copia e cola) e **não chama servidor nenhum**.


**Migração 0013 (boletos):** cria a tabela `boletos` (com RLS por usuário). Veja **BOLETOS-E-PRODUTOS.md**.

**Migrações 0017 e 0018:** 0017 muda o preço do ciclo **anual** para 16% de desconto (`assinatura_ciclos`: mensal × 12 × 0,84 → Inicial 47376, Médio 89712, Avançado 138096 centavos). 0018 cria as tabelas **`custos_producao`** (Investimentos › Custos de produção) e **`despesas_equipe`** (despesas por funcionário), no mesmo molde das outras (RLS ligado, cada conta só vê as próprias linhas, `anon` sem acesso, gatilho `inova_tocar`) e atualiza `inova_versao()` para contar as duas. As duas já foram aplicadas no projeto inova01; a personalização de etiquetas não criou tabela (fica em `configuracoes`, chave `novix-settings`, campo `etiquetaModelo`). Veja **NOVAS-FUNCOES-INVESTIMENTOS-EQUIPE-ETIQUETAS.md**.

**Migrações 0015 e 0016 (Semestral/Anual):** 0015 cria `assinatura_ciclos` (preço, link e ofertas por plano e ciclo), as colunas `ciclo` em `assinaturas` e `checkouts` e atualiza `inova_iniciar_checkout`, `inova_meu_plano`, `cakto_aplicar`, o resumo do admin (MRR normalizado por mês) e `admin_salvar_ciclo`; 0016 faz o plano mais alto valer entre assinaturas ainda válidas. Já aplicadas no projeto inova01 e as Edge Functions `cakto-webhook` e `assinatura-acoes` foram republicadas. Veja **ASSINATURAS-ABACATEPAY.md**.

**Migração 0014 (três planos):** aceita o plano `medio`, cadastra Inicial R$ 47 / Médio R$ 89 / Avançado R$ 137 e apaga os links antigos da Cakto (eram de R$ 89,90 e R$ 175). Veja **ASSINATURAS-ABACATEPAY.md**.
