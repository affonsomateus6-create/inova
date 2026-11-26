// Teste do decodificador de código de barras por imagem (src/leitorImagem.js), usado pela câmera quando o navegador não tem leitor nativo.
// Gera, em Node, imagens sintéticas determinísticas (semente fixa) de EAN-13, EAN-8, UPC-A e Code 128 desenhadas pelo próprio app (src/codigoBarras.js),
// com desfoque, ruído, inclinação, cabeça para baixo e baixo contraste, e confere: (1) NENHUMA leitura errada, (2) taxa mínima de acerto por perfil.
// Limite honesto: são imagens SINTÉTICAS. Câmera real de celular (foco, reflexo, embalagem curva) só se confirma no aparelho.
import { lerImagemCinza } from '../src/leitorImagem.js';
import { desenharCodigo } from '../src/codigoBarras.js';
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
let semente = 20261117; const rnd = () => { semente = (semente * 1664525 + 1013904223) >>> 0; return semente / 4294967296; };
const gauss = () => { let s = 0; for (let i = 0; i < 6; i++) s += rnd(); return (s - 3) / 0.7071; };
const dvEan = (d12) => { let s = 0; for (let i = 0; i < 12; i++) s += Number(d12[i]) * (i % 2 ? 3 : 1); return String((10 - (s % 10)) % 10); };
const dvEan8 = (d7) => { let s = 0; for (let i = 0; i < 7; i++) s += Number(d7[i]) * (i % 2 ? 1 : 3); return String((10 - (s % 10)) % 10); };
const aleat = (n) => Array.from({ length: n }, () => Math.floor(rnd() * 10)).join('');
const CODIGOS = [];
for (let i = 0; i < 12; i++) { const b = '789' + aleat(9); CODIGOS.push(b + dvEan(b)); }
for (let i = 0; i < 6; i++) { const b = aleat(7); CODIGOS.push(b + dvEan8(b)); }
for (let i = 0; i < 3; i++) { const b = aleat(11); CODIGOS.push(b + dvEan('0' + b).slice(0)); }   // UPC-A de 12 dígitos (EAN-13 com 0 na frente)
for (let i = 0; i < 6; i++) CODIGOS.push('INV' + aleat(8));
function bitsDe(c) { const d = desenharCodigo(c); return d ? { bits: d.bits, silencio: d.silencio, texto: d.texto, tipo: d.tipo } : null; }
// Renderiza o código numa imagem cinza W×H. mod = pixels por módulo; rot = graus; desf = raio do desfoque; ruido = desvio do ruído; contraste = diferença claro/escuro.
function renderizar(c, { bitsForcados = null, W = 640, H = 480, mod = 2.8, rot = 0, desf = 0, ruido = 0, contraste = 200, altura = 150, deslocar = [0, 0] }) {
  const d = bitsForcados ? { bits: bitsForcados, silencio: 9 } : bitsDe(c); const bits = d.bits; const larg = (bits.length + 2 * d.silencio) * mod; const cx = W / 2 + deslocar[0], cy = H / 2 + deslocar[1]; const a = rot * Math.PI / 180, co = Math.cos(a), si = Math.sin(a);
  const claro = 235, escuro = claro - contraste; const img = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let acc = 0;
    for (let sy = 0; sy < 2; sy++) for (let sx = 0; sx < 2; sx++) {
      const px = x + (sx + .5) / 2 - cx, py = y + (sy + .5) / 2 - cy; const u = px * co + py * si, v = -px * si + py * co;   // coordenadas no sistema do código
      let val = claro;
      if (Math.abs(v) <= altura / 2 && Math.abs(u) <= larg / 2) { const m = Math.floor((u + larg / 2) / mod) - d.silencio; if (m >= 0 && m < bits.length && bits[m] === '1') val = escuro; }
      acc += val;
    }
    img[y * W + x] = acc / 4;
  }
  let sai = img;
  if (desf > 0) {   // desfoque horizontal + vertical (caixa)
    const r = Math.max(1, Math.round(desf)); const t = new Float32Array(W * H); sai = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let k = -r; k <= r; k++) { const xx = x + k; if (xx >= 0 && xx < W) { s += img[y * W + xx]; n++; } } t[y * W + x] = s / n; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let k = -r; k <= r; k++) { const yy = y + k; if (yy >= 0 && yy < H) { s += t[yy * W + x]; n++; } } sai[y * W + x] = s / n; }
  }
  const g = new Uint8Array(W * H); for (let i = 0; i < g.length; i++) g[i] = Math.max(0, Math.min(255, Math.round(sai[i] + (ruido ? gauss() * ruido : 0))));
  return g;
}
const norm = (t) => (t || '').replace(/^0(?=\d{12}$)/, '');   // UPC-A volta como EAN-13 com 0 na frente
const PERFIS = {
  limpo: { opts: { mod: 2.8 }, minimo: 0.95 },
  ruido: { opts: { mod: 2.8, ruido: 14 }, minimo: 0.9 },
  inclinado: { opts: { mod: 2.6, rot: 9 }, minimo: 0.9 },
  inclinadoNeg: { opts: { mod: 2.6, rot: -12 }, minimo: 0.85 },
  cabecaBaixo: { opts: { mod: 2.8, rot: 180 }, minimo: 0.95 },
  borrado: { opts: { mod: 3.2, desf: 1 }, minimo: 0.8 },
  baixoContraste: { opts: { mod: 3, contraste: 90, ruido: 6 }, minimo: 0.85 },
  deslocado: { opts: { mod: 2.8, deslocar: [60, -50] }, minimo: 0.9 },
};
let erradas = 0; const t0 = Date.now(); let pior = 0;
for (const [nome, { opts, minimo }] of Object.entries(PERFIS)) {
  let acertos = 0; const lista = [];
  for (const c of CODIGOS) {
    const g = renderizar(c, opts); const t1 = Date.now(); const r = lerImagemCinza(g, 640, 480); pior = Math.max(pior, Date.now() - t1);
    if (!r) { lista.push(c + ':nada'); continue; }
    if (norm(r.texto) === norm(c) || r.texto === c || r.texto === '0' + c) acertos++; else { erradas++; lista.push(c + ':LIDO ' + r.texto); }
  }
  const taxa = acertos / CODIGOS.length; check(taxa >= minimo, `perfil "${nome}": ${acertos}/${CODIGOS.length} lidos (mínimo ${Math.round(minimo * 100)}%)`, lista.slice(0, 5).join(' | '));
}
check(erradas === 0, 'NENHUMA leitura errada em todos os perfis (um código lido errado seria somado ao produto errado)', String(erradas));
// imagem sem código: ruído puro, tela lisa e listras que não são código não podem devolver nada
const ruidoPuro = new Uint8Array(640 * 480); for (let i = 0; i < ruidoPuro.length; i++) ruidoPuro[i] = Math.floor(rnd() * 256);
check(lerImagemCinza(ruidoPuro, 640, 480) === null, 'ruído puro: não "lê" código nenhum');
check(lerImagemCinza(new Uint8Array(640 * 480).fill(200), 640, 480) === null, 'imagem lisa: não lê nada');
const listras = new Uint8Array(640 * 480); for (let y = 0; y < 480; y++) for (let x = 0; x < 640; x++) listras[y * 640 + x] = (Math.floor(x / 7) % 2) ? 30 : 220;
const rl = lerImagemCinza(listras, 640, 480); check(rl === null || rl.confianca === 'baixa', 'listras regulares que não são código: nada com confiança alta', JSON.stringify(rl));
// EAN-13 desenhado com dígito verificador ERRADO (como uma leitura estragada): o decodificador recusa, não devolve um código inválido
const { createRequire } = await import('node:module'); const ponte = createRequire(import.meta.url)('./codigoBarrasNode.cjs');
const falso = '7894900011518'; const gf = renderizar(falso, { mod: 3, bitsForcados: ponte.bitsEan13(falso) }); const rf = lerImagemCinza(gf, 640, 480); check(rf === null || rf.texto !== falso, 'EAN-13 com dígito verificador errado é recusado (não vira leitura válida)', JSON.stringify(rf));
// o desenho usado nos testes é o mesmo do app (a ponte CommonJS do e2e confere com ele)
check(CODIGOS.slice(0, 12).every(c => ponte.bitsEan13(c) === bitsDe(c).bits), 'a ponte codigoBarrasNode.cjs gera os mesmos bits que src/codigoBarras.js');
console.log(`tempo total ${Date.now() - t0} ms, pior imagem ${pior} ms`);
console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
