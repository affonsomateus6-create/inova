// LOJA ONLINE — regras puras (src/lojaLogica.js): endereço, catálogo, carrinho, totais, textos do WhatsApp, configuração e pedidos.
import * as L from '../src/lojaLogica.js';
let ok = 0, falhas = 0; const check = (c, n) => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n); } };

// ---- endereço ----
check(L.slugDeNome('Mercadinho do Zé!') === 'mercadinho-do-ze', 'slugDeNome tira acento e símbolos');
check(L.slugDeNome('  --Loja  da   Maria--  ') === 'loja-da-maria', 'slugDeNome limpa espaços e hífens das pontas');
check(L.slugDeNome('!!') === '' && L.slugDeNome('a') === '' && L.slugDeNome('') === '' && L.slugDeNome(null) === '', 'slugDeNome vazio quando sobra pouco');
check(L.slugDeNome('x'.repeat(80)).length <= 40 && L.slugValido(L.slugDeNome('x'.repeat(80))), 'slugDeNome limita o tamanho e continua válido');
for (const s of ['abc', 'mercado-ze', 'a1b', 'loja-123']) check(L.slugValido(s), `slug válido: ${s}`);
for (const s of ['ab', '-abc', 'abc-', 'a--b', 'ABC', 'a b', 'a_b', 'a/b', '../x', 'x'.repeat(41), '', null, undefined, 12]) check(!L.slugValido(s), `slug inválido: ${String(s).slice(0, 12)}`);
check(L.limparSlugDigitado('Loja Do Zé') === 'loja-do-ze' && L.limparSlugDigitado('--A__B') === 'a-b', 'limparSlugDigitado');
check(L.urlDaLoja('mercado-ze', 'https://x.com/') === 'https://x.com/loja/mercado-ze' && L.urlDaLoja('mercado-ze') === 'https://inova-blue.vercel.app/loja/mercado-ze', 'urlDaLoja com e sem origem');
check(L.urlDaLoja('inválido!') === '', 'urlDaLoja vazia para slug inválido');
check(L.slugDoCaminho('/loja/mercado-ze') === 'mercado-ze' && L.slugDoCaminho('/loja/Mercado-ZE/') === 'mercado-ze', 'slugDoCaminho aceita barra final e maiúscula');
for (const c of ['/', '/loja', '/loja/', '/loja/a', '/loja/a/b', '/outra/mercado', '/loja/ab c', '/loja/../x', '', null, undefined, '/loja/' + 'x'.repeat(41)]) check(L.slugDoCaminho(c) === null, `slugDoCaminho null: ${String(c).slice(0, 20)}`);

// ---- dinheiro ----
check(L.reaisParaCent('12,50') === 1250 && L.reaisParaCent('1.234,56') === 123456 && L.reaisParaCent('0') === 0 && L.reaisParaCent('') === 0 && L.reaisParaCent('abc') === 0 && L.reaisParaCent('-5') === 0, 'reaisParaCent');
check(L.centParaCampo(1250) === '12,50' && L.centParaCampo(0) === '0,00' && L.centParaCampo(undefined) === '0,00', 'centParaCampo');
check(L.brlCent(1250).replace(/\s/g, ' ') === 'R$ 12,50' && L.brlCent(0).replace(/\s/g, ' ') === 'R$ 0,00', 'brlCent');

