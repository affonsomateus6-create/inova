// =====================================================================================================================
// LEITOR DE CÓDIGO DE BARRAS POR IMAGEM — JavaScript puro, sem biblioteca e sem depender do navegador.
// Existe porque o `BarcodeDetector` do navegador NÃO existe no iPhone (Safari), no Firefox nem no Chrome do Windows/Linux:
// sem este leitor, o botão da câmera não lia nada nesses aparelhos.
//
// Lê EAN-13, EAN-8, UPC-A (vira EAN-13 com 0 na frente) e Code 128 (conjuntos A, B e C). Com a opção `itf`, lê também o ITF (Intercalado 2 de 5)
// de 44 dígitos — o código de barras do BOLETO (usado pela tela de boletos do Cofre).
// Como funciona: percorre a imagem em linhas retas (várias posições e inclinações, na horizontal e na vertical, nos dois sentidos),
// transforma cada linha em barras e espaços, mede as larguras e compara com as tabelas dos códigos. O dígito verificador (EAN) ou a
// soma de controle (Code 128) confirma a leitura — leitura que não confere é descartada, nunca "chutada".
// Funções puras: sem DOM, sem rede. Testado em testes/unit_leitor_imagem.mjs com imagens desfocadas, inclinadas e com ruído.
// =====================================================================================================================
import { TABELA_CODE128, digitoVerificador } from './codigoBarras.js';

// ---- tabelas EAN/UPC em "larguras de barra/espaço" ----
const L_BITS = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const G_BITS = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
const R_BITS = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
const PARIDADE = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
const corridasDeBits = (b) => { const r = []; let i = 0; while (i < b.length) { let j = i; while (j < b.length && b[j] === b[i]) j++; r.push(j - i); i = j; } return r; };
const PAT_L = L_BITS.map(corridasDeBits), PAT_G = G_BITS.map(corridasDeBits), PAT_R = R_BITS.map(corridasDeBits);
const PAT_128 = TABELA_CODE128.map(s => s.split('').map(Number));   // 0..105 = 6 corridas (11 módulos); 106 = parada (7 corridas, 13 módulos)

// ---- 1) imagem -> sinal 1D (luminosidade ao longo de uma reta) ----
function amostrar(gray, w, h, x0, y0, dx, dy, n) {
  const s = new Float32Array(n); let k = 0;
  for (let i = 0; i < n; i++) {
    const x = x0 + dx * i, y = y0 + dy * i;
    if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) { if (k === 0) continue; break; }
    const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, p = yi * w + xi;
    s[k++] = gray[p] * (1 - fx) * (1 - fy) + gray[p + 1] * fx * (1 - fy) + gray[p + w] * (1 - fx) * fy + gray[p + w + 1] * fx * fy;
  }
  return k === n ? s : s.subarray(0, k);
}

