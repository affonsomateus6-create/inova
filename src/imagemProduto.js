// =====================================================================================================================
// IMAGEM DO PRODUTO COM FUNDO BRANCO.
//
// O que o aplicativo FAZ (e o que NÃO faz — dito com clareza para ninguém esperar mágica):
//   1) FOTO -> FUNDO BRANCO: tira o fundo liso/uniforme da foto (parede, mesa, balcão, papel), centraliza o produto e entrega uma imagem
//      QUADRADA em fundo branco, pronta para identificar o produto na lista. Funciona bem com fundo de uma cor só e produto de cor diferente.
//      Com fundo bagunçado (prateleira cheia, estampa) o aplicativo percebe que não conseguiu separar e MANTÉM a foto inteira, só ajeitada
//      em quadrado branco — nunca entrega um recorte estragado calado.
//   2) SEM FOTO -> IMAGEM ILUSTRADA: desenho simples (garrafa, lata, caixa, pacote, frasco, tubo ou pote) em fundo branco, com marca,
//      nome e tamanho. NÃO é uma foto do produto nem uma imagem gerada por inteligência artificial: serve só para reconhecer o item rápido.
// Parte pura (pixels e SVG, testada em testes/unit_imagem_produto.mjs) + parte que usa o navegador (canvas), no fim do arquivo.
// =====================================================================================================================

export const FORCAS = { suave: 28, medio: 48, forte: 78 };   // tolerância de cor (distância no RGB) para considerar "ainda é fundo"

const dist = (r1, g1, b1, r2, g2, b2) => Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
const mediana = (a) => { const o = Array.from(a).sort((x, y) => x - y); return o[o.length >> 1]; };

// Cor do fundo = mediana da moldura de 3 px da imagem. `uniforme` = fração da moldura parecida com essa cor (fundo liso => perto de 1).
export function estimarFundo(rgba, w, h) {
  const R = [], G = [], B = []; const e = Math.max(1, Math.min(3, (Math.min(w, h) / 4) | 0));
  const pega = (x, y) => { const i = (y * w + x) * 4; R.push(rgba[i]); G.push(rgba[i + 1]); B.push(rgba[i + 2]); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < e || y < e || x >= w - e || y >= h - e) pega(x, y);
  const cor = [mediana(R), mediana(G), mediana(B)]; let perto = 0;
  for (let i = 0; i < R.length; i++) if (dist(R[i], G[i], B[i], cor[0], cor[1], cor[2]) <= 40) perto++;
  return { cor, uniforme: R.length ? perto / R.length : 0 };
}

