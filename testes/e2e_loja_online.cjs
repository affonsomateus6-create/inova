// APP REAL + SUPABASE SIMULADO: LOJA ONLINE — PAGAMENTO ONLINE (Asaas simulado; o código real da função loja-asaas roda dentro do servidor de teste).
// (cabeçalho original) APP REAL + SUPABASE SIMULADO: LOJA ONLINE. O dono cadastra produtos, cria a loja (aba "Loja"), pega o link; o CLIENTE (outro aparelho, sem login, abrindo
// https://…/loja/<nome>) escolhe produtos, põe no carrinho, escolhe retirar ou receber, forma de pagamento e envia o pedido; o dono vê o pedido separado por situação e atende.
// O servidor é SIMULADO (testes/fake-supabase/loja.cjs espelha a migração 0031); as regras do banco de verdade foram testadas à parte no Postgres.
const { chromium } = require('playwright'); const fs = require('fs');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_loja_online.html'; const SAIDA = process.env.FOTOS_LOJA || '/tmp/cb/e2e_loja_online'; fs.mkdirSync(SAIDA, { recursive: true });
const PAGINA = '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script src="/bundle.js"></script></body></html>';
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor();
const btn = (p, n) => p.getByRole('button', { name: n, exact: true }); const corpo = (p) => p.locator('body').innerText();
const tid = (p, id) => p.locator(`[data-testid="${id}"]`); const campo = (p, rotulo) => p.locator(`div:has(> label:text-is("${rotulo}")) > input`).first();
const nav = async (p, id) => { await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(450); await p.locator(`[data-nav-id="${id}"]`).first().click(); await p.waitForTimeout(300); };
const semRolagem = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const irParaEntrar = async (p) => { await p.getByText('Entrar no INOVA').or(p.getByText('Crie sua conta agora')).first().waitFor(); if (await p.getByText('Crie sua conta agora').count()) { await p.getByRole('button', { name: 'Entrar', exact: true }).first().click(); await p.waitForSelector('text=Entrar no INOVA'); } };
async function cadastrar(p, email, senha) { await p.getByRole('button', { name: 'Cadastrar', exact: true }).click({ timeout: 2500 }).catch(() => {}); await p.getByTestId('cad-nome').fill('Teste da Silva'); await p.getByTestId('cad-loja').fill('Loja do Teste'); await p.getByTestId('auth-email').fill(email); await p.getByTestId('cad-senha').fill(senha); await btn(p, 'Criar conta').click(); }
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


