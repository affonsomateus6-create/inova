// ATENÇÃO: a aba Orçamentos está fora do menu. Este teste usa o pacote feito com ela ligada: VITE_ORCAMENTOS=1 node testes/construir-supabase.mjs /tmp/sb/bundle_orc.js
// APP REAL + SUPABASE SIMULADO: orçamentos de venda (PDF, WhatsApp) e pedidos. REAL: o app inteiro num Chromium e o PDF gerado de verdade. SIMULADO: o servidor Supabase e o window.open do WhatsApp (nenhuma mensagem é enviada).
const { chromium } = require('playwright'); const fs = require('fs'); const { execFileSync } = require('child_process');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle_orc.js'; const HTML = '/tmp/sb/idx_orc.html'; const SAIDA = '/tmp/cb/e2e'; fs.mkdirSync(SAIDA, { recursive: true });
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor(); const J = JSON.stringify;
const btn = (p, n) => p.getByRole('button', { name: n, exact: true }); const corpo = (p) => p.locator('body').innerText();
const tid = (p, id) => p.locator(`[data-testid="${id}"]`); const campo = (p, rotulo) => p.locator(`div:has(> label:text-is("${rotulo}")) > input`).first();
const nav = async (p, id) => { await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(450); await p.locator(`[data-nav-id="${id}"]`).first().click(); await p.waitForTimeout(250); };
const espera = (p, ms = 1800) => p.waitForTimeout(ms);
const fechar = async (p) => { while (await p.locator('.inova-modal-fundo').count()) { await p.locator('.inova-modal-fundo').last().click({ position: { x: 3, y: 3 } }); await p.waitForTimeout(250); } };
const FAKE_DETECTOR = () => { window.__lidos = []; window.BarcodeDetector = class { constructor(o) { this.o = o; } static async getSupportedFormats() { return ['ean_13', 'ean_8', 'upc_a', 'code_128']; } async detect() { const c = window.__proximoCodigo; if (!c) return []; window.__proximoCodigo = null; return [{ rawValue: c, format: 'code_128' }]; } }; };
async function aparelho(browser, { largura = 420, camera = false, detector = false, nome = 'a' } = {}) {
  const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: largura, height: 950 }, permissions: camera ? ['camera'] : [] });
  const page = await ctx.newPage(); page.setDefaultTimeout(8000); page.__erros = []; page.on('pageerror', (e) => { page.__erros.push(e.message); if (process.env.DEBUG_E2E) console.log('PAGEERROR', e.message); });
  await page.exposeFunction('__sb', (op, p) => servidor.rpc(op, p)); await page.addInitScript(require('./auxiliar_conta_salva.cjs')); if (detector) await page.addInitScript(FAKE_DETECTOR);
  await page.goto('file://' + HTML); return { ctx, page };
}
const irParaEntrar = async (p) => { await p.getByText('Entrar no INOVA').or(p.getByText('Crie sua conta agora')).first().waitFor(); if (await p.getByText('Crie sua conta agora').count()) { await p.getByRole('button', { name: 'Entrar', exact: true }).first().click(); await p.waitForSelector('text=Entrar no INOVA'); } };
async function cadastrar(p, email, senha) { await p.getByRole('button', { name: 'Cadastrar', exact: true }).click({ timeout: 2500 }).catch(() => {}); await p.getByTestId('cad-nome').fill('Teste da Silva'); await p.getByTestId('cad-loja').fill('Loja do Teste'); await p.getByTestId('auth-email').fill(email); await p.getByTestId('cad-senha').fill(senha); await p.getByTestId('cad-confirmar').fill(senha); await btn(p, 'Criar conta').click(); }
async function esperarApp(p) { await p.locator('.nav-scroll').or(p.getByText('Pular por enquanto')).first().waitFor({ timeout: 9000 }); if (!(await p.locator('.nav-scroll').count())) { await btn(p, 'Pular por enquanto').click(); await p.waitForSelector('.nav-scroll'); } }
const prodVisao = async (p, nome) => { await nav(p, 'produtos'); await tid(p, 'prod-visao').getByRole('button', { name: nome, exact: true }).click(); await p.waitForTimeout(250); };
const brlTxt = (s) => String(s).replace(/\s/g, ' ');
async function criarProduto(p, { nome, estoque, venda, cat = '', min = '', max = '', codigo = '' }) {
  await prodVisao(p, 'Produtos'); await btn(p, 'Produto').click(); await campo(p, 'Nome').fill(nome); await campo(p, 'Estoque').fill(String(estoque)); await campo(p, 'Preço de venda').fill(String(venda));
  if (cat) await tid(p, 'produto-categoria').fill(cat); if (min !== '') await tid(p, 'produto-minimo').fill(String(min)); if (max !== '') await tid(p, 'produto-maximo').fill(String(max)); if (codigo) await tid(p, 'produto-barcode').fill(codigo);
}
const salvarProduto = async (p) => { await tid(p, 'produto-salvar').click(); await p.waitForTimeout(1500); };
const lerTxt = (f) => execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' });
const capturarOpen = (p) => p.evaluate(() => { window.__abertos = []; window.open = (u) => { window.__abertos.push(String(u)); return {}; }; });
const abertos = (p) => p.evaluate(() => window.__abertos || []);
const semRolagem = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const modalSemRolagem = (p) => p.evaluate(() => { const m = document.querySelector('.inova-modal:last-of-type') || document.querySelector('.inova-modal'); return !m || m.scrollWidth <= m.clientWidth + 1; });
const abrirOrc = async (p) => { await nav(p, 'orcamentos'); await tid(p, 'orcamentos').waitFor(); };
const LOGO = '/tmp/cb/logo-teste.png';

