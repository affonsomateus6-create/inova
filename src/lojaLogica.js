// =====================================================================================================================
// LOJA ONLINE — regras puras (sem tela, sem rede): endereço da loja, catálogo por categoria, carrinho, totais, textos do WhatsApp,
// validação das configurações e organização dos pedidos. A página do cliente (LojaPublica.jsx) e a tela do dono (LojaDono.jsx) usam isto.
// Valores em CENTAVOS (inteiros). O preço que vale é SEMPRE o do banco (função loja_criar_pedido): o total daqui é só para mostrar na tela.
// =====================================================================================================================

export const PAGAMENTOS = ['pix_online', 'cartao_online', 'pix', 'dinheiro', 'cartao'];
export const PAGAMENTOS_ONLINE = ['pix_online', 'cartao_online'];
export const ehPagamentoOnline = (p) => PAGAMENTOS_ONLINE.includes(p);
export const ROTULO_PAGAMENTO = { pix_online: 'Pix online (confirmação automática)', cartao_online: 'Cartão de crédito online', pix: 'Pix (pagar na loja)', dinheiro: 'Dinheiro', cartao: 'Cartão (na entrega ou retirada)' };
// Documento do pagador (CPF ou CNPJ): o provedor exige para emitir a cobrança online. Só confere os dígitos; quem guarda é o provedor.
export function documentoValido(v) {
  const c = String(v == null ? '' : v).replace(/\D/g, '');
  if (/^(\d)\1+$/.test(c)) return false;
  if (c.length === 11) { for (const t of [9, 10]) { let x = 0; for (let i = 0; i < t; i++) x += Number(c[i]) * (t + 1 - i); if (((x * 10) % 11) % 10 !== Number(c[t])) return false; } return true; }
  if (c.length === 14) { for (const t of [12, 13]) { let x = 0, p = t - 7; for (let i = 0; i < t; i++) { x += Number(c[i]) * p--; if (p < 2) p = 9; } const d = x % 11 < 2 ? 0 : 11 - (x % 11); if (d !== Number(c[t])) return false; } return true; }
  return false;
}
export const formatarDocumento = (v) => { const c = String(v == null ? '' : v).replace(/\D/g, '').slice(0, 14); return c.length <= 11 ? c.replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2') : c.replace(/^(\d{2})(\d)/, '$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1/$2').replace(/(\d{4})(\d)/, '$1-$2'); };
export const STATUS_PEDIDO = ['novo', 'aguardando_pagamento', 'pago', 'preparando', 'pronto', 'finalizado', 'cancelado'];
export const ROTULO_STATUS = { novo: 'Novo pedido', aguardando_pagamento: 'Aguardando pagamento', pago: 'Pago', preparando: 'Em preparação', pronto: 'Pronto para retirada', finalizado: 'Finalizado', cancelado: 'Cancelado' };
export const ROTULO_PAG_STATUS = { pendente: 'Pagamento pendente', pago: 'Pago' };
export const MAX_POR_ITEM = 99;
export const LIMITE_ITENS = 40;

const semAcento = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '');
export const soDigitos = (s) => String(s == null ? '' : s).replace(/\D/g, '');

// ---- endereço (slug) ----
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
export const slugValido = (s) => typeof s === 'string' && SLUG_RE.test(s) && !s.includes('--');
// "Mercadinho do Zé!" -> "mercadinho-do-ze". Devolve '' se sobrar pouco (menos de 3 letras/números).
export function slugDeNome(nome) {
  let s = semAcento(nome).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').replace(/-{2,}/g, '-').slice(0, 38).replace(/-+$/g, '');
  return slugValido(s) ? s : '';
}
// Limpa o que a pessoa digita no campo do endereço (deixa só letras minúsculas, números e hífen).
export const limparSlugDigitado = (s) => semAcento(s).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/-{2,}/g, '-').replace(/^-+/, '').slice(0, 40);
export const ORIGEM_PADRAO = 'https://inova-blue.vercel.app';
export function urlDaLoja(slug, origem) {
  const o = String(origem || ORIGEM_PADRAO).replace(/\/+$/, '');
  return slugValido(slug) ? `${o}/loja/${slug}` : '';
}
// Pega o endereço da loja de um caminho de navegador: "/loja/mercadinho-ze" ou "/loja/mercadinho-ze/" -> "mercadinho-ze"; outro caminho -> null.
export function slugDoCaminho(pathname) {
  const m = /^\/loja\/([A-Za-z0-9-]{2,40})\/?$/.exec(String(pathname || ''));
  return m ? m[1].toLowerCase() : null;
}