const anonCriar = (id, qtd) => servidor.rpc('rpc', { token: null, nome: 'loja_criar_pedido', args: { p_slug: 'mercadinho-ze', p_cliente: { nome: 'Outro cliente', telefone: '21955550009' }, p_itens: [{ id, qtd }], p_tipo: 'retirada', p_endereco: null, p_pagamento: 'dinheiro', p_troco_para: null, p_obs: '' } });
const tokenDe = (uid) => { const e = [...servidor.S.sessoes].find(([, u]) => u === uid); return e ? e[0] : null; };
const irPedidos = async (pg) => { if (!(await tid(pg, 'pedidos-atualizar').count())) await pg.getByRole('button', { name: /^Pedidos da loja/ }).click(); await tid(pg, 'pedidos-atualizar').click(); };
const CHAVE = 'chave-valida-producao-0000001'; const CPF = '529.982.247-25';
const abrirOnline = async (p) => { const a = p.locator('[data-testid="loja-online-abrir"]'); if ((await a.getAttribute('aria-expanded')) !== 'true') await a.click(); };
(async () => {
  const browser = await chromium.launch();
  const d1 = await aparelho(browser); const p = d1.page; await irParaEntrar(p); await cadastrar(p, 'dono@teste.com', 'senhaA123'); await esperarApp(p);
  const uidDono = servidor.uidPorEmail('dono@teste.com'); const L = servidor.S.loja; const srv = servidor.lojaSrv || servidor.S.lojaSrv;
  const estoqueDe = (id) => Number(servidor.linhas('produtos', uidDono).find((x) => x.id === id).dados.estoque);
  const ate = async (fn, ms = 9000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await p.waitForTimeout(250); } return false; };
  await nav(p, 'produtos'); await novoProduto(p, 'Água 500ml', 'Bebidas', 10, 3, 'Água mineral sem gás.'); await novoProduto(p, 'Coca-Cola 2L', 'Bebidas', 5, 10);
  await ate(() => servidor.linhas('produtos', uidDono).length === 2, 8000);
  const prods = servidor.linhas('produtos', uidDono); const idAgua = prods.find((x) => x.dados.nome === 'Água 500ml').id, idCoca = prods.find((x) => x.dados.nome === 'Coca-Cola 2L').id;
  await nav(p, 'loja'); await tid(p, 'loja-config-form').waitFor();
  check((await tid(p, 'loja-cfg-pag-pix_online').isDisabled()) && (await tid(p, 'loja-cfg-pag-cartao_online').isDisabled()) && (await tid(p, 'loja-cfg-aviso-online').count()) === 1, 'sem Asaas conectado: Pix online e cartão online aparecem desligados, com aviso');
  await tid(p, 'loja-cfg-minimo').fill('10'); await tid(p, 'loja-cfg-slug').fill('mercadinho-ze'); await tid(p, 'loja-cfg-salvar').click(); await tid(p, 'loja-link-card').waitFor();
  const lojaDb = () => L.lojas.find((x) => x.user_id === uidDono);

  // ---- dono conecta o Asaas pelo app ----
  await tid(p, 'loja-online-card').waitFor(); check((await tid(p, 'loja-online-form').count()) === 1 && (await tid(p, 'loja-online-conectado').count()) === 0, 'card "Pagamento online" pede a chave do Asaas');
  check((await tid(p, 'loja-online-chave').getAttribute('type')) === 'password', 'o campo da chave é mascarado (password)');
  { const pub0 = (await servidor.rpc('rpc', { token: null, nome: 'loja_publica', args: { p_slug: 'mercadinho-ze' } })).data; check(!pub0.loja.pagamentos.some((x) => /online/.test(x)), 'catálogo público não oferece pagamento online antes da conexão'); }
  await abrirOnline(p); await tid(p, 'loja-online-chave').fill('chave-errada-123456789012345'); await tid(p, 'loja-online-conectar').click(); await tid(p, 'loja-online-erro').waitFor();
  check(/não aceitou essa chave/.test(await tid(p, 'loja-online-erro').innerText()) && L.conexoes.size === 0, 'chave errada: mensagem clara e nada é guardado');
  await abrirOnline(p); await abrirOnline(p); await tid(p, 'loja-online-chave').fill(CHAVE); await tid(p, 'loja-online-conectar').click(); await tid(p, 'loja-online-conectado').waitFor({ state: 'attached' });
  const cx = L.conexoes.get(uidDono); const sim = L.asaas;
  check(!!cx && cx.ambiente === 'producao' && !!cx.webhook_id && cx.chave === CHAVE, 'conectado: a chave fica no servidor (cofre) e o webhook é criado no Asaas');
  { const wh = [...sim.S.webhooks.values()][0]; check(!!wh && wh.url.endsWith('/functions/v1/loja-asaas/webhook') && wh.authToken === cx.token && wh.authToken.length >= 32 && wh.events.includes('PAYMENT_CONFIRMED') && wh.events.includes('PAYMENT_REFUNDED'), 'webhook registrado com URL da função, token secreto e eventos de confirmação/estorno'); }
  check(!JSON.stringify(await p.evaluate(() => ({ ...localStorage }))).includes(CHAVE) && !(await corpo(p)).includes(CHAVE) && (await tid(p, 'loja-online-conectado').count()) === 1, 'a chave não fica no navegador nem na tela depois de enviada');
  check(!JSON.stringify(servidor.linhas('configuracoes', uidDono)).includes(CHAVE) && !JSON.stringify(L.lojas).includes(CHAVE), 'a chave não vai para as tabelas que o app lê');
  await p.reload(); await esperarApp(p); await nav(p, 'loja'); await btn(p, 'Minha loja').click(); await tid(p, 'loja-online-conectado').waitFor({ state: 'attached' }); check(true, 'depois de recarregar o app continua "Conectado"');
  await tid(p, 'loja-editar').click(); await tid(p, 'loja-cfg-pag-pix_online').check(); await tid(p, 'loja-cfg-pag-cartao_online').check(); await tid(p, 'loja-cfg-salvar').click(); await tid(p, 'loja-link-card').waitFor();
  check(lojaDb().pagamentos.includes('pix_online') && lojaDb().pagamentos.includes('cartao_online'), 'dono ativa Pix online e cartão online na loja');

  // ---- cliente: compra com Pix online ----
  const c1 = await clienteAbre(browser, 'mercadinho-ze'); const c = c1.page; await tid(c, 'loja-nome').waitFor();
  await tid(c, 'loja-add-' + idAgua).click(); for (let i = 0; i < 3; i++) await tid(c, 'loja-mais-' + idAgua).click();     // 4 × R$ 3 = R$ 12
  await tid(c, 'loja-ver-carrinho').click(); await tid(c, 'loja-continuar').click();
  await tid(c, 'loja-nome-cliente').fill('Ana Paula'); await tid(c, 'loja-telefone').fill('21 98888-7777'); await tid(c, 'loja-tipo-retirada').click();
  check((await tid(c, 'loja-pag-grupo-agora').count()) === 1 && (await tid(c, 'loja-pag-grupo-loja').count()) === 1 && (await tid(c, 'loja-pag-pix_online').count()) === 1 && (await tid(c, 'loja-pag-cartao_online').count()) === 1, 'checkout separa "Pagar agora" (Pix/cartão online) de "Pagar na loja"');
  await tid(c, 'loja-pag-pix_online').click(); await tid(c, 'loja-documento').waitFor(); await c.screenshot({ path: SAIDA + '/10-cliente-checkout-online.png', fullPage: true });
  await tid(c, 'loja-documento').fill('111.111.111-11'); await tid(c, 'loja-enviar').click(); await c.waitForTimeout(400);
  check(/CPF|CNPJ/.test(await corpo(c)) && L.pedidos.length === 0, 'CPF inválido: o pedido nem é criado');
  await tid(c, 'loja-documento').fill(CPF); await tid(c, 'loja-enviar').click(); await tid(c, 'loja-pag-qr').waitFor({ timeout: 8000 }).catch(async (e) => { console.log('DEBUG cliente:', (await corpo(c)).slice(0, 900), JSON.stringify(sim.S.chamadas.slice(-4)).slice(0, 900)); throw e; });
  const ped = L.pedidos[0];
  check(L.pedidos.length === 1 && ped.status === 'aguardando_pagamento' && ped.pagamento === 'pix_online' && ped.pagamento_status === 'pendente' && ped.total_centavos === 1200 && !!ped.asaas_pagamento_id && !!ped.expira_em, 'pedido criado "Aguardando pagamento", R$ 12,00, com cobrança vinculada e prazo');
  { const cob = sim.S.cobrancas.get(ped.asaas_pagamento_id); check(cob && cob.value === 12 && cob.billingType === 'PIX' && cob.externalReference === ped.id, 'cobrança criada no Asaas com o valor do servidor (R$ 12,00) e o id do pedido como referência'); }
  check(!JSON.stringify([...sim.S.clientes.values()]).includes('11111111111') , 'CPF inválido nunca chega ao Asaas');
  check((await tid(c, 'loja-pag-codigo').inputValue()).length > 20 && /Aguardando/.test(await tid(c, 'loja-pag-aguardando').innerText()) && (await tid(c, 'loja-pedido-pagamento-status').innerText()).includes('Aguardando'), 'cliente vê o QR Code, o Pix copia e cola e "Aguardando a confirmação"');
  check(!JSON.stringify(await c.evaluate(() => ({ ...localStorage }))).includes('529982247') , 'o CPF do cliente não fica salvo no aparelho');
  check(estoqueDe(idAgua) === 10, 'estoque NÃO baixa antes do pagamento (Água continua 10)');
  { const pub = (await servidor.rpc('rpc', { token: null, nome: 'loja_publica', args: { p_slug: 'mercadinho-ze' } })).data; check(pub.produtos.find((x) => x.id === idAgua).estoque === 6, 'mas fica reservado para esse cliente (loja mostra 6 disponíveis)'); }
  await c.screenshot({ path: SAIDA + '/11-cliente-pix-online.png', fullPage: true });
  // dono: pedido em "Aguardando pagamento", sem botão manual
  await irPedidos(p); await tid(p, 'pedidos-grupo-aguardando').click(); await tid(p, 'pedido-1').waitFor();
  check((await tid(p, 'pedido-1-pago').count()) === 0 && (await tid(p, 'pedido-1-aguardando-online').count()) === 1 && /Pix online — Pagamento pendente/.test(await tid(p, 'pedido-1-pagamento').innerText()), 'dono vê o pedido aguardando e NÃO pode marcar como pago na mão (só o Asaas confirma)');
  { const r = (await servidor.rpc('rpc', { token: tokenDe(uidDono), nome: 'loja_marcar_pago', args: { p_id: ped.id } })).data; check(r.ok === false && r.erro === 'pagamento_online', 'nem direto no servidor: marcar como pago em pedido online é recusado', JSON.stringify(r)); }
  await p.screenshot({ path: SAIDA + '/12-dono-aguardando.png', fullPage: true });

  // ---- webhook: tentativas falsas NÃO confirmam ----
  const evento = (e, pid = ped.asaas_pagamento_id, extra) => sim.corpoWebhook(e, pid, extra);
  { const r = await srv.webhook(evento('PAYMENT_CONFIRMED'), 'token-errado-token-errado-token-errado'); check(r.status === 401 && ped.pagamento_status === 'pendente', 'webhook com token errado: 401 e nada muda'); }
  { const r = await srv.webhook(evento('PAYMENT_CONFIRMED'), cx.token); check(r.status >= 200 && r.status < 300 && ped.pagamento_status === 'pendente' && estoqueDe(idAgua) === 10, 'webhook "confirmado" mas o Asaas diz que NÃO está pago: ignorado (o servidor confere no Asaas)', JSON.stringify(r)); }
  { const r = await srv.webhook(evento('PAYMENT_CONFIRMED', 'pay_inexistente'), cx.token); check(ped.pagamento_status === 'pendente', 'webhook de cobrança desconhecida não confirma nada', JSON.stringify(r)); }
  // ---- pagamento de verdade ----
  sim.pagar(ped.asaas_pagamento_id, 'RECEIVED'); { const ev1 = evento('PAYMENT_RECEIVED'); const r = await srv.webhook(ev1, cx.token); check(r.status === 200 && ped.pagamento_status === 'pago' && ped.status === 'pago', 'Asaas confirma: pedido vira "Pago"', JSON.stringify(r));
    await srv.webhook(ev1, cx.token); await srv.webhook(evento('PAYMENT_CONFIRMED'), cx.token); check(ped.pagamento_status === 'pago' && L.pedidos.length === 1, 'webhook repetido (mesmo evento e outro evento do mesmo pagamento) não duplica nada'); }
  await c.getByTestId('loja-pedido-numero').filter({ hasText: 'Pagamento confirmado' }).waitFor({ timeout: 9000 }); check(true, 'a tela do cliente muda sozinha para "Pagamento confirmado!"');
  check(await ate(() => estoqueDe(idAgua) === 6), 'o app do dono baixa o estoque só agora (Água 10→6)', String(estoqueDe(idAgua)));
  await p.waitForTimeout(1500); check(estoqueDe(idAgua) === 6 && !!ped.estoque_baixado_em, 'a baixa acontece uma vez só, mesmo com webhook repetido');
  await irPedidos(p); await tid(p, 'pedidos-grupo-andamento').click(); await tid(p, 'pedido-1').waitFor();
  check(/Pago/.test(await tid(p, 'pedido-1-pagamento').innerText()) && !/pendente/.test(await tid(p, 'pedido-1-pagamento').innerText()), 'dono vê "Pago" no pedido');
  await c.screenshot({ path: SAIDA + '/13-cliente-pago.png', fullPage: true });
  // fluxo normal depois de pago
  await tid(p, 'pedido-1-avancar').click(); await ate(() => ped.status === 'em_preparacao'); await tid(p, 'pedido-1-avancar').click(); await ate(() => ped.status === 'pronto'); await tid(p, 'pedido-1-avancar').click();
  check(await ate(() => ped.status === 'finalizado'), 'depois de pago segue: em preparação → pronto para retirada → finalizado', ped.status);
  // estorno de pedido finalizado: pagamento "estornado", mas a entrega já feita não é cancelada
  sim.estornar(ped.asaas_pagamento_id); await srv.webhook(evento('PAYMENT_REFUNDED'), cx.token); check(ped.pagamento_status === 'estornado' && ped.status === 'finalizado' && estoqueDe(idAgua) === 6, 'estorno de pedido já finalizado: marca "estornado" sem mexer no estoque');

  // ---- 2º pedido: estorno antes de entregar devolve o estoque uma vez ----
  let nComprar = 0; const comprar = async (cli, idProd, extras, forma, doc = CPF) => { await tid(cli, 'loja-add-' + idProd).click(); for (let i = 0; i < extras; i++) await tid(cli, 'loja-mais-' + idProd).click(); await tid(cli, 'loja-ver-carrinho').click(); await tid(cli, 'loja-continuar').click(); await tid(cli, 'loja-nome-cliente').fill('Bruno'); await tid(cli, 'loja-telefone').fill('21 9777' + (6000 + (++nComprar))); await tid(cli, 'loja-tipo-retirada').click(); await tid(cli, 'loja-pag-' + forma).click(); if (/online/.test(forma)) await tid(cli, 'loja-documento').fill(doc); await tid(cli, 'loja-enviar').click(); };
  await tid(c, 'loja-novo-pedido').click(); await tid(c, 'loja-nome').waitFor();
  await comprar(c, idCoca, 1, 'pix_online'); await tid(c, 'loja-pag-qr').waitFor({ timeout: 8000 }); const ped2 = L.pedidos[1];
  check(ped2.total_centavos === 2000 && ped2.status === 'aguardando_pagamento', '2º pedido: 2 × Coca = R$ 20,00 aguardando pagamento');
  sim.pagar(ped2.asaas_pagamento_id, 'CONFIRMED'); await srv.webhook(evento('PAYMENT_CONFIRMED', ped2.asaas_pagamento_id), cx.token);
  check(ped2.status === 'pago' && await ate(() => estoqueDe(idCoca) === 3), 'pagou: Coca 5→3', String(estoqueDe(idCoca)));
  sim.estornar(ped2.asaas_pagamento_id); await srv.webhook(evento('PAYMENT_REFUNDED', ped2.asaas_pagamento_id), cx.token);
  await irPedidos(p); check(ped2.status === 'cancelado' && ped2.pagamento_status === 'estornado' && await ate(() => estoqueDe(idCoca) === 5), 'estorno no Asaas: pedido cancelado e estoque volta (Coca 3→5)', JSON.stringify([ped2.status, ped2.pagamento_status, ped2.estoque_baixado_em, ped2.estoque_devolvido_em, estoqueDe(idCoca)]));
  await srv.webhook(evento('PAYMENT_REFUNDED', ped2.asaas_pagamento_id), cx.token); await p.waitForTimeout(1500); check(estoqueDe(idCoca) === 5, 'estorno repetido não devolve estoque de novo');
  // cancelar na mão um pedido já pago online avisa para devolver o dinheiro
  await tid(c, 'loja-novo-pedido').click(); await tid(c, 'loja-nome').waitFor(); await comprar(c, idCoca, 0, 'pix_online'); await tid(c, 'loja-pag-qr').waitFor({ timeout: 8000 }); const ped3 = L.pedidos[2];
  check(ped3.total_centavos === 1000, '3º pedido: 1 × Coca = R$ 10,00 (igual ao mínimo da loja)');
  sim.pagar(ped3.asaas_pagamento_id); await srv.webhook(evento('PAYMENT_RECEIVED', ped3.asaas_pagamento_id), cx.token); await ate(() => estoqueDe(idCoca) === 4);
  await irPedidos(p); await tid(p, 'pedidos-grupo-andamento').click(); await tid(p, `pedido-${ped3.numero}-cancelar`).click();
  check(/devolve o dinheiro|devolva pelo painel do Asaas/i.test(await corpo(p)), 'ao cancelar pedido pago online, o app avisa que o dinheiro precisa ser devolvido no Asaas'); await btn(p, 'Cancelar pedido').last().click();
  check(await ate(() => ped3.status === 'cancelado' && ped3.precisa_estorno === true && estoqueDe(idCoca) === 5), 'cancelado: estoque volta e o pedido fica marcado "devolver o valor ao cliente"', JSON.stringify([ped3.status, ped3.precisa_estorno, estoqueDe(idCoca)]));
  await irPedidos(p); await tid(p, 'pedidos-grupo-cancelados').click(); await tid(p, `pedido-${ped3.numero}-estorno`).waitFor(); check(true, 'o pedido cancelado mostra o aviso de estorno pendente');

  // ---- expiração: cliente não paga ----
  await tid(c, 'loja-novo-pedido').click(); await tid(c, 'loja-nome').waitFor(); await comprar(c, idAgua, 3, 'pix_online'); await tid(c, 'loja-pag-qr').waitFor({ timeout: 8000 }); const ped4 = L.pedidos[3];
  { const pub = (await servidor.rpc('rpc', { token: null, nome: 'loja_publica', args: { p_slug: 'mercadinho-ze' } })).data; check(pub.produtos.find((x) => x.id === idAgua).estoque === 2, 'pedido aberto reserva 4 Águas (6→2 disponíveis)'); }
  servidor.configurar({ deslocamentoMs: 31 * 60e3 });
  await tid(c, 'loja-pag-expirado').waitFor({ timeout: 9000 }); check(true, 'passou do prazo: a tela do cliente avisa que o pedido expirou');
  { const pub = (await servidor.rpc('rpc', { token: null, nome: 'loja_publica', args: { p_slug: 'mercadinho-ze' } })).data; check(pub.produtos.find((x) => x.id === idAgua).estoque === 6, 'e a reserva é liberada (Água volta a 6 disponíveis)'); }
  await irPedidos(p); check(ped4.status === 'cancelado' && estoqueDe(idAgua) === 6, 'pedido expirado cancelado sem mexer no estoque');
  // pagamento que chega depois do prazo: se ainda há estoque, reabre; se não, marca para estorno
  sim.pagar(ped4.asaas_pagamento_id); await srv.webhook(evento('PAYMENT_RECEIVED', ped4.asaas_pagamento_id), cx.token);
  check(ped4.pagamento_status === 'pago' && ped4.status === 'pago' && await ate(() => estoqueDe(idAgua) === 2), 'pagamento tardio com estoque disponível: pedido reaberto como "Pago" e estoque baixa (Água 6→2)', JSON.stringify([ped4.status, estoqueDe(idAgua)]));
  servidor.configurar({ deslocamentoMs: 0 });
  // pagamento tardio sem estoque: outro cliente levou tudo
  await tid(c, 'loja-novo-pedido').click(); await tid(c, 'loja-nome').waitFor(); await comprar(c, idCoca, 0, 'pix_online'); await tid(c, 'loja-pag-qr').waitFor({ timeout: 8000 }).catch(async (e) => { console.log('DEBUG', (await corpo(c)).slice(-900)); throw e; }); const ped5 = L.pedidos[4];
  servidor.configurar({ deslocamentoMs: 31 * 60e3 }); await tid(c, 'loja-pag-expirado').waitFor({ timeout: 9000 });
  const outro = (await anonCriar(idCoca, 5)).data; check(outro.ok === true, 'passou o prazo: outro cliente leva as 5 Cocas que sobraram');
  sim.pagar(ped5.asaas_pagamento_id); await srv.webhook(evento('PAYMENT_RECEIVED', ped5.asaas_pagamento_id), cx.token);
  check(ped5.pagamento_status === 'pago' && ped5.status === 'cancelado' && ped5.precisa_estorno === true && estoqueDe(idCoca) === 5, 'pagamento tardio SEM estoque: pedido continua cancelado, estoque intacto e marcado para devolver o dinheiro', JSON.stringify([ped5.status, ped5.precisa_estorno, estoqueDe(idCoca)]));
  servidor.configurar({ deslocamentoMs: 0 });
  await servidor.rpc('rpc', { token: tokenDe(uidDono), nome: 'loja_pedido_status', args: { p_id: outro.id, p_status: 'cancelado' } });   // libera as Cocas para o próximo teste

  // ---- cartão: link seguro do Asaas ----
  await tid(c, 'loja-novo-pedido').click(); await tid(c, 'loja-nome').waitFor(); await comprar(c, idCoca, 0, 'cartao_online'); await tid(c, 'loja-pag-cartao-link').waitFor({ timeout: 8000 }); const ped6 = L.pedidos[L.pedidos.length - 1];
  check(sim.S.cobrancas.get(ped6.asaas_pagamento_id).billingType === 'CREDIT_CARD' && (await tid(c, 'loja-pag-cartao-link').getAttribute('href')).startsWith('https://') && !(await corpo(c)).match(/\b\d{4} \d{4} \d{4}\b/), 'cartão: o cliente vai à página segura do Asaas (o app não pede nem guarda número de cartão)');
  await c.screenshot({ path: SAIDA + '/14-cliente-cartao.png', fullPage: true });
  // recarregar a página durante o pagamento retoma de onde parou
  await c.reload(); await tid(c, 'loja-documento-pag').waitFor({ timeout: 9000 }); check(/Pedido nº/.test(await corpo(c)), 'recarregar a página no meio do pagamento volta para o mesmo pedido (pede o CPF de novo, que não fica guardado)');
  const nPed = L.pedidos.length; const nCob = sim.S.cobrancas.size; await tid(c, 'loja-documento-pag').fill(CPF); await tid(c, 'loja-pag-continuar').click(); await tid(c, 'loja-pag-cartao-link').waitFor({ timeout: 9000 });
  check(L.pedidos.length === nPed && sim.S.cobrancas.size === nCob && L.pedidos.filter((x) => x.asaas_pagamento_id === ped6.asaas_pagamento_id).length === 1, 'retomar não cria pedido nem cobrança nova (a mesma cobrança é reaproveitada)');

  // ---- isolamento e segurança ----
  { const anonStatus = (await servidor.rpc('rpc', { token: null, nome: 'loja_asaas_status', args: {} })); check(!!anonStatus.error || (anonStatus.data && anonStatus.data.conectado !== true), 'anônimo não consulta a conexão do Asaas'); }
  { const d2 = await aparelho(browser); await irParaEntrar(d2.page); await cadastrar(d2.page, 'outro@teste.com', 'senhaA123'); await esperarApp(d2.page); await nav(d2.page, 'loja'); await tid(d2.page, 'loja-config-form').waitFor();
    await tid(d2.page, 'loja-cfg-slug').fill('loja-do-outro'); await tid(d2.page, 'loja-cfg-salvar').click(); await tid(d2.page, 'loja-link-card').waitFor();
    check((await tid(d2.page, 'loja-online-form').count()) === 1 && (await tid(d2.page, 'loja-online-conectado').count()) === 0, 'o 2º lojista NÃO aparece conectado (a conexão do 1º é só dele)');
    await tid(d2.page, 'loja-editar').click(); check(await tid(d2.page, 'loja-cfg-pag-pix_online').isDisabled(), 'e não consegue ligar Pix online sem conectar o próprio Asaas');
    const outroUid = servidor.uidPorEmail('outro@teste.com'); check(!L.conexoes.has(outroUid) && L.conexoes.size === 1, 'no servidor: só o 1º lojista tem conexão');
    { const pub2 = (await servidor.rpc('rpc', { token: null, nome: 'loja_publica', args: { p_slug: 'loja-do-outro' } })).data; check(!pub2.loja.pagamentos.some((x) => /online/.test(x)), 'a loja do 2º não oferece pagamento online'); }
    { const r = (await servidor.rpc('rpc', { token: tokenDe(outroUid), nome: 'loja_pedido_status', args: { p_id: ped6.id, p_status: 'cancelado' } })).data; check(r.ok === false, 'o 2º lojista não mexe em pedido do 1º', JSON.stringify(r)); }
    { const fn = await servidor.rpc('functions', { token: null, nome: 'loja-asaas', body: { acao: 'conectar', chave: CHAVE, ambiente: 'producao' } }); check(!!(fn.error) || (fn.data && fn.data.ok === false), 'anônimo não consegue conectar nem desconectar o Asaas'); }
    await d2.ctx.close(); }
  // cobrança de pedido de outro tipo / pedido inexistente
  { const r = await servidor.rpc('functions', { token: null, nome: 'loja-asaas', body: { acao: 'cobrar', pedido_id: ped.id, documento: CPF } }); check(r.data && r.data.ok !== true || !!r.error, 'pedido já pago não gera nova cobrança'); }
  { const r = await servidor.rpc('functions', { token: null, nome: 'loja-asaas', body: { acao: 'cobrar', pedido_id: '00000000-0000-0000-0000-000000000000', documento: CPF } }); check(r.data && r.data.ok === false, 'pedido inexistente: recusado'); }

  // ---- desconectar ----
  await btn(p, 'Minha loja').click(); await abrirOnline(p); await tid(p, 'loja-online-desconectar').click(); await btn(p, 'Desconectar').last().click(); await tid(p, 'loja-online-form').waitFor();
  check(L.conexoes.size === 0 && !lojaDb().pagamentos.some((x) => /online/.test(x)) && [...sim.S.webhooks.values()].length === 0, 'desconectar: a chave sai do servidor, o webhook é removido e Pix/cartão online saem da loja');
  { const pub = (await servidor.rpc('rpc', { token: null, nome: 'loja_publica', args: { p_slug: 'mercadinho-ze' } })).data; check(!pub.loja.pagamentos.some((x) => /online/.test(x)), 'catálogo público volta a mostrar só pagamento na loja'); }

  // ---- telas / erros ----
  for (const [nome, pg] of [['dono', p], ['cliente', c]]) check(pg.__erros.length === 0, `${nome}: nenhum erro de JavaScript na página`, pg.__erros.join(' | '));
  check(await semRolagem(c) && await semRolagem(p), 'sem rolagem horizontal (cliente e dono)');
  await browser.close(); console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error('ERRO NO TESTE', e); process.exit(2); });
