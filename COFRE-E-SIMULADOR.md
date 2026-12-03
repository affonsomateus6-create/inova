> **Atenção:** o Simulador de crescimento foi removido e substituído pela aba Caixa (veja `CAIXA.md`). A parte do Cofre continua valendo.

# Cofre de documentos e Simulador de crescimento — INOVA

Duas abas novas no menu: **Cofre** e **Simulador**. Ambas entram como recursos de plano (sugestão: só no Avançado; edite em Administração → Planos e preços).

## 1. Cofre de documentos
**O que faz:** guarda notas fiscais, comprovantes, contratos, recibos e outros documentos em pastas.
* Pastas padrão: Notas fiscais, Comprovantes, Contratos, Recibos, Documentos da empresa. Você cria, renomeia e exclui pastas próprias (pasta com documento não pode ser excluída).
* Cada documento: nome, pasta, data, valor, **vencimento** (aviso de vencido/vence em até 30 dias), observações e vínculo opcional com fornecedor, cliente, funcionário ou conta a pagar.
* Busca (sem diferenciar acento/maiúscula; nome, observação, valor), prévia de imagem, download idêntico ao original (conferido por SHA-256), aviso de arquivo duplicado.
* **Lixeira de 30 dias** (restaurar ou apagar de vez com confirmação).
* **Backup em ZIP** (exportar) e **restaurar** (sem apagar nada, sem duplicar, recusa ZIP suspeito).
* **Senha:** em Configurações → Proteção por senha, marque "Cofre" para trancar a aba. Trancado, o conteúdo nem existe na página.

**Onde ficam os arquivos:** no **IndexedDB do aparelho**, um banco por conta (o armazenamento antigo do app não aguenta arquivos; o anexo de contas a pagar continua limitado a 400 KB e não foi alterado).

**Segurança dos arquivos:** só PDF, imagens (PNG/JPG/WEBP/GIF/HEIC), texto/CSV/XML e documentos do Office/OpenDocument, até **15 MB** cada. HTML, SVG, scripts, executáveis e ZIP são **recusados**; o **conteúdo** é conferido (um HTML renomeado para .pdf é recusado). Nada é exibido dentro da página além de imagens; PDF abre em outra aba.

### Limites do cofre (leia)
* **É local e NÃO é criptografado.** Se o aparelho for perdido ou o app apagado, os documentos se vão junto. **Faça backups** (botão "Exportar backup (.zip)").
* A senha do app é uma trava de interface: quem tiver acesso técnico ao aparelho consegue ler o armazenamento do app.
* Não há sincronização com a nuvem. Para isso o caminho é o Firebase Storage (exige plano Blaze). As regras do Firestore já excluem `users/{uid}/cofre` do curinga e exigem o recurso do plano, para um futuro cofre em nuvem nascer protegido (não testado em emulador).
* Sair da conta **não apaga** o cofre daquele aparelho (fica guardado para quando a conta voltar).
* O IndexedDB pode ser limpo pelo sistema se o aparelho ficar sem espaço; por isso o backup.

## 2. Simulador de crescimento
**Base de cálculo (tudo mensal):** vendas dos **últimos 90 dias** (já com desconto, convertidas para mês de 30 dias; se há menos dias de venda, extrapola e avisa), custo = "valor de compra" de cada produto, despesas fixas = contas a pagar do período **exceto** "Mercadorias / Fornecedores" e "Salários / Equipe" (já contados à parte), folha = salários + bônus do mês atual da aba Equipe, sem encargos.

**Cenários:** vendas ±%, preço de um produto ±% (com perda de clientes: nenhuma / poucos / proporcional / muitos), contratar N pessoas (salário, encargos estimados, vendas extras trazidas → mostra o **ponto de equilíbrio**), custo das mercadorias ±%, despesa nova ou economia (R$/mês). Resultado: variação no resultado por mês e em 12 meses, tabela hoje × cenário × diferença (custo subindo = vermelho) e gráfico acumulado. Salva até 20 cenários.

**Avisos que aparecem:** sem vendas, poucos dias de dados, produtos sem custo (usa a margem média das demais), vendas de produto apagado, sem contas cadastradas.

### Limites do simulador (leia)
* **É estimativa**, não previsão nem aconselhamento financeiro. Premissas simples: custo por unidade fixo, demais custos iguais, sem sazonalidade.
* **Não calcula INSS, FGTS, férias nem 13º**: você informa uma estimativa de encargos; confirme com seu contador.
* O resultado só é tão bom quanto os dados: produtos sem "valor de compra" e contas não lançadas distorcem o lucro (o simulador avisa).
* O gráfico não é desenhado no ambiente de teste (só os números foram verificados).
* Corrigido durante os testes: as vendas guardam a data em UTC e as contas em data local; sem tratamento, entre 21h e meia-noite no Brasil as vendas do dia eram cortadas.

## 3. Testes
| Parte | Teste | Resultado |
|---|---|---|
| Lógica do simulador (contas feitas à mão) | `teste_sim.js` | 18 |
| Lógica do cofre (ZIP, validação, importação, filtros) | `teste_cofre.js` | 14 |
| Simulador no navegador (inclui o fuso 22h30 do Brasil) | `e2e_sim.js` | 43 |
| Cofre no navegador (IndexedDB real, downloads, backup/restauração, senha, plano, erro de armazenamento) | `e2e_cofre.js` | 72 |
Os testes unitários são extraídos do próprio `novix.jsx` (marcadores `SIMULADOR-LOGIC-*` e `COFRE-LOGIC-*`). Teste de mutação feito no fuso: desfeita a correção, o teste falha.
**Não testado:** celular real; cofre em nuvem; as regras do Firestore do cofre em emulador.
