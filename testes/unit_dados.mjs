// Motor de sincronização (src/dadosService.js) contra o servidor Supabase SIMULADO. Sem navegador: casos difíceis de dados.
import { createRequire } from 'node:module'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url'; import { dirname, join } from 'node:path'; import assert from 'node:assert/strict';
const require = createRequire(import.meta.url); const aqui = dirname(fileURLToPath(import.meta.url));
execFileSync(process.env.ESBUILD || '/opt/npm-tools/node_modules/.bin/esbuild', [join(aqui, '../src/dadosService.js'), '--bundle', '--format=esm', '--outfile=/tmp/sb/dadosService.mjs', '--log-level=error']);
const { criarDados, idDe } = await import('/tmp/sb/dadosService.mjs');
const { criarServidor } = require('./fake-supabase/servidor.cjs'); const { clienteNode } = require('./fake-supabase/cliente-node.cjs');
let ok = 0, falhas = 0; const filaTestes = []; const teste = (n, f) => filaTestes.push([n, f]);
const cacheMem = (m = new Map()) => ({ m, ler: async (k) => (m.has(k) ? m.get(k) : null), gravar: async (k, v) => { m.set(k, String(v)); }, remover: async (k) => { m.delete(k); } });
const dorme = (ms = 0) => new Promise((r) => setTimeout(r, ms));
function usuario(servidor, email) { const r = servidor.rpc('auth.signUp', { email, password: 'senha123' }); return { uid: r.data.user.id, token: r.data.session.access_token }; }
function motor(servidor, u, cache = cacheMem(), extra = {}) { const c = clienteNode(servidor, () => u.token); const m = criarDados({ supabase: c, cache, atrasoMs: 5, esperas: [10, 20, 40], ...extra }); return { m, cache, c }; }
const upserts = (s, t) => s.S.chamadas.filter((c) => c.op === 'db' && c.req.tabela === t && c.req.op === 'upsert');
const ids = (s, t, uid) => s.linhas(t, uid).map((r) => r.id);

