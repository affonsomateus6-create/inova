// =====================================================================================================================
// CÓDIGOS DE BARRAS DO INOVA — funções PURAS (sem React, sem rede). Tudo aqui é testado em testes/unit_codigos.mjs.
//
//  • Code 128 (subconjuntos B e C, troca automática) → usado nos códigos INTERNOS gerados pelo INOVA.
//  • EAN-13, EAN-8 e UPC-A → só para DESENHAR o código que o produto já tem de fábrica (reimpressão de etiqueta).
//    O INOVA NUNCA inventa um EAN/UPC/GTIN: o código interno é "INV" + 8 dígitos, que não é um GTIN válido.
//  • Normalização/comparação de códigos lidos (espaços e quebra de linha do leitor, maiúsculas, UPC-A = EAN-13 com 0).
// =====================================================================================================================

// ---------------- Code 128: tabela de larguras (barra/espaço alternados) dos 107 símbolos ----------------
const T128 = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];
export const TABELA_CODE128 = T128;
const START_B = 104, START_C = 105, TROCA_B = 100, TROCA_C = 99, STOP = 106;

export const MAX_CODIGO = 64;
// Caracteres aceitos: ASCII imprimível sem espaço (o espaço some quando o leitor "digita" o código).
const FORMATO_CODIGO = /^[!-~]{1,64}$/;

// ---------------- limpeza e comparação ----------------
// O leitor USB/Bluetooth "digita" o código e termina com Enter/Tab; alguns incluem espaços. Tudo isso é removido.
export function limparCodigo(c) {
  return String(c == null ? '' : c).replace(/[\s\u0000-\u001f\u007f]+/g, '').slice(0, MAX_CODIGO);
}
export const codigoValido = (c) => FORMATO_CODIGO.test(String(c == null ? '' : c));

// Dois códigos são "o mesmo" se, sem diferenciar maiúsculas, forem iguais — e UPC-A (12 dígitos) é igual ao EAN-13 com um 0 na frente.
export function chaveCodigo(c) {
  const l = limparCodigo(c).toUpperCase();
  return /^\d{12}$/.test(l) ? '0' + l : l;
}

