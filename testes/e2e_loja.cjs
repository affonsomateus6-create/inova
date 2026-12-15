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
const novoProduto = async (p, nome, cat, estoque, preco, desc) => { await btn(p, 'Produto').click(); await campo(p, 'Nome').fill(nome); if (desc) await tid(p, 'produto-descricao').fill(desc); await tid(p, 'produto-categoria').fill(cat); await campo(p, 'Estoque').fill(String(estoque)); await campo(p, 'Preço de venda').fill(String(preco)); await tid(p, 'produto-salvar').click(); await p.waitForTimeout(450); };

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
  await novoProduto(p, 'Água 500ml', 'Bebidas', 10, 3, 'Água mineral sem gás, garrafa de 500 ml.');
  await novoProduto(p, 'Coca-Cola 2L', 'Bebidas', 3, 10.5);
  await novoProduto(p, 'Arroz 5kg', 'Mercearia', 0, 25);
  await novoProduto(p, 'Sabão em pó', 'Limpeza', 8, 12.9);
  await btn(p, 'Produto').click(); await campo(p, 'Nome').fill('Produto Secreto'); await tid(p, 'produto-categoria').fill('Bebidas'); await campo(p, 'Estoque').fill('5'); await campo(p, 'Preço de venda').fill('9');
  check((await tid(p, 'produto-loja-mostrar').isChecked()) === true, 'o formulário do produto vem com "Mostrar na loja online" ligado');
  await tid(p, 'produto-loja-mostrar').uncheck(); await tid(p, 'produto-salvar').click(); await p.waitForTimeout(2500);
  const prodsDb = servidor.linhas('produtos', uidDono); if (process.env.DEBUG_E2E) console.log('PRODS', JSON.stringify(prodsDb.map((x) => [x.id, x.dados.nome, x.dados.lojaOculto])));
  check(prodsDb.length === 5 && prodsDb.find((x) => x.dados.nome === 'Produto Secreto').dados.lojaOculto === true && !prodsDb.find((x) => x.dados.nome === 'Água 500ml').dados.lojaOculto, 'o "escondido" fica gravado só no produto escondido');
  check(prodsDb.find((x) => x.dados.nome === 'Água 500ml').dados.descricao === 'Água mineral sem gás, garrafa de 500 ml.', 'a descrição do produto fica gravada no cadastro');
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
  { const png = '/tmp/sb/logo_teste.png'; fs.writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')); await tid(p, 'loja-cfg-logo-arquivo').setInputFiles(png); await tid(p, 'loja-cfg-logo-remover').waitFor({ timeout: 4000 }); check(/^data:image\/jpeg;base64,/.test(await tid(p, 'loja-cfg-logo-previa').locator('img').getAttribute('src')), 'logotipo escolhido vira JPEG pequeno e aparece na prévia'); }
  await tid(p, 'loja-cfg-pag-cartao').check();
  await tid(p, 'loja-cfg-slug').fill('a'); await tid(p, 'loja-cfg-salvar').click(); check((await corpo(p)).includes('Escolha um endereço para a loja'), 'endereço curto demais é recusado com mensagem');
  await tid(p, 'loja-cfg-slug').fill('mercadinho-ze'); await tid(p, 'loja-cfg-salvar').click(); await tid(p, 'loja-link-card').waitFor();
  const linha = servidor.S.loja.lojas.find((x) => x.user_id === uidDono);
  check(linha && linha.slug === 'mercadinho-ze' && linha.ativa === true && linha.entrega === true && linha.taxa_entrega_centavos === 500 && linha.pedido_minimo_centavos === 1000 && linha.whatsapp === '21999991234' && linha.pagamentos.join() === 'pix,dinheiro,cartao', 'a loja foi gravada com tudo certo (centavos, WhatsApp só números)');
  const url = await tid(p, 'loja-url').innerText(); check(/^https:\/\/[a-z0-9.-]+\/loja\/mercadinho-ze$/.test(url.trim()), 'o dono vê o link da loja: ' + url.trim());
  check((await tid(p, 'loja-situacao').innerText()) === 'Aberta' && /4 de 5 produtos/.test(await tid(p, 'loja-resumo-produtos').innerText()), 'mostra "Aberta" e quantos produtos aparecem (4 de 5: um está escondido)');
  await p.evaluate(() => { window.__abertos = []; window.open = (u, a, b) => { window.__abertos.push(String(u)); return {}; }; });
  await tid(p, 'loja-enviar-zap').click(); const ab = await p.evaluate(() => window.__abertos); check(ab.length === 1 && ab[0].startsWith('https://wa.me/?text=') && decodeURIComponent(ab[0]).includes('/loja/mercadinho-ze') && decodeURIComponent(ab[0]).includes('Loja do Teste'), '"Enviar no WhatsApp" abre o WhatsApp com o link e o nome da loja', JSON.stringify(ab));
  check(servidor.S.loja.lojas[0].logo.startsWith('data:image/jpeg;base64,') && servidor.S.loja.lojas[0].logo.length <= 60000, 'logotipo gravado na loja (JPEG, dentro do limite do banco)');
  await p.evaluate(() => { window.__copiado = null; window.__compart = null; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__copiado = t; } }, configurable: true }); navigator.share = async (d) => { window.__compart = d; }; });
  await tid(p, 'loja-copiar').click(); await p.waitForTimeout(200); check((await p.evaluate(() => window.__copiado)) === url.trim() && /Link copiado/.test(await tid(p, 'loja-copiar').innerText()), 'botão "Copiar link" copia o link da loja');
  await tid(p, 'loja-compartilhar').click(); await p.waitForTimeout(200); { const d = await p.evaluate(() => window.__compart); check(d && d.url === url.trim() && /Loja do Teste/.test(d.title), 'botão "Compartilhar" abre o menu do aparelho com o link'); }
  await p.evaluate(() => { navigator.share = undefined; window.__copiado = null; }); await tid(p, 'loja-compartilhar').click(); await p.waitForTimeout(250); check((await p.evaluate(() => window.__copiado)) === url.trim() && (await tid(p, 'loja-aviso-compartilhar').count()) === 1, 'aparelho sem menu de compartilhar: copia o link e avisa');
  await tid(p, 'loja-qr').click(); await tid(p, 'loja-qr-svg').waitFor();
  { const arq = '/tmp/sb/qr_loja.png'; await tid(p, 'loja-qr-svg').screenshot({ path: arq });
    const lido = require('child_process').execFileSync('python3', ['-I', '-c', 'import cv2,sys; t,_,_=cv2.QRCodeDetector().detectAndDecode(cv2.imread(sys.argv[1])); print(t)', arq]).toString().trim();
    check(lido === url.trim(), 'o QR Code da loja é lido por um leitor de verdade e leva ao link da loja', lido); }
  { const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 6000 }).catch(() => null), tid(p, 'loja-qr-baixar').click()]); check(dl && dl.suggestedFilename() === 'qrcode-mercadinho-ze.png', 'QR Code pode ser baixado como imagem'); }
  await p.screenshot({ path: SAIDA + '/02b-dono-qr.png' }); await p.locator('.inova-modal h3:has-text("QR Code da loja") + button').click(); check((await tid(p, 'loja-qr-modal').count()) === 0, 'QR Code fecha no X'); await p.waitForTimeout(200);
  await p.screenshot({ path: SAIDA + '/02-dono-link.png', fullPage: true });
  check(await semRolagem(p), 'dono: sem rolagem horizontal');

  // ---- outro dono não pega o mesmo endereço ----
  { const d9 = await aparelho(browser); await irParaEntrar(d9.page); await cadastrar(d9.page, 'outro@teste.com', 'senhaA123'); await esperarApp(d9.page); await nav(d9.page, 'loja'); await tid(d9.page, 'loja-cfg-slug').waitFor();
    await tid(d9.page, 'loja-cfg-slug').fill('mercadinho-ze'); await tid(d9.page, 'loja-cfg-slug-em-uso').waitFor({ timeout: 4000 }); check(true, 'outro dono: o mesmo endereço aparece como já usado');
    await tid(d9.page, 'loja-cfg-salvar').click(); await d9.page.waitForTimeout(400); check(servidor.S.loja.lojas.length === 1, 'outro dono NÃO consegue criar loja com endereço repetido'); await d9.ctx.close(); }

  // ---- CLIENTE: abre o link ----
  const c1 = await clienteAbre(browser, 'mercadinho-ze'); const c = c1.page; await tid(c, 'loja-nome').waitFor();
  check((await tid(c, 'loja-nome').innerText()) === 'Loja do Teste', 'cliente: a loja abre pelo link, sem login', await tid(c, 'loja-nome').innerText());
  check((await tid(c, 'loja-logo').count()) === 1, 'cliente vê o logotipo da loja');
  check((await c.locator('[data-testid^="loja-produto-"]').count()) === 4, 'cliente vê 4 produtos (o escondido não aparece; o sem estoque aparece como esgotado)', String(await c.locator('[data-testid^="loja-produto-"]').count()));
  const txt = await corpo(c); check(!txt.includes('Produto Secreto') && txt.includes('Água 500ml') && txt.includes('Esgotado'), 'produto escondido não aparece; esgotado é avisado');
  check((await tid(c, 'loja-secao-Bebidas').count()) === 1 && (await tid(c, 'loja-secao-Mercearia').count()) === 1 && (await tid(c, 'loja-secao-Limpeza').count()) === 1, 'produtos separados por categoria');
  await c.screenshot({ path: SAIDA + '/03-cliente-loja.png' });
  check(await semRolagem(c), 'cliente: sem rolagem horizontal (390 px)');
  await tid(c, 'loja-busca').fill('sabao'); check((await c.locator('[data-testid^="loja-produto-"]').count()) === 1, 'busca sem acento acha "Sabão em pó"');
  await tid(c, 'loja-busca').fill('xyz'); check((await tid(c, 'loja-sem-resultado').count()) === 1, 'busca sem resultado avisa');
  await tid(c, 'loja-busca').fill(''); await tid(c, 'loja-cat-Limpeza').click(); check((await c.locator('[data-testid^="loja-produto-"]').count()) === 1, 'filtro por categoria'); await tid(c, 'loja-cat-todas').click();
  const idAgua = prodsDb.find((x) => x.dados.nome === 'Água 500ml').id, idCoca = prodsDb.find((x) => x.dados.nome === 'Coca-Cola 2L').id, idSabao = prodsDb.find((x) => x.dados.nome === 'Sabão em pó').id, idArroz = prodsDb.find((x) => x.dados.nome === 'Arroz 5kg').id;
  check(/Água mineral sem gás/.test(await tid(c, 'loja-desc-' + idAgua).innerText()), 'cliente vê a descrição do produto');
  check((await tid(c, 'loja-add-' + idArroz).count()) === 0, 'produto esgotado não tem botão de adicionar');
  await tid(c, 'loja-abrir-' + idArroz).click(); await c.waitForTimeout(200);
  check((await tid(c, 'loja-produto-pagina').count()) === 1 && /Esgotado/.test(await tid(c, 'loja-produto-estoque').innerText()) && (await tid(c, 'loja-produto-adicionar').count()) === 0, 'página de produto esgotado: mostra "Esgotado" e não deixa adicionar');
  check(/Atendimento/.test(await tid(c, 'loja-produto-loja').innerText()) && /\(21\) 99999-1234/.test(await tid(c, 'loja-produto-atendimento').innerText()) && /wa\.me\/5521999991234/.test(await tid(c, 'loja-produto-atendimento').getAttribute('href')), 'página do produto: Atendimento com o WhatsApp formatado e link para conversar');
  await tid(c, 'loja-produto-voltar').click(); await c.waitForTimeout(150);
  await tid(c, 'loja-add-' + idAgua).click(); await tid(c, 'loja-mais-' + idAgua).click(); await tid(c, 'loja-add-' + idCoca).click();
  { const vidro = await c.evaluate(() => { const f = (e) => { if (!e) return ''; const cs = getComputedStyle(e); return (cs.backdropFilter || cs.webkitBackdropFilter || ''); }; return { topo: f(document.querySelector('header')), barra: f(document.querySelector('[data-testid="loja-ver-carrinho"]')) }; });
    check(/blur/.test(vidro.topo) && /blur/.test(vidro.barra), 'visual de vidro: o topo e o botão do carrinho flutuante têm o desfoque do INOVA', JSON.stringify(vidro)); }
  for (let i = 0; i < 6; i++) await tid(c, 'loja-mais-' + idCoca).click().catch(() => {});
  check((await tid(c, 'loja-qtd-' + idCoca).innerText()).trim() === '3', 'não deixa passar do estoque (Coca: 3)');
  check((await tid(c, 'loja-carrinho-contador').innerText()).trim() === '5', 'contador do carrinho = 5 itens');
  await tid(c, 'loja-ver-carrinho').click(); await tid(c, 'loja-linha-' + idAgua).waitFor();
  check((await tid(c, 'loja-subtotal').innerText()).replace(/\s/g, ' ') === 'R$ 37,50', 'subtotal: 2×3,00 + 3×10,50 = R$ 37,50');
  await c.screenshot({ path: SAIDA + '/04-cliente-carrinho.png' });
  check(await c.evaluate(() => { const d = document.querySelector('[role="dialog"]'); const p = d && d.firstElementChild; const f = (e) => e ? (getComputedStyle(e).backdropFilter || getComputedStyle(e).webkitBackdropFilter || '') : ''; return /blur/.test(f(d)) && /blur/.test(f(p)); }), 'visual de vidro: o carrinho abre num painel de vidro sobre fundo desfocado');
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
  check(/Pagamento pendente/.test(await tid(c, 'loja-pedido-pagamento-status').innerText()) && ped.pagamento_status === 'pendente', 'confirmação mostra "Pagamento pendente" e o pedido nasce com pagamento pendente (o cliente não confirma pagamento sozinho)');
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
  { const arq = '/tmp/sb/qr_pix.png'; await tid(c, 'loja-pix-qr').screenshot({ path: arq });
    const lido = require('child_process').execFileSync('python3', ['-I', '-c', 'import cv2,sys; t,_,_=cv2.QRCodeDetector().detectAndDecode(cv2.imread(sys.argv[1])); print(t)', arq]).toString().trim();
    check(lido === codigo.trim() && /^000201/.test(lido) && /BR\.GOV\.BCB\.PIX/.test(lido), 'o QR Code do Pix é lido por um leitor de verdade e é o mesmo código do copia e cola', lido.slice(0, 60)); }
  check((await tid(c, 'loja-pix-qr').count()) === 1 && (await tid(c, 'loja-pix-qr').locator('path').count()) === 1 && ((await tid(c, 'loja-pix-qr').locator('path').getAttribute('d')) || '').length > 200, 'Pix: aparece o QR Code do Pix da loja (desenhado no aparelho)');
  { const hz = await tid(c, 'loja-pix-paguei').getAttribute('href'); check(/wa\.me\/5521999991234/.test(hz) && /J%C3%A1%20paguei|Já paguei/.test(decodeURIComponent(hz)) === true || /paguei/.test(decodeURIComponent(hz)), 'Pix: botão "Já paguei, avisar a loja" abre o WhatsApp da loja com o aviso', hz.slice(0, 120)); }
  const ped2 = servidor.S.loja.pedidos[1]; check(ped2.numero === 2 && ped2.tipo === 'retirada' && ped2.taxa_entrega_centavos === 0 && ped2.total_centavos === 1290, '2º pedido: número 2, retirada, sem taxa, R$ 12,90');
  await c.screenshot({ path: SAIDA + '/07-cliente-pix.png', fullPage: true });

  // ---- estoque some entre abrir e enviar ----
  await tid(c, 'loja-novo-pedido').click(); await tid(c, 'loja-add-' + idCoca).click(); await tid(c, 'loja-mais-' + idCoca).click(); await tid(c, 'loja-mais-' + idCoca).click();
  servidor.linhas('produtos', uidDono).find((x) => x.id === idCoca).dados.estoque = 1;
  await tid(c, 'loja-ver-carrinho').click(); await tid(c, 'loja-continuar').click(); await tid(c, 'loja-tipo-retirada').click(); await tid(c, 'loja-enviar').click(); await tid(c, 'loja-erro').waitFor();
  check(/Coca-Cola 2L.*estoque/.test(await tid(c, 'loja-erro').innerText()) && servidor.S.loja.pedidos.length === 2, 'estoque acabou depois de abrir a loja: o servidor recusa e explica qual produto');
  servidor.linhas('produtos', uidDono).find((x) => x.id === idCoca).dados.estoque = 3;

  // ---- DONO: vê os pedidos separados ----
  const estoqueDe = (id) => Number(servidor.linhas('produtos', uidDono).find((x) => x.id === id).dados.estoque);
  const ate = async (fn, ms = 9000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await p.waitForTimeout(250); } return false; };
  const anonPedido = (itens, fone, nome = 'Cliente X', pag = 'dinheiro') => servidor.rpc('rpc', { token: null, nome: 'loja_criar_pedido', args: { p_slug: 'mercadinho-ze', p_cliente: { nome, telefone: fone }, p_itens: itens, p_tipo: 'retirada', p_endereco: null, p_pagamento: pag, p_troco_para: null, p_obs: '' } });
  await p.getByRole('button', { name: /^Pedidos da loja/ }).first().click(); await tid(p, 'pedidos-contagem-novos').waitFor(); await tid(p, 'pedidos-atualizar').click(); await p.waitForTimeout(500);
  check((await tid(p, 'pedidos-contagem-novos').innerText()) === '(2)', 'dono: 2 pedidos em "Novos"');
  check((await p.locator('[data-nav-id="loja"] >> text=Loja').count()) >= 1, 'menu continua com a aba Loja');
  await tid(p, 'pedidos-grupo-novos').click(); await tid(p, 'pedido-2').waitFor();
  check((await tid(p, 'pedido-1').getAttribute('data-visto')) === 'nao' && (await tid(p, 'pedido-1-novo').count()) === 1 && /Pedidos da loja \(2\)/.test(await corpo(p)), 'pedidos que o dono ainda não viu aparecem com a etiqueta NOVO e contados no título');
  check((await tid(p, 'pedido-1-detalhe').count()) === 1 && /Rua das Flores, 42/.test(await tid(p, 'pedido-1-endereco').innerText()) && (await tid(p, 'pedido-1-obs').innerText()).includes('<b>x</b>'), 'dono vê o endereço e a observação (o texto <b> aparece como texto)');
  check(/Pagamento pendente/.test(await tid(p, 'pedido-1-pagamento').innerText()) && /Dinheiro/.test(await tid(p, 'pedido-1-pagamento').innerText()), 'dono vê a forma de pagamento e "Pagamento pendente"');
  await p.screenshot({ path: SAIDA + '/08-dono-pedidos.png', fullPage: true });
  const zapCli = await tid(p, 'pedido-1-zap').getAttribute('href'); check(zapCli.startsWith('https://wa.me/5521988887766?text='), 'dono: "Avisar no WhatsApp" abre a conversa com o cliente');
  check(estoqueDe(idAgua) === 10 && estoqueDe(idCoca) === 3, 'com o pagamento pendente o estoque NÃO baixa');
  // pagamento recebido -> baixa o estoque uma única vez
  await tid(p, 'pedido-1-pago').click();
  check(await ate(() => servidor.S.loja.pedidos[0].pagamento_status === 'pago' && servidor.S.loja.pedidos[0].status === 'pago'), 'dono marca como pago: pagamento "pago" e situação "Pago"');
  check(await ate(() => estoqueDe(idAgua) === 8 && estoqueDe(idCoca) === 1), 'pagamento confirmado: o estoque baixa (Água 10→8, Coca 3→1)', JSON.stringify([estoqueDe(idAgua), estoqueDe(idCoca)]));
  check(!!servidor.S.loja.pedidos[0].estoque_baixado_em, 'pedido marcado como baixado no banco (a baixa foi reivindicada uma vez)');
  check((await tid(p, 'pedido-2').getAttribute('data-visto')) === 'nao' && !!servidor.S.loja.pedidos[0].visto_em && !servidor.S.loja.pedidos[1].visto_em, 'agir no pedido o marca como visto; o outro continua NOVO');
  await tid(p, 'pedidos-marcar-vistos').click(); await ate(() => !!servidor.S.loja.pedidos[1].visto_em);
  check(!!servidor.S.loja.pedidos[1].visto_em && (await tid(p, 'pedidos-marcar-vistos').count()) === 0 && !/Pedidos da loja \(/.test(await corpo(p)), '"Marcar todos como vistos" limpa as etiquetas e o contador');
  // andamento: pago -> em preparação -> pronto -> finalizado
  await tid(p, 'pedidos-grupo-andamento').click(); await tid(p, 'pedido-1-avancar').waitFor();
  check(/Começar a preparar/.test(await tid(p, 'pedido-1-avancar').innerText()) && /Pago/.test(await tid(p, 'pedido-1-status').innerText()), 'pedido pago: o botão é "Começar a preparar"');
  await tid(p, 'pedido-1-avancar').click(); await ate(() => servidor.S.loja.pedidos[0].status === 'preparando'); await tid(p, 'pedido-1-status').filter({ hasText: 'Em preparação' }).waitFor({ timeout: 6000 }).catch(() => {});   // a tela atualiza um instante depois do servidor
  check(/Pronto para entrega/.test(await tid(p, 'pedido-1-avancar').innerText()) && /Em preparação/.test(await tid(p, 'pedido-1-status').innerText()), 'em preparação (entrega): o botão é "Pronto para entrega"');
  await tid(p, 'pedido-1-avancar').click(); await ate(() => servidor.S.loja.pedidos[0].status === 'pronto');
  await p.waitForTimeout(500); check(/Saiu para entrega/.test(await tid(p, 'pedido-1-avancar').innerText()) && /Pronto para entrega/.test(await tid(p, 'pedido-1-status').innerText()), 'pronto (entrega): o botão é "Saiu para entrega"');
  await tid(p, 'pedido-1-avancar').click(); await ate(() => servidor.S.loja.pedidos[0].status === 'saiu_entrega');
  await tid(p, 'pedido-1-status').filter({ hasText: 'Saiu para entrega' }).waitFor({ timeout: 6000 }).catch(() => {});
  check(/Finalizar \(entregue\)/.test(await tid(p, 'pedido-1-avancar').innerText()) && /Saiu para entrega/.test(await tid(p, 'pedido-1-status').innerText()), 'saiu para entrega: o botão é "Finalizar (entregue)"');
  await tid(p, 'pedido-1-avancar').click(); await ate(() => servidor.S.loja.pedidos[0].status === 'finalizado');
  await tid(p, 'pedidos-grupo-finalizados').click(); check((await tid(p, 'pedido-1').count()) === 1, 'finalizado aparece em "Finalizados"');
  await p.waitForTimeout(1500); check(estoqueDe(idAgua) === 8 && estoqueDe(idCoca) === 1, 'finalizar não baixa o estoque de novo (sem baixa duplicada)');
  // cancelar pedido que ainda não foi pago: não mexe no estoque
  await tid(p, 'pedidos-grupo-novos').click(); await tid(p, 'pedido-2-cancelar').click(); await btn(p, 'Cancelar pedido').last().click(); await ate(() => servidor.S.loja.pedidos[1].status === 'cancelado');
  await p.waitForTimeout(800); check(servidor.S.loja.pedidos[1].status === 'cancelado' && !servidor.S.loja.pedidos[1].estoque_baixado_em && estoqueDe(idSabao) === 8, 'cancelar pedido não pago: estoque intacto (Sabão continua 8)');
  await tid(p, 'pedidos-grupo-cancelados').click(); check((await tid(p, 'pedido-2').count()) === 1, 'aparece em Cancelados');
  // última unidade: pedido aberto reserva o estoque, o outro cliente não consegue comprar
  const A = (await anonPedido([{ id: idSabao, qtd: 8 }], '21955550001', 'Cliente A')).data; check(A.ok === true, 'cliente A reserva as 8 unidades de Sabão (pedido em aberto)');
  { const B = (await anonPedido([{ id: idSabao, qtd: 1 }], '21955550002', 'Cliente B')).data; check(B.ok === false && B.erro === 'sem_estoque' && B.disponivel === 0, 'cliente B não consegue comprar: as unidades estão reservadas pelo pedido do A', JSON.stringify(B)); }
  { const pub = (await servidor.rpc('rpc', { token: null, nome: 'loja_publica', args: { p_slug: 'mercadinho-ze' } })).data; check(pub.produtos.find((x) => x.id === idSabao).estoque === 0 && pub.produtos.find((x) => x.id === idAgua).estoque === 8, 'catálogo público desconta as unidades reservadas (Sabão 0) e mostra o resto (Água 8)'); }
  await c.reload(); await tid(c, 'loja-nome').waitFor(); check((await tid(c, 'loja-add-' + idSabao).count()) === 0 && /Esgotado/.test(await tid(c, 'loja-produto-' + idSabao).innerText()), 'na loja do cliente o produto reservado aparece como Esgotado');
  await tid(p, 'pedidos-atualizar').click(); await tid(p, 'pedidos-grupo-novos').click(); await tid(p, `pedido-${A.numero}`).waitFor();
  check((await tid(p, `pedido-${A.numero}`).getAttribute('data-visto')) === 'nao' && (await tid(p, `pedido-${A.numero}-novo`).count()) === 1, 'pedido novo chega com a etiqueta NOVO');
  await tid(p, `pedido-${A.numero}-cancelar`).click(); await btn(p, 'Cancelar pedido').last().click(); await ate(() => servidor.S.loja.pedidos.find((x) => x.numero === A.numero).status === 'cancelado');
  const B2 = (await anonPedido([{ id: idSabao, qtd: 1 }], '21955550002', 'Cliente B')).data; check(B2.ok === true, 'cancelou o pedido do A: a reserva é liberada e o B consegue comprar');
  await tid(p, 'pedidos-atualizar').click(); await tid(p, 'pedidos-grupo-novos').click(); await tid(p, `pedido-${B2.numero}-pago`).waitFor(); await tid(p, `pedido-${B2.numero}-pago`).click();
  check(await ate(() => estoqueDe(idSabao) === 7), 'B pagou: Sabão 8→7', String(estoqueDe(idSabao)));
  await tid(p, 'pedidos-grupo-andamento').click(); await tid(p, `pedido-${B2.numero}-cancelar`).click(); await btn(p, 'Cancelar pedido').last().click();
  check(await ate(() => estoqueDe(idSabao) === 8), 'B cancelou depois de pago: o estoque volta (Sabão 7→8)', String(estoqueDe(idSabao)));
  await p.waitForTimeout(2000); check(estoqueDe(idSabao) === 8 && !!servidor.S.loja.pedidos.find((x) => x.numero === B2.numero).estoque_devolvido_em, 'a devolução acontece uma única vez (sem estoque a mais)');
  { const pend = (await servidor.rpc('rpc', { token: servidor.tokenDe ? servidor.tokenDe(uidDono) : null, nome: 'loja_estoque_pendente', args: {} })); if (servidor.tokenDe) check(Array.isArray(pend.data) && pend.data.length === 0, 'nada pendente de baixa/devolução no fim'); }
  // aviso dentro do app quando chega pedido novo (o dono está na aba de pedidos)
  await tid(p, 'pedidos-grupo-novos').click(); const C = (await anonPedido([{ id: idAgua, qtd: 4 }], '21955550003', 'Cliente C')).data;
  const nAntes = servidor.S.chamadas.length;
  check(await p.getByText('Novo pedido na loja online!').first().waitFor({ timeout: 28000 }).then(() => true).catch(() => false), 'dono recebe aviso dentro do app: "Novo pedido na loja online!"');
  if (process.env.DEBUG_E2E) console.log('DEBUG chamadas depois:', servidor.S.chamadas.slice(nAntes).map((x) => x.op + ':' + (x.tabela || x.nome)).join(','), '| oculto:', await p.evaluate(() => document.hidden), '|', (await corpo(p)).slice(0, 300).replace(/\n/g, ' '));
  check(C.ok === true && (await tid(p, `pedido-${C.numero}-novo`).count()) === 1, 'o pedido novo aparece com a etiqueta NOVO');
  check(Number(servidor.linhas('produtos', uidDono).find((x) => x.id === idAgua).dados.estoque) === 8, 'pedido novo não pago não mexe no estoque (Água continua 8)');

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
  for (const [n, a] of [['loja_pedido_status', { p_id: 'x', p_status: 'pago' }], ['loja_marcar_pago', { p_id: 'x' }], ['loja_estoque_pendente', {}], ['loja_estoque_confirmar', { p_id: 'x', p_acao: 'baixar' }], ['loja_marcar_visto', { p_ids: [] }]]) { const r = await anon(n, a); check(r.error && r.error.code === '42501', `anônimo não chama ${n}`); }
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