// ---- 2) sinal -> larguras das corridas (barra/espaço), com limiar local e histerese ----
// Devolve { w: larguras em pixels (com fração), escuraPrimeiro: boolean } ou null se não há contraste.
// modo 0: sem suavizar (barras finas, imagem nítida). modo 1: suaviza o ruído (imagem granulada).
function corridas(sig, modo = 1) {
  const n = sig.length; if (n < 60) return null;
  const v = new Float32Array(n); v[0] = sig[0]; v[n - 1] = sig[n - 1];
  if (modo === 1) { for (let i = 1; i < n - 1; i++) v[i] = (sig[i - 1] + 2 * sig[i] + sig[i + 1]) / 4; } else v.set(sig);
  const B = 8, nb = Math.ceil(n / B), bmin = new Float32Array(nb), bmax = new Float32Array(nb);
  for (let b = 0; b < nb; b++) { let mn = 1e9, mx = -1e9; for (let i = b * B, e = Math.min(n, i + B); i < e; i++) { if (v[i] < mn) mn = v[i]; if (v[i] > mx) mx = v[i]; } bmin[b] = mn; bmax[b] = mx; }
  const K = Math.max(4, Math.round(n / (B * 9)));   // janela do limiar: ~1/4 do comprimento da linha
  const lim = new Float32Array(nb), con = new Float32Array(nb);
  for (let b = 0; b < nb; b++) { let mn = 1e9, mx = -1e9; for (let c = Math.max(0, b - K); c <= Math.min(nb - 1, b + K); c++) { if (bmin[c] < mn) mn = bmin[c]; if (bmax[c] > mx) mx = bmax[c]; } lim[b] = (mn + mx) / 2; con[b] = mx - mn; }
  const w = []; let escuro = false; let inicio = 0; let temContraste = false;   // o sinal começa numa corrida CLARA (zona de silêncio), medida desde o início
  const t0 = (i) => lim[(i / B) | 0];
  // estado inicial: claro (a zona de silêncio é clara)
  for (let i = 0; i < n; i++) {
    const b = (i / B) | 0, T = lim[b], c = con[b]; if (c < 28) { continue; }   // trecho liso (sem barras): não muda de estado
    const h = modo === 1 ? Math.max(3, c * 0.1) : Math.max(2, c * 0.04);
    let virou = false;
    if (!escuro && v[i] < T - h) virou = true; else if (escuro && v[i] > T + h) virou = true;
    if (virou) {
      // posição fracionária do cruzamento do limiar, voltando ao último ponto do lado oposto
      let j = i; while (j > 0 && (escuro ? v[j - 1] > T : v[j - 1] < T)) j--;   // ponto onde começou a descer/subir em relação ao limiar
      let pos = j; if (j > 0) { const a = v[j - 1] - t0(j - 1), bb = v[j] - t0(j); pos = (j - 1) + (a / (a - bb || 1)); }
      w.push(pos - inicio); inicio = pos;
      escuro = !escuro; temContraste = true;
    }
  }
  w.push(n - inicio);   // última corrida (até o fim da linha)
  if (!temContraste || w.length < 12) return null;
  return { w, escuraPrimeiro: false };   // w[0] é claro, w[1] escuro, ...
}

// ---- utilidades de comparação ----
// Compara 'n' corridas (já normalizadas em módulos) com um padrão; devolve o erro total (em módulos).
const erroPadrao = (esc, pat) => { let e = 0; for (let i = 0; i < pat.length; i++) e += Math.abs(esc[i] - pat[i]); return e; };
function melhorEan(w, i, tabelas, nomes) {   // 4 corridas somando 7 módulos
  const t = w[i] + w[i + 1] + w[i + 2] + w[i + 3]; if (t <= 0) return null; const m = t / 7; const esc = [w[i] / m, w[i + 1] / m, w[i + 2] / m, w[i + 3] / m];
  let melhor = null;
  for (let k = 0; k < tabelas.length; k++) for (let d = 0; d < 10; d++) { const e = erroPadrao(esc, tabelas[k][d]); if (!melhor || e < melhor.e) melhor = { d, e, tipo: nomes[k] }; }
  if (melhor) melhor.m = m;
  return melhor;
}
// os grupos de um mesmo código têm quase o mesmo tamanho de módulo (a perspectiva muda pouco); se variar muito, não é esse código
const uniforme = (ms, tol) => { const o = ms.slice().sort((a, b) => a - b); const med = o[o.length >> 1]; return ms.every(x => Math.abs(x / med - 1) <= tol); };
const razaoOk = (a, m, lo = 0.45, hi = 1.9) => a / m >= lo && a / m <= hi;

