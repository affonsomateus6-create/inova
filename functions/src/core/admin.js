// ADMINISTRAÇÃO: validação de planos/configuração e consultas. Quem chama (index.js) JÁ conferiu que o token
// tem o selo admin; aqui validamos os DADOS, porque o formulário do app também pode ser adulterado.
import { IDS_RECURSOS } from './catalogo.js';
import { PERIODOS } from './util.js';

const urlHttps = (s) => { try { return new URL(s).protocol === 'https:' && s.length <= 500; } catch { return false; } };
const inteiro = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;

export function validarPlano(p, outrosPlanos = []) {
  const erros = [];
  if (!p || typeof p !== 'object') return { ok: false, erros: ['plano_invalido'] };
  if (!/^[a-z0-9_]{2,30}$/.test(String(p.id || ''))) erros.push('id_invalido');
  if (typeof p.nome !== 'string' || !p.nome.trim() || p.nome.length > 40) erros.push('nome_invalido');
  if (!inteiro(p.ordem, 1, 99)) erros.push('ordem_invalida');
  if (typeof p.ativo !== 'boolean') erros.push('ativo_invalido');
  if (p.descricao !== undefined && (typeof p.descricao !== 'string' || p.descricao.length > 200)) erros.push('descricao_invalida');
  const periodos = {};
  if (!p.periodos || typeof p.periodos !== 'object' || !Object.keys(p.periodos).length) erros.push('periodos_obrigatorios');
  for (const [per, d] of Object.entries(p.periodos || {})) {
    if (!PERIODOS.includes(per)) { erros.push(`periodo_desconhecido:${per}`); continue; }
    if (!d || !inteiro(d.precoCentavos, 0, 10_000_000)) { erros.push(`preco_invalido:${per}`); continue; }
    if (d.ofertaId !== undefined && !/^[A-Za-z0-9_-]{0,64}$/.test(String(d.ofertaId))) erros.push(`oferta_invalida:${per}`);
    if (d.checkoutUrl && !urlHttps(d.checkoutUrl)) erros.push(`checkout_url_invalida:${per}`);
    const upg = {};
    for (const [de, u] of Object.entries(d.upgradeDe || {})) {
      if (!/^[a-z0-9_]{2,30}$/.test(de) || !u || !inteiro(u.precoCentavos, 0, 10_000_000) || !/^[A-Za-z0-9_-]{0,64}$/.test(String(u.ofertaId || '')) || (u.checkoutUrl && !urlHttps(u.checkoutUrl))) { erros.push(`upgrade_invalido:${per}:${de}`); continue; }
      upg[de] = { ofertaId: String(u.ofertaId || ''), checkoutUrl: String(u.checkoutUrl || ''), precoCentavos: u.precoCentavos };
    }
    periodos[per] = { precoCentavos: d.precoCentavos, ofertaId: String(d.ofertaId || ''), checkoutUrl: String(d.checkoutUrl || ''), upgradeDe: upg };
  }
  const recursos = {};
  for (const [k, v] of Object.entries(p.recursos || {})) { if (!IDS_RECURSOS.includes(k) || typeof v !== 'boolean') erros.push(`recurso_invalido:${k}`); else recursos[k] = v; }
  for (const id of IDS_RECURSOS) if (!(id in recursos)) recursos[id] = false;
  // Uma oferta só pode pertencer a UM plano/período: senão não dá para saber o que foi comprado.
  const usadas = new Map();
  for (const o of outrosPlanos) if (o.id !== p.id) for (const [per, d] of Object.entries(o.periodos || {})) { if (d.ofertaId) usadas.set(d.ofertaId, `${o.id}/${per}`); for (const u of Object.values(d.upgradeDe || {})) if (u.ofertaId) usadas.set(u.ofertaId, `${o.id}/${per}`); }
  for (const [per, d] of Object.entries(periodos)) for (const oid of [d.ofertaId, ...Object.values(d.upgradeDe).map(u => u.ofertaId)]) if (oid && usadas.has(oid)) erros.push(`oferta_repetida:${oid}`);
  const todas = Object.values(periodos).flatMap(d => [d.ofertaId, ...Object.values(d.upgradeDe).map(u => u.ofertaId)]).filter(Boolean);
  if (new Set(todas).size !== todas.length) erros.push('oferta_repetida_no_plano');
  if (erros.length) return { ok: false, erros };
  return { ok: true, plano: { id: p.id, nome: p.nome.trim(), ordem: p.ordem, ativo: p.ativo, destaque: p.destaque === true, descricao: String(p.descricao || ''), periodos, recursos } };
}

