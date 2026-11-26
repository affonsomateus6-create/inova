// Unitários das regras de estoque/caixa com código de barras (node testes/unit_estoque_codigos.mjs)
import assert from 'node:assert/strict';
import { acharPorCodigo, validarBarcode, comCodigo, gerarCodigoParaProduto, gerarCodigosEmLote, codigosRepetidos, codigoDeBarrasDe, registrarEntrada,
  carrinhoAdicionar, carrinhoAlterar, carrinhoRemover, carrinhoResumo, finalizarCarrinho, produtoComMesmoCodigo } from '../src/estoqueCodigos.js';
import { gtinValido, ehCodigoInterno } from '../src/codigoBarras.js';
let n = 0; const t = (nome, f) => { try { f(); n++; console.log('  ✓ ' + nome); } catch (e) { console.error('  ✗ ' + nome + '\n    ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n    ')); process.exitCode = 1; } };
const P = () => [
  { id: 'a', nome: 'Coca 2L', codigo: 'CC2', barcode: '7891000100103', barcodeTipo: 'EAN13', estoque: 10, valorVenda: 9.9, valorCompra: 6 },
  { id: 'b', nome: 'Bala', codigo: '036000291452', estoque: 3, valorVenda: 0.1, valorCompra: 0.05 },           // só `codigo` antigo (UPC-A)
  { id: 'c', nome: 'Pão caseiro', codigo: '', estoque: 0, valorVenda: 1.2, valorCompra: 0.5 },                 // sem código nenhum
  { id: 'd', nome: 'Bolo', codigo: '', barcode: 'INV12345678', codigoInterno: 'INV12345678', barcodeTipo: 'CODE128', etiqueta: true, estoque: 5, valorVenda: 20, valorCompra: 8 },
];

