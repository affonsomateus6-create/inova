import { desenharCodigo, gerarCodigoInterno } from '../src/codigoBarras.js';
const casos = ['INV12345678', 'INV00000000', 'INV99999999', gerarCodigoInterno([]), gerarCodigoInterno([]), 'ABC-123', 'Hello World'.replace(' ', '-'), '7891000100103', '4006381333931', '036000291452', '96385074', '1234', '12345',
  Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('').replace(/ /g, '').slice(0, 40),
  '!"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ', '[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~',
  Array.from({ length: 50 }, (_, i) => String(i * 2).padStart(2, '0') + String(i * 2 + 1).padStart(2, '0')).join('').slice(0, 40)];
console.log(JSON.stringify(casos.map(c => { const d = desenharCodigo(c); return { texto: c, tipo: d.tipo, bits: d.bits, silencio: d.silencio }; })));
