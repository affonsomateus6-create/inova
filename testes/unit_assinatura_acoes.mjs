// Ações de assinatura (cancelar / vincular) e o acesso ao banco, com Cakto e Supabase SIMULADOS.
import { readFileSync } from 'node:fs';
import { cancelarMinhaAssinatura, reprocessarEvento, criarCaktoApi } from '../supabase/functions/assinatura-acoes/acoes.mjs';
import { criarRepo } from '../supabase/functions/cakto-webhook/repo.mjs';
import { processarEvento } from '../supabase/functions/cakto-webhook/logica.mjs';
import { criarMundo } from './repo_memoria_assinaturas.mjs';
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };

// as cópias dos módulos compartilhados nas duas funções têm que ser idênticas (senão uma delas fica desatualizada)
for (const f of ['logica.mjs', 'repo.mjs']) check(readFileSync(`supabase/functions/cakto-webhook/${f}`, 'utf8') === readFileSync(`supabase/functions/assinatura-acoes/${f}`, 'utf8'), `${f} idêntico nas duas Edge Functions`);

function repoFake(sub, { recente = false } = {}) {
  const log = []; return { log, assinaturaVigenteDoUsuario: async () => sub, cancelamentoRecente: async () => recente, registrarCancelamento: async (r) => { log.push(r); } };
}
const apiFake = (cfg = {}) => { const chamadas = []; return { chamadas, configurada: cfg.configurada !== false, cancelarAssinatura: async (id) => { chamadas.push(id); if (cfg.falha) throw new Error('cakto_cancelar_http_500'); return { ok: true }; } }; };

