// Catálogo de RECURSOS (o que o app sabe bloquear) e valores iniciais dos planos.
// Quais recursos cada plano tem, e os preços, ficam no Firestore (planos/{id}) e são editados na área
// administrativa. Um recurso NOVO precisa existir aqui porque exige um ponto de bloqueio no app.
export const RECURSOS = [
  { id: 'dashboard', grupo: 'modulo', rotulo: 'Início (painel)' },
  { id: 'clientes', grupo: 'modulo', rotulo: 'Clientes' },
  { id: 'produtos', grupo: 'modulo', rotulo: 'Produtos' },
  { id: 'cobranca', grupo: 'modulo', rotulo: 'Cobranças' },
  { id: 'financeiro', grupo: 'modulo', rotulo: 'Financeiro' },
  { id: 'investimentos', grupo: 'modulo', rotulo: 'Investimentos' },
  { id: 'contas', grupo: 'modulo', rotulo: 'Contas a pagar e receber' },
  { id: 'fornecedores', grupo: 'modulo', rotulo: 'Fornecedores e pedidos' },
  { id: 'equipe', grupo: 'modulo', rotulo: 'Equipe e folha' },
  { id: 'cartao_tap', grupo: 'funcao', rotulo: 'Cartão na maquininha do celular (Tap to Pay)' },
  { id: 'etiquetas', grupo: 'funcao', rotulo: 'Etiquetas de produtos' },
  { id: 'exportar_dados', grupo: 'funcao', rotulo: 'Exportar dados' },
  { id: 'protecao_senha', grupo: 'funcao', rotulo: 'Proteção do financeiro por senha' },
  { id: 'cofre', grupo: 'modulo', rotulo: 'Cofre de documentos' },
  { id: 'simulador', grupo: 'modulo', rotulo: 'Simulador de crescimento' },
  { id: 'robo_mensagens', grupo: 'modulo', rotulo: 'Robô de cobrança' },
  { id: 'acesso_funcionarios', grupo: 'recurso', rotulo: 'Acesso de funcionários' },
];
export const IDS_RECURSOS = RECURSOS.map(r => r.id);

const so = (lista) => Object.fromEntries(IDS_RECURSOS.map(id => [id, lista.includes(id)]));

// PLANOS PADRÃO (você ajusta na área administrativa). Preços em centavos: 8990 = R$ 89,90 / 17500 = R$ 175,00 por mês.
// ofertaId e checkoutUrl ficam VAZIOS até você criar as ofertas na Cakto e preencher no painel administrativo: sem eles o app mostra
// os planos e os preços, mas o botão de assinar avisa que o pagamento ainda não foi habilitado.
//  • INICIAL: só o essencial de ESTOQUE (Produtos) e de FATURAMENTO DE CLIENTES (Clientes, Cobranças e o
//    Início para registrar vendas). Sem financeiro, contas, fornecedores, equipe, cofre, simulador nem funções extras.
//  • AVANÇADO: todos os recursos (todo recurso novo do catálogo entra aqui automaticamente).
export const PLANOS_PADRAO = {
  inicial: {
    id: 'inicial', nome: 'Inicial', ordem: 1, ativo: true, destaque: false,
    descricao: 'Para organizar o estoque e cobrar seus clientes sem complicação.',
    periodos: { mensal: { precoCentavos: 8990, ofertaId: 'wizg3pv_1323520', checkoutUrl: 'https://pay.cakto.com.br/wizg3pv_1323520', upgradeDe: {} } },  // oferta criada na Cakto (R$ 89,90/mês). ofertaId = código do link; confira no painel da Cakto.
    recursos: so(['dashboard', 'clientes', 'cobranca', 'produtos']),
  },
  avancado: {
    id: 'avancado', nome: 'Avançado', ordem: 2, ativo: true, destaque: true,
    descricao: 'Tudo do INOVA: estoque, clientes, finanças, equipe, documentos e simulador, para decidir com segurança e crescer.',
    periodos: { mensal: { precoCentavos: 17500, ofertaId: '39gcapd', checkoutUrl: 'https://pay.cakto.com.br/39gcapd', upgradeDe: {} } },  // oferta criada na Cakto (R$ 175,00/mês). ofertaId = código do link; confira no painel da Cakto se o webhook manda o mesmo código.
    recursos: so(IDS_RECURSOS),
  },
};

export const CONFIG_PADRAO = {
  // Chave de lançamento: com false NINGUÉM é bloqueado (use enquanto configura a Cakto). Ligue (true) para valer.
  exigirAssinatura: false,
  diasCarencia: 3,               // dias de acesso depois de uma cobrança que falhou
  toleranciaRenovacaoHoras: 24,  // folga para o aviso de renovação chegar depois da data
  provedor: 'cakto',
  urlGerenciarAssinatura: '',    // link da área do comprador / suporte (só aparece se preenchido)
  checkoutValidadeHoras: 72,
};
