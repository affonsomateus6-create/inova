// Regras puras de src/gestaoLoja.js: categorias, fornecedores do produto, estoque mínimo/máximo, giro (mais/menos vendidos),
// retiradas para uso pessoal e acréscimo de produtos numa venda do histórico.
import * as G from '../src/gestaoLoja.js';
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const J = JSON.stringify; const congela = (o) => { Object.values(o).forEach((v) => v && typeof v === 'object' && congela(v)); return Object.freeze(o); };
let n = 0; const uid = () => 'id' + (++n);
const P = (id, nome, extra = {}) => ({ id, nome, categoria: '', estoque: 10, valorCompra: 1, valorVenda: 2, ...extra });

// ---- categorias
{
  const prods = congela([P('a', 'Coca', { categoria: 'Bebidas' }), P('b', 'Guaraná', { categoria: 'bebidas ' }), P('c', 'Arroz', { categoria: 'Mercearia' }), P('d', 'Avulso')]);
  const l = G.listarCategorias(congela([{ id: 'cat:doces', nome: 'Doces' }]), prods);
  check(l.categorias.map((c) => c.nome).join(',') === 'Bebidas,Doces,Mercearia', 'categorias: junta as do cadastro e as dos produtos, sem repetir ("Bebidas" = "bebidas ")', J(l.categorias.map((c) => c.nome)));
  check(l.categorias[0].produtos.length === 2 && l.categorias[1].produtos.length === 0, 'cada categoria mostra os seus produtos (Doces vazia)');
  check(l.semCategoria.length === 1 && l.semCategoria[0].id === 'd', 'produto sem categoria aparece à parte');
  check(G.criarCategoria([], prods, '  ').erro === 'vazio' && G.criarCategoria([], prods, 'BEBIDAS').erro === 'existe' && G.criarCategoria([], prods, 'Limpeza').ok, 'criar categoria: recusa vazia e repetida; aceita nova');
  const r = G.renomearCategoria([], prods, 'Bebidas', 'Bebidas geladas');
  check(r.ok && r.products.filter((p) => p.categoria === 'Bebidas geladas').length === 2 && r.products.find((p) => p.id === 'c').categoria === 'Mercearia', 'renomear categoria troca o nome nos produtos dela e só neles');
  check(G.renomearCategoria([], prods, 'Bebidas', 'mercearia').erro === 'existe', 'renomear para um nome que já existe é recusado');
  const x = G.excluirCategoria([], prods, 'Bebidas'); check(x.products.length === 4 && x.products.filter((p) => !p.categoria).length === 3, 'excluir categoria NÃO apaga produtos: eles ficam sem categoria');
  check(G.moverProdutoDeCategoria(prods, 'c', 'Limpeza').find((p) => p.id === 'c').categoria === 'Limpeza', 'mover produto de categoria');
}
// ---- fornecedores
{
  const forn = congela([{ id: 'f1', nome: 'Distribuidora Sul' }, { id: 'f2', nome: 'Atacado Norte' }]);
  const prods = congela([P('a', 'Coca', { fornecedorIds: ['f1'] }), P('b', 'Arroz')]);
  check(G.vincularFornecedor(prods, 'b', 'f2', true).find((p) => p.id === 'b').fornecedorIds.join() === 'f2', 'vincula fornecedor ao produto');
  check(G.vincularFornecedor(G.vincularFornecedor(prods, 'b', 'f2', true), 'b', 'f2', true).find((p) => p.id === 'b').fornecedorIds.length === 1, 'vincular duas vezes não duplica');
  check(G.vincularFornecedor(prods, 'a', 'f1', false).find((p) => p.id === 'a').fornecedorIds.length === 0, 'desvincula');
  check(G.fornecedoresDoProduto(prods[0], forn).map((f) => f.nome).join() === 'Distribuidora Sul' && G.produtosDoFornecedor('f1', prods).length === 1, 'lista fornecedores do produto e produtos do fornecedor');
  const contas = congela([{ id: 'c1', fornecedorId: 'f1', fornecedorNome: 'Distribuidora Sul' }, { id: 'c2', fornecedorId: 'f2', fornecedorNome: 'Atacado Norte' }, { id: 'c3', nome: 'Luz' }]);
  const r = G.renomearFornecedor(forn, contas, 'f1', '  Distribuidora Sul LTDA ');
  check(r.ok && r.fornecedores[0].nome === 'Distribuidora Sul LTDA' && r.fornecedores[1].nome === 'Atacado Norte', 'renomear fornecedor muda só o dele');
  check(r.contasPagar[0].fornecedorNome === 'Distribuidora Sul LTDA' && r.contasPagar[1].fornecedorNome === 'Atacado Norte' && r.contasPagar[2].fornecedorNome === undefined, 'o nome copiado nas contas a pagar também é corrigido (e só nas dele)');
  check(G.renomearFornecedor(forn, contas, 'f1', 'atacado norte').erro === 'existe' && G.renomearFornecedor(forn, contas, 'f1', ' ').erro === 'vazio' && G.renomearFornecedor(forn, contas, 'zz', 'X').erro === 'nao_achou', 'renomear: recusa nome repetido, vazio e fornecedor inexistente');
  check(G.renomearFornecedor(forn, contas, 'f1', 'DISTRIBUIDORA sul').ok, 'pode mudar só maiúsculas do próprio nome');
  const q = G.criarFornecedorRapido(forn, 'Padaria Boa', uid, '2026-11-20'); check(q.ok && q.fornecedores.length === 3 && q.fornecedor.ativo === true, 'cria fornecedor rápido pelo produto');
  check(G.criarFornecedorRapido(forn, 'atacado NORTE', uid, 'x').erro === 'existe', 'fornecedor rápido repetido é recusado');
  check(G.desvincularFornecedorDeTodos(prods, 'f1').every((p) => !(p.fornecedorIds || []).includes('f1')), 'excluir fornecedor limpa o vínculo nos produtos');
}
// ---- mínimo/máximo
{
  check(G.nivelEstoque(P('a', 'x', { estoque: 5 })) === 'baixo' && G.nivelEstoque(P('a', 'x', { estoque: 6 })) === 'ok', 'sem mínimo próprio vale a regra antiga: 5 ou menos = baixo');
  check(G.nivelEstoque(P('a', 'x', { estoque: 8, estoqueMinimo: 10 })) === 'baixo' && G.nivelEstoque(P('a', 'x', { estoque: 8, estoqueMinimo: 2 })) === 'ok', 'com mínimo próprio, vale o dele');
  check(G.nivelEstoque(P('a', 'x', { estoque: 0 })) === 'zerado' && G.nivelEstoque(P('a', 'x', { estoque: 60, estoqueMinimo: 5, estoqueMaximo: 50 })) === 'acima', 'zerado e acima do máximo');
  check(G.sugestaoReposicao(P('a', 'x', { estoque: 3, estoqueMinimo: 10, estoqueMaximo: 40 })) === 37 && G.sugestaoReposicao(P('a', 'x', { estoque: 20, estoqueMinimo: 10, estoqueMaximo: 40 })) === 0 && G.sugestaoReposicao(P('a', 'x', { estoque: 1 })) === 0, 'sugestão de compra = máximo − estoque, só quando está no mínimo ou abaixo e há máximo');
  check(G.validarMinMax('', '').ok && G.validarMinMax(5, 20).ok && G.validarMinMax(20, 5).erro === 'maximo_menor' && G.validarMinMax(-1, '').erro === 'minimo' && G.validarMinMax(2.5, '').erro === 'minimo' && G.validarMinMax('', 'x').ok, 'valida mín/máx: máximo não pode ser menor que o mínimo, sem negativos nem fração');
  check(G.produtosParaRepor([P('a', 'a', { estoque: 0 }), P('b', 'b', { estoque: 3 }), P('c', 'c', { estoque: 30 })]).length === 2, 'lista de produtos para repor');
}
// ---- giro
{
  const prods = [P('a', 'Coca'), P('b', 'Água'), P('c', 'Biscoito'), P('d', 'Sal')];
  const sales = congela([
    { id: 1, produtoId: 'a', quantidade: 10, valorTotal: 50, data: '2026-11-02' }, { id: 2, produtoId: 'a', quantidade: 5, valorTotal: 25, data: '2026-11-10' },
    { id: 3, produtoId: 'b', quantidade: 3, valorTotal: 9, data: '2026-11-05' }, { id: 4, produtoId: 'c', quantidade: 1, valorTotal: 4, data: '2026-10-01' }, { id: 5, produtoId: 'zz', quantidade: 99, valorTotal: 1, data: '2026-11-05' }]);
  const m = G.rankingGiro(sales, prods, G.periodoGiro('mes', '2026-11-20'));
  check(m.maisVendido.nome === 'Coca' && m.maisVendido.quantidade === 15 && m.maisVendido.receita === 75, 'mais vendido do mês: Coca, 15 un, R$ 75');
  check(m.menosVendido.quantidade === 0 && ['Biscoito', 'Sal'].includes(m.menosVendido.nome), 'menos vendido: quem não vendeu nada no período (Biscoito vendeu só em outubro)', J(m.menosVendido));
  check(m.semVenda.map((x) => x.nome).sort().join() === 'Biscoito,Sal' && m.totalUnidades === 18, 'lista quem não vendeu e ignora venda de produto apagado');
  const t = G.rankingGiro(sales, prods, {}); check(t.linhas.find((l) => l.nome === 'Biscoito').quantidade === 1 && t.semVenda.length === 1 && t.menosVendido.nome === 'Sal', 'período "tudo": Biscoito entra; Sal é o que menos sai');
  const so = G.rankingGiro(sales.filter((s) => s.produtoId !== 'zz'), [P('a', 'Coca'), P('b', 'Água')], {}); check(so.menosVendido.nome === 'Água' && so.semVenda.length === 0, 'se todos venderam, o menos vendido é o de menor quantidade');
  check(G.rankingGiro([], [], {}).maisVendido === null, 'sem dados: nada quebra');
  check(G.periodoGiro('30', '2026-11-20').desde === '2026-10-22' && G.periodoGiro('mes', '2026-11-20').desde === '2026-11-01', 'períodos: 30 dias e mês atual');
}
// ---- retiradas
{
  const c = G.criarRetirada({ valor: 2, data: '2026-11-05', motivo: 'Lanche' }, uid, '2026-11-20'); check(c.ok && c.retirada.valor === 2 && c.retirada.motivo === 'Lanche', 'registra retirada pessoal de R$ 2 (pão)');
  check(G.criarRetirada({ valor: 0, data: '2026-11-05' }, uid).erro === 'valor' && G.criarRetirada({ valor: -3, data: '2026-11-05' }, uid).erro === 'valor' && G.criarRetirada({ valor: 'abc', data: '2026-11-05' }, uid).erro === 'valor', 'recusa valor zero, negativo ou texto');
  check(G.criarRetirada({ valor: 2, data: '2026-12-01' }, uid, '2026-11-20').erro === 'data_futura' && G.criarRetirada({ valor: 2, data: '05/11/2026' }, uid).erro === 'data', 'recusa data futura e data inválida');
  check(G.criarRetirada({ valor: 2, data: '2026-11-05' }, uid).retirada.motivo === 'Outros', 'sem motivo vira "Outros"');
  const lista = congela([
    { id: 'r1', valor: 2, data: '2026-11-05', motivo: 'Lanche' }, { id: 'r2', valor: 0.1, data: '2026-11-06', motivo: 'Lanche' }, { id: 'r3', valor: 0.2, data: '2026-11-07', motivo: 'Lanche' },
    { id: 'r4', valor: 30, data: '2026-11-30', motivo: 'Transporte' }, { id: 'r5', valor: 8, data: '2026-10-31', motivo: 'Almoço' }]);
  const r = G.resumoRetiradas(lista, '2026-11'); check(r.total === 32.3 && r.quantidade === 4, 'fim do mês: total retirado em novembro = R$ 32,30 (sem erro de centavos: 2 + 0,10 + 0,20 + 30)', String(r.total));
  check(r.porMotivo[0].motivo === 'Transporte' && r.porMotivo[1].total === 2.3, 'separado por motivo: Transporte R$ 30,00 e Lanche R$ 2,30');
  check(G.resumoRetiradas(lista, '2026-10').total === 8 && G.resumoRetiradas(lista, '2026-09').total === 0, 'outubro e meses sem retirada não se misturam');
  check(G.mesesComRetiradas(lista).join() === '2026-11,2026-10' && G.mesAnterior('2026-01') === '2025-12' && G.mesAnterior('2026-11') === '2026-10', 'meses com retirada e navegação de mês');
}
// ---- histórico de vendas + acréscimo
{
  const prods = congela([P('a', 'Coca', { estoque: 10, valorVenda: 8 }), P('b', 'Pão', { estoque: 3, valorVenda: 1.5 }), P('c', 'Sal', { estoque: 0, valorVenda: 2 })]);
  const sales = congela([
    { id: 's1', produtoId: 'a', quantidade: 2, valorUnitario: 8, desconto: 0, valorTotal: 16, formaPagamento: 'Fiado', clienteId: 'cli1', data: '2026-11-18', hora: '10:00' },
    { id: 'V:op9:a', produtoId: 'a', quantidade: 1, valorTotal: 8, formaPagamento: 'Pix', data: '2026-11-19', hora: '09:00', operacaoId: 'op9' },
    { id: 'V:op9:b', produtoId: 'b', quantidade: 2, valorTotal: 3, formaPagamento: 'Pix', data: '2026-11-19', hora: '09:00', operacaoId: 'op9' }]);
  const gs = G.agruparVendas(sales);
  check(gs.length === 2 && gs[0].chave === 'op9' && gs[0].itens.length === 2 && gs[0].total === 11 && gs[0].unidades === 3, 'histórico agrupa as linhas do mesmo caixa em UMA venda (R$ 11,00) e ordena da mais nova para a mais antiga');
  const g1 = gs.find((g) => g.chave === 's1'); check(g1.clienteId === 'cli1' && g1.total === 16, 'venda de uma linha também aparece');
  const movs = [];
  const r = G.acrescentarAVenda({ grupo: g1, cart: [{ produtoId: 'b', quantidade: 2 }], products: prods, sales, movs, acrescimoId: 'x1', formaPagamento: 'Fiado', data: '2026-11-20', hora: '11:00' });
  check(r.ok && r.vendas.length === 1 && r.vendas[0].clienteId === 'cli1' && r.vendas[0].grupoId === 's1' && r.vendas[0].formaPagamento === 'Fiado' && r.vendas[0].valorTotal === 3, 'acrescentar: nova linha herda cliente e fica na mesma venda, no fiado do mesmo cliente');
  check(r.products.find((p) => p.id === 'b').estoque === 1 && r.movimentos.length === 1 && r.movimentos[0].tipo === 'saida', 'o estoque baixa só do que foi acrescentado e registra a saída no histórico');
  const g2 = G.agruparVendas(r.sales).find((g) => g.chave === 's1'); check(g2.itens.length === 2 && g2.total === 19 && g2.acrescentada, 'a venda antiga agora tem 2 itens e total R$ 19,00 (marcada como acrescentada)');
  const rep = G.acrescentarAVenda({ grupo: g1, cart: [{ produtoId: 'b', quantidade: 2 }], products: r.products, sales: r.sales, movs: r.movs, acrescimoId: 'x1', formaPagamento: 'Fiado', data: '2026-11-20', hora: '11:00' });
  check(rep.ok && rep.repetida === true, 'repetir a mesma ação (mesmo id) não soma nem baixa estoque de novo');
  check(G.acrescentarAVenda({ grupo: g1, cart: [{ produtoId: 'b', quantidade: 9 }], products: prods, sales, movs, acrescimoId: 'x2', formaPagamento: 'Dinheiro', data: '2026-11-20', hora: '11:00' }).erro === 'estoque', 'sem estoque suficiente: recusa (nada é alterado)');
  check(G.acrescentarAVenda({ grupo: g1, cart: [{ produtoId: 'c', quantidade: 1 }], products: prods, sales, movs, acrescimoId: 'x3', formaPagamento: 'Dinheiro', data: '2026-11-20', hora: '11:00' }).erro === 'estoque', 'produto zerado não pode ser acrescentado');
  const gSem = gs.find((g) => g.chave === 'op9'); check(G.acrescentarAVenda({ grupo: gSem, cart: [{ produtoId: 'b', quantidade: 1 }], products: prods, sales, movs, acrescimoId: 'x4', formaPagamento: 'Fiado', data: '2026-11-20', hora: '11:00' }).erro === 'fiado_sem_cliente', 'venda sem cliente: não aceita fiado');
  check(G.acrescentarAVenda({ grupo: gSem, cart: [], products: prods, sales, movs, acrescimoId: 'x5', formaPagamento: 'Pix', data: 'd', hora: 'h' }).erro === 'vazio', 'sem produto escolhido: recusa');
  check(G.acrescentarAVenda({ grupo: gSem, cart: [{ produtoId: 'a', quantidade: 1 }], products: prods, sales, movs, acrescimoId: 'x6', formaPagamento: 'Cripto', data: 'd', hora: 'h' }).vendas[0].formaPagamento === 'Dinheiro', 'forma de pagamento desconhecida cai em Dinheiro');
  check(prods[0].estoque === 10 && sales.length === 3, 'nada do que foi recebido foi alterado (funções puras)');
}
// ---- pagamento dividido em duas formas
{
  const venda = congela({ id: 'v1', produtoId: 'a', quantidade: 5, valorTotal: 50, formaPagamento: 'Misto', pagamentos: [{ forma: 'Pix', valor: 30 }, { forma: 'Fiado', valor: 20 }], clienteId: 'c1', data: '2026-11-20' });
  const normal = congela({ id: 'v2', valorTotal: 40, formaPagamento: 'Dinheiro', data: '2026-11-20' }); const antigaFiado = congela({ id: 'v3', valorTotal: 15, formaPagamento: 'Fiado' });
  check(G.partesPagamento(normal).length === 1 && G.partesPagamento(normal)[0].forma === 'Dinheiro' && G.partesPagamento(normal)[0].valor === 40, 'venda normal (sem "pagamentos") vale 1 parte: a forma e o total dela');
  check(G.valorFiado(venda) === 20 && G.valorRecebidoNaHora(venda) === 30 && G.valorNaForma(venda, 'Pix') === 30 && G.ehDividida(venda) && !G.ehDividida(normal), 'venda dividida 30 Pix + 20 Fiado: fiado R$ 20, recebido na hora R$ 30');
  check(G.valorFiado(antigaFiado) === 15 && G.valorRecebidoNaHora(antigaFiado) === 0 && G.valorFiado(normal) === 0, 'venda antiga fiado continua toda fiado; dinheiro nunca é fiado');
  check(G.restoDaDivisao(50, 30) === 20 && G.restoDaDivisao(50, 80) === 0 && G.restoDaDivisao(0.3, 0.1) === 0.2, 'o resto da 2ª forma é calculado em centavos (0,30 − 0,10 = 0,20) e nunca fica negativo');
  const v = (partes, o) => G.validarDivisao(50, partes, o);
  check(v([{ forma: 'Pix', valor: 30 }, { forma: 'Dinheiro', valor: 20 }]).ok, 'divisão certa (30 + 20 = 50) é aceita');
  check(v([{ forma: 'Pix', valor: 30 }, { forma: 'Dinheiro', valor: 10 }]).erro === 'soma' && v([{ forma: 'Pix', valor: 30 }, { forma: 'Dinheiro', valor: 10 }]).diferenca === 10, 'soma menor que o total: recusa e diz quanto falta (R$ 10)');
  check(v([{ forma: 'Pix', valor: 30 }, { forma: 'Dinheiro', valor: 30 }]).erro === 'soma' && v([{ forma: 'Pix', valor: 30 }, { forma: 'Dinheiro', valor: 30 }]).diferenca === -10, 'soma maior que o total: recusa');
  check(v([{ forma: 'Pix', valor: 25 }, { forma: 'Pix', valor: 25 }]).erro === 'forma_repetida', 'as duas formas não podem ser iguais');
  check(v([{ forma: 'Pix', valor: 50 }, { forma: 'Dinheiro', valor: 0 }]).erro === 'valor', 'uma parte zerada não é divisão: recusa');
  check(v([{ forma: 'Cripto', valor: 25 }, { forma: 'Pix', valor: 25 }]).erro === 'forma' && v([{ forma: 'Pix', valor: 50 }]).erro === 'quantidade', 'forma inventada e quantidade de partes errada: recusa');
  check(v([{ forma: 'Fiado', valor: 20 }, { forma: 'Pix', valor: 30 }]).erro === 'fiado_sem_cliente' && v([{ forma: 'Fiado', valor: 20 }, { forma: 'Pix', valor: 30 }], { clienteId: 'c1' }).ok, 'parte fiado exige cliente');
  check(G.validarDivisao(0.3, [{ forma: 'Pix', valor: 0.1 }, { forma: 'Dinheiro', valor: 0.2 }]).ok, 'sem erro de ponto flutuante (0,10 + 0,20 fecha com 0,30)');
  check(G.agruparVendas([venda])[0].formas.join() === 'Pix,Fiado', 'histórico mostra as formas das partes (Pix, Fiado)');
}
// ---- entradas de dinheiro (troco) e caixa em dinheiro do mês
{
  const e = G.criarEntrada({ valor: 100, data: '2026-11-20', hora: '08:00', motivo: 'Troco' }, uid, '2026-11-20');
  check(e.ok && e.entrada.valor === 100 && e.entrada.tipo === 'entrada_caixa' && e.entrada.motivo === 'Troco', 'entrada de R$ 100,00 de troco é criada');
  check(G.criarEntrada({ valor: 0, data: '2026-11-20' }, uid, '2026-11-20').erro === 'valor' && G.criarEntrada({ valor: 5, data: '2026-12-01' }, uid, '2026-11-20').erro === 'data_futura' && G.criarEntrada({ valor: 5, data: 'x' }, uid, '2026-11-20').erro === 'data', 'entrada recusa valor zero, data futura e data inválida');
  check(G.criarEntrada({ valor: 5, data: '2026-11-20', motivo: '' }, uid, '2026-11-20').entrada.motivo === 'Troco', 'sem motivo, vale "Troco"');
  const entradas = congela([{ id: 'e1', valor: 100, data: '2026-11-02', motivo: 'Troco' }, { id: 'e2', valor: 50.1, data: '2026-11-10', motivo: 'Aporte do dono' }, { id: 'e3', valor: 30, data: '2026-10-30', motivo: 'Troco' }]);
  const rs = G.resumoEntradas(entradas, '2026-11'); check(rs.total === 150.1 && rs.quantidade === 2 && rs.porMotivo.length === 2, 'total de entradas do mês = R$ 150,10, por motivo');
  const sales = congela([{ id: 's1', valorTotal: 40, formaPagamento: 'Dinheiro', data: '2026-11-05' }, { id: 's2', valorTotal: 50, formaPagamento: 'Misto', pagamentos: [{ forma: 'Pix', valor: 30 }, { forma: 'Dinheiro', valor: 20 }], data: '2026-11-06' }, { id: 's3', valorTotal: 99, formaPagamento: 'Pix', data: '2026-11-07' }, { id: 's4', valorTotal: 70, formaPagamento: 'Dinheiro', data: '2026-10-07' }]);
  const pays = congela([{ id: 'p1', valor: 15, formaPagamento: 'Dinheiro', data: '2026-11-08' }, { id: 'p2', valor: 99, formaPagamento: 'Pix', data: '2026-11-08' }]);
  const rets = congela([{ id: 'r1', valor: 12.5, data: '2026-11-09' }]);
  const c = G.caixaDinheiroDoMes({ sales, payments: pays, entradas, retiradas: rets }, '2026-11');
  check(c.entradas === 150.1 && c.vendasDinheiro === 60 && c.pagamentosDinheiro === 15 && c.retiradas === 12.5 && c.saldo === 212.6, 'caixa em dinheiro do mês: 150,10 + 40 + 20 (só a parte em dinheiro da dividida) + 15 − 12,50 = R$ 212,60', J(c));
  check(G.caixaDinheiroDoMes({ sales, payments: pays, entradas, retiradas: rets }, '2026-09').saldo === 0, 'mês sem movimento: R$ 0,00');
}
console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
