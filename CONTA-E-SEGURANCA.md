# Cadastro completo e "Minha conta" — INOVA

## O que mudou
**Cadastro** (tela "Cadastrar"): nome completo (obrigatório), nome da loja, ramo de atividade, e-mail e senha (o cadastro não pede mais país nem WhatsApp; o WhatsApp é opcional na edição da conta),
e-mail, senha com olhinho, **repetir a senha** (aviso na hora se não conferir) e **indicador de força** (fraca / média / forte).
Só nome, e-mail e senha são obrigatórios. Tudo vai para o perfil na nuvem (tabela `perfis`) e pré-preenche as perguntas iniciais.

**Configurações → "Segurança e dados da conta"**
| Opção | O que faz |
|---|---|
| Editar meus dados | Nome, loja, ramo, país e WhatsApp. Salva no aparelho e na nuvem. |
| Alterar senha de login | Pede a senha **atual**, a nova e a repetição. Não desloga o aparelho. Troca a senha do Supabase Auth (a "senha do financeiro" continua separada, no mesmo lugar de sempre). |
| Alterar e-mail de login | Pede o novo e-mail + a senha atual. O Supabase manda um link para o endereço NOVO; só depois do clique o e-mail de login muda. |
| Sair de todos os aparelhos | Encerra a sessão aqui e em todos os outros aparelhos. Os dados não são apagados. |

"Sair da conta" normal agora encerra **só este aparelho** (antes derrubava todos sem avisar).

## Como a senha atual é conferida (segurança)
O app confirma a senha atual entrando com ela num cliente descartável (sem gravar sessão, sem disparar eventos no cliente principal).
Se estiver errada, nada é alterado. A senha nunca é guardada no aparelho, no perfil ou em log.

## O que você precisa conferir no Supabase (painel, não é SQL)
1. **Authentication → URL Configuration**: o endereço do seu site (Vercel) deve estar em *Site URL* e em *Redirect URLs* — o link de troca de e-mail volta para ele.
2. **Authentication → Providers → Email**: *Secure email change* (padrão ligado) faz o Supabase mandar confirmação nos DOIS e-mails (antigo e novo) — a troca só vale depois de confirmar o(s) link(s). É o comportamento mais seguro; deixe ligado.
3. **SMTP próprio**: o e-mail embutido do Supabase tem limite baixo de envios por hora e serve só para teste. Para uso real, configure SMTP (Authentication → SMTP Settings).
Nenhuma migração de banco é necessária para este recurso.

## Ainda NÃO existe
- Excluir a conta (apagar tudo) — exige decisão sobre dados financeiros e cobrança; não foi implementado.
- Login com Google/Facebook para quem já tem conta de e-mail+senha continua como estava.

## Testes
`testes/e2e_conta.cjs` (60 verificações, app real + Supabase simulado): validações do cadastro, perfil gravado, edição de dados, troca de senha
(senha atual errada / curta / diferente / igual / sucesso / antiga deixa de valer / nova vale), troca de e-mail (link só para o novo, e-mail antigo vale até confirmar,
depois só o novo), sair de todos (o outro aparelho cai) vs. sair normal (o outro continua), telas de 360 px sem rolagem lateral.
**Não coberto (simulado):** o envio real do e-mail e o clique no link real — dependem do seu Supabase/SMTP.

## Senha do dono e funcionários
O botão "Adicionar funcionário" agora funciona mesmo sem a senha do dono (abre a criação da senha). Os pedidos de senha dizem "senha do dono". O início do app não pergunta mais idioma nem nome da empresa (idioma vem do aparelho; muda em Configurações).

## Tela de cadastro ("Crie sua conta agora")
O cadastro abre em tela própria: seta de voltar, título "Crie sua conta agora", campos com rótulo em cima (Nome completo, Nome da loja, Ramo, E-mail, Senha e Repita a senha, com olhinho para mostrar a senha), dica "Use pelo menos 6 caracteres" e o botão **CRIAR CONTA** fixo no rodapé. Os campos e as validações são os mesmos de antes; só o visual mudou. Código: `LoginScreen` em `src/App.jsx` (`data-testid="tela-cadastro"`).
