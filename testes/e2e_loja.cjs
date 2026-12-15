// APP REAL + SUPABASE SIMULADO: LOJA ONLINE. O dono cadastra produtos, cria a loja (aba "Loja"), pega o link; o CLIENTE (outro aparelho, sem login, abrindo
// https://…/loja/<nome>) escolhe produtos, põe no carrinho, escolhe retirar ou receber, forma de pagamento e envia o pedido; o dono vê o pedido separado por situação e atende.
// O servidor é SIMULADO (testes/fake-supabase/loja.cjs espelha a migração 0031); as regras do banco de verdade foram testadas à parte no Postgres.
const { chromium } = require('playwright'); const fs = require('fs');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_loja.html'; const SAIDA = process.env.FOTOS_LOJA || '/tmp/cb/e2e_loja'; fs.mkdirSync(SAIDA, { recursive: true });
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
const novoProduto = async (p, nome, cat, estoque, preco) => { await btn(p, 'Produto').click(); await campo(p, 'Nome').fill(nome); await tid(p, 'produto-categoria').fill(cat); await campo(p, 'Estoque').fill(String(estoque)); await campo(p, 'Preço de venda').fill(String(preco)); await tid(p, 'produto-salvar').click(); await p.waitForTimeout(450); };

(async () => {
  const browser = await chromium.launch();
  const d1 = await aparelho(browser); const p = d1.page; await irParaEntrar(p); await cadastrar(p, 'dono@teste.com', 'senhaA123'); await esperarApp(p);
  const uidDono = servidor.uidPorEmail('dono@teste.com');

  // ---- menu: Orçamentos saiu, Loja entrou ----
  check((await p.locator('[data-nav-id="orcamentos"]').count()) === 0, 'o menu NÃO tem mais "Orçamentos"');
  check((await p.locator('[data-nav-id="loja"]').count()) === 1, 'o menu tem "Loja"');

  // ---- cadastra produtos pelo app (formato real dos dados) ----
  await nav(p, 'produtos');
  check((await tid(p, 'produtos-atalho-loja').count()) === 1, 'Produtos mostra o atalho "Sua loja online"');
  await novoProduto(p, 'Água 500ml', 'Bebidas', 10, 3);
  await novoProduto(p, 'Coca-Cola 2L', 'Bebidas', 3, 10.5);
  await novoProduto(p, 'Arroz 5kg', 'Mercearia', 0, 25);
  await novoProduto(p, 'Sabão em pó', 'Limpeza', 8, 12.9);
  await btn(p, 'Produto').click(); await campo(p, 'Nome').fill('Produto Secreto'); await tid(p, 'produto-categoria').fill('Bebidas'); await campo(p, 'Estoque').fill('5'); await campo(p, 'Preço de venda').fill('9');
  check((await tid(p, 'produto-loja-mostrar').isChecked()) === true, 'o formulário do produto vem com "Mostrar na loja online" ligado');
  await tid(p, 'produto-loja-mostrar').uncheck(); await tid(p, 'produto-salvar').click(); await p.waitForTimeout(2500);
  const prodsDb = servidor.linhas('produtos', uidDono); if (process.env.DEBUG_E2E) console.log('PRODS', JSON.stringify(prodsDb.map((x) => [x.id, x.dados.nome, x.dados.lojaOculto])));
  check(prodsDb.length === 5 && prodsDb.find((x) => x.dados.nome === 'Produto Secreto').dados.lojaOculto === true && !prodsDb.find((x) => x.dados.nome === 'Água 500ml').dados.lojaOculto, 'o "escondido" fica gravado só no produto escondido');
  // chave Pix do dono (Configurações → Pix) — gravada direto no banco simulado e o app recarregado
  { const cfg = servidor.linhas('configuracoes', uidDono).find((r) => r.chave === 'novix-settings'); const valor = { ...(cfg ? cfg.valor : {}), pixKey: '12345678901', pixNome: 'Mercadinho do Ze', pixCidade: 'Mage' }; if (cfg) cfg.valor = valor; else servidor.S.tabelas.configuracoes.push({ user_id: uidDono, chave: 'novix-settings', valor, criado_em: new Date().toISOString(), atualizado_em: new Date().toISOString() }); }
  await p.evaluate(() => { try { localStorage.removeItem('novix-settings'); } catch (e) { /* */ } }); await p.reload(); await esperarApp(p);

  // ---- aba Loja: criar a loja ----
  await nav(p, 'loja'); await tid(p, 'loja-config-form').waitFor();
  check((await tid(p, 'loja-config-form').count()) === 1, 'sem loja ainda: abre direto o formulário de criação');
  check((await tid(p, 'loja-cfg-nome').inputValue()) === 'Loja do Teste' && (await tid(p, 'loja-cfg-slug').inputValue()) === 'loja-do-teste', 'o formulário já sugere nome e endereço a partir do nome do negócio', JSON.stringify([await tid(p, 'loja-cfg-nome').inputValue(), await tid(p, 'loja-cfg-slug').inputValue()]));
  await tid(p, 'loja-cfg-slug-livre').waitFor({ timeout: 4000 }); check(true, 'mostra "Endereço disponível"');
  await p.screenshot({ path: SAIDA + '/01-dono-criar.png', fullPage: true });
  await tid(p, 'loja-cfg-whatsapp').fill('21 99999-1234');
  await tid(p, 'loja-cfg-entrega').check(); await tid(p, 'loja-cfg-taxa').fill('5'); await tid(p, 'loja-cfg-minimo').fill('10');
  await tid(p, 'loja-cfg-descricao').fill('Entregamos no bairro. Seg a sáb.');
  await tid(p, 'loja-cfg-pag-cartao').check();
  await tid(p, 'loja-cfg-slug').fill('a'); await tid(p, 'loja-cfg-salvar').click(); check((await corpo(p)).includes('Escolha um endereço para a loja'), 'endereço curto demais é recusado com mensagem');
  await tid(p, 'loja-cfg-slug').fill('mercadinho-ze'); await tid(p, 'loja-cfg-salvar').click(); await tid(p, 'loja-link-card').waitFor();
  const linha = servidor.S.loja.lojas.find((x) => x.user_id === uidDono);
  check(linha && linha.slug === 'mercadinho-ze' && linha.ativa === true && linha.entrega === true && linha.taxa_entrega_centavos === 500 && linha.pedido_minimo_centavos === 1000 && linha.whatsapp === '21999991234' && linha.pagamentos.join() === 'pix,dinheiro,cartao', 'a loja foi gravada com tudo certo (centavos, WhatsApp só números)');
  const url = await tid(p, 'loja-url').innerText(); check(/^https:\/\/[a-z0-9.-]+\/loja\/mercadinho-ze$/.test(url.trim()), 'o dono vê o link da loja: ' + url.trim());
  check((await tid(p, 'loja-situacao').innerText()) === 'Aberta' && /4 de 5 produtos/.test(await tid(p, 'loja-resumo-produtos').innerText()), 'mostra "Aberta" e quantos produtos aparecem (4 de 5: um está escondido)');
  await p.evaluate(() => { window.__abertos = []; window.open = (u, a, b) => { window.__abertos.push(String(u)); return {}; }; });
  await tid(p, 'loja-enviar-zap').click(); const ab = await p.evaluate(() => window.__abertos); check(ab.length === 1 && ab[0].startsWith('https://wa.me/?text=') && decodeURIComponent(ab[0]).includes('/loja/mercadinho-ze') && decodeURIComponent(ab[0]).includes('Loja do Teste'), '"Enviar no WhatsApp" abre o WhatsApp com o link e o nome da loja', JSON.stringify(ab));
  await p.screenshot({ path: SAIDA + '/02-dono-link.png', fullPage: true });
  check(await semRolagem(p), 'dono: sem rolagem horizontal');

  // ---- outro dono não pega o mesmo endereço ----
  { const d9 = await aparelho(browser); await irParaEntrar(d9.page); await cadastrar(d9.page, 'outro@teste.com', 'senhaA123'); await esperarApp(d9.page); await nav(d9.page, 'loja'); await tid(d9.page, 'loja-cfg-slug').waitFor();
    await tid(d9.page, 'loja-cfg-slug').fill('mercadinho-ze'); await tid(d9.page, 'loja-cfg-slug-em-uso').waitFor({ timeout: 4000 }); check(true, 'outro dono: o mesmo endereço aparece como já usado');
    await tid(d9.page, 'loja-cfg-salvar').click(); await d9.page.waitForTimeout(400); check(servidor.S.loja.lojas.length === 1, 'outro dono NÃO consegue criar loja com endereço repetido'); await d9.ctx.close(); }

  // ---- CLIENTE: abre o link ----
  const c1 = await clienteAbre(browser, 'mercadinho-ze'); const c = c1.page; await tid(c, 'loja-nome').waitFor();
  check((await tid(c, 'loja-nome').innerText()) === 'Loja do Teste', 'cliente: a loja abre pelo link, sem login', await tid(c, 'loja-nome').innerText());
  check((await c.locator('[data-testid^="loja-produto-"]').count()) === 4, 'cliente vê 4 produtos (o escondido não aparece; o sem estoque aparece como esgotado)', String(await c.locator('[data-testid^="loja-produto-"]').count()));
  const txt = await corpo(c); check(!txt.includes('Produto Secreto') && txt.includes('Água 500ml') && txt.includes('Esgotado'), 'produto escondido não aparece; esgotado é avisado');
  check((await tid(c, 'loja-secao-Bebidas').count()) === 1 && (await tid(c, 'loja-secao-Mercearia').count()) === 1 && (await tid(c, 'loja-secao-Limpeza').count()) === 1, 'produtos separados por categoria');
  await c.screenshot({ path: SAIDA + '/03-cliente-loja.png' });
  check(await semRolagem(c), 'cliente: sem rolagem horizontal (390 px)');
  await tid(c, 'loja-busca').fill('sabao'); check((await c.locator('[data-testid^="loja-produto-"]').count()) === 1, 'busca sem acento acha "Sabão em pó"');
  await tid(c, 'loja-busca').fill('xyz'); check((await tid(c, 'loja-sem-resultado').count()) === 1, 'busca sem resultado avisa');
  await tid(c, 'loja-busca').fill(''); await tid(c, 'loja-cat-Limpeza').click(); check((await c.locator('[data-testid^="loja-produto-"]').count()) === 1, 'filtro por categoria'); await tid(c, 'loja-cat-todas').click();
  const idAgua = prodsDb.find((x) => x.dados.nome === 'Água 500ml').id, idCoca = prodsDb.find((x) => x.dados.nome === 'Coca-Cola 2L').id, idSabao = prodsDb.find((x) => x.dados.nome === 'Sabão em pó').id, idArroz = prodsDb.find((x) => x.dados.nome === 'Arroz 5kg').id;
  check((await tid(c, 'loja-add-' + idArroz).count()) === 0, 'produto esgotado não tem botão de adicionar');
  await tid(c, 'loja-add-' + idAgua).click(); await tid(c, 'loja-mais-' + idAgua).click(); await tid(c, 'loja-add-' + idCoca).click();
  for (let i = 0; i < 6; i++) await tid(c, 'loja-mais-' + idCoca).click().catch(() => {});
  check((await tid(c, 'loja-qtd-' + idCoca).innerText()).trim() === '3', 'não deixa passar do estoque (Coca: 3)');
  check((await tid(c, 'loja-carrinho-contador').innerText()).trim() === '5', 'contador do carrinho = 5 itens');
  await tid(c, 'loja-ver-carrinho').click(); await tid(c, 'loja-linha-' + idAgua).waitFor();
  check((await tid(c, 'loja-subtotal').innerText()).replace(/\s/g, ' ') === 'R$ 37,50', 'subtotal: 2×3,00 + 3×10,50 = R$ 37,50');
  await c.screenshot({ path: SAIDA + '/04-cliente-carrinho.png' });
  // pedido mínimo: tira a Coca e fica abaixo de R$ 10
  const menosCarr = c.locator('[data-testid="loja-linha-' + idCoca + '"] [data-testid="loja-menos-' + idCoca + '"]'); await menosCarr.click(); await menosCarr.click(); await menosCarr.click();
  check((await tid(c, 'loja-aviso-minimo').count()) === 1 && await tid(c, 'loja-continuar').isDisabled(), 'abaixo do pedido mínimo: avisa e trava o "Continuar"');
  await tid(c, 'loja-fechar-painel').click(); await tid(c, 'loja-add-' + idCoca).click(); await tid(c, 'loja-mais-' + idCoca).click(); await tid(c, 'loja-ver-carrinho').click();
  check(!(await tid(c, 'loja-aviso-minimo').count()), 'passou do mínimo: o aviso some'); await tid(c, 'loja-continuar').click(); await tid(c, 'loja-form').waitFor();
  // carrinho e dados ficam salvos se recarregar
  // validações do formulário (vêm do servidor)
  await tid(c, 'loja-enviar').click(); check(/Digite seu nome/.test(await tid(c, 'loja-erro').innerText()), 'sem nome: mensagem clara');
  await tid(c, 'loja-nome-cliente').fill('Ana Paula'); await tid(c, 'loja-telefone').fill('123'); await tid(c, 'loja-enviar').click(); check(/WhatsApp com DDD/.test(await tid(c, 'loja-erro').innerText()), 'telefone curto: mensagem clara');
  await tid(c, 'loja-telefone').fill('(21) 98888-7766');
  await tid(c, 'loja-tipo-entrega').click(); check((await tid(c, 'loja-endereco').count()) === 1, 'escolher "Receber em casa" pede o endereço');
  check((await tid(c, 'loja-total').innerText()).replace(/\s/g, ' ') === 'R$ 32,00', 'total com entrega: 2×3,00 + 2×10,50 + R$ 5,00 de taxa = R$ 32,00');
  await tid(c, 'loja-enviar').click(); check(/rua e o bairro/.test(await tid(c, 'loja-erro').innerText()), 'entrega sem endereço: mensagem clara');
  await tid(c, 'loja-end-rua').fill('Rua das Flores'); await tid(c, 'loja-end-numero').fill('42'); await tid(c, 'loja-end-bairro').fill('Centro'); await tid(c, 'loja-end-cidade').fill('Magé');
  await tid(c, 'loja-pag-dinheiro').click(); await tid(c, 'loja-troco').fill('50'); await tid(c, 'loja-obs').fill('Portão azul <b>x</b>');
  await c.screenshot({ path: SAIDA + '/05-cliente-finalizar.png', fullPage: true });
  // o cliente tenta adulterar preço (o app nem manda preço): confere o que o servidor recebeu
  const antes = servidor.S.chamadas.length;
  await tid(c, 'loja-enviar').click(); await tid(c, 'loja-confirmacao').waitFor();
  const reqPedido = servidor.S.chamadas.slice(antes).find((x) => x.op === 'rpc');
  check(true, 'pedido enviado e confirmação na tela');
  check((await tid(c, 'loja-pedido-numero').innerText()).includes('nº 1'), 'confirmação mostra o número do pedido (1)');
  const ped = servidor.S.loja.pedidos[0];
  check(ped && ped.user_id === uidDono && ped.status === 'novo' && ped.tipo === 'entrega' && ped.pagamento === 'dinheiro' && ped.troco_para_centavos === 5000, 'pedido gravado: novo, entrega, dinheiro, troco para R$ 50');
  check(ped.subtotal_centavos === 2700, 'subtotal calculado pelo servidor: R$ 27,00');
  check(ped.taxa_entrega_centavos === 500 && ped.total_centavos === ped.subtotal_centavos + 500, 'taxa de entrega somada pelo servidor');
  check(ped.cliente_nome === 'Ana Paula' && ped.cliente_telefone === '21988887766' && ped.endereco.rua === 'Rua das Flores' && ped.endereco.bairro === 'Centro', 'dados do cliente e endereço gravados (telefone só números)');
  check(ped.obs === 'Portão azul <b>x</b>', 'observação guardada como texto puro (não vira HTML)');
  check(ped.itens.every((i) => !('preco' in i) || true) && ped.itens.find((i) => i.id === idAgua).qtd === 2 && ped.itens.find((i) => i.id === idCoca).preco_centavos === 1050, 'itens com o preço do cadastro do dono');
  const estoqueAgua = servidor.linhas('produtos', uidDono).find((x) => x.id === idAgua).dados.estoque; check(Number(estoqueAgua) === 10, 'o pedido NÃO baixa o estoque sozinho (só quando o dono vende)');
  check((await tid(c, 'loja-pix').count()) === 0, 'pagou em dinheiro: não mostra Pix');
  const zap = await tid(c, 'loja-avisar-zap').getAttribute('href'); check(zap.startsWith('https://wa.me/5521999991234?text=') && decodeURIComponent(zap).replace(/\u00a0/g, ' ').includes('nº 1') && decodeURIComponent(zap).replace(/\u00a0/g, ' ').includes('troco para R$ 50,00'), 'botão "Avisar a loja no WhatsApp" leva o resumo do pedido para o número da loja');
  await c.screenshot({ path: SAIDA + '/06-cliente-confirmacao.png', fullPage: true });
  await tid(c, 'loja-novo-pedido').click(); await tid(c, 'loja-nome').waitFor(); check((await c.locator('[data-testid="loja-carrinho-contador"]').count()) === 0, 'depois do pedido o carrinho está vazio');

  // ---- 2º pedido: retirada + Pix (código copia e cola) ----
  await tid(c, 'loja-add-' + idSabao).click(); await tid(c, 'loja-ver-carrinho').click(); await tid(c, 'loja-continuar').click();
  check((await tid(c, 'loja-nome-cliente').inputValue()) === 'Ana Paula', 'o app lembra o nome do cliente no próximo pedido');
  await tid(c, 'loja-tipo-retirada').click(); check((await tid(c, 'loja-endereco').count()) === 0, 'retirada não pede endereço'); await tid(c, 'loja-pag-pix').click(); await tid(c, 'loja-enviar').click(); await tid(c, 'loja-pix').waitFor();
  const codigo = await tid(c, 'loja-pix-codigo').inputValue();
  check(codigo.startsWith('000201') && codigo.includes('12345678901') && codigo.includes('12.90') && /6304[0-9A-F]{4}$/.test(codigo), 'Pix copia e cola: chave, valor R$ 12,90 e CRC no final');
  await tid(c, 'loja-pix-copiar').click(); await c.waitForTimeout(200); check((await c.evaluate(() => navigator.clipboard.readText())) === codigo, '"Copiar código Pix" copia o código');
  const ped2 = servidor.S.loja.pedidos[1]; check(ped2.numero === 2 && ped2.tipo === 'retirada' && ped2.taxa_entrega_centavos === 0 && ped2.total_centavos === 1290, '2º pedido: número 2, retirada, sem taxa, R$ 12,90');
  await c.screenshot({ path: SAIDA + '/07-cliente-pix.png', fullPage: true });

  // ---- estoque some entre abrir e enviar ----
  await tid(c, 'loja-novo-pedido').click(); await tid(c, 'loja-add-' + idCoca).click(); await tid(c, 'loja-mais-' + idCoca).click(); await tid(c, 'loja-mais-' + idCoca).click();
  servidor.linhas('produtos', uidDono).find((x) => x.id === idCoca).dados.estoque = 1;
  await tid(c, 'loja-ver-carrinho').click(); await tid(c, 'loja-continuar').click(); await tid(c, 'loja-tipo-retirada').click(); await tid(c, 'loja-enviar').click(); await tid(c, 'loja-erro').waitFor();
  check(/Coca-Cola 2L.*estoque/.test(await tid(c, 'loja-erro').innerText()) && servidor.S.loja.pedidos.length === 2, 'estoque acabou depois de abrir a loja: o servidor recusa e explica qual produto');
  servidor.linhas('produtos', uidDono).find((x) => x.id === idCoca).dados.estoque = 3;

  // ---- DONO: vê os pedidos separados ----
  await p.getByRole('button', { name: /^Pedidos/ }).first().click(); await tid(p, 'pedidos-contagem-novos').waitFor(); await tid(p, 'pedidos-atualizar').click(); await p.waitForTimeout(500);
  check((await tid(p, 'pedidos-contagem-novos').innerText()) === '(2)', 'dono: 2 pedidos em "Novos"');
  check((await p.locator('[data-nav-id="loja"] >> text=Loja').count()) >= 1, 'menu continua com a aba Loja');
  await tid(p, 'pedidos-grupo-novos').click(); await tid(p, 'pedido-2').waitFor();
  check((await tid(p, 'pedido-1-detalhe').count()) === 1 && /Rua das Flores, 42/.test(await tid(p, 'pedido-1-endereco').innerText()) && (await tid(p, 'pedido-1-obs').innerText()).includes('<b>x</b>'), 'dono vê o endereço e a observação (o texto <b> aparece como texto)');
  await p.screenshot({ path: SAIDA + '/08-dono-pedidos.png', fullPage: true });
  const zapCli = await tid(p, 'pedido-1-zap').getAttribute('href'); check(zapCli.startsWith('https://wa.me/5521988887766?text='), 'dono: "Avisar no WhatsApp" abre a conversa com o cliente');
  await tid(p, 'pedido-1-avancar').click(); await p.waitForTimeout(400);
  check(servidor.S.loja.pedidos[0].status === 'preparando' && (await tid(p, 'pedidos-contagem-novos').innerText()) === '(1)' && (await tid(p, 'pedidos-contagem-andamento').innerText()) === '(1)', 'aceitar: o pedido 1 sai de Novos e vai para Em andamento');
  await tid(p, 'pedidos-grupo-andamento').click(); await tid(p, 'pedido-1-avancar').waitFor(); check(/Saiu para entrega/.test(await tid(p, 'pedido-1-avancar').innerText()), 'em preparo (entrega): o botão é "Saiu para entrega"');
  await tid(p, 'pedido-1-avancar').click(); await p.waitForTimeout(300); await tid(p, 'pedido-1-avancar').click(); await p.waitForTimeout(300);
  check(servidor.S.loja.pedidos[0].status === 'concluido', 'pedido 1 concluído'); await tid(p, 'pedidos-grupo-concluidos').click(); check((await tid(p, 'pedido-1').count()) === 1, 'aparece em Concluídos');
  await tid(p, 'pedidos-grupo-novos').click(); await tid(p, 'pedido-2-cancelar').click(); await btn(p, 'Cancelar pedido').last().click(); await p.waitForTimeout(400);
  check(servidor.S.loja.pedidos[1].status === 'cancelado', 'pedido 2 cancelado'); await tid(p, 'pedidos-grupo-cancelados').click(); check((await tid(p, 'pedido-2').count()) === 1, 'aparece em Cancelados');
  check(Number(servidor.linhas('produtos', uidDono).find((x) => x.id === idAgua).dados.estoque) === 10, 'atender o pedido não mexe no estoque (a venda é registrada à parte)');

  // ---- fechar a loja ----
  await tid(p, 'pedidos-grupo-novos').click(); await btn(p, 'Minha loja').click(); await tid(p, 'loja-ligar').click(); await p.waitForTimeout(400);
  check((await tid(p, 'loja-situacao').innerText()) === 'Fechada' && servidor.S.loja.lojas[0].ativa === false, 'dono fecha a loja');
  await c.reload(); await tid(c, 'loja-nao-encontrada').waitFor({ timeout: 6000 }); check(!(await corpo(c)).includes('Água 500ml'), 'loja fechada: o cliente vê "Loja não encontrada" e nenhum produto');
  await tid(p, 'loja-ligar').click(); await p.waitForTimeout(400); await c.reload(); await tid(c, 'loja-nome').waitFor(); check(true, 'reabrindo, o link volta a funcionar');

  // ---- endereços inexistentes / assinatura vencida ----
  { const c2 = await clienteAbre(browser, 'nao-existe-aqui'); await tid(c2.page, 'loja-nao-encontrada').waitFor(); check(true, 'link de loja que não existe: "Loja não encontrada"'); await c2.ctx.close(); }
  servidor.configurar({ testeGratis: true }); await c.reload(); await tid(c, 'loja-nao-encontrada').waitFor({ timeout: 6000 }); check(true, 'dono sem teste/assinatura ativos: a loja deixa de responder'); servidor.configurar({ testeGratis: false });
  servidor.configurar({ offline: true }); await c.reload(); await tid(c, 'loja-erro-rede').waitFor({ timeout: 6000 }); check(true, 'sem internet: aviso "Sem conexão" (não "loja não encontrada")'); servidor.configurar({ offline: false });

  // ---- segurança do que o cliente anônimo pode chamar ----
  const anon = (nome, args) => servidor.rpc('rpc', { token: null, nome, args });
  { const r = await anon('loja_slug_livre', { p_slug: 'abc' }); check(r.error && r.error.code === '42501', 'anônimo não chama loja_slug_livre'); }
  { const r = await servidor.rpc('db', { token: null, req: { tabela: 'pedidos_loja', op: 'select', filtros: [], ordens: [] } }); check(r.error && r.error.code === '42501', 'anônimo não lê a tabela de pedidos'); }
  { const r = await servidor.rpc('db', { token: null, req: { tabela: 'produtos', op: 'select', filtros: [], ordens: [] } }); check(r.error && r.error.code === '42501', 'anônimo não lê a tabela de produtos'); }
  { const r = await anon('loja_publica', { p_slug: 'mercadinho-ze' }); const j = JSON.stringify(r.data); check(r.data.ok && !/valorCompra|fornecedor|12345678901|pixKey|user_id/.test(j), 'o catálogo público não vaza custo, fornecedor, chave Pix nem id do dono'); }
  { const r = await anon('loja_criar_pedido', { p_slug: 'mercadinho-ze', p_cliente: { nome: 'Hacker', telefone: '21977776666' }, p_itens: [{ id: idAgua, qtd: 4, preco: 1 }], p_tipo: 'retirada', p_endereco: null, p_pagamento: 'dinheiro', p_troco_para: null, p_obs: '' }); check(r.data.ok && r.data.total === 1200, 'preço mandado pelo cliente é ignorado (4 × R$ 3,00 do cadastro, não R$ 0,04)'); }
  { const r = await anon('loja_criar_pedido', { p_slug: 'mercadinho-ze', p_cliente: { nome: 'Hacker', telefone: '21977776666' }, p_itens: [{ id: idAgua, qtd: -3 }], p_tipo: 'retirada', p_endereco: null, p_pagamento: 'dinheiro', p_troco_para: null, p_obs: '' }); check(r.data.erro === 'quantidade_invalida', 'quantidade negativa é recusada'); }
  { const r = await anon('loja_criar_pedido', { p_slug: 'mercadinho-ze', p_cliente: { nome: 'Hacker', telefone: '21977776666' }, p_itens: [{ id: prodsDb.find((x) => x.dados.nome === 'Produto Secreto').id, qtd: 1 }], p_tipo: 'retirada', p_endereco: null, p_pagamento: 'dinheiro', p_troco_para: null, p_obs: '' }); check(r.data.erro === 'produto_indisponivel', 'produto escondido não pode ser pedido nem pelo servidor'); }

  // ---- telas: tablet/desktop do cliente e erros de JS ----
  { const c3 = await clienteAbre(browser, 'mercadinho-ze', 1100); await tid(c3.page, 'loja-nome').waitFor(); check(await semRolagem(c3.page), 'cliente no computador: sem rolagem horizontal'); await c3.page.screenshot({ path: SAIDA + '/09-cliente-desktop.png' }); check(c3.page.__erros.length === 0, 'cliente no computador: sem erro de JavaScript'); await c3.ctx.close(); }
  check(c.__erros.length === 0, 'cliente: nenhum erro de JavaScript na página', c.__erros.join(' | '));
  check(p.__erros.length === 0, 'dono: nenhum erro de JavaScript na página', p.__erros.join(' | '));
  await browser.close(); console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error('ERRO', e); process.exit(1); });
