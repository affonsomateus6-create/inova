// "Foto profissional" (IA): manda a foto do produto para a Edge Function "foto-produto" (que confere login, plano e limite diário no servidor)
// e recebe o produto isolado em fundo branco (roupa: pendurada num cabide). O app NUNCA manda texto livre: só a imagem, o id do estilo de fundo e um número de variação.
// Parte pura (adivinharModo, mensagemDeErro) é testada em testes/unit_foto_profissional.mjs; o resto usa o navegador (canvas) e o Supabase.
import { supabase, supabaseConfigurado } from "./supabase";
export { adivinharModo, adivinharCategoria, estiloPadraoDaCategoria, estilosDaCategoria, CATEGORIAS_FP, ESTILOS_FP, mensagemDeErro } from "./fotoProfissionalLogica.js";

// dataUrl (foto escolhida) -> { ok, imagem (dataURL), restantes, limite } | { ok:false, erro }.
export async function gerarFotoProfissional(dataUrl, { estilo = "branco", variacao = 0, limiteMs = 80000 } = {}) {
  try {
    if (!supabaseConfigurado || !supabase) return { ok: false, erro: "rede" };
    const chamada = supabase.functions.invoke("foto-produto", { body: { imagem: dataUrl, estilo, variacao } });
    const limite = new Promise((res) => setTimeout(() => res({ data: null, error: { demorou: true } }), limiteMs));
    const { data, error } = await Promise.race([chamada, limite]);
    if (error && error.demorou) return { ok: false, erro: "demorou" };
    if (error) return { ok: false, erro: "rede" };
    if (!data || data.ok !== true || typeof data.imagem !== "string" || !data.imagem.startsWith("data:image/")) return { ok: false, erro: (data && data.erro) || "ia_falhou", limite: data && data.limite };
    return { ok: true, imagem: data.imagem, restantes: data.restantes, limite: data.limite };
  } catch (e) { return { ok: false, erro: "rede" }; }
}

// Imagem da IA (pode vir grande) -> JPEG quadrado em fundo branco, leve o bastante para guardar junto do produto.
export function reduzirParaProduto(dataUrl, lado = 640, qualidade = 0.86) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement("canvas"); c.width = c.height = lado; const ctx = c.getContext("2d");
        ctx.fillStyle = "#FFFFFF"; ctx.fillRect(0, 0, lado, lado); ctx.imageSmoothingQuality = "high";
        const esc = Math.min(lado / img.width, lado / img.height); const w = Math.round(img.width * esc), h = Math.round(img.height * esc);
        ctx.drawImage(img, Math.round((lado - w) / 2), Math.round((lado - h) / 2), w, h);
        resolve(c.toDataURL("image/jpeg", qualidade));
      } catch (e) { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}