// ---- dinheiro ----
export const brlCent = (c) => (Math.round(Number(c) || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const reaisParaCent = (txt) => { const n = Number(String(txt == null ? '' : txt).replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0; };
export const centParaCampo = (c) => (Math.round(Number(c) || 0) / 100).toFixed(2).replace('.', ',');

// ---- catálogo ----
const ordemPt = (a, b) => String(a).localeCompare(String(b), 'pt-BR');
const norm = (s) => semAcento(s).toLowerCase();
// Produtos agrupados por categoria (ordem alfabética; "Outros" por último). Dentro de cada categoria: nome.
export function agruparPorCategoria(produtos) {
  const mapa = new Map();
  for (const p of produtos || []) { const c = String(p.categoria || 'Outros'); if (!mapa.has(c)) mapa.set(c, []); mapa.get(c).push(p); }
  return [...mapa.entries()].sort(([a], [b]) => (a === 'Outros') - (b === 'Outros') || ordemPt(a, b)).map(([categoria, itens]) => ({ categoria, itens: itens.sort((x, y) => ordemPt(x.nome, y.nome)) }));
}
// busca: todas as palavras precisam aparecer no nome, marca ou categoria (sem acento / maiúscula).
export function filtrarCatalogo(produtos, { busca = '', categoria = '' } = {}) {
  const palavras = norm(busca).split(/\s+/).filter(Boolean);
  return (produtos || []).filter((p) => (!categoria || p.categoria === categoria) && palavras.every((w) => norm(`${p.nome} ${p.marca || ''} ${p.categoria || ''}`).includes(w)));
}
export const disponivel = (p) => !!p && Number(p.estoque) >= 1;
export const maximoDoItem = (p) => (p ? Math.max(0, Math.min(MAX_POR_ITEM, Math.floor(Number(p.estoque) || 0))) : 0);

// ---- carrinho: { [idDoProduto]: quantidade } (objeto simples, nunca alterado no lugar) ----
export function definirQtd(carrinho, produto, qtd) {
  const q = Math.max(0, Math.min(maximoDoItem(produto), Math.floor(Number(qtd) || 0)));
  const novo = { ...(carrinho || {}) };
  if (q <= 0) delete novo[produto.id]; else novo[produto.id] = q;
  return novo;
}
export const somarQtd = (carrinho, produto, n = 1) => definirQtd(carrinho, produto, ((carrinho || {})[produto.id] || 0) + n);
export const qtdNoCarrinho = (carrinho) => Object.values(carrinho || {}).reduce((a, q) => a + (Number(q) || 0), 0);
// Resumo para a tela: linhas (só produtos que ainda existem), subtotal, taxa, total e avisos (item sumiu / acabou o estoque / abaixo do pedido mínimo).
export function resumoCarrinho(carrinho, produtos, { tipo = 'retirada', taxaEntrega = 0, pedidoMinimo = 0 } = {}) {
  const porId = new Map((produtos || []).map((p) => [p.id, p]));
  const linhas = []; const avisos = []; let subtotal = 0;
  for (const [id, q] of Object.entries(carrinho || {})) {
    const p = porId.get(id); const qtd = Math.floor(Number(q) || 0);
    if (!p || qtd < 1) { avisos.push({ id, motivo: 'sumiu' }); continue; }
    if (qtd > maximoDoItem(p)) avisos.push({ id, motivo: 'estoque', produto: p.nome, disponivel: maximoDoItem(p) });
    const totalLinha = p.preco * qtd; subtotal += totalLinha; linhas.push({ id, produto: p, qtd, preco: p.preco, total: totalLinha });
  }
  const taxa = tipo === 'entrega' ? Math.max(0, Number(taxaEntrega) || 0) : 0;
  if (linhas.length && subtotal < pedidoMinimo) avisos.push({ motivo: 'minimo', minimo: pedidoMinimo, falta: pedidoMinimo - subtotal });
  return { linhas, subtotal, taxa, total: subtotal + taxa, qtdItens: linhas.reduce((a, l) => a + l.qtd, 0), avisos };
}
export const itensParaPedido = (carrinho) => Object.entries(carrinho || {}).filter(([, q]) => q >= 1).map(([id, qtd]) => ({ id, qtd: Math.floor(qtd) }));

// ---- erros do servidor -> texto para a pessoa ----
export function mensagemErroPedido(erro, info = {}) {
  switch (erro) {
    case 'sem_estoque': return info.produto ? `"${info.produto}" não tem essa quantidade em estoque${Number.isFinite(Number(info.disponivel)) ? ` (disponível: ${String(info.disponivel).replace('.', ',')})` : ''}. Ajuste o carrinho.` : 'Um item do carrinho não tem estoque suficiente. Ajuste o carrinho.';
    case 'produto_indisponivel': return `${info.produto ? `"${info.produto}"` : 'Um item do carrinho'} não está mais disponível. Tire-o do carrinho e tente de novo.`;
    case 'quantidade_invalida': return 'A quantidade de um item é inválida (de 1 a 99).';
    case 'carrinho_invalido': return 'O carrinho está vazio ou inválido.';
    case 'abaixo_do_minimo': return `O pedido mínimo da loja é ${brlCent(info.minimo)}.`;
    case 'nome_invalido': return 'Digite seu nome (de 2 a 80 letras).';
    case 'telefone_invalido': return 'Digite seu WhatsApp com DDD (ex.: 21 99999-9999).';
    case 'endereco_invalido': return 'Preencha a rua e o bairro para a entrega.';
    case 'tipo_indisponivel': return 'Essa forma de receber não está disponível nesta loja.';
    case 'pagamento_indisponivel': return 'Essa forma de pagamento não está disponível nesta loja.';
    case 'troco_invalido': return 'O valor para troco precisa ser maior ou igual ao total do pedido.';
    case 'muitos_pedidos': return 'Muitos pedidos em pouco tempo. Aguarde alguns minutos e tente de novo.';
    case 'nao_encontrada': return 'Esta loja não está disponível no momento.';
    case 'documento_invalido': return 'Digite um CPF ou CNPJ válido (o banco exige para gerar o pagamento).';
    case 'pedido_expirado': return 'O tempo para pagar esse pedido acabou. Faça o pedido de novo.';
    case 'provedor_indisponivel': return 'O pagamento online não respondeu agora. Tente de novo em instantes ou escolha pagar na loja.';
    case 'provedor_recusou': return info.detalhe ? `O pagamento online recusou: ${info.detalhe}` : 'O pagamento online recusou os dados. Confira e tente de novo.';
    case 'loja_sem_pagamento_online': return 'Esta loja não está recebendo pagamento online agora. Escolha pagar na loja.';
    case 'cobranca_encerrada': return 'Essa cobrança foi encerrada. Faça o pedido de novo.';
    case 'rede': return 'Sem conexão com a loja. Confira a internet e tente de novo.';
    default: return 'Não foi possível enviar o pedido agora. Tente de novo em instantes.';
  }
}

// ---- WhatsApp ----
export function numeroWhatsapp(tel) { const d = soDigitos(tel); if (d.length < 10) return ''; return d.startsWith('55') && d.length >= 12 ? d : `55${d}`; }
export const linkWhatsapp = (tel, texto) => { const n = numeroWhatsapp(tel); return n ? `https://wa.me/${n}?text=${encodeURIComponent(texto)}` : ''; };
const linhaItem = (i) => `• ${i.qtd}x ${i.nome} — ${brlCent(i.preco_centavos * i.qtd)}`;
const enderecoTexto = (e) => e ? [[e.rua, e.numero].filter(Boolean).join(', '), e.complemento, e.bairro, e.cidade].filter(Boolean).join(' - ') + (e.referencia ? ` (ref.: ${e.referencia})` : '') : '';
// Mensagem que o CLIENTE manda para o dono depois de fazer o pedido (o pedido já está salvo na loja; isto é um aviso extra).
export function textoPedidoParaLoja(pedido, { loja = '', cliente = {}, obs = '', troco = 0 } = {}) {
  const L = [`Olá! Acabei de fazer o pedido nº ${pedido.numero}${loja ? ` na loja ${loja}` : ''}.`, ''];
  L.push(...(pedido.itens || []).map(linhaItem), '');
  if (pedido.taxa_entrega) L.push(`Entrega: ${brlCent(pedido.taxa_entrega)}`);
  L.push(`Total: ${brlCent(pedido.total)}`);
  L.push(`Pagamento: ${ROTULO_PAGAMENTO[pedido.pagamento] || pedido.pagamento}${pedido.pagamento === 'dinheiro' && troco > 0 ? ` (troco para ${brlCent(troco)})` : ''}`);
  L.push(pedido.tipo === 'entrega' ? `Entrega em: ${enderecoTexto(cliente.endereco)}` : 'Vou retirar na loja.');
  if (obs) L.push(`Obs.: ${obs}`);
  L.push(`Nome: ${cliente.nome || ''}`);
  return L.join('\n');
}
// Mensagem que o DONO manda para o cliente quando muda a situação do pedido.
export function textoAvisoCliente(p, status, loja = '') {
  const nome = String(p.cliente_nome || '').split(' ')[0] || 'tudo bem';
  const ini = `Olá, ${nome}! Aqui é da ${loja || 'loja'}. Sobre o seu pedido nº ${p.numero}:`;
  switch (status) {
    case 'preparando': return `${ini} já estamos preparando. Avisamos quando estiver pronto!`;
    case 'pronto': return p.tipo === 'entrega' ? `${ini} está pronto e vai sair para entrega. Total: ${brlCent(p.total_centavos)}.` : `${ini} está pronto para retirada. Total: ${brlCent(p.total_centavos)}.`;
    case 'pago': return `${ini} pagamento confirmado. Obrigado! Já vamos separar.`;
    case 'aguardando_pagamento': return `${ini} estamos aguardando a confirmação do pagamento. Total: ${brlCent(p.total_centavos)}.`;
    case 'finalizado': return `${ini} foi finalizado. Obrigado pela preferência!`;
    case 'cancelado': return `${ini} infelizmente precisou ser cancelado. Qualquer dúvida é só responder aqui.`;
    default: return `${ini} recebemos o seu pedido. Total: ${brlCent(p.total_centavos)}. Obrigado!`;
  }
}

// ---- dono: configuração da loja ----
export const LIM = { nome: 60, descricao: 200, area: 200 };
const limpo = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
export const CONFIG_PADRAO = { ativa: false, slug: '', nome: '', descricao: '', logo: '', whatsapp: '', pagamentos: ['pix', 'dinheiro'], retirada: true, entrega: true, taxa_entrega_centavos: 0, pedido_minimo_centavos: 0, area_entrega: '' };
// Logotipo: só imagem (data URL) de até 60.000 caracteres; qualquer outra coisa vira "sem logo".
export const logoValido = (v) => (typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v) && v.length <= 60000 ? v : '');
// Confere e limpa a configuração antes de salvar. Devolve { ok, erros: {campo: código}, valor } (valor já no formato da tabela `lojas`).
export function validarConfigLoja(c) {
  const erros = {}; const x = { ...CONFIG_PADRAO, ...(c || {}) };
  const slug = limparSlugDigitado(x.slug).replace(/-+$/, '');
  if (!slugValido(slug)) erros.slug = 'slug';
  const pagamentos = PAGAMENTOS.filter((p) => (x.pagamentos || []).includes(p));
  if (!pagamentos.length) erros.pagamentos = 'pagamentos';
  if (!x.retirada && !x.entrega) erros.receber = 'receber';
  const wa = soDigitos(x.whatsapp); if (wa && (wa.length < 10 || wa.length > 15)) erros.whatsapp = 'whatsapp';
  const taxa = Math.round(Number(x.taxa_entrega_centavos) || 0); if (taxa < 0 || taxa > 100000) erros.taxa = 'taxa';
  const min = Math.round(Number(x.pedido_minimo_centavos) || 0); if (min < 0 || min > 1000000) erros.minimo = 'minimo';
  if (x.ativa && !limpo(x.nome, LIM.nome)) erros.nome = 'nome';
  return { ok: !Object.keys(erros).length, erros, valor: { ativa: !!x.ativa, slug, nome: limpo(x.nome, LIM.nome), descricao: limpo(x.descricao, LIM.descricao), logo: logoValido(x.logo), whatsapp: wa, pagamentos, retirada: !!x.retirada, entrega: !!x.entrega, taxa_entrega_centavos: taxa, pedido_minimo_centavos: min, area_entrega: limpo(x.area_entrega, LIM.area) } };
}

// ---- dono: pedidos ----
// Quatro grupos para a tela: novos (precisam de atenção), em andamento (preparando + pronto), concluídos e cancelados. Mais recente primeiro.
export function agruparPedidos(pedidos) {
  const g = { novos: [], aguardando: [], andamento: [], finalizados: [], cancelados: [] };
  for (const p of [...(pedidos || [])].sort((a, b) => String(b.criado_em).localeCompare(String(a.criado_em)) || b.numero - a.numero)) {
    (p.status === 'novo' ? g.novos : p.status === 'aguardando_pagamento' ? g.aguardando : ['pago', 'preparando', 'pronto'].includes(p.status) ? g.andamento : p.status === 'finalizado' ? g.finalizados : g.cancelados).push(p);
  }
  return g;
}
// Próximo passo natural: novo/pago -> em preparação -> pronto -> finalizado. "Aguardando pagamento" só sai quando o pagamento é confirmado (ou cancelado).
export const proximoStatus = (s) => ({ novo: 'preparando', pago: 'preparando', preparando: 'pronto', pronto: 'finalizado' }[s] || null);
export const rotuloProximo = (p) => ({ novo: 'Aceitar e preparar', pago: 'Começar a preparar', preparando: p && p.tipo === 'entrega' ? 'Pronto para entrega' : 'Pronto para retirada', pronto: p && p.tipo === 'entrega' ? 'Finalizar (entregue)' : 'Finalizar (retirado)' }[p && p.status] || '');
export const podeCancelar = (s) => ['novo', 'aguardando_pagamento', 'pago', 'preparando', 'pronto'].includes(s);
export const pagamentoPendente = (p) => !!p && (p.pagamento_status === 'pendente' || p.pagamento_status == null) && p.status !== 'cancelado';
// Pedidos que o dono ainda não viu (aparecem destacados e no pontinho do menu). Cancelados não contam.
export const naoVistos = (pedidos) => (pedidos || []).filter((p) => !p.visto_em && p.status !== 'cancelado');
export const contarNovos = (pedidos) => naoVistos(pedidos).length;
// Baixa/devolução de estoque de pedidos pagos (vem de loja_estoque_pendente): soma por produto, com sinal.
export function ajusteDeEstoque(acao, itens) {
  const m = new Map(); const sinal = acao === 'devolver' ? 1 : -1;
  for (const i of itens || []) { const q = Math.trunc(Number(i && i.qtd)); if (i && typeof i.id === 'string' && q > 0) m.set(i.id, (m.get(i.id) || 0) + sinal * q); }
  return m;
}
export const resumoItens = (p) => (p.itens || []).map((i) => `${i.qtd}x ${i.nome}`).join(', ');
