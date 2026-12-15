// ATENÇÃO: a aba Orçamentos está fora do menu. Este teste usa o pacote feito com ela ligada: VITE_ORCAMENTOS=1 node testes/construir-supabase.mjs /tmp/sb/bundle_orc.js
// APP REAL + SUPABASE SIMULADO: envio direto do orçamento pelo WhatsApp Business. REAL: o app inteiro num Chromium, o PDF gerado de verdade e o CÓDIGO REAL da função do servidor. SIMULADO: o Supabase e a API da Meta (nenhuma mensagem de verdade é enviada).
const { chromium } = require('playwright'); const fs = require('fs'); const { execFileSync } = require('child_process');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle_orc.js'; const HTML = '/tmp/sb/idx_zap.html'; const SAIDA = '/tmp/cb/e2e'; fs.mkdirSync(SAIDA, { recursive: true });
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
const abertos = (p) => p.evaluate(() => window.__abertos || []);
const semRolagem = (p) => p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const modalSemRolagem = (p) => p.evaluate(() => { const m = document.querySelector('.inova-modal:last-of-type') || document.querySelector('.inova-modal'); return !m || m.scrollWidth <= m.clientWidth + 1; });
const abrirOrc = async (p) => { await nav(p, 'orcamentos'); await tid(p, 'orcamentos').waitFor(); };

