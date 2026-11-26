import { teste, assert, pedido, novoAmbiente, enviar, checkout, caktoFalsa, AGORA, t, DIA } from './ajuda.mjs';
import { cancelarAssinatura } from '../src/core/checkout.js';
import { criarCaktoApi } from '../src/core/caktoApi.js';
import { validarPlano, validarConfig, salvarPlano, salvarConfig } from '../src/core/admin.js';
import { PLANOS_PADRAO, CONFIG_PADRAO } from '../src/core/catalogo.js';

async function ativo(amb, uid = 'u1') { const c = await checkout(amb, uid, 'inicial'); await enviar(amb, 'purchase_approved', pedido({ callback: c.token })); }

// ---------- cancelamento pelo cliente ----------
teste('CANCELAR: pede à Cakto, mantém o acesso até o fim do período pago e só o webhook muda o status', async () => {
  const amb = await novoAmbiente(); await ativo(amb); const cakto = caktoFalsa();
  const r = await cancelarAssinatura({ repo: amb.repo, caktoApi: cakto, uid: 'u1', agora: t(3 * DIA) });
  assert.deepEqual([r.ok, r.acessoAte, cakto.chamadas], [true, '2026-12-10T15:00:00.000Z', ['sub-1']]);
  const a = await amb.repo.ler('assinaturas', 'u1'); assert.deepEqual([a.status, a.cancelamentoSolicitadoEm], ['ativa', t(3 * DIA)]);
  await enviar(amb, 'subscription_canceled', pedido({ subStatus: 'canceled', proxima: null }), { agora: t(3 * DIA + 5000) });
  const b = await amb.repo.ler('assinaturas', 'u1'); assert.deepEqual([b.status, b.acessoAte], ['cancelada', '2026-12-10T15:00:00.000Z']);
});
teste('CANCELAR: sem assinatura / já cancelada / Cakto fora do ar / sem credenciais => erro claro e NADA marcado como cancelado', async () => {
  const amb = await novoAmbiente(); const base = { repo: amb.repo, caktoApi: caktoFalsa(), uid: 'u1', agora: AGORA };
  await assert.rejects(() => cancelarAssinatura(base), /sem_assinatura/);
  await ativo(amb);
  await assert.rejects(() => cancelarAssinatura({ ...base, caktoApi: caktoFalsa({ falhar: true }) }), /falha_ao_cancelar/); assert.equal((await amb.repo.ler('assinaturas', 'u1')).cancelamentoSolicitadoEm ?? null, null);
  await assert.rejects(() => cancelarAssinatura({ ...base, caktoApi: { async cancelarAssinatura() { throw Object.assign(new Error('x'), { semCredenciais: true }); } } }), /cancelamento_indisponivel/);
  assert.equal((await cancelarAssinatura({ ...base, caktoApi: caktoFalsa({ jaCancelada: true }) })).ok, true, 'a Cakto diz que já estava cancelada: tudo bem');
  await enviar(amb, 'subscription_canceled', pedido({ subStatus: 'canceled', proxima: null })); await assert.rejects(() => cancelarAssinatura(base), /nada_a_cancelar/);
});

