// Unitários dos campos extras do produto (node testes/unit_produto_campos.mjs)
import assert from 'node:assert/strict';
import * as P from '../src/produtoCampos.js';
let n = 0; const t = (nome, f) => { try { f(); n++; console.log('  ✓ ' + nome); } catch (e) { console.error('  ✗ ' + nome + '\n    ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n    ')); process.exitCode = 1; } };
const L = () => [
  { id: 'a', nome: 'Coca-Cola 2L', codigo: 'CC2', categoria: 'Bebidas', subcategoria: 'Refrigerante', marca: 'Coca-Cola', localizacao: 'Corredor 1 - Prateleira A', unidade: 'un', estoque: 40, valorCompra: 6, valorVenda: 9.9 },
  { id: 'b', nome: 'Guaraná 2L', codigo: 'GU2', categoria: 'Bebidas', subcategoria: 'Refrigerante', marca: 'Antarctica', localizacao: 'Corredor 1 - Prateleira A', unidade: 'un', estoque: 12 },
  { id: 'c', nome: 'Água mineral', codigo: 'AG1', categoria: 'Bebidas', subcategoria: 'Água', marca: 'Crystal', estoque: 5 },
  { id: 'd', nome: 'Arroz Tipo 1', codigo: 'AR5', categoria: 'Mercearia', subcategoria: 'Grãos', marca: 'Camil', localizacao: 'Depósito', unidade: 'kg', estoque: 2.5, valorCompra: 3, valorVenda: 5 },
  { id: 'e', nome: 'Produto antigo', codigo: '', categoria: '', estoque: 1, valorCompra: 1, valorVenda: 2 },
];
t('unidade: ausente ou inválida vira "un"; símbolo e estoque com vírgula', () => {
  assert.equal(P.unidadeId({}), 'un'); assert.equal(P.unidadeId({ unidade: 'xx' }), 'un'); assert.equal(P.unidadeId({ unidade: 'kg' }), 'kg'); assert.equal(P.unidadeSimbolo({ unidade: 'l' }), 'L');
  assert.equal(P.estoqueComUnidade({ estoque: 12 }), '12 un'); assert.equal(P.estoqueComUnidade({ estoque: 2.5, unidade: 'kg' }), '2,5 kg'); assert.equal(P.estoqueComUnidade({ estoque: 0.1 + 0.2, unidade: 'kg' }), '0,3 kg'); assert.equal(P.estoqueComUnidade(null), '0 un');
  assert.ok(P.aceitaFracao({ unidade: 'kg' }) && !P.aceitaFracao({ unidade: 'cx' }) && !P.aceitaFracao({}));
});
t('limparCamposExtras: espaços, controle, tamanho, unidade e estoque inteiro; não cria campo em produto antigo', () => {
  const r = P.limparCamposExtras({ nome: 'X', marca: '  Coca \n  Cola ', subcategoria: 'a'.repeat(200), localizacao: ' Prat. 3 ', unidade: 'cx', estoque: 3.7 });
  assert.equal(r.marca, 'Coca Cola'); assert.equal(r.subcategoria.length, 60); assert.equal(r.localizacao, 'Prat. 3'); assert.equal(r.estoque, 4, 'caixa não fraciona');
  assert.equal(P.limparCamposExtras({ unidade: 'kg', estoque: 2.345 }).estoque, 2.345); assert.equal(P.limparCamposExtras({ unidade: 'hack' }).unidade, 'un');
  const velho = P.limparCamposExtras({ id: 'e', nome: 'Antigo', estoque: 1 }); assert.ok(!('marca' in velho) && !('unidade' in velho) && !('localizacao' in velho) && !('subcategoria' in velho)); assert.equal(velho.estoque, 1);
});
t('busca acha por subcategoria, marca, localização, nome e código (sem acento e todas as palavras)', () => {
  const ids = (b) => P.filtrarProdutos(L(), { busca: b }).map((p) => p.id);
  assert.deepEqual(ids('refrigerante'), ['a', 'b']); assert.deepEqual(ids('antartica'), []); assert.deepEqual(ids('antarctica'), ['b']); assert.deepEqual(ids('agua'), ['c']); assert.deepEqual(ids('corredor prateleira'), ['a', 'b']);
  assert.deepEqual(ids('deposito'), ['d']); assert.deepEqual(ids('bebidas 2l'), ['a', 'b']); assert.deepEqual(ids('ar5'), ['d']); assert.deepEqual(ids(''), ['a', 'b', 'c', 'd', 'e']); assert.deepEqual(ids('   '), ['a', 'b', 'c', 'd', 'e']);
});
t('filtros por categoria, marca e localização (inclui "sem")', () => {
  const ids = (f) => P.filtrarProdutos(L(), f).map((p) => p.id);
  assert.deepEqual(ids({ categoria: 'bebidas' }), ['a', 'b', 'c']); assert.deepEqual(ids({ categoria: 'Bebidas', marca: 'crystal' }), ['c']); assert.deepEqual(ids({ localizacao: '__sem__' }), ['c', 'e']); assert.deepEqual(ids({ categoria: '__sem__' }), ['e']);
  assert.deepEqual(ids({ categoria: 'Bebidas', busca: 'guarana' }), ['b']); assert.deepEqual(ids({ categoria: 'Inexistente' }), []);
});
t('sugestões: mais usadas primeiro, sem repetir; subcategoria só da categoria escolhida', () => {
  assert.deepEqual(P.sugestoes(L(), 'subcategoria'), ['Refrigerante', 'Água', 'Grãos']); assert.deepEqual(P.sugestoes(L(), 'subcategoria', { categoria: 'bebidas' }), ['Refrigerante', 'Água']); assert.deepEqual(P.sugestoes(L(), 'subcategoria', { categoria: 'Mercearia' }), ['Grãos']);
  assert.deepEqual(P.sugestoes(L(), 'localizacao'), ['Corredor 1 - Prateleira A', 'Depósito']); assert.deepEqual(P.sugestoes([{ marca: 'coca' }, { marca: 'COCA ' }, { marca: 'Coca' }], 'marca'), ['coca']); assert.deepEqual(P.sugestoes(null, 'marca'), []);
  const o = P.opcoesFiltro(L()); assert.deepEqual(o.categorias, ['Bebidas', 'Mercearia']); assert.deepEqual(o.marcas, ['Antarctica', 'Camil', 'Coca-Cola', 'Crystal']);
});
t('lucro e margem; caminho da categoria', () => {
  assert.deepEqual(P.lucroDoProduto({ valorCompra: 6, valorVenda: 9.9 }), { lucro: 3.9, margem: 39.4 }); assert.deepEqual(P.lucroDoProduto({ valorCompra: 5, valorVenda: 0 }), { lucro: -5, margem: 0 }); assert.deepEqual(P.lucroDoProduto(null), { lucro: 0, margem: 0 });
  assert.equal(P.caminhoCategoria(L()[0]), 'Bebidas › Refrigerante'); assert.equal(P.caminhoCategoria({ categoria: 'Bebidas' }), 'Bebidas'); assert.equal(P.caminhoCategoria({ subcategoria: 'X' }), 'X'); assert.equal(P.caminhoCategoria({}), '');
});
console.log(`\n${n} verificações de campos do produto OK`);
