// Ações de assinatura (cancelar / vincular), o cliente da API do AbacatePay e o acesso ao banco, com AbacatePay e Supabase SIMULADOS.
import { readFileSync } from 'node:fs';
import { cancelarMinhaAssinatura, reprocessarEvento } from '../supabase/functions/assinatura-acoes/acoes.mjs';
import { criarApiAbacate } from '../supabase/functions/assinatura-acoes/abacate.mjs';
import { criarRepo } from '../supabase/functions/abacatepay-webhook/repo.mjs';
import { processarEvento } from '../supabase/functions/abacatepay-webhook/logica.mjs';
import { criarMundo } from './repo_memoria_assinaturas.mjs';
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };

// as cópias dos módulos compartilhados nas duas funções têm que ser idênticas (senão uma delas fica desatualizada)
for (const f of ['logica.mjs', 'repo.mjs']) check(readFileSync(`supabase/functions/abacatepay-webhook/${f}`, 'utf8') === readFileSync(`supabase/functions/assinatura-acoes/${f}`, 'utf8'), `${f} idêntico nas duas Edge Functions`);
for (const d of ['assinatura-acoes', 'abacatepay-setup']) check(readFileSync('supabase/functions/abacatepay-checkout/abacate.mjs', 'utf8') === readFileSync(`supabase/functions/${d}/abacate.mjs`, 'utf8'), `abacate.mjs (cliente da API) idêntico em abacatepay-checkout e ${d}`);

function repoFake(sub, { recente = false } = {}) {
  const log = []; return { log, assinaturaVigenteDoUsuario: async () => sub, cancelamentoRecente: async () => recente, registrarCancelamento: async (r) => { log.push(r); } };
}
const apiFake = (cfg = {}) => { const chamadas = []; return { chamadas, configurada: cfg.configurada !== false, cancelarAssinatura: async (id) => { chamadas.push(id); if (cfg.falha) return { ok: false, status: 500, erro: 'http_500' }; if (cfg.jaCancelada) return { ok: false, status: 400, erro: "Subscription doesn't exists or not active." }; return { ok: true }; } }; };

{
  let r = repoFake(null); let x = await cancelarMinhaAssinatura({ uid: 'u', repo: r, api: apiFake() });
  check(!x.ok && x.erro === 'sem_assinatura_ativa' && !r.log.length, 'cancelar sem assinatura ativa: recusa');
  r = repoFake({ id: 's1', cakto_assinatura_id: 'subs_1', status: 'ativa' }); const a = apiFake();
  x = await cancelarMinhaAssinatura({ uid: 'u', repo: r, api: a });
  check(x.ok && x.modo === 'automatico' && a.chamadas[0] === 'subs_1' && r.log[0].status === 'enviado', 'cancelar com API do AbacatePay configurada: pede o cancelamento ao AbacatePay e registra');
  check(!('status' in x) && !Object.keys(x).includes('acesso'), 'o cancelamento NÃO altera status nem acesso sozinho (quem altera é o webhook)');
  r = repoFake({ id: 's1', cakto_assinatura_id: 'subs_1' }); x = await cancelarMinhaAssinatura({ uid: 'u', repo: r, api: apiFake({ configurada: false }) });
  check(x.ok && x.modo === 'manual' && r.log[0].status === 'pendente', 'sem credenciais da API: registra a solicitação para o administrador (sem fingir que cancelou)');
  r = repoFake({ id: 's1', cakto_assinatura_id: 'subs_1' }); x = await cancelarMinhaAssinatura({ uid: 'u', repo: r, api: apiFake({ falha: true }) });
  check(x.ok && x.modo === 'manual' && r.log[0].status === 'erro', 'API do AbacatePay falhou: registra o erro e cai para atendimento manual');
  r = repoFake({ id: 's1', cakto_assinatura_id: 'subs_1' }, { recente: true }); const a2 = apiFake(); x = await cancelarMinhaAssinatura({ uid: 'u', repo: r, api: a2 });
  check(x.modo === 'ja_solicitado' && !a2.chamadas.length && !r.log.length, 'cliques repetidos não repetem a solicitação');
}
{ // API real do AbacatePay (cancelamento) com fetch simulado
  const chamadas = []; const fetchImpl = async (url, init) => { chamadas.push({ url, init }); return { ok: true, status: 200, json: async () => ({ success: true, data: { id: 'subs_1', status: 'CANCELLED' }, error: null }) }; };
  const api = criarApiAbacate({ chaveApi: 'abc_dev_chave', fetchImpl }); const r = await api.cancelarAssinatura('subs_1');
  check(r.ok && chamadas[0].url === 'https://api.abacatepay.com/v2/subscriptions/cancel' && chamadas[0].init.method === 'POST' && chamadas[0].init.headers.Authorization === 'Bearer abc_dev_chave' && JSON.parse(chamadas[0].init.body).id === 'subs_1', 'API AbacatePay: POST /v2/subscriptions/cancel com Bearer e { id }');
  check(criarApiAbacate({ chaveApi: '', fetchImpl }).configurada === false, 'sem chave a API se declara não configurada');
  const a2 = apiFake({ jaCancelada: true }); const rr = repoFake({ id: 's1', cakto_assinatura_id: 'subs_1' }); const x2 = await cancelarMinhaAssinatura({ uid: 'u', repo: rr, api: a2 });
  check(x2.ok && x2.modo === 'automatico' && rr.log[0].status === 'enviado', 'assinatura que já estava cancelada no AbacatePay: não é erro (o webhook atualiza o status)');
}
{ // administrador vincula evento pendente
  const m = criarMundo({ usuarios: [{ id: 'uB', email: 'joao@exemplo.com' }] });
  const ev = { ok: true, tipo: 'purchase_approved', conhecido: true, chave: 'abacatepay:subscription.completed:P1', pedidoId: 'P1', assinaturaId: 'S1', produtoId: 'prod_avancado_m', valorCentavos: 13700, email: 'desconhecido@x.com', statusPedido: 'paid', produtoTipo: 'subscription' };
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