// ---------- cliente da API (só endpoints da documentação) ----------
function fetchFalso(respostas) { const chamadas = []; const f = async (url, init) => { chamadas.push({ url, init }); const r = respostas.shift(); return { ok: r.status < 300, status: r.status, json: async () => r.corpo }; }; f.chamadas = chamadas; return f; }
teste('API Cakto: pede o token em /public_api/token/ (form com client_id/client_secret) e cancela em /public_api/subscriptions/{id}/cancel/ com Bearer', async () => {
  const f = fetchFalso([{ status: 200, corpo: { access_token: 'TOK', expires_in: 36000 } }, { status: 200, corpo: { detail: 'ok' } }]);
  const api = criarCaktoApi({ clientId: 'CID', clientSecret: 'CSEC', fetchImpl: f }); await api.cancelarAssinatura('sub-1');
  const [tok, can] = f.chamadas; assert.equal(tok.url, 'https://api.cakto.com.br/public_api/token/'); assert.equal(tok.init.method, 'POST'); assert.equal(tok.init.headers['Content-Type'], 'application/x-www-form-urlencoded');
  const p = new URLSearchParams(tok.init.body); assert.deepEqual([p.get('client_id'), p.get('client_secret')], ['CID', 'CSEC']);
  assert.equal(can.url, 'https://api.cakto.com.br/public_api/subscriptions/sub-1/cancel/'); assert.equal(can.init.method, 'POST'); assert.equal(can.init.headers.Authorization, 'Bearer TOK');
});
teste('API Cakto: reaproveita o token até perto de expirar; renova se expirou; um 401 refaz o token UMA vez; id com caracteres perigosos é codificado', async () => {
  let agora = 0; const f = fetchFalso([{ status: 200, corpo: { access_token: 'A', expires_in: 100 } }, { status: 200, corpo: {} }, { status: 200, corpo: {} }, { status: 200, corpo: { access_token: 'B', expires_in: 100 } }, { status: 200, corpo: {} }, { status: 401, corpo: {} }, { status: 200, corpo: { access_token: 'C', expires_in: 100 } }, { status: 200, corpo: {} }]);
  const api = criarCaktoApi({ clientId: 'c', clientSecret: 's', fetchImpl: f, agoraMs: () => agora });
  await api.cancelarAssinatura('x1'); await api.cancelarAssinatura('x2'); assert.equal(f.chamadas.filter(c => c.url.endsWith('/token/')).length, 1, 'token reaproveitado');
  agora = 200_000; await api.cancelarAssinatura('x3'); assert.equal(f.chamadas.filter(c => c.url.endsWith('/token/')).length, 2, 'expirou: pediu outro');
  await api.cancelarAssinatura('a/b?c'); assert.ok(f.chamadas.some(c => c.url.includes('/subscriptions/a%2Fb%3Fc/cancel/')), 'id codificado'); assert.equal(f.chamadas.filter(c => c.url.endsWith('/token/')).length, 3, '401 => novo token');
});
teste('API Cakto: 400 "já cancelada" = sucesso; 404/500 viram erro com o status; sem credenciais => erro próprio', async () => {
  const mk = (...r) => criarCaktoApi({ clientId: 'c', clientSecret: 's', fetchImpl: fetchFalso([{ status: 200, corpo: { access_token: 'A', expires_in: 100 } }, ...r]) });
  assert.deepEqual(await mk({ status: 400, corpo: { detail: 'Assinatura já cancelada.' } }).cancelarAssinatura('x'), { ok: true, jaCancelada: true });
  await assert.rejects(() => mk({ status: 404, corpo: { detail: 'Assinatura não encontrada.' } }).cancelarAssinatura('x'), (e) => e.status === 404);
  await assert.rejects(() => mk({ status: 400, corpo: { detail: 'outro erro' } }).cancelarAssinatura('x'), (e) => e.status === 400);
  await assert.rejects(() => criarCaktoApi({ clientId: '', clientSecret: '', fetchImpl: fetchFalso([]) }).cancelarAssinatura('x'), (e) => e.semCredenciais === true);
  await assert.rejects(() => criarCaktoApi({ clientId: 'c', clientSecret: 's', fetchImpl: fetchFalso([{ status: 401, corpo: {} }]) }).cancelarAssinatura('x'), /cakto_token_http_401/);
});

