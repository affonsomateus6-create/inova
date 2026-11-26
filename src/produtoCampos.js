// =====================================================================================================================
// CADASTRO DE PRODUTO — campos extras (subcategoria, marca, localização, unidade) e busca/filtros. Regras puras, sem tela.
// Produto antigo (sem esses campos) continua valendo: campo ausente = vazio, e unidade ausente = "un". Nada é gravado em produto que a pessoa
// não abriu para editar. Preço de custo = `valorCompra`, preço de venda = `valorVenda` (os mesmos campos de sempre; só mudou o nome na tela).
// =====================================================================================================================

// id guardado no produto -> [símbolo curto, nome por extenso]. Unidades que aceitam estoque fracionado (peso, volume, comprimento) ficam em FRACIONADAS.
export const UNIDADES = [
  ['un', 'Unidade'], ['cx', 'Caixa'], ['pct', 'Pacote'], ['fd', 'Fardo'], ['dz', 'Dúzia'], ['par', 'Par'], ['sc', 'Saco'],
  ['kg', 'Quilo (kg)'], ['g', 'Grama (g)'], ['l', 'Litro (L)'], ['ml', 'Mililitro (ml)'], ['m', 'Metro (m)'],
];
export const FRACIONADAS = ['kg', 'g', 'l', 'ml', 'm'];
const SIMBOLO = { un: 'un', cx: 'cx', pct: 'pct', fd: 'fd', dz: 'dz', par: 'par', sc: 'sc', kg: 'kg', g: 'g', l: 'L', ml: 'ml', m: 'm' };
export const unidadeId = (p) => (p && UNIDADES.some(([id]) => id === p.unidade) ? p.unidade : 'un');
export const unidadeSimbolo = (p) => SIMBOLO[unidadeId(p)];
export const aceitaFracao = (p) => FRACIONADAS.includes(unidadeId(p));
// "12 un", "2,5 kg" (vírgula, como no Brasil)
export const estoqueComUnidade = (p) => { const n = Number(p && p.estoque) || 0; return `${String(Math.round(n * 1000) / 1000).replace('.', ',')} ${unidadeSimbolo(p)}`; };

const LIM = { subcategoria: 60, marca: 60, localizacao: 60, categoria: 60 };
const limpo = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
// Limpa os campos de texto e a unidade ao salvar. Só mexe nos campos que existem no formulário; não cria campo vazio em produto antigo.
export function limparCamposExtras(p) {
  const r = { ...p };
  for (const k of ['subcategoria', 'marca', 'localizacao']) if (k in r) r[k] = limpo(r[k], LIM[k]);
  if ('unidade' in r) r.unidade = UNIDADES.some(([id]) => id === r.unidade) ? r.unidade : 'un';
  if (!aceitaFracao(r) && Number.isFinite(Number(r.estoque))) r.estoque = Math.round(Number(r.estoque));   // unidade inteira: estoque inteiro
  return r;
}

const semAcento = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// Texto único onde a busca procura: nome, código, categoria, subcategoria, marca, localização.
export const textoBuscaProduto = (p) => semAcento([p.nome, p.codigo, p.barcode, p.categoria, p.subcategoria, p.marca, p.localizacao].join(' '));

// Valores já usados (sem repetir, mais usados primeiro) para sugerir ao digitar. Subcategoria pode ser filtrada pela categoria escolhida.
export function sugestoes(produtos, campo, { categoria = '' } = {}) {
  const cont = new Map(); const cat = semAcento(categoria).trim();
  for (const p of produtos || []) {
    if (campo === 'subcategoria' && cat && semAcento(p.categoria).trim() !== cat) continue;
    const v = limpo(p[campo], 80); if (!v) continue; const k = semAcento(v);
    const x = cont.get(k) || { v, n: 0 }; x.n++; cont.set(k, x);
  }
  return [...cont.values()].sort((a, b) => b.n - a.n || a.v.localeCompare(b.v, 'pt-BR')).map((x) => x.v);
}
// Opções dos filtros da lista: só o que existe de verdade nos produtos.
export function opcoesFiltro(produtos) {
  return { categorias: sugestoes(produtos, 'categoria').sort((a, b) => a.localeCompare(b, 'pt-BR')), marcas: sugestoes(produtos, 'marca').sort((a, b) => a.localeCompare(b, 'pt-BR')), localizacoes: sugestoes(produtos, 'localizacao').sort((a, b) => a.localeCompare(b, 'pt-BR')) };
}
// busca: todas as palavras precisam aparecer (em qualquer campo). Filtros comparam sem acento/maiúscula; '' = todos; '__sem__' = produtos sem esse campo.
export function filtrarProdutos(produtos, { busca = '', categoria = '', marca = '', localizacao = '' } = {}) {
  const palavras = semAcento(busca).split(/\s+/).filter(Boolean);
  const igual = (v, f) => (f === '' ? true : f === '__sem__' ? !limpo(v, 80) : semAcento(limpo(v, 80)) === semAcento(f));
  return (produtos || []).filter((p) => {
    if (!igual(p.categoria, categoria) || !igual(p.marca, marca) || !igual(p.localizacao, localizacao)) return false;
    if (!palavras.length) return true; const t = textoBuscaProduto(p); return palavras.every((w) => t.includes(w));
  });
}
// Lucro por unidade e margem sobre o preço de venda (0 se não há venda).
export function lucroDoProduto(p) {
  const venda = Number(p && p.valorVenda) || 0, custo = Number(p && p.valorCompra) || 0; const lucro = Math.round((venda - custo) * 100) / 100;
  return { lucro, margem: venda > 0 ? Math.round(((venda - custo) / venda) * 1000) / 10 : 0 };
}
// "Bebidas › Refrigerante" (só a parte que existe)
export const caminhoCategoria = (p) => [limpo(p && p.categoria, 80), limpo(p && p.subcategoria, 80)].filter(Boolean).join(' › ');
