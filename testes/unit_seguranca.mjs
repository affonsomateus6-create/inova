// CONFERÊNCIAS ESTÁTICAS DE SEGURANÇA (sem internet, sem banco): o que o servidor decide tem de ser IGUAL ao que o app mostra,
// e nada secreto pode ir para o código do navegador. Complementa supabase/tests/seguranca_real.sql (que roda no banco de verdade).
import assert from 'node:assert/strict';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { LIMITES_POR_PLANO, RECURSOS_POR_PLANO } from '../src/planoRecursos.js';
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ler = (p) => fs.readFileSync(path.join(raiz, p), 'utf8');
let ok = 0; const t = async (n, f) => { try { await f(); ok++; console.log('OK    ' + n); } catch (e) { console.log('FALHOU ' + n + '\n      ' + e.message); process.exitCode = 1; } };
const sql = ler('supabase/migrations/0019_seguranca_servidor.sql');
const mapa = JSON.parse(ler('src/tabelasSupabase.json')); const tabelas = new Set(mapa.entidades.map((e) => e.tabela));
const arvore = (dir) => fs.readdirSync(path.join(raiz, dir), { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? (d.name === 'legado-firebase' ? [] : arvore(path.join(dir, d.name))) : [path.join(dir, d.name)]));

await t('SEM limites de quantidade: o app não limita e a migração 0022 deixa a trava do banco passar tudo', () => {
  assert.deepEqual(LIMITES_POR_PLANO, { inicial: {}, medio: {} }, 'o app não pode ter limite de quantidade');
  const m22 = ler('supabase/migrations/0022_sem_limites_de_quantidade.sql');
  assert.ok(/create or replace function public\.inova_limite_plano\(\)[\s\S]*begin\s+return new;\s+end/.test(m22), 'inova_limite_plano precisa só devolver new');
  assert.ok(!/limite_do_plano/.test(m22.replace(/--[^\n]*/g, '')), 'a trava não pode mais recusar por limite');
});
const listaGatilho = (min) => { const m = sql.match(new RegExp("foreach t in array array\\[([^\\]]+)\\] loop\\s+execute format\\('drop trigger if exists inova_exigir_plano on public\\.%I', t\\);\\s+execute format\\('create trigger inova_exigir_plano[^;]+%L\\)', t, '" + min + "'\\)")); return m ? m[1].match(/'([a-z_]+)'/g).map((x) => x.replace(/'/g, '')) : null; };
await t('telas pagas no BANCO: Médio = Investimentos/Custos/Cartão; Avançado = Fornecedores, Orçamentos, Equipe...', () => {
  const medio = listaGatilho('medio'), avancado = listaGatilho('avancado');
  assert.ok(medio && avancado, 'listas de gatilhos não encontradas');
  assert.deepEqual([...medio].sort(), ['custos_producao', 'investimentos', 'pedidos_tap']);
  assert.ok(RECURSOS_POR_PLANO.medio.includes('investimentos') && RECURSOS_POR_PLANO.medio.includes('cartao_tap') && !RECURSOS_POR_PLANO.inicial.includes('investimentos'), 'o app também trata Investimentos/Cartão como Médio');
  for (const x of [...medio, ...avancado]) assert.ok(tabelas.has(x), 'tabela inexistente no mapa: ' + x);
  for (const base of ['clientes', 'produtos', 'vendas', 'categorias', 'movimentos_estoque']) assert.ok(!medio.includes(base) && !avancado.includes(base), base + ' é do plano Inicial e não pode ser trancada');
  for (const essencial of ['fornecedores', 'orcamentos', 'funcionarios', 'pedidos_venda']) assert.ok(avancado.includes(essencial), essencial + ' deve ser do Avançado');
});
await t('Caixa: o banco trava no plano Médio (migração 0023) e o app trata igual; a tabela está no mapa', () => {
  const m23 = ler('supabase/migrations/0023_caixa.sql');
  assert.ok(/create trigger inova_exigir_plano before insert or update on public\.caixas[^;]*inova_exigir_plano\('medio'\)/.test(m23), 'caixas precisa do gatilho de plano Médio');
  assert.ok(/create policy inova_acesso_exigido on public\.caixas as restrictive/.test(m23), 'caixas precisa da trava de acesso (teste/assinatura)');
  assert.ok(tabelas.has('caixas') && mapa.entidades.some((e) => e.chave === 'novix-caixas' && e.tabela === 'caixas'), 'novix-caixas precisa estar no mapa');
  assert.ok(RECURSOS_POR_PLANO.medio.includes('caixa') && !RECURSOS_POR_PLANO.inicial.includes('caixa'), 'no app o Caixa é do Médio');
  assert.ok(/'caixas'\]/.test(m23.replace(/\s+/g, ' ')), 'inova_versao precisa listar caixas');
});
await t('nenhuma chave secreta (service_role / sb_secret_ / token de API) no código do navegador', () => {
  const alvos = [...arvore('src'), ...arvore('public'), 'index.html', 'vercel.json', 'capacitor.config.json'].filter((f) => /\.(jsx?|json|html|css|txt|webmanifest)$/.test(f));
  for (const f of alvos) { const c = ler(f); assert.ok(!/service_role['"]?\s*[:=]\s*['"]eyJ|sb_secret_[A-Za-z0-9]{10,}|SUPABASE_SERVICE_ROLE_KEY\s*=|(CAKTO|ABACATEPAY)_[A-Z_]*(SECRET|KEY)\s*=\s*['"][^'"]{8,}/.test(c), 'possível segredo em ' + f); }
});
await t('toda abertura de janela externa usa "noopener" (link aberto não controla o app)', () => {
  for (const f of arvore('src').filter((x) => /\.jsx?$/.test(x))) for (const [i, l] of ler(f).split('\n').entries()) if (/window\.open\(/.test(l) && /_blank/.test(l)) assert.ok(/noopener|\.opener\s*=\s*null/.test(l), f + ':' + (i + 1) + ' abre _blank sem noopener');
});
await t('.env não vai no pacote (zip/GitHub): está no .gitignore e as chaves do app são só as PÚBLICAS', () => {
  const gi = fs.existsSync(path.join(raiz, '.gitignore')) ? ler('.gitignore') : '';
  assert.ok(/(^|\n)\.env(\n|$)/.test(gi), '.env precisa estar no .gitignore');
  assert.ok(!fs.existsSync(path.join(raiz, '.env.production')) || !/service_role|sb_secret_/.test(ler('.env.production')));
});
await t('vercel.json manda os cabeçalhos de segurança (CSP, nosniff, anti-clickjacking, HTTPS, referrer, permissões)', () => {
  const v = JSON.parse(ler('vercel.json')); const todos = (v.headers || []).flatMap((h) => h.headers || []); const val = (k) => (todos.find((h) => h.key.toLowerCase() === k) || {}).value || '';
  assert.match(val('content-security-policy'), /default-src 'self'/); assert.match(val('content-security-policy'), /frame-ancestors 'none'/); assert.match(val('content-security-policy'), /object-src 'none'/); assert.match(val('content-security-policy'), /base-uri 'self'/);
  assert.ok(!/unsafe-eval/.test(val('content-security-policy')), 'CSP não pode liberar eval');
  assert.equal(val('x-content-type-options'), 'nosniff'); assert.match(val('strict-transport-security'), /max-age=\d{7,}/); assert.match(val('referrer-policy'), /strict-origin|no-referrer/); assert.match(val('permissions-policy'), /geolocation=\(\)/);
});
await t('a migração 0019 só ADICIONA proteções: nada de DROP TABLE / TRUNCATE / DELETE em massa de dados das pessoas', () => {
  const semComentario = sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
  assert.ok(!/drop\s+table|truncate\s+table/i.test(semComentario));
  const dels = [...semComentario.matchAll(/delete\s+from\s+public\.(\w+)/gi)].map((m) => m[1]).filter((x) => !['seguranca_eventos', 'login_tentativas'].includes(x));
  assert.deepEqual(dels, [], 'DELETE fora do log de segurança: ' + dels);
});
console.log('\n' + ok + ' OK' + (process.exitCode ? ', COM FALHAS' : ', 0 falhas'));
