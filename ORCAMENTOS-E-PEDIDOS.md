> **Atenção:** a aba Orçamentos foi retirada do menu (substituída pela aba Loja, ver `LOJA-ONLINE.md`). Os dados e o código continuam no app. Para mostrar a aba de novo, defina `VITE_ORCAMENTOS=1` nas variáveis da Vercel (e refaça o deploy); os testes `e2e_orcamentos` e `e2e_whatsapp_direto` rodam com essa variável.

# Orçamentos e pedidos

Aba nova no menu: **Orçamentos** (fica logo depois de Produtos). Dentro dela há duas abas: **Orçamentos** e **Pedidos**.

## O que dá para fazer

| Quero... | Como |
|---|---|
| Criar um orçamento | **Novo orçamento**: escolha o cliente (da lista ou digite um nome), busque o produto por nome ou código, informe a quantidade, ajuste o preço se precisar, aplique desconto e defina a validade. O total se recalcula na hora. |
| Incluir algo que não é produto (frete, mão de obra) | **Item avulso**: descrição, quantidade e preço. |
| Salvar com status | **Rascunho**, **Enviado** ou **Aprovado** (botões no formulário). |
| Colocar minha logo e meus dados no PDF | **Dados da empresa**: logo (PNG ou JPG), nome, CNPJ/CPF, telefone, e-mail, endereço e rodapé. Ficam salvos na sua conta. |
| Gerar o PDF | Abra o orçamento e toque em **Gerar PDF** (baixa o arquivo, ex.: `ORC-0001-Maria-Souza.pdf`). |
| Enviar por WhatsApp | **Enviar por WhatsApp** (ou **Salvar e enviar** no formulário): abre o WhatsApp com o texto pronto (cliente, itens, desconto, total, validade) já endereçado ao número do cliente. O rascunho passa sozinho para **Enviado**. Sem telefone, o app pede o número. |
| Consultar depois | Tudo fica salvo na sua conta. Busque por cliente, produto, observação ou número (ex.: `ORC-0012` ou `12`) e filtre por status. |
| Fazer um parecido | **Duplicar**: cria um rascunho novo com os mesmos itens. |
| Corrigir | **Editar** (só enquanto não estiver **Aprovado**). Aprovado fica travado; se precisar mudar, **Reabrir** (volta para Enviado) ou **Duplicar**. |
| Virar pedido | Com o orçamento **Aprovado**, toque em **Gerar pedido**. Cada orçamento gera no máximo um pedido. |
| Acompanhar o pedido | Aba **Pedidos**: **Rascunho → Em andamento → Finalizado** (botões Iniciar / Finalizar / Reabrir), com contadores e filtros. O pedido também tem PDF (`PED-0001-...pdf`). |

Orçamento vencido (enviado e fora da validade) ganha a etiqueta **Vencido**.

## O que NÃO acontece (de propósito)

Orçamento e pedido são **documentos**: não baixam estoque, não criam venda e não entram no Financeiro. Quando o cliente de fato comprar, registre a venda normalmente na Nova venda. (Um passo seguinte possível: um botão "Lançar como venda" ao finalizar o pedido.)

## Onde ficam as regras

- `src/orcamentos.js`: cálculos em centavos (sem erro de arredondamento), validações, status, numeração, pedido, texto e link do WhatsApp, limpeza dos dados da empresa. Testes: `testes/unit_orcamentos.mjs`.
- `src/orcamentoPdf.js`: o PDF (A4, várias páginas, cabeçalho com logo). Testes: `testes/unit_orcamento_pdf.mjs`.
- `src/OrcamentosUI.jsx`: as telas. Teste no navegador: `testes/e2e_orcamentos.cjs`.

## Banco de dados (Supabase)

Migração `supabase/migrations/0009_orcamentos_e_pedidos.sql`: duas tabelas novas, `orcamentos` e `pedidos_venda`, com a mesma segurança das demais (RLS ligado, cada usuário só vê e altera as próprias linhas, `anon` sem acesso). **Só cria**, não altera nem apaga nada. Já aplicada no projeto `inova01`. Os dados da empresa e a logo ficam nas configurações do usuário (tabela que já existia).

## Funcionário

Em **Equipe**, a aba **Orçamentos** aparece na lista de abas que o funcionário pode usar (por padrão fica desligada, como as demais além de Clientes e Produtos).

## Limites (honestos)

- **WhatsApp:** o link `wa.me` abre a conversa com o texto, mas **não anexa o PDF**. Para mandar o arquivo: gere o PDF e anexe no WhatsApp, ou use **Compartilhar PDF** (aparece só nos aparelhos/navegadores que permitem compartilhar arquivo). Por padrão o envio é feito por você, no seu WhatsApp. Para o app mandar o PDF sozinho direto para o cliente, conecte o WhatsApp Business (veja `WHATSAPP-DIRETO.md`).
- **PDF no app Android (Capacitor):** o download usa o recurso padrão do navegador. Se o WebView do Android não baixar o arquivo, o caminho é incluir os plugins `@capacitor/filesystem` e `@capacitor/share`. Isso **não foi testado em celular real**.
- **Fonte do PDF:** Helvetica (inclui acentos do português). Emoji e alfabetos fora do latino viram "?".
- **Dependência nova:** `pdf-lib` (já declarada no `package.json`). Rode `npm install` ao baixar o projeto. Ele só é carregado quando você toca em Gerar PDF.
