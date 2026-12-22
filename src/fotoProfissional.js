// "Foto profissional" (IA): manda a foto do produto para a Edge Function "foto-produto" (que confere login, plano e limite diário no servidor)
// e recebe o produto isolado em fundo branco (roupa: pendurada num cabide). O app NUNCA manda texto livre: só a imagem, o id do estilo de fundo e um número de variação.
// Parte pura (adivinharModo, mensagemDeErro) é testada em testes/unit_foto_profissional.mjs; o resto usa o navegador (canvas) e o Supabase.
import { supabase, supabaseConfigurado } from "./supabase";
export * from "./fotoProfissionalLogica.js";

// dataUrl (foto escolhida; pode ser null só no modo "criar pelo nome") -> { ok, imagem (dataURL), restantes, limite } | { ok:false, erro }.
// `opcoes` = ids das listas do servidor + texto curto (ver fotoProfissionalLogica.js). `espera` = cancela do lado do app (o resultado é ignorado).
export async function gerarFotoProfissional(dataUrl, { estilo = "branco", variacao = 0, opcoes = null, limiteMs = 90000 } = {}) {
  try {
    if (!supabaseConfigurado || !supabase) return { ok: false, erro: "rede" };
    const corpo = { estilo, variacao, acao: "gerar" }; if (dataUrl) corpo.imagem = dataUrl; if (opcoes) corpo.opcoes = opcoes;
    const chamada = supabase.functions.invoke("foto-produto", { body: corpo });
    const limite = new Promise((res) => setTimeout(() => res({ data: null, error: { demorou: true } }), limiteMs));
    const { data, error } = await Promise.race([chamada, limite]);
    if (error && error.demorou) return { ok: false, erro: "demorou" };
    if (error) return { ok: false, erro: "rede" };
    if (!data || data.ok !== true || typeof data.imagem !== "string" || !data.imagem.startsWith("data:image/")) return { ok: false, erro: (data && data.erro) || "ia_falhou", limite: data && data.limite, total: data && data.total };
    return { ok: true, imagem: data.imagem, restantes: typeof data.restantes === "number" ? data.restantes : null, total: typeof data.total === "number" ? data.total : null };
  } catch (e) { return { ok: false, erro: "rede" }; }
}

// Identifica o tipo do produto na foto (camiseta, calça, calçado…). Falhou? { ok:false } e o app usa o palpite pelo nome — nunca trava a pessoa.
export async function analisarProdutoImagem(dataUrl, { limiteMs = 30000 } = {}) {
  try {
    if (!supabaseConfigurado || !supabase || !dataUrl) return { ok: false, erro: "rede" };
    const chamada = supabase.functions.invoke("foto-produto", { body: { imagem: dataUrl, acao: "analisar" } });
    const limite = new Promise((res) => setTimeout(() => res({ data: null, error: { demorou: true } }), limiteMs));
    const { data, error } = await Promise.race([chamada, limite]);
    if (error) return { ok: false, erro: error.demorou ? "demorou" : "rede" };
    if (!data || data.ok !== true || typeof data.tipo !== "string") return { ok: false, erro: (data && data.erro) || "ia_falhou" };
    return { ok: true, tipo: data.tipo, genero: data.genero === "masculino" || data.genero === "feminino" ? data.genero : "" };
  } catch (e) { return { ok: false, erro: "rede" }; }
}

// Imagem da IA (pode vir grande) -> JPEG quadrado em fundo branco, leve o bastante para guardar junto do produto.
export function reduzirParaProduto(dataUrl, lado = 640, qualidade = 0.86) {   // lado 640 = foto principal (loja); 520 = versões guardadas na galeria do produto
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

// Saldo de créditos da IA de Imagens: { ok, total (null = sem total), restantes (null = sem total) }. Não gasta nada. Falhou? { ok:false } e o painel só não mostra o saldo.
export async function consultarCreditosIA({ limiteMs = 15000 } = {}) {
  try {
    if (!supabaseConfigurado || !supabase) return { ok: false, erro: "rede" };
    const chamada = supabase.functions.invoke("foto-produto", { body: { acao: "creditos" } });
    const limite = new Promise((res) => setTimeout(() => res({ data: null, error: { demorou: true } }), limiteMs));
    const { data, error } = await Promise.race([chamada, limite]);
    if (error || !data || data.ok !== true) return { ok: false, erro: "rede" };
    return { ok: true, total: typeof data.total === "number" ? data.total : null, restantes: typeof data.restantes === "number" ? data.restantes : null };
  } catch (e) { return { ok: false, erro: "rede" }; }
}
