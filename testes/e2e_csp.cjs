// O app roda inteiro (cadastro, todas as abas, configurações, gráficos) SOB a política de segurança do vercel.json (CSP).
// Qualquer coisa que a política bloquear aparece como "securitypolicyviolation" e reprova o teste. Só mudamos 'self' para aceitar o file:// do teste.
const { chromium } = require('playwright'); const fs = require('fs');
const { criarServidor } = require('./fake-supabase/servidor.cjs');
const BUNDLE = process.env.BUNDLE || '/tmp/sb/bundle.js'; const HTML = '/tmp/sb/idx_csp.html';
const vercel = JSON.parse(fs.readFileSync(__dirname + '/../vercel.json', 'utf8'));
const csp = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value.split(';').map((x) => x.trim()).filter((x) => x && !/^frame-ancestors/.test(x) && !/^upgrade-insecure/.test(x)).map((x) => x.replace(/'self'/g, "'self' file:")).join('; ');
fs.writeFileSync(HTML, '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' + csp.replace(/"/g, '&quot;') + '"></head><body><div id="root"></div><script src="' + BUNDLE + '"></script></body></html>');
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const servidor = criarServidor(); const tid = (p, id) => p.getByTestId(id); const btn = (p, n) => p.getByRole('button', { name: n, exact: true });
(async () => {
  await servidor.iniciar(); const browser = await chromium.launch(); const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: 420, height: 950 } }); const p = await ctx.newPage(); p.setDefaultTimeout(8000);
  const violacoes = []; const erros = [];
  await p.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' | ' + e.blockedURI + ' | ' + (e.sample || ''))); });
  p.on('pageerror', (e) => erros.push(e.message)); p.on('console', (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) violacoes.push(m.text()); });
  await p.exposeFunction('__sb', (op, q) => servidor.rpc(op, q)); await p.addInitScript(require('./auxiliar_conta_salva.cjs')); await p.goto('file://' + HTML);
  await p.getByText('Entrar no INOVA').or(p.getByText('Crie sua conta agora')).first().waitFor(); check(true, 'tela de entrada abre sob a CSP');
  await p.getByRole('button', { name: 'Cadastrar', exact: true }).click({ timeout: 2500 }).catch(() => {});
  await tid(p, 'cad-nome').fill('Teste CSP'); await tid(p, 'cad-loja').fill('Loja CSP'); await tid(p, 'cad-ramo').selectOption('Alimentação'); await tid(p, 'auth-email').fill('csp@loja.com'); await tid(p, 'cad-senha').fill('senhaCSP1234'); await tid(p, 'cad-confirmar').fill('senhaCSP1234');
  await btn(p, 'Criar conta').click(); await p.locator('.nav-scroll').or(p.getByText('Pular por enquanto')).first().waitFor({ timeout: 9000 });
  if (!(await p.locator('.nav-scroll').count())) { await btn(p, 'Pular por enquanto').click(); await p.locator('.nav-scroll').waitFor({ timeout: 9000 }); }
  check(true, 'cadastro e app abrem sob a CSP');
  const abas = await p.locator('.nav-scroll button').count(); check(abas >= 4, 'abas encontradas: ' + abas);
  for (let i = 0; i < abas; i++) { await p.locator('.nav-scroll button').nth(i).click().catch(() => {}); await p.waitForTimeout(350); }
  check(true, 'percorreu todas as abas (gráficos, listas, formulários)');
  await p.locator('button:has([data-icon="Menu"])').click(); await tid(p, 'config-hub').waitFor(); await p.waitForTimeout(300);
  const itens = await p.locator('[data-testid^="config-item-"]').count(); for (let i = 0; i < itens; i++) { await p.locator('[data-testid^="config-item-"]').nth(i).click().catch(() => {}); await p.waitForTimeout(300); const v = p.getByTestId('config-voltar'); if (await v.count()) await v.click().catch(() => {}); await p.waitForTimeout(150); }
  check(true, 'percorreu as configurações (' + itens + ' seções)');
  const dentro = await p.evaluate(() => window.__csp.slice()); const todas = [...violacoes, ...dentro];
  const relevantes = todas.filter((x) => !/fonts\.(googleapis|gstatic)/.test(x));   // as fontes do Google são permitidas na política; sem internet aqui falham por rede, não por CSP
  check(relevantes.length === 0, 'nenhuma violação da CSP durante todo o uso', JSON.stringify(relevantes.slice(0, 5)));
  check(erros.filter((e) => /EvalError|unsafe-eval|Content Security/i.test(e)).length === 0, 'nenhum erro de eval/CSP no JavaScript', JSON.stringify(erros.slice(0, 3)));
  await browser.close(); console.log('\n' + ok + ' OK, ' + falhas + ' falhas'); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.log('ERRO NO TESTE', e); process.exit(1); });