teste('hidratar conta vazia: não escreve nada no banco (listas vazias não viram linhas)', async () => {
  const s = criarServidor(); const u = usuario(s, 'a@x.com'); const { m } = motor(s, u); const r = await m.hidratar(u.uid);
  assert.equal(r.ok, true); assert.equal(s.S.chamadas.filter((c) => c.op === 'db' && ['upsert', 'delete'].includes(c.req.op)).length, 0);
});
teste('novos itens sobem na ORDEM em que foram criados e voltam na mesma ordem em outro aparelho', async () => {
  const s = criarServidor(); const u = usuario(s, 'a@x.com'); const A = motor(s, u); await A.m.hidratar(u.uid);
  const lista = ['zebra', 'abacate', 'mango', 'banana'].map((n, i) => ({ id: 'id-' + n + i, nome: n, estoque: i }));
  await A.cache.gravar('novix-products', JSON.stringify(lista)); A.m.agendar('novix-products', JSON.stringify(lista), '[]'); await A.m.esvaziar();
  assert.deepEqual(s.linhas('produtos', u.uid).length, 4);
  const B = motor(s, u); await B.m.hidratar(u.uid); assert.deepEqual(JSON.parse(await B.cache.ler('novix-products')).map((x) => x.nome), ['zebra', 'abacate', 'mango', 'banana'], 'a ordem de criação é preservada (não vira ordem do id)');
});
teste('mudar 1 item de 50 envia SÓ aquele item (não reenvia a lista toda)', async () => {
  const s = criarServidor(); const u = usuario(s, 'a@x.com'); const A = motor(s, u); await A.m.hidratar(u.uid);
  const base = Array.from({ length: 50 }, (_, i) => ({ id: 'p' + i, nome: 'Prod ' + i, estoque: i })); await A.cache.gravar('novix-products', JSON.stringify(base)); A.m.agendar('novix-products', JSON.stringify(base), '[]'); await A.m.esvaziar();
  const antes = upserts(s, 'produtos').length; const novo = base.map((x) => (x.id === 'p7' ? { ...x, estoque: 999 } : x)); await A.cache.gravar('novix-products', JSON.stringify(novo)); A.m.agendar('novix-products', JSON.stringify(novo), JSON.stringify(base)); await A.m.esvaziar();
  const novos = upserts(s, 'produtos').slice(antes); assert.equal(novos.length, 1); assert.equal(novos[0].req.rows.length, 1); assert.equal(novos[0].req.rows[0].id, 'p7'); assert.equal(s.linhas('produtos', u.uid).find((r) => r.id === 'p7').dados.estoque, 999);
});
teste('2.500 vendas: sobem em lotes de 200 e voltam TODAS (paginação de 1.000 em 1.000), em ordem', async () => {
  const s = criarServidor(); const u = usuario(s, 'a@x.com'); const A = motor(s, u); await A.m.hidratar(u.uid);
  const vendas = Array.from({ length: 2500 }, (_, i) => ({ id: 'v' + String(i).padStart(5, '0'), data: '2026-01-01', valorTotal: i })); await A.cache.gravar('novix-sales', JSON.stringify(vendas)); A.m.agendar('novix-sales', JSON.stringify(vendas), '[]'); await A.m.esvaziar({ timeoutMs: 20000 });
  assert.equal(s.linhas('vendas', u.uid).length, 2500); assert.equal(upserts(s, 'vendas').length, 13, '2500/200 = 13 lotes');
  const B = motor(s, u); await B.m.hidratar(u.uid); const volta = JSON.parse(await B.cache.ler('novix-sales')); assert.equal(volta.length, 2500); assert.equal(volta[0].id, 'v00000'); assert.equal(volta[2499].id, 'v02499');
  const sel = s.S.chamadas.filter((c) => c.op === 'db' && c.req.tabela === 'vendas' && c.req.op === 'select'); assert.ok(sel.length >= 3, 'leu em 3 páginas');
});
teste('excluir: só se apaga o que a pessoa apagou DEPOIS de ler o banco; o resto fica', async () => {
  const s = criarServidor(); const u = usuario(s, 'a@x.com'); const A = motor(s, u); await A.m.hidratar(u.uid);
  const l = [{ id: 'a', nome: 'A' }, { id: 'b', nome: 'B' }, { id: 'c', nome: 'C' }]; await A.cache.gravar('novix-clients', JSON.stringify(l)); A.m.agendar('novix-clients', JSON.stringify(l), '[]'); await A.m.esvaziar();
  const sem = l.filter((x) => x.id !== 'b'); await A.cache.gravar('novix-clients', JSON.stringify(sem)); A.m.agendar('novix-clients', JSON.stringify(sem), JSON.stringify(l)); await A.m.esvaziar();
  assert.deepEqual(ids(s, 'clientes', u.uid).sort(), ['a', 'c']);
});
teste('SEM BASE (aparelho novo que não conseguiu ler o banco): lista vazia NUNCA apaga; os dados são UNIDOS', async () => {
  const s = criarServidor(); const u = usuario(s, 'a@x.com'); const A = motor(s, u); await A.m.hidratar(u.uid);
  const remoto = [{ id: 'r1', nome: 'R1' }, { id: 'r2', nome: 'R2' }]; await A.cache.gravar('novix-products', JSON.stringify(remoto)); A.m.agendar('novix-products', JSON.stringify(remoto), '[]'); await A.m.esvaziar();
  s.configurar({ dbOffline: true }); const B = motor(s, u); const h = await B.m.hidratar(u.uid); assert.equal(h.ok, false);
  await B.cache.gravar('novix-products', '[]'); B.m.agendar('novix-products', '[]', null);       // o app grava o valor inicial vazio
  await B.cache.gravar('novix-products', JSON.stringify([{ id: 'l1', nome: 'L1' }])); B.m.agendar('novix-products', JSON.stringify([{ id: 'l1', nome: 'L1' }]), '[]');
  await B.m.esvaziar({ timeoutMs: 80 }); assert.deepEqual(ids(s, 'produtos', u.uid).sort(), ['r1', 'r2'], 'com o banco fora do ar nada mudou');
  s.configurar({ dbOffline: false }); await B.m.retomar(); await B.m.esvaziar();
  assert.deepEqual(ids(s, 'produtos', u.uid).sort(), ['l1', 'r1', 'r2'], 'depois: nada foi apagado e o item novo entrou');
  assert.deepEqual(JSON.parse(await B.cache.ler('novix-products')).map((x) => x.id).sort(), ['l1', 'r1', 'r2'], 'e o aparelho passa a ter os três');
});
teste('REINÍCIO com pendências: o app fecha antes de enviar; ao abrir de novo, o que faltava sobe', async () => {
  const s = criarServidor(); const u = usuario(s, 'a@x.com'); const cache = cacheMem(); const A = motor(s, u, cache); await A.m.hidratar(u.uid);
  s.configurar({ dbOffline: true }); const item = [{ id: 'n1', nome: 'Feito antes de fechar' }]; await cache.gravar('novix-products', JSON.stringify(item)); A.m.agendar('novix-products', JSON.stringify(item), '[]'); await dorme(40);
  assert.equal(s.linhas('produtos', u.uid).length, 0); assert.ok(JSON.parse(cache.m.get('__sync_pendentes')).includes('novix-products'), 'pendência gravada no aparelho');
  s.configurar({ dbOffline: false }); const A2 = motor(s, u, cache); const r = await A2.m.hidratar(u.uid); await A2.m.esvaziar();   // "abre o app de novo" com a MESMA cópia local
  assert.equal(r.ok, true); assert.deepEqual(ids(s, 'produtos', u.uid), ['n1']); assert.deepEqual(JSON.parse(cache.m.get('__sync_pendentes')), [], 'e a pendência some');
});
teste('falha do servidor: a mudança NÃO se perde e a nova tentativa espera cada vez mais', async () => {
  const s = criarServidor(); const u = usuario(s, 'a@x.com'); const atrasos = []; const A = motor(s, u, cacheMem(), { setT: (f, ms) => { atrasos.push(ms); return setTimeout(f, 0); }, atrasoMs: 5, esperas: [2000, 5000, 15000] }); await A.m.hidratar(u.uid);
  s.configurar({ dbOffline: true }); const it = [{ id: 'x', nome: 'X' }]; await A.cache.gravar('novix-clients', JSON.stringify(it)); A.m.agendar('novix-clients', JSON.stringify(it), '[]'); await dorme(60);
  assert.ok(atrasos.includes(2000) && atrasos.includes(5000) && atrasos.includes(15000), 'esperas 2s, 5s, 15s: ' + atrasos.slice(0, 8)); assert.ok(A.m.estado().pendentes >= 1 && A.m.estado().erro);
});
teste('agendar com valor IGUAL ao anterior não cria pendência nem tráfego (o app regrava o mesmo valor ao abrir)', async () => {
  const s = criarServidor(); const u = usuario(s, 'a@x.com'); const A = motor(s, u); await A.m.hidratar(u.uid); const n0 = s.S.chamadas.length;
  A.m.agendar('novix-products', '[]', '[]'); A.m.agendar('novix-lang', '"pt"', null); A.m.agendar('novix-tema', '"claro"', null); await dorme(30);
  assert.equal(A.m.estado().pendentes, 0); assert.equal(s.S.chamadas.length, n0, 'chaves locais (idioma, tema) e valores iguais não vão ao banco');
});
teste('itens SEM id: ganham um id estável pelo conteúdo (não duplicam ao reenviar)', async () => {
  const s = criarServidor(); const u = usuario(s, 'a@x.com'); const A = motor(s, u); await A.m.hidratar(u.uid); const lista = [{ nome: 'sem id 1' }, { nome: 'sem id 2' }];
  assert.equal(idDe(lista[0]), idDe({ nome: 'sem id 1' })); assert.notEqual(idDe(lista[0]), idDe(lista[1]));
  await A.cache.gravar('novix-cobrancas', JSON.stringify(lista)); A.m.agendar('novix-cobrancas', JSON.stringify(lista), '[]'); await A.m.esvaziar(); A.m.agendar('novix-cobrancas', JSON.stringify(lista) + ' ', '[]'); await A.m.esvaziar();
  assert.equal(s.linhas('cobrancas', u.uid).length, 2); assert.equal(idDe({ id: 123 }), '123'); assert.equal(idDe({ id: 'x'.repeat(300) }).length, 160);
});
teste('perfil: sessão local e "assinaturaAtiva" NUNCA sobem; ao baixar não vira "mudança" eterna', async () => {
  const s = criarServidor(); const u = usuario(s, 'a@x.com'); const cache = cacheMem(); const A = motor(s, u, cache); await A.m.hidratar(u.uid);
  const conta = { loggedIn: true, provider: 'E-mail', uid: u.uid, assinaturaAtiva: true, nome: 'Ana', nomeLoja: 'Loja da Ana', email: 'a@x.com', criadoEm: '2026-01-01' };
  await cache.gravar('novix-account', JSON.stringify(conta)); A.m.agendar('novix-account', JSON.stringify(conta), null); await A.m.esvaziar();
  const linha = s.linhas('perfis', u.uid)[0]; assert.deepEqual(Object.keys(linha.dados).sort(), ['criadoEm', 'email', 'nome', 'nomeLoja']); assert.equal(linha.nome, 'Ana');
  const B = motor(s, u, cacheMem()); await B.m.hidratar(u.uid); const baixada = JSON.parse(await B.cache.ler('novix-account')); assert.equal(baixada.nomeLoja, 'Loja da Ana'); assert.equal(baixada.assinaturaAtiva, undefined);
  const r2 = await A.m.hidratar(u.uid); assert.deepEqual(r2.alterou, [], 'segunda leitura sem mudanças reais: nada "mudou" (evita reabrir o app em laço)');
});
teste('configurações (ajustes, proteção por senha, acesso de funcionários) vão e voltam pela tabela "configuracoes"', async () => {
  const s = criarServidor(); const u = usuario(s, 'a@x.com'); const A = motor(s, u); await A.m.hidratar(u.uid); const prot = { v: 1, senha: { alg: 'pbkdf2-sha256', salt: 's', hash: 'h' }, tentativas: 0 };
  for (const [k, v] of [['novix-settings', { pixKey: '123' }], ['novix-protecao', prot], ['novix-acessos', { v: 1, itens: [], inatividadeMin: 10 }]]) { await A.cache.gravar(k, JSON.stringify(v)); A.m.agendar(k, JSON.stringify(v), null); }
  await A.m.esvaziar(); assert.deepEqual(s.linhas('configuracoes', u.uid).map((r) => r.chave).sort(), ['novix-acessos', 'novix-protecao', 'novix-settings']);
  const B = motor(s, u); await B.m.hidratar(u.uid); assert.deepEqual(JSON.parse(await B.cache.ler('novix-protecao')), prot); assert.deepEqual(JSON.parse(await B.cache.ler('novix-settings')), { pixKey: '123' });
});
teste('versão: outro aparelho mexeu => detecta e baixa; sem mudança => nada; com pendência local => não sobrescreve', async () => {
  const s = criarServidor(); const u = usuario(s, 'a@x.com'); const A = motor(s, u); const B = motor(s, u); await A.m.hidratar(u.uid); await B.m.hidratar(u.uid);
  assert.equal(await A.m.atualizarSeMudou(), false); const l = [{ id: 'q', nome: 'Q' }]; await B.cache.gravar('novix-clients', JSON.stringify(l)); B.m.agendar('novix-clients', JSON.stringify(l), '[]'); await B.m.esvaziar();
  let avisos = 0; A.m.aoMudar(() => { avisos += 1; }); assert.equal(await A.m.atualizarSeMudou(), true); assert.equal(avisos, 1); assert.deepEqual(JSON.parse(await A.cache.ler('novix-clients')).map((x) => x.id), ['q']); assert.equal(await A.m.atualizarSeMudou(), false);
  await A.cache.gravar('novix-products', '[{"id":"loc","nome":"L"}]'); A.m.agendar('novix-products', '[{"id":"loc","nome":"L"}]', '[]'); const l2 = [...l, { id: 'q2', nome: 'Q2' }]; await B.cache.gravar('novix-clients', JSON.stringify(l2)); B.m.agendar('novix-clients', JSON.stringify(l2), JSON.stringify(l)); await B.m.esvaziar();
  assert.equal(await A.m.atualizarSeMudou(), false, 'com pendência local, não baixa por cima');
});
teste('ISOLAMENTO no motor: dois usuários no mesmo servidor nunca leem nem apagam os dados um do outro', async () => {
  const s = criarServidor(); const a = usuario(s, 'a@x.com'); const b = usuario(s, 'b@x.com'); const A = motor(s, a); const B = motor(s, b); await A.m.hidratar(a.uid); await B.m.hidratar(b.uid);
  const la = [{ id: 'shared', nome: 'Do A' }], lb = [{ id: 'shared', nome: 'Do B' }];   // MESMO id nos dois: cada um tem o seu
  await A.cache.gravar('novix-products', JSON.stringify(la)); A.m.agendar('novix-products', JSON.stringify(la), '[]'); await A.m.esvaziar(); await B.cache.gravar('novix-products', JSON.stringify(lb)); B.m.agendar('novix-products', JSON.stringify(lb), '[]'); await B.m.esvaziar();
  assert.equal(s.linhas('produtos', a.uid)[0].dados.nome, 'Do A'); assert.equal(s.linhas('produtos', b.uid)[0].dados.nome, 'Do B');
  await B.cache.gravar('novix-products', '[]'); B.m.agendar('novix-products', '[]', JSON.stringify(lb)); await B.m.esvaziar();
  assert.equal(s.linhas('produtos', b.uid).length, 0); assert.equal(s.linhas('produtos', a.uid).length, 1, 'B apagou os dele; os do A seguem intactos');
  const A2 = motor(s, a); await A2.m.hidratar(a.uid); assert.deepEqual(JSON.parse(await A2.cache.ler('novix-products')).map((x) => x.nome), ['Do A']);
});
teste('sair com segurança: sobe o que falta; só apaga a cópia local se subiu tudo', async () => {
  const s = criarServidor(); const u = usuario(s, 'a@x.com'); const cache = cacheMem(); const A = motor(s, u, cache); await A.m.hidratar(u.uid); const it = [{ id: 'k', nome: 'K' }];
  await cache.gravar('novix-clients', JSON.stringify(it)); A.m.agendar('novix-clients', JSON.stringify(it), '[]'); await cache.gravar('novix-tema', '"escuro"');
  s.configurar({ dbOffline: true }); let r = await A.m.sairComSeguranca(); assert.equal(r.ok, false); assert.ok(cache.m.has('novix-clients'), 'sem internet: a cópia FICA');
  s.configurar({ dbOffline: false }); const A2 = motor(s, u, cache); await A2.m.hidratar(u.uid); r = await A2.m.sairComSeguranca(); assert.equal(r.ok, true); assert.ok(!cache.m.has('novix-clients') && !cache.m.has('__sync_pendentes'), 'subiu tudo: cópia apagada'); assert.ok(cache.m.has('novix-tema'), 'o tema (local) não é apagado'); assert.equal(s.linhas('clientes', u.uid).length, 1);
});