// ---- 3) EAN-13 / EAN-8 / UPC-A a partir de uma posição de guarda inicial ----
function lerEan(w, s, nEsq) {   // nEsq = 6 (EAN-13/UPC-A) ou 4 (EAN-8)
  const total = 3 + nEsq * 4 + 5 + nEsq * 4 + 3; if (s + total > w.length) return null;
  const m = (w[s] + w[s + 1] + w[s + 2]) / 3; if (!(m > 0.7)) return null;
  if (!razaoOk(w[s], m, 0.55, 1.6) || !razaoOk(w[s + 1], m, 0.55, 1.6) || !razaoOk(w[s + 2], m, 0.55, 1.6)) return null;
  let i = s + 3; const dig = []; let paridade = ''; let errTotal = 0; const mods = [m];
  for (let k = 0; k < nEsq; k++, i += 4) { const r = melhorEan(w, i, [PAT_L, PAT_G], ['L', 'G']); if (!r || r.e > 2.0) return null; dig.push(r.d); paridade += r.tipo; errTotal += r.e; mods.push(r.m); }
  if (nEsq === 4 && paridade !== 'LLLL') return null;
  const mc = (w[i] + w[i + 1] + w[i + 2] + w[i + 3] + w[i + 4]) / 5; for (let k = 0; k < 5; k++) if (!razaoOk(w[i + k], mc, 0.45, 1.9)) return null; mods.push(mc); i += 5;
  for (let k = 0; k < nEsq; k++, i += 4) { const r = melhorEan(w, i, [PAT_R], ['R']); if (!r || r.e > 2.0) return null; dig.push(r.d); errTotal += r.e; mods.push(r.m); }
  const mf = (w[i] + w[i + 1] + w[i + 2]) / 3; for (let k = 0; k < 3; k++) if (!razaoOk(w[i + k], mf, 0.45, 1.9)) return null;
  mods.push(mf); if (!uniforme(mods, 0.3)) return null;
  let texto;
  if (nEsq === 6) { const p = PARIDADE.indexOf(paridade); if (p < 0) return null; texto = String(p) + dig.join(''); } else texto = dig.join('');
  if (digitoVerificador(texto.slice(0, -1)) !== Number(texto.slice(-1))) return null;   // o dígito verificador tem que conferir
  return { texto, formato: nEsq === 6 ? 'EAN13' : 'EAN8', erro: errTotal };
}

// ---- 4) Code 128 ----
function simbolo128(w, i) {   // 6 corridas somando 11 módulos -> { v, e } (valor 0..105)
  const t = w[i] + w[i + 1] + w[i + 2] + w[i + 3] + w[i + 4] + w[i + 5]; if (t <= 0) return null; const m = t / 11;
  const esc = [w[i] / m, w[i + 1] / m, w[i + 2] / m, w[i + 3] / m, w[i + 4] / m, w[i + 5] / m];
  let melhor = null; for (let v = 0; v < 106; v++) { const e = erroPadrao(esc, PAT_128[v]); if (!melhor || e < melhor.e) melhor = { v, e }; }
  if (melhor) melhor.m = m;
  return melhor;
}
function lerCode128(w, s) {
  if (s + 6 + 6 + 6 + 7 > w.length) return null;
  const a = simbolo128(w, s); if (!a || a.v < 103 || a.e > 2.4) return null;
  const vals = [a.v]; let i = s + 6; let errTotal = a.e; const modulo = (w[s] + w[s + 1] + w[s + 2] + w[s + 3] + w[s + 4] + w[s + 5]) / 11; const mods = [modulo];
  for (let n = 0; n < 90; n++) {
    if (i + 7 <= w.length) {   // pode ser a parada? (7 corridas, 13 módulos) — só vale se a soma de controle conferir
      const t = w[i] + w[i + 1] + w[i + 2] + w[i + 3] + w[i + 4] + w[i + 5] + w[i + 6]; const m = t / 13;
      if (m > 0 && Math.abs(m / modulo - 1) < 0.45) { const esc = [0, 1, 2, 3, 4, 5, 6].map(k => w[i + k] / m); const e = erroPadrao(esc, PAT_128[106]); if (e < 2.4 && uniforme(mods.concat(m), 0.32)) { const r = fechar128(vals, errTotal + e); if (r) return r; } }
    }
    if (i + 6 > w.length) return null;
    const sy = simbolo128(w, i); if (!sy || sy.e > 2.6) return null; vals.push(sy.v); errTotal += sy.e; mods.push(sy.m); i += 6;
  }
  return null;
}
function fechar128(vals, erro) {
  if (vals.length < 3) return null;
  const check = vals[vals.length - 1]; const dados = vals.slice(0, -1);
  let soma = dados[0]; for (let k = 1; k < dados.length; k++) soma += dados[k] * k;
  if (soma % 103 !== check) return null;   // soma de controle não confere: descarta
  let set = dados[0] === 103 ? 'A' : dados[0] === 104 ? 'B' : 'C'; let txt = ''; let desloc = false;   // desloc: o próximo símbolo usa o outro conjunto (SHIFT)
  for (let k = 1; k < dados.length; k++) {
    const v = dados[k]; const cur = desloc ? (set === 'A' ? 'B' : 'A') : set; desloc = false;
    if (cur === 'C') { if (v <= 99) txt += v < 10 ? '0' + v : String(v); else if (v === 100) set = 'B'; else if (v === 101) set = 'A'; }   // 102 = FNC1: ignora
    else if (v === 99) set = 'C';
    else if (v === 100) { if (cur === 'A') set = 'B'; }
    else if (v === 101) { if (cur === 'B') set = 'A'; }
    else if (v === 98) desloc = true;
    else if (v >= 102) { /* FNC1..FNC4: ignora */ }
    else if (cur === 'B') txt += String.fromCharCode(32 + v);
    else if (v < 64) txt += String.fromCharCode(32 + v);   // conjunto A: só a parte imprimível interessa
  }
  if (!/^[\x20-\x7e]+$/.test(txt)) return null;
  return { texto: txt, formato: 'CODE128', erro };
}

