# Relatório: integração do Supabase ao INOVA

## Resumo honesto
A integração está **implementada e testada contra um Supabase SIMULADO**. **NÃO foi executada contra um projeto Supabase real nem contra um PostgreSQL**, porque o ambiente onde ela foi construída não tem rede nem banco. Por isso, **pelo seu próprio critério ("não considere concluída até testar que dois usuários não acessam os dados um do outro"), ela só fica concluída quando você rodar, no SEU projeto, os dois testes de isolamento** (itens 3 e 7 do `SUPABASE.md`).

## O que foi analisado
Todos os dados do negócio passavam por `window.storage` (25 chaves `novix-*`), gravadas só no aparelho; o login e o perfil usavam Firebase. Esse ponto único de armazenamento foi o encaixe da integração: o app **não foi reescrito** (mesmo design e funções).

## O que foi conectado
* **Supabase Auth:** cadastro (nome, e-mail, senha), login, logout, recuperação de senha por e-mail (com a tela "Criar nova senha"), sessão persistente, e tratamento de "confirmar e-mail".
* **PostgreSQL:** 18 tabelas, 71 políticas de RLS, gatilhos (perfil automático no cadastro, `user_id` imutável) e a função `inova_versao()`. Migração em `supabase/migrations/0001_inova_dados.sql`.
* **Motor de sincronização** (`src/dadosService.js`): cópia local + envio/recebimento, fila para quando não há internet, paginação, ordem preservada, isolamento de registros recusados.
* **Chaves:** `.env.example`, `.env` no `.gitignore`, só a chave pública no app e **recusa automática** de `service_role`/`sb_secret_`.

## Tabelas criadas
`perfis`, `configuracoes`, `clientes`, `produtos`, `vendas`, `pedidos`, `precos_compra`, `movimentos_estoque`, `fornecedores`, `contas_pagar`, `recebiveis`, `cobrancas`, `pagamentos`, `investimentos`, `funcionarios`, `pedidos_tap`, `cenarios`, `leituras_scanner` (detalhes no `SUPABASE.md`).

## O que já salva no Supabase
Dados pessoais e do estabelecimento • clientes • produtos e estoque • vendas e pedidos • histórico de compras • contas a receber e pagamentos • funcionários e salários • despesas • configurações da conta (ajustes, proteção por senha, acesso de funcionários) • cenários do simulador • histórico do scanner. Relatórios são calculados pelo app a partir disso.

## Testes executados (todos aprovados) e o que cada um prova
| Teste | Resultado | Prova |
|---|---|---|
| `verificar-sql.mjs` | 18 tabelas, 71 políticas | RLS ligado em todas; `anon` sem acesso; toda política compara `user_id` com `auth.uid()`. **12 sabotagens do SQL detectadas** |
| `unit_auth.mjs` | 12 | mensagens de erro, trava de chave secreta, nenhuma chave no código |
| `unit_dados.mjs` | 20 | motor: ordem, lotes, 2.500 itens, exclusão segura, união sem apagar, pendências após reiniciar, falhas, perfil sem `assinaturaAtiva`, registro recusado isolado. **11 sabotagens detectadas** |
| `unit_isolamento.mjs` | 7 | o teste de isolamento **aprova** o servidor correto e **reprova** cada furo (leitura, gravação em nome do outro, exclusão, alteração, anônimo, sem RLS) |
| `e2e_supabase.cjs` | 41 | app real: cadastro, login/logout, dados no banco, editar/excluir, recarregar a página, **outro aparelho**, **dois usuários no mesmo aparelho e no banco sem vazamento**, ataques diretos do usuário B, recuperação de senha, mensagens de erro, "confirmar e-mail", foto grande reduzida |
| `e2e_supabase_offline.cjs` | 19 | sem internet, reabrir sem internet, volta da internet, excluir offline, sair offline, aparelho novo com o banco fora do ar (**não apaga**), dois aparelhos, limite de e-mails |
| `e2e_supabase_chave.cjs` | 7 | chave secreta recusada; app não chama o banco |
| Regressão do app e do servidor de planos | aprovados | nada existente quebrou |

## NÃO foi testado / precisa de você
1. **O SQL não foi executado** (nem em PostgreSQL): foi verificado só estaticamente. Rode a migração no SQL Editor; qualquer erro aparece na hora.
2. **RLS real e isolamento real:** rodar `supabase/tests/isolamento.sql` e `npm run supabase:testar-isolamento` no seu projeto. **Enquanto isso não passar, a integração NÃO está concluída.**
3. **`@supabase/supabase-js` real:** os testes usam um cliente simulado; o `npm run build` com o pacote real não foi executado.
4. **E-mails** (confirmação e recuperação): dependem do SMTP e dos templates do seu projeto.
5. **Celular real / Android instalado.**

## O que ainda precisa ser configurado
Criar o projeto • rodar a migração e os testes • URLs de redirecionamento • SMTP e templates • `.env` • depois **migrar a cobrança (Cakto)** e, se quiser, **cofre e fotos para o Storage** (ver "O que ainda NÃO está feito" no `SUPABASE.md`).