{
  let r = repoFake(null); let x = await cancelarMinhaAssinatura({ uid: 'u', repo: r, api: apiFake() });
  check(!x.ok && x.erro === 'sem_assinatura_ativa' && !r.log.length, 'cancelar sem assinatura ativa: recusa');
  r = repoFake({ id: 's1', cakto_assinatura_id: 'CAK-1', status: 'ativa' }); const a = apiFake();
  x = await cancelarMinhaAssinatura({ uid: 'u', repo: r, api: a });
  check(x.ok && x.modo === 'automatico' && a.chamadas[0] === 'CAK-1' && r.log[0].status === 'enviado', 'cancelar com API da Cakto configurada: pede o cancelamento à Cakto e registra');
  check(!('status' in x) && !Object.keys(x).includes('acesso'), 'o cancelamento NÃO altera status nem acesso sozinho (quem altera é o webhook)');
  r = repoFake({ id: 's1', cakto_assinatura_id: 'CAK-1' }); x = await cancelarMinhaAssinatura({ uid: 'u', repo: r, api: apiFake({ configurada: false }) });
  check(x.ok && x.modo === 'manual' && r.log[0].status === 'pendente', 'sem credenciais da API: registra a solicitação para o administrador (sem fingir que cancelou)');
  r = repoFake({ id: 's1', cakto_assinatura_id: 'CAK-1' }); x = await cancelarMinhaAssinatura({ uid: 'u', repo: r, api: apiFake({ falha: true }) });
  check(x.ok && x.modo === 'manual' && r.log[0].status === 'erro', 'API da Cakto falhou: registra o erro e cai para atendimento manual');
  r = repoFake({ id: 's1', cakto_assinatura_id: 'CAK-1' }, { recente: true }); const a2 = apiFake(); x = await cancelarMinhaAssinatura({ uid: 'u', repo: r, api: a2 });
  check(x.modo === 'ja_solicitado' && !a2.chamadas.length && !r.log.length, 'cliques repetidos não repetem a solicitação');
}
{ // API real da Cakto (formato do token e do cancelamento) com fetch simulado
  const chamadas = []; const fetchImpl = async (url, init) => { chamadas.push({ url, init });
    if (url.endsWith('/token/')) return { ok: true, status: 200, json: async () => ({ access_token: 'T1', expires_in: 36000 }) };
    return { ok: true, status: 200, json: async () => ({}) }; };
  const api = criarCaktoApi({ clientId: 'id', clientSecret: 'seg', fetchImpl }); await api.cancelarAssinatura('S/1'); await api.cancelarAssinatura('S2');
  check(chamadas.filter(c => c.url.endsWith('/token/')).length === 1 && chamadas[0].init.body === 'client_id=id&client_secret=seg' && chamadas[1].url.endsWith('/subscriptions/S%2F1/cancel/') && chamadas[1].init.headers.Authorization === 'Bearer T1', 'API Cakto: token por form, reaproveitado; id da assinatura vai codificado na URL');
  const sem = criarCaktoApi({ clientId: '', clientSecret: '', fetchImpl }); check(sem.configurada === false, 'sem client_id/secret a API se declara não configurada');
}
{ // administrador vincula evento pendente
  const m = criarMundo({ usuarios: [{ id: 'uB', email: 'joao@exemplo.com' }] });
  const ev = { ok: true, tipo: 'purchase_approved', conhecido: true, chave: 'cakto:purchase_approved:P1', pedidoId: 'P1', assinaturaId: 'S1', ofertaId: '39gcapd', valorCentavos: 17500, email: 'desconhecido@x.com', statusPedido: 'paid', produtoTipo: 'subscription' };
  const r1 = await processarEvento({ ev, repo: m.repo, agora: m.w.agora });
  const repo = { ...m.repo, eventoPorChave: async (c) => m.w.eventos[c] || null, usuarioExiste: async (u) => !!m.w.perfis[u] };
  check(r1.resultado === 'vinculo_pendente' && m.w.assinaturas.length === 0, 'sem cliente identificado fica pendente');
  let x = await reprocessarEvento({ chave: ev.chave, usuarioId: 'uInexistente', repo, processarEvento, agora: m.w.agora }); check(!x.ok && x.erro === 'cliente_nao_encontrado', 'vincular a cliente inexistente: recusa');
  x = await reprocessarEvento({ chave: 'nao-existe', usuarioId: 'uB', repo, processarEvento, agora: m.w.agora }); check(!x.ok && x.erro === 'evento_nao_encontrado', 'evento inexistente: recusa');
  x = await reprocessarEvento({ chave: ev.chave, usuarioId: 'uB', repo, processarEvento, agora: m.w.agora });
  check(x.ok && x.resultado === 'aplicado' && m.w.perfis.uB.plano === 'avancado', 'vincular ao cliente certo: libera o plano');
  x = await reprocessarEvento({ chave: ev.chave, usuarioId: 'uB', repo, processarEvento, agora: m.w.agora }); check(!x.ok && x.erro === 'evento_ja_resolvido', 'evento já resolvido não é aplicado duas vezes');
}
{ // repo: valores estranhos não viram filtro de consulta
  const chamadas = []; const q = new Proxy({}, { get: (_, k) => (...a) => { chamadas.push([k, ...a]); return k === 'maybeSingle' ? Promise.resolve({ data: null, error: null }) : q; } });
  const repo = criarRepo({ from: () => q, rpc: async () => ({ data: null, error: null }) });
  await repo.assinaturaPorPedido('x,cakto_pedido_id.neq.1'); await repo.assinaturaPorCakto('a)or(b'); await repo.checkoutPorToken("t'--");
  check(chamadas.length === 0, 'ids com vírgula/parêntese/aspas não chegam a montar consulta');
  await repo.assinaturaPorPedido('PED-123'); check(chamadas.some(c => c[0] === 'or' && c[1] === 'cakto_pedido_id.eq.PED-123,cakto_ultimo_pedido_id.eq.PED-123'), 'id válido monta a consulta esperada');
}
console.log(`\n${ok} ok, ${falhas} falhas`); process.exit(falhas ? 1 : 0);