// ---- catálogo ----
const P = [
  { id: 'a', nome: 'Água 500ml', categoria: 'Bebidas', marca: 'Cristal', preco: 300, estoque: 10 },
  { id: 'b', nome: 'Coca-Cola 2L', categoria: 'Bebidas', marca: 'Coca-Cola', preco: 1000, estoque: 3 },
  { id: 'c', nome: 'Arroz 5kg', categoria: 'Mercearia', marca: '', preco: 2500, estoque: 0 },
  { id: 'd', nome: 'Sabão', categoria: 'Outros', marca: '', preco: 500, estoque: 1 },
  { id: 'e', nome: 'Açúcar', categoria: 'Mercearia', marca: 'União', preco: 450, estoque: 5 },
  { id: 'f', nome: 'Água de coco', categoria: 'Bebidas', marca: '', preco: 600, estoque: 2 },
];
const g = L.agruparPorCategoria(P);
check(g.map((x) => x.categoria).join() === 'Bebidas,Mercearia,Outros', 'categorias em ordem e "Outros" por último');
check(g[0].itens.map((i) => i.id).join() === 'a,f,b', 'itens da categoria em ordem de nome (acento ok)');
check(L.agruparPorCategoria([]).length === 0 && L.agruparPorCategoria(null).length === 0, 'catálogo vazio');
check(L.agruparPorCategoria([{ id: 'x', nome: 'Sem cat' }])[0].categoria === 'Outros', 'sem categoria cai em Outros');
check(L.filtrarCatalogo(P, { busca: 'agua' }).map((p) => p.id).join() === 'a,f', 'busca sem acento acha "Água"');
check(L.filtrarCatalogo(P, { busca: 'COCA 2l' }).map((p) => p.id).join() === 'b', 'busca com várias palavras e maiúsculas');
check(L.filtrarCatalogo(P, { busca: 'uniao' }).map((p) => p.id).join() === 'e', 'busca acha pela marca');
check(L.filtrarCatalogo(P, { categoria: 'Mercearia' }).length === 2 && L.filtrarCatalogo(P, { busca: 'zzz' }).length === 0 && L.filtrarCatalogo(P).length === 6, 'filtro por categoria / sem resultado / sem filtro');
check(L.disponivel(P[0]) && !L.disponivel(P[2]) && !L.disponivel(null), 'disponivel');
check(L.maximoDoItem({ estoque: 500 }) === 99 && L.maximoDoItem({ estoque: 3.7 }) === 3 && L.maximoDoItem({ estoque: -2 }) === 0 && L.maximoDoItem({ estoque: 'x' }) === 0 && L.maximoDoItem(null) === 0, 'maximoDoItem (teto 99, inteiro, nunca negativo)');

// ---- carrinho ----
let c = {};
c = L.somarQtd(c, P[1]); c = L.somarQtd(c, P[1]); check(c.b === 2, 'somar dois');
c = L.somarQtd(c, P[1], 10); check(c.b === 3, 'não passa do estoque (3)');
const c0 = c; c = L.definirQtd(c, P[1], 0); check(!('b' in c) && c0.b === 3, 'definir 0 tira do carrinho sem alterar o anterior');
c = L.definirQtd({}, P[2], 5); check(Object.keys(c).length === 0, 'produto sem estoque não entra');
c = L.definirQtd({}, P[0], 2.9); check(c.a === 2, 'quantidade quebrada vira inteira');
c = L.definirQtd({}, P[0], -4); check(Object.keys(c).length === 0, 'quantidade negativa não entra');
c = L.definirQtd({}, P[0], 'abc'); check(Object.keys(c).length === 0, 'quantidade texto não entra');
check(L.qtdNoCarrinho({ a: 2, b: 1 }) === 3 && L.qtdNoCarrinho(null) === 0, 'qtdNoCarrinho');
let r = L.resumoCarrinho({ a: 2, b: 1 }, P, { tipo: 'retirada' });
check(r.subtotal === 1600 && r.taxa === 0 && r.total === 1600 && r.qtdItens === 3 && r.linhas.length === 2 && r.avisos.length === 0, 'resumo: retirada sem taxa');
r = L.resumoCarrinho({ a: 2, b: 1 }, P, { tipo: 'entrega', taxaEntrega: 500 });
check(r.taxa === 500 && r.total === 2100, 'resumo: entrega soma a taxa');
r = L.resumoCarrinho({ a: 1 }, P, { tipo: 'retirada', taxaEntrega: 500, pedidoMinimo: 1000 });
check(r.taxa === 0 && r.avisos.some((x) => x.motivo === 'minimo' && x.falta === 700), 'resumo: aviso de pedido mínimo com quanto falta');
r = L.resumoCarrinho({ zz: 2, a: 1 }, P); check(r.linhas.length === 1 && r.avisos.some((x) => x.motivo === 'sumiu' && x.id === 'zz'), 'resumo: produto que sumiu vira aviso');
r = L.resumoCarrinho({ b: 5 }, P); check(r.avisos.some((x) => x.motivo === 'estoque' && x.disponivel === 3), 'resumo: estoque diminuiu vira aviso');
r = L.resumoCarrinho({}, P, { pedidoMinimo: 1000 }); check(r.linhas.length === 0 && r.total === 0 && r.avisos.length === 0, 'carrinho vazio não reclama do mínimo');
check(JSON.stringify(L.itensParaPedido({ a: 2, b: 0, c: 1.9 })) === JSON.stringify([{ id: 'a', qtd: 2 }, { id: 'c', qtd: 1 }]), 'itensParaPedido manda só id e quantidade (nunca preço)');
check(!JSON.stringify(L.itensParaPedido({ a: 2 })).includes('preco'), 'itensParaPedido sem preço');

