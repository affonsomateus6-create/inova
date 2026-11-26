// Regras puras de src/orcamentos.js: orçamento (itens, totais, status), pedido, WhatsApp e dados da empresa.
import * as O from '../src/orcamentos.js';
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const J = JSON.stringify; const congela = (o) => { Object.values(o).forEach((v) => v && typeof v === 'object' && congela(v)); return Object.freeze(o); };
let n = 0; const uid = () => 'id' + (++n); const HOJE = '2026-11-20';
const coca = { id: 'p1', nome: 'Coca-Cola 2L', valorVenda: 9.5 }, pao = { id: 'p2', nome: 'Pão', valorVenda: 0.1 };
const clientes = congela([{ id: 'c1', nome: 'Maria Souza', telefone: '(11) 98888-7777' }]);
const ctx = (extra = {}) => ({ orcamentos: [], clientes, uidFn: uid, hojeISO: HOJE, ...extra });

// ---- itens e totais
{
  let r = O.adicionarItem([], coca, 2); check(r.ok && r.itens.length === 1 && r.itens[0].valorUnitario === 9.5 && r.itens[0].quantidade === 2, 'adicionar produto: já vem com o preço do cadastro (R$ 9,50) e a quantidade');
  r = O.adicionarItem(r.itens, coca, 3); check(r.itens.length === 1 && r.itens[0].quantidade === 5, 'adicionar o mesmo produto de novo soma a quantidade (não duplica a linha)');
  check(O.adicionarItem([], coca, 0).erro === 'quantidade' && O.adicionarItem([], coca, -1).erro === 'quantidade' && O.adicionarItem([], coca, 'x').erro === 'quantidade', 'quantidade zero, negativa ou inválida é recusada');
  let it = O.alterarItem(r.itens, 0, { valorUnitario: 8, quantidade: 1.5 }); check(O.subtotalItem(it[0]) === 12 && O.calcularTotais(it, 0).total === 12, 'preço editável (R$ 8,00) e quantidade com casas (1,5): subtotal R$ 12,00');
  check(O.calcularTotais([{ quantidade: 3, valorUnitario: 0.1 }], 0).total === 0.3, 'sem erro de ponto flutuante: 3 × R$ 0,10 = R$ 0,30');
  check(O.calcularTotais([{ quantidade: 2, valorUnitario: 10 }], 5).total === 15 && O.calcularTotais([{ quantidade: 1, valorUnitario: 10 }], 50).total === 0, 'desconto de R$ 5 em R$ 20 = R$ 15; desconto maior que o total nunca deixa negativo');
  check(O.removerItem(r.itens, 0).length === 0 && r.itens.length === 1, 'remover item não altera a lista original');
  check(O.itemAvulso('Frete', 1, 15).produtoId === '' && O.subtotalItem(O.itemAvulso('Frete', 2, 15)) === 30, 'item avulso (sem produto cadastrado), ex.: frete');
}
// ---- validação e criação
{
  const itens = [O.itemDoProduto(coca, 2), O.itemDoProduto(pao, 10)];
  check(O.validarOrcamento({ itens: [] }) === 'itens' && O.validarOrcamento({ itens: [{ nome: 'x', quantidade: 0, valorUnitario: 1 }] }) === 'quantidade' && O.validarOrcamento({ itens: [{ nome: 'x', quantidade: 1, valorUnitario: -1 }] }) === 'preco', 'sem itens, quantidade 0 e preço negativo: recusados');
  check(O.validarOrcamento({ itens, desconto: 999 }) === 'desconto' && O.validarOrcamento({ itens: [{ nome: 'Brinde', quantidade: 1, valorUnitario: 0 }] }) === 'total', 'desconto maior que o subtotal e total zerado: recusados');
  check(O.validarOrcamento({ itens }) === '' && O.validarOrcamento({ itens }, 'enviado') === 'cliente' && O.validarOrcamento({ itens, clienteNome: 'Loja do Zé' }, 'enviado') === '', 'rascunho não exige cliente; enviado/aprovado exigem (escolhido ou digitado)');
  check(O.validarOrcamento({ itens, validadeDias: 0 }) === 'validade' && O.validarOrcamento({ itens, validadeDias: 400 }) === 'validade' && O.validarOrcamento({ itens, validadeDias: 15 }) === '', 'validade entre 1 e 365 dias');
  const r = O.criarOrcamento({ clienteId: 'c1', itens, desconto: 1, observacoes: '  Entrega na sexta  ' }, ctx());
  const o = r.orcamento; check(r.ok && o.numero === 1 && o.status === 'rascunho' && o.clienteNome === 'Maria Souza' && o.clienteTelefone === '(11) 98888-7777' && o.subtotal === 20 && o.desconto === 1 && o.total === 19 && o.criadoEm === HOJE && o.validadeDias === 7 && o.observacoes === 'Entrega na sexta', 'orçamento criado: nº 1, rascunho, dados do cliente copiados, subtotal 20, desconto 1, total R$ 19,00', J(o));
  check(O.rotuloNumero(o.numero) === 'ORC-0001' && O.rotuloPedido(12) === 'PED-0012', 'numeração legível ORC-0001 / PED-0012');
  const r2 = O.criarOrcamento({ clienteNome: 'Cliente avulso', itens }, ctx({ orcamentos: [o] })); check(r2.ok && r2.orcamento.numero === 2 && r2.orcamento.clienteId === '' && r2.orcamento.clienteNome === 'Cliente avulso', 'segundo orçamento: nº 2, cliente digitado (sem cadastro)');
  check(O.criarOrcamento({ itens }, ctx({ status: 'enviado' })).ok === true && O.criarOrcamento({ itens, status: 'enviado' }, ctx()).erro === 'cliente', 'não dá para salvar como enviado sem cliente');
  check(O.criarOrcamento({ itens, clienteNome: 'X', status: 'aprovado' }, ctx()).orcamento.aprovadoEm === HOJE, 'criar já aprovado registra a data de aprovação');
  check(O.proximoNumero([{ numero: 3 }, { numero: 7 }, { numero: 5 }]) === 8 && O.proximoNumero([]) === 1, 'próximo número = maior + 1 (mesmo com buracos)');
  // editar
  const e = O.atualizarOrcamento(o, { itens: [O.itemDoProduto(coca, 4)], desconto: 0 }, { clientes, hojeISO: '2026-11-21' }); check(e.ok && e.orcamento.total === 38 && e.orcamento.numero === 1 && e.orcamento.id === o.id && e.orcamento.criadoEm === HOJE && e.orcamento.atualizadoEm === '2026-11-21', 'editar: recalcula (4 × 9,50 = 38), mantém número, id e data de criação');
  check(O.atualizarOrcamento(o, { itens: [] }, { clientes, hojeISO: HOJE }).erro === 'itens' && o.total === 19, 'editar com dados inválidos é recusado e o original não muda');
}
// ---- status do orçamento
{
  const base = O.criarOrcamento({ clienteId: 'c1', itens: [O.itemDoProduto(coca, 2)] }, ctx()).orcamento;
  const env = O.mudarStatusOrcamento(base, 'enviado', '2026-11-21'); check(env.ok && env.orcamento.status === 'enviado' && env.orcamento.enviadoEm === '2026-11-21', 'rascunho → enviado registra a data de envio');
  const apr = O.mudarStatusOrcamento(env.orcamento, 'aprovado', '2026-11-22'); check(apr.ok && apr.orcamento.status === 'aprovado' && apr.orcamento.aprovadoEm === '2026-11-22' && apr.orcamento.enviadoEm === '2026-11-21', 'enviado → aprovado registra a data de aprovação');
  check(!O.podeEditarOrcamento(apr.orcamento) && O.atualizarOrcamento(apr.orcamento, { observacoes: 'x' }, { clientes, hojeISO: HOJE }).erro === 'aprovado', 'orçamento aprovado fica travado para edição');
  check(O.mudarStatusOrcamento(apr.orcamento, 'rascunho', HOJE).erro === 'reabrir_como_enviado' && O.mudarStatusOrcamento(apr.orcamento, 'enviado', HOJE).orcamento.status === 'enviado' && O.mudarStatusOrcamento(apr.orcamento, 'enviado', HOJE).orcamento.aprovadoEm === undefined, 'reabrir um aprovado: só volta para "enviado" (e limpa a aprovação)');
  check(O.mudarStatusOrcamento(base, 'cancelado', HOJE).erro === 'status', 'status inventado é recusado');
  const semCli = O.criarOrcamento({ itens: [O.itemDoProduto(coca, 1)] }, ctx()).orcamento; check(O.mudarStatusOrcamento(semCli, 'enviado', HOJE).erro === 'cliente', 'rascunho sem cliente não pode ir para enviado');
  check(O.validadeAte({ criadoEm: '2026-11-20', validadeDias: 7 }) === '2026-11-27' && O.validadeAte({ criadoEm: '2026-12-28', validadeDias: 7 }) === '2027-01-04', 'validade: data de criação + dias (inclusive virando o ano)');
  check(O.vencido({ ...env.orcamento, criadoEm: '2026-11-01' }, '2026-11-20') === true && O.vencido({ ...env.orcamento, criadoEm: '2026-11-20' }, '2026-11-26') === false && O.vencido({ ...base, criadoEm: '2026-01-01' }, '2026-11-20') === false, 'só orçamento ENVIADO fora da validade aparece como vencido');
  const dup = O.duplicarOrcamento(apr.orcamento, { orcamentos: [apr.orcamento], uidFn: uid, hojeISO: '2026-12-01' }); check(dup.status === 'rascunho' && dup.numero === 2 && dup.id !== apr.orcamento.id && dup.criadoEm === '2026-12-01' && !dup.pedidoId && !dup.aprovadoEm, 'duplicar: cópia em rascunho com número novo, sem aprovação nem pedido');
}
// ---- pedido
{
  const o = O.criarOrcamento({ clienteId: 'c1', itens: [O.itemDoProduto(coca, 2)], status: 'aprovado' }, ctx()).orcamento;
  const rasc = { ...o, status: 'rascunho' }; check(O.gerarPedido(rasc, { uidFn: uid, hojeISO: HOJE }).erro === 'nao_aprovado', 'só orçamento aprovado vira pedido');
  const g = O.gerarPedido(o, { pedidos: [], uidFn: uid, hojeISO: HOJE }); const p = g.pedido;
  check(g.ok && p.numero === 1 && p.status === 'rascunho' && p.orcamentoId === o.id && p.total === 19 && p.itens.length === 1 && p.clienteNome === 'Maria Souza' && g.orcamento.pedidoId === p.id, 'pedido gerado: nº 1, rascunho, ligado ao orçamento, mesmos itens e total; o orçamento guarda o id do pedido');
  check(g.pedido.itens[0] !== o.itens[0], 'os itens do pedido são cópias (mexer num não muda o outro)');
  check(O.gerarPedido(g.orcamento, { pedidos: [p], uidFn: uid, hojeISO: HOJE }).erro === 'ja_tem_pedido' && O.gerarPedido(o, { pedidos: [p], uidFn: uid, hojeISO: HOJE }).erro === 'ja_tem_pedido', 'gerar duas vezes não duplica o pedido');
  check(O.mudarStatusOrcamento(g.orcamento, 'enviado', HOJE).erro === 'tem_pedido', 'orçamento que já virou pedido não pode ser reaberto');
  const a = O.mudarStatusPedido(p, 'em_andamento', '2026-11-21'); check(a.ok && a.pedido.status === 'em_andamento' && a.pedido.iniciadoEm === '2026-11-21', 'pedido → em andamento registra a data de início');
  const f = O.mudarStatusPedido(a.pedido, 'finalizado', '2026-11-25'); check(f.pedido.status === 'finalizado' && f.pedido.finalizadoEm === '2026-11-25' && f.pedido.iniciadoEm === '2026-11-21', 'pedido → finalizado registra a data de término e mantém a de início');
  const v = O.mudarStatusPedido(f.pedido, 'em_andamento', '2026-11-26'); check(v.pedido.status === 'em_andamento' && v.pedido.finalizadoEm === undefined, 'reabrir um finalizado limpa a data de término');
  check(O.mudarStatusPedido(p, 'cancelado', HOJE).erro === 'status' && O.mudarStatusPedido(p, 'rascunho', HOJE).pedido === p, 'status inventado é recusado; mesmo status não muda nada');
  const lista = [{ status: 'rascunho' }, { status: 'em_andamento' }, { status: 'em_andamento' }, { status: 'finalizado' }];
  check(J(O.contarPorStatus(lista, O.STATUS_PEDIDO)) === J({ rascunho: 1, em_andamento: 2, finalizado: 1 }), 'contagem por status (para as abas Rascunho / Em andamento / Finalizado)');
}
// ---- busca
{
  const l = congela([{ numero: 1, clienteNome: 'Maria Souza', status: 'rascunho', itens: [{ nome: 'Coca-Cola 2L' }], observacoes: '' }, { numero: 12, clienteNome: 'João', status: 'enviado', itens: [{ nome: 'Pão' }], observacoes: 'entrega sexta' }]);
  check(O.filtrar(l, { busca: 'maria' }).length === 1 && O.filtrar(l, { busca: 'pao' }).length === 1 && O.filtrar(l, { busca: 'SEXTA' }).length === 1 && O.filtrar(l, { busca: 'orc-0012' }).length === 1 && O.filtrar(l, { busca: '12' })[0].numero === 12, 'busca por cliente, produto (sem acento), observação e número (ORC-0012)');
  check(O.filtrar(l, { status: 'enviado' }).length === 1 && O.filtrar(l, {}).map((x) => x.numero).join() === '12,1', 'filtra por status; lista do mais novo para o mais antigo');
}
// ---- WhatsApp
{
  check(O.telefoneWhatsapp('(11) 98888-7777') === '5511988887777' && O.telefoneWhatsapp('5511988887777') === '5511988887777' && O.telefoneWhatsapp('') === '' && O.telefoneWhatsapp('123') === '', 'telefone: acrescenta 55 quando falta; vazio/curto demais → sem número');
  const o = { numero: 3, clienteNome: 'Maria Souza', itens: [{ nome: 'Coca-Cola 2L', quantidade: 2, valorUnitario: 9.5 }, { nome: 'Arroz', quantidade: 1.5, valorUnitario: 6 }], desconto: 4, total: 24, criadoEm: '2026-11-20', validadeDias: 7, observacoes: 'Entrega na sexta' };
  const fmt = { t: (a, b) => (b ? a.replace(/\{(\d+)\}/g, (m, i) => b[i]) : a), brl: (v) => 'R$ ' + v.toFixed(2).replace('.', ','), data: (d) => d.split('-').reverse().join('/') };
  const tx = O.textoWhatsapp(o, { loja: 'Mercado Bom Preço', fmt });
  check(tx.includes('Olá Maria!') && tx.includes('orçamento ORC-0003 de Mercado Bom Preço') && tx.includes('• 2 x Coca-Cola 2L: R$ 19,00') && tx.includes('• 1,5 x Arroz: R$ 9,00') && tx.includes('Desconto: R$ 4,00') && tx.includes('Total: R$ 24,00') && tx.includes('Válido até 27/11/2026.') && tx.includes('Entrega na sexta'), 'texto do WhatsApp: saudação, número, itens com valor, desconto, total, validade e observação', tx);
  const l = O.linkWhatsapp('(11) 98888-7777', 'Olá & tudo?'); check(l.startsWith('https://wa.me/5511988887777?text=') && l.includes('Ol%C3%A1%20%26%20tudo%3F'), 'link wa.me com o texto codificado');
  check(O.linkWhatsapp('', 'x') === '' && O.linkWhatsapp('12', 'x') === '' && O.linkWhatsapp(undefined, 'x') === '', 'sem telefone válido não gera link (a tela pede o número)');
}
// ---- dados da empresa
{
  const e = O.limparEmpresa({ nome: '  Loja  Bom   Preço ', documento: '12.345.678/0001-90', logo: 'data:image/png;base64,AAAA', telefone: '(11) 3333-4444', extra: 'x' });
  check(e.nome === 'Loja Bom Preço' && e.logo === 'data:image/png;base64,AAAA' && e.documento === '12.345.678/0001-90' && !('extra' in e), 'dados da empresa: limpa espaços e ignora campos desconhecidos');
  check(O.limparEmpresa({ logo: 'data:text/html;base64,AAAA' }).logo === '' && O.limparEmpresa({ logo: 'http://x/y.png' }).logo === '' && O.limparEmpresa(null).nome === '', 'logo só aceita imagem PNG/JPEG embutida (nada de outros tipos nem endereços externos)');
}
console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
