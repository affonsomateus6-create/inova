// LÓGICA PURA da "Foto profissional" (sem rede, sem banco): roda igual na Edge Function (Deno) e nos testes (Node).
// A pessoa manda UMA foto do produto (ex.: camiseta em cima da cama); o modelo de imagem devolve o produto isolado, em fundo branco.
// Segurança: o app NUNCA manda texto livre (prompt) — só a imagem, o "modo" (roupa/objeto) e um número de variação. Isso impede usar a função
// como gerador de imagens genérico. O limite diário por plano é conferido no servidor (reserva atômica no banco).

export const MODELO_PADRAO = 'gemini-3.1-flash-image';          // pode ser trocado pelo secret FOTO_IA_MODELO (nome do modelo muda com o tempo)
export const LIMITE_DIARIO = { inicial: 5, medio: 15, avancado: 40 };   // fotos por 24 h; plano desconhecido/teste = Inicial
export const TAMANHO_MAX_BYTES = 1_500_000;                      // imagem de entrada (o app já manda ~720 px, bem menor que isso)
export const MODOS = ['roupa', 'objeto'];

export const limiteDoPlano = (plano) => { const k = String(plano || '').toLowerCase(); return Object.prototype.hasOwnProperty.call(LIMITE_DIARIO, k) ? LIMITE_DIARIO[k] : LIMITE_DIARIO.inicial; };

const MIME_OK = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
// Aceita só data URL de imagem (jpeg/png/webp) e confere os primeiros bytes ("assinatura" do arquivo) — não confia no que o app diz ser.
export function validarImagem(dataUrl) {
  if (typeof dataUrl !== 'string' || dataUrl.length > TAMANHO_MAX_BYTES * 1.4) return { ok: false, erro: 'imagem_invalida' };
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!m) return { ok: false, erro: 'imagem_invalida' };
  const b64 = m[2]; if (b64.length < 64 || b64.length % 4 !== 0) return { ok: false, erro: 'imagem_invalida' };
  const bytes = Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
  if (bytes > TAMANHO_MAX_BYTES) return { ok: false, erro: 'imagem_grande' };
  let ini; try { ini = atob(b64.slice(0, 24)); } catch { return { ok: false, erro: 'imagem_invalida' }; }
  const b = [...ini].map((c) => c.charCodeAt(0));
  const jpeg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const png = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  const webp = b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50;
  const real = jpeg ? 'jpeg' : png ? 'png' : webp ? 'webp' : null;
  if (!real || real !== m[1]) return { ok: false, erro: 'imagem_invalida' };
  return { ok: true, mime: MIME_OK[real], base64: b64, bytes };
}

// Valida o pedido inteiro vindo do app: { imagem, modo, variacao }.
export function validarPedido(p) {
  if (!p || typeof p !== 'object') return { ok: false, erro: 'pedido' };
  const img = validarImagem(p.imagem); if (!img.ok) return img;
  const modo = MODOS.includes(p.modo) ? p.modo : 'objeto';
  const variacao = Number.isInteger(p.variacao) && p.variacao >= 0 && p.variacao <= 9 ? p.variacao : 0;
  return { ok: true, imagem: img, modo, variacao };
}

const BASE = 'Edit this photo for an online store product catalog. Find the main product that is being sold and ignore everything else (bed, floor, table, hands, people, clutter). '
  + 'Keep the product exactly as it is: same shape, proportions, colors, fabric, print, logo and details. Do not redesign it and do not invent or change any text. '
  + 'Show only that product, centered with comfortable white margin, on a pure white (#FFFFFF) seamless background, with soft even studio lighting and a very light soft shadow. '
  + 'Square image. No text, no watermark, no border, no extra objects.';
const ROUPA = ' The product is a garment: show it neatly hanging on a plain simple hanger, as if photographed on a rail, fully smoothed out with no wrinkles or folds from lying down, front view, symmetrical.';
const OBJETO = ' Show the product upright or laid out naturally, front view, the way professional e-commerce photos show it. Do not add a hanger.';
const VARIACOES = ['', ' Use a slightly closer framing.', ' Use a slightly wider framing.', ' Use a slightly softer lighting.', ' Use a slightly brighter lighting.'];
export const montarPrompt = ({ modo, variacao = 0 }) => BASE + (modo === 'roupa' ? ROUPA : OBJETO) + VARIACOES[variacao % VARIACOES.length];

// Corpo da chamada ao modelo (Gemini generateContent): instrução + a foto.
export const montarCorpoModelo = ({ prompt, mime, base64 }) => ({
  contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mime, data: base64 } }] }],
  generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
});

// Pega a imagem da resposta (a API devolve inlineData em camelCase; aceita snake_case também). Sem imagem (bloqueio de segurança etc.) => null.
export function extrairImagem(resp) {
  const partes = resp && resp.candidates && resp.candidates[0] && resp.candidates[0].content && resp.candidates[0].content.parts;
  if (!Array.isArray(partes)) return null;
  for (const p of partes) {
    const d = p && (p.inlineData || p.inline_data); const mime = d && (d.mimeType || d.mime_type); const dados = d && d.data;
    if (typeof dados === 'string' && dados.length > 100 && /^[A-Za-z0-9+/=\r\n]+$/.test(dados) && /^image\/(png|jpeg|webp)$/.test(String(mime))) return { mime, base64: dados.replace(/[\r\n]/g, '') };
  }
  return null;
}
