// APP REAL + SUPABASE SIMULADO: INTEGRAÇÃO DA LOJA ONLINE COM O INOVA. Pedido PAGO na loja vira VENDA (origem "loja") com cliente salvo, histórico de estoque e
// relatório separando presencial x loja online; pedido cancelado depois de pago desfaz a venda e devolve o estoque; nada duplica.
const { chromium } = require('playwright'); const fs = require('fs');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_loja_int.html'; const SAIDA = process.env.FOTOS_LOJA || '/tmp/cb/e2e_loja_int'; fs.mkdirSync(SAIDA, { recursive: true });
const PAGINA = '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>';
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor();
const btn = (p, n) => p.getByRole('button', { name: n, exact: true }); const corpo = (p) => p.locator('body').innerText();
const tid = (p, id) => p.locator(`[data-testid="${id}"]`); const campo = (p, rotulo) => p.locator(`div:has(> label:text-is("${rotulo}")) > input`).first();
const nav = async (p, id) => { await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(450); await p.locator(`[data-nav-id="${id}"]`).first().click(); await p.waitForTimeout(300); };
const semRolagem = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const irParaEntrar = async (p) => { await p.getByText('Entrar no INOVA').or(p.getByText('Crie sua conta agora')).first().waitFor(); if (await p.getByText('Crie sua conta agora').count()) { await p.getByRole('button', { name: 'Entrar', exact: true }).first().click(); await p.waitForSelector('text=Entrar no INOVA'); } };
async function cadastrar(p, email, senha) { await p.getByRole('button', { name: 'Cadastrar', exact: true }).click({ timeout: 2500 }).catch(() => {}); await p.getByTestId('cad-nome').fill('Teste da Silva'); await p.getByTestId('cad-loja').fill('Loja do Teste'); await p.getByTestId('auth-email').fill(email); await p.getByTestId('cad-senha').fill(senha); await p.getByTestId('cad-confirmar').fill(senha); await btn(p, 'Criar conta').click(); }
async function esperarApp(p) { await p.locator('.nav-scroll').or(p.getByText('Pular por enquanto')).first().waitFor({ timeout: 9000 }); if (!(await p.locator('.nav-scroll').count())) { await btn(p, 'Pular por enquanto').click(); await p.waitForSelector('.nav-scroll'); } }
async function aparelho(browser, largura = 420) {
  const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: largura, height: 950 } }); const page = await ctx.newPage(); page.setDefaultTimeout(9000); page.__erros = []; page.on('pageerror', (e) => { page.__erros.push(e.message); if (process.env.DEBUG_E2E) console.log('PAGEERROR', e.message); });
  await page.exposeFunction('__sb', (op, p) => servidor.rpc(op, p)); await page.addInitScript(require('./auxiliar_conta_salva.cjs')); await page.goto('file://' + HTML); return { ctx, page };
}
// Aparelho do CLIENTE: abre o endereço de verdade (https://loja.teste/loja/<nome>), sem login nenhum.
async function clienteAbre(browser, slug, largura = 390) {
  const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: largura, height: 850 }, permissions: ['clipboard-read', 'clipboard-write'] }); const page = await ctx.newPage(); page.setDefaultTimeout(9000); page.__erros = []; page.on('pageerror', (e) => page.__erros.push(e.message));
  await page.route('https://loja.teste/**', (r) => { const u = new URL(r.request().url()); if (u.pathname === '/bundle.js') return r.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(BUNDLE) }); return r.fulfill({ status: 200, contentType: 'text/html', body: PAGINA }); });
  await page.exposeFunction('__sb', (op, p) => servidor.rpc(op, p)); await page.goto('https://loja.teste/loja/' + slug); return { ctx, page };
}
const novoProduto = async (p, nome, cat, estoque, preco, desc) => { await btn(p, 'Produto').click(); await campo(p, 'Nome').fill(nome); if (desc) await tid(p, 'produto-descricao').fill(desc); await tid(p, 'produto-categoria').fill(cat); await campo(p, 'Estoque').fill(String(estoque)); await campo(p, 'Preço de venda').fill(String(preco)); await tid(p, 'produto-salvar').click(); await p.waitForTimeout(450); };


