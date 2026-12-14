// Partes PURAS da "Foto profissional" (sem navegador, sem Supabase): testadas em testes/unit_foto_profissional.mjs.
const ROUPA = /\b(roupa|camis[ae]t?a?s?|blusa|blusinha|vestido|saia|cal[cç]a|jeans|short|bermuda|jaqueta|casaco|moletom|pijama|lingerie|cueca|meia|biqu[ií]ni|maio|macac[aã]o|conjunto|body|cropped|regata|polo|moda|vestu[aá]rio|fitness)s?\b/i;
// Adivinha se o produto é roupa (vai com cabide) pela categoria/subcategoria/nome. A pessoa pode trocar no painel.
export function adivinharModo(p) {
  const t = [p && p.categoria, p && p.subcategoria, p && p.nome].filter(Boolean).join(" ");
  return ROUPA.test(t) ? "roupa" : "objeto";
}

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