export function validarConfig(c) {
  const erros = [];
  if (!c || typeof c !== 'object') return { ok: false, erros: ['config_invalida'] };
  if (typeof c.exigirAssinatura !== 'boolean') erros.push('exigirAssinatura_invalido');
  if (!inteiro(c.diasCarencia, 0, 30)) erros.push('diasCarencia_invalido');
  if (!inteiro(c.toleranciaRenovacaoHoras, 0, 168)) erros.push('toleranciaRenovacaoHoras_invalida');
  if (!inteiro(c.checkoutValidadeHoras, 1, 720)) erros.push('checkoutValidadeHoras_invalida');
  if (c.urlGerenciarAssinatura && !urlHttps(c.urlGerenciarAssinatura)) erros.push('urlGerenciarAssinatura_invalida');
  if (erros.length) return { ok: false, erros };
  return { ok: true, config: { exigirAssinatura: c.exigirAssinatura, diasCarencia: c.diasCarencia, toleranciaRenovacaoHoras: c.toleranciaRenovacaoHoras, provedor: 'cakto', urlGerenciarAssinatura: String(c.urlGerenciarAssinatura || ''), checkoutValidadeHoras: c.checkoutValidadeHoras } };
}

export async function salvarPlano({ repo, adminUid, plano, agora }) {
  const lista = await repo.listarPlanos();
  const v = validarPlano(plano, lista);
  if (!v.ok) throw Object.assign(new Error('dados_invalidos'), { codigo: 'dados_invalidos', erros: v.erros });
  await repo.transacao(async (tx) => {
    tx.gravar('planos', v.plano.id, { ...v.plano, atualizadoEm: agora });
    tx.criar('logsAdmin', `plano_${v.plano.id}_${Date.parse(agora)}`, { acao: 'salvar_plano', adminUid, planoId: v.plano.id, em: agora });
  });
  return v.plano;
}
export async function salvarConfig({ repo, adminUid, config, agora }) {
  const v = validarConfig(config);
  if (!v.ok) throw Object.assign(new Error('dados_invalidos'), { codigo: 'dados_invalidos', erros: v.erros });
  await repo.transacao(async (tx) => {
    tx.gravar('config', 'geral', { ...v.config, atualizadoEm: agora });
    tx.criar('logsAdmin', `config_${Date.parse(agora)}`, { acao: 'salvar_config', adminUid, exigirAssinatura: v.config.exigirAssinatura, em: agora });
  });
  return v.config;
}

// Compra que chegou sem identificar o cliente (ex.: pagou com outro e-mail): o administrador escolhe o usuário e o
// MESMO evento é aplicado agora, com a mesma regra de sempre (idempotente: vincular duas vezes não duplica).
import { aplicarEvento, executarEfeitos } from './webhook.js';
import { CONFIG_PADRAO } from './catalogo.js';
export async function vincularPendente({ repo, caktoApi, adminUid, chave, uid, agora }) {
  const v = await repo.ler('vinculosPendentes', chave);
  if (!v) throw Object.assign(new Error('vinculo_inexistente'), { codigo: 'vinculo_inexistente' });
  if (v.status !== 'aberto') throw Object.assign(new Error('vinculo_ja_resolvido'), { codigo: 'vinculo_ja_resolvido' });
  const planos = Object.fromEntries((await repo.listarPlanos()).map(p => [p.id, p]));
  const config = { ...CONFIG_PADRAO, ...((await repo.lerConfig()) || {}) };
  const r = await aplicarEvento({ repo, ev: { ...v.ev, callback: null }, uid, planos, config, agora, chaveRegistro: `${chave}__vinculo`, origem: 'admin' });
  await repo.transacao(async (tx) => {
    tx.gravar('vinculosPendentes', chave, { ...v, status: 'resolvido', uid, resolvidoPor: adminUid, resolvidoEm: agora });
    tx.gravar('alertasAdmin', `vinc_${chave}`.slice(0, 200), { tipo: 'vinculo_pendente', chave, status: 'resolvido', resolvidoPor: adminUid, resolvidoEm: agora });
    tx.criar('logsAdmin', `vinc_${chave}_${Date.parse(agora)}`.slice(0, 200), { acao: 'vincular_pendente', adminUid, chave, uid, em: agora });
  });
  if (r.efeitos && r.efeitos.length && caktoApi) await executarEfeitos({ repo, caktoApi, uid, efeitos: r.efeitos, agora });
  return { resultado: r.resultado, motivo: r.motivo };
}
