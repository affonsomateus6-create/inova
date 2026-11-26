const { chromium } = require('/home/claude/.npm-global/lib/node_modules/playwright');
const fs = require('fs');
let ok = 0, bad = 0; const falhas = [];
const t = (c, m) => { if (c) ok++; else { bad++; falhas.push(m); console.log('FALHOU:', m); } };
const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0"><div id="root"></div><script>${fs.readFileSync('app.js', 'utf8').replace(/<\/script>/g, '<\\/script>')}</script></body></html>`;
fs.writeFileSync('/tmp/inova-teste.html', html);
const mem = (p, k) => p.evaluate((k) => { const v = localStorage.getItem('inova-demo:' + k); return v ? JSON.parse(v) : null; }, k);
async function abrir(b, vp, lang) {
  const ctx = await b.newContext({ viewport: vp }); const p = await ctx.newPage(); p.erros = [];
  p.on('pageerror', (e) => p.erros.push(e.message));
  if (lang) await p.addInitScript((l) => { try { window.__lang = l; } catch (e) {} }, lang);
  await p.goto('file:///tmp/inova-teste.html'); await p.waitForTimeout(1800);
  if (lang) { await p.evaluate((l) => localStorage.setItem('inova-demo:novix-lang', JSON.stringify(l)), lang); await p.reload(); await p.waitForTimeout(1800); }
  return p;
}
async function abrirVenda(p) { await p.getByRole('button', { name: /Nova Venda|New Sale/i }).first().click(); await p.waitForTimeout(500); }
(async () => {
  const b = await chromium.launch();
  let p = await abrir(b, { width: 390, height: 844 });
  const c0 = (await mem(p, 'novix-clients')).length, s0 = (await mem(p, 'novix-sales')).length;
  // 1. padrão avulso
  await abrirVenda(p);
  t((await p.getByTestId('venda-cliente').inputValue()) === '', 'padrão da venda é cliente avulso');
  t(await p.getByTestId('venda-avulso-aviso').count() === 1, 'aviso de venda avulsa aparece');
  t(await p.locator('select option[value="Fiado"]').count() === 1, 'Fiado aparece mesmo sem cliente');
  // 2. venda avulsa em dinheiro
  await p.getByTestId('venda-registrar').click(); await p.waitForTimeout(600);
  let S = await mem(p, 'novix-sales'), C = await mem(p, 'novix-clients');
  t(S.length === s0 + 1, 'venda avulsa registrada'); t(S[S.length - 1].clienteId === '', 'venda avulsa sem cliente'); t(C.length === c0, 'nenhum cliente cadastrado na venda avulsa');
  t(await p.locator('[data-testid="ult-vendas-linha"][data-avulso="sim"]').count() >= 1, 'linha avulsa na tabela de últimas vendas');
  // 3. fiado sem cliente: pede só o nome
  await abrirVenda(p);
  await p.getByTestId('venda-forma').selectOption('Fiado');
  t(await p.getByTestId('venda-fiado-novo').count() === 1, 'bloco de cadastro rápido no fiado');
  t(await p.getByTestId('venda-registrar').isDisabled(), 'botão bloqueado sem nome');
  t(/Informe o nome do cliente/.test(await p.getByTestId('venda-registrar').innerText()), 'botão explica o que falta');
  await p.getByTestId('venda-fiado-nome').fill('Dona Rita'); await p.getByTestId('venda-fiado-tel').fill('11977776666');
  t(await p.getByTestId('venda-registrar').isEnabled(), 'botão libera com o nome');
  await p.getByTestId('venda-registrar').click(); await p.waitForTimeout(700);
  S = await mem(p, 'novix-sales'); C = await mem(p, 'novix-clients');
  const rita = C.find((c) => c.nome === 'Dona Rita');
  t(!!rita && rita.telefone === '11977776666', 'cliente criado na hora com telefone'); t(C.length === c0 + 1, 'só um cliente novo');
  const vf = S[S.length - 1]; t(vf.formaPagamento === 'Fiado' && rita && vf.clienteId === rita.id, 'fiado ligado ao cliente novo'); t(!('novoCliente' in vf), 'rascunho do cliente não vaza para a venda');
  // 4. fiado com cliente já escolhido não pede nada
  await abrirVenda(p);
  await p.getByTestId('venda-cliente').selectOption({ index: 1 });
  await p.getByTestId('venda-forma').selectOption('Fiado');
  t(await p.getByTestId('venda-fiado-novo').count() === 0, 'com cliente escolhido não aparece o cadastro rápido');
  await p.getByTestId('venda-registrar').click(); await p.waitForTimeout(600);
  t((await mem(p, 'novix-clients')).length === c0 + 1, 'fiado com cliente existente não cria cliente'); 
  // 5. vincular venda avulsa a cliente existente
  const botoes = p.getByTestId('ult-vendas-vincular'); const nb = await botoes.count(); t(nb >= 1, 'botão Vincular na venda avulsa');
  const avId = await p.locator('[data-testid="ult-vendas-linha"][data-avulso="sim"]').first().getAttribute('data-venda-id');
  await botoes.first().click(); await p.waitForTimeout(400);
  t(await p.getByTestId('vincular-resumo').count() === 1, 'modal de vincular abre');
  const alvo = (await mem(p, 'novix-clients'))[0];
  await p.getByTestId('vincular-cliente').selectOption(alvo.id); await p.getByTestId('vincular-confirmar').click(); await p.waitForTimeout(600);
  S = await mem(p, 'novix-sales'); t(S.find((v) => v.id === avId).clienteId === alvo.id, 'venda ligada ao cliente escolhido');
  t(await p.locator(`[data-venda-id="${avId}"][data-avulso="nao"]`).count() === 1, 'linha deixou de ser avulsa');
  // 6. vincular criando cliente novo
  if (await p.getByTestId('ult-vendas-mais').count()) { await p.getByTestId('ult-vendas-mais').click(); await p.waitForTimeout(300); }
  await p.getByTestId('ult-vendas-vincular').first().click(); await p.waitForTimeout(300);
  const av2 = await p.locator('[data-testid="ult-vendas-linha"][data-avulso="sim"]').count();
  await p.getByTestId('vincular-modo-novo').click(); t(await p.getByTestId('vincular-confirmar').isDisabled(), 'vincular novo exige nome');
  await p.getByTestId('vincular-nome').fill('Seu Antônio'); await p.getByTestId('vincular-confirmar').click(); await p.waitForTimeout(600);
  C = await mem(p, 'novix-clients'); t(C.some((c) => c.nome === 'Seu Antônio'), 'cliente criado ao vincular');
  t(await p.locator('[data-testid="ult-vendas-linha"][data-avulso="sim"]').count() === av2 - 1, 'menos uma venda avulsa');
  // 7. sem rolagem lateral em 360 px, com o bloco do fiado aberto
  await p.close(); p = await abrir(b, { width: 360, height: 740 });
  await abrirVenda(p); await p.getByTestId('venda-forma').selectOption('Fiado');
  t(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), 'sem rolagem lateral (venda fiado, 360px)');
  t(p.erros.length === 0, 'sem erros de script: ' + p.erros.slice(0, 2));
  await p.close();
  // 8. inglês
  p = await abrir(b, { width: 390, height: 844 }, 'en'); await abrirVenda(p); await p.getByTestId('venda-forma').selectOption('Fiado');
  const corpo = await p.evaluate(() => document.body.innerText);
  t(/Who will pay later\?/.test(corpo), 'texto em inglês do fiado'); t(!/Quem vai pagar depois/.test(corpo), 'sem português misturado');
  await p.close(); await b.close();
  console.log(`${ok} verificações OK, ${bad} falhas`); process.exit(bad ? 1 : 0);
})();
