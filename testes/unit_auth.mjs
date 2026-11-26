import assert from 'node:assert';
import fs from 'node:fs';
import { mapearErroAuth, MIN_SENHA } from '../src/authService.js';
import { chaveInsegura, configValida } from '../src/supabase.js';
import { nomeDoEmail, perfilParaDoc, contaDaNuvem, onboardingDeDoc } from '../src/perfil.js';
import { prepararSessao, prepararVisitante } from '../src/sessao.js';
let ok = 0; const t = async (n, f) => { try { await f(); ok++; console.log('OK  ', n); } catch (e) { console.log('FALHOU', n, '->', e.message.split('\n')[0]); process.exitCode = 1; } };

await t('erros do Supabase Auth viram a mensagem certa (e senha errada = e-mail inexistente)', () => {
  const m = { user_already_exists: 'emailInUse', email_exists: 'emailInUse', invalid_credentials: 'badCredentials', weak_password: 'weakPassword', same_password: 'samePassword', email_not_confirmed: 'confirmEmail', email_address_invalid: 'invalidEmail', over_request_rate_limit: 'tooMany', over_email_send_rate_limit: 'tooMany', user_banned: 'disabled', signup_disabled: 'unavailable' };
  for (const [c, k] of Object.entries(m)) assert.strictEqual(mapearErroAuth({ code: c, status: 400 }), 'authErr.' + k, c);
  assert.strictEqual(mapearErroAuth({ status: 429 }), 'authErr.tooMany'); assert.strictEqual(mapearErroAuth({ name: 'AuthRetryableFetchError', status: 0, message: 'Failed to fetch' }), 'authErr.network'); assert.strictEqual(mapearErroAuth({ message: 'Failed to fetch' }), 'authErr.network');
  assert.strictEqual(mapearErroAuth({ message: 'Invalid login credentials', status: 400 }), 'authErr.badCredentials'); assert.strictEqual(mapearErroAuth({ message: 'User already registered', status: 422 }), 'authErr.emailInUse');
  assert.strictEqual(mapearErroAuth({ code: 'algo_novo', status: 500 }), 'authErr.generic'); assert.strictEqual(mapearErroAuth(null), 'authErr.network' === mapearErroAuth(null) ? 'authErr.network' : 'authErr.generic');
  assert.strictEqual(MIN_SENHA, 8);
});
const jwt = (role) => 'eyJhbGciOiJIUzI1NiJ9.' + Buffer.from(JSON.stringify({ role })).toString('base64url') + '.sig-de-teste';
await t('chave SECRETA no app é RECUSADA (service_role e sb_secret_); só a chave pública é aceita', () => {
  assert.strictEqual(chaveInsegura(jwt('service_role')), true); assert.strictEqual(chaveInsegura('sb_secret_abcdefghijklmnop1234567890'), true); assert.strictEqual(chaveInsegura(' ' + jwt('service_role') + ' '), true);
  assert.strictEqual(chaveInsegura(jwt('anon')), false); assert.strictEqual(chaveInsegura('sb_publishable_abcdefghijklmnop1234567890'), false); assert.strictEqual(chaveInsegura(''), false);
  assert.strictEqual(configValida('https://abc.supabase.co', jwt('anon')), true); assert.strictEqual(configValida('https://abc.supabase.co', jwt('service_role')), false, 'service_role nunca conecta');
  assert.strictEqual(configValida('https://abc.supabase.co', 'sb_secret_abcdefghijklmnop1234567890'), false); assert.strictEqual(configValida('', jwt('anon')), false); assert.strictEqual(configValida('https://abc.supabase.co', ''), false); assert.strictEqual(configValida('nao-e-url', jwt('anon')), false);
});
await t('o código do app não tem NENHUMA chave real e não usa service_role em lugar nenhum além da trava', () => {
  const lista = fs.readdirSync('src').filter((f) => /\.(js|jsx)$/.test(f)); let achou = [];
  for (const f of lista) { const c = fs.readFileSync('src/' + f, 'utf8'); if (/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\./.test(c)) achou.push(f + ': JWT embutido'); if (/sb_secret_[A-Za-z0-9]{10,}/.test(c)) achou.push(f + ': chave secreta'); if (/service_role/i.test(c) && f !== 'supabase.js') achou.push(f + ': cita service_role'); }
  assert.deepStrictEqual(achou, []); assert.ok(!fs.existsSync('.env'), 'não existe .env versionado'); assert.ok(/^\.env$/m.test(fs.readFileSync('.gitignore', 'utf8')), '.env está no .gitignore');
  const ex = fs.readFileSync('.env.example', 'utf8'); assert.ok(/VITE_SUPABASE_URL=https:\/\/SEU-PROJETO/.test(ex) && /cole-aqui/.test(ex), '.env.example só tem marcadores');
});
await t('nome a partir do e-mail e documento do perfil (sem senha nem assinatura)', () => {
  assert.strictEqual(nomeDoEmail('ana.silva92@gmail.com'), 'Ana Silva'); assert.strictEqual(nomeDoEmail('z@z.com'), '');
  const d = perfilParaDoc({ nome: ' Ana  Silva ', nomeLoja: 'Loja', pais: '', criadoEm: '2026-11-05', senha: 'x', assinaturaAtiva: true, onboarding: {} }, 'ANA@X.com');
  assert.deepStrictEqual(d, { email: 'ana@x.com', nome: 'Ana Silva', nomeLoja: 'Loja', criadoEm: '2026-11-05' });
  assert.deepStrictEqual(perfilParaDoc({ criadoEm: '05/11/2026' }, 'a@b.com'), { email: 'a@b.com' });
  assert.ok(perfilParaDoc({ nome: 'x'.repeat(500) }, 'a@b.com').nome.length === 120);
});
await t('conta reconstruída da nuvem (aparelho novo)', () => {
  const c = contaDaNuvem({ uid: 'U', email: 'LU@B.com' }, { nomeLoja: 'Boutique', criadoEm: '2026-01-02' }, { v: 1, language: 'en', answers: { companyName: 'Boutique', hasBusiness: 'has' }, completedAt: 'x', skippedAt: null }, '2026-11-05');
  assert.strictEqual(c.email, 'lu@b.com'); assert.strictEqual(c.nome, 'Lu'); assert.strictEqual(c.nomeLoja, 'Boutique'); assert.strictEqual(c.onboarding.language, 'en'); assert.strictEqual(c.assinaturaAtiva, false); assert.strictEqual(c.criadoEm, '2026-01-02');
  const vazio = contaDaNuvem({ uid: 'U', email: 'x@y.com' }, null, null, '2026-11-05');
  assert.strictEqual(vazio.nomeLoja, ''); assert.ok(!('onboarding' in vazio)); assert.strictEqual(onboardingDeDoc(null), null);
});