t('acharPorCodigo: barcode, interno, `codigo` antigo, UPC-A=EAN-13, maiúscula e espaço/Enter do leitor', () => {
  assert.deepEqual(acharPorCodigo(P(), '7891000100103').map(p => p.id), ['a']);
  assert.deepEqual(acharPorCodigo(P(), ' inv12345678\r\n').map(p => p.id), ['d']);
  assert.deepEqual(acharPorCodigo(P(), '0036000291452').map(p => p.id), ['b'], 'EAN-13 com 0 acha o UPC-A antigo');
  assert.deepEqual(acharPorCodigo(P(), '036000291452').map(p => p.id), ['b']);
  assert.deepEqual(acharPorCodigo(P(), 'cc2').map(p => p.id), ['a']);
  assert.deepEqual(acharPorCodigo(P(), '000'), []); assert.deepEqual(acharPorCodigo(P(), ''), []); assert.deepEqual(acharPorCodigo(null, 'x'), []);
});
t('acharPorCodigo devolve todos quando dois cadastros antigos dividem o código', () => {
  const ps = [...P(), { id: 'e', nome: 'Igual', codigo: '7891000100103', estoque: 1, valorVenda: 1 }];
  assert.deepEqual(acharPorCodigo(ps, '7891000100103').map(p => p.id).sort(), ['a', 'e']); assert.equal(codigosRepetidos(ps).length, 1);
});
t('validarBarcode: vazio ok, formato, duplicado (inclui UPC=EAN e o `codigo` antigo), aviso de dígito', () => {
  assert.deepEqual(validarBarcode('  ', P()), { ok: true, codigo: '', tipo: null });
  assert.equal(validarBarcode('a b', P()).ok, true, 'espaço é removido como no leitor'); assert.equal(validarBarcode('aç', P()).erro, 'formato');
  assert.equal(validarBarcode('7891000100103', P(), 'x').erro, 'duplicado'); assert.equal(validarBarcode('7891000100103', P(), 'a').ok, true, 'o próprio produto não conta como duplicado');
  assert.equal(validarBarcode('0036000291452', P()).erro, 'duplicado'); assert.equal(validarBarcode('inv12345678', P()).erro, 'duplicado');
  const v = validarBarcode('7891000100104', P()); assert.equal(v.ok, true); assert.equal(v.aviso, 'digito'); assert.equal(v.tipo, 'CODE128');
  assert.equal(validarBarcode('4006381333931', P()).tipo, 'EAN13');
});
t('gerarCodigoParaProduto: interno único, Code 128, nunca GTIN, não sobrescreve código existente', () => {
  const ps = P(); const r = gerarCodigoParaProduto(ps[2], ps);
  assert.ok(r.ok); assert.match(r.codigo, /^INV\d{8}$/); assert.ok(!gtinValido(r.codigo)); assert.equal(r.produto.barcode, r.codigo); assert.equal(r.produto.codigoInterno, r.codigo);
  assert.equal(r.produto.barcodeTipo, 'CODE128'); assert.equal(r.produto.etiqueta, true); assert.ok(!produtoComMesmoCodigo(ps, r.codigo, 'c'));
  assert.equal(gerarCodigoParaProduto(ps[0], ps).erro, 'ja_tem'); assert.equal(gerarCodigoParaProduto(ps[1], ps).erro, 'ja_tem', 'o `codigo` antigo também conta');
  assert.equal(gerarCodigoParaProduto(ps[0], ps, { substituir: true }).ok, true);
  const fixo = () => 0.1; assert.equal(gerarCodigoParaProduto(ps[2], [{ id: 'z', barcode: 'INV11111111' }], { aleatorio: fixo }).erro, 'esgotado', 'se o aleatório só dá um código ocupado, recusa em vez de repetir');
});
t('lote: 200 produtos sem código → 200 códigos distintos, ninguém duplicado, os que já tinham ficam intactos', () => {
  const ps = [...P(), ...Array.from({ length: 200 }, (_, i) => ({ id: 'n' + i, nome: 'N' + i, codigo: '', estoque: 0, valorVenda: 1 }))];
  const r = gerarCodigosEmLote(ps, ps.map(p => p.id)); assert.equal(r.gerados.length, 201);   // c + 200 (a, b, d já têm)
  const todos = r.products.map(codigoDeBarrasDe); assert.equal(new Set(todos.map(x => x.toUpperCase())).size, 204); assert.deepEqual(r.products.slice(0, 2), ps.slice(0, 2));
  assert.deepEqual(codigosRepetidos(r.products), []);
});
t('comCodigo mantém interno coerente e remove quando o código deixa de ser o interno', () => {
  const d = P()[3]; const x = comCodigo(d, '7891000100103'); assert.equal(x.codigoInterno, undefined); assert.equal(x.barcodeTipo, 'EAN13');
  const y = comCodigo(d, 'INV12345678'); assert.equal(y.codigoInterno, 'INV12345678'); const z = comCodigo(d, ''); assert.equal(z.barcode, undefined);
  assert.equal(comCodigo({ id: 'q', nome: 'q' }, 'INV00000001').codigoInterno, undefined, 'INV digitado à mão não vira "gerado pelo INOVA"');
});
t('registrarEntrada: soma, grava histórico (antes/depois/quem), e a MESMA operação não soma duas vezes', () => {
  const ps = P(); const r1 = registrarEntrada(ps, [], { produtoId: 'a', quantidade: 5, operacaoId: 'op1', data: '2026-11-17', hora: '10:00', usuario: 'Ana' });
  assert.ok(r1.ok && !r1.repetida); assert.equal(r1.products[0].estoque, 15); assert.equal(r1.movs.length, 1);
  assert.deepEqual({ ...r1.movs[0] }, { id: 'E:op1:a', produtoId: 'a', tipo: 'entrada', origem: 'leitor', quantidade: 5, saldoAntes: 10, saldoDepois: 15, operacaoId: 'op1', data: '2026-11-17', hora: '10:00', usuario: 'Ana' });
  const r2 = registrarEntrada(r1.products, r1.movs, { produtoId: 'a', quantidade: 5, operacaoId: 'op1', data: 'x', hora: 'y' }); assert.ok(r2.ok && r2.repetida); assert.equal(r2.products[0].estoque, 15); assert.equal(r2.movs.length, 1);
  const r3 = registrarEntrada(r1.products, r1.movs, { produtoId: 'a', quantidade: 2, operacaoId: 'op2' }); assert.equal(r3.products[0].estoque, 17);
  assert.equal(ps[0].estoque, 10, 'não altera a lista original');
});
t('registrarEntrada valida quantidade, produto e operação', () => {
  for (const q of [0, -1, 1.5, NaN, '', null, 'abc']) assert.equal(registrarEntrada(P(), [], { produtoId: 'a', quantidade: q, operacaoId: 'o' }).ok, false, String(q));
  assert.equal(registrarEntrada(P(), [], { produtoId: 'zzz', quantidade: 1, operacaoId: 'o' }).erro, 'produto'); assert.equal(registrarEntrada(P(), [], { produtoId: 'a', quantidade: 1 }).erro, 'operacao');
  assert.equal(registrarEntrada(P(), [], { produtoId: 'a', quantidade: 1e9, operacaoId: 'o' }).erro, 'quantidade_grande'); assert.equal(registrarEntrada(P(), [], { produtoId: 'a', quantidade: '3', operacaoId: 'o' }).ok, true);
});
t('carrinho: ler soma 1, reler aumenta, trava no estoque, sem preço, alterar e remover', () => {
  const ps = P(); let c = [];
  let r = carrinhoAdicionar(c, ps, 'a'); assert.ok(r.ok); c = r.cart; r = carrinhoAdicionar(c, ps, 'a'); c = r.cart; assert.deepEqual(c, [{ produtoId: 'a', quantidade: 2 }]);
  assert.equal(carrinhoAdicionar(c, ps, 'c').erro, 'estoque', 'estoque 0'); assert.equal(carrinhoAdicionar(c, ps, 'nao').erro, 'produto');
  const semPreco = [{ id: 'p', nome: 'x', estoque: 5, valorVenda: 0 }]; assert.equal(carrinhoAdicionar([], semPreco, 'p').erro, 'sem_preco');
  const lim = carrinhoAdicionar([{ produtoId: 'a', quantidade: 10 }], ps, 'a'); assert.equal(lim.erro, 'estoque'); assert.equal(lim.disponivel, 10);
  assert.deepEqual(carrinhoAlterar(c, ps, 'a', 7).cart, [{ produtoId: 'a', quantidade: 7 }]); assert.equal(carrinhoAlterar(c, ps, 'a', 11).erro, 'estoque');
  assert.equal(carrinhoAlterar(c, ps, 'a', 1.5).erro, 'quantidade'); assert.equal(carrinhoAlterar(c, ps, 'a', -1).erro, 'quantidade'); assert.deepEqual(carrinhoAlterar(c, ps, 'a', 0).cart, []);
  assert.deepEqual(carrinhoRemover(c, 'a'), []);
});
t('carrinhoResumo: total em centavos (3 x R$0,10 = R$0,30, não 0,30000000000000004) e desconto limitado', () => {
  const ps = P(); const r = carrinhoResumo([{ produtoId: 'b', quantidade: 3 }, { produtoId: 'a', quantidade: 2 }], ps, 1);
  assert.equal(r.subtotalC, 30 + 1980); assert.equal(r.totalC, 2010 - 100); assert.equal(r.total, 19.1); assert.equal(r.itens, 5);
  assert.equal(carrinhoResumo([{ produtoId: 'b', quantidade: 3 }], ps, 999).totalC, 0, 'desconto nunca passa do subtotal'); assert.equal(carrinhoResumo([], ps).totalC, 0);
});
const base = (o = {}) => ({ cart: [{ produtoId: 'a', quantidade: 2 }, { produtoId: 'd', quantidade: 1 }], products: P(), sales: [], movs: [], operacaoId: 'v1', formaPagamento: 'Dinheiro', data: '2026-11-17', hora: '10:05', ...o });
t('finalizarCarrinho: baixa estoque, 1 venda por produto, histórico de saída, total certo', () => {
  const r = finalizarCarrinho(base({ desconto: 0.3, vendedor: 'Ana' })); assert.ok(r.ok && !r.repetida);
  assert.equal(r.products.find(p => p.id === 'a').estoque, 8); assert.equal(r.products.find(p => p.id === 'd').estoque, 4); assert.equal(r.products.find(p => p.id === 'b').estoque, 3);
  assert.equal(r.vendas.length, 2); assert.equal(r.movimentos.length, 2); assert.ok(r.movimentos.every(m => m.tipo === 'saida' && m.origem === 'venda' && m.operacaoId === 'v1'));
  assert.equal(r.vendas[0].id, 'V:v1:a'); assert.equal(r.vendas[0].vendedor, 'Ana'); assert.equal(r.vendas[0].formaPagamento, 'Dinheiro'); assert.equal(r.vendas[0].produtoId, 'a');
  const soma = r.vendas.reduce((s, v) => s + Math.round(v.valorTotal * 100), 0); assert.equal(soma, 1980 + 2000 - 30, 'o rateio do desconto fecha em centavos'); assert.equal(r.total, 39.5);
  assert.equal(r.vendas.reduce((s, v) => s + Math.round(v.desconto * 100), 0), 30);
  for (const v of r.vendas) assert.equal(Math.round(v.valorTotal * 100), Math.round((v.quantidade * v.valorUnitario - v.desconto) * 100), 'mesma conta do registerSale do app');
});
t('finalizarCarrinho é idempotente: confirmar de novo (duplo clique) não baixa de novo', () => {
  const r1 = finalizarCarrinho(base()); const r2 = finalizarCarrinho(base({ products: r1.products, sales: r1.sales, movs: r1.movs }));
  assert.ok(r2.ok && r2.repetida); assert.equal(r2.products.find(p => p.id === 'a').estoque, 8); assert.equal(r2.sales.length, 2);
  const r3 = finalizarCarrinho(base({ operacaoId: 'v2', products: r1.products, sales: r1.sales, movs: r1.movs })); assert.equal(r3.products.find(p => p.id === 'a').estoque, 6, 'outra venda, outra operação');
});
t('finalizarCarrinho: se algo falha, NADA muda (estoque insuficiente, produto apagado, sem preço, fiado sem cliente...)', () => {
  const ps = P(); const cp = JSON.stringify(ps);
  assert.equal(finalizarCarrinho(base({ cart: [{ produtoId: 'a', quantidade: 2 }, { produtoId: 'b', quantidade: 9 }] })).erro, 'estoque');
  assert.equal(finalizarCarrinho(base({ cart: [{ produtoId: 'sumiu', quantidade: 1 }] })).erro, 'produto'); assert.equal(finalizarCarrinho(base({ cart: [] })).erro, 'vazio');
  assert.equal(finalizarCarrinho(base({ formaPagamento: 'Fiado' })).erro, 'fiado_sem_cliente'); assert.equal(finalizarCarrinho(base({ formaPagamento: 'Cheque' })).erro, 'forma');
  assert.equal(finalizarCarrinho(base({ desconto: 1000 })).erro, 'desconto'); assert.equal(finalizarCarrinho(base({ desconto: -1 })).erro, 'desconto'); assert.equal(finalizarCarrinho(base({ operacaoId: '' })).erro, 'operacao');
  assert.equal(finalizarCarrinho(base({ cart: [{ produtoId: 'a', quantidade: 1 }, { produtoId: 'a', quantidade: 1 }] })).erro, 'duplicado_no_carrinho');
  assert.equal(finalizarCarrinho(base({ cart: [{ produtoId: 'a', quantidade: 1.5 }] })).erro, 'quantidade'); assert.equal(finalizarCarrinho(base({ cart: [{ produtoId: 'a', quantidade: 0 }] })).erro, 'quantidade');
  assert.equal(finalizarCarrinho(base({ products: [{ id: 'a', nome: 'x', estoque: 5, valorVenda: 0 }], cart: [{ produtoId: 'a', quantidade: 1 }] })).erro, 'sem_preco');
  assert.equal(finalizarCarrinho(base({ formaPagamento: 'Fiado', clienteId: 'cli1' })).ok, true); assert.equal(JSON.stringify(ps), cp, 'listas originais intactas');
});
t('estoque nunca fica negativo, mesmo se o estoque mudou depois de montar o carrinho', () => {
  const cart = [{ produtoId: 'a', quantidade: 8 }]; const mudou = P().map(p => p.id === 'a' ? { ...p, estoque: 3 } : p);
  const r = finalizarCarrinho(base({ cart, products: mudou })); assert.equal(r.ok, false); assert.equal(r.erro, 'estoque'); assert.equal(r.disponivel, 3);
});
t('rateio de desconto: 3 itens iguais e R$0,10 de desconto fecha exato', () => {
  const ps = [{ id: 'x', nome: 'x', estoque: 9, valorVenda: 1 }, { id: 'y', nome: 'y', estoque: 9, valorVenda: 1 }, { id: 'z', nome: 'z', estoque: 9, valorVenda: 1 }];
  const r = finalizarCarrinho(base({ cart: ps.map(p => ({ produtoId: p.id, quantidade: 1 })), products: ps, desconto: 0.1 }));
  assert.equal(r.vendas.reduce((s, v) => s + Math.round(v.desconto * 100), 0), 10); assert.equal(r.vendas.reduce((s, v) => s + Math.round(v.valorTotal * 100), 0), 290);
});
t('o app grava {...antigo, ...novo}: trocar o código interno por um de fábrica NÃO deixa o código interno velho para trás', () => {
  const antigo = P().find(x => x.id === 'd'); const novo = comCodigo(antigo, '7894900011517'); const gravado = JSON.parse(JSON.stringify({ ...antigo, ...novo }));   // JSON.stringify descarta os `undefined`, como no banco
  assert.equal(gravado.barcode, '7894900011517'); assert.equal(gravado.barcodeTipo, 'EAN13'); assert.equal('codigoInterno' in gravado, false, 'codigoInterno removido'); assert.equal(gravado.etiqueta, antigo.etiqueta);
});
console.log(`\n${n} verificações de estoque/caixa OK`);
