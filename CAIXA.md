# Aba Caixa (no lugar do Simulador)

O **Simulador de crescimento saiu** do app. No lugar entrou a aba **Caixa** (plano **Médio** ou maior; o teste grátis vale como Avançado).

## O que ela faz
- **Abrir caixa**: informa o troco inicial (pode ser zero). Só um caixa aberto por vez.
- **Caixa atual**: extrato do turno com *Hora · Descrição · Saldo do caixa · Dinheiro · Pix · Cartão · Fiado* e uma linha **Total**.
  Entram sozinhos: vendas, fiado recebido (pagamentos), dinheiro adicionado e valores retirados.
  *Saldo do caixa* = só o dinheiro da gaveta (troco + vendas e recebimentos em dinheiro + entradas − retiradas).
- **Ver total**: resumo do turno (gaveta, Pix, cartão, total vendido, fiado).
- **Adicionar dinheiro / Retirar valores**: usam as mesmas tabelas de sempre (`entradas_caixa` e `retiradas_pessoais`); aparecem também no Financeiro.
- **Conferir pagamento**: digite o que contou (dinheiro), viu no banco (Pix) e na maquininha (cartão) e veja *bateu / faltam / sobram*.
- **Contador de dinheiro**: cédulas e moedas (R$ 200 até R$ 0,05); "Usar no fechamento" leva o total para o fechamento.
- **Fechar caixa**: guarda uma *foto* (esperado, contado, diferença, resumo). Fica em **Caixas anteriores** e não muda mais, mesmo que vendas sejam apagadas depois.

## Regras importantes
- Vender **nunca** é bloqueado por não haver caixa aberto. O caixa só *acompanha* o que já existe.
- Nada conta em dois caixas: o que aconteceu no minuto em que um caixa fechou fica com ele.
- Dinheiro é calculado em centavos (sem erro de 0,1 + 0,2).

## Onde está
- Regras: `src/caixaLogica.js` (testes: `testes/unit_caixa.mjs`). Tela: `src/CaixaUI.jsx`. Textos en/es: `src/i18nCaixa.js`.
- Banco: migração `0023_caixa.sql` (tabela `caixas`, RLS, trava de acesso e trava de plano Médio). Teste ponta a ponta: `testes/e2e_caixa.cjs`.
- A tabela antiga `cenarios` (cenários do Simulador) **continua no banco, intacta e sem uso**: nenhum dado foi apagado.
