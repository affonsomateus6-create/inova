# Envio direto do orçamento pelo WhatsApp Business

No detalhe do orçamento aparece o botão **Enviar direto para o cliente**: ele manda o **PDF** para o WhatsApp do cliente **sem você abrir o WhatsApp**. É opcional. O botão **Enviar por WhatsApp** (que abre o WhatsApp com o texto pronto) continua existindo e funciona sem nada disso.

Isso usa a **API oficial do WhatsApp Business (Meta)**. A parte da Meta é feita por quem usa o app (cada lojista conecta o próprio número). Tudo é feito uma vez só.

## O que já está pronto no seu Supabase (projeto inova01)

- Função `whatsapp-enviar` (publicada, exige usuário logado).
- Tabelas `whatsapp_contas` (guarda o token de cada lojista) e `whatsapp_envios` (histórico de envios, só os 4 últimos dígitos do telefone). **Nenhuma das duas é acessível pelo app**: só a função, com a chave de serviço do próprio Supabase. O token **nunca volta para o app** nem aparece na tela depois de conectado.
- Migração: `supabase/migrations/0010_whatsapp_envio_direto.sql` (já aplicada). O painel do Supabase mostra 2 avisos "RLS enabled, no policy" (nível INFO) para essas tabelas: é de propósito (sem política = o app não enxerga).
- Limite de 60 envios por hora por lojista.

## O que você (ou o lojista) precisa fazer na Meta

1. Criar/entrar em uma conta **Meta Business** e um app em developers.facebook.com com o produto **WhatsApp**.
2. Adicionar e **verificar um número de telefone** para a API (não pode estar ativo no WhatsApp comum do celular).
3. Anotar o **Phone number ID** (aparece em WhatsApp › Configuração da API, ao lado do número).
4. Gerar um **token permanente** (usuário do sistema em Business Settings) com as permissões `whatsapp_business_messaging` e `whatsapp_business_management`. O token temporário de 24 h serve só para testar.
5. **Modelo de mensagem** (recomendado): em Gerenciador do WhatsApp › Modelos, crie um modelo da categoria **Utilidade**, idioma **Português (BR)**, nome `orcamento_enviado`:
   - **Cabeçalho:** tipo **Documento** (PDF).
   - **Corpo:** `Olá {{1}}! Segue o orçamento {{2}} de {{3}}, no valor de {{4}}. Válido até {{5}}. Qualquer dúvida, é só responder esta mensagem.`
   - Aguarde a aprovação da Meta.
   - Variáveis, nesta ordem: {{1}} primeiro nome do cliente, {{2}} número do orçamento (ORC-0001), {{3}} nome da sua empresa, {{4}} total, {{5}} validade.
6. No app: **Orçamentos › Dados da empresa › Envio direto pelo WhatsApp Business** → preencha **ID do número**, **Token**, **Nome do modelo** (`orcamento_enviado`) e **Idioma** (`pt_BR`) → **Conectar**. O app confere com a Meta na hora: se o ID ou o token estiverem errados, nada é salvo e aparece o motivo.

## Com modelo e sem modelo

| | Como o WhatsApp trata |
|---|---|
| **Com modelo aprovado** | Vale **a qualquer hora**, mesmo para quem nunca falou com você. É o jeito certo para orçamento. |
| **Sem modelo** | O app manda o PDF com o texto como legenda, mas o WhatsApp só aceita isso para clientes que **escreveram para o seu número nas últimas 24 h**. Fora disso o app avisa o motivo. |

Enquanto o número estiver em **modo de teste** na Meta, ele só envia para os números cadastrados na lista de teste da Meta.

## Custos

A Meta cobra por conversa/mensagem de modelo conforme a tabela dela (que muda e varia por país). Confira em developers.facebook.com › WhatsApp › Preços. O app não cobra nada a mais por isso.

## O que foi testado e o que não foi

- **Testado:** o código **real** da função (testes unitários e no navegador) contra uma **Meta simulada**: conectar com token certo/errado, guardar o token só no servidor, enviar com e sem modelo, a montagem do PDF e das variáveis, erros da Meta (token, janela de 24 h, número fora da lista de teste, modelo inexistente, limite), o limite por hora e a privacidade do token.
- **NÃO testado:** uma chamada **de verdade** à API da Meta nem uma entrega real no WhatsApp de alguém. Isso exige a sua conta e o seu número, então é o primeiro teste a fazer: conecte com o **seu** número e mande um orçamento para o seu próprio WhatsApp. Se a Meta recusar, o app mostra o motivo.
- A função também **não foi chamada** a partir daqui no Supabase publicado (sem acesso de rede desta máquina a ele).

## Segurança, em resumo

- O token só trafega na hora de conectar (HTTPS, do app para a função) e fica guardado no servidor. O app nunca o recebe de volta.
- Cada lojista usa o **próprio** número e token: ninguém envia pela conta de outra pessoa.
- Quem tiver acesso de administrador ao banco do Supabase consegue ver os tokens da tabela (como em qualquer segredo guardado no banco). Se isso for um problema, o próximo passo é guardar o token no Supabase Vault.
- Para trocar ou revogar o acesso: **Desconectar** no app apaga o token do servidor; revogue também o token na Meta.