teste('SEM BASE + o banco volta e o ENVIO acontece ANTES de qualquer releitura: ainda assim não apaga o que só o banco tinha', async () => {
  const s = criarServidor(); const u = usuario(s, 'a@x.com'); const A = motor(s, u); await A.m.hidratar(u.uid);
  const remoto = [{ id: 'r1', nome: 'R1' }, { id: 'r2', nome: 'R2' }]; await A.cache.gravar('novix-products', JSON.stringify(remoto)); A.m.agendar('novix-products', JSON.stringify(remoto), '[]'); await A.m.esvaziar();
  s.configurar({ dbOffline: true }); const B = motor(s, u); await B.m.hidratar(u.uid); const so = JSON.stringify([{ id: 'l1', nome: 'L1' }]); await B.cache.gravar('novix-products', so); B.m.agendar('novix-products', so, '[]');
  s.configurar({ dbOffline: false }); await B.m.esvaziar();                       // o envio programado dispara sozinho (sem retomar/ler antes)
  assert.deepEqual(ids(s, 'produtos', u.uid).sort(), ['l1', 'r1', 'r2'], 'r1 e r2 só existiam no banco: NÃO podem ser apagados');
});
teste('valor IGUAL ao anterior numa lista que ainda não subiu: não cria pendência nem envia nada', async () => {
  const s = criarServidor(); const u = usuario(s, 'a@x.com'); const A = motor(s, u); await A.m.hidratar(u.uid); const igual = JSON.stringify([{ id: 'z', nome: 'Z' }]);
  await A.cache.gravar('novix-products', igual); const n0 = upserts(s, 'produtos').length; A.m.agendar('novix-products', igual, igual); await dorme(40);
  assert.equal(A.m.estado().pendentes, 0); assert.equal(upserts(s, 'produtos').length, n0); assert.equal(s.linhas('produtos', u.uid).length, 0);
});
teste('mudança feita DURANTE um envio em andamento não se perde (reenvia a versão mais nova)', async () => {
  const s = criarServidor(); const u = usuario(s, 'a@x.com'); const lento = clienteNode(s, () => u.token); const cache = cacheMem();
  const orig = lento.from.bind(lento); lento.from = (t) => { const q = orig(t); const entao = q.then.bind(q); q.then = (a, b) => dorme(40).then(() => entao(a, b)); return q; };
  const m = criarDados({ supabase: lento, cache, atrasoMs: 5, esperas: [10, 20, 40] }); await m.hidratar(u.uid);
  const v1 = JSON.stringify([{ id: 'k', nome: 'versão 1' }]), v2 = JSON.stringify([{ id: 'k', nome: 'versão 2' }]);
  await cache.gravar('novix-clients', v1); m.agendar('novix-clients', v1, '[]'); await dorme(30);    // o envio da v1 está em voo (40 ms por chamada)
  await cache.gravar('novix-clients', v2); m.agendar('novix-clients', v2, v1); await dorme(600); await m.esvaziar({ timeoutMs: 3000 });
  assert.equal(s.linhas('clientes', u.uid)[0].dados.nome, 'versão 2'); assert.equal(m.estado().pendentes, 0);
});