(async () => {
  // logo de teste: PNG 160x80 gerado agora
  const { deflateSync } = require('zlib'); const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let r = 0xffffffff; for (const x of b) r = t[(r ^ x) & 255] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; };
  const ch = (tp, d) => { const b = Buffer.concat([Buffer.from(tp), d]); const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(b)); return Buffer.concat([l, b, c]); };
  const W = 160, H = 80; const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2; const raw = Buffer.alloc((W * 3 + 1) * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * (W * 3 + 1) + 1 + x * 3; raw[i] = 200; raw[i + 1] = 40; raw[i + 2] = 60; }
  fs.writeFileSync(LOGO, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', ih), ch('IDAT', deflateSync(raw)), ch('IEND', Buffer.alloc(0))]));

  const browser = await chromium.launch(); const A = 'orc@teste.com';
  const d1 = await aparelho(browser, { largura: 420 }); const p1 = d1.page; await irParaEntrar(p1); await cadastrar(p1, A, 'senhaA123'); await esperarApp(p1); const uid = servidor.uidPorEmail(A);
  const orcDb = () => servidor.linhas('orcamentos', uid).map(r => ({ id: r.id, ...r.dados })).sort((a, b) => a.numero - b.numero); const pedDb = () => servidor.linhas('pedidos_venda', uid).map(r => ({ id: r.id, ...r.dados }));
  const prods = () => servidor.linhas('produtos', uid).map(r => ({ id: r.id, ...r.dados })); const vendasDb = () => servidor.linhas('vendas', uid);
  await criarProduto(p1, { nome: 'Coca', estoque: 20, venda: 10 }); await salvarProduto(p1); await criarProduto(p1, { nome: 'Pão', estoque: 50, venda: 1 }); await salvarProduto(p1);
  const coca = prods().find(x => x.nome === 'Coca'), pao = prods().find(x => x.nome === 'Pão');
  await nav(p1, 'clientes'); await btn(p1, 'Cliente').click(); await p1.getByPlaceholder('Nome completo').fill('Maria Souza'); await p1.getByPlaceholder('(00) 00000-0000').fill('(11) 98888-7777'); await btn(p1, 'Salvar cliente').click(); await p1.waitForTimeout(1500);
  const maria = servidor.linhas('clientes', uid).find(r => r.dados.nome === 'Maria Souza'); check(!!maria, 'cliente Maria Souza cadastrada (com telefone)');
  await capturarOpen(p1);

  // ============ 1) a aba existe e começa vazia ============
  await abrirOrc(p1); const textoNav = await p1.locator('[data-nav-id="orcamentos"]').first().innerText(); check(/Orçamentos/.test(textoNav), 'a aba "Orçamentos" aparece no menu');
  check(await tid(p1, 'orc-aba-orcamentos').count() === 1 && await tid(p1, 'orc-aba-pedidos').count() === 1 && (await corpo(p1)).includes('Nenhum orçamento ainda') && await tid(p1, 'orc-dica-empresa').count() === 1, 'abas Orçamentos | Pedidos, lista vazia e dica para preencher os dados da empresa');

  // ============ 2) dados da empresa + logo ============
  await tid(p1, 'orc-empresa').click(); await tid(p1, 'emp-logo').setInputFiles(LOGO); await tid(p1, 'emp-logo-previa').waitFor();
  check(((await tid(p1, 'emp-logo-previa').getAttribute('src')) || '').startsWith('data:image/'), 'logo enviada: aparece a prévia');
  await tid(p1, 'emp-nome').fill('Mercadinho Bom Preço'); await tid(p1, 'emp-documento').fill('12.345.678/0001-90'); await tid(p1, 'emp-telefone').fill('(11) 3333-4444'); await tid(p1, 'emp-email').fill('contato@bompreco.com.br'); await tid(p1, 'emp-endereco').fill('Rua das Flores, 123 - Centro'); await tid(p1, 'emp-rodape').fill('Obrigado pela preferência! Pix: contato@bompreco.com.br');
  await tid(p1, 'emp-salvar').click(); await p1.waitForTimeout(1600);
  const cfg = servidor.linhas('configuracoes', uid).find(r => r.chave === 'novix-settings'); const cfgTxt = JSON.stringify(cfg || {});
  check(cfgTxt.includes('Mercadinho Bom Preço') && cfgTxt.includes('12.345.678/0001-90') && cfgTxt.includes('data:image/'), 'dados da empresa e a logo ficaram gravados nas configurações do usuário (banco)');
  check(await tid(p1, 'orc-dica-empresa').count() === 0, 'com os dados preenchidos, a dica some');

  // ============ 3) novo orçamento: cliente, produtos, quantidade, preço, desconto, total ============
  await tid(p1, 'orc-novo').click(); await tid(p1, 'orc-cliente').selectOption(maria.id);
  await tid(p1, 'orc-busca').fill('coca'); await tid(p1, `orc-item-${coca.id}`).click(); await tid(p1, 'orc-qtd').fill('3'); await tid(p1, 'orc-adicionar').click();
  await tid(p1, 'orc-busca').fill('pao'); await tid(p1, `orc-item-${pao.id}`).click(); await tid(p1, 'orc-qtd').fill('10'); await tid(p1, 'orc-adicionar').click();
  check(brlTxt(await tid(p1, 'orc-total').innerText()).includes('40,00') && await tid(p1, 'orc-item-0').count() === 1 && await tid(p1, 'orc-item-1').count() === 1, '3 × R$ 10,00 + 10 × R$ 1,00: total na tela R$ 40,00, com os preços do cadastro');
  await tid(p1, 'orc-item-preco-0').fill('9'); check(brlTxt(await tid(p1, 'orc-item-sub-0').innerText()).includes('27,00') && brlTxt(await tid(p1, 'orc-total').innerText()).includes('37,00'), 'preço editado para R$ 9,00: subtotal R$ 27,00 e total R$ 37,00 (recalcula na hora)');
  await tid(p1, 'orc-desconto').fill('2,50'); check(brlTxt(await tid(p1, 'orc-total').innerText()).includes('34,50'), 'desconto de R$ 2,50: total R$ 34,50');
  await tid(p1, 'orc-avulso-abrir').click(); await tid(p1, 'orc-avulso-nome').fill('Frete'); await tid(p1, 'orc-avulso-qtd').fill('1'); await tid(p1, 'orc-avulso-preco').fill('15'); await tid(p1, 'orc-avulso-ok').click();
  check(brlTxt(await tid(p1, 'orc-total').innerText()).includes('49,50') && await tid(p1, 'orc-item-2').count() === 1, 'item avulso "Frete" R$ 15,00: total R$ 49,50');
  await tid(p1, 'orc-busca').fill('coca'); await tid(p1, `orc-item-${coca.id}`).click(); await tid(p1, 'orc-qtd').fill('2'); await tid(p1, 'orc-adicionar').click();
  check(await tid(p1, 'orc-item-3').count() === 0 && (await tid(p1, 'orc-item-qtd-0').inputValue()) === '5', 'adicionar a Coca de novo soma na mesma linha (3 + 2 = 5), sem duplicar'); check(brlTxt(await tid(p1, 'orc-total').innerText()).includes('67,50'), 'total após somar 2 Cocas a R$ 9,00 (5 × 9 + 10 + 15 − 2,50): R$ 67,50');
  await tid(p1, 'orc-item-qtd-0').fill('3'); check(brlTxt(await tid(p1, 'orc-total').innerText()).includes('49,50'), 'volta a quantidade para 3: R$ 49,50');
  await tid(p1, 'orc-obs').fill('Entrega na sexta, pagamento em Pix'); await tid(p1, 'orc-validade').fill('10');
  check(await modalSemRolagem(p1) && await semRolagem(p1), 'formulário do orçamento cabe na tela (420 px)'); await p1.screenshot({ path: SAIDA + '/orc-formulario.png' });
  await tid(p1, 'orc-salvar').click(); await p1.waitForTimeout(1600);
  const o1 = orcDb()[0];
  check(orcDb().length === 1 && o1.numero === 1 && o1.status === 'rascunho' && o1.total === 49.5 && o1.subtotal === 52 && o1.desconto === 2.5 && o1.clienteNome === 'Maria Souza' && o1.clienteId === maria.id && o1.clienteTelefone === '(11) 98888-7777' && o1.itens.length === 3 && o1.validadeDias === 10 && o1.observacoes.startsWith('Entrega'), 'orçamento nº 1 gravado no banco: rascunho, subtotal 52,00, desconto 2,50, total 49,50, cliente com telefone, 3 itens, validade 10 dias', J(o1));
  check(await tid(p1, 'orc-linha-1').count() === 1 && (await tid(p1, 'orc-status-1').innerText()) === 'Rascunho' && brlTxt(await tid(p1, 'orc-total-1').innerText()).includes('49,50'), 'na lista: ORC-0001, Rascunho, R$ 49,50');
  check(prods().find(x => x.id === coca.id).estoque === 20 && prods().find(x => x.id === pao.id).estoque === 50 && vendasDb().length === 0, 'orçamento NÃO mexe no estoque nem cria venda (Coca 20, Pão 50, nenhuma venda)');

  // ============ 4) validações ============
  await tid(p1, 'orc-novo').click(); await tid(p1, 'orc-salvar').click(); await p1.waitForTimeout(300);
  check((await tid(p1, 'orc-erro').innerText()).includes('pelo menos um produto') && orcDb().length === 1, 'sem itens: recusa com aviso e não grava');
  await tid(p1, 'orc-busca').fill('pao'); await tid(p1, `orc-item-${pao.id}`).click(); await tid(p1, 'orc-qtd').fill('0'); await tid(p1, 'orc-adicionar').click(); check((await tid(p1, 'orc-erro').innerText()).includes('quantidade') && await tid(p1, 'orc-item-0').count() === 0, 'quantidade zero: recusada');
  await tid(p1, 'orc-qtd').fill('4'); await tid(p1, 'orc-adicionar').click(); await tid(p1, 'orc-form-status-enviado').click(); await tid(p1, 'orc-salvar').click(); await p1.waitForTimeout(300);
  check((await tid(p1, 'orc-erro').innerText()).includes('cliente') && orcDb().length === 1, 'salvar como "enviado" sem cliente: recusa pedindo o cliente');
  await tid(p1, 'orc-desconto').fill('99'); await tid(p1, 'orc-cliente-nome').fill('Padaria do Zé'); await tid(p1, 'orc-salvar').click(); await p1.waitForTimeout(300); check((await tid(p1, 'orc-erro').innerText()).includes('desconto') && orcDb().length === 1, 'desconto maior que os itens: recusado');
  await tid(p1, 'orc-desconto').fill(''); await tid(p1, 'orc-salvar').click(); await p1.waitForTimeout(1600);
  const o2 = orcDb()[1]; check(orcDb().length === 2 && o2.numero === 2 && o2.status === 'enviado' && o2.clienteNome === 'Padaria do Zé' && o2.clienteId === '' && o2.total === 4 && o2.enviadoEm, 'cliente digitado (sem cadastro) + status "Enviado": orçamento nº 2 gravado com a data de envio');

  // ============ 5) PDF com logo e dados ============
  await tid(p1, 'orc-linha-1').click(); await tid(p1, 'orc-pdf').waitFor();
  const [dl] = await Promise.all([p1.waitForEvent('download'), tid(p1, 'orc-pdf').click()]); const arq = SAIDA + '/' + dl.suggestedFilename(); await dl.saveAs(arq);
  const tx = lerTxt(arq); const im = execFileSync('pdfimages', ['-list', arq], { encoding: 'utf8' });
  check(dl.suggestedFilename() === 'ORC-0001-Maria-Souza.pdf', 'o arquivo baixado se chama ORC-0001-Maria-Souza.pdf', dl.suggestedFilename());
  check(execFileSync('pdfinfo', [arq], { encoding: 'utf8' }).includes('Pages:           1'), 'PDF de 1 página');
  for (const s of ['Mercadinho Bom Preço', '12.345.678/0001-90', '(11) 3333-4444', 'contato@bompreco.com.br', 'Rua das Flores, 123', 'ORÇAMENTO', 'ORC-0001', 'Maria Souza', '(11) 98888-7777', 'Coca', 'Pão', 'Frete', 'R$ 27,00', 'R$ 10,00', 'R$ 15,00', '- R$ 2,50', 'R$ 49,50', 'Entrega na sexta', 'Obrigado pela preferência']) check(tx.includes(s), 'PDF baixado contém: ' + s);
  check(/\bimage\b/.test(im), 'PDF baixado tem a logo (imagem embutida)'); execFileSync('pdftoppm', ['-png', '-r', '60', '-singlefile', arq, SAIDA + '/orc-pdf']);
  await p1.screenshot({ path: SAIDA + '/orc-detalhe.png' }); check(await modalSemRolagem(p1) && await semRolagem(p1), 'tela de detalhe cabe na tela (420 px)');

  // ============ 6) WhatsApp ============
  await tid(p1, 'orc-whatsapp').click(); await p1.waitForTimeout(500); const ab = await abertos(p1);
  check(ab.length === 1 && ab[0].startsWith('https://wa.me/5511988887777?text='), 'WhatsApp: abre o link wa.me com o número da Maria (55 + DDD + número)', J(ab));
  const msg = brlTxt(decodeURIComponent((ab[0] || '').split('text=')[1] || '')); check(msg.includes('Olá Maria!') && msg.includes('Mercadinho Bom Preço') && msg.includes('ORC-0001') && msg.includes('R$ 49,50') && msg.includes('Frete') && msg.includes('Válido até'), 'a mensagem tem o nome, a loja, o número, os itens, o total e a validade', msg);
  await p1.waitForTimeout(1200); check(orcDb()[0].status === 'enviado' && orcDb()[0].enviadoEm, 'ao enviar, o rascunho passa para "Enviado" automaticamente');
  await fechar(p1);

  // ============ 7) "Salvar e enviar" sem telefone pede o número ============
  await tid(p1, 'orc-novo').click(); await tid(p1, 'orc-cliente-nome').fill('Loja do João'); await tid(p1, 'orc-busca').fill('pao'); await tid(p1, `orc-item-${pao.id}`).click(); await tid(p1, 'orc-qtd').fill('6'); await tid(p1, 'orc-adicionar').click();
  await tid(p1, 'orc-salvar-enviar').click(); await p1.waitForTimeout(1600); check((await abertos(p1)).length === 1, 'sem telefone: não abriu o WhatsApp ainda');
  await tid(p1, 'orc-tel-envio').fill('21 97777-0000'); await tid(p1, 'orc-tel-enviar').click(); await p1.waitForTimeout(1500); const ab2 = await abertos(p1);
  check(ab2.length === 2 && ab2[1].startsWith('https://wa.me/5521977770000?text='), 'digitando o WhatsApp do cliente, abre o link com 55 + 21977770000', J(ab2));
  const o3 = orcDb()[2]; check(o3.numero === 3 && o3.status === 'enviado' && o3.clienteTelefone === '21 97777-0000', 'orçamento nº 3 ficou "Enviado" e guardou o telefone digitado'); await fechar(p1);

  // ============ 8) aprovar, travar edição, gerar pedido ============
  await tid(p1, 'orc-linha-1').click(); check(await tid(p1, 'orc-editar').count() === 1 && await tid(p1, 'orc-gerar-pedido').count() === 0, 'enviado: pode editar; ainda não gera pedido');
  await tid(p1, 'orc-aprovar').click(); await p1.waitForTimeout(1500);
  check((await tid(p1, 'orc-detalhe-status').innerText()) === 'Aprovado' && await tid(p1, 'orc-editar').count() === 0 && await tid(p1, 'orc-gerar-pedido').count() === 1 && orcDb()[0].status === 'aprovado' && orcDb()[0].aprovadoEm, 'aprovado: some o botão Editar (travado), aparece "Gerar pedido", data de aprovação gravada');
  await tid(p1, 'orc-gerar-pedido').click(); await p1.waitForTimeout(1600);
  check(await tid(p1, 'ped-ver-orcamento').count() === 1 && (await tid(p1, 'orc-detalhe-status').innerText()) === 'Rascunho', 'gerou o pedido PED-0001 (abre o pedido, em rascunho, com link para o orçamento)');
  const ped = pedDb()[0]; check(pedDb().length === 1 && ped.numero === 1 && ped.status === 'rascunho' && ped.orcamentoId === orcDb()[0].id && ped.total === 49.5 && ped.itens.length === 3 && ped.clienteNome === 'Maria Souza' && orcDb()[0].pedidoId === ped.id, 'pedido gravado no banco (pedidos_venda), ligado ao orçamento, mesmos itens e total R$ 49,50', J(ped));
  await fechar(p1); check(await tid(p1, 'orc-aba-pedidos').count() === 1 && (await tid(p1, 'ped-linha-1').count()) === 1, 'a aba Pedidos mostra o PED-0001');
  await tid(p1, 'orc-aba-orcamentos').click(); await tid(p1, 'orc-linha-1').click(); check(await tid(p1, 'orc-gerar-pedido').count() === 0 && (await corpo(p1)).includes('já virou pedido'), 'o orçamento mostra que já virou pedido e não oferece gerar outro'); await fechar(p1);
  check(prods().find(x => x.id === coca.id).estoque === 20 && vendasDb().length === 0, 'pedido também NÃO mexe no estoque nem cria venda');

  // ============ 9) pedidos: rascunho → em andamento → finalizado ============
  await tid(p1, 'orc-aba-pedidos').click(); check((await tid(p1, 'ped-status-1').innerText()) === 'Rascunho' && (await tid(p1, 'ped-filtro-rascunho').innerText()).includes('(1)') && (await tid(p1, 'ped-filtro-em_andamento').innerText()).includes('(0)'), 'pedido em Rascunho; contadores: Rascunho (1), Em andamento (0)');
  await tid(p1, 'ped-iniciar-1').click(); await p1.waitForTimeout(1500); check((await tid(p1, 'ped-status-1').innerText()) === 'Em andamento' && pedDb()[0].status === 'em_andamento' && pedDb()[0].iniciadoEm, 'Iniciar: pedido em andamento (gravado, com data de início)');
  await tid(p1, 'ped-filtro-finalizado').click(); check(await tid(p1, 'ped-nenhum').count() === 1, 'filtro Finalizado: nenhum ainda'); await tid(p1, 'ped-filtro-em_andamento').click(); check(await tid(p1, 'ped-linha-1').count() === 1, 'filtro Em andamento: mostra o pedido');
  await tid(p1, 'ped-finalizar-1').click(); await p1.waitForTimeout(1500); check(pedDb()[0].status === 'finalizado' && pedDb()[0].finalizadoEm, 'Finalizar: pedido finalizado (gravado, com data de término)');
  await tid(p1, 'ped-filtro-todos').click(); check((await tid(p1, 'ped-status-1').innerText()) === 'Finalizado', 'status exibido: Finalizado');
  await tid(p1, 'ped-abrir-1').click(); const [dlp] = await Promise.all([p1.waitForEvent('download'), tid(p1, 'orc-pdf').click()]); const arqP = SAIDA + '/' + dlp.suggestedFilename(); await dlp.saveAs(arqP); const txP = lerTxt(arqP);
  check(dlp.suggestedFilename() === 'PED-0001-Maria-Souza.pdf' && txP.includes('PEDIDO') && txP.includes('PED-0001') && txP.includes('R$ 49,50') && !txP.includes('Válido até'), 'PDF do pedido: PED-0001-Maria-Souza.pdf, título PEDIDO, total R$ 49,50, sem validade'); await fechar(p1);

  // ============ 10) consultar depois: busca, filtros, duplicar, editar, excluir ============
  await tid(p1, 'orc-aba-orcamentos').click(); await tid(p1, 'orc-pesquisa').fill('joão'); check(await tid(p1, 'orc-linha-3').count() === 1 && await tid(p1, 'orc-linha-1').count() === 0, 'busca por "joão" acha só o orçamento 3');
  await tid(p1, 'orc-pesquisa').fill('padaria'); check(await tid(p1, 'orc-linha-2').count() === 1 && await tid(p1, 'orc-linha-3').count() === 0, 'busca por "padaria" acha só o orçamento 2');
  await tid(p1, 'orc-pesquisa').fill('frete'); check(await tid(p1, 'orc-linha-1').count() === 1 && await tid(p1, 'orc-linha-2').count() === 0, 'busca por produto ("frete") acha o orçamento 1'); await tid(p1, 'orc-pesquisa').fill('');
  await tid(p1, 'orc-filtro-aprovado').click(); check(await tid(p1, 'orc-linha-1').count() === 1 && await tid(p1, 'orc-linha-2').count() === 0, 'filtro Aprovado: só o 1'); await tid(p1, 'orc-filtro-enviado').click(); check(await tid(p1, 'orc-linha-2').count() === 1 && await tid(p1, 'orc-linha-3').count() === 1 && await tid(p1, 'orc-linha-1').count() === 0, 'filtro Enviado: o 2 e o 3'); await tid(p1, 'orc-filtro-todos').click();
  await tid(p1, 'orc-linha-2').click(); await tid(p1, 'orc-editar').click(); await tid(p1, 'orc-item-qtd-0').fill('8'); await tid(p1, 'orc-salvar').click(); await p1.waitForTimeout(1600); check(orcDb()[1].total === 8 && orcDb()[1].numero === 2 && orcDb()[1].status === 'enviado', 'editar o orçamento 2 (4 → 8 pães): total R$ 8,00, mesmo número e status');
  await tid(p1, 'orc-linha-1').click(); await tid(p1, 'orc-duplicar').click(); await p1.waitForTimeout(1500); const o4 = orcDb()[3]; check(orcDb().length === 4 && o4.numero === 4 && o4.status === 'rascunho' && !o4.pedidoId && o4.total === 49.5 && o4.clienteNome === 'Maria Souza', 'duplicar o aprovado: cópia nº 4 em rascunho, sem pedido, mesmo total'); await fechar(p1);
  await tid(p1, 'orc-linha-4').click(); await tid(p1, 'orc-excluir').click(); await btn(p1, 'Excluir').last().click(); await p1.waitForTimeout(1600); check(orcDb().length === 3 && await tid(p1, 'orc-linha-4').count() === 0, 'excluir o rascunho nº 4: some da lista e do banco');

  // ============ 11) tudo continua lá depois de recarregar ============
  await p1.reload(); await esperarApp(p1); await capturarOpen(p1); await abrirOrc(p1);
  check(await tid(p1, 'orc-linha-1').count() === 1 && await tid(p1, 'orc-linha-2').count() === 1 && await tid(p1, 'orc-linha-3').count() === 1 && brlTxt(await tid(p1, 'orc-total-1').innerText()).includes('49,50'), 'depois de recarregar, os 3 orçamentos continuam salvos');
  await tid(p1, 'orc-aba-pedidos').click(); check((await tid(p1, 'ped-status-1').innerText()) === 'Finalizado', 'e o pedido continua Finalizado');
  await tid(p1, 'orc-aba-orcamentos').click(); await tid(p1, 'orc-empresa').click(); check((await tid(p1, 'emp-nome').inputValue()) === 'Mercadinho Bom Preço' && await tid(p1, 'emp-logo-previa').count() === 1, 'os dados da empresa e a logo também continuam salvos'); await fechar(p1);

  // ============ 12) celular ============
  for (const larg of [420, 360]) {
    await p1.setViewportSize({ width: larg, height: 900 }); await abrirOrc(p1);
    check(await semRolagem(p1), `lista de orçamentos: sem rolagem horizontal (${larg} px)`); if (larg === 360) await p1.screenshot({ path: SAIDA + '/orc-lista-360.png' });
    await tid(p1, 'orc-aba-pedidos').click(); check(await semRolagem(p1), `lista de pedidos: sem rolagem horizontal (${larg} px)`); await tid(p1, 'orc-aba-orcamentos').click();
    await tid(p1, 'orc-novo').click(); await tid(p1, 'orc-busca').fill('coca'); await tid(p1, `orc-item-${coca.id}`).click(); await tid(p1, 'orc-adicionar').click(); check(await semRolagem(p1) && await modalSemRolagem(p1), `formulário com itens: sem rolagem horizontal (${larg} px)`); if (larg === 360) await p1.screenshot({ path: SAIDA + '/orc-formulario-360.png' }); await fechar(p1);
    await tid(p1, 'orc-linha-1').click(); check(await semRolagem(p1) && await modalSemRolagem(p1), `detalhe: sem rolagem horizontal (${larg} px)`); await fechar(p1);
    await tid(p1, 'orc-empresa').click(); check(await semRolagem(p1) && await modalSemRolagem(p1), `dados da empresa: sem rolagem horizontal (${larg} px)`); await fechar(p1);
  }
  const erros = [...p1.__erros]; check(erros.length === 0, 'nenhum erro de JavaScript na página', erros.join(' | '));
  await browser.close(); console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error('ERRO NO TESTE', e); process.exit(1); });