// Marca o fundo: a partir da moldura, espalha por todos os pixels vizinhos parecidos com a cor do fundo (preenchimento por inundação).
// Devolve { fundo: Uint8Array (1 = fundo), frente: fração do que sobrou, caixa: {x0,y0,x1,y1} do produto }.
export function marcarFundo(rgba, w, h, cor, tol) {
  const fundo = new Uint8Array(w * h); const fila = new Int32Array(w * h); let ini = 0, fim = 0;
  const parece = (p) => { const i = p * 4; return dist(rgba[i], rgba[i + 1], rgba[i + 2], cor[0], cor[1], cor[2]) <= tol; };
  const empurra = (p) => { if (!fundo[p] && parece(p)) { fundo[p] = 1; fila[fim++] = p; } };
  for (let x = 0; x < w; x++) { empurra(x); empurra((h - 1) * w + x); } for (let y = 0; y < h; y++) { empurra(y * w); empurra(y * w + w - 1); }
  while (ini < fim) { const p = fila[ini++]; const x = p % w, y = (p / w) | 0; if (x > 0) empurra(p - 1); if (x < w - 1) empurra(p + 1); if (y > 0) empurra(p - w); if (y < h - 1) empurra(p + w); }
  // limpa "farelo": pedaços pequenos que sobraram (poeira, reflexo) viram fundo; só o maior bloco (e blocos grandes) fica como produto
  const comp = new Int32Array(w * h).fill(-1); const tamanhos = []; const pilha = new Int32Array(w * h);
  for (let s = 0; s < w * h; s++) {
    if (fundo[s] || comp[s] >= 0) continue; const id = tamanhos.length; let topo = 0, n = 0; pilha[topo++] = s; comp[s] = id;
    while (topo) { const p = pilha[--topo]; n++; const x = p % w, y = (p / w) | 0; for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) if (q >= 0 && !fundo[q] && comp[q] < 0) { comp[q] = id; pilha[topo++] = q; } }
    tamanhos.push(n);
  }
  const maior = tamanhos.length ? Math.max(...tamanhos) : 0; const minimo = Math.max(maior * 0.12, w * h * 0.002);
  let x0 = w, y0 = h, x1 = -1, y1 = -1, frente = 0;
  for (let p = 0; p < w * h; p++) {
    if (!fundo[p] && tamanhos[comp[p]] < minimo) fundo[p] = 1;
    if (!fundo[p]) { frente++; const x = p % w, y = (p / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  return { fundo, frente: frente / (w * h), caixa: frente ? { x0, y0, x1, y1 } : null };
}

// Pinta o fundo de branco; a borda do produto (1 px) é suavizada para não ficar serrilhada nem com "halo" da cor antiga.
export function pintarBranco(rgba, w, h, fundo) {
  const out = new Uint8ClampedArray(rgba.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x, i = p * 4;
    if (fundo[p]) { out[i] = out[i + 1] = out[i + 2] = 255; out[i + 3] = 255; continue; }
    const borda = (x > 0 && fundo[p - 1]) || (x < w - 1 && fundo[p + 1]) || (y > 0 && fundo[p - w]) || (y < h - 1 && fundo[p + w]);
    const a = borda ? 0.55 : 1; out[i] = rgba[i] * a + 255 * (1 - a); out[i + 1] = rgba[i + 1] * a + 255 * (1 - a); out[i + 2] = rgba[i + 2] * a + 255 * (1 - a); out[i + 3] = 255;
  }
  return out;
}

// Decide o que fazer com uma foto (em pixels). Devolve { modo, caixa, rgba, ... }:
//   modo 'recortada' — fundo removido (rgba já com fundo branco; caixa = onde está o produto, para centralizar)
//   modo 'ajustada'  — não deu para separar: foto inteira (caixa = imagem toda), só vai para o quadrado branco
// motivo (quando 'ajustada'): 'fundo_complexo' | 'nada_removido' | 'produto_sumiu' | 'imagem_pequena'
export function recortarFundo(rgba, w, h, { forca = 'medio' } = {}) {
  const inteira = { x0: 0, y0: 0, x1: w - 1, y1: h - 1 };
  if (w < 16 || h < 16) return { modo: 'ajustada', motivo: 'imagem_pequena', caixa: inteira, rgba, frente: 1 };
  const tol = FORCAS[forca] || FORCAS.medio; const f = estimarFundo(rgba, w, h);
  if (f.uniforme < 0.7) return { modo: 'ajustada', motivo: 'fundo_complexo', caixa: inteira, rgba, frente: 1, uniforme: f.uniforme };
  const m = marcarFundo(rgba, w, h, f.cor, tol);
  if (m.frente > 0.97) return { modo: 'ajustada', motivo: 'nada_removido', caixa: inteira, rgba, frente: m.frente, uniforme: f.uniforme };
  if (m.frente < 0.02 || !m.caixa) return { modo: 'ajustada', motivo: 'produto_sumiu', caixa: inteira, rgba, frente: m.frente, uniforme: f.uniforme };
  return { modo: 'recortada', caixa: m.caixa, rgba: pintarBranco(rgba, w, h, m.fundo), frente: m.frente, uniforme: f.uniforme, fundoCor: f.cor };
}

// Onde colocar a imagem (largura x altura) dentro do quadrado `tam`, com margem em volta, mantendo a proporção.
export function encaixarNoQuadrado(cw, ch, tam, margem = 0.07) {
  cw = Math.max(1, cw); ch = Math.max(1, ch);
  const area = tam * (1 - 2 * margem); const esc = Math.min(area / cw, area / ch); const w = Math.max(1, Math.round(cw * esc)), h = Math.max(1, Math.round(ch * esc));
  return { w, h, x: Math.round((tam - w) / 2), y: Math.round((tam - h) / 2), esc };
}

// ---------------------------------------------------------------- imagem ilustrada (sem foto)
const semAcento = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const REGRAS = [
  ['lata', /\b(lata|latinha|atum|sardinha|milho|ervilha|extrato|energetico|redbull|monster)\b/],
  ['frasco', /\b(detergente|desinfetante|sabao liquido|agua sanitaria|amaciante|alcool|multiuso|limpador|limpa|shampoo|condicionador|sabonete liquido|lava|veja|ype|omo)\b/],
  ['tubo', /\b(pasta de dente|creme dental|pomada|protetor solar|gel|hidratante|bisnaga|colgate)\b/],
  ['pote', /\b(iogurte|margarina|requeijao|sorvete|pote|doce de leite|geleia|manteiga|creme de leite|cream cheese)\b/],
  ['garrafa', /\b(refrigerante|refri|suco|agua|cerveja|vinho|guarana|coca|pepsi|fanta|sprite|bebida|garrafa|vodka|cachaca|whisky|whiskey|gin|licor|cha gelado|isotonico|leite|oleo|azeite|vinagre|ketchup|catchup|maionese)\b/],
  ['pacote', /\b(arroz|feijao|acucar|farinha|cafe|sal|salgadinho|pao|macarrao|bala|pacote|racao|batata|amendoim|fuba|aveia|granola|tempero|sache|fralda|papel higienico|algodao)\b/],
  ['caixa', /\b(biscoito|bolacha|cereal|chocolate|bombom|caixa|remedio|bolo|gelatina|cha|fosforo|sabonete|sabao em po|barra)\b/],
];
export function tipoVisual(p) {
  const t = semAcento([p.nome, p.subcategoria, p.categoria].join(' '));
  for (const [tipo, re] of REGRAS) if (re.test(t)) return tipo; return 'caixa';
}
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
// Extrai "2 L", "350 ml", "1 kg" do nome.
export function tamanhoDoNome(nome) {
  const m = /(\d+(?:[.,]\d+)?)\s?(ml|lt|l|kg|g|un|und)\b/i.exec(String(nome || '')); if (!m) return '';
  const u = m[2].toLowerCase(); return `${m[1].replace('.', ',')} ${u === 'l' || u === 'lt' ? 'L' : u === 'und' ? 'un' : u}`;
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// quebra o nome em até 2 linhas de ~16 letras (a 2ª termina em "…" se não couber)
export function quebrarNome(nome, max = 16) {
  const pal = String(nome || '').trim().split(/\s+/).filter(Boolean); const linhas = [''];
  for (const w of pal) { const l = linhas[linhas.length - 1]; if (!l) linhas[linhas.length - 1] = w.slice(0, max); else if ((l + ' ' + w).length <= max) linhas[linhas.length - 1] = l + ' ' + w; else if (linhas.length < 2) linhas.push(w.slice(0, max)); else { linhas[1] = linhas[1].slice(0, max - 1).replace(/\s+$/, '') + '…'; break; } }
  return linhas.filter(Boolean);
}
const FORMAS = {   // desenhos simples centrados em (240, 190); cor = corpo, claro = brilho, escuro = detalhe
  garrafa: (c) => `<rect x="214" y="70" width="52" height="40" rx="8" fill="${c.escuro}"/><rect x="200" y="104" width="80" height="170" rx="30" fill="${c.corpo}"/><rect x="200" y="150" width="80" height="70" fill="${c.rotulo}"/><rect x="212" y="116" width="10" height="140" rx="5" fill="${c.claro}" opacity=".55"/>`,
  lata: (c) => `<rect x="190" y="82" width="100" height="190" rx="14" fill="${c.corpo}"/><rect x="190" y="82" width="100" height="22" rx="10" fill="${c.escuro}"/><rect x="190" y="250" width="100" height="22" rx="10" fill="${c.escuro}"/><rect x="190" y="140" width="100" height="70" fill="${c.rotulo}"/><rect x="202" y="108" width="9" height="140" rx="4" fill="${c.claro}" opacity=".5"/>`,
  caixa: (c) => `<rect x="160" y="96" width="160" height="176" rx="10" fill="${c.corpo}"/><rect x="160" y="96" width="160" height="30" rx="10" fill="${c.escuro}"/><rect x="178" y="150" width="124" height="70" rx="8" fill="${c.rotulo}"/><rect x="172" y="132" width="9" height="130" rx="4" fill="${c.claro}" opacity=".45"/>`,
  pacote: (c) => `<path d="M170 100 Q240 80 310 100 L322 268 Q240 286 158 268 Z" fill="${c.corpo}"/><path d="M170 100 Q240 80 310 100 L308 122 Q240 106 172 122 Z" fill="${c.escuro}"/><ellipse cx="240" cy="200" rx="52" ry="40" fill="${c.rotulo}"/><path d="M182 126 L176 262" stroke="${c.claro}" stroke-width="9" stroke-linecap="round" opacity=".45"/>`,
  frasco: (c) => `<rect x="222" y="62" width="40" height="26" rx="6" fill="${c.escuro}"/><path d="M262 70 L300 74 L300 84 L262 84 Z" fill="${c.escuro}"/><rect x="204" y="86" width="76" height="26" rx="8" fill="${c.corpo}"/><rect x="192" y="108" width="100" height="168" rx="22" fill="${c.corpo}"/><rect x="192" y="156" width="100" height="70" fill="${c.rotulo}"/><rect x="204" y="120" width="10" height="140" rx="5" fill="${c.claro}" opacity=".5"/>`,
  tubo: (c) => `<path d="M186 96 L294 96 L284 250 L196 250 Z" fill="${c.corpo}"/><rect x="186" y="250" width="108" height="16" rx="3" fill="${c.escuro}"/><rect x="214" y="70" width="52" height="30" rx="6" fill="${c.escuro}"/><rect x="198" y="140" width="84" height="62" rx="8" fill="${c.rotulo}"/><path d="M204 108 L200 240" stroke="${c.claro}" stroke-width="9" stroke-linecap="round" opacity=".5"/>`,
  pote: (c) => `<path d="M168 112 L312 112 L296 266 Q240 280 184 266 Z" fill="${c.corpo}"/><rect x="160" y="90" width="160" height="28" rx="10" fill="${c.escuro}"/><rect x="190" y="150" width="100" height="68" rx="8" fill="${c.rotulo}"/><path d="M182 130 L194 250" stroke="${c.claro}" stroke-width="9" stroke-linecap="round" opacity=".5"/>`,
};
// Gera o SVG (480x480, fundo branco) da imagem ilustrada. Mesma entrada = mesmo desenho e mesmas cores.
export function ilustracaoProduto({ nome = '', marca = '', categoria = '', subcategoria = '' } = {}) {
  const tipo = tipoVisual({ nome, categoria, subcategoria }); const h = hash(semAcento(marca || nome || categoria) || 'produto') % 360;
  const cor = { corpo: `hsl(${h} 62% 48%)`, escuro: `hsl(${h} 58% 30%)`, claro: '#ffffff', rotulo: `hsl(${(h + 40) % 360} 85% 94%)` };
  const linhas = quebrarNome(nome || categoria || 'Produto'); const tam = tamanhoDoNome(nome); const m = String(marca || '').trim().slice(0, 22);
  const textoNome = linhas.map((l, i) => `<text x="240" y="${338 + i * 30}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="26" font-weight="700" fill="#222">${esc(l)}</text>`).join('');
  const y2 = 338 + linhas.length * 30;
  const textoMarca = m ? `<text x="240" y="48" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="700" letter-spacing="1" fill="${cor.escuro}">${esc(m.toUpperCase())}</text>` : '';
  const textoTam = tam ? `<text x="240" y="${y2 + 8}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="22" fill="#666">${esc(tam)}</text>` : '';
  const sombra = '<ellipse cx="240" cy="284" rx="96" ry="10" fill="#000" opacity=".08"/>';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480" width="480" height="480"><rect width="480" height="480" fill="#ffffff"/>${textoMarca}${sombra}${FORMAS[tipo](cor)}${textoNome}${textoTam}</svg>`;
}

// ---------------------------------------------------------------- navegador (canvas)
const carregar = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('imagem')); i.src = src; });
function quadrado(origem, caixa, tam, qualidade, rgbaPronto) {
  const c = document.createElement('canvas'); c.width = c.height = tam; const ctx = c.getContext('2d'); ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, tam, tam);
  const cw = caixa.x1 - caixa.x0 + 1, ch = caixa.y1 - caixa.y0 + 1; const e = encaixarNoQuadrado(cw, ch, tam); ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(origem, caixa.x0, caixa.y0, cw, ch, e.x, e.y, e.w, e.h); return c.toDataURL('image/jpeg', qualidade);
}
// dataUrl (foto) -> { foto: dataURL JPEG quadrado 480x480 em fundo branco, modo, motivo }.
//   modo: 'fundo' (tenta tirar o fundo) | 'original' (só quadrado branco, sem recortar) — a 'ilustrada' é outra função.
export async function prepararFoto(dataUrl, { modo = 'fundo', forca = 'medio', tamanho = 480, qualidade = 0.82 } = {}) {
  const img = await carregar(dataUrl); const trabalho = 360; const esc1 = Math.min(1, trabalho / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * esc1)), h = Math.max(1, Math.round(img.height * esc1));
  const c = document.createElement('canvas'); c.width = w; c.height = h; const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
  if (modo === 'original') return { foto: quadrado(c, { x0: 0, y0: 0, x1: w - 1, y1: h - 1 }, tamanho, qualidade), modo: 'ajustada', motivo: 'original' };
  const d = ctx.getImageData(0, 0, w, h); const r = recortarFundo(d.data, w, h, { forca });
  if (r.modo === 'recortada') { ctx.putImageData(new ImageData(r.rgba, w, h), 0, 0); }
  return { foto: quadrado(c, r.caixa, tamanho, qualidade), modo: r.modo, motivo: r.motivo || '', frente: r.frente };
}
// produto -> dataURL JPEG da imagem ilustrada em fundo branco.
export async function ilustracaoParaFoto(p, { tamanho = 480, qualidade = 0.85 } = {}) {
  const svg = ilustracaoProduto(p); const img = await carregar('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
  const c = document.createElement('canvas'); c.width = c.height = tamanho; const ctx = c.getContext('2d'); ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, tamanho, tamanho); ctx.drawImage(img, 0, 0, tamanho, tamanho);
  return c.toDataURL('image/jpeg', qualidade);
}
