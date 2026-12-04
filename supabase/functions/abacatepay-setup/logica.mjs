// Cria (ou reaproveita) no AbacatePay os 9 produtos de assinatura (3 planos x Mensal/Semestral/Anual) com os PREÇOS DO BANCO e grava os IDs nos planos.
// Só o administrador chama. Pode ser repetida sem duplicar: produto que já existe (mesmo externalId "inova-<plano>-<ciclo>") é reaproveitado.
import { CICLO_PRODUTO } from './abacate.mjs';

const NOMES = { inicial: 'Inicial', medio: 'Médio', avancado: 'Avançado' };
const NOME_CICLO = { mensal: 'Mensal', semestral: 'Semestral', anual: 'Anual' };
export const externalIdProduto = (plano, ciclo) => `inova-${plano}-${ciclo}`;

export async function sincronizarProdutos({ api, linhas, salvar }) {
  const saida = [];
  for (const l of linhas) {                                   // l = { plano, ciclo, valor_centavos }
    const externalId = externalIdProduto(l.plano, l.ciclo);
    const item = { plano: l.plano, ciclo: l.ciclo, externalId };
    try {
      let id = null, divergente = false;
      const achado = await api.buscarProduto(externalId);
      const p = achado.ok && achado.data ? (Array.isArray(achado.data) ? achado.data[0] : achado.data) : null;
      if (p && p.id) { id = p.id; item.situacao = 'reaproveitado'; divergente = Number.isInteger(p.price) && p.price !== l.valor_centavos; }
      else {
        const c = await api.criarProduto({ externalId, nome: `INOVA ${NOMES[l.plano] || l.plano} — ${NOME_CICLO[l.ciclo]}`, precoCentavos: l.valor_centavos, ciclo: CICLO_PRODUTO[l.ciclo], descricao: `Assinatura ${NOME_CICLO[l.ciclo].toLowerCase()} do plano ${NOMES[l.plano] || l.plano} do INOVA` });
        if (!c.ok || !c.data || !c.data.id) { item.situacao = 'erro'; item.erro = String(c.erro || 'sem_id').slice(0, 120); saida.push(item); continue; }
        id = c.data.id; item.situacao = 'criado';
      }
      await salvar({ plano: l.plano, ciclo: l.ciclo, produto: id });
      item.produto = id; if (divergente) item.aviso = 'preco_diferente_do_cadastro';
    } catch (e) { item.situacao = 'erro'; item.erro = String((e && e.message) || e).slice(0, 120); }
    saida.push(item);
  }
  return { ok: saida.every((x) => x.situacao !== 'erro'), itens: saida };
}
