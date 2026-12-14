// LÓGICA PURA da "Foto profissional" (sem rede, sem banco): roda igual na Edge Function (Deno) e nos testes (Node).
// A pessoa manda UMA foto do produto (ex.: camiseta em cima da cama); o modelo de imagem devolve o produto isolado, em fundo branco.
// Segurança: o app NUNCA manda texto livre (prompt) — só a imagem, o id do "estilo" (lista fixa ESTILOS) e um número de variação. Isso impede usar a função
// como gerador de imagens genérico. O limite diário por plano é conferido no servidor (reserva atômica no banco).

export const MODELO_PADRAO = 'gemini-3.1-flash-image';          // pode ser trocado pelo secret FOTO_IA_MODELO (nome do modelo muda com o tempo)
export const LIMITE_DIARIO = { inicial: 5, medio: 15, avancado: 40 };   // fotos por 24 h; plano desconhecido/teste = Inicial
export const TAMANHO_MAX_BYTES = 1_500_000;                      // imagem de entrada (o app já manda ~720 px, bem menor que isso)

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

// ESTILOS de fundo/cena que a pessoa escolhe no app. O app manda só o id (nunca texto): a instrução de cada um fica AQUI, no servidor.
// Se mudar um id, mude também src/fotoProfissionalLogica.js (rótulos, categorias e cores da miniatura) — o teste unit_foto_profissional confere que são os mesmos.
export const ESTILOS = {
  // ----- Geral -----
  branco: ' Show only that product, centered with comfortable margin, on a pure white (#FFFFFF) seamless background, soft even studio lighting and a very light soft shadow under it.',
  estudio: ' Show only that product, centered, in a professional photo studio: smooth neutral light-gray seamless backdrop with a gentle gradient, soft box lighting, subtle natural shadow, clean premium look.',
  contextual: ' Place that product in a tasteful, realistic lifestyle setting that suits what it is (for example a bright, tidy room, table or shelf with a few discreet props), softly blurred background, natural window light. The product stays the clear hero, sharp and in focus, and the props never hide it.',
  reflexivo: ' Show only that product, centered, standing on a glossy black reflective surface with a clean mirror-like reflection under it, dark neutral gradient background, crisp highlights, luxury advertising look.',
  flutuante: ' Show only that product floating in the air, slightly tilted, centered, against a deep dark background with dramatic rim lighting and a soft glow behind it, subtle floating particles, premium advertising look.',
  // ----- Vestuário -----
  fantasma: ' The product is a garment: show it as a "ghost mannequin" photo — the garment filled out as if worn by an invisible body, with a natural 3D shape, front view, perfectly smoothed with no wrinkles from lying down, on a pure white (#FFFFFF) background with soft even studio light. No mannequin, no person, no hanger visible.',
  cabide: ' The product is a garment: show it neatly hanging on a plain simple hanger, as if photographed on a rail, fully smoothed out with no wrinkles or folds from lying down, front view, symmetrical, on a pure white (#FFFFFF) background with soft even studio light.',
  flat: ' The product is a garment: show it as a flat lay seen from directly above, neatly arranged and smoothed with no wrinkles, centered, on a clean white (#FFFFFF) surface with soft even light and a very light shadow.',
  modelo_fem: ' The product is clothing: show it worn by an adult female fashion model, full body, standing naturally, in a bright minimal studio with a light neutral background and soft light, like an online fashion store photo. The garment must look exactly like the product in the photo (same color, print, cut and details). Natural, realistic proportions.',
  modelo_masc: ' The product is clothing: show it worn by an adult male fashion model, full body, standing naturally, in a bright minimal studio with a light neutral background and soft light, like an online fashion store photo. The garment must look exactly like the product in the photo (same color, print, cut and details). Natural, realistic proportions.',
  // ----- Beleza e cosméticos -----
  marmore: ' Show only that product, centered, standing on a white marble surface with delicate gray veins, bright soft light, clean elegant beauty-brand look, soft natural shadow.',
  textura: ' Show only that product, centered, with a small elegant smear or swatch of its own texture/color (for example cream, foundation or lipstick) on a clean light surface next to it, macro detail, soft beauty lighting.',
  // ----- Joias e acessórios -----
  veludo: ' Show only that jewelry or accessory, centered, resting on deep black velvet, with soft focused spotlight that makes the metal and stones sparkle, luxury jewelry-store look.',
  no_corpo: ' Show that jewelry or accessory being worn naturally by an adult model on the right part of the body (necklace on the neck, earring on the ear, ring on the finger, watch or bracelet on the wrist), close-up, soft natural light, shallow depth of field. The piece must look exactly like the product in the photo.',
  // ----- Alimentos e bebidas -----
  rustico: ' Show only that food or drink, centered, on a rustic dark wooden table with a few discreet ingredients or props, warm natural light, appetizing restaurant-menu look. The food must look exactly like the real product, not idealized into a different dish.',
  lanchonete: ' Show only that food or drink on a clean casual snack-bar counter, served the way it is sold (plate, tray or paper), warm bright light, appetizing, realistic, softly blurred background.',
  packshot: ' Show only that product, centered, as a commercial packshot: cold look with fine water condensation droplets on it, clean gradient background in a color that matches the product, bright crisp light, advertising quality.',
  splash: ' Show only that food or drink, centered, in a dynamic advertising shot with its main ingredients flying around it in mid-air, dark moody background, dramatic light, appetizing. The main product must look exactly like the real one.',
};
export const ESTILO_PADRAO = 'branco';
export const temEstilo = (id) => typeof id === 'string' && Object.prototype.hasOwnProperty.call(ESTILOS, id);

// Valida o pedido inteiro vindo do app: { imagem, estilo, variacao }. (O campo antigo "modo" roupa/objeto ainda vale: roupa => cabide, objeto => branco.)
export function validarPedido(p) {
  if (!p || typeof p !== 'object') return { ok: false, erro: 'pedido' };
  const img = validarImagem(p.imagem); if (!img.ok) return img;
  const estilo = temEstilo(p.estilo) ? p.estilo : (p.modo === 'roupa' ? 'cabide' : ESTILO_PADRAO);
  const variacao = Number.isInteger(p.variacao) && p.variacao >= 0 && p.variacao <= 9 ? p.variacao : 0;
  return { ok: true, imagem: img, estilo, variacao };
}

const BASE = 'Edit this photo for an online store product catalog. Find the main product that is being sold and ignore everything else in the original photo (bed, floor, table, hands, people, clutter). '
  + 'Keep the product exactly as it is: same shape, proportions, colors, fabric, print, logo and details. Do not redesign it and do not invent or change any text or logo on it.';
const FIM = ' Square image. No text, no watermark, no border, no captions.';
const VARIACOES = ['', ' Use a slightly closer framing.', ' Use a slightly wider framing.', ' Use a slightly softer lighting.', ' Use a slightly brighter lighting.'];
export const montarPrompt = ({ estilo, modo, variacao = 0 }) => {
  const id = temEstilo(estilo) ? estilo : (modo === 'roupa' ? 'cabide' : ESTILO_PADRAO);
  return BASE + ESTILOS[id] + FIM + VARIACOES[variacao % VARIACOES.length];
};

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
