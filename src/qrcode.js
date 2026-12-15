// Gerador de QR Code local (sem internet, sem biblioteca): modo bytes (UTF-8), correção de erro M, versões 1 a 10.
// Serve para o QR da loja online. Cabe link de até ~210 caracteres.
const ECC_POR_BLOCO_M = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const BLOCOS_M = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];

const bit = (x, i) => ((x >>> i) & 1) !== 0;
function modulosBrutos(v) {
  let r = (16 * v + 128) * v + 64;
  if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; }
  return r;
}
function gfMul(x, y) { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z & 0xff; }
function divisorRS(grau) {
  const r = new Array(grau).fill(0); r[grau - 1] = 1; let raiz = 1;
  for (let i = 0; i < grau; i++) { for (let j = 0; j < grau; j++) { r[j] = gfMul(r[j], raiz); if (j + 1 < grau) r[j] ^= r[j + 1]; } raiz = gfMul(raiz, 2); }
  return r;
}
function restoRS(dados, div) {
  const r = div.map(() => 0);
  for (const b of dados) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= gfMul(c, f); }); }
  return r;
}
function utf8(s) { return Array.from(new TextEncoder().encode(String(s))); }

function codigosDeDados(bytes, v) {
  const bits = [];
  const poe = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  poe(0x4, 4); poe(bytes.length, v >= 10 ? 16 : 8); bytes.forEach((b) => poe(b, 8));
  const capBits = (Math.floor(modulosBrutos(v) / 8) - ECC_POR_BLOCO_M[v] * BLOCOS_M[v]) * 8;
  poe(0, Math.min(4, capBits - bits.length)); poe(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < capBits; pad ^= 0xec ^ 0x11) poe(pad, 8);
  const out = new Array(bits.length / 8).fill(0); bits.forEach((b, i) => { out[i >>> 3] |= b << (7 - (i & 7)); });
  return out;
}
function comEcc(dados, v) {
  const nb = BLOCOS_M[v], eccLen = ECC_POR_BLOCO_M[v], brutos = Math.floor(modulosBrutos(v) / 8);
  const curtos = nb - (brutos % nb), lenCurto = Math.floor(brutos / nb);
  const div = divisorRS(eccLen); const blocos = []; let k = 0;
  for (let i = 0; i < nb; i++) {
    const d = dados.slice(k, k + lenCurto - eccLen + (i < curtos ? 0 : 1)); k += d.length;
    const e = restoRS(d, div); if (i < curtos) d.push(0); blocos.push(d.concat(e));
  }
  const res = [];
  for (let i = 0; i < blocos[0].length; i++) blocos.forEach((b, j) => { if (i !== lenCurto - eccLen || j >= curtos) res.push(b[i]); });
  return res;
}