// ---------------- dígito verificador (EAN-13, EAN-8, UPC-A) ----------------
export function digitoVerificador(corpo) {   // corpo = só os dígitos SEM o verificador
  let soma = 0;
  for (let i = 0; i < corpo.length; i++) soma += Number(corpo[corpo.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
  return (10 - (soma % 10)) % 10;
}
export function gtinValido(c) {
  return /^(\d{8}|\d{12}|\d{13})$/.test(c) && digitoVerificador(c.slice(0, -1)) === Number(c.slice(-1));
}

// Tipo do código, para gravar em barcode_type: EAN13 | EAN8 | UPCA | CODE128. "oficial" = confere como GTIN.
export function tipoDoCodigo(codigo) {
  const c = limparCodigo(codigo);
  if (!c) return { tipo: null, oficial: false };
  if (/^\d{13}$/.test(c) && gtinValido(c)) return { tipo: 'EAN13', oficial: true };
  if (/^\d{8}$/.test(c) && gtinValido(c)) return { tipo: 'EAN8', oficial: true };
  if (/^\d{12}$/.test(c) && gtinValido(c)) return { tipo: 'UPCA', oficial: true };
  return { tipo: 'CODE128', oficial: false };
}
// Aviso para quem digitou à mão um código com cara de EAN/UPC mas com dígito verificador errado (erro de digitação).
export const pareceGtinComErro = (codigo) => { const c = limparCodigo(codigo); return /^(\d{8}|\d{12}|\d{13})$/.test(c) && !gtinValido(c); };

// ---------------- código INTERNO (Code 128) ----------------
// "INV" + 8 dígitos. Não é GTIN (tem letras e passa de nenhum comprimento de GTIN), então nunca se confunde com um código oficial.
export const FORMATO_INTERNO = /^INV\d{8}$/;
export const ehCodigoInterno = (c) => FORMATO_INTERNO.test(limparCodigo(c).toUpperCase());
// aleatorio: função 0..1 (injetável nos testes). `usados` = códigos que a empresa já tem (qualquer formato).
export function gerarCodigoInterno(usados = [], aleatorio = Math.random) {
  const ocupados = new Set(usados.map(chaveCodigo));
  for (let t = 0; t < 200; t++) {
    let n = ''; for (let i = 0; i < 8; i++) n += String(Math.floor(aleatorio() * 10) % 10);
    const c = 'INV' + n;
    if (!ocupados.has(c)) return c;
  }
  return null;   // praticamente impossível (100 milhões de combinações); quem chama avisa
}

// ---------------- Code 128: codificação ----------------
const ehDigito = (ch) => ch >= '0' && ch <= '9';
function corrida(texto, i) { let n = 0; while (i + n < texto.length && ehDigito(texto[i + n])) n++; return n; }

// Devolve os VALORES dos símbolos (start, dados..., checksum, stop) usando B e trocando para C em corridas longas de dígitos.
export function simbolos128(texto) {
  const s = String(texto);
  if (!s.length || !/^[ -~]+$/.test(s)) return null;   // só ASCII 32..126
  const v = []; let modo; let i = 0;
  const n0 = corrida(s, 0);
  if (n0 >= 4 || n0 === s.length && n0 >= 2) {   // começa em C (par de dígitos); se o número de dígitos é ímpar, o 1º vai em B
    if (n0 % 2 === 1) { v.push(START_B, s.charCodeAt(0) - 32, TROCA_C); i = 1; } else v.push(START_C);
    modo = 'C';
  } else { v.push(START_B); modo = 'B'; }
  while (i < s.length) {
    if (modo === 'C') {
      const n = corrida(s, i);
      if (n >= 2) { v.push(Number(s.slice(i, i + 2))); i += 2; continue; }
      v.push(TROCA_B); modo = 'B'; continue;
    }
    const n = corrida(s, i);
    if (n >= 6 || (n >= 4 && i + n === s.length)) {   // vale a pena trocar para C no meio do texto
      if (n % 2 === 1) { v.push(s.charCodeAt(i) - 32); i++; }
      v.push(TROCA_C); modo = 'C'; continue;
    }
    v.push(s.charCodeAt(i) - 32); i++;
  }
  let soma = v[0]; for (let k = 1; k < v.length; k++) soma += v[k] * k;
  v.push(soma % 103, STOP);
  return v;
}

// Sequência de larguras (barra, espaço, barra...) em módulos.
export function larguras128(texto) {
  const v = simbolos128(texto); if (!v) return null;
  const w = []; for (const x of v) for (const c of T128[x]) w.push(Number(c));
  return w;
}
// Mesma coisa como texto de módulos: '1' = barra, '0' = espaço.
export function bits128(texto) {
  const w = larguras128(texto); if (!w) return null;
  return w.map((n, i) => (i % 2 === 0 ? '1' : '0').repeat(n)).join('');
}

// ---------------- EAN-13 / EAN-8 / UPC-A: só para desenhar o código que o produto já tem ----------------
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
const PARIDADE = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
export function bitsEan13(c) {   // c = 13 dígitos válidos
  const p = PARIDADE[Number(c[0])]; let b = '101';
  for (let i = 0; i < 6; i++) b += (p[i] === 'L' ? L : G)[Number(c[1 + i])];
  b += '01010';
  for (let i = 0; i < 6; i++) b += R[Number(c[7 + i])];
  return b + '101';
}
export function bitsEan8(c) {
  let b = '101'; for (let i = 0; i < 4; i++) b += L[Number(c[i])];
  b += '01010'; for (let i = 4; i < 8; i++) b += R[Number(c[i])];
  return b + '101';
}

// Escolhe a simbologia certa para IMPRIMIR um código já cadastrado: GTIN válido → o próprio EAN/UPC; o resto → Code 128.
// Devolve { bits, tipo, texto, modulosSilencio } ou null se o código não pode ser desenhado.
export function desenharCodigo(codigo) {
  const c = limparCodigo(codigo);
  if (!c) return null;
  const { tipo, oficial } = tipoDoCodigo(c);
  if (oficial && tipo === 'EAN13') return { bits: bitsEan13(c), tipo, texto: c, silencio: 9 };
  if (oficial && tipo === 'UPCA') return { bits: bitsEan13('0' + c), tipo, texto: c, silencio: 9 };
  if (oficial && tipo === 'EAN8') return { bits: bitsEan8(c), tipo, texto: c, silencio: 7 };
  const bits = bits128(c); if (!bits) return null;
  return { bits, tipo: 'CODE128', texto: c, silencio: 10 };
}

// ---------------- SVG ----------------
// Desenha em unidades de MÓDULO; largura/altura em mm ficam por conta de quem usa (a impressão precisa de mm exatos).
// Retorna { svg, modulos } onde modulos = largura total (com zonas de silêncio).
export function barrasSvg({ bits, silencio = 10, altura = 40, cor = '#000', titulo = '' }) {
  const total = bits.length + silencio * 2; let x = silencio; let d = '';
  for (let i = 0; i < bits.length;) {
    let j = i; while (j < bits.length && bits[j] === bits[i]) j++;
    if (bits[i] === '1') d += `M${x} 0h${j - i}v${altura}h-${j - i}z`;
    x += j - i; i = j;
  }
  return { modulos: total, altura, path: d, viewBox: `0 0 ${total} ${altura}`, cor, titulo };
}
export function barrasSvgTexto(opts, extra = '') {
  const b = barrasSvg(opts);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.viewBox}" preserveAspectRatio="none" shape-rendering="crispEdges" ${extra}><rect width="${b.modulos}" height="${b.altura}" fill="#fff"/><path d="${b.path}" fill="${b.cor}"/></svg>`;
}

// Mínimo de largura física para o código ser lido com segurança: módulo de 0,25 mm = 2 pontos numa térmica de 203 dpi.
export const MODULO_MIN_MM = 0.25;
export const larguraNecessariaMm = (bits, silencio, moduloMm = MODULO_MIN_MM) => (bits.length + silencio * 2) * moduloMm;
