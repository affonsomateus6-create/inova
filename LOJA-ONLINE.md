# Loja online (link para o cliente pedir e pagar)

O dono cadastra os produtos como sempre: **todo produto cadastrado já aparece na loja** (se não estiver desligado em "Mostrar na loja online").
Na aba **Loja** ele cria a loja e manda o link. O cliente abre `https://<site>/loja/<nome-da-loja>` **sem login**, vê os produtos por categoria,
põe no carrinho, escolhe retirar ou receber, paga (online ou na loja) e envia o pedido. O pedido chega para o dono em **Loja → Pedidos da loja**.

## Onde está no app
- **Início**: cartão roxo "Compartilhe com seus clientes" (link, copiar, Compartilhar, QR Code). Sem loja criada, o cartão convida a criar.
- **Produtos**: o mesmo cartão no topo + atalho "Sua loja online" (pedidos e configurações).
- **Cada produto (editar)**: bloco "Loja online" com **Ver na loja** (abre a loja já no produto, `?p=<id>`), **Compartilhar** (nome, preço e link do produto) e **Compartilhar como imagem** (PNG 1080×1350 com foto, nome, preço e QR do produto). Produto escondido da loja desliga essas ações.
- **Topo (Início e demais abas)**: só três ícones — leitor de código de barras (venda com leitor), loja online (**pisca com o número** de pedidos novos; toque leva aos pedidos) e notificações. O modo escuro fica em Configurações → Aparência; o olho de esconder valores fica no cartão "Faturamento do mês".
- **Produtos**: cabeçalho com título, busca, leitor e menu ⋮; "Produtos mais vendidos" e "Mais perto de acabar" começam recolhidos (setinha abre/fecha).
- **Loja → Minha loja**: link (copiar/compartilhar/QR/WhatsApp), abrir/fechar, configurar (nome, endereço, logotipo, descrição, WhatsApp, pagamentos, retirada/entrega, taxa, mínimo) e **Pagamento online (Asaas)**.
- **Loja → Pedidos da loja**: Novos, Aguardando pagamento, Em andamento, Finalizados, Cancelados; selo NOVO, "Marcar todos como vistos".
- A aba **Orçamentos** saiu do menu (código e dados preservados; `VITE_ORCAMENTOS=1` a religa).

## Situações do pedido
Novo pedido · Aguardando pagamento · Pago · Em preparação · Pronto para retirada (ou **Pronto para entrega**) · **Saiu para entrega** (só pedido de entrega) · Finalizado · Cancelado.
Pagamento: `pendente` · `pago` · `estornado`.

## Aparência da loja (migração 0034)
Em **Loja → Configurar loja → Aparência da loja** (com **prévia ao vivo** da própria página do cliente, antes de publicar):
cor principal, cor dos botões, cor de fundo (e 7 cores prontas), imagem de capa, até 3 banners promocionais (imagem + título + texto), fonte (4 opções do sistema, sem baixar fonte de fora),
layout do cabeçalho (clássico, compacto, centralizado), estilo dos produtos (grade, lista, cartões grandes), aviso no topo, texto do rodapé e Instagram.
Também: **endereço da loja** e **horário de funcionamento/retirada** (aparecem no rodapé, nas Informações e no checkout de quem escolhe retirar). "Voltar ao visual padrão" restaura tudo.
Capa e banners são reduzidos no próprio aparelho e vêm de uma função separada (`loja_midia`), depois da primeira tela: a loja abre rápido mesmo com imagens.
Tudo é validado no banco (cores `#RRGGBB`, listas fechadas, tamanhos, imagens só jpeg/png/webp em data URL): ninguém injeta HTML/script pelo tema.

## Integração com o resto do INOVA
Quando o pedido é **pago** (online confirmado ou marcado "Pago" pelo dono), o app do dono — junto com a baixa de estoque, uma única vez por pedido — cria:
- **Vendas** (uma por produto, `origem: "loja"`, id fixo `L:<pedido>:<produto>`, forma de pagamento Pix/Dinheiro/Cartão) → entram no Financeiro, relatórios, caixa e histórico do cliente;
- **Cliente**: procurado pelo telefone (com/sem +55, máscara); se não existe, é cadastrado ("Cadastrado pela loja online"). Se o plano limita clientes e o limite acabou, a venda é registrada **sem** cliente (nunca perde a venda);
- **Movimento de estoque** (saída, "Venda na loja online").
Se o pedido é **cancelado/estornado depois de pago**, as vendas dele somem e o estoque volta (entrada "Estorno da loja online"). Repetir/reabrir o app **não duplica** nada (id fixo + baixa reivindicada uma vez no banco).
**Financeiro → Vendas por canal** separa **Presenciais** x **Loja online** (hoje / semana / mês). Nas vendas do cliente aparece o selo "Loja online #n".
A **taxa de entrega não entra como venda** (não é produto; em geral vai para o entregador): fica visível no pedido.

## Avisos ao dono
Novo pedido, **pagamento confirmado** e **pedido cancelado** geram aviso na tela + **som** (liga/desliga em Pedidos da loja) + aviso do aparelho (se o navegador permitir). Funciona **com o app aberto**: o app confere a loja a cada minuto.
Aviso com o app **fechado** (push de verdade) exige um serviço de notificações do celular (Firebase/OneSignal) que **não está ligado**.

