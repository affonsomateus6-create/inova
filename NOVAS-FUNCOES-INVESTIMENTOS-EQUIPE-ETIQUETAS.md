# INOVA — Atualizações: plano anual, menu, custos de produção, "Recebi de vendas", etiquetas e despesas da equipe

## 1. Plano anual com 16% de desconto
* Mensal sem desconto; Semestral 9%; **Anual 16%**, para os 3 planos. Na tela de planos aparecem: preço por mês equivalente, total da cobrança e "Você economiza R$ X". Tudo recalcula ao trocar de plano ou de ciclo.
* Banco: migração `0017_anual_16_por_cento.sql` (já aplicada). **Configuração extra:** crie no AbacatePay os produtos anuais (botão "Criar produtos") com os valores novos (Inicial R$ 473,76, Médio R$ 897,12, Avançado R$ 1.380,96) e cole link e código em *Clientes e Assinaturas › Configurações* (ver ASSINATURAS-CAKTO.md).

## 2. Configurações
* O botão de configurações (barra lateral e barra de baixo) agora usa o **ícone de menu com três linhas**; a tela já organizada em seções (hub de configurações) foi mantida.
* Nenhuma imagem de lâmpada foi encontrada no código: interpretei como o **ícone de engrenagem** do botão e troquei por esse ícone de menu. Se era outra coisa, me diga onde aparece.

## 3. Investimentos › Custos de produção
* **Investimentos** ganhou duas abas: *Em produtos* (o que já existia) e **Custos de produção**.
* Cada registro: nome da produção, data e quantos materiais precisar (nome, quantidade, unidade, valor). O **custo total** é calculado na hora (em centavos exatos). Dá para editar, excluir (com confirmação), pesquisar (pelo nome da produção ou de um material), filtrar por mês e ver o histórico, com total investido, quantidade de produções e média.
* **Os materiais ficam dentro do registro**: não viram produto, nem estoque, nem entram no catálogo de vendas.
* Validações: nome obrigatório, ao menos 1 material, quantidade e valor maiores que zero, unidade escolhida, data válida, valor máximo por item.
* Banco: tabela **`custos_producao`** (chave do app `novix-custos-producao`).

## 4. Recebi de vendas (Financeiro)
* Mostra **Total vendido**, **Já recebi** e **Falta receber**, a partir das vendas e pagamentos reais, sem contar nada duas vezes:
  * vendido = soma das vendas do período;
  * recebido = o que entrou na hora (dinheiro/Pix/cartão, incluindo a parte paga na hora de uma venda dividida) + pagamentos de fiado recebidos, limitados à dívida real do cliente (o excedente é avisado e não conta como venda);
  * falta receber = fiado em aberto hoje (por cliente, nunca negativo).
* No período "Total" vale **vendido = recebido + falta receber** e a tela mostra essa conferência.
* Não criou tabela: calcula sobre `vendas` e `pagamentos`.

## 5. Personalização de etiquetas
Veja **CODIGOS-DE-BARRAS.md** (última seção). Sem tabela nova: o modelo fica em `configuracoes` (`etiquetaModelo`).

## 6. Despesas da equipe
* Na ficha de cada funcionário há a aba **Despesas**: tipo (Alimentação, Passagem de ônibus, Ajuda de custo ou Outros, que exige descrição), descrição, valor, data; editar, excluir, **total gasto com o funcionário**, resumo por tipo, **consulta por mês** (com setas) e **histórico completo**.
* Cada funcionário tem o seu próprio histórico. Na aba **Equipe** aparece o total do mês e quanto foi com cada um.
* No **Financeiro** entra só o **total** de despesas da equipe do mês e a "Sobra do mês" (lucro das vendas − despesas da equipe), **sem listar nem misturar** os gastos individuais.
* Se um funcionário for apagado, as despesas dele continuam no histórico da empresa (os totais não mudam).
* Banco: tabela **`despesas_equipe`** (chave do app `novix-despesas-equipe`; guarda o id do funcionário).

## Segurança e dados
* As duas tabelas novas têm RLS: cada empresa só lê e grava as próprias linhas (verificado no banco real com um teste revertido). O acesso por funcionário continua seguindo as permissões que já existiam.
* Nada do que existia foi apagado ou alterado.

## Testes
* Unitários: `unit_custos_equipe` (52 verificações), `unit_modelo_etiqueta` (9).
* Ponta a ponta no app real com Supabase simulado: `e2e_custos_equipe` (53), `e2e_etiqueta_modelo` (43), mais `e2e_ciclos` e `e2e_assinaturas` atualizados para o anual com 16%; a suíte completa roda com `node testes/rodar.mjs`.