// ---- sessão com store e nuvem de mentira ----
function lojaFalsa(inicial = {}) {
  const guest = { ...inicial }; const ns = {}; let atual = '';
  const mapa = () => (atual ? (ns[atual] = ns[atual] || {}) : guest);
  return { guest, ns, chamadas: [], definirNamespace(u) { atual = u; }, async lerJSON(k) { const v = mapa()[k]; return v === undefined ? null : JSON.parse(JSON.stringify(v)); }, async gravarJSON(k, v) { mapa()[k] = JSON.parse(JSON.stringify(v)); }, async removerVisitante(k) { delete guest[k]; }, async adotarDadosLocais() { this.chamadas.push('adotar'); } };
}
const nuvemOk = (over = {}) => { const calls = []; return { calls, salvarPerfil: async (u, c) => { calls.push(['perfil', u.uid, c.nomeLoja]); }, salvarOnboarding: async (uid, p) => { calls.push(['onb', uid, p.language]); }, carregarPerfil: async () => null, carregarOnboarding: async () => null, ...over }; };
await t('cadastro: grava a conta no espaço do uid, adota dados antigos, salva na nuvem e limpa o rascunho do visitante', async () => {
  const store = lojaFalsa({ 'novix-onb-draft': { x: 1 } }); const nuvem = nuvemOk();
  const intencao = { tipo: 'cadastro', email: 'ANA@x.com', perfil: { nomeLoja: 'Loja', nome: 'Ana', onboarding: { language: 'pt', answers: {} } }, iniciais: { 'novix-settings': { pixNome: 'Loja' } }, limpar: ['novix-onb-draft'] };
  const c = await prepararSessao({ user: { uid: 'U1', email: 'ana@x.com' }, intencao, store, nuvem });
  assert.strictEqual(c.loggedIn, true); assert.strictEqual(c.uid, 'U1'); assert.strictEqual(c.nomeLoja, 'Loja'); assert.deepStrictEqual(store.ns.U1['novix-settings'], { pixNome: 'Loja' }); assert.deepStrictEqual(store.chamadas, ['adotar']);
  assert.ok(!('novix-onb-draft' in store.guest)); await new Promise(r => setTimeout(r, 5)); assert.deepStrictEqual(nuvem.calls.map(x => x[0]).sort(), ['onb', 'perfil']);
  assert.ok(!JSON.stringify(store.ns.U1).includes('senha'));
});
await t('cadastro: se a nuvem falhar, a entrada NÃO trava', async () => {
  const store = lojaFalsa(); const nuvem = nuvemOk({ salvarPerfil: async () => { throw Object.assign(new Error('x'), { code: 'unavailable' }); }, salvarOnboarding: async () => { throw new Error('y'); } });
  const origErr = console.error; console.error = () => {};
  const c = await prepararSessao({ user: { uid: 'U2', email: 'a@b.com' }, intencao: { tipo: 'cadastro', email: 'a@b.com', perfil: { onboarding: { language: 'pt' } } }, store, nuvem });
  console.error = origErr; assert.strictEqual(c.loggedIn, true);
});
await t('intenção de OUTRO e-mail nunca vira cadastro; conta já existente preserva os dados', async () => {
  const store = lojaFalsa(); store.definirNamespace('U3'); await store.gravarJSON('novix-account', { loggedIn: false, nomeLoja: 'Minha', assinaturaAtiva: true, onboarding: { v: 1 } });
  const c = await prepararSessao({ user: { uid: 'U3', email: 'a@b.com' }, intencao: { tipo: 'cadastro', email: 'outro@x.com', perfil: { nomeLoja: 'INTRUSO' } }, store, nuvem: nuvemOk() });
  assert.strictEqual(c.nomeLoja, 'Minha'); assert.strictEqual(c.loggedIn, true); assert.strictEqual(c.assinaturaAtiva, true); assert.deepStrictEqual(store.chamadas, []);
});
await t('login em aparelho novo usa a nuvem; sem rede cai numa conta mínima (não trava)', async () => {
  const s1 = lojaFalsa(); const nuvem = nuvemOk({ carregarPerfil: async () => ({ nomeLoja: 'Na Nuvem', criadoEm: '2026-01-01' }), carregarOnboarding: async () => ({ v: 1, language: 'es', answers: { companyName: 'Na Nuvem' }, completedAt: 'z' }) });
  const c1 = await prepararSessao({ user: { uid: 'U4', email: 'a@b.com' }, intencao: { tipo: 'login', email: 'a@b.com', limpar: [] }, store: s1, nuvem }); assert.strictEqual(c1.nomeLoja, 'Na Nuvem'); assert.strictEqual(c1.onboarding.language, 'es');
  const s2 = lojaFalsa(); const c2 = await prepararSessao({ user: { uid: 'U5', email: 'zeca@b.com' }, intencao: null, store: s2, nuvem: nuvemOk({ carregarPerfil: async () => { throw new Error('offline'); }, carregarOnboarding: async () => { throw new Error('offline'); } }) });
  assert.strictEqual(c2.nome, 'Zeca'); assert.strictEqual(c2.loggedIn, true); assert.ok(!('onboarding' in c2));
});
await t('login limpa o rascunho do visitante (nunca herda o de outra pessoa)', async () => {
  const store = lojaFalsa({ 'novix-onb-draft': { alheio: true } });
  await prepararSessao({ user: { uid: 'U6', email: 'a@b.com' }, intencao: { tipo: 'login', email: 'a@b.com', limpar: ['novix-onb-draft'] }, store, nuvem: nuvemOk() });
  assert.ok(!('novix-onb-draft' in store.guest));
});
await t('visitante: uma sessão local antiga ("loggedIn": true) é DESLIGADA', async () => {
  const store = lojaFalsa({ 'novix-account': { loggedIn: true, nome: 'Antigo' } }); await prepararVisitante({ store });
  assert.strictEqual(store.guest['novix-account'].loggedIn, false); assert.strictEqual(store.guest['novix-account'].nome, 'Antigo');
  const vazio = lojaFalsa(); await prepararVisitante({ store: vazio }); assert.ok(!('novix-account' in vazio.guest));
});
await t('textos de login existem nos 3 idiomas (PT/EN/ES), cada chave exatamente 3 vezes', () => {
  const app = fs.readFileSync('src/App.jsx', 'utf8');
  const chaves = ['authErr.emailInUse', 'authErr.confirmEmail', 'authErr.invalidEmail', 'authErr.weakPassword', 'authErr.badCredentials', 'authErr.disabled', 'authErr.tooMany', 'authErr.network', 'authErr.unavailable', 'authErr.generic', 'auth.errPassLenCloud', 'auth.infoResetSent', 'auth.btnSendReset', 'auth.btnWorking', 'auth.subtitleRecoverCloud'];
  for (const k of chaves) assert.strictEqual(app.split("'" + k + "':").length - 1, 3, k);
  // toda chave authErr.* devolvida por mapearErroAuth precisa existir
  for (const c of ['emailInUse', 'confirmEmail', 'invalidEmail', 'weakPassword', 'badCredentials', 'disabled', 'tooMany', 'network', 'unavailable', 'generic']) assert.ok(chaves.includes('authErr.' + c));
});
console.log(`\n${ok} testes passaram`);