teste('um registro RECUSADO pelo banco (grande demais) é isolado: os outros sobem, o motor não trava e ele volta a ser tentado quando a pessoa o reduz', async () => {
  const s = criarServidor(); const u = usuario(s, 'a@x.com'); const erros = console.error; console.error = () => {}; const A = motor(s, u); await A.m.hidratar(u.uid);
  const grande = { id: 'g', nome: 'Com foto gigante', foto: 'x'.repeat(1100000) }; const lista = [{ id: 'a', nome: 'A' }, grande, { id: 'c', nome: 'C' }];
  await A.cache.gravar('novix-products', JSON.stringify(lista)); A.m.agendar('novix-products', JSON.stringify(lista), '[]'); await A.m.esvaziar({ timeoutMs: 5000 });
  assert.deepEqual(ids(s, 'produtos', u.uid).sort(), ['a', 'c'], 'A e C subiram; o gigante foi recusado sem derrubar o lote'); assert.equal(A.m.estado().pendentes, 0, 'não fica em laço de tentativas'); assert.equal(A.m.estado().rejeitados, 1);
  const n0 = upserts(s, 'produtos').length; A.m.agendar('novix-products', JSON.stringify(lista) + ' ', '[]'); await A.m.esvaziar(); assert.equal(upserts(s, 'produtos').length, n0, 'o mesmo registro recusado NÃO é reenviado à toa');
  const menor = lista.map((x) => (x.id === 'g' ? { ...x, foto: 'x'.repeat(100) } : x)); await A.cache.gravar('novix-products', JSON.stringify(menor)); A.m.agendar('novix-products', JSON.stringify(menor), JSON.stringify(lista)); await A.m.esvaziar();
  assert.deepEqual(ids(s, 'produtos', u.uid).sort(), ['a', 'c', 'g']); assert.equal(A.m.estado().rejeitados, 0, 'depois de reduzido, sobe normalmente'); console.error = erros;
});
teste('erro de PERMISSÃO/SESSÃO (não de dado) NUNCA descarta: continua pendente para tentar de novo', async () => {
  const s = criarServidor(); const u = usuario(s, 'a@x.com'); const A = motor(s, u); await A.m.hidratar(u.uid); const antigo = u.token; u.token = 'token-invalido';   // sessão expirou
  const it = [{ id: 'p', nome: 'P' }]; await A.cache.gravar('novix-clients', JSON.stringify(it)); A.m.agendar('novix-clients', JSON.stringify(it), '[]'); await dorme(60);
  assert.ok(A.m.estado().pendentes >= 1 && A.m.estado().rejeitados === 0, 'continua pendente (não foi tratado como registro ruim)'); u.token = antigo; await A.m.retomar(); await A.m.esvaziar(); assert.equal(s.linhas('clientes', u.uid).length, 1, 'com a sessão de volta, sobe');
});
for (const [n, f] of filaTestes) { try { await f(); ok++; console.log('OK    ' + n); } catch (e) { falhas++; console.log('FALHOU ' + n + '\n      ' + String(e.message).split('\n').slice(0, 4).join('\n      ')); } }
console.log(`\n${ok} testes passaram, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