// ---------- administração: validação dos dados ----------
const plano = () => JSON.parse(JSON.stringify(PLANOS_PADRAO.avancado));
teste('ADMIN: os planos padrão são válidos; preços em centavos inteiros; recursos que faltam entram como bloqueados', () => {
  assert.equal(validarPlano(PLANOS_PADRAO.inicial).ok, true); assert.equal(validarPlano(PLANOS_PADRAO.avancado).ok, true);
  assert.equal(PLANOS_PADRAO.inicial.periodos.mensal.precoCentavos, 8990); assert.equal(PLANOS_PADRAO.avancado.periodos.mensal.precoCentavos, 17500);
  const p = plano(); delete p.recursos.equipe; assert.equal(validarPlano(p).plano.recursos.equipe, false);
});
teste('ADMIN: dados inválidos são recusados (id, nome, preço negativo ou quebrado, período e recurso inexistentes, URL http, tipos errados)', () => {
  const ruim = (alt) => { const p = plano(); alt(p); return validarPlano(p); };
  for (const [nome, alt, trecho] of [
    ['id', p => { p.id = 'Id Inválido!'; }, 'id_invalido'], ['nome', p => { p.nome = ''; }, 'nome_invalido'], ['preço negativo', p => { p.periodos.mensal.precoCentavos = -1; }, 'preco_invalido'],
    ['preço decimal', p => { p.periodos.mensal.precoCentavos = 255.5; }, 'preco_invalido'], ['preço texto', p => { p.periodos.mensal.precoCentavos = '25500'; }, 'preco_invalido'],
    ['período', p => { p.periodos.quinzenal = { precoCentavos: 1 }; }, 'periodo_desconhecido'], ['recurso', p => { p.recursos.hackear = true; }, 'recurso_invalido'], ['recurso não booleano', p => { p.recursos.equipe = 'sim'; }, 'recurso_invalido'],
    ['url http', p => { p.periodos.mensal.checkoutUrl = 'http://x.com'; }, 'checkout_url_invalida'], ['url js', p => { p.periodos.mensal.checkoutUrl = 'javascript:alert(1)'; }, 'checkout_url_invalida'],
    ['oferta', p => { p.periodos.mensal.ofertaId = 'a b/c'; }, 'oferta_invalida'], ['ativo', p => { p.ativo = 'sim'; }, 'ativo_invalido'], ['ordem', p => { p.ordem = 0; }, 'ordem_invalida'], ['sem períodos', p => { p.periodos = {}; }, 'periodos_obrigatorios'],
  ]) { const r = ruim(alt); assert.equal(r.ok, false, nome); assert.ok(r.erros.some(e => e.startsWith(trecho)), `${nome}: ${r.erros}`); }
  assert.equal(validarPlano(null).ok, false); assert.equal(validarPlano('x').ok, false);
});
teste('ADMIN: a MESMA oferta não pode estar em dois planos nem em dois períodos (senão não dá para saber o que foi comprado)', () => {
  const ini = JSON.parse(JSON.stringify(PLANOS_PADRAO.inicial)); ini.periodos.mensal.ofertaId = 'OF1';
  const adv = plano(); adv.periodos.mensal.ofertaId = 'OF1'; assert.ok(validarPlano(adv, [ini]).erros.includes('oferta_repetida:OF1'));
  const dois = plano(); dois.periodos.mensal.ofertaId = 'OF2'; dois.periodos.anual = { precoCentavos: 255000, ofertaId: 'OF2' }; assert.ok(validarPlano(dois).erros.includes('oferta_repetida_no_plano'));
  const upg = plano(); upg.periodos.mensal.upgradeDe = { inicial: { ofertaId: 'OF1', checkoutUrl: '', precoCentavos: 100 } }; assert.ok(validarPlano(upg, [ini]).erros.includes('oferta_repetida:OF1'));
});
teste('ADMIN: só o que é conhecido é gravado (campos extras injetados são descartados)', () => {
  const p = plano(); p.statusPagamento = 'pago'; p.__proto__x = 1; p.periodos.mensal.desconto = 99; p.recursos.x = undefined;
  const r = validarPlano({ ...p, recursos: Object.fromEntries(Object.entries(p.recursos).filter(([k]) => k !== 'x')) }); assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(r.plano).sort(), ['ativo', 'descricao', 'destaque', 'id', 'nome', 'ordem', 'periodos', 'recursos']); assert.deepEqual(Object.keys(r.plano.periodos.mensal).sort(), ['checkoutUrl', 'ofertaId', 'precoCentavos', 'upgradeDe']);
});
teste('ADMIN: configuração validada (chave de lançamento booleana, carência 0–30 dias, URL https); salvar registra auditoria', async () => {
  assert.equal(validarConfig(CONFIG_PADRAO).ok, true);
  for (const alt of [{ exigirAssinatura: 'sim' }, { diasCarencia: -1 }, { diasCarencia: 31 }, { diasCarencia: 1.5 }, { toleranciaRenovacaoHoras: 999 }, { checkoutValidadeHoras: 0 }, { urlGerenciarAssinatura: 'http://x' }]) assert.equal(validarConfig({ ...CONFIG_PADRAO, ...alt }).ok, false, JSON.stringify(alt));
  const amb = await novoAmbiente(); const p = plano(); p.periodos.mensal.precoCentavos = 29900;
  await salvarPlano({ repo: amb.repo, adminUid: 'adm', plano: p, agora: AGORA }); assert.equal((await amb.repo.ler('planos', 'avancado')).periodos.mensal.precoCentavos, 29900);
  await salvarConfig({ repo: amb.repo, adminUid: 'adm', config: { ...CONFIG_PADRAO, exigirAssinatura: true }, agora: AGORA }); assert.equal((await amb.repo.ler('config', 'geral')).exigirAssinatura, true);
  const logs = await amb.repo.listarColecao('logsAdmin'); assert.ok(logs.length === 2 && logs.every(l => l.adminUid === 'adm'));
  await assert.rejects(() => salvarPlano({ repo: amb.repo, adminUid: 'adm', plano: { ...p, id: 'X!' }, agora: AGORA }), /dados_invalidos/);
});
teste('PREÇO configurável: mudar o preço no painel muda o que é exibido/esperado, sem tocar no código', async () => {
  const amb = await novoAmbiente(); const p = plano(); p.periodos.mensal.precoCentavos = 29900; p.periodos.anual = { precoCentavos: 299000, ofertaId: 'OFERTA_AVANCADO_ANUAL', checkoutUrl: 'https://pay.cakto.com.br/OFERTA_AVANCADO_ANUAL' };
  await salvarPlano({ repo: amb.repo, adminUid: 'adm', plano: { ...p, periodos: { ...p.periodos, mensal: { ...p.periodos.mensal, ofertaId: 'OFERTA_AVANCADO', checkoutUrl: 'https://pay.cakto.com.br/OFERTA_AVANCADO' } } }, agora: AGORA });
  const c = await checkout(amb, 'u2', 'avancado'); await enviar(amb, 'purchase_approved', pedido({ callback: c.token, oferta: 'OFERTA_AVANCADO', amount: 299, preco: 299, email: 'b@x.com', sub: 'sub-z', id: 'ped-z' }));
  assert.ok(!(await amb.repo.listarColecao('alertasAdmin')).some(a => a.tipo === 'valor_divergente'), 'preço novo é o esperado');
  const ca = await (await import('../src/core/checkout.js')).criarCheckout({ repo: amb.repo, uid: 'u3', planoId: 'avancado', periodo: 'anual', agora: AGORA }); assert.ok(ca.url.includes('OFERTA_AVANCADO_ANUAL'));
});