// ---- mensagens de erro ----
for (const e of ['sem_estoque', 'produto_indisponivel', 'quantidade_invalida', 'carrinho_invalido', 'abaixo_do_minimo', 'nome_invalido', 'telefone_invalido', 'endereco_invalido', 'tipo_indisponivel', 'pagamento_indisponivel', 'troco_invalido', 'muitos_pedidos', 'nao_encontrada', 'rede', 'xyz', undefined]) {
  const m = L.mensagemErroPedido(e, {}); check(typeof m === 'string' && m.length > 10 && !/undefined|null|NaN|\[object/.test(m), `mensagem de erro legível: ${e}`);
}
check(L.mensagemErroPedido('sem_estoque', { produto: 'Coca', disponivel: 2.5 }).includes('"Coca"') && L.mensagemErroPedido('sem_estoque', { produto: 'Coca', disponivel: 2.5 }).includes('2,5'), 'erro de estoque cita produto e quantidade');
check(L.mensagemErroPedido('abaixo_do_minimo', { minimo: 2000 }).replace(/\s/g, ' ').includes('R$ 20,00'), 'erro de mínimo cita o valor');

// ---- WhatsApp ----
check(L.numeroWhatsapp('(21) 99999-1234') === '5521999991234' && L.numeroWhatsapp('5521999991234') === '5521999991234' && L.numeroWhatsapp('999') === '' && L.numeroWhatsapp(null) === '', 'numeroWhatsapp põe 55 e rejeita curto');
check(L.linkWhatsapp('21999991234', 'olá & tudo?') === 'https://wa.me/5521999991234?text=ol%C3%A1%20%26%20tudo%3F' && L.linkWhatsapp('1', 'x') === '', 'linkWhatsapp codifica o texto');
const ped = { numero: 7, itens: [{ nome: 'Água', qtd: 2, preco_centavos: 300 }, { nome: 'Coca', qtd: 1, preco_centavos: 1000 }], taxa_entrega: 500, total: 2100, pagamento: 'dinheiro', tipo: 'entrega' };
{ const pg = L.textoPagamentoFeito({ numero: 7, total: 4590 }, { loja: 'Mercado', cliente: { nome: 'Ana' } }); check(/pedido nº 7/.test(pg) && /Mercado/.test(pg) && /R\$\s?45,90/.test(pg) && /Nome: Ana/.test(pg) && /Pix/.test(pg), 'textoPagamentoFeito: avisa que pagou o Pix com número, valor e nome'); check(!/Nome:/.test(L.textoPagamentoFeito({ numero: 1, total: 100 }, {})), 'textoPagamentoFeito: sem nome não inventa linha de nome'); }
const tx = L.textoPedidoParaLoja(ped, { loja: 'Mercado', cliente: { nome: 'Ana', endereco: { rua: 'Rua A', numero: '10', bairro: 'Centro', referencia: 'portão azul' } }, obs: 'sem gelo', troco: 5000 }).replace(/ /g, ' ');
check(tx.includes('nº 7') && tx.includes('2x Água') && tx.includes('R$ 6,00') && tx.includes('Total: R$ 21,00') && tx.includes('troco para R$ 50,00') && tx.includes('Rua A, 10') && tx.includes('portão azul') && tx.includes('Obs.: sem gelo') && tx.includes('Nome: Ana'), 'texto do pedido para a loja tem tudo');
check(L.textoPedidoParaLoja({ ...ped, tipo: 'retirada', taxa_entrega: 0, pagamento: 'pix' }, {}).includes('retirar na loja') && !L.textoPedidoParaLoja({ ...ped, tipo: 'retirada', taxa_entrega: 0 }, {}).includes('Entrega:'), 'retirada: sem linha de entrega');
for (const s of ['novo', 'pago', 'preparando', 'pronto', 'finalizado', 'cancelado']) { const m = L.textoAvisoCliente({ numero: 3, cliente_nome: 'Maria Souza', tipo: 'retirada', total_centavos: 1000 }, s, 'Mercado'); check(m.includes('Olá, Maria!') && m.includes('nº 3') && !/undefined|null/.test(m), `aviso ao cliente: ${s}`); }
check(L.textoAvisoCliente({ numero: 1, cliente_nome: 'A', tipo: 'entrega', total_centavos: 100 }, 'pronto').includes('entrega') && L.textoAvisoCliente({ numero: 1, cliente_nome: 'A', tipo: 'retirada', total_centavos: 100 }, 'pronto').includes('retirada'), 'aviso "pronto" muda com entrega/retirada');

// ---- configuração ----
let v = L.validarConfigLoja({ slug: 'Mercado Ze', nome: '  Mercado  do Zé ', whatsapp: '(21) 99999-1234', pagamentos: ['pix', 'dinheiro', 'hack'], retirada: true, entrega: false, ativa: true });
check(v.ok && v.valor.slug === 'mercado-ze' && v.valor.nome === 'Mercado do Zé' && v.valor.whatsapp === '21999991234' && v.valor.pagamentos.join() === 'pix,dinheiro', 'configuração válida é limpa (slug, nome, telefone, pagamentos)');
check(!L.validarConfigLoja({ slug: 'a', nome: 'x' }).ok && L.validarConfigLoja({ slug: 'a' }).erros.slug === 'slug', 'slug curto é recusado');
check(L.validarConfigLoja({ slug: 'loja-x', pagamentos: [] }).erros.pagamentos === 'pagamentos', 'sem pagamento é recusado');
check(L.validarConfigLoja({ slug: 'loja-x', retirada: false, entrega: false }).erros.receber === 'receber', 'sem retirada e sem entrega é recusado');
check(L.validarConfigLoja({ slug: 'loja-x', whatsapp: '123' }).erros.whatsapp === 'whatsapp' && L.validarConfigLoja({ slug: 'loja-x', whatsapp: '' }).ok, 'WhatsApp curto recusado; vazio permitido');
check(L.validarConfigLoja({ slug: 'loja-x', taxa_entrega_centavos: 100001 }).erros.taxa === 'taxa' && L.validarConfigLoja({ slug: 'loja-x', taxa_entrega_centavos: -1 }).erros.taxa === 'taxa' && L.validarConfigLoja({ slug: 'loja-x', taxa_entrega_centavos: 100000 }).ok, 'taxa de 0 a R$ 1.000');
check(L.validarConfigLoja({ slug: 'loja-x', pedido_minimo_centavos: 1000001 }).erros.minimo === 'minimo', 'mínimo até R$ 10.000');
check(L.validarConfigLoja({ slug: 'loja-x', ativa: true, nome: '   ' }).erros.nome === 'nome' && L.validarConfigLoja({ slug: 'loja-x', ativa: false, nome: '' }).ok, 'loja aberta precisa de nome; fechada não');
const longo = L.validarConfigLoja({ slug: 'loja-x', nome: 'n'.repeat(100), descricao: 'd'.repeat(500), area_entrega: 'a'.repeat(500) }).valor;
check(longo.nome.length === 60 && longo.descricao.length === 200 && longo.area_entrega.length === 200, 'textos longos são cortados nos limites do banco');
check(L.validarConfigLoja(null).erros.slug === 'slug' && L.validarConfigLoja(undefined).ok === false, 'config nula não quebra');
check(L.validarConfigLoja({ slug: 'loja-x', nome: 'A\u0000B\nC' }).valor.nome === 'A B C', 'caracteres de controle viram espaço');

// ---- pedidos (8 situações) ----
check(JSON.stringify(L.STATUS_PEDIDO) === JSON.stringify(['novo', 'aguardando_pagamento', 'pago', 'preparando', 'pronto', 'saiu_entrega', 'finalizado', 'cancelado']), '8 situações na ordem pedida');
check(L.ROTULO_STATUS.novo === 'Novo pedido' && L.ROTULO_STATUS.aguardando_pagamento === 'Aguardando pagamento' && L.ROTULO_STATUS.pago === 'Pago' && L.ROTULO_STATUS.preparando === 'Em preparação' && L.ROTULO_STATUS.pronto === 'Pronto para retirada' && L.ROTULO_STATUS.saiu_entrega === 'Saiu para entrega' && L.ROTULO_STATUS.finalizado === 'Finalizado' && L.ROTULO_STATUS.cancelado === 'Cancelado', 'rótulos das 8 situações');
const PD = [
  { id: '1', numero: 1, status: 'novo', criado_em: '2026-12-15T10:00:00Z' }, { id: '2', numero: 2, status: 'preparando', criado_em: '2026-12-15T11:00:00Z', visto_em: 'x' },
  { id: '3', numero: 3, status: 'pronto', criado_em: '2026-12-15T12:00:00Z', visto_em: 'x' }, { id: '4', numero: 4, status: 'finalizado', criado_em: '2026-12-14T12:00:00Z', visto_em: 'x' },
  { id: '5', numero: 5, status: 'cancelado', criado_em: '2026-12-13T12:00:00Z' }, { id: '6', numero: 6, status: 'novo', criado_em: '2026-12-15T13:00:00Z' },
  { id: '7', numero: 7, status: 'aguardando_pagamento', criado_em: '2026-12-15T09:00:00Z' }, { id: '8', numero: 8, status: 'pago', criado_em: '2026-12-15T08:00:00Z', visto_em: 'x' },
];
const ag = L.agruparPedidos(PD);
check(ag.novos.map((p) => p.id).join() === '6,1' && ag.aguardando.map((p) => p.id).join() === '7' && ag.andamento.map((p) => p.id).join() === '3,2,8' && ag.finalizados.length === 1 && ag.cancelados.length === 1, 'pedidos agrupados e mais recente primeiro');
check(PD[0].id === '1', 'agruparPedidos não mexe na lista original');
check(L.agruparPedidos(null).novos.length === 0, 'agruparPedidos vazio');
check(L.proximoStatus('novo') === 'preparando' && L.proximoStatus('pago') === 'preparando' && L.proximoStatus('preparando') === 'pronto' && L.proximoStatus('pronto') === 'finalizado' && L.proximoStatus('aguardando_pagamento') === null && L.proximoStatus('finalizado') === null && L.proximoStatus('cancelado') === null && L.proximoStatus('x') === null, 'fluxo: novo/pago → preparação → pronto → finalizado; aguardando pagamento só sai pagando');
check(L.podeCancelar('novo') && L.podeCancelar('aguardando_pagamento') && L.podeCancelar('pago') && L.podeCancelar('pronto') && !L.podeCancelar('finalizado') && !L.podeCancelar('cancelado'), 'só cancela pedido em aberto');
check(L.rotuloProximo({ status: 'preparando', tipo: 'entrega' }) === 'Pronto para entrega' && L.rotuloProximo({ status: 'preparando', tipo: 'retirada' }) === 'Pronto para retirada' && L.rotuloProximo({ status: 'pronto', tipo: 'retirada' }) === 'Finalizar (retirado)' && L.rotuloProximo({ status: 'finalizado' }) === '', 'rótulo do botão');
check(!L.pagamentoPendente({ status: 'cancelado', pagamento_status: 'estornado' }) && !L.pagamentoPendente({ status: 'finalizado', pagamento_status: 'estornado' }), 'pagamento estornado não é "pendente"');
check(L.pagamentoPendente({ status: 'novo', pagamento_status: 'pendente' }) && !L.pagamentoPendente({ status: 'novo', pagamento_status: 'pago' }) && !L.pagamentoPendente({ status: 'cancelado', pagamento_status: 'pendente' }) && !L.pagamentoPendente(null), 'pagamentoPendente');
check(L.naoVistos(PD).map((p) => p.id).join() === '1,6,7' && L.contarNovos(PD) === 3 && L.contarNovos(null) === 0, 'não vistos = sem visto_em e não cancelados (cancelado 5 fica de fora)');
check(L.resumoItens({ itens: [{ qtd: 2, nome: 'Água' }, { qtd: 1, nome: 'Coca' }] }) === '2x Água, 1x Coca' && L.resumoItens({}) === '', 'resumoItens');
// ---- estoque: sinal e soma por produto ----
const aj = L.ajusteDeEstoque('baixar', [{ id: 'a', qtd: 2 }, { id: 'a', qtd: 1 }, { id: 'b', qtd: 4 }, { id: 'c', qtd: 0 }, { id: 'd', qtd: -3 }, { id: 5, qtd: 1 }, null]);
check(aj.get('a') === -3 && aj.get('b') === -4 && aj.size === 2, 'baixa soma por produto e ignora itens inválidos');
check(L.ajusteDeEstoque('devolver', [{ id: 'a', qtd: 2 }]).get('a') === 2 && L.ajusteDeEstoque('baixar', null).size === 0, 'devolução soma positivo; sem itens não quebra');
// ---- logotipo ----
check(L.logoValido('data:image/jpeg;base64,/9j/4AAQ') === 'data:image/jpeg;base64,/9j/4AAQ' && L.logoValido('http://x/y.png') === '' && L.logoValido('data:text/html;base64,AAAA') === '' && L.logoValido('data:image/png;base64,' + 'A'.repeat(60000)) === '' && L.logoValido(null) === '', 'logotipo só aceita imagem pequena em data URL');
check(L.validarConfigLoja({ slug: 'loja-x', nome: 'X', logo: 'javascript:alert(1)' }).valor.logo === '' && L.validarConfigLoja({ slug: 'loja-x', nome: 'X', logo: 'data:image/webp;base64,AAAA' }).valor.logo === 'data:image/webp;base64,AAAA', 'configuração limpa o logotipo');

// ---- pagamento online ----
check(L.ehPagamentoOnline('pix_online') && L.ehPagamentoOnline('cartao_online') && !L.ehPagamentoOnline('pix') && !L.ehPagamentoOnline('dinheiro') && !L.ehPagamentoOnline(undefined), 'ehPagamentoOnline');
check(L.documentoValido('529.982.247-25') && L.documentoValido('11.222.333/0001-81') && !L.documentoValido('111.111.111-11') && !L.documentoValido('529.982.247-24') && !L.documentoValido('') && !L.documentoValido(null), 'CPF/CNPJ: confere os dígitos');
check(L.formatarDocumento('52998224725') === '529.982.247-25' && L.formatarDocumento('11222333000181') === '11.222.333/0001-81' && L.formatarDocumento('529') === '529', 'máscara de CPF/CNPJ');
check(L.validarConfigLoja({ slug: 'loja-x', nome: 'X', pagamentos: ['pix_online', 'cartao_online', 'dinheiro', 'bitcoin'] }).valor.pagamentos.join() === 'pix_online,cartao_online,dinheiro', 'configuração aceita as formas online e descarta as desconhecidas');
check(/CPF|CNPJ/.test(L.mensagemErroPedido('documento_invalido')) && /tempo/.test(L.mensagemErroPedido('pedido_expirado')) && /recusou: Falha/.test(L.mensagemErroPedido('provedor_recusou', { detalhe: 'Falha' })) && !/undefined/.test(L.mensagemErroPedido('provedor_indisponivel')), 'mensagens de erro do pagamento online');

// ---- integração com o INOVA: pedido da loja vira venda ----
{
  const ped = { id: 'p1', numero: 7, pagamento: 'pix_online', pago_em: '2026-12-15T15:30:00.000Z', cliente_nome: ' Ana ', cliente_telefone: '(11) 98888-7777', tipo: 'entrega', endereco: { rua: 'Rua A', numero: '10', bairro: 'Centro', complemento: 'ap 2' }, itens: [{ id: 'a', nome: 'Coca', qtd: 2, preco_centavos: 750 }, { id: 'b', nome: 'Pão', qtd: 1, preco_centavos: 1000 }, { id: 'a', nome: 'Coca', qtd: 1, preco_centavos: 750 }, { id: 'x', qtd: 0, preco_centavos: 5 }, null], total_centavos: 3250 };
  const agora = new Date(2026, 11, 15, 12, 0);
  const v = L.vendasDoPedido(ped, { clienteId: 'c1', produtos: [{ id: 'a', estoque: 10 }, { id: 'b', estoque: 0 }], agora });
  check(v.operacaoId === 'L:p1' && v.vendas.length === 2, 'uma venda por produto (itens repetidos somam, inválidos saem)');
  const a = v.vendas.find((x) => x.produtoId === 'a');
  check(a.id === 'L:p1:a' && a.quantidade === 3 && a.valorUnitario === 7.5 && a.valorTotal === 22.5 && a.formaPagamento === 'Pix' && a.origem === 'loja' && a.clienteId === 'c1' && a.desconto === 0 && a.pedidoLoja === 7, 'venda da loja: id fixo, valores em reais, forma Pix, origem loja');
  check(v.totalCentavos === 3250 && Math.abs(v.vendas.reduce((t, x) => t + x.valorTotal, 0) - 32.5) < 1e-9, 'total das vendas = total dos itens (sem taxa de entrega)');
  check(/^\d{4}-\d\d-\d\d$/.test(a.data) && /^\d\d:\d\d$/.test(a.hora), 'data e hora no formato do app');
  const m = v.movimentos.find((x) => x.produtoId === 'a');
  check(v.movimentos.length === 2 && m.id === 'S:L:p1:a' && m.tipo === 'saida' && m.origem === 'loja' && m.saldoAntes === 10 && m.saldoDepois === 7 && v.movimentos.find((x) => x.produtoId === 'b').saldoDepois === 0, 'movimentos de estoque (saldo nunca negativo)');
  check(L.vendasDoPedido({ ...ped, pagamento: 'dinheiro' }).vendas[0].formaPagamento === 'Dinheiro' && L.vendasDoPedido({ ...ped, pagamento: 'cartao_online' }).vendas[0].formaPagamento === 'Cartão' && L.vendasDoPedido({ ...ped, pagamento: 'cartao' }).vendas[0].formaPagamento === 'Cartão' && L.vendasDoPedido({ ...ped, pagamento: 'pix' }).vendas[0].formaPagamento === 'Pix', 'forma de pagamento mapeada');
  check(L.vendasDoPedido({ ...ped, itens: null }).vendas.length === 0 && L.vendasDoPedido({ ...ped, pago_em: 'lixo' }, { agora }).vendas[0].data === '2026-12-15', 'sem itens não quebra; data inválida usa agora');
  const sales = [...v.vendas, { id: 'z', operacaoId: 'op9', valorTotal: 5 }];
  check(L.semVendasDoPedido(sales, 'p1').length === 1 && L.semVendasDoPedido(sales, 'outro').length === 3 && L.semVendasDoPedido(null, 'p1').length === 0, 'estorno remove só as vendas daquele pedido');
  const dev = L.movimentosDevolucao(ped, { produtos: [{ id: 'a', estoque: 7 }], agora });
  check(dev.length === 1 && dev[0].tipo === 'entrada' && dev[0].quantidade === 3 && dev[0].saldoDepois === 10 && dev[0].origem === 'estorno_loja', 'devolução gera entrada de estoque');
  // clientes
  const cs = [{ id: 'c1', nome: 'Ana', telefone: '11988887777' }, { id: 'c2', nome: 'Bia', telefone: '(21) 97777-1111' }, { id: 'c3', nome: 'Sem', telefone: '' }];
  check(L.acharClientePorTelefone(cs, '+55 (11) 98888-7777').id === 'c1' && L.acharClientePorTelefone(cs, '21 97777 1111').id === 'c2', 'acha cliente pelo telefone (com/sem +55, máscara)');
  check(L.acharClientePorTelefone(cs, '11 98888-0000') === null && L.acharClientePorTelefone(cs, '') === null && L.acharClientePorTelefone(cs, '123') === null && L.acharClientePorTelefone(null, '11988887777') === null, 'telefone diferente/curto/vazio não casa');
  check(L.acharClientePorTelefone([{ id: 'x', telefone: '21988887777' }], '11988887777') === null, 'mesmo número em outro DDD não casa');
  const c = L.clienteDoPedido(ped, { id: 'n1', agora });
  check(c.id === 'n1' && c.nome === 'Ana' && c.telefone === '11988887777' && c.endereco === 'Rua A, 10 - ap 2 - Centro' && c.dataCadastro === '2026-12-15' && c.cpf === '', 'cadastro novo do cliente da loja');
  check(L.clienteDoPedido({ ...ped, cliente_nome: '', endereco: null }, { id: 'n2', agora }).nome === 'Cliente da loja', 'cliente sem nome');
  // canais
  const t = L.totaisPorCanal([{ operacaoId: 'o1', valorTotal: 10, quantidade: 1 }, { operacaoId: 'o1', valorTotal: 5, quantidade: 2 }, { operacaoId: 'o2', valorTotal: 20, quantidade: 1, origem: 'caixa-leitor' }, ...v.vendas]);
  check(t.presencial.vendas === 2 && t.presencial.valor === 35 && t.presencial.itens === 4 && t.loja.vendas === 1 && t.loja.valor === 32.5 && t.loja.itens === 4, 'totais por canal: presencial x loja (uma operação = uma venda)');
}
// ---- saiu para entrega ----
check(L.proximoStatus('pronto', { tipo: 'entrega' }) === 'saiu_entrega' && L.proximoStatus('pronto', { tipo: 'retirada' }) === 'finalizado' && L.proximoStatus('saiu_entrega') === 'finalizado' && L.rotuloProximo({ status: 'pronto', tipo: 'entrega' }) === 'Saiu para entrega' && L.rotuloProximo({ status: 'saiu_entrega', tipo: 'entrega' }) === 'Finalizar (entregue)', 'fluxo de entrega passa por "Saiu para entrega"');
check(L.podeCancelar('saiu_entrega') && /saiu para entrega/.test(L.textoAvisoCliente({ numero: 3, tipo: 'entrega', total_centavos: 1000, status: 'saiu_entrega' }, 'saiu_entrega', 'Loja')), 'saiu para entrega: cancelável e com aviso ao cliente');
check(L.agruparPedidos([{ status: 'saiu_entrega', criado_em: '2026-01-01' }]).andamento.length === 1, 'saiu para entrega conta como em andamento');

console.log(`\nunit_loja_logica: ${ok} OK, ${falhas} falhas`); process.exit(falhas ? 1 : 0);
