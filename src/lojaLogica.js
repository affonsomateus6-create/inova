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
export const STATUS_PEDIDO = ['novo', 'aguardando_pagamento', 'pago', 'preparando', 'pronto', 'saiu_entrega', 'finalizado', 'cancelado'];
export const ROTULO_STATUS = { novo: 'Novo pedido', aguardando_pagamento: 'Aguardando pagamento', pago: 'Pago', preparando: 'Em preparação', pronto: 'Pronto para retirada', saiu_entrega: 'Saiu para entrega', finalizado: 'Finalizado', cancelado: 'Cancelado' };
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
// Mensagem "já paguei": o cliente avisa a loja, pelo WhatsApp, que pagou o Pix do pedido (a loja confere no banco e confirma).
export function textoPagamentoFeito(pedido, { loja = '', cliente = {} } = {}) {
  const nome = String((cliente && cliente.nome) || '').trim();
  return [`Olá! Já paguei o pedido nº ${pedido.numero}${loja ? ` da loja ${loja}` : ''} por Pix.`, `Valor: ${brlCent(pedido.total)}`, nome ? `Nome: ${nome}` : '', 'Pode conferir o pagamento, por favor? Obrigado!'].filter(Boolean).join('\n');
}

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
    case 'saiu_entrega': return `${ini} saiu para entrega e já está a caminho! Total: ${brlCent(p.total_centavos)}.`;
    case 'pago': return `${ini} pagamento confirmado. Obrigado! Já vamos separar.`;
    case 'aguardando_pagamento': return `${ini} estamos aguardando a confirmação do pagamento. Total: ${brlCent(p.total_centavos)}.`;
    case 'finalizado': return `${ini} foi finalizado. Obrigado pela preferência!`;
    case 'cancelado': return `${ini} infelizmente precisou ser cancelado. Qualquer dúvida é só responder aqui.`;
    default: return `${ini} recebemos o seu pedido. Total: ${brlCent(p.total_centavos)}. Obrigado!`;
  }
}