(async () => {
  const browser = await chromium.launch();
  const d1 = await aparelho(browser); const p = d1.page; await irParaEntrar(p); await cadastrar(p, 'dono@teste.com', 'senhaA123'); await esperarApp(p);
  const uid = servidor.uidPorEmail('dono@teste.com');
  await nav(p, 'produtos');
  await novoProduto(p, 'Água 500ml', 'Bebidas', 10, 3);
  await novoProduto(p, 'Coca-Cola 2L', 'Bebidas', 5, 10.5);
  await p.waitForTimeout(2500);
  const prods = servidor.linhas('produtos', uid); const agua = prods.find((x) => x.dados.nome === 'Água 500ml'), coca = prods.find((x) => x.dados.nome === 'Coca-Cola 2L');
  check(!!agua && !!coca, 'produtos criados');
  const L = servidor.S.loja; const agora = () => new Date().toISOString();
  L.lojas.push({ user_id: uid, slug: 'mercadinho-ze', nome: 'Mercadinho', descricao: '', logo: '', whatsapp: '21999991234', ativa: true, pagamentos: ['pix', 'dinheiro'], retirada: true, entrega: true, taxa_entrega_centavos: 500, pedido_minimo_centavos: 0, area_entrega: '' });
  const pedido = (n, extra) => ({ id: 'ped-' + n, user_id: uid, numero: n, status: 'pago', pagamento_status: 'pago', pago_em: agora(), visto_em: null, estoque_baixado_em: null, estoque_devolvido_em: null, expira_em: null, asaas_pagamento_id: null, asaas_fatura_url: null, precisa_estorno: false, cliente_nome: 'Ana Souza', cliente_telefone: '21988887777', tipo: 'entrega', endereco: { rua: 'Rua A', numero: '10', bairro: 'Centro' }, pagamento: 'pix', troco_para_centavos: null, obs: '', itens: [{ id: agua.id, nome: 'Água 500ml', qtd: 2, preco_centavos: 300 }, { id: coca.id, nome: 'Coca-Cola 2L', qtd: 1, preco_centavos: 1050 }], subtotal_centavos: 1650, taxa_entrega_centavos: 500, total_centavos: 2150, criado_em: agora(), atualizado_em: agora(), ...extra });
  L.pedidos.push(pedido(1, {}));
  await nav(p, 'loja'); await p.waitForTimeout(3500);
  const lerLS = (k) => p.evaluate(async (kk) => { try { const r = await window.storage.get(kk); return JSON.parse(r.value); } catch (e) { return null; } }, k);
  let vendas = await lerLS('novix-sales'); let clientes = await lerLS('novix-clients'); let movs = await lerLS('novix-mov-estoque'); let produtos = await lerLS('novix-products');
  const dela = (vendas || []).filter((v) => v.operacaoId === 'L:ped-1');
  check(dela.length === 2 && dela.every((v) => v.origem === 'loja' && v.formaPagamento === 'Pix' && v.pedidoLoja === 1), 'pedido pago virou 2 vendas (uma por produto) com origem "loja"', JSON.stringify(dela));
  check(dela.find((v) => v.produtoId === agua.id).valorTotal === 6 && dela.find((v) => v.produtoId === coca.id).valorTotal === 10.5, 'valores certos (R$ 6,00 e R$ 10,50; sem a taxa de entrega)');
  const cli = (clientes || []).find((c) => c.telefone === '21988887777');
  check(!!cli && cli.nome === 'Ana Souza' && /Rua A, 10/.test(cli.endereco) && dela.every((v) => v.clienteId === cli.id), 'cliente novo cadastrado e ligado às vendas', JSON.stringify(cli));
  check((produtos || []).find((x) => x.id === agua.id).estoque === 8 && (produtos || []).find((x) => x.id === coca.id).estoque === 4, 'estoque baixado (10→8 e 5→4)');
  check((movs || []).filter((m) => m.operacaoId === 'L:ped-1').length === 2 && (movs || []).some((m) => m.origem === 'loja' && m.saldoAntes === 10 && m.saldoDepois === 8), 'histórico de estoque registrado');
  // não duplica: recarrega o app e deixa rodar de novo
  await p.reload(); await esperarApp(p); await nav(p, 'loja'); await p.waitForTimeout(3000);
  vendas = await lerLS('novix-sales'); clientes = await lerLS('novix-clients');
  check((vendas || []).filter((v) => v.operacaoId === 'L:ped-1').length === 2 && (clientes || []).filter((c) => c.telefone === '21988887777').length === 1, 'recarregar não duplica venda nem cliente');
  // segundo pedido: mesmo telefone (com +55 e máscara) reaproveita o cliente
  L.pedidos.push(pedido(2, { cliente_telefone: '5521988887777', pagamento: 'dinheiro', tipo: 'retirada', endereco: null, itens: [{ id: agua.id, nome: 'Água 500ml', qtd: 1, preco_centavos: 300 }], subtotal_centavos: 300, taxa_entrega_centavos: 0, total_centavos: 300 }));
  await nav(p, 'produtos'); await nav(p, 'loja'); await p.waitForTimeout(3500);
  vendas = await lerLS('novix-sales'); clientes = await lerLS('novix-clients');
  const v2 = (vendas || []).filter((v) => v.operacaoId === 'L:ped-2');
  check(v2.length === 1 && v2[0].formaPagamento === 'Dinheiro' && v2[0].clienteId === cli.id && (clientes || []).filter((c) => /Ana/.test(c.nome)).length === 1, 'mesmo cliente (telefone igual) é reaproveitado, sem cadastro repetido');
  // avisos ao dono (som + aparelho) e botão do Instagram
  await nav(p, 'loja'); await p.waitForTimeout(800);
  if (await tid(p, 'loja-aba-pedidos').count() === 0) { await p.getByRole('button', { name: 'Pedidos da loja', exact: true }).click().catch(() => {}); }
  await tid(p, 'loja-avisos').waitFor({ timeout: 4000 });
  check((await tid(p, 'loja-aviso-som').isChecked()) === true, 'som de aviso vem ligado');
  await tid(p, 'loja-aviso-som').uncheck(); check((await p.evaluate(() => localStorage.getItem('inova-loja-som'))) === 'off', 'desligar o som fica lembrado');
  await tid(p, 'loja-aviso-som').check();
  // Financeiro: separação presencial x loja
  await nav(p, 'financeiro'); await tid(p, 'vendas-por-canal').waitFor();
  const lojaTxt = await tid(p, 'canal-loja-valor').innerText(), presTxt = await tid(p, 'canal-presencial-valor').innerText();
  check(/19,50/.test(lojaTxt) && /0,00/.test(presTxt), 'Financeiro separa: loja online R$ 19,50 e presenciais R$ 0,00', lojaTxt + ' | ' + presTxt);
  await p.screenshot({ path: SAIDA + '/integracao-financeiro.png', fullPage: true });
  // Cancelamento depois de pago: vendas somem e o estoque volta
  { const ped = L.pedidos.find((x) => x.id === 'ped-1'); ped.status = 'cancelado'; ped.atualizado_em = agora(); }
  await nav(p, 'produtos'); await nav(p, 'loja'); await p.waitForTimeout(3500);
  vendas = await lerLS('novix-sales'); produtos = await lerLS('novix-products'); movs = await lerLS('novix-mov-estoque');
  check((vendas || []).filter((v) => v.operacaoId === 'L:ped-1').length === 0 && (vendas || []).filter((v) => v.operacaoId === 'L:ped-2').length === 1, 'pedido cancelado: as vendas dele somem (a do outro pedido fica)');
  check((produtos || []).find((x) => x.id === agua.id).estoque === 9 && (produtos || []).find((x) => x.id === coca.id).estoque === 5, 'estoque devolvido (8+2 -1 do outro pedido = 9; Coca volta a 5)');
  check((movs || []).some((m) => m.origem === 'estorno_loja' && m.tipo === 'entrada'), 'entrada de estorno no histórico de estoque');
  await nav(p, 'financeiro'); await tid(p, 'vendas-por-canal').waitFor();
  check(/3,00/.test(await tid(p, 'canal-loja-valor').innerText()), 'Financeiro depois do cancelamento: loja online R$ 3,00');
  check(p.__erros.length === 0, 'nenhum erro no console', JSON.stringify(p.__erros));
  await browser.close();
  console.log(`\ne2e_loja_integracao: ${ok} OK, ${falhas} falhas`); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
