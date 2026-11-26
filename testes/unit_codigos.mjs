// Unitários dos códigos de barras (node testes/unit_codigos.mjs). Valores esperados do Code 128 vêm de uma biblioteca INDEPENDENTE (reportlab).
import assert from 'node:assert/strict';
import { TABELA_CODE128, simbolos128, larguras128, bits128, limparCodigo, chaveCodigo, digitoVerificador, gtinValido, tipoDoCodigo, pareceGtinComErro,
  ehCodigoInterno, gerarCodigoInterno, desenharCodigo, bitsEan13, bitsEan8, barrasSvg, barrasSvgTexto, larguraNecessariaMm } from '../src/codigoBarras.js';
let n = 0; const t = (nome, f) => { try { f(); n++; console.log('  ✓ ' + nome); } catch (e) { console.error('  ✗ ' + nome + '\n    ' + (e.stack || e).toString().split('\n').slice(0, 3).join('\n    ')); process.exitCode = 1; } };

t('tabela Code 128: 107 símbolos, 11 módulos cada (stop 13), todos distintos, começam com barra', () => {
  assert.equal(TABELA_CODE128.length, 107);
  TABELA_CODE128.forEach((p, i) => { const s = [...p].reduce((a, c) => a + Number(c), 0); assert.equal(s, i === 106 ? 13 : 11, 'símbolo ' + i); assert.equal(p.length, i === 106 ? 7 : 6); });
  assert.equal(new Set(TABELA_CODE128).size, 107);
});
// Esperado (reportlab): [valores dos símbolos incl. start, checksum e stop]
const REF = {
  'INV12345678': [104, 41, 46, 54, 99, 12, 34, 56, 78, 15, 106], 'INV00000000': [104, 41, 46, 54, 99, 0, 0, 0, 0, 74, 106], 'INV99999999': [104, 41, 46, 54, 99, 99, 99, 99, 99, 73, 106],
  'ABC-123': [104, 33, 34, 35, 13, 17, 18, 19, 70, 106], 'Hello': [104, 40, 69, 76, 76, 79, 76, 106], '1234': [105, 12, 34, 82, 106], '123456': [105, 12, 34, 56, 44, 106],
  'A1234567': [104, 33, 17, 99, 23, 45, 67, 54, 106], 'X': [104, 56, 57, 106],
};
t('codificação Code 128 idêntica à da biblioteca independente (reportlab)', () => { for (const [txt, esp] of Object.entries(REF)) assert.deepEqual(simbolos128(txt), esp, txt); });
t('dígitos ímpares: 12345 → B + troca para C (decodificável)', () => { assert.deepEqual(simbolos128('12345').slice(0, 4), [104, 17, 99, 23]); });
t('larguras e bits: 11 módulos por símbolo, stop com 13, começa e termina em barra', () => {
  const b = bits128('INV12345678'); assert.equal(b.length, 11 * 10 + 13); assert.equal(b[0], '1'); assert.equal(b.at(-1), '1');
  assert.equal(larguras128('X').length, 6 * 3 + 7);
});
t('Code 128 recusa vazio e caractere fora do ASCII', () => { assert.equal(simbolos128(''), null); assert.equal(simbolos128('café'), null); assert.equal(bits128('a\nb'), null); });
t('limparCodigo tira espaços, Enter e tabulação do leitor', () => { assert.equal(limparCodigo(' 789 1000\r\n'), '7891000'); assert.equal(limparCodigo(null), ''); assert.equal(limparCodigo('x'.repeat(100)).length, 64); });
t('chaveCodigo: maiúsculas e UPC-A = EAN-13 com 0', () => { assert.equal(chaveCodigo('inv00000001'), 'INV00000001'); assert.equal(chaveCodigo('036000291452'), chaveCodigo('0036000291452')); assert.notEqual(chaveCodigo('123'), chaveCodigo('0123')); });
t('dígito verificador e GTIN', () => {
  assert.equal(digitoVerificador('400638133393'), 1); assert.ok(gtinValido('4006381333931')); assert.ok(gtinValido('7891000100103')); assert.ok(gtinValido('96385074')); assert.ok(gtinValido('036000291452'));
  assert.ok(!gtinValido('4006381333932')); assert.ok(!gtinValido('123')); assert.ok(!gtinValido('INV00000001'));
});
t('tipoDoCodigo', () => {
  assert.deepEqual(tipoDoCodigo('7891000100103'), { tipo: 'EAN13', oficial: true }); assert.deepEqual(tipoDoCodigo('96385074'), { tipo: 'EAN8', oficial: true });
  assert.deepEqual(tipoDoCodigo('036000291452'), { tipo: 'UPCA', oficial: true }); assert.deepEqual(tipoDoCodigo('INV12345678'), { tipo: 'CODE128', oficial: false });
  assert.deepEqual(tipoDoCodigo('7891000100104'), { tipo: 'CODE128', oficial: false }); assert.deepEqual(tipoDoCodigo(''), { tipo: null, oficial: false });
  assert.ok(pareceGtinComErro('7891000100104')); assert.ok(!pareceGtinComErro('7891000100103')); assert.ok(!pareceGtinComErro('ABC'));
});
t('código interno: formato INV+8 dígitos, NUNCA um GTIN, nunca repete os usados', () => {
  const usados = []; let seq = 0; const al = () => { seq = (seq * 7 + 3) % 97; return (seq % 10) / 10 + 0.01; };
  for (let i = 0; i < 300; i++) { const c = gerarCodigoInterno(usados, Math.random); assert.match(c, /^INV\d{8}$/); assert.ok(ehCodigoInterno(c)); assert.ok(!gtinValido(c)); assert.ok(!usados.includes(c)); usados.push(c); }
  assert.equal(new Set(usados).size, 300);
  const fixo = () => 0.5;   // sempre 55555555
  assert.equal(gerarCodigoInterno([], fixo), 'INV55555555'); assert.equal(gerarCodigoInterno(['inv55555555'], fixo), null, 'ocupado (sem diferenciar maiúsculas) e aleatório travado → null, não repete');
  void al;
});
t('EAN-13/EAN-8: 95 e 67 módulos, guardas certas', () => {
  const e = bitsEan13('7891000100103'); assert.equal(e.length, 95); assert.equal(e.slice(0, 3), '101'); assert.equal(e.slice(45, 50), '01010'); assert.equal(e.slice(-3), '101');
  const o = bitsEan8('96385074'); assert.equal(o.length, 67); assert.equal(o.slice(31, 36), '01010');
});
t('UPC-A desenhado como EAN-13 com 0; GTIN inválido cai no Code 128', () => {
  assert.equal(desenharCodigo('036000291452').bits, bitsEan13('0036000291452')); assert.equal(desenharCodigo('036000291452').tipo, 'UPCA');
  assert.equal(desenharCodigo('7891000100104').tipo, 'CODE128'); assert.equal(desenharCodigo('INV12345678').tipo, 'CODE128'); assert.equal(desenharCodigo(''), null); assert.equal(desenharCodigo('á'), null);
});
t('SVG: módulos, zona de silêncio e largura física no 40x30 mm', () => {
  const d = desenharCodigo('INV12345678'); const s = barrasSvg({ bits: d.bits, silencio: d.silencio }); assert.equal(s.modulos, 123 + 20);
  assert.ok(larguraNecessariaMm(d.bits, d.silencio) <= 40 - 2 * 1.5, 'cabe nos 40 mm com módulo de 0,25 mm: ' + larguraNecessariaMm(d.bits, d.silencio));
  assert.match(barrasSvgTexto({ bits: d.bits, silencio: d.silencio }), /^<svg .*<path d="M/);
});
console.log(`\n${n} verificações de códigos OK`);
