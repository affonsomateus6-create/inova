// Partes PURAS da "Foto profissional" (sem navegador, sem Supabase): testadas em testes/unit_foto_profissional.mjs.
const ROUPA = /\b(roupa|camis[ae]t?a?s?|blusa|blusinha|vestido|saia|cal[cç]a|jeans|short|bermuda|jaqueta|casaco|moletom|pijama|lingerie|cueca|meia|biqu[ií]ni|maio|macac[aã]o|conjunto|body|cropped|regata|polo|moda|vestu[aá]rio|fitness)s?\b/i;
// Adivinha se o produto é roupa (vai com cabide) pela categoria/subcategoria/nome. A pessoa pode trocar no painel.
export function adivinharModo(p) {
  const t = [p && p.categoria, p && p.subcategoria, p && p.nome].filter(Boolean).join(" ");
  return ROUPA.test(t) ? "roupa" : "objeto";
}

// Categorias e estilos de fundo que a pessoa escolhe. Os ids são os MESMOS de supabase/functions/foto-produto/logica.mjs (ESTILOS), onde fica a instrução de cada um;
// aqui ficam só o rótulo e a cor/degradê da miniatura (o teste unit_foto_profissional confere que as duas listas batem).
export const CATEGORIAS_FP = [
  { id: "geral", rotulo: "Geral", padrao: "branco" },
  { id: "vestuario", rotulo: "Vestuário", padrao: "cabide" },
  { id: "beleza", rotulo: "Beleza", padrao: "marmore" },
  { id: "joias", rotulo: "Joias", padrao: "veludo" },
  { id: "alimentos", rotulo: "Alimentos", padrao: "rustico" },
];
export const ESTILOS_FP = [
  { id: "branco", cat: "geral", rotulo: "Fundo branco", fundo: "#FFFFFF" },
  { id: "estudio", cat: "geral", rotulo: "Luz de estúdio", fundo: "radial-gradient(circle at 50% 35%, #F1F1F5, #B7B8C2)" },
  { id: "contextual", cat: "geral", rotulo: "Fundo contextual", fundo: "linear-gradient(135deg, #EADFCB, #B8A88B 60%, #8C7B62)" },
  { id: "reflexivo", cat: "geral", rotulo: "Superfície reflexiva", fundo: "linear-gradient(180deg, #34343A 0%, #17171B 55%, #4A4A52 56%, #101013 100%)" },
  { id: "flutuante", cat: "geral", rotulo: "Produto flutuante", fundo: "radial-gradient(circle at 50% 42%, #3E3E63, #07070D 70%)" },
  { id: "fantasma", cat: "vestuario", rotulo: "Modelo fantasma", fundo: "linear-gradient(180deg, #FFFFFF, #F1F0F7)" },
  { id: "cabide", cat: "vestuario", rotulo: "Roupa suspensa", fundo: "linear-gradient(180deg, #FFFFFF, #EFEFF4)" },
  { id: "flat", cat: "vestuario", rotulo: "Roupa flat lay", fundo: "linear-gradient(135deg, #FFFFFF, #E9E7F3)" },
  { id: "modelo_fem", cat: "vestuario", rotulo: "Modelo feminino", fundo: "linear-gradient(180deg, #F7EDE6, #D9C2B4)" },
  { id: "modelo_masc", cat: "vestuario", rotulo: "Modelo masculino", fundo: "linear-gradient(180deg, #E8EEF6, #B4C3D6)" },
  { id: "modelo_pes", cat: "vestuario", rotulo: "Calçado nos pés", fundo: "linear-gradient(180deg, #EFEAE4, #CFC6BB)" },
  { id: "dobrada", cat: "vestuario", rotulo: "Roupa dobrada", fundo: "linear-gradient(135deg, #FFFFFF, #ECE9F5)" },
  { id: "marmore", cat: "beleza", rotulo: "Mármore branco", fundo: "linear-gradient(135deg, #FFFFFF 0%, #E3E3E9 45%, #F8F8FA 70%, #D6D6DE 100%)" },
  { id: "textura", cat: "beleza", rotulo: "Super macro de textura", fundo: "radial-gradient(circle at 70% 65%, #F2B8A8, #F7EDE8 60%)" },
  { id: "spa", cat: "beleza", rotulo: "Cena de spa natural", fundo: "linear-gradient(135deg, #EAF1E4, #BBD0AE)" },
  { id: "luz_dramatica", cat: "beleza", rotulo: "Luz dramática escura", fundo: "radial-gradient(circle at 50% 40%, #3A332B, #0A0908 75%)" },
  { id: "veludo", cat: "joias", rotulo: "Fundo aveludado preto", fundo: "radial-gradient(circle at 50% 40%, #2B2B30, #050506 75%)" },
  { id: "no_corpo", cat: "joias", rotulo: "Usando no corpo", fundo: "linear-gradient(135deg, #F0D5C2, #C99C80)" },
  { id: "relogio_pulso", cat: "joias", rotulo: "Relógio ou pulseira no pulso", fundo: "linear-gradient(135deg, #EFD9C8, #C9A084)" },
  { id: "tornozeleira", cat: "joias", rotulo: "Tornozeleira no tornozelo", fundo: "linear-gradient(135deg, #F3DCC9, #D4A98C)" },
  { id: "brinco_orelha", cat: "joias", rotulo: "Brinco na orelha", fundo: "linear-gradient(135deg, #F6E3D6, #D9B49C)" },
  { id: "anel_dedo", cat: "joias", rotulo: "Anel no dedo", fundo: "linear-gradient(135deg, #F0E4DA, #C8AA94)" },
  { id: "colar_pessoa", cat: "joias", rotulo: "Colar na pessoa", fundo: "linear-gradient(135deg, #F2E1D3, #CFA88F)" },
  { id: "rustico", cat: "alimentos", rotulo: "Mesa de madeira rústica", fundo: "repeating-linear-gradient(95deg, #7A5232 0 9px, #6A4527 9px 14px)" },
  { id: "lanchonete", cat: "alimentos", rotulo: "Lanchonete tradicional", fundo: "linear-gradient(135deg, #F6D9A8, #E59A55)" },
  { id: "packshot", cat: "alimentos", rotulo: "Packshot com condensação", fundo: "radial-gradient(circle at 50% 40%, #D8433A, #7F1612 80%)" },
  { id: "splash", cat: "alimentos", rotulo: "Splash de ingredientes", fundo: "radial-gradient(circle at 50% 45%, #5A2A1A, #0C0706 75%)" },
  { id: "tigela", cat: "alimentos", rotulo: "Prato ou tigela", fundo: "linear-gradient(135deg, #F3E7D6, #D2B48A)" },
  { id: "fresco", cat: "alimentos", rotulo: "Fresco e natural", fundo: "linear-gradient(135deg, #F1F6E4, #B9D49A)" },
];
export const estilosDaCategoria = (cat) => ESTILOS_FP.filter((e) => e.cat === cat);
const R_BELEZA = /\b(cosm[eé]tic[oa]s?|beleza|perfume|creme|batom|maquiagem|maquilagem|base|hidratante|shampoo|condicionador|esmalte|skincare|s[eé]rum|protetor solar|desodorante|sabonete|loc[aã]o|m[aá]scara)s?\b/i;
const R_JOIAS = /\b(joia|j[oó]ia|colar|brinco|anel|pulseira|rel[oó]gio|bijuteria|semijoia|semi-joia|alian[cç]a|pingente|corrente|tornozeleira|[oó]culos)s?\b/i;
const R_COMIDA = /\b(comida|bebida|alimento|lanche|salgado|doce|refrigerante|suco|pizza|bolo|cerveja|[aá]gua|caf[eé]|a[cç]a[ií]|sorvete|hamb[uú]rguer|marmita|prato|sobremesa|torta|p[aã]o|coxinha|pastel|chocolate|sushi|massa|refri|energ[eé]tico|vinho|drink)s?\b/i;
// Escolhe a categoria que já abre selecionada (a pessoa pode trocar). Não achou nada => "geral".
export function adivinharCategoria(p) {
  const t = [p && p.categoria, p && p.subcategoria, p && p.nome].filter(Boolean).join(" ");
  if (R_JOIAS.test(t)) return "joias";
  if (R_BELEZA.test(t)) return "beleza";
  if (R_COMIDA.test(t)) return "alimentos";
  if (ROUPA.test(t)) return "vestuario";
  return "geral";
}
export const estiloPadraoDaCategoria = (cat) => (CATEGORIAS_FP.find((c) => c.id === cat) || CATEGORIAS_FP[0]).padrao;

