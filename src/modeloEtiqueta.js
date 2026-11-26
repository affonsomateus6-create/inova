// INOVA — MODELO DE ETIQUETA (lógica pura, sem tela): o jeito que a empresa quer ver as etiquetas dos produtos.
// O modelo é salvo junto com as configurações da conta (settings.etiquetaModelo → tabela `configuracoes`), então volta igual
// depois de sair e entrar de novo, em qualquer aparelho. Tudo que vem "estranho" do banco é corrigido aqui (normalizarModelo).

export const TAM_TEXTO = { pequeno: 0.85, medio: 1, grande: 1.2 };
export const FONTES = { sans: 'Arial, Helvetica, sans-serif', serif: 'Georgia, "Times New Roman", serif', mono: '"Courier New", monospace' };
export const ALINHAMENTOS = ['esquerda', 'centro', 'direita'];
export const BORDAS = ['nenhuma', 'fina', 'grossa', 'arredondada'];
export const ESTILOS_PRECO = ['normal', 'negrito', 'destaque'];   // destaque = preço branco sobre fundo preto (lê bem em térmica)
export const LIMITES = { larguraMin: 20, larguraMax: 150, alturaMin: 15, alturaMax: 150 };

export const MODELO_PADRAO = Object.freeze({
  tamId: '40x30', largura: 50, altura: 30,
  mostrarNome: true, mostrarPreco: true, mostrarCodigo: true, mostrarNumero: true, mostrarEmpresa: true,
  tamanhoTexto: 'medio', fonte: 'sans', alinhamento: 'esquerda', borda: 'nenhuma', precoEstilo: 'negrito',
});

const num = (v, min, max, pad) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? Math.min(max, Math.max(min, Math.round(n * 10) / 10)) : pad; };
const bool = (v, pad) => (typeof v === 'boolean' ? v : pad);
const dentro = (v, lista, pad) => (lista.includes(v) ? v : pad);

// Aceita qualquer coisa (inclusive null / lixo) e devolve um modelo completo e válido. `tamanhosValidos` = ids de tamanho que existem.
export function normalizarModelo(m, tamanhosValidos = []) {
  const o = m && typeof m === 'object' && !Array.isArray(m) ? m : {};
  const P = MODELO_PADRAO;
  return {
    tamId: tamanhosValidos.length === 0 || tamanhosValidos.includes(o.tamId) ? (typeof o.tamId === 'string' && o.tamId ? o.tamId : P.tamId) : P.tamId,
    largura: num(o.largura, LIMITES.larguraMin, LIMITES.larguraMax, P.largura),
    altura: num(o.altura, LIMITES.alturaMin, LIMITES.alturaMax, P.altura),
    mostrarNome: bool(o.mostrarNome, P.mostrarNome), mostrarPreco: bool(o.mostrarPreco, P.mostrarPreco), mostrarCodigo: bool(o.mostrarCodigo, P.mostrarCodigo),
    mostrarNumero: bool(o.mostrarNumero, P.mostrarNumero), mostrarEmpresa: bool(o.mostrarEmpresa, P.mostrarEmpresa),
    tamanhoTexto: dentro(o.tamanhoTexto, Object.keys(TAM_TEXTO), P.tamanhoTexto), fonte: dentro(o.fonte, Object.keys(FONTES), P.fonte),
    alinhamento: dentro(o.alinhamento, ALINHAMENTOS, P.alinhamento), borda: dentro(o.borda, BORDAS, P.borda), precoEstilo: dentro(o.precoEstilo, ESTILOS_PRECO, P.precoEstilo),
  };
}

// Erro (texto-chave) se o modelo não imprime nada útil; '' se está ok. `temEmpresa` = a conta tem nome de empresa cadastrado.
export function validarModelo(m, { temEmpresa = false } = {}) {
  const algo = m.mostrarNome || m.mostrarPreco || m.mostrarCodigo || m.mostrarNumero || (m.mostrarEmpresa && temEmpresa);
  return algo ? '' : 'Escolha pelo menos uma informação para aparecer na etiqueta.';
}

export const modeloIgual = (a, b) => JSON.stringify(normalizarModelo(a)) === JSON.stringify(normalizarModelo(b));
