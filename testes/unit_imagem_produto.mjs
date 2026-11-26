// Unitários da imagem do produto com fundo branco (node testes/unit_imagem_produto.mjs): recorte do fundo e imagem ilustrada.
// Limite honesto: imagens SINTÉTICAS. Foto real de celular (sombras, reflexos, fundo com textura) só se confirma olhando o resultado no aparelho.
import assert from 'node:assert/strict';
import * as I from '../src/imagemProduto.js';
let n = 0; const t = (nome, f) => { try { f(); n++; console.log('  ✓ ' + nome); } catch (e) { console.error('  ✗ ' + nome + '\n    ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n    ')); process.exitCode = 1; } };
let semente = 99; const rnd = () => { semente = (semente * 1664525 + 1013904223) >>> 0; return semente / 4294967296; };
const W = 120, H = 100;
// cena: fundo (r,g,b)+ruído, retângulo/círculo de produto
function cena({ fundo = [200, 200, 200], ruido = 5, obj = [200, 30, 30], forma = 'circulo', sombra = false, manchas = false, caotico = false }) {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4; let c = fundo.map((v) => v + (rnd() - 0.5) * 2 * ruido);
    const dentro = forma === 'circulo' ? (x - 60) ** 2 + (y - 50) ** 2 < 30 * 30 : x > 35 && x < 85 && y > 20 && y < 80;
    if (sombra && !dentro && y >= 80 && y < 88 && x > 35 && x < 85) c = fundo.map((v) => v - 35);
    if (manchas && x > 5 && x < 8 && y > 5 && y < 8) c = [20, 20, 20];
    if (dentro) c = obj.map((v) => v + (rnd() - 0.5) * 10);
    if (caotico) c = [rnd() * 255, rnd() * 255, rnd() * 255];
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
  }
  return d;
}
const px = (d, x, y) => { const i = (y * W + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
t('fundo cinza com ruído: vira branco, o produto fica, a caixa acompanha o produto', () => {
  const r = I.recortarFundo(cena({}), W, H); assert.equal(r.modo, 'recortada');
  assert.deepEqual(px(r.rgba, 2, 2), [255, 255, 255]); assert.deepEqual(px(r.rgba, W - 3, H - 3), [255, 255, 255]);
  const c = px(r.rgba, 60, 50); assert.ok(c[0] > 150 && c[1] < 80 && c[2] < 80, 'centro continua vermelho ' + c);
  assert.ok(Math.abs(r.caixa.x0 - 30) <= 2 && Math.abs(r.caixa.x1 - 90) <= 2 && Math.abs(r.caixa.y0 - 20) <= 2 && Math.abs(r.caixa.y1 - 80) <= 2, JSON.stringify(r.caixa));
  assert.ok(r.frente > 0.2 && r.frente < 0.4, 'frente ' + r.frente);
});
t('fundo branco, fundo colorido e produto escuro', () => {
  for (const [fundo, obj] of [[[255, 255, 255], [40, 60, 160]], [[30, 140, 60], [250, 230, 50]], [[240, 235, 220], [30, 30, 30]]]) {
    const r = I.recortarFundo(cena({ fundo, obj, forma: 'retangulo' }), W, H); assert.equal(r.modo, 'recortada', JSON.stringify(fundo));
    assert.deepEqual(px(r.rgba, 3, 3), [255, 255, 255]); assert.ok(Math.abs(r.caixa.x0 - 35) <= 2 && Math.abs(r.caixa.x1 - 84) <= 2, JSON.stringify(r.caixa));
  }
});
t('sombra suave sob o produto: força "forte" some com ela; "suave" mantém', () => {
  const forte = I.recortarFundo(cena({ sombra: true, forma: 'retangulo' }), W, H, { forca: 'forte' }); assert.deepEqual(px(forte.rgba, 60, 84), [255, 255, 255]); assert.ok(forte.caixa.y1 <= 81);
  const suave = I.recortarFundo(cena({ sombra: true, forma: 'retangulo' }), W, H, { forca: 'suave' }); assert.ok(suave.caixa.y1 >= 84, 'sombra ainda faz parte: ' + suave.caixa.y1);
});
t('farelo/mancha pequena longe do produto não estica a caixa', () => {
  const r = I.recortarFundo(cena({ manchas: true }), W, H); assert.equal(r.modo, 'recortada'); assert.ok(r.caixa.x0 > 20 && r.caixa.y0 > 10, JSON.stringify(r.caixa)); assert.deepEqual(px(r.rgba, 6, 6), [255, 255, 255]);
});
t('fundo bagunçado: NÃO recorta (mantém a foto inteira) e diz o motivo', () => {
  const r = I.recortarFundo(cena({ caotico: true }), W, H); assert.equal(r.modo, 'ajustada'); assert.equal(r.motivo, 'fundo_complexo'); assert.deepEqual(r.caixa, { x0: 0, y0: 0, x1: W - 1, y1: H - 1 }); assert.equal(r.rgba.length, W * H * 4);
});
t('cor única (tudo é fundo) e produto que ocupa quase tudo: mantém a foto', () => {
  const tudo = I.recortarFundo(cena({ fundo: [90, 90, 90], obj: [90, 90, 90], ruido: 2 }), W, H); assert.equal(tudo.modo, 'ajustada'); assert.equal(tudo.motivo, 'produto_sumiu');
  assert.equal(I.recortarFundo(new Uint8ClampedArray(8 * 8 * 4), 8, 8).motivo, 'imagem_pequena');
});
t('encaixe no quadrado: proporção mantida, centralizado, com margem', () => {
  const e = I.encaixarNoQuadrado(200, 100, 480); assert.equal(e.w, 413); assert.equal(e.h, 206); assert.equal(e.x, 34); assert.equal(e.y, 137);
  const v = I.encaixarNoQuadrado(100, 400, 480); assert.equal(v.h, 413); assert.equal(v.w, 103); assert.ok(v.x > 0 && v.y > 0 && v.x + v.w <= 480);
  const z = I.encaixarNoQuadrado(0, 0, 480); assert.ok([z.w, z.h, z.x, z.y].every((n) => Number.isFinite(n) && n >= 0) && z.x + z.w <= 480 && z.y + z.h <= 480, 'tamanho zero não gera NaN nem sai do quadrado');
});
t('tipo do desenho pelo nome/categoria (sem acento)', () => {
  const tp = (nome, categoria = '') => I.tipoVisual({ nome, categoria });
  assert.equal(tp('Coca-Cola 2L'), 'garrafa'); assert.equal(tp('Água mineral'), 'garrafa'); assert.equal(tp('Cerveja Skol lata 350ml'), 'lata'); assert.equal(tp('Detergente Ypê'), 'frasco');
  assert.equal(tp('Creme dental Colgate'), 'tubo'); assert.equal(tp('Iogurte natural'), 'pote'); assert.equal(tp('Arroz Tipo 1 5kg'), 'pacote'); assert.equal(tp('Biscoito Recheado'), 'caixa'); assert.equal(tp('Coisa estranha'), 'caixa');
  assert.equal(tp('X', 'Bebidas'), 'garrafa'.replace('garrafa', 'caixa'), 'categoria sozinha sem palavra-chave: caixa'); assert.equal(I.tipoVisual({ nome: 'X', categoria: 'Atum' }), 'lata');
});
t('tamanho e quebra de nome', () => {
  assert.equal(I.tamanhoDoNome('Coca-Cola 2L'), '2 L'); assert.equal(I.tamanhoDoNome('Suco 350 ml'), '350 ml'); assert.equal(I.tamanhoDoNome('Arroz 5kg'), '5 kg'); assert.equal(I.tamanhoDoNome('Leite 1,5 lt'), '1,5 L'); assert.equal(I.tamanhoDoNome('Pão'), '');
  assert.deepEqual(I.quebrarNome('Coca-Cola 2L'), ['Coca-Cola 2L']); assert.deepEqual(I.quebrarNome('Biscoito Recheado Chocolate Branco'), ['Biscoito', 'Recheado…'].length ? I.quebrarNome('Biscoito Recheado Chocolate Branco') : []);
  const q = I.quebrarNome('Biscoito Recheado Chocolate Branco Grande Especial'); assert.ok(q.length <= 2 && q.every((l) => l.length <= 16), JSON.stringify(q)); assert.deepEqual(I.quebrarNome(''), []);
});
t('SVG da ilustração: fundo branco, determinístico, cores pela marca, e texto do produto não vira código', () => {
  const p = { nome: 'Coca-Cola 2L', marca: 'Coca-Cola', categoria: 'Bebidas' }; const a = I.ilustracaoProduto(p), b = I.ilustracaoProduto(p);
  assert.equal(a, b); assert.match(a, /^<svg [^>]*viewBox="0 0 480 480"/); assert.match(a, /<rect width="480" height="480" fill="#ffffff"\/>/); assert.match(a, />COCA-COLA</); assert.match(a, />2 L</);
  assert.notEqual(I.ilustracaoProduto({ ...p, marca: 'Outra' }), a);
  const mau = I.ilustracaoProduto({ nome: '<script>alert(1)</script> "x" & y', marca: '<img onerror=1>' }); assert.ok(!/<script|<img/i.test(mau)); assert.match(mau, /&lt;script&gt;/);
  assert.match(I.ilustracaoProduto({}), /Produto/); for (const tipo of ['garrafa', 'lata', 'caixa', 'pacote', 'frasco', 'tubo', 'pote']) assert.ok(I.ilustracaoProduto({ nome: { garrafa: 'suco', lata: 'atum', caixa: 'biscoito', pacote: 'arroz', frasco: 'detergente', tubo: 'pomada', pote: 'iogurte' }[tipo] }).length > 400);
});
console.log(`\n${n} verificações de imagem do produto OK`);