// ---- ITF (Intercalado 2 de 5): código de barras do boleto ----
// Início: barra fina, espaço fino, barra fina, espaço fino. Depois, pares de dígitos: o 1º dígito vai nas 5 BARRAS e o 2º nos 5 ESPAÇOS
// (intercalados). Cada dígito = 5 elementos, 2 deles largos. Fim: barra larga, espaço fino, barra fina.
// Em vez de medir "fino/largo" por um número fixo, cada dígito escolhe os 2 elementos mais largos DENTRO do próprio dígito (aguenta foto
// desfocada). Só aceita o tamanho pedido (padrão 44 dígitos): o tamanho e o dígito verificador do boleto (conferido por quem chama) filtram falsos.
const ITF_PAT = ['00110', '10001', '01001', '11000', '00101', '10100', '01100', '00011', '10010', '01010'];   // 1 = largo
function digitoItf(x) {   // x: 5 larguras -> { d, razao } ou null
  const idx = [0, 1, 2, 3, 4].sort((a, b) => x[b] - x[a]);
  if (x[idx[1]] < x[idx[2]] * 1.3) return null;   // os 2 largos precisam ser claramente mais largos que os 3 finos
  const m = [0, 0, 0, 0, 0]; m[idx[0]] = 1; m[idx[1]] = 1; const d = ITF_PAT.indexOf(m.join(''));
  return d < 0 ? null : { d, razao: x[idx[2]] / x[idx[1]] };
}
function lerItf(w, s, comprimentos) {
  if (s + 4 > w.length) return null;
  const ini = [w[s], w[s + 1], w[s + 2], w[s + 3]]; const mod = (ini[0] + ini[1] + ini[2] + ini[3]) / 4;
  if (!uniforme(ini, 0.45) || mod < 1.2) return null;
  let i = s + 4; let txt = ''; let soma = 0; const max = Math.max(...comprimentos);
  while (txt.length <= max) {
    // fim do código? barra larga + espaço fino + barra fina, e depois a zona de silêncio (ou o fim da linha)
    if (i + 2 < w.length && txt.length >= 2 && w[i] > mod * 1.5 && w[i] < mod * 4.2 && w[i + 1] < mod * 1.7 && w[i + 2] < mod * 1.7 && (i + 3 >= w.length - 1 || w[i + 3] >= mod * 4)) {
      if (!comprimentos.includes(txt.length)) return null;
      return { texto: txt, formato: 'ITF', erro: soma / (txt.length / 2) };
    }
    if (i + 10 > w.length) return null;
    const bar = digitoItf([w[i], w[i + 2], w[i + 4], w[i + 6], w[i + 8]]); const esp = digitoItf([w[i + 1], w[i + 3], w[i + 5], w[i + 7], w[i + 9]]);
    if (!bar || !esp) return null;
    txt += bar.d + '' + esp.d; soma += bar.razao + esp.razao; i += 10;
  }
  return null;
}

