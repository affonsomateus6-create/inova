// APP REAL + SUPABASE SIMULADO + WEBHOOK REAL DA CAKTO (código de supabase/functions/cakto-webhook rodando sobre um banco em memória):
// cadastro com telefone e origem, escolha dos planos de R$ 47, R$ 89 e R$ 137, checkout com a referência da conta, liberação AUTOMÁTICA
// só depois do webhook assinado, renovação, recusa, cancelamento, reembolso, MEU PLANO, painel CLIENTES E ASSINATURAS e regras do plano Inicial.
// A Cakto e o banco de verdade NÃO participam: provam o fluxo do app e a lógica; o SQL real foi testado à parte.
const { chromium } = require('playwright'); const fs = require('fs');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_as.html';
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor(); servidor.configurar({ testeGratis: true });
const campo = (p, rotulo) => p.locator(`div:has(> label:text-is("${rotulo}")) > input`).first();
const btn = (p, n) => p.getByRole('button', { name: n, exact: true }); const corpo = (p) => p.locator('body').innerText(); const tid = (p, id) => p.getByTestId(id);
const DIA = 86400000;
const FOTOS = process.env.FOTOS_ASSINATURAS || ''; const foto = async (p, nome) => { if (FOTOS) { await p.waitForTimeout(500); await p.screenshot({ path: FOTOS + '/assin-' + nome + '.png' }); } };
async function aparelho(browser, { query = '', jaEntrou = false } = {}) {
  const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: 420, height: 950 } }); const page = await ctx.newPage(); page.setDefaultTimeout(9000); page.__erros = []; page.__popups = [];
  if (jaEntrou) await ctx.addInitScript(() => { try { localStorage.setItem('inova-ja-entrou', '1'); } catch (e) { /* nada */ } });
  await ctx.route('https://pay.cakto.com.br/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>checkout simulado</body></html>' }));
  ctx.on('page', (pg) => page.__popups.push(pg));
  page.on('pageerror', (e) => { page.__erros.push(e.message); if (process.env.DEBUG_E2E) console.log('PAGEERROR', e.message); });
  await page.exposeFunction('__sb', (op, p) => servidor.rpc(op, p)); await page.addInitScript(require('./auxiliar_conta_salva.cjs')); await page.goto('file://' + HTML + query); return { ctx, page };
}
async function esperarApp(p) { await p.locator('.nav-scroll').or(p.getByText('Pular por enquanto')).first().waitFor({ timeout: 16000 }); if (!(await p.locator('.nav-scroll').count())) { await btn(p, 'Pular por enquanto').click(); await p.waitForSelector('.nav-scroll'); } }
async function cadastrar(p, { nome, tel, email, senha = 'senha123' }) {
  await p.getByTestId('cad-nome').waitFor(); await p.getByTestId('cad-nome').fill(nome); 
  await p.getByTestId('auth-email').fill(email); await p.getByTestId('cad-senha').fill(senha); await p.getByTestId('cad-confirmar').fill(senha); await btn(p, 'Criar conta').click();
}
// payload no formato do webhook da Cakto (V2: data é objeto/lista)
let seq = 0;
const pedido = (o) => { seq++; return { id: o.id || 'ord-' + seq, status: 'paid', amount: o.valor, paymentMethod: o.metodo || 'pix', customer: { email: o.email, name: o.nome || 'Cliente', phone: '11988887766' }, offer: { id: o.oferta }, product: { id: 'prod-inova', short_id: 'p1', type: 'subscription' },
  subscription: { id: o.sub, status: 'active' }, ...(o.periodo ? { subscription_period: o.periodo } : {}), ...(o.token ? { sck: o.token } : {}), paidAt: new Date().toISOString(), createdAt: new Date().toISOString() }; };
const OFERTA = { inicial: ['wizg3pv_1323520', 47], avancado: ['39gcapd', 137] };
async function whk(event, o, opc) { const r = await servidor.cakto.webhook({ event, data: pedido(o) }, opc); return r; }
const perfil = (email) => servidor.linhas('perfis').find((x) => x.email === email);
const fimDe = (email) => Date.parse(perfil(email).assinante_ate);
const verificarJa = (p) => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
const abrirConfig = async (p) => { if (await p.getByTestId('config-hub').count()) return; await p.locator('button:has([data-icon="Menu"])').click(); await tid(p, 'config-hub').waitFor(); };
const abrirMeuPlano = async (p) => { await abrirConfig(p); await tid(p, 'config-meu-plano').click(); await tid(p, 'meu-plano-sb').waitFor(); };

