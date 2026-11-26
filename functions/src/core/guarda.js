// GUARDA DO SERVIDOR: qualquer função/endpoint que seja recurso de um plano chama exigirRecurso() ANTES de agir.
// É o bloqueio real (esconder botão no app não é segurança).
import { calcularAcesso, temRecurso } from './acesso.js';
import { CONFIG_PADRAO } from './catalogo.js';
export async function exigirRecurso({ repo, uid, recurso, agora = new Date().toISOString() }) {
  if (!uid) throw Object.assign(new Error('nao_autenticado'), { codigo: 'unauthenticated' });
  const [assinatura, planos, config] = await Promise.all([repo.ler('assinaturas', uid), repo.listarPlanos(), repo.lerConfig()]);
  const acesso = calcularAcesso({ assinatura, planos: Object.fromEntries(planos.map(p => [p.id, p])), config: config ? { ...CONFIG_PADRAO, ...config } : null, agora });
  if (!temRecurso(acesso, recurso)) throw Object.assign(new Error(acesso.liberado ? 'recurso_nao_incluido_no_plano' : acesso.motivo), { codigo: 'permission-denied', motivo: acesso.motivo, recurso });
  return acesso;
}