// ---- 5) procura em uma lista de corridas (um sentido) ----
function procurar(r, opts = {}) {
  const w = r.w; const escuraPrimeiro = r.escuraPrimeiro;
  let melhor = null;
  for (let s = 0; s < w.length - 10; s++) {
    const ehBarra = ((s % 2 === 0) === escuraPrimeiro); if (!ehBarra) continue;
    if (s < 1) continue;   // precisa de uma zona de silêncio (espaço) antes
    if (opts.itf) {
      const mi = (w[s] + w[s + 1] + w[s + 2] + w[s + 3]) / 4;
      if (w[s - 1] >= mi * 4) { const it = lerItf(w, s, opts.itfComprimentos || [44]); if (it && (!melhor || it.erro < melhor.erro)) melhor = it; }
    }
    if (!opts.soItf) {
      const m3 = (w[s] + w[s + 1] + w[s + 2]) / 3;
      if (w[s - 1] >= m3 * 3.2) {   // zona de silêncio larga antes da guarda inicial
        const a = lerEan(w, s, 6) || lerEan(w, s, 4);
        if (a && (!melhor || a.erro < melhor.erro)) melhor = a;
      }
      const m11 = (w[s] + w[s + 1] + w[s + 2] + w[s + 3] + w[s + 4] + w[s + 5]) / 11;
      if (w[s - 1] >= m11 * 3.2) { const c = lerCode128(w, s); if (c && (!melhor || c.erro < melhor.erro)) melhor = c; }
    }
    if (melhor) return melhor;
  }
  return melhor;
}
// Lê um sinal 1D: 2 modos de limiar (nítido / granulado) e os dois sentidos (código de cabeça para baixo também lê).
export function lerSinal(sig, opts = {}) {
  for (const modo of [0, 1]) {
    const r = corridas(sig, modo); if (!r) continue;
    const a = procurar(r, opts); if (a) return a;
    const inv = { w: r.w.slice().reverse(), escuraPrimeiro: (r.w.length - 1) % 2 === 1 };
    const b = procurar(inv, opts); if (b) return b;
  }
  return null;
}

// ---- 6) imagem inteira: várias retas, posições e inclinações ----
// gray: Uint8Array/Uint8ClampedArray de largura*altura (luminosidade 0..255).
export const ANGULOS = [0, 8, -8, 90, 16, -16, 98, 82, 24, -24, 106, 74];
export function lerImagemCinza(gray, w, h, { angulos = ANGULOS, linhas = 17, tentarTudo = true, itf = false, soItf = false, itfComprimentos } = {}) {
  const opcoes = { itf: itf || soItf, soItf, itfComprimentos };
  const cx = w / 2, cy = h / 2, diag = Math.hypot(w, h); const votos = new Map();
  for (const ang of angulos) {
    const rad = ang * Math.PI / 180, dx = Math.cos(rad), dy = Math.sin(rad), nx = -dy, ny = dx;
    const vertical = Math.abs(dy) > Math.abs(dx); const dim = vertical ? w : h;   // lado perpendicular às retas
    const passo = Math.max(2, (dim * 0.8) / (linhas - 1));
    // começa pelo meio e abre para os lados (o código costuma estar no centro da tela)
    for (let k = 0; k < linhas; k++) {
      const off = ((k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2)) * passo;
      const px = cx + nx * off, py = cy + ny * off;
      // ponto inicial: anda para trás até sair da imagem
      const meio = diag / 2; const x0 = px - dx * meio, y0 = py - dy * meio;
      const sig = amostrar(gray, w, h, x0, y0, dx, dy, Math.ceil(diag));
      if (sig.length < 60) continue;
      const a = lerSinal(sig, opcoes);
      if (a) { const k = a.formato + ':' + a.texto; const v = votos.get(k) || { ...a, n: 0 }; v.n++; if (a.erro < v.erro) v.erro = a.erro; votos.set(k, v); if (v.n >= 2) return { ...v, confianca: 'alta' }; }
    }
    if (!tentarTudo) break;
  }
  // nenhuma leitura se repetiu: devolve a mais bem medida, marcada como pouco confiável (quem chama confirma em outro quadro)
  let melhor = null; for (const v of votos.values()) if (!melhor || v.erro < melhor.erro) melhor = v;
  return melhor ? { ...melhor, confianca: 'baixa' } : null;
}
// Converte RGBA (ImageData.data) em cinza.
export function rgbaParaCinza(rgba, w, h) { const g = new Uint8Array(w * h); for (let i = 0, p = 0; i < g.length; i++, p += 4) g[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8; return g; }
export const _interno = { corridas, procurar, lerCode128, simbolo128, lerEan };   // só para testes
