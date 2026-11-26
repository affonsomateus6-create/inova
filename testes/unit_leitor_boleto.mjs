// Teste do leitor do código de barras do BOLETO (ITF 44 dígitos) em src/leitorImagem.js.
// Gera imagens SINTÉTICAS determinísticas (semente fixa) com desfoque, ruído, inclinação, cabeça para baixo e deslocamento e confere:
// (1) NENHUMA leitura errada (toda leitura tem que bater com o boleto desenhado), (2) taxa mínima de acerto por perfil,
// (3) o leitor de produto (sem a opção `itf`) continua ignorando o ITF.
// Limite honesto: são imagens sintéticas. Boleto fotografado de verdade (papel amassado, reflexo, foco) só se confirma no aparelho.
import { lerImagemCinza } from '../src/leitorImagem.js';
import { montarBarrasBanco, montarBarrasConvenio, dataParaFator, analisarBoleto } from '../src/boleto.js';
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
let semente = 20261124; const rnd = () => { semente = (semente * 1664525 + 1013904223) >>> 0; return semente / 4294967296; };
const gauss = () => { let s = 0; for (let i = 0; i < 6; i++) s += rnd(); return (s - 3) / 0.7071; };
const aleat = (n) => Array.from({ length: n }, () => Math.floor(rnd() * 10)).join('');

const PAT = ['00110', '10001', '01001', '11000', '00101', '10100', '01100', '00011', '10010', '01010'];
// Desenha o ITF: início nnnn, pares intercalados, fim w n n. 'larg' = quantos módulos tem o elemento largo.
function bitsItf(dig, larg = 3) {
  const el = []; const E = (bar, largo) => el.push([bar, largo ? larg : 1]);
  E(1, 0); E(0, 0); E(1, 0); E(0, 0);
  for (let i = 0; i < dig.length; i += 2) { const a = PAT[dig[i]], b = PAT[dig[i + 1]]; for (let k = 0; k < 5; k++) { E(1, a[k] === '1'); E(0, b[k] === '1'); } }
  E(1, 1); E(0, 0); E(1, 0);
  return el.map(([bar, n]) => (bar ? '1' : '0').repeat(n)).join('');
}
function renderizar(bits, { W = 1280, H = 720, mod = 2.4, rot = 0, desf = 0, ruido = 0, contraste = 200, altura = 110, deslocar = [0, 0], silencio = 12 }) {
  const larg = (bits.length + 2 * silencio) * mod; const cx = W / 2 + deslocar[0], cy = H / 2 + deslocar[1]; const a = rot * Math.PI / 180, co = Math.cos(a), si = Math.sin(a);
  const claro = 235, escuro = claro - contraste; const img = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let acc = 0;
    for (let sy = 0; sy < 2; sy++) for (let sx = 0; sx < 2; sx++) {
      const px = x + (sx + .5) / 2 - cx, py = y + (sy + .5) / 2 - cy; const u = px * co + py * si, v = -px * si + py * co;
      let val = claro;
      if (Math.abs(v) <= altura / 2 && Math.abs(u) <= larg / 2) { const m = Math.floor((u + larg / 2) / mod) - silencio; if (m >= 0 && m < bits.length && bits[m] === '1') val = escuro; }
      acc += val;
    }
    img[y * W + x] = acc / 4;
  }
  let sai = img;
  if (desf > 0) {
    const r = Math.max(1, Math.round(desf)); const t = new Float32Array(W * H); sai = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let k = -r; k <= r; k++) { const xx = x + k; if (xx >= 0 && xx < W) { s += img[y * W + xx]; n++; } } t[y * W + x] = s / n; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let k = -r; k <= r; k++) { const yy = y + k; if (yy >= 0 && yy < H) { s += t[yy * W + x]; n++; } } sai[y * W + x] = s / n; }
  }
  const g = new Uint8Array(W * H); for (let i = 0; i < g.length; i++) g[i] = Math.max(0, Math.min(255, Math.round(sai[i] + (ruido ? gauss() * ruido : 0))));
  return g;
}
// 8 boletos de banco + 2 de convênio, todos válidos (dígito verificador conferido)
const CODIGOS = [];
for (let i = 0; i < 8; i++) CODIGOS.push(montarBarrasBanco({ banco: ['341', '001', '237', '104', '033', '260', '077', '756'][i], fator: dataParaFator('2026-12-' + String(1 + i * 3).padStart(2, '0')), valor: 50 + rnd() * 9000, livre: aleat(25) }));
for (let i = 0; i < 2; i++) CODIGOS.push(montarBarrasConvenio({ segmento: ['3', '2'][i], tipoValor: ['6', '8'][i], valor: 20 + rnd() * 500, resto: aleat(30) }));
check(CODIGOS.every((c) => c.length === 44 && analisarBoleto(c, { ref: '2026-11-24' }).ok), 'os 10 boletos de teste são válidos e têm 44 dígitos');