(async () => {
  const browser = await chromium.launch(); const A = 'zap@teste.com'; const WA = servidor.whatsapp; const TOKEN = servidor.TOKEN_WA;
  const d1 = await aparelho(browser, { largura: 420 }); const p1 = d1.page; await irParaEntrar(p1); await cadastrar(p1, A, 'senhaA123'); await esperarApp(p1); const uid = servidor.uidPorEmail(A);
  const orcDb = () => servidor.linhas('orcamentos', uid).map(r => ({ id: r.id, ...r.dados })).sort((a, b) => a.numero - b.numero);
  await criarProduto(p1, { nome: 'Coca', estoque: 20, venda: 10 }); await tid(p1, 'produto-salvar').click(); await p1.waitForTimeout(1500);
  await nav(p1, 'clientes'); await btn(p1, 'Cliente').click(); await p1.getByPlaceholder('Nome completo').fill('Maria Souza'); await p1.getByPlaceholder('(00) 00000-0000').fill('(11) 98888-7777'); await btn(p1, 'Salvar cliente').click(); await p1.waitForTimeout(1500);
  const maria = servidor.linhas('clientes', uid).find(r => r.dados.nome === 'Maria Souza'); const coca = servidor.linhas('produtos', uid).map(r => ({ id: r.id, ...r.dados })).find(x => x.nome === 'Coca');
  await p1.evaluate(() => { window.__abertos = []; window.open = (u) => { window.__abertos.push(String(u)); return {}; }; });
  const novoOrc = async ({ cliente, nome, tel }) => { await tid(p1, 'orc-novo').click(); if (cliente) await tid(p1, 'orc-cliente').selectOption(cliente); else { await tid(p1, 'orc-cliente-nome').fill(nome); if (tel) await tid(p1, 'orc-cliente-tel').fill(tel); } await tid(p1, 'orc-busca').fill('coca'); await tid(p1, `orc-item-${coca.id}`).click(); await tid(p1, 'orc-qtd').fill('2'); await tid(p1, 'orc-adicionar').click(); await tid(p1, 'orc-salvar').click(); await p1.waitForTimeout(1500); };
  await abrirOrc(p1); await tid(p1, 'orc-empresa').click(); await tid(p1, 'emp-nome').fill('Mercadinho Bom Preço'); await tid(p1, 'emp-salvar').click(); await p1.waitForTimeout(1200);
  await novoOrc({ cliente: maria.id });

  // ============ 1) sem conexão: não existe o botão de envio direto ============
  await tid(p1, 'orc-linha-1').click(); await tid(p1, 'orc-pdf').waitFor(); await p1.waitForTimeout(500);
  check(await tid(p1, 'orc-whatsapp-direto').count() === 0 && await tid(p1, 'orc-whatsapp').count() === 1, 'sem WhatsApp Business conectado: só aparece o "Enviar por WhatsApp" de sempre (abre o WhatsApp)'); await fechar(p1);

  // ============ 2) conectar ============
  await tid(p1, 'orc-empresa').click(); await tid(p1, 'zap-secao').waitFor(); await tid(p1, 'zap-phone').waitFor();
  check(await tid(p1, 'zap-token').getAttribute('type') === 'password', 'o campo do token é mascarado (senha)');
  await tid(p1, 'zap-phone').fill('105500000000001'); await tid(p1, 'zap-token').fill('EAAG' + 'y'.repeat(40)); await tid(p1, 'zap-conectar').click(); await tid(p1, 'zap-erro').waitFor();
  check((await tid(p1, 'zap-erro').innerText()).includes('recusou a chave') && WA.contas.size === 0, 'token errado: a Meta recusa, o app mostra o motivo e NADA é guardado');
  await tid(p1, 'zap-token').fill('curto'); await tid(p1, 'zap-conectar').click(); await p1.waitForTimeout(800); check((await tid(p1, 'zap-erro').innerText()).includes('token completo') && WA.contas.size === 0, 'token curto: pede o token completo');
  await tid(p1, 'zap-token').fill(TOKEN); await tid(p1, 'zap-conectar').click(); await tid(p1, 'zap-estado').waitFor();
  check((await tid(p1, 'zap-estado').innerText()).includes('+55 11 90000-1111') && (await tid(p1, 'zap-estado').innerText()).includes('Mercadinho Bom Preço') && WA.contas.size === 1 && [...WA.contas.values()][0].token === TOKEN, 'token certo: conectado, mostra o número e o nome verificados pela Meta; o servidor guardou o token');
  const html = await p1.content(); const store = await p1.evaluate(() => JSON.stringify(Object.assign({}, localStorage)));
  check(!html.includes(TOKEN) && !store.includes(TOKEN), 'o token não aparece na tela nem fica salvo no aparelho (localStorage)');
  check(!JSON.stringify(servidor.linhas('configuracoes', uid)).includes(TOKEN) && !servidor.tabelas.some(t => JSON.stringify(servidor.linhas(t, uid)).includes(TOKEN)), 'o token também não foi parar em nenhuma tabela do app (configurações, orçamentos...)');
  check(await modalSemRolagem(p1) && await semRolagem(p1), 'tela "Dados da empresa" com a conexão cabe na tela (420 px)'); await p1.screenshot({ path: SAIDA + '/zap-conexao.png' }); await fechar(p1);

  // ============ 3) enviar direto (sem modelo: PDF com legenda) ============
  await tid(p1, 'orc-linha-1').click(); await tid(p1, 'orc-whatsapp-direto').waitFor(); await tid(p1, 'orc-whatsapp-direto').click(); await tid(p1, 'orc-direto-ok').waitFor();
  check((await tid(p1, 'orc-direto-ok').innerText()).includes('Maria Souza'), 'enviado: aviso "Enviado para o WhatsApp de Maria Souza"');
  const up = WA.meta.find(c => /\/media$/.test(c.url)), msg = WA.meta.find(c => /\/messages$/.test(c.url));
  check(up && up.corpo.form.file.nome === 'ORC-0001-Maria-Souza.pdf' && up.corpo.form.file.tipo === 'application/pdf' && up.corpo.form.file.tam > 1500, 'a Meta recebeu o PDF do orçamento (ORC-0001-Maria-Souza.pdf, application/pdf, com conteúdo)', J(up && up.corpo));
  check(msg && msg.corpo.to === '5511988887777' && msg.corpo.type === 'document' && msg.corpo.document.caption.includes('ORC-0001') && msg.corpo.document.caption.includes('R$') && msg.auth === 'Bearer ' + TOKEN, 'mensagem para 5511988887777, documento com legenda (número do orçamento e total), autenticada com o token do servidor', J(msg && msg.corpo));
  check((await abertos(p1)).length === 0, 'o envio direto NÃO abriu o WhatsApp (foi direto)'); await p1.waitForTimeout(1200);
  check(orcDb()[0].status === 'enviado' && WA.envios.length === 1 && WA.envios[0].ok === true && WA.envios[0].telefone_fim === '7777', 'o orçamento virou "Enviado" e o envio foi registrado (só os 4 últimos dígitos do telefone)'); await fechar(p1);

  // ============ 4) fora da janela de 24 h sem modelo: a Meta recusa e o app explica ============
  WA.modo.mensagem = { error: { code: 131047, message: 'Re-engagement message' } };
  await novoOrc({ nome: 'Loja do João', tel: '' }); await tid(p1, 'orc-linha-2').click(); await tid(p1, 'orc-whatsapp-direto').click(); await tid(p1, 'orc-tel-envio').waitFor();
  check((await tid(p1, 'orc-detalhe-erro').innerText()).includes('WhatsApp do cliente') && WA.envios.length === 1, 'cliente sem telefone: o app pede o número antes de enviar (nada foi mandado)');
  await tid(p1, 'orc-tel-envio').fill('21 97777-0000'); await tid(p1, 'orc-tel-enviar').click(); await tid(p1, 'orc-detalhe-erro').waitFor(); await p1.waitForTimeout(500);
  check((await tid(p1, 'orc-detalhe-erro').innerText()).includes('24 h') && orcDb()[1].status === 'rascunho' && WA.envios.length === 2 && WA.envios[1].ok === false && WA.envios[1].codigo === '131047', 'fora da janela de 24 h: explica o motivo em português, o orçamento continua rascunho e a falha fica registrada');
  await p1.screenshot({ path: SAIDA + '/zap-erro-janela.png' }); await fechar(p1);

  // ============ 5) com modelo aprovado: vale a qualquer hora ============
  delete WA.modo.mensagem;
  await tid(p1, 'orc-empresa').click(); await tid(p1, 'zap-desconectar').click(); await tid(p1, 'zap-phone').waitFor(); check(WA.contas.size === 0, 'desconectar apaga o token do servidor');
  await tid(p1, 'zap-phone').fill('105500000000001'); await tid(p1, 'zap-token').fill(TOKEN); await tid(p1, 'zap-modelo').fill('Orçamento Enviado'); await tid(p1, 'zap-conectar').click(); await p1.waitForTimeout(800);
  check((await tid(p1, 'zap-erro').innerText()).includes('minúsculas') && WA.contas.size === 0, 'nome de modelo com acento/maiúscula: recusado com explicação');
  await tid(p1, 'zap-modelo').fill('orcamento_enviado'); await tid(p1, 'zap-conectar').click(); await tid(p1, 'zap-estado').waitFor(); check((await p1.locator('[data-testid="zap-secao"]').innerText()).includes('orcamento_enviado'), 'conectado com o modelo orcamento_enviado'); await fechar(p1);
  await tid(p1, 'orc-linha-2').click(); await tid(p1, 'orc-whatsapp-direto').click(); await tid(p1, 'orc-direto-ok').waitFor();
  const msgs = WA.meta.filter(c => /\/messages$/.test(c.url)); const t2 = msgs[msgs.length - 1].corpo; const params = t2.template && t2.template.components[1].parameters.map(x => x.text);
  check(t2.type === 'template' && t2.template.name === 'orcamento_enviado' && t2.template.language.code === 'pt_BR' && t2.to === '5521977770000' && t2.template.components[0].parameters[0].type === 'document', 'com modelo: manda a mensagem de modelo, com o PDF no cabeçalho, para 5521977770000');
  check(params.length === 5 && params[0] === 'Loja' && params[1] === 'ORC-0002' && params[2] === 'Mercadinho Bom Preço' && /R\$/.test(params[3]) && /\d{2}\/\d{2}\/\d{4}/.test(params[4]), 'variáveis do modelo: {{1}} Loja, {{2}} ORC-0002, {{3}} Mercadinho Bom Preço, {{4}} total, {{5}} validade', J(params));
  await p1.waitForTimeout(1200); check(orcDb()[1].status === 'enviado' && orcDb()[1].clienteTelefone === '21 97777-0000', 'orçamento 2: "Enviado" e o telefone digitado ficou guardado'); await fechar(p1);

  // telefone digitado na hora + enviar direto com sucesso: marca "Enviado" SEM perder o telefone
  await novoOrc({ nome: 'Padaria do Zé', tel: '' }); await tid(p1, 'orc-linha-3').click(); await tid(p1, 'orc-whatsapp-direto').click(); await tid(p1, 'orc-tel-envio').fill('(31) 96666-5555'); await tid(p1, 'orc-tel-enviar').click(); await tid(p1, 'orc-direto-ok').waitFor(); await p1.waitForTimeout(1300);
  check(orcDb()[2].status === 'enviado' && orcDb()[2].clienteTelefone === '(31) 96666-5555', 'telefone digitado na hora + envio com sucesso: o orçamento vira "Enviado" e o telefone continua guardado'); await fechar(p1);

  // ============ 6) outros erros ============
  WA.modo.mensagem = { error: { code: 131030, message: 'x', error_data: { details: 'not in allowed list' } } };
  await tid(p1, 'orc-linha-1').click(); await tid(p1, 'orc-whatsapp-direto').click(); await tid(p1, 'orc-detalhe-erro').waitFor(); check((await tid(p1, 'orc-detalhe-erro').innerText()).includes('modo de teste'), 'número fora da lista de teste da Meta: mensagem clara'); delete WA.modo.mensagem;
  WA.modo.rede = true; await tid(p1, 'orc-whatsapp-direto').click(); await p1.waitForTimeout(1500); check((await tid(p1, 'orc-detalhe-erro').innerText()).includes('serviço de envio') || (await tid(p1, 'orc-detalhe-erro').innerText()).includes('recusou'), 'Meta fora do ar: o app avisa sem travar'); delete WA.modo.rede;
  WA.naoImplantada = true; await tid(p1, 'orc-whatsapp-direto').click(); await p1.waitForTimeout(1500); check((await tid(p1, 'orc-detalhe-erro').innerText()).includes('serviço de envio'), 'função não publicada / fora do ar: "não consegui falar com o serviço de envio"'); WA.naoImplantada = false;
  await tid(p1, 'orc-whatsapp').click(); await p1.waitForTimeout(500); check((await abertos(p1)).length === 1 && (await abertos(p1))[0].startsWith('https://wa.me/5511988887777'), 'o "Enviar por WhatsApp" de sempre continua funcionando (abre o wa.me)');
  check(await modalSemRolagem(p1) && await semRolagem(p1), 'detalhe com os dois botões de envio cabe na tela (420 px)'); await p1.screenshot({ path: SAIDA + '/zap-detalhe.png' }); await fechar(p1);

  // ============ 7) celular pequeno ============
  await p1.setViewportSize({ width: 360, height: 900 }); await tid(p1, 'orc-empresa').click(); await tid(p1, 'zap-secao').waitFor(); check(await modalSemRolagem(p1) && await semRolagem(p1), 'conexão do WhatsApp Business: sem rolagem horizontal (360 px)'); await p1.screenshot({ path: SAIDA + '/zap-conexao-360.png' }); await fechar(p1);
  await tid(p1, 'orc-linha-1').click(); check(await modalSemRolagem(p1) && await semRolagem(p1), 'detalhe com envio direto: sem rolagem horizontal (360 px)'); await fechar(p1);
  const erros = [...p1.__erros]; check(erros.length === 0, 'nenhum erro de JavaScript na página', erros.join(' | '));
  await browser.close(); console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error('ERRO NO TESTE', e); process.exit(1); });
