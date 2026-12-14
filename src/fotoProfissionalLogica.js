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
  { id: "marmore", cat: "beleza", rotulo: "Mármore branco", fundo: "linear-gradient(135deg, #FFFFFF 0%, #E3E3E9 45%, #F8F8FA 70%, #D6D6DE 100%)" },
  { id: "textura", cat: "beleza", rotulo: "Super macro de textura", fundo: "radial-gradient(circle at 70% 65%, #F2B8A8, #F7EDE8 60%)" },
  { id: "veludo", cat: "joias", rotulo: "Fundo aveludado preto", fundo: "radial-gradient(circle at 50% 40%, #2B2B30, #050506 75%)" },
  { id: "no_corpo", cat: "joias", rotulo: "Usando no corpo", fundo: "linear-gradient(135deg, #F0D5C2, #C99C80)" },
  { id: "rustico", cat: "alimentos", rotulo: "Mesa de madeira rústica", fundo: "repeating-linear-gradient(95deg, #7A5232 0 9px, #6A4527 9px 14px)" },
  { id: "lanchonete", cat: "alimentos", rotulo: "Lanchonete tradicional", fundo: "linear-gradient(135deg, #F6D9A8, #E59A55)" },
  { id: "packshot", cat: "alimentos", rotulo: "Packshot com condensação", fundo: "radial-gradient(circle at 50% 40%, #D8433A, #7F1612 80%)" },
  { id: "splash", cat: "alimentos", rotulo: "Splash de ingredientes", fundo: "radial-gradient(circle at 50% 45%, #5A2A1A, #0C0706 75%)" },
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

// Código de erro do servidor -> texto para a pessoa (em português; o app traduz com T()).
export function mensagemDeErro(erro, info = {}) {
  switch (erro) {
    case "limite_diario": return `Você já usou as ${info.limite || ""} fotos profissionais de hoje no seu plano. Amanhã libera de novo, ou veja um plano maior.`.replace("  ", " ");
    case "sem_acesso": return "Seu acesso está vencido. Renove o plano para usar a foto profissional.";
    case "ia_nao_configurada": return "Esse recurso ainda não foi ativado no servidor.";
    case "ia_ocupada": return "O serviço de imagem está muito ocupado agora. Tente de novo em instantes.";
    case "ia_sem_imagem": return "Não consegui fazer essa foto. Tente outra foto, com o produto bem visível e inteiro.";
    case "imagem_grande": case "imagem_invalida": return "Essa foto não pôde ser usada. Tire outra e tente de novo.";
    case "login": return "Entre na sua conta para usar a foto profissional.";
    case "rede": return "Sem conexão com o servidor. Confira a internet e tente de novo.";
    case "demorou": return "Está demorando mais que o normal. Tente de novo.";
    default: return "Não consegui fazer a foto agora. Tente de novo em instantes.";
  }
}