const PERFIS = {
  limpo: { opts: { mod: 2.4 }, minimo: 1 },
  largo2_5: { opts: { mod: 2.4 }, larg: 2.5, minimo: 0.9 },
  ruido: { opts: { mod: 2.6, ruido: 12 }, minimo: 0.9 },
  inclinado: { opts: { mod: 2.6, rot: 7 }, minimo: 0.8 },
  inclinadoNeg: { opts: { mod: 2.6, rot: -10 }, minimo: 0.8 },
  cabecaBaixo: { opts: { mod: 2.4, rot: 180 }, minimo: 1 },
  borrado: { opts: { mod: 3, desf: 1 }, minimo: 0.8 },
  baixoContraste: { opts: { mod: 2.8, contraste: 100, ruido: 5 }, minimo: 0.8 },
  deslocado: { opts: { mod: 2.4, deslocar: [70, -60] }, minimo: 0.9 },
};
let erradas = 0; let pior = 0;
for (const [nome, { opts, minimo, larg }] of Object.entries(PERFIS)) {
  let acertos = 0; const lista = [];
  for (const c of CODIGOS) {
    const g = renderizar(bitsItf(c, larg || 3), opts); const t1 = Date.now(); const r = lerImagemCinza(g, 1280, 720, { soItf: true }); pior = Math.max(pior, Date.now() - t1);
    if (!r) { lista.push(c.slice(0, 8) + ':nada'); continue; }
    if (r.texto === c) acertos++; else { erradas++; lista.push(c.slice(0, 8) + ':LIDO ' + r.texto); }
  }
  check(acertos / CODIGOS.length >= minimo, `${nome}: ${acertos}/${CODIGOS.length} lidos (mínimo ${Math.round(minimo * 100)}%)`, lista.join(' | '));
}
check(erradas === 0, 'nenhuma leitura errada em todos os perfis', 'erradas=' + erradas);
check(pior < 4000, `tempo da pior leitura: ${pior} ms (limite 4000 ms nesta máquina)`);

// Sem a opção `itf`, o leitor de produto não devolve nada para um boleto (não confunde com produto)
const gB = renderizar(bitsItf(CODIGOS[0]), { mod: 2.4 });
check(lerImagemCinza(gB, 1280, 720) === null, 'leitor de produto (sem itf) ignora o código do boleto');
// Imagem sem código e ruído puro: nada lido
const vazio = new Uint8Array(1280 * 720).fill(235); check(lerImagemCinza(vazio, 1280, 720, { soItf: true }) === null, 'imagem em branco: nada lido');
const lixo = new Uint8Array(1280 * 720); for (let i = 0; i < lixo.length; i++) lixo[i] = Math.floor(rnd() * 256); check(lerImagemCinza(lixo, 1280, 720, { soItf: true }) === null, 'ruído puro: nada lido');
// ITF de outro tamanho (14 dígitos) não vira "boleto"
const gC = renderizar(bitsItf('12345678901231'), { mod: 3 }); check(lerImagemCinza(gC, 1280, 720, { soItf: true }) === null, 'ITF de 14 dígitos (caixa de produto) não é aceito como boleto');
// Tamanho aceito configurável
const rC = lerImagemCinza(gC, 1280, 720, { soItf: true, itfComprimentos: [14] }); check(rC && rC.texto === '12345678901231', 'itfComprimentos permite outros tamanhos quando pedido', JSON.stringify(rC));
console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