// ===================== IA DE IMAGENS: tipos, opções do modelo e da cena =====================
// Os ids são os MESMOS de supabase/functions/foto-produto/logica.mjs (TIPOS, GENEROS, PELES…): o app manda só o id; a instrução de cada um fica no servidor.
// `vestir`: 'roupa' | 'calcado' | 'joia' = dá para mostrar numa pessoa; '' = objeto (só cenário/estilo).
export const TIPOS_IA = [
  { id: "camiseta", rotulo: "Camiseta", vestir: "roupa" }, { id: "camisa", rotulo: "Camisa", vestir: "roupa" }, { id: "blusa", rotulo: "Blusa", vestir: "roupa" },
  { id: "calca", rotulo: "Calça", vestir: "roupa" }, { id: "shorts", rotulo: "Shorts", vestir: "roupa" }, { id: "saia", rotulo: "Saia", vestir: "roupa" },
  { id: "vestido", rotulo: "Vestido", vestir: "roupa" }, { id: "jaqueta", rotulo: "Jaqueta", vestir: "roupa" }, { id: "moletom", rotulo: "Moletom", vestir: "roupa" },
  { id: "conjunto", rotulo: "Conjunto", vestir: "roupa" }, { id: "calcado", rotulo: "Calçado", vestir: "calcado" }, { id: "bolsa", rotulo: "Bolsa", vestir: "joia" },
  { id: "acessorio", rotulo: "Acessório", vestir: "joia" }, { id: "joia", rotulo: "Joia ou relógio", vestir: "joia" }, { id: "beleza", rotulo: "Beleza", vestir: "" },
  { id: "alimento", rotulo: "Alimento", vestir: "" }, { id: "bebida", rotulo: "Bebida", vestir: "" }, { id: "objeto", rotulo: "Outro produto", vestir: "" },
];
export const tipoIA = (id) => TIPOS_IA.find((t) => t.id === id) || TIPOS_IA[TIPOS_IA.length - 1];
export const podeVestirIA = (id) => !!tipoIA(id).vestir;
export const GENEROS_IA = [{ id: "feminino", rotulo: "Feminino" }, { id: "masculino", rotulo: "Masculino" }];
export const PELES_IA = [{ id: "", rotulo: "Sem preferência", cor: "linear-gradient(135deg,#F5D7C3,#7A4A2E)" }, { id: "clara", rotulo: "Clara", cor: "#F4D9C6" }, { id: "morena_clara", rotulo: "Morena clara", cor: "#D9A883" }, { id: "morena", rotulo: "Morena", cor: "#A8714B" }, { id: "negra", rotulo: "Negra", cor: "#5E3B27" }];
export const CABELOS_IA = [{ id: "", rotulo: "Sem preferência" }, { id: "curto", rotulo: "Curto" }, { id: "longo", rotulo: "Longo" }, { id: "cacheado", rotulo: "Cacheado" }, { id: "raspado", rotulo: "Raspado" }];
export const POSES_IA = [{ id: "frente", rotulo: "De frente" }, { id: "caminhando", rotulo: "Caminhando" }, { id: "casual", rotulo: "Casual" }, { id: "lado", rotulo: "De lado" }, { id: "sentado", rotulo: "Sentado" }];
export const ENQUADRAMENTOS_IA = [{ id: "corpo_inteiro", rotulo: "Corpo inteiro" }, { id: "meio_corpo", rotulo: "Meio corpo" }, { id: "detalhe", rotulo: "Só a parte do produto" }];
export const CENARIOS_IA = [
  { id: "branco", rotulo: "Fundo branco", fundo: "#FFFFFF" }, { id: "estudio", rotulo: "Estúdio", fundo: "radial-gradient(circle at 50% 35%, #F1F1F5, #B7B8C2)" },
  { id: "loja", rotulo: "Dentro de loja", fundo: "linear-gradient(135deg, #EDE3F7, #B9A6D6)" }, { id: "externo", rotulo: "Ambiente externo", fundo: "linear-gradient(180deg, #CFE8F7, #9CC9A6)" },
];
export const ESTILOS_FOTO_IA = [{ id: "catalogo", rotulo: "Catálogo" }, { id: "editorial", rotulo: "Editorial" }, { id: "natural", rotulo: "Natural" }, { id: "premium", rotulo: "Premium" }];
export const FINALIDADES_IA = [{ id: "catalogo", rotulo: "Catálogo (quadrada)" }, { id: "redes", rotulo: "Redes sociais (vertical)" }];
export const TEXTO_MAX_IA = 200;
// Mesma regra do servidor (o servidor confere de novo): texto curto, sem links nem símbolos estranhos.
export const limparTextoIA = (t) => String(t == null ? "" : t).replace(/https?:\/\/\S+|www\.\S+/gi, " ").replace(/[\u0000-\u001f\u007f<>{}\[\]`\\"|]/g, " ").replace(/\s+/g, " ").trim().slice(0, TEXTO_MAX_IA);
const PROIBIDO_IA = /\b(nu|nua|nus|nuas|pelado|pelada|pelados|peladas|nudez|sexo|sexual|sensual|erotico|erotica|porno|pornografia|seios|mamilos|genital|genitais|sangue|violencia|violento|arma|armas|droga|drogas|cocaina|maconha|nazista|suicidio|crianca|criancas|menor de idade|bebe|bebes|infantil|naked|nude|nudes|sexy|sex|porn|erotic|gore|weapon|gun|child|children|kid|kids|minor|baby|celebridade|celebrity|famoso|famosa)\b/;
export const textoProibidoIA = (t) => PROIBIDO_IA.test(String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase());

// Palpite do tipo pelo NOME/categoria (usado quando ainda não leu a foto ou quando a leitura da foto falha). Ordem importa: o mais específico primeiro.
const REGRAS_TIPO = [
  ["calcado", /\b(t[eê]nis|sapat[oa]s?|sand[aá]lias?|chinelos?|bota|botas|cal[cç]ado|sapatilhas?|chuteiras?|rasteirinhas?|havaianas?|mocassim|salto)\b/i],
  ["joia", /\b(joia|j[oó]ia|colar|brinco|anel|pulseira|rel[oó]gio|bijuteria|semijoia|alian[cç]a|pingente|corrente)s?\b/i],
  ["bolsa", /\b(bolsa|mochila|carteira|necessaire|pochete|mala)s?\b/i],
  ["acessorio", /\b(bon[eé]|cinto|[oó]culos|len[cç]o|chap[eé]u|gorro|touca|luva|cachecol|gravata)s?\b/i],
  ["vestido", /\bvestidos?\b/i], ["saia", /\bsaias?\b/i], ["shorts", /\b(shorts?|bermudas?)\b/i],
  ["jaqueta", /\b(jaquetas?|casacos?|blazer|blazers|colete|coletes|corta-vento)\b/i], ["calca", /\b(cal[cç]as?|jeans|legging|leggings)\b/i], ["moletom", /\b(moletom|moletons|hoodie|su[eé]ter|tric[oô]|cardig[aã]o)\b/i],
  ["camisa", /\b(camisas?|polos?)\b/i], ["camiseta", /\b(camisetas?|camisa?\s*b[aá]sica|t-?shirts?|regatas?|cropped|baby\s*look)\b/i], ["blusa", /\b(blusas?|blusinhas?|body|bodies)\b/i],
  ["conjunto", /\b(conjuntos?|pijamas?|macac[aã]o|macac[aã]ozinho)\b/i],
  ["beleza", /\b(cosm[eé]tic[oa]s?|beleza|perfume|creme|batom|maquiagem|base|hidratante|shampoo|condicionador|esmalte|s[eé]rum|protetor solar|desodorante|sabonete)s?\b/i],
  ["bebida", /\b(bebidas?|refrigerante|suco|cerveja|[aá]gua|vinho|energ[eé]tico|refri|coca|guaran[aá])s?\b/i],
  ["alimento", /\b(comida|alimento|lanche|salgado|doce|pizza|bolo|a[cç]a[ií]|sorvete|hamb[uú]rguer|marmita|torta|p[aã]o|coxinha|pastel|chocolate|sushi)s?\b/i],
];
export function adivinharTipoIA(p) {
  const t = [p && p.nome, p && p.subcategoria, p && p.categoria].filter(Boolean).join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "");   // sem acento: "boné" também vale
  for (const [id, re] of REGRAS_TIPO) if (re.test(t)) return id;
  return adivinharModo(p) === "roupa" ? "blusa" : "objeto";
}
const GEN_F = /\b(feminin[oa]s?|mulher(es)?|blusinha|vestido|saia|cropped|biqu[ií]ni|sutia|sutiã)\b/i, GEN_M = /\b(masculin[oa]s?|homem|homens|cueca|bermuda)\b/i;
export function adivinharGeneroIA(p) { const t = [p && p.nome, p && p.subcategoria, p && p.categoria].filter(Boolean).join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, ""); return GEN_M.test(t) ? "masculino" : GEN_F.test(t) ? "feminino" : ""; }
// Opções que já abrem marcadas: modelo para roupa/calçado/joia; só o produto para o resto. A pessoa troca tudo.
export function opcoesPadraoIA(tipo, genero) {
  const t = tipoIA(tipo); const vest = !!t.vestir;
  return { modo: vest ? "modelo" : "produto", tipo: t.id, genero: genero === "masculino" ? "masculino" : "feminino", pele: "", cabelo: "",
    pose: "frente", enquadramento: t.vestir === "joia" ? "meio_corpo" : t.vestir === "calcado" ? "detalhe" : "corpo_inteiro", cenario: "estudio", estilo_foto: "catalogo", finalidade: "catalogo", texto: "" };
}
// Resumo curto de como a imagem foi pedida (mostrado na lista de versões).
export function resumoOpcoesIA(o, estiloId) {
  if (!o) return "";
  const rot = (lista, id) => (lista.find((x) => x.id === id) || {}).rotulo || "";
  if (o.do_zero) return "Criada só pelo nome";
  if (o.modo === "modelo") return [rot(TIPOS_IA, o.tipo), rot(GENEROS_IA, o.genero), rot(CENARIOS_IA, o.cenario)].filter(Boolean).join(" · ");
  return (ESTILOS_FP.find((e) => e.id === estiloId) || {}).rotulo || "Produto";
}

// Código de erro do servidor -> texto para a pessoa (em português; o app traduz com T()).
export function mensagemDeErro(erro, info = {}) {
  switch (erro) {
    case "limite_diario": return `Você já usou as ${info.limite || ""} fotos profissionais de hoje no seu plano. Amanhã libera de novo, ou veja um plano maior.`.replace("  ", " ");
    case "sem_creditos": return "Seus créditos de imagem acabaram. Para continuar criando imagens com IA, veja o plano Avançado.";
    case "ritmo": return "Calma, você está criando imagens rápido demais. Espere um minuto e tente de novo.";
    case "sem_acesso": return "Seu acesso está vencido. Renove o plano para usar a foto profissional.";
    case "ia_nao_configurada": return "Esse recurso ainda não foi ativado no servidor.";
    case "ia_ocupada": return "O serviço de imagem está muito ocupado agora. Tente de novo em instantes.";
    case "ia_sem_imagem": return "Não consegui fazer essa foto. Tente outra foto, com o produto bem visível e inteiro.";
    case "limite_analises": return "Você já identificou muitos produtos hoje. Escolha o tipo na lista, ou tente de novo amanhã.";
    case "texto_invalido": return "Esse pedido não pode ser feito aqui. A IA só cria fotos de produtos, com modelos adultos e vestidos. Mude a descrição e tente de novo.";
    case "ia_sem_resposta": return "Não consegui identificar o produto na foto. Escolha o tipo na lista.";
    case "pedido": case "opcao_invalida": return "Não entendi o pedido. Confira as opções e tente de novo.";
    case "imagem_grande": case "imagem_invalida": return "Essa foto não pôde ser usada. Tire outra e tente de novo.";
    case "login": return "Entre na sua conta para usar a foto profissional.";
    case "rede": return "Sem conexão com o servidor. Confira a internet e tente de novo.";
    case "demorou": return "Está demorando mais que o normal. Tente de novo.";
    default: return "Não consegui fazer a foto agora. Tente de novo em instantes.";
  }
}

// Texto curto do saldo ("✦ 3 de 5" / "✦ ilimitado"): total null = plano sem total de créditos.
export function textoCreditos(restantes, total) {
  if (total === null || total === undefined) return null;
  const r = Math.max(0, Number.isFinite(restantes) ? restantes : 0);
  return { restantes: r, total, acabou: r <= 0 };
}