// ---------- guarda do servidor ----------
import { exigirRecurso } from '../src/core/guarda.js';
teste('GUARDA DO SERVIDOR: Inicial pode "clientes" mas NÃO "equipe"; sem assinatura, vencido, reembolsado e sem login são barrados', async () => {
  const amb = await novoAmbiente(); await ativo(amb); const g = (uid, recurso, agora = AGORA) => exigirRecurso({ repo: amb.repo, uid, recurso, agora });
  assert.ok((await g('u1', 'clientes')).liberado);
  await assert.rejects(() => g('u1', 'equipe'), (e) => e.codigo === 'permission-denied' && e.message === 'recurso_nao_incluido_no_plano');
  await assert.rejects(() => g('u1', 'recurso_que_nao_existe'), (e) => e.codigo === 'permission-denied');
  await assert.rejects(() => g('outro-usuario', 'clientes'), (e) => e.motivo === 'sem_assinatura');
  await assert.rejects(() => g(null, 'clientes'), (e) => e.codigo === 'unauthenticated');
  await assert.rejects(() => g('u1', 'clientes', t(60 * DIA)), (e) => e.motivo === 'periodo_vencido');
  await enviar(amb, 'refund', pedido(), { agora: t(DIA) }); await assert.rejects(() => g('u1', 'clientes', t(DIA + 1)), (e) => e.motivo === 'encerrada');
});
teste('GUARDA: com o Avançado, "equipe" passa; com a chave de lançamento desligada tudo passa; sem a config o servidor BLOQUEIA', async () => {
  const amb = await novoAmbiente(); const c = await checkout(amb, 'u1', 'avancado'); await enviar(amb, 'purchase_approved', pedido({ callback: c.token, oferta: 'OFERTA_AVANCADO', amount: 175 }));
  assert.ok((await exigirRecurso({ repo: amb.repo, uid: 'u1', recurso: 'equipe', agora: AGORA })).liberado);
  const aberto = await novoAmbiente({ exigir: false }); assert.ok((await exigirRecurso({ repo: aberto.repo, uid: 'qualquer', recurso: 'equipe', agora: AGORA })).liberado);
  const semCfg = await novoAmbiente(); semCfg.repo._dados.get('config').clear(); await assert.rejects(() => exigirRecurso({ repo: semCfg.repo, uid: 'u1', recurso: 'clientes', agora: AGORA }), (e) => e.motivo === 'config_indisponivel');
});