// ---- dono: configuração da loja ----
export const LIM = { nome: 60, descricao: 200, area: 200, cabecalho: 120, rodape: 200, endereco: 200, horario: 200, bannerTitulo: 60, bannerTexto: 120, capa: 150000, banner: 110000 };
const limpo = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
// ---- 0036: página inicial por seções, cards dos produtos, cabeçalho/rodapé e vantagens (tudo em `pagina`) ----
export const SECOES = { categorias: 'Compre por categoria', vantagens: 'Vantagens', novidades: 'Novidades', mais_vendidos: 'Mais vendidos', produtos: 'Nossos produtos' };
export const SECOES_ORDEM = Object.keys(SECOES);
export const VANTAGENS_PADRAO = [{ titulo: 'Atendimento rápido', texto: 'Tire suas dúvidas pelo WhatsApp' }, { titulo: 'Pagamento fácil', texto: 'Pix, dinheiro ou cartão' }, { titulo: 'Compra segura', texto: 'Seus dados são protegidos' }];
export const CARDS_FORMATOS = { quadrado: 'Quadrado', vertical: 'Vertical' };
export const CARDS_AJUSTES = { recortar: 'Recortar', inteira: 'Inteira' };
export const CARDS_CANTOS = { arredondados: 'Arredondados', retos: 'Retos' };
export const FAIXAS_ESTILO = { claro: 'Claro', marca: 'Cor da marca', escuro: 'Escuro' };
export const PAGINA_PADRAO = { modo: 'personalizada', secoes: SECOES_ORDEM.map((id) => ({ id, ativo: id !== 'vantagens' })), vantagens: [], cards: { formato: 'quadrado', ajuste: 'inteira', cantos: 'arredondados' }, cabecalho: 'claro', rodape: 'claro', faixa_cor: '' };
const em = (obj, v, pad) => (typeof v === 'string' && Object.prototype.hasOwnProperty.call(obj, v) ? v : pad);
// Aceita o que vier (do banco ou da tela) e devolve SEMPRE um objeto completo e válido: seções conhecidas, sem repetir, na ordem dada (as que faltam entram no fim).
// `editando`: usado pela tela do dono — mantém vantagens ainda em branco/sem aparar para dar para digitar; ao salvar e na loja elas são limpas.
export function paginaLimpa(x, editando = false) {
  const p = x && typeof x === 'object' && !Array.isArray(x) ? x : {};
  const vistos = new Set(); const secoes = [];
  for (const e of Array.isArray(p.secoes) ? p.secoes : []) { if (e && typeof e === 'object' && Object.prototype.hasOwnProperty.call(SECOES, e.id) && !vistos.has(e.id)) { vistos.add(e.id); secoes.push({ id: e.id, ativo: e.ativo !== false }); } }
  for (const d of PAGINA_PADRAO.secoes) if (!vistos.has(d.id)) secoes.push({ ...d });
  const lv = (Array.isArray(p.vantagens) ? p.vantagens : []).slice(0, 4).filter((v) => v && typeof v === 'object');
  const vant = editando ? lv.map((v) => ({ titulo: String(v.titulo == null ? '' : v.titulo).slice(0, 40), texto: String(v.texto == null ? '' : v.texto).slice(0, 80) })) : lv.map((v) => ({ titulo: limpo(v.titulo, 40), texto: limpo(v.texto, 80) })).filter((v) => v.titulo);
  const c = p.cards && typeof p.cards === 'object' ? p.cards : {};
  return { modo: p.modo === 'todos' ? 'todos' : 'personalizada', secoes, vantagens: vant,
    cards: { formato: em(CARDS_FORMATOS, c.formato, 'quadrado'), ajuste: em(CARDS_AJUSTES, c.ajuste, 'inteira'), cantos: em(CARDS_CANTOS, c.cantos, 'arredondados') },
    cabecalho: em(FAIXAS_ESTILO, p.cabecalho, 'claro'), rodape: em(FAIXAS_ESTILO, p.rodape, 'claro'), faixa_cor: typeof p.faixa_cor === 'string' && /^#[0-9A-Fa-f]{6}$/.test(p.faixa_cor.trim()) ? p.faixa_cor.trim().toUpperCase() : '' };
}
// Só o que o banco aceita (chaves e valores exatos); vantagens só vão se a pessoa preencheu.
export const paginaParaSalvar = (x) => { const p = paginaLimpa(x); if (!p.faixa_cor) delete p.faixa_cor; return p; };
// Seções que aparecem na loja, na ordem escolhida, já sem as vazias. `dados`: { categorias:[], produtos:[], novidades:[], mais_vendidos:[] } (listas de itens).
export function secoesVisiveis(pagina, dados) {
  const p = paginaLimpa(pagina); if (p.modo !== 'personalizada') return [];
  const d = dados || {};
  return p.secoes.filter((s) => s.ativo).filter((s) => (s.id === 'categorias' ? (d.categorias || []).length > 1 : s.id === 'vantagens' ? (p.vantagens.length || VANTAGENS_PADRAO.length) > 0 : s.id === 'produtos' ? true : (d[s.id] || []).length > 0)).map((s) => s.id);
}
// Vantagens que aparecem: as da pessoa ou, se não escreveu nenhuma, três de exemplo (ela pode editar).
export const vantagensDaLoja = (pagina) => { const p = paginaLimpa(pagina); return p.vantagens.length ? p.vantagens : VANTAGENS_PADRAO; };
// Move a seção `id` uma posição para cima (-1) ou para baixo (+1).
export function moverSecao(pagina, id, delta) {
  const p = paginaLimpa(pagina, true); const i = p.secoes.findIndex((s) => s.id === id); const j = i + delta;
  if (i < 0 || j < 0 || j >= p.secoes.length) return p;
  const secoes = p.secoes.slice(); [secoes[i], secoes[j]] = [secoes[j], secoes[i]]; return { ...p, secoes };
}
export const ligarSecao = (pagina, id, ativo) => { const p = paginaLimpa(pagina, true); return { ...p, secoes: p.secoes.map((s) => (s.id === id ? { ...s, ativo: !!ativo } : s)) }; };
// Cores do cabeçalho/rodapé conforme o estilo escolhido.
export function coresFaixa(estilo, corMarca) {
  if (estilo === 'marca') return { fundo: corMarca, texto: corDoTextoSobre(corMarca) };
  if (estilo === 'escuro') return { fundo: '#1F1B33', texto: '#FFFFFF' };
  return { fundo: '', texto: '' };
}
// ---- aparência da loja (0034): cores, fonte, layout, estilo dos produtos, textos, capa e banners ----
export const TEMA_PADRAO = { cor_principal: '#7C3AED', cor_botao: '#7C3AED', cor_fundo: '#FFFFFF', fonte: 'padrao', layout: 'classico', estilo_produtos: 'grade', texto_cabecalho: '', texto_rodape: '', capa: '', endereco_loja: '', horario: '', instagram: '', banners: [], pagina: PAGINA_PADRAO };
export const FONTES = { padrao: { rotulo: 'Padrão', css: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }, serifada: { rotulo: 'Clássica (serifada)', css: "Georgia, 'Times New Roman', Times, serif" }, arredondada: { rotulo: 'Arredondada', css: "'Trebuchet MS', 'Segoe UI', 'Arial Rounded MT Bold', 'Helvetica Neue', Arial, sans-serif" }, condensada: { rotulo: 'Compacta', css: "'Arial Narrow', 'Roboto Condensed', 'Helvetica Neue', Arial, sans-serif" } };
export const LAYOUTS = { classico: 'Clássico', compacto: 'Compacto', centralizado: 'Centralizado' };
export const ESTILOS_PRODUTOS = { grade: 'Grade (2 colunas)', lista: 'Lista', grande: 'Cartões grandes' };

export const corValida = (v, padrao) => (typeof v === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v.trim()) ? v.trim().toUpperCase() : padrao);
const imagemValida = (v, max) => (typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v) && v.length <= max ? v : '');
export const capaValida = (v) => imagemValida(v, LIM.capa);
export const instagramLimpo = (v) => String(v == null ? '' : v).trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/[/?#].*$/, '').slice(0, 30);
export const instagramValido = (v) => /^[A-Za-z0-9._]{0,30}$/.test(v);
// Até 3 banners { imagem, titulo, texto }. Banner sem imagem válida é descartado.
export function bannersLimpos(b) {
  if (!Array.isArray(b)) return [];
  const r = [];
  for (const x of b) { if (r.length >= 3 || !x || typeof x !== 'object') continue; const imagem = imagemValida(x.imagem, LIM.banner); if (!imagem) continue; r.push({ imagem, titulo: limpo(x.titulo, LIM.bannerTitulo), texto: limpo(x.texto, LIM.bannerTexto) }); }
  return r;
}
// Tema pronto para a tela (aceita o tema parcial que vem de loja_publica e preenche o resto com o padrão).
export function temaDaLoja(t) {
  const x = t && typeof t === 'object' ? t : {};
  return { cor_principal: corValida(x.cor_principal, TEMA_PADRAO.cor_principal), cor_botao: corValida(x.cor_botao, TEMA_PADRAO.cor_botao), cor_fundo: corValida(x.cor_fundo, TEMA_PADRAO.cor_fundo), fonte: FONTES[x.fonte] ? x.fonte : 'padrao', layout: LAYOUTS[x.layout] ? x.layout : 'classico', estilo_produtos: ESTILOS_PRODUTOS[x.estilo_produtos] ? x.estilo_produtos : 'grade', texto_cabecalho: limpo(x.texto_cabecalho, LIM.cabecalho), texto_rodape: limpo(x.texto_rodape, LIM.rodape), pagina: paginaLimpa(x.pagina) };
}
// Cor do texto que lê bem sobre uma cor de fundo (preto ou branco), pelo brilho percebido.
export function corDoTextoSobre(hex) {
  const h = corValida(hex, '#7C3AED'); const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255 > 0.62 ? '#1F1B33' : '#FFFFFF';
}
export const CONFIG_PADRAO = { ativa: false, slug: '', nome: '', descricao: '', logo: '', whatsapp: '', pagamentos: ['pix', 'dinheiro'], retirada: true, entrega: true, taxa_entrega_centavos: 0, pedido_minimo_centavos: 0, area_entrega: '', ...TEMA_PADRAO };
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
  for (const k of ['cor_principal', 'cor_botao', 'cor_fundo']) if (x[k] && !/^#[0-9A-Fa-f]{6}$/.test(String(x[k]).trim())) erros.cor = 'cor';
  const insta = instagramLimpo(x.instagram); if (!instagramValido(insta)) erros.instagram = 'instagram';
  return { ok: !Object.keys(erros).length, erros, valor: { ativa: !!x.ativa, slug, nome: limpo(x.nome, LIM.nome), descricao: limpo(x.descricao, LIM.descricao), logo: logoValido(x.logo), whatsapp: wa, pagamentos, retirada: !!x.retirada, entrega: !!x.entrega, taxa_entrega_centavos: taxa, pedido_minimo_centavos: min, area_entrega: limpo(x.area_entrega, LIM.area), ...temaDaLoja(x), pagina: paginaParaSalvar(x.pagina), capa: capaValida(x.capa), endereco_loja: limpo(x.endereco_loja, LIM.endereco), horario: limpo(x.horario, LIM.horario), instagram: instagramValido(insta) ? insta : '', banners: bannersLimpos(x.banners) } };
}

// ---- dono: pedidos ----
// Quatro grupos para a tela: novos (precisam de atenção), em andamento (preparando + pronto), concluídos e cancelados. Mais recente primeiro.
export function agruparPedidos(pedidos) {
  const g = { novos: [], aguardando: [], andamento: [], finalizados: [], cancelados: [] };
  for (const p of [...(pedidos || [])].sort((a, b) => String(b.criado_em).localeCompare(String(a.criado_em)) || b.numero - a.numero)) {
    (p.status === 'novo' ? g.novos : p.status === 'aguardando_pagamento' ? g.aguardando : ['pago', 'preparando', 'pronto', 'saiu_entrega'].includes(p.status) ? g.andamento : p.status === 'finalizado' ? g.finalizados : g.cancelados).push(p);
  }
  return g;
}
// Próximo passo natural: novo/pago -> em preparação -> pronto -> finalizado. "Aguardando pagamento" só sai quando o pagamento é confirmado (ou cancelado).
export const proximoStatus = (s, p) => ({ novo: 'preparando', pago: 'preparando', preparando: 'pronto', pronto: p && p.tipo === 'entrega' ? 'saiu_entrega' : 'finalizado', saiu_entrega: 'finalizado' }[s] || null);
export const rotuloProximo = (p) => ({ novo: 'Aceitar e preparar', pago: 'Começar a preparar', preparando: p && p.tipo === 'entrega' ? 'Pronto para entrega' : 'Pronto para retirada', pronto: p && p.tipo === 'entrega' ? 'Saiu para entrega' : 'Finalizar (retirado)', saiu_entrega: 'Finalizar (entregue)' }[p && p.status] || '');
export const podeCancelar = (s) => ['novo', 'aguardando_pagamento', 'pago', 'preparando', 'pronto', 'saiu_entrega'].includes(s);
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


// =====================================================================================================================
// INTEGRAÇÃO COM O RESTANTE DO INOVA: pedido da loja pago vira VENDA (origem "loja"), com cliente e histórico de estoque.
// O banco só ANOTA o que falta aplicar (loja_estoque_pendente); quem grava a venda é o app do dono, uma única vez por pedido
// (o banco libera cada baixa uma vez só, e a venda tem id fixo `L:<pedido>:<produto>`, então nunca duplica).
// Taxa de entrega NÃO entra como venda (não é produto; costuma ser repassada ao entregador): fica visível no pedido.
// =====================================================================================================================
export const FORMA_VENDA = { pix: 'Pix', pix_online: 'Pix', dinheiro: 'Dinheiro', cartao: 'Cartão', cartao_online: 'Cartão' };
export const operacaoDoPedido = (id) => `L:${id}`;
const dois = (n) => String(n).padStart(2, '0');
// Data e hora (do aparelho do dono) de um instante ISO. Sem instante válido, usa agora.
export function dataHoraLocal(iso, agora = new Date()) {
  let d = iso ? new Date(iso) : agora; if (Number.isNaN(d.getTime())) d = agora;
  return { data: `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`, hora: `${dois(d.getHours())}:${dois(d.getMinutes())}` };
}
// Telefone → só dígitos, sem o 55 do país (compara celular de 10/11 dígitos).
export const telefoneNacional = (tel) => { const d = soDigitos(tel); return d.length > 11 && d.startsWith('55') ? d.slice(2) : d; };
// Cliente já cadastrado com o mesmo telefone (compara os 10 últimos dígitos: com ou sem o 9 inicial do celular o resto casa).
export function acharClientePorTelefone(clientes, tel) {
  const n = telefoneNacional(tel); if (n.length < 10) return null;
  const fim = n.slice(-8);
  return (clientes || []).find((c) => { const m = telefoneNacional(c && c.telefone); return m.length >= 8 && m.slice(-8) === fim && (m.length < 10 || n.length < 10 || m.slice(0, 2) === n.slice(0, 2)); }) || null;
}
export const enderecoDoPedidoTexto = (e) => (e && typeof e === 'object' ? [[e.rua, e.numero].filter(Boolean).join(', '), e.complemento, e.bairro, e.cidade].filter(Boolean).join(' - ') : '');
// Cadastro novo de cliente a partir do pedido (o app dá o id).
export function clienteDoPedido(ped, { id, agora = new Date() }) {
  const { data } = dataHoraLocal(null, agora);
  return { id, nome: String(ped.cliente_nome || '').trim() || 'Cliente da loja', telefone: soDigitos(ped.cliente_telefone), endereco: enderecoDoPedidoTexto(ped.endereco), cpf: '', observacoes: 'Cadastrado pela loja online', foto: '', dataCadastro: data };
}
// Uma venda por produto (mesmo formato do app), todas ligadas por operacaoId. Preço = o que o cliente pagou (já veio do banco).
export function vendasDoPedido(ped, { clienteId = '', produtos = [], agora = new Date() } = {}) {
  const op = operacaoDoPedido(ped.id); const { data, hora } = dataHoraLocal(ped.pago_em, agora);
  const forma = FORMA_VENDA[ped.pagamento] || 'Dinheiro';
  const por = new Map(); for (const i of ped.itens || []) { const q = Math.trunc(Number(i && i.qtd)); if (i && typeof i.id === 'string' && q > 0) { const a = por.get(i.id) || { qtd: 0, preco: Math.round(Number(i.preco_centavos) || 0) }; a.qtd += q; por.set(i.id, a); } }
  const vendas = []; const movimentos = [];
  for (const [produtoId, a] of por) {
    const pr = (produtos || []).find((x) => x.id === produtoId); const antes = pr ? Number(pr.estoque) || 0 : 0;
    vendas.push({ id: `${op}:${produtoId}`, clienteId, produtoId, quantidade: a.qtd, valorUnitario: a.preco / 100, desconto: 0, formaPagamento: forma, data, hora, valorTotal: (a.preco * a.qtd) / 100, operacaoId: op, origem: 'loja', pedidoLoja: ped.numero, pedidoLojaId: ped.id });
    if (pr) movimentos.push({ id: `S:${op}:${produtoId}`, produtoId, tipo: 'saida', origem: 'loja', quantidade: a.qtd, saldoAntes: antes, saldoDepois: Math.max(0, antes - a.qtd), operacaoId: op, data, hora });
  }
  return { operacaoId: op, vendas, movimentos, totalCentavos: vendas.reduce((t, v) => t + Math.round(v.valorTotal * 100), 0) };
}
// Pedido cancelado/estornado depois de baixado: a venda some (nunca aconteceu) e o estoque volta (movimento de entrada).
export const semVendasDoPedido = (sales, pedidoId) => (sales || []).filter((v) => v.operacaoId !== operacaoDoPedido(pedidoId));
export function movimentosDevolucao(ped, { produtos = [], agora = new Date() } = {}) {
  const op = operacaoDoPedido(ped.id); const { data, hora } = dataHoraLocal(null, agora); const aj = ajusteDeEstoque('devolver', ped.itens);
  return [...aj].map(([produtoId, q]) => { const pr = (produtos || []).find((x) => x.id === produtoId); const antes = pr ? Number(pr.estoque) || 0 : 0; return pr ? { id: `E:${op}:${produtoId}`, produtoId, tipo: 'entrada', origem: 'estorno_loja', quantidade: q, saldoAntes: antes, saldoDepois: antes + q, operacaoId: op + ':estorno', data, hora } : null; }).filter(Boolean);
}
// Separação das vendas por canal (relatórios): presencial (balcão, caixa com leitor, fiado...) x loja online.
export const ehVendaDaLoja = (v) => !!v && v.origem === 'loja';
export function totaisPorCanal(sales) {
  const t = { presencial: { vendas: 0, valor: 0, itens: 0 }, loja: { vendas: 0, valor: 0, itens: 0 } };
  const ops = { presencial: new Set(), loja: new Set() };
  for (const v of sales || []) { const k = ehVendaDaLoja(v) ? 'loja' : 'presencial'; t[k].valor += Number(v.valorTotal) || 0; t[k].itens += Number(v.quantidade) || 0; ops[k].add(v.operacaoId || v.id); }
  t.presencial.vendas = ops.presencial.size; t.loja.vendas = ops.loja.size;
  return t;
}

// ---- cores da loja: mistura de duas cores e variáveis CSS usadas pela página do cliente e pela prévia do dono ----
export function misturar(a, b, t) {
  const A = corValida(a, '#000000'), B = corValida(b, '#000000'); const f = (h, i) => parseInt(h.slice(i, i + 2), 16);
  return '#' + [1, 3, 5].map((i) => Math.round(f(A, i) * (1 - t) + f(B, i) * t).toString(16).padStart(2, '0')).join('').toUpperCase();
}
export function variaveisDoTema(t) {
  const x = temaDaLoja(t); const [r, g, b] = [1, 3, 5].map((i) => parseInt(x.cor_botao.slice(i, i + 2), 16));
  return { '--lj-cor': x.cor_principal, '--lj-escura': misturar(x.cor_principal, '#000000', 0.25), '--lj-suave': misturar(x.cor_principal, '#FFFFFF', 0.88), '--lj-txtcor': corDoTextoSobre(x.cor_principal),
    '--lj-btn': x.cor_botao, '--lj-txtbtn': corDoTextoSobre(x.cor_botao), '--lj-sombra': `rgba(${r},${g},${b},.35)`, '--lj-fundo': x.cor_fundo, '--lj-fundo2': misturar(x.cor_fundo, '#6B6580', 0.07), '--lj-fonte': FONTES[x.fonte].css };
}