(async () => {
  const browser = await chromium.launch(); await servidor.iniciar();
  // ============ 1) WHATSAPP: link com ?origem=whatsapp abre direto o CADASTRO (mesmo em aparelho que já usou o app) ============
  const d1 = await aparelho(browser, { query: '?origem=whatsapp', jaEntrou: true }); const p1 = d1.page; const ANA = 'ana@loja.com';
  await p1.getByTestId('cad-nome').waitFor(); check(true, 'link de WhatsApp (?origem=whatsapp) abre direto a tela de cadastro, mesmo em quem já tinha usado o app');
  await p1.getByTestId('cad-nome').fill('Ana Souza'); await p1.getByTestId('auth-email').fill(ANA); await p1.getByTestId('cad-senha').fill('senha123'); await p1.getByTestId('cad-confirmar').fill('senha123'); await btn(p1, 'Criar conta').click();
  await tid(p1, 'tela-acesso').waitFor(); check(await p1.getByTestId('cad-whatsapp').count() === 0 && !!perfil(ANA), 'o cadastro NÃO pede WhatsApp: a conta é criada só com nome, e-mail e senha');
  const uidAna = servidor.uidPorEmail(ANA);
  check(perfil(ANA).origem === 'whatsapp' && !perfil(ANA).telefone, 'o cadastro gravou a ORIGEM (whatsapp) e ficou sem telefone (não é mais pedido)');
  check((await tid(p1, 'acesso-titulo').innerText()) === 'Como você quer começar?' && (await tid(p1, 'acesso-iniciar').count()) === 1, 'depois do cadastro aparecem os dois planos e o teste grátis como opção (não obrigatório)');
  check((await corpo(p1)).includes('R$ 47,00') && (await corpo(p1)).includes('R$ 89,00') && (await corpo(p1)).includes('R$ 137,00') && (await tid(p1, 'acesso-plano-medio').getAttribute('data-destaque')) === '1', 'os três planos aparecem com R$ 47,00, R$ 89,00 e R$ 137,00 (o Médio em destaque)');
  await foto(p1, '01-planos');
  // ---- escolhe o Avançado: abre o checkout da Cakto com a referência da conta
  check((await tid(p1, 'acesso-ciclo-mensal').getAttribute('data-selecionado')) === '1' && (await tid(p1, 'acesso-permes-avancado').innerText()).includes('R$ 137,00'), 'a tela de planos já vem em MENSAL (Avançado R$ 137,00/mês)');
  await tid(p1, 'acesso-assinar-avancado').click(); check((await tid(p1, 'acesso-confirmar-avancado').count()) === 0, 'ASSINAR vai DIRETO ao pagamento (não existe mais tela intermediária de confirmação)'); await tid(p1, 'acesso-aguardando').waitFor().catch(async () => { console.log('DEBUG aviso:', await tid(p1, 'acesso-aviso').innerText().catch(() => 'sem aviso'), p1.__erros); throw new Error('sem aguardando'); }); await foto(p1, '02-aguardando-pagamento');
  const popup = p1.__popups.at(-1); await popup.waitForURL(/pay\.cakto\.com\.br/); const u = new URL(popup.url());
  check(u.pathname === '/39gcapd', 'plano de R$ 137 abre o checkout correto da Cakto (39gcapd)');
  const tok = u.searchParams.get('sck'); check(!!tok && tok === u.searchParams.get('callback') && /^[A-Za-z0-9]{16,64}$/.test(tok), 'o link leva a referência da conta (sck/callback) gerada pelo banco');
  check(u.searchParams.get('utm_source') === 'whatsapp' && u.searchParams.get('email') === ANA, 'o link preserva a origem (whatsapp) e já vem com o e-mail da pessoa');
  const chk = servidor.cakto.w.checkouts[tok]; check(!!chk && chk.user_id === uidAna && chk.plano === 'avancado' && chk.origem === 'whatsapp', 'o banco guardou o checkout ligado ao usuário, ao plano e à origem');
  // ---- voltar da página de pagamento NÃO libera nada
  await verificarJa(p1); await p1.waitForTimeout(700);
  await tid(p1, 'acesso-verificar').click().catch(() => {}); await p1.waitForTimeout(700);
  check((await p1.locator('.nav-scroll').count()) === 0 && !perfil(ANA).assinante_ate, 'sem webhook confirmado o acesso NÃO abre (voltar/verificar não libera)');
  // ---- webhook com assinatura inválida / fora da janela / secret errado: recusados
  let r = await whk('purchase_approved', { email: ANA, valor: OFERTA.avancado[1], oferta: OFERTA.avancado[0], sub: 'sub-ana', token: tok }, { assinar: true, segredo: 'segredo-errado' });
  check(r.status === 401 && !perfil(ANA).assinante_ate, 'webhook com assinatura inválida: 401 e nada é liberado');
  r = await whk('purchase_approved', { email: ANA, valor: 137, oferta: '39gcapd', sub: 'sub-ana', token: tok }, { assinar: false });
  check(r.status === 401 && !perfil(ANA).assinante_ate, 'webhook sem assinatura nem secret: 401 e nada é liberado');
  r = await whk('purchase_approved', { email: ANA, valor: 137, oferta: '39gcapd', sub: 'sub-ana', token: tok }, { ts: Math.floor(Date.now() / 1000) - 3 * DIA / 1000 });
  check(r.status === 401 && !perfil(ANA).assinante_ate, 'webhook antigo (replay fora da janela): 401');
  // ---- pagamento aprovado de verdade: libera SOZINHO (a tela consulta a cada 5 s)
  const pedidoAna = 'ord-ana-1';
  r = await whk('purchase_approved', { id: pedidoAna, email: ANA, valor: 137, oferta: '39gcapd', sub: 'sub-ana', token: tok });
  check(r.status === 200 && r.corpo.resultado === 'aplicado', 'webhook assinado de pagamento aprovado é aplicado');
  await esperarApp(p1); check(true, 'a tela de espera detectou o pagamento e abriu o INOVA SOZINHA (sem ninguém liberar no Supabase)');
  check(perfil(ANA).plano === 'avancado' && fimDe(ANA) > Date.now() + 25 * DIA, 'plano Avançado liberado por ~1 mês');
  const sub = servidor.cakto.w.assinaturas.find((s) => s.user_id === uidAna);
  check(sub.status === 'ativa' && sub.valor_centavos === 13700 && sub.origem === 'whatsapp' && sub.cakto_assinatura_id === 'sub-ana' && sub.plano === 'avancado', 'assinatura gravada: ativa, R$ 137, origem whatsapp, id da Cakto');
  check(servidor.cakto.w.checkouts[tok].status === 'usado', 'o checkout foi marcado como usado');
  check((await p1.getByTestId('faixa-teste').count()) === 0, 'sem faixa de teste: o cliente entrou direto como assinante');
  // ---- webhook duplicado
  const fim1 = fimDe(ANA); r = await whk('purchase_approved', { id: pedidoAna, email: ANA, valor: 137, oferta: '39gcapd', sub: 'sub-ana', token: tok });
  check(r.status === 200 && r.corpo.resultado === 'duplicado' && fimDe(ANA) === fim1 && servidor.cakto.w.pagamentos.filter((g) => g.user_id === uidAna).length === 1, 'o MESMO evento reenviado não duplica pagamento nem estende o prazo');
  // ---- MEU PLANO
  await abrirMeuPlano(p1);
  check((await tid(p1, 'meu-plano-nome').innerText()) === 'Avançado' && (await tid(p1, 'meu-plano-valor').innerText()).includes('137,00') && (await tid(p1, 'meu-plano-situacao').innerText()) === 'Ativa', 'MEU PLANO: plano Avançado, R$ 137,00, situação Ativa');
  await foto(p1, '03-meu-plano');
  check((await tid(p1, 'meu-plano-pagamentos').innerText()).includes('Pago') && (await tid(p1, 'meu-plano-renovacao').innerText()).includes('Automática'), 'MEU PLANO: histórico de pagamentos e renovação automática');
  check((await tid(p1, 'meu-plano-proxima').innerText()) !== '—', 'MEU PLANO: mostra a próxima cobrança');
  // ---- renovação mensal
  r = await whk('subscription_renewed', { id: 'ord-ana-2', email: ANA, valor: 137, oferta: '39gcapd', sub: 'sub-ana', periodo: 2 });
  check(r.corpo.resultado === 'aplicado' && fimDe(ANA) > fim1 + 20 * DIA && servidor.cakto.w.pagamentos.filter((g) => g.user_id === uidAna && g.status === 'pago').length === 2, 'RENOVAÇÃO mensal: prazo estendido e 2º pagamento no histórico');
  await tid(p1, 'meu-plano-atualizar').click(); await p1.waitForTimeout(500);
  check((await tid(p1, 'meu-plano-pagamentos').locator('div').filter({ hasText: 'Pago' }).count()) >= 2, 'MEU PLANO atualiza e mostra a renovação');
  // ---- cobrança recusada: marca atraso, NÃO bloqueia na hora
  const fim2 = fimDe(ANA);
  r = await whk('subscription_renewal_refused', { id: 'ord-ana-3', email: ANA, valor: 137, oferta: '39gcapd', sub: 'sub-ana', periodo: 3 });
  check(r.corpo.resultado === 'aplicado' && servidor.cakto.w.assinaturas.find((s) => s.user_id === uidAna).status === 'em_atraso', 'cobrança RECUSADA: assinatura marcada em atraso');
  check(fimDe(ANA) >= fim2 && fimDe(ANA) > Date.now(), 'cobrança recusada NÃO bloqueia: o acesso continua dentro da tolerância');
  await tid(p1, 'meu-plano-atualizar').click(); await p1.waitForTimeout(500);
  check((await tid(p1, 'meu-plano-situacao').innerText()) === 'Pagamento em atraso' && (await tid(p1, 'meu-plano-renovacao').innerText()).includes('recusada'), 'MEU PLANO avisa o atraso e como resolver');
  r = await whk('subscription_late_recovered', { id: 'ord-ana-4', email: ANA, valor: 137, oferta: '39gcapd', sub: 'sub-ana', periodo: 3 });
  check(servidor.cakto.w.assinaturas.find((s) => s.user_id === uidAna).status === 'ativa', 'pagamento RECUPERADO: assinatura volta a ativa');
  // ---- cancelamento: cliente pede; a assinatura só muda quando o webhook chegar
  await tid(p1, 'meu-plano-atualizar').click(); await tid(p1, 'meu-plano-cancelar').waitFor(); await tid(p1, 'meu-plano-cancelar').click(); await btn(p1, 'Sim, cancelar').click(); await tid(p1, 'meu-plano-msg').waitFor();
  check((await tid(p1, 'meu-plano-msg').innerText()).includes('Pedido de cancelamento registrado') && servidor.cakto.w.assinaturas.find((s) => s.user_id === uidAna).status === 'ativa', 'cliente pede cancelamento (API da Cakto não configurada): vira pedido manual e a assinatura NÃO muda sozinha');
  check((servidor.S.cancelamentos || []).length === 1 && (await tid(p1, 'meu-plano-cancelar').count()) === 0, 'o pedido ficou registrado e o botão some (sem pedidos repetidos)');
  const fim3 = fimDe(ANA);
  r = await whk('subscription_canceled', { id: 'ord-ana-5', email: ANA, valor: 137, oferta: '39gcapd', sub: 'sub-ana', periodo: 3 });
  check(servidor.cakto.w.assinaturas.find((s) => s.user_id === uidAna).status === 'cancelada' && fimDe(ANA) <= fim3 && fimDe(ANA) >= fim3 - 25 * 3600e3 && fimDe(ANA) > Date.now() + 60 * DIA, 'CANCELAMENTO confirmado pela Cakto: status cancelada e acesso mantido até o fim do período pago');
  await tid(p1, 'meu-plano-atualizar').click(); await p1.waitForTimeout(500);
  check((await tid(p1, 'meu-plano-situacao').innerText()) === 'Cancelada' && (await tid(p1, 'meu-plano-renovacao').innerText()).includes('sem nova cobrança'), 'MEU PLANO mostra Cancelada, sem nova cobrança');
  // ---- passou o fim do período pago: bloqueia (dados ficam guardados)
  servidor.configurar({ deslocamentoMs: 130 * DIA }); await p1.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await tid(p1, 'tela-acesso').waitFor({ timeout: 10000 });
  check((await tid(p1, 'tela-acesso').getAttribute('data-estado')) === 'expirado' && (await tid(p1, 'acesso-titulo').innerText()) === 'Escolha seu plano', 'depois do fim do período pago da assinatura cancelada: pede para assinar de novo');
  servidor.configurar({ deslocamentoMs: 0 });

  // ============ 2) SITE: Plano Inicial R$ 47 (sem parâmetro de origem = página de vendas) ============
  const d2 = await aparelho(browser); const p2 = d2.page; const BETO = 'beto@loja.com';
  await cadastrar(p2, { nome: 'Beto Lima', email: BETO }); await tid(p2, 'tela-acesso').waitFor(); const uidBeto = servidor.uidPorEmail(BETO);
  check(perfil(BETO).origem === 'site', 'sem parâmetro na URL a origem registrada é "site" (página de vendas)');
  { const ini = (await tid(p2, 'acesso-inclui-inicial').innerText()).replace(/\s+/g, ' '); check(['Controle de vendas', 'Cadastro de produtos', 'Cadastro de clientes', 'Controle de estoque', 'Relatórios', 'Meios de pagamento', 'Histórico de vendas', 'Registro de vendas', 'Loja online com link'].every((x) => ini.includes(x)) && !/Limites|até \d+ clientes/.test(ini) && !ini.includes('InfinitePay'), 'tela de planos: o Inicial lista as 9 funções (com a Loja online) e NÃO mostra limites'); const med = (await tid(p2, 'acesso-inclui-medio').innerText()).replace(/\s+/g, ' '); check(med.includes('Tudo do Inicial') && med.includes('Controle de vendas') && ['Integração do INOVA com o computador', 'Integração com a InfinitePay', 'Leitor de código de barras', 'Investimentos'].every((x) => med.includes(x)) && !/Limites|até \d+ clientes/.test(med) && !med.includes('Orçamentos'), 'tela de planos: o Médio mostra "Tudo do Inicial" e as 4 novidades dele'); const av = (await tid(p2, 'acesso-inclui-avancado').innerText()).replace(/\s+/g, ' '); check(av.includes('Tudo do Médio') && ['Cadastro de funcionários', 'Senha para pessoa com acesso restrito', 'Fornecedores', 'Caixa', 'Investimentos'].every((x) => av.includes(x)) && !av.includes('Orçamentos') && !/Limites|até \d+ clientes|Sem limite/.test(av), 'tela de planos: o Avançado mostra tudo do Médio e as 3 novidades dele (sem Orçamentos), sem texto de limites'); }
  await tid(p2, 'acesso-assinar-inicial').click(); await tid(p2, 'acesso-aguardando').waitFor(); const pop2 = p2.__popups.at(-1); await pop2.waitForURL(/pay\.cakto\.com\.br/); const u2 = new URL(pop2.url());
  check(u2.pathname === '/wizg3pv_1323520' && u2.searchParams.get('utm_source') === 'site', 'plano de R$ 47 abre o checkout correto (wizg3pv_1323520) com origem site');
  // oferta que NÃO é nossa: não libera
  r = await whk('purchase_approved', { email: BETO, valor: 10, oferta: 'oferta-estranha', sub: 'sub-x', token: u2.searchParams.get('sck') });
  check(r.corpo.resultado === 'oferta_desconhecida' && !perfil(BETO).assinante_ate, 'oferta desconhecida NUNCA libera acesso (vira alerta para o administrador)');
  r = await whk('purchase_approved', { id: 'ord-beto-1', email: BETO, valor: 47, oferta: 'wizg3pv_1323520', sub: 'sub-beto', token: u2.searchParams.get('sck') });
  await verificarJa(p2); await esperarApp(p2); check(perfil(BETO).plano === 'inicial', 'pagamento do plano de R$ 47 libera o plano Inicial automaticamente');
  check(servidor.cakto.w.assinaturas.find((s) => s.user_id === uidBeto).origem === 'site', 'a venda ficou com a origem "site"');
  // limites do Inicial: Início, Clientes, Cobranças e Produtos abertos; o resto trancado
  for (const [rotulo, recurso] of [['Financeiro', 'financeiro'], ['Caixa', 'caixa'], ['Investimentos', 'investimentos'], ['Equipe', 'equipe'], ['Fornecedores', 'fornecedores'], ['Cofre', 'cofre']]) {
    await p2.evaluate(() => window.scrollTo(0, 0)); await p2.waitForTimeout(450); await p2.locator('[data-nav-id="' + recurso + '"]').first().click(); await tid(p2, 'tela-recurso-exclusivo').waitFor(); check((await tid(p2, 'tela-recurso-exclusivo').getAttribute('data-recurso')) === recurso, 'plano Inicial: ' + rotulo + ' fica TRANCADO ("faz parte do plano Avançado")');
  }
  check((await tid(p2, 'tela-recurso-exclusivo').innerText()).includes('Avançado'), 'a tela de bloqueio diz que o recurso é do plano Avançado');
  check((await tid(p2, 'recurso-titulo').innerText()) === 'Você encontrou um recurso exclusivo para assinantes' && (await tid(p2, 'recurso-upgrade').innerText()).toUpperCase() === 'TROCAR DE PLANO', 'a tela de bloqueio é a de "Você encontrou um recurso exclusivo para assinantes" com o botão TROCAR DE PLANO (quem já assina)');
  await tid(p2, 'recurso-upgrade').click(); await tid(p2, 'tela-planos').waitFor();
  check((await tid(p2, 'acesso-titulo').innerText()) === 'Planos' && (await tid(p2, 'acesso-planos').count()) === 1 && (await tid(p2, 'acesso-atual-inicial').count()) === 1 && (await tid(p2, 'acesso-assinar-inicial').count()) === 0 && (await tid(p2, 'acesso-assinar-medio').count()) === 1 && (await tid(p2, 'acesso-assinar-avancado').count()) === 1, 'ASSINAR abre a MESMA tela cheia de planos do início do app (3 colunas; o plano atual marcado, sem botão de assinar nele)');
  check((await tid(p2, 'acesso-subtitulo').innerText()).includes('faz parte de um plano superior'), 'a tela de planos explica por que a pessoa chegou ali (recurso de plano superior)');
  await tid(p2, 'acesso-fechar').click(); await tid(p2, 'tela-planos').waitFor({ state: 'detached' }); check(true, 'a seta ← fecha a tela de planos e volta ao app');
  // ---- botão "Trocar de plano" ao lado das funções + leitor de código de barras só a partir do Médio ----
  check((await tid(p2, 'botao-trocar-plano').count()) === 0, 'o botão "Trocar de plano" saiu do menu de baixo');
  await abrirConfig(p2); check((await tid(p2, 'config-trocar-plano').count()) === 1, 'em Configurações há o botão "Trocar de plano"');
  await tid(p2, 'config-trocar-plano').click(); await tid(p2, 'tela-planos').waitFor(); check((await tid(p2, 'acesso-atual-inicial').count()) === 1 && (await tid(p2, 'acesso-assinar-medio').count()) === 1, '"Trocar de plano" abre a tela de planos (plano atual marcado, Médio e Avançado para escolher)');
  await tid(p2, 'acesso-fechar').click(); await tid(p2, 'tela-planos').waitFor({ state: 'detached' });
  await p2.evaluate(() => window.scrollTo(0, 0)); await p2.waitForTimeout(450); await p2.locator('[data-nav-id="produtos"]').first().click(); await tid(p2, 'hub-escanear').waitFor();
  await tid(p2, 'hub-escanear').click(); await tid(p2, 'tela-planos').waitFor();
  check((await tid(p2, 'acesso-subtitulo').innerText()).includes('Leitor de código de barras') && (await tid(p2, 'codigos-hub').count()) === 1 && (await p2.getByRole('tab', { name: 'Escanear produto' }).count()) === 0, 'plano Inicial: o LEITOR de código de barras fica trancado (abre os planos, não a câmera)');
  await tid(p2, 'acesso-fechar').click(); await tid(p2, 'tela-planos').waitFor({ state: 'detached' });
  await tid(p2, 'hub-vender').click(); await tid(p2, 'tela-planos').waitFor(); check(true, 'plano Inicial: o caixa com leitor também fica trancado'); await tid(p2, 'acesso-fechar').click(); await tid(p2, 'tela-planos').waitFor({ state: 'detached' });
  await tid(p2, 'hub-gerar').click(); check((await p2.getByRole('tab', { name: 'Gerar código de barras' }).count()) === 1, 'plano Inicial: gerar código de barras continua liberado'); await p2.locator('.inova-modal-fundo').last().click({ position: { x: 3, y: 3 } }); await p2.waitForTimeout(250);
  for (const rotulo of ['Clientes', 'Produtos']) { await p2.evaluate(() => window.scrollTo(0, 0)); await p2.waitForTimeout(450); await p2.locator('[data-nav-id="' + rotulo.toLowerCase() + '"]').first().click(); await p2.waitForTimeout(400); check((await tid(p2, 'tela-recurso-exclusivo').count()) === 0, 'plano Inicial: ' + rotulo + ' está liberado'); }
  // ---- SEM limites de quantidade: o Inicial passa dos 20 produtos / 30 clientes de antes (dados semeados no servidor de teste)
  { const T0 = servidor.S.tabelas; const agora = new Date().toISOString(); const sem = (t, i, d) => T0[t].push({ user_id: uidBeto, id: 'lim-' + t + '-' + i, dados: { id: 'lim-' + t + '-' + i, ...d }, criado_em: agora, atualizado_em: agora });
    for (let i = 0; i < 20; i++) sem('produtos', i, { nome: 'Item ' + i, categoria: 'Teste', estoque: 5, valorCompra: 1, valorVenda: 2, codigo: '' });
    for (let i = 0; i < 30; i++) sem('clientes', i, { nome: 'Cliente ' + i, telefone: '(11) 90000-00' + String(i).padStart(2, '0'), dataCadastro: '2026-11-01' });
    await p2.reload(); await esperarApp(p2);
    await p2.evaluate(() => window.scrollTo(0, 0)); await p2.waitForTimeout(450); await p2.locator('[data-nav-id="produtos"]').first().click(); await btn(p2, 'Produto').click(); await campo(p2, 'Nome').fill('Produto 21'); await campo(p2, 'Preço de venda').fill('5'); await tid(p2, 'produto-salvar').click(); await p2.waitForTimeout(700);
    check(!(await corpo(p2)).includes('permite até') && servidor.linhas('produtos', uidBeto).length === 21, 'INICIAL SEM LIMITE: o 21º produto é gravado (antes era barrado no 20º)');
    await p2.reload(); await esperarApp(p2);
    await p2.evaluate(() => window.scrollTo(0, 0)); await p2.waitForTimeout(450); await p2.locator('[data-nav-id="clientes"]').first().click(); await btn(p2, 'Cliente').click(); await campo(p2, 'Nome').fill('Cliente 31'); await campo(p2, 'Telefone').fill('(11) 98888-7777'); await btn(p2, 'Salvar cliente').click(); await p2.waitForTimeout(700);
    check(!(await corpo(p2)).includes('permite até') && servidor.linhas('clientes', uidBeto).length === 31, 'INICIAL SEM LIMITE: o 31º cliente é gravado (antes era barrado no 30º) e não abre o upgrade');
    check((await tid(p2, 'tela-planos').count()) === 0, 'passar da quantidade antiga não abre a tela de planos');
    await p2.reload(); await esperarApp(p2); }
  await abrirMeuPlano(p2); check((await tid(p2, 'meu-plano-nome').innerText()) === 'Inicial' && (await tid(p2, 'meu-plano-valor').innerText()).includes('47,00') && (await tid(p2, 'meu-plano-upgrade').count()) === 1, 'MEU PLANO do Inicial: R$ 47,00 e botão de upgrade');
  check((await tid(p2, 'meu-plano-upgrade').innerText()).includes('Ver planos e trocar de plano') && (await tid(p2, 'meu-plano-cancelar').count()) === 1, 'CONFIGURAÇÕES › Meu plano (assinatura ativa): tem VER PLANOS / TROCAR DE PLANO e CANCELAR');
  check((await tid(p2, 'meu-plano-link-inova').innerText()).trim() === 'https://inova-blue.vercel.app/?cadastro=1' && (await tid(p2, 'meu-plano-copiar-link').count()) === 1, 'MEU PLANO (ativo): mostra o link público do INOVA com botão COPIAR (nunca o link de pagamento com token)');
  await tid(p2, 'meu-plano-copiar-link').click(); await p2.waitForTimeout(150); check((await tid(p2, 'meu-plano-copiar-link').innerText()).includes('copiado'), 'botão Copiar link confirma "Link copiado!"');
  await tid(p2, 'meu-plano-upgrade').click(); await tid(p2, 'tela-planos').waitFor(); check((await tid(p2, 'acesso-assinar-medio').count()) === 1, 'o botão de upgrade do Meu Plano abre a tela cheia de planos'); await tid(p2, 'acesso-fechar').click(); await abrirMeuPlano(p2);
  await tid(p2, 'meu-plano-cancelar').click(); servidor.configurar({ caktoApi: true }); await btn(p2, 'Sim, cancelar').click(); await tid(p2, 'meu-plano-msg').waitFor();
  check((await tid(p2, 'meu-plano-msg').innerText()).includes('Cancelamento pedido') && (servidor.S.cancelamentosApi || []).includes('sub-beto'), 'com a API da Cakto configurada o cancelamento é pedido à Cakto automaticamente');
  servidor.configurar({ caktoApi: false });
  // ---- reembolso: corta o acesso na hora
  r = await whk('refund', { id: 'ord-beto-1', email: BETO, valor: 47, oferta: 'wizg3pv_1323520', sub: 'sub-beto' });
  check(r.corpo.resultado === 'aplicado' && servidor.cakto.w.assinaturas.find((s) => s.user_id === uidBeto).status === 'reembolsada' && fimDe(BETO) <= Date.now() + 1000, 'REEMBOLSO: assinatura reembolsada e acesso cortado');
  check(servidor.cakto.w.pagamentos.some((g) => g.user_id === uidBeto && g.status === 'reembolsado'), 'o pagamento fica registrado como reembolsado');
  await p2.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await tid(p2, 'tela-acesso').waitFor({ timeout: 10000 });
  check((await corpo(p2)).includes('reembolsada'), 'com o app aberto o reembolso bloqueia e avisa "assinatura reembolsada"');

  // ============ 3) TESTE GRÁTIS: administrador pode bloquear para uma pessoa; não é obrigatório ============
  const d3 = await aparelho(browser); const p3 = d3.page; const DIEGO = 'diego@loja.com';
  await cadastrar(p3, { nome: 'Diego Reis', email: DIEGO }); await tid(p3, 'tela-acesso').waitFor();
  servidor.S.tabelas.perfis.find((x) => x.email === DIEGO).teste_permitido = false; await btn(p3, 'Sair da conta').click().catch(() => {});
  await p3.getByText('Entrar no INOVA').or(p3.getByText('Crie sua conta agora')).first().waitFor();
  const d3b = await aparelho(browser, { jaEntrou: true }); const p3b = d3b.page; await p3b.getByTestId('auth-email').fill(DIEGO); await p3b.getByTestId('auth-senha').fill('senha123'); await btn(p3b, 'Entrar').last().click(); await tid(p3b, 'tela-acesso').waitFor();
  check((await tid(p3b, 'acesso-iniciar').count()) === 0 && (await tid(p3b, 'acesso-titulo').innerText()) === 'Escolha seu plano', 'sem teste grátis disponível: só aparecem os planos (quem quer comprar direto nunca é obrigado a testar)');

  // ============ 4) VÍNCULO PENDENTE: pagou com outro e-mail e sem referência -> alerta -> administrador vincula ============
  r = await whk('purchase_approved', { id: 'ord-diego-1', email: 'outro.email@gmail.com', valor: 47, oferta: 'wizg3pv_1323520', sub: 'sub-diego' });
  check(r.corpo.resultado === 'vinculo_pendente' && !perfil(DIEGO).assinante_ate, 'pagamento sem referência e com e-mail desconhecido: fica PENDENTE (não libera ninguém por palpite)');

  // ============ 5) ADMIN: Clientes e Assinaturas ============
  const d4 = await aparelho(browser); const p4 = d4.page; const CARLA = 'carla@inova.com';
  await cadastrar(p4, { nome: 'Carla Admin', email: CARLA }); await tid(p4, 'tela-acesso').waitFor(); servidor.liberarAssinante(CARLA, 60);
  await tid(p4, 'acesso-verificar').click().catch(() => {}); await p4.reload(); await esperarApp(p4);
  await abrirConfig(p4); check((await p4.getByText('Clientes e Assinaturas').count()) === 0, 'quem NÃO é administrador não vê "Clientes e Assinaturas"');
  servidor.configurar({ admins: [servidor.uidPorEmail(CARLA)] }); await p4.reload(); await esperarApp(p4); await abrirConfig(p4);
  await p4.getByText('Clientes e Assinaturas', { exact: true }).first().click(); await tid(p4, 'admin-resumo').waitFor();
  const num = async (id) => Number((await tid(p4, id).innerText()).split('\n')[1]);
  check((await num('adm-total')) === 4 && (await num('adm-ativas')) === 0 && (await num('adm-avancado')) === 2, 'RESUMO: total de cadastros (4), ativas e clientes por plano batem com o banco');
  check((await num('adm-reembolsos')) === 1 && (await num('adm-canceladas')) === 1, 'RESUMO: 1 reembolso e 1 cancelada');
  check((await tid(p4, 'adm-origem-whatsapp').innerText()).includes('1 cadastros') && (await tid(p4, 'adm-origem-site').innerText()).includes('cadastros'), 'RESUMO: origem das vendas separada (site x WhatsApp)');
  check((await tid(p4, 'adm-mrr').innerText()).includes('R$'), 'RESUMO: mostra a receita mensal recorrente');
  await foto(p4, '04-admin-resumo');
  check((await tid(p4, 'adm-pendencias').count()) === 1, 'RESUMO avisa que há alertas para olhar');
  await tid(p4, 'admin-aba-clientes').click(); await tid(p4, 'adm-cliente').first().waitFor(); await foto(p4, '05-admin-clientes');
  servidor.S.tabelas.perfis.forEach((r) => { r.telefone = '11988887766'; });   // telefone vindo de outra fonte (ex.: já gravado no banco): a busca do administrador continua achando por ele
  await tid(p4, 'adm-busca').fill('11988887766'); await p4.waitForTimeout(700); check((await tid(p4, 'adm-cliente').count()) >= 3, 'busca por TELEFONE encontra clientes');
  await tid(p4, 'adm-busca').fill('beto@'); await p4.waitForTimeout(700); check((await tid(p4, 'adm-cliente').count()) === 1 && (await tid(p4, 'adm-cliente').first().innerText()).includes('Beto'), 'busca por E-MAIL');
  await tid(p4, 'adm-busca').fill('Ana Souza'); await p4.waitForTimeout(700); check((await tid(p4, 'adm-cliente').count()) === 1, 'busca por NOME');
  await tid(p4, 'adm-busca').fill(''); await tid(p4, 'adm-f-plano').selectOption('avancado'); await p4.waitForTimeout(700); check((await tid(p4, 'adm-cliente').count()) >= 1 && (await tid(p4, 'adm-cliente').first().innerText()).includes('Avançado'), 'filtro por PLANO');
  await tid(p4, 'adm-f-plano').selectOption(''); await tid(p4, 'adm-f-situacao').selectOption('reembolsada'); await p4.waitForTimeout(700); check((await tid(p4, 'adm-cliente').count()) === 1 && (await tid(p4, 'adm-cliente').first().innerText()).includes('Beto'), 'filtro por SITUAÇÃO (reembolsada)');
  await tid(p4, 'adm-f-situacao').selectOption(''); await tid(p4, 'adm-f-desde').fill('2099-01-01'); await p4.waitForTimeout(700); check((await tid(p4, 'adm-vazio').count()) === 1, 'filtro por PERÍODO (cadastros depois de 2099: nenhum)');
  await tid(p4, 'adm-f-desde').fill(''); await tid(p4, 'adm-busca').fill('Ana Souza'); await p4.waitForTimeout(700); await tid(p4, 'adm-cliente').first().click(); await tid(p4, 'admin-historico').waitFor();
  const linha = await tid(p4, 'adm-linha-tempo').innerText();
  check(linha.includes('Cadastro (WhatsApp)') && linha.includes('Assinatura Avançado contratada') && linha.includes('Pagamento Pago') && linha.includes('purchase_approved') && linha.includes('subscription_canceled') && linha.includes('Pediu cancelamento'), 'HISTÓRICO do cliente: cadastro, contratação, pagamentos, eventos e cancelamento');
  await foto(p4, '06-admin-historico-cliente');
  await tid(p4, 'adm-voltar').click();
  await tid(p4, 'admin-aba-alertas').click(); await tid(p4, 'adm-alerta').first().waitFor(); check((await tid(p4, 'adm-alerta').count()) >= 2, 'ALERTAS: oferta desconhecida e pagamento sem cliente aparecem para o administrador'); await foto(p4, '07-admin-alertas');
  await tid(p4, 'admin-aba-seguranca').click(); await tid(p4, 'admin-seguranca').waitFor();
  check((await tid(p4, 'seg-evento').count()) === 2, 'SEGURANCA: o administrador vê os eventos registrados pelo banco');
  check(/Plano ou acesso alterado/.test(await tid(p4, 'admin-seguranca').innerText()), 'SEGURANCA: o tipo do evento aparece em português legível');
  check((await tid(p4, 'seg-hook-aviso').count()) === 1, 'SEGURANCA: aviso de que a trava de senha por conta ainda não está ligada');
  check(!/senha[=:]|token[=:]|secret/i.test(await tid(p4, 'admin-seguranca').innerText()), 'SEGURANCA: a tela não mostra senha, token nem segredo');
  await tid(p4, 'admin-aba-alertas').click(); await tid(p4, 'adm-alerta').first().waitFor();
  const alvo = tid(p4, 'adm-alerta').filter({ hasText: 'Pagamento sem cliente identificado' }); await alvo.getByTestId('adm-vinc-id').fill(servidor.uidPorEmail(DIEGO)); await alvo.getByTestId('adm-vincular').click();
  await p4.waitForTimeout(900); check(!!perfil(DIEGO).assinante_ate && perfil(DIEGO).plano === 'inicial', 'administrador VINCULA o pagamento ao cliente e o acesso é liberado pelo backend');
  await tid(p4, 'admin-aba-config').click(); await tid(p4, 'adm-link-inicial').waitFor(); await foto(p4, '08-admin-configuracoes');
  await tid(p4, 'adm-link-inicial').fill('http://malicioso.com/x'); await tid(p4, 'adm-salvar-plano-inicial').click(); await tid(p4, 'adm-config-msg').waitFor(); check((await tid(p4, 'adm-config-msg').innerText()).includes('pay.cakto.com.br'), 'CONFIG: link de checkout que não é da Cakto é recusado');
  await tid(p4, 'adm-link-inicial').fill('https://pay.cakto.com.br/wizg3pv_1323520'); await tid(p4, 'adm-ofertas-inicial').fill('wizg3pv_1323520, nova-oferta'); await tid(p4, 'adm-salvar-plano-inicial').click(); await p4.waitForTimeout(500);
  check(servidor.cakto.w.planos.find((x) => x.plano === 'inicial').ofertas.includes('nova-oferta'), 'CONFIG: administrador cadastra outra oferta do plano');
  check((await tid(p4, 'adm-ciclo-medio-anual').innerText()).includes('897,12') && (await tid(p4, 'adm-ciclo-avancado-semestral').innerText()).includes('748,02') && (await tid(p4, 'adm-ciclo-inicial-semestral').innerText()).includes('256,62'), 'CONFIG: o administrador vê os 6 ciclos (Semestral e Anual de cada plano) com os valores (Semestral 9%, Anual 16%)');
  await tid(p4, 'adm-link-medio-anual').fill('http://malicioso.com/x'); await tid(p4, 'adm-salvar-ciclo-medio-anual').click(); await p4.waitForTimeout(400); check((await tid(p4, 'adm-config-msg').innerText()).includes('pay.cakto.com.br'), 'CONFIG: link de ciclo que não é da Cakto é recusado');
  await tid(p4, 'adm-link-medio-anual').fill('https://pay.cakto.com.br/anumedio'); await tid(p4, 'adm-ofertas-medio-anual').fill('anumedio'); await tid(p4, 'adm-salvar-ciclo-medio-anual').click(); await p4.waitForTimeout(500);
  check(servidor.cakto.w.planos.find((x) => x.plano === 'medio' && x.ciclo === 'anual').checkout_url === 'https://pay.cakto.com.br/anumedio', 'CONFIG: administrador salva o link e a oferta do Médio Anual');

  // ============ 6) SEGURANÇA: cliente comum não consegue chamar funções de admin nem ler dados de outro ============
  const sb = await p3b.evaluate(async () => { const t = JSON.parse(localStorage.getItem('inova-sb-auth')).access_token; const r = await window.__sb('rpc', { token: t, nome: 'admin_clientes_lista', args: {} }); const r2 = await window.__sb('functions', { token: t, nome: 'assinatura-acoes', body: { acao: 'reprocessar', chave: 'x' } }); return { a: r.error && r.error.message, b: r2.data }; });
  check(sb.a === 'sem_permissao' && sb.b.erro === 'sem_permissao', 'cliente comum recebe "sem_permissao" nas funções de administrador');
  const erros = [...p1.__erros, ...p2.__erros, ...p3.__erros, ...p3b.__erros, ...p4.__erros]; check(erros.length === 0, 'nenhum erro de JavaScript na página', erros.join(' | '));
  await browser.close(); console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error('ERRO NO TESTE', e); process.exit(1); });
