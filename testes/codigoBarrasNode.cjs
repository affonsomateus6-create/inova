// Ponte para os testes em CommonJS usarem o desenho de código de barras do app (src/codigoBarras.js é ES module).
// Reimplementa só o EAN-13 (mesma tabela do app) e é conferida contra src/codigoBarras.js em unit_leitor_imagem.mjs.
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
const PAR = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
function bitsEan13(c) { const p = PAR[Number(c[0])]; let b = '101'; for (let i = 0; i < 6; i++) b += (p[i] === 'L' ? L : G)[Number(c[1 + i])]; b += '01010'; for (let i = 7; i < 13; i++) b += R[Number(c[i])]; return b + '101'; }
module.exports = { bitsEan13 };
