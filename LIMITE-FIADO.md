# Limite de fiado por cliente

O dono controla quanto cada cliente pode dever. Passou do limite, o app **bloqueia o fiado** e o dono pode **aumentar o limite na hora**.

## Como funciona
- **Limite do cliente** (cadastro do cliente → "Limite de fiado (R$)"): vale só para ele. `0` = esse cliente não pode comprar fiado. "Sem limite para este cliente" = nunca é barrado.
- **Limite padrão da loja** (aba Clientes → botão "Limite de fiado"): vale para quem não tem limite próprio. Vazio ou `0` = sem padrão.
- **Nada configurado = nada é barrado** (o app continua como era antes; quem já usa não é afetado).
- **Regra:** `dívida atual + fiado desta venda > limite` → bloqueia. Exatamente igual ao limite ainda passa.
- Em venda **dividida** (ex.: Pix + Fiado) só a parte fiado entra na conta. Pagar em dinheiro/Pix/cartão nunca é barrado.
- Cliente novo cadastrado na hora do fiado segue o limite padrão da loja.

## Onde o bloqueio vale
Nova venda (inclusive dividida), carrinho do leitor ("Venda com leitor") e "Acrescentar produtos" numa venda antiga. A conta também é refeita ao gravar a venda, então nenhum caminho fura o bloqueio.

## Aumentar o limite
No painel vermelho da venda: **Aumentar limite deste cliente** (já sugere o valor que cobre a venda), **Salvar novo limite** ou **Liberar sem limite**. **Só o dono** vê esse botão; funcionário vê "Só o dono pode aumentar o limite" e não vê o campo de limite no cadastro.
Cada mudança (aumento na venda ou edição no cadastro) fica no **histórico do cliente** (quando, quem, de quanto para quanto; últimos 20).

## Onde aparece
Painel na venda (limite, já deve, esta venda, ficaria devendo, ainda cabe, barra de uso) • selo na lista de clientes ("Limite R$ X", "Perto do limite" a partir de 80%, "Limite atingido") • detalhe do cliente ("ainda cabe R$ X").

## Arquivos
`src/limiteFiado.js` (regra pura, em centavos) • `src/LimiteFiadoUI.jsx` (painel e selo) • `src/i18nLimiteFiado.js` (en/es) • testes `testes/unit_limite_fiado.mjs` e `testes/e2e_limite_fiado.cjs`.

## Observação
O limite fica nos dados do cliente (`limiteFiado`, `fiadoSemLimite`, `historicoLimite`) e no padrão da loja (`limiteFiadoPadrao`, nas configurações). Não precisa de migração do banco. A trava é feita pelo app; não há trava no servidor (o dono é o único que grava os próprios dados).