## Pagamento
- **Na loja** (Pix copia e cola da chave do dono, dinheiro, cartão na maquininha): o pedido nasce "Novo" com pagamento **pendente**; o dono marca "Pago" quando receber.
- **Online (Asaas)**: Pix com QR Code/copia e cola e cartão de crédito pela página segura do Asaas (o app nunca vê o cartão).
  O dono conecta a **própria** conta Asaas em Loja → Minha loja → "Pagamento online" (cola a chave de API; ela vai uma vez, por HTTPS, para o servidor e **não volta nunca mais**).
  O pedido online nasce "Aguardando pagamento" e **só vira "Pago" quando o webhook do Asaas chega** e o servidor confere o pagamento no próprio Asaas.
  O dono **não consegue** marcar pedido online como pago na mão; o cliente clicar em "já paguei" não existe.

## Estoque
- O estoque do produto só **baixa quando o pagamento é confirmado** (online) ou quando o dono marca "Pago" (na loja).
- Enquanto o pedido está aberto, as unidades ficam **reservadas** (a loja mostra estoque − reservado): ninguém compra a última unidade duas vezes. Pedido online sem pagamento expira em **30 minutos** e solta a reserva.
- Cancelar (ou estornar) um pedido já baixado **devolve o estoque uma única vez**. Cada baixa/devolução é reivindicada uma vez no banco (`estoque_baixado_em` / `estoque_devolvido_em`) antes do app do dono aplicá-la.
- Pagamento que chega **depois do prazo**: se ainda há estoque, o pedido reabre como "Pago"; se não há (ou o dono cancelou à mão), o pedido fica cancelado e marcado **"devolva o valor ao cliente"**.

## Segurança
Migrações `0031` (loja), `0032` (pedidos, estoque), `0033` (pagamento online) e `0034` (aparência, horário/endereço/Instagram, situação "Saiu para entrega", dados extras para criar a venda).
- `anon` só chama funções SECURITY DEFINER: `loja_publica`, `loja_fotos`, `loja_midia`, `loja_criar_pedido`, `loja_pedido_situacao`. Nunca lê tabela.
- Preço, estoque, pedido mínimo, taxa, produto escondido e forma de pagamento são **recalculados no banco**; o navegador só manda produto e quantidade.
- Chave da API e token do webhook ficam no **Vault** do Supabase; tabela `loja_asaas` sem política e sem grant; só `service_role` lê.
- Webhook (`supabase/functions/loja-asaas`, `verify_jwt=false`): confere o token em tempo constante, **confirma o pagamento no Asaas** antes de aceitar (um webhook falso não paga nada), valida valor ≥ total, ignora eventos repetidos (`loja_pagamento_eventos`) e responde 2xx rápido.
- Pedido, pagamento e cobrança **não duplicam**: a cobrança é única por pedido (índice único) e repetir a chamada reaproveita a mesma.
- Cada lojista só vê/mexe no que é dele (RLS + `auth.uid()`); o CPF/CNPJ do pagador não é guardado.

## Limites conhecidos (sem rodeio)
- **Não foi validado contra o Asaas de verdade** (o ambiente de desenvolvimento não tem rede nem chave): o fluxo foi testado com um Asaas **simulado** que segue a documentação. O primeiro teste real deve ser no **sandbox** do Asaas (escolher "Teste" ao conectar).
- A venda da loja é criada **pelo app do dono** (não pelo servidor): se o app ficar fechado, a venda aparece na próxima vez que abrir. A taxa de entrega não vira venda.
- **Produtos sem variações** (tamanho/cor): o INOVA não tem variação de produto; cada item é um produto.
- Aviso com app fechado (push) não está ligado (ver "Avisos ao dono").
- Cancelar à mão um pedido online ainda não pago **não apaga a cobrança no Asaas**; se o cliente pagar depois, o sistema marca "devolva o valor".
- Estorno é feito pelo dono no painel do Asaas; o app avisa e atualiza quando o Asaas avisa de volta.
- Entre o banco liberar a baixa e o app do dono aplicá-la há uma janela de segundos/minutos (o app aplica ao abrir a aba e a cada 60 s).
- Quantidades inteiras (1 a 99). Sem captcha: limite de 60 pedidos/hora por loja e 3 por telefone a cada 10 min. A loja só responde com teste grátis/assinatura do dono ativos.

## Testes
`unit_loja_logica` (regras puras), `unit_loja_asaas` (função de pagamento: conexão, cobrança, webhook, estorno, falhas), `e2e_loja` (loja, pedido, estoque, atendimento, ataques),
`e2e_loja_online` (conectar Asaas, Pix/cartão, webhook, estorno, expiração, pagamento tardio, isolamento) `e2e_loja_integracao` (pedido pago vira venda, cliente, estoque, estorno, Financeiro por canal), `e2e_loja_aparencia` (prévia ao vivo, tema, capa, banners, o cliente vê o mesmo) e `e2e_loja_atalhos` (cartão no Início/Produtos, ações do produto, imagem, link do produto, aviso piscando).
As regras do banco (0032, 0033 e 0034 — esta com 40 verificações: tema, `loja_midia`, "saiu para entrega", dados extras do estoque —, com 40 verificações na 0033: cofre, reserva, expiração, pagamento tardio, estorno, isolamento entre lojistas) foram testadas no Postgres real do projeto com tudo desfeito no fim. **Falta validar contra o Asaas de verdade** (feito só com simulação): o primeiro teste deve ser no ambiente Sandbox do Asaas.

A personalização por telas e a página inicial por seções estão em `PERSONALIZAR-LOJA.md` (migration 0036, teste `e2e_loja_pagina`).
