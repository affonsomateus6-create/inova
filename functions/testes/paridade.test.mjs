// PARIDADE: a regra de acesso do APP (src/App.jsx) tem que dar o MESMO resultado que a do SERVIDOR (core/acesso.js).
// Extrai a função do próprio App.jsx (não uma cópia mantida à mão) e compara numa grade de situações.
import { teste, assert, AGORA, t, DIA } from './ajuda.mjs';
import { readFileSync } from 'node:fs';
import { calcularAcesso } from '../src/core/acesso.js';
import { RECURSOS, IDS_RECURSOS, PLANOS_PADRAO, CONFIG_PADRAO } from '../src/core/catalogo.js';

const app = readFileSync(new URL('../../src/App.jsx', import.meta.url), 'utf8');
const ini = app.indexOf('// PLANOS-LOGIC-BEGIN'), fim = app.indexOf('// PLANOS-LOGIC-END');
assert.ok(ini > 0 && fim > ini, 'marcadores da lógica de planos não encontrados em App.jsx');
const A = new Function('T', app.slice(ini, fim) + '\nreturn { calcularAcessoPlano, temRecursoPlano, IDS_RECURSOS_APP, RECURSOS_APP, ABA_RECURSO };')((x) => x);

teste('PARIDADE: os recursos do app e do servidor são a MESMA lista (ids e grupos), e cada aba aponta para um recurso que existe', () => {
  assert.deepEqual(A.IDS_RECURSOS_APP, IDS_RECURSOS); assert.deepEqual(A.RECURSOS_APP.map(r => [r.id, r.grupo]), RECURSOS.map(r => [r.id, r.grupo]));
  for (const rec of Object.values(A.ABA_RECURSO)) assert.ok(IDS_RECURSOS.includes(rec), rec);
});
teste('PARIDADE: app e servidor decidem IGUAL em toda a grade (status × prazo × plano × configuração)', () => {
  const planos = JSON.parse(JSON.stringify(PLANOS_PADRAO)); let n = 0;
  const statuses = ['ativa', 'em_atraso', 'cancelada', 'pausada', 'encerrada', 'pendente', 'sem_assinatura', 'xyz'];
  const ates = [-10 * DIA, -4 * DIA, -2 * DIA, -30 * 3600e3, -2 * 3600e3, 3600e3, 5 * DIA, null];
  const configs = [{ ...CONFIG_PADRAO, exigirAssinatura: true }, { ...CONFIG_PADRAO, exigirAssinatura: false }, null, { ...CONFIG_PADRAO, exigirAssinatura: true, diasCarencia: 0, toleranciaRenovacaoHoras: 0 }, { ...CONFIG_PADRAO, exigirAssinatura: true, diasCarencia: 10, toleranciaRenovacaoHoras: 72 }, {}];
  for (const config of configs) for (const planoId of ['inicial', 'avancado', 'fantasma', null]) for (const status of statuses) for (const ate of ates) for (const pago of ['pago', 'recusado', null]) {
    const assinatura = { planoId, status, statusPagamento: pago, acessoAte: ate === null ? null : t(ate) };
    const a = calcularAcesso({ assinatura, planos, config, agora: AGORA }), b = A.calcularAcessoPlano({ assinatura, planos, config, agora: AGORA });
    assert.deepEqual({ ...b, plano: b.plano && b.plano.id }, { ...a, plano: a.plano && a.plano.id }, JSON.stringify({ config, assinatura })); n++;
    for (const id of IDS_RECURSOS) assert.equal(A.temRecursoPlano(b, id), (a.liberado && a.recursos[id] === true), id);
  }
  for (const config of configs) { const a = calcularAcesso({ assinatura: null, planos, config, agora: AGORA }), b = A.calcularAcessoPlano({ assinatura: null, planos, config, agora: AGORA }); assert.deepEqual({ ...b, plano: null }, { ...a, plano: null }); n++; }
  assert.ok(n > 4000, `só ${n} casos`);
});

// ---- PLANOS DE VITRINE (o que o app mostra no modo local) = planos padrão do servidor ----
const iniV = app.indexOf('// PLANOS-PADRAO-BEGIN'), fimV = app.indexOf('// PLANOS-PADRAO-END');
assert.ok(iniV > 0 && fimV > iniV, 'marcadores dos planos de vitrine não encontrados em App.jsx');
const V = new Function('T', 'RECURSOS_APP', app.slice(iniV, fimV) + '\nreturn { planosPadraoApp, explicacaoRecurso };')((x) => x, A.RECURSOS_APP);
teste('PLANOS: valores e conteúdo do app (vitrine) = servidor; Inicial R$ 89,90 só com estoque e faturamento de clientes; Avançado R$ 175,00 com TUDO', () => {
  const vit = V.planosPadraoApp(); assert.deepEqual(vit.map(p => p.id), ['inicial', 'avancado']);
  for (const p of vit) { const s = PLANOS_PADRAO[p.id]; assert.deepEqual([p.nome, p.ordem, p.destaque, p.descricao, p.periodos.mensal.precoCentavos], [s.nome, s.ordem, s.destaque, s.descricao, s.periodos.mensal.precoCentavos], p.id); assert.deepEqual(p.recursos, s.recursos, 'recursos de ' + p.id); }
  assert.equal(PLANOS_PADRAO.inicial.periodos.mensal.precoCentavos, 8990); assert.equal(PLANOS_PADRAO.avancado.periodos.mensal.precoCentavos, 17500);
  const inclui = (id) => Object.entries(PLANOS_PADRAO[id].recursos).filter(([, v]) => v).map(([k]) => k);
  assert.deepEqual(inclui('inicial').sort(), ['clientes', 'cobranca', 'dashboard', 'produtos'], 'Inicial: só estoque (Produtos) e faturamento de clientes (Início, Clientes, Cobranças); o robô de cobrança é do Avançado');
  for (const fora of ['financeiro', 'investimentos', 'contas', 'fornecedores', 'equipe', 'cofre', 'simulador', 'cartao_tap', 'etiquetas', 'exportar_dados', 'protecao_senha', 'acesso_funcionarios']) assert.equal(PLANOS_PADRAO.inicial.recursos[fora], false, 'Inicial não inclui ' + fora);
  assert.deepEqual(inclui('avancado').sort(), [...IDS_RECURSOS].sort(), 'Avançado inclui TODOS os recursos'); assert.ok(Object.values(PLANOS_PADRAO.avancado.recursos).every(Boolean));
});
teste('PLANOS: Inicial e Avançado mensais têm link da Cakto; todo recurso tem explicação; a função de melhor preço da IA não existe mais', () => {
  for (const p of Object.values(PLANOS_PADRAO)) for (const [per, d] of Object.entries(p.periodos)) assert.deepEqual([d.ofertaId, d.checkoutUrl], per === 'mensal' ? (p.id === 'avancado' ? ['39gcapd', 'https://pay.cakto.com.br/39gcapd'] : ['wizg3pv_1323520', 'https://pay.cakto.com.br/wizg3pv_1323520']) : ['', ''], p.id);
  for (const id of IDS_RECURSOS) assert.ok(V.explicacaoRecurso(id).length > 15, 'sem explicação: ' + id);
  assert.ok(!IDS_RECURSOS.includes('ia_compras') && !A.IDS_RECURSOS_APP.includes('ia_compras') && !Object.keys(A.ABA_RECURSO).includes('ia'), 'IA removida do catálogo e das abas'); assert.ok(!/IaModule|NOVIX_IA|iaCompras/.test(app), 'sobrou código da IA no app');
});
