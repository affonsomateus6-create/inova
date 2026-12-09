// Se alguém colocar a chave SECRETA (service_role) no .env por engano, o app a RECUSA: não conecta, não chama o banco, abre em modo local.
const { chromium } = require('playwright'); const fs = require('fs'); const { execFileSync } = require('child_process'); const { criarServidor } = require('./fake-supabase/servidor.cjs');
const servidor = criarServidor(); let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const jwt = (role) => 'eyJhbGciOiJIUzI1NiJ9.' + Buffer.from(JSON.stringify({ role })).toString('base64url') + '.sig';
(async () => {
  const browser = await chromium.launch();
  for (const [nome, chave, deveConectar] of [['service_role (JWT)', jwt('service_role'), false], ['sb_secret_', 'sb_secret_abcdefghijklmnopqrstuv123456', false], ['anon (pública)', jwt('anon'), true]]) {
    const saida = `/tmp/sb/bundle_${deveConectar ? 'ok' : 'bloq'}_${nome.length}.js`; execFileSync('node', [__dirname + '/construir-supabase.mjs', saida], { env: { ...process.env, CHAVE_TESTE: chave }, stdio: 'pipe' });
    const html = `/tmp/sb/idx_chave.html`; fs.writeFileSync(html, `<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script src="${saida}"></script></body></html>`);
    const ctx = await browser.newContext({ locale: 'pt-BR', viewport: { width: 420, height: 900 } }); const page = await ctx.newPage(); const erros = []; let chamadasAoBanco = 0;
    page.on('console', (m) => { if (m.type() === 'error') erros.push(m.text()); }); await page.addInitScript(require('./auxiliar_conta_salva.cjs')); await page.exposeFunction('__sb', (op, p) => { chamadasAoBanco += 1; return servidor.rpc(op, p); });
    await page.goto('file://' + html); await page.waitForTimeout(2500);
    const auth = await page.evaluate(() => !!(window.NOVIX_AUTH && window.NOVIX_AUTH.ativo)); const sync = await page.evaluate(() => !!window.NOVIX_ONBOARDING_SYNC);
    if (deveConectar) check(auth && sync, `${nome}: o app conecta normalmente`);
    else { check(!auth && !sync && chamadasAoBanco === 0, `${nome}: o app RECUSA a chave, não instala o login e NÃO faz nenhuma chamada ao banco`, JSON.stringify({ auth, sync, chamadasAoBanco })); check(erros.some((e) => /RECUSADA/.test(e)), `${nome}: avisa no console do desenvolvedor que a chave foi recusada`); check((await page.locator('body').innerText()).length > 0 && await page.getByText('Crie sua conta agora').count() === 1, `${nome}: o app abre em modo local (sem conta), sem quebrar`); }
    await ctx.close();
  }
  console.log(`\n${ok} verificações OK, ${falhas} falhas`); await browser.close(); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.error('ERRO NO TESTE:', e.message.split('\n').slice(0, 8).join('\n')); process.exit(2); });