function montar(v, codigos) {
  const n = v * 4 + 17;
  const m = Array.from({ length: n }, () => new Array(n).fill(false));
  const fn = Array.from({ length: n }, () => new Array(n).fill(false));
  const set = (x, y, d) => { m[y][x] = d; fn[y][x] = true; };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const finder = (x, y) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)), xx = x + dx, yy = y + dy; if (xx >= 0 && xx < n && yy >= 0 && yy < n) set(xx, yy, d !== 2 && d !== 4); } };
  finder(3, 3); finder(n - 4, 3); finder(3, n - 4);
  const na = v === 1 ? 0 : Math.floor(v / 7) + 2;
  if (na) {
    const passo = Math.ceil((v * 4 + 4) / (na * 2 - 2)) * 2; const pos = [6];
    for (let p = n - 7; pos.length < na; p -= passo) pos.splice(1, 0, p);
    pos.forEach((px, i) => pos.forEach((py, j) => { if ((i === 0 && j === 0) || (i === 0 && j === na - 1) || (i === na - 1 && j === 0)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(px + dx, py + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
  }
  const formato = (mask) => {
    const dados = (0 << 3) | mask; let r = dados;   // nível M = 0
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const bits = ((dados << 10) | r) ^ 0x5412;
    for (let i = 0; i <= 5; i++) set(8, i, bit(bits, i));
    set(8, 7, bit(bits, 6)); set(8, 8, bit(bits, 7)); set(7, 8, bit(bits, 8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(bits, i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(bits, i));
    for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(bits, i));
    set(8, n - 8, true);
  };
  formato(0);
  if (v >= 7) {
    let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const bits = (v << 12) | r;
    for (let i = 0; i < 18; i++) { const c = bit(bits, i), a = n - 11 + (i % 3), b = Math.floor(i / 3); set(a, b, c); set(b, a, c); }
  }
  let i = 0;
  for (let dir = n - 1; dir >= 1; dir -= 2) {
    const right = dir === 6 ? 5 : dir;
    for (let vert = 0; vert < n; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? n - 1 - vert : vert;
      if (!fn[y][x] && i < codigos.length * 8) { m[y][x] = bit(codigos[i >>> 3], 7 - (i & 7)); i++; }
    }
  }
  return { m, fn, n, formato };
}
const MASCARAS = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0];
function aplicarMascara(q, mask) { for (let y = 0; y < q.n; y++) for (let x = 0; x < q.n; x++) if (!q.fn[y][x] && MASCARAS[mask](x, y)) q.m[y][x] = !q.m[y][x]; }
function penalidade(m, n) {
  let p = 0;
  const linhas = [];
  for (let y = 0; y < n; y++) linhas.push(m[y]);
  for (let x = 0; x < n; x++) linhas.push(m.map((l) => l[x]));
  for (const l of linhas) {   // N1 (sequências) e N3 (padrão tipo localizador)
    let run = 1;
    for (let i = 1; i <= n; i++) { if (i < n && l[i] === l[i - 1]) run++; else { if (run >= 5) p += run - 2; run = 1; } }
    const s = l.map((b) => (b ? '1' : '0')).join('');
    for (const pad of ['10111010000', '00001011101']) { let k = s.indexOf(pad); while (k !== -1) { p += 40; k = s.indexOf(pad, k + 1); } }
  }
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) { const c = m[y][x]; if (c === m[y][x + 1] && c === m[y + 1][x] && c === m[y + 1][x + 1]) p += 3; }   // N2
  let escuros = 0; for (const l of m) for (const b of l) if (b) escuros++;
  p += (Math.ceil(Math.abs(escuros * 20 - n * n * 10) / (n * n)) - 1) * 10;   // N4
  return p;
}
// Devolve a matriz de módulos (true = escuro) ou null se o texto não cabe.
export function gerarQR(texto) {
  const bytes = utf8(texto);
  for (let v = 1; v <= 10; v++) {
    const cap = Math.floor(modulosBrutos(v) / 8) - ECC_POR_BLOCO_M[v] * BLOCOS_M[v] - 1 - (v >= 10 ? 2 : 1);
    if (bytes.length > cap) continue;
    const codigos = comEcc(codigosDeDados(bytes, v), v);
    let melhor = null;
    for (let mask = 0; mask < 8; mask++) {
      const q = montar(v, codigos); aplicarMascara(q, mask); q.formato(mask);
      const pen = penalidade(q.m, q.n);
      if (!melhor || pen < melhor.pen) melhor = { pen, m: q.m };
    }
    return melhor.m;
  }
  return null;
}
// Caminho SVG (um quadradinho por módulo escuro) com margem de 4 módulos; viewBox quadrado.
export function qrParaSvg(texto, { cor = '#1B1036', fundo = '#FFFFFF' } = {}) {
  const m = gerarQR(texto); if (!m) return null;
  const n = m.length, borda = 4, tam = n + borda * 2; let d = '';
  for (let y = 0; y < n; y++) { let x = 0; while (x < n) { if (!m[y][x]) { x++; continue; } let w = 1; while (x + w < n && m[y][x + w]) w++; d += `M${x + borda} ${y + borda}h${w}v1h${-w}z`; x += w; } }
  return { tam, caminho: d, cor, fundo };
}
