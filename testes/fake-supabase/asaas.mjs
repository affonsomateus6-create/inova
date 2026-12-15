// ASAAS SIMULADO + BANCO EM MEMÓRIA (só para testes). O Asaas simulado confere o que o de verdade confere (chave, campos obrigatórios, CPF/CNPJ) e mantém cobranças,
// clientes e webhooks; os testes "pagam" e "estornam" por aqui e montam o corpo do webhook exatamente como o Asaas manda (id do evento, event, payment{...}).
// O banco em memória imita as funções SQL da migração 0033 (as de verdade são testadas à parte no Postgres).
import { documentoValido } from '../../supabase/functions/loja-asaas/logica.mjs';

export function criarAsaasSimulado({ chaves = { 'chave-valida-producao-0000001': 'producao', 'chave-valida-sandbox-00000002': 'sandbox' }, agoraMs = () => Date.now() } = {}) {
  const S = { clientes: new Map(), cobrancas: new Map(), webhooks: new Map(), chamadas: [], fora: false, falhaPagamento: null, n: 0 };
  const id = (p) => `${p}_${String(++S.n).padStart(6, '0')}`;
  async function asaas(cx, metodo, caminho, corpo) {
    S.chamadas.push({ metodo, caminho, chave: cx && cx.chave, corpo: corpo === undefined ? undefined : JSON.parse(JSON.stringify(corpo)) });
    if (S.fora) return { status: 0, json: null };
    if (!cx || chaves[cx.chave] !== cx.ambiente) return { status: 401, json: { errors: [{ code: 'invalid_access_token', description: 'A chave de API informada é inválida.' }] } };
    const [rota, q] = caminho.split('?');
    const erro = (status, d) => ({ status, json: { errors: [{ code: 'invalid_action', description: d }] } });
    if (metodo === 'GET' && rota === '/customers') return { status: 200, json: { object: 'list', data: [...S.clientes.values()].slice(0, 1), totalCount: S.clientes.size } };
    if (metodo === 'POST' && rota === '/customers') {
      if (!corpo || !String(corpo.name || '').trim()) return erro(400, 'O campo name é obrigatório.');
      if (!documentoValido(corpo.cpfCnpj)) return erro(400, 'O CPF/CNPJ informado é inválido.');
      const c = { object: 'customer', id: id('cus'), name: corpo.name, cpfCnpj: corpo.cpfCnpj, mobilePhone: corpo.mobilePhone }; S.clientes.set(c.id, c); return { status: 200, json: c };
    }
    if (metodo === 'POST' && rota === '/payments') {
      if (S.falhaPagamento) return { status: S.falhaPagamento, json: { errors: [{ description: 'Falha simulada.' }] } };
      if (!corpo || !S.clientes.has(corpo.customer)) return erro(400, 'Customer inválido.');
      if (!['PIX', 'CREDIT_CARD', 'BOLETO', 'UNDEFINED'].includes(corpo.billingType)) return erro(400, 'billingType inválido.');
      if (!(Number(corpo.value) > 0)) return erro(400, 'O valor é inválido.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(corpo.dueDate || ''))) return erro(400, 'dueDate inválido.');
      const p = { object: 'payment', id: id('pay'), customer: corpo.customer, billingType: corpo.billingType, value: corpo.value, status: 'PENDING', externalReference: corpo.externalReference || null, dueDate: corpo.dueDate, description: corpo.description, invoiceUrl: `https://sandbox.asaas.com/i/${S.n}` };
      S.cobrancas.set(p.id, p); return { status: 200, json: p };
    }
    let m = rota.match(/^\/payments\/([\w-]+)(\/pixQrCode)?$/);
    if (m) {
      const p = S.cobrancas.get(m[1]); if (!p) return erro(404, 'Cobrança não encontrada.');
      if (metodo === 'GET' && m[2]) { if (p.billingType !== 'PIX') return erro(400, 'Não é Pix.'); return { status: 200, json: { encodedImage: 'iVBORw0KGgo=', payload: `00020126580014br.gov.bcb.pix0136${p.id}5204000053039865406${Number(p.value).toFixed(2)}5802BR`, expirationDate: new Date(agoraMs() + 86400e3).toISOString() } }; }
      if (metodo === 'GET') return { status: 200, json: p };
      if (metodo === 'DELETE') { S.cobrancas.delete(m[1]); return { status: 200, json: { deleted: true, id: m[1] } }; }
    }
    if (metodo === 'POST' && rota === '/webhooks') {
      if (!corpo || !corpo.url || !/^https:\/\//.test(corpo.url)) return erro(400, 'A URL do webhook deve usar https.');
      if (typeof corpo.authToken !== 'string' || corpo.authToken.length < 32 || corpo.authToken.length > 255 || /\s/.test(corpo.authToken)) return erro(400, 'O authToken precisa ter de 32 a 255 caracteres, sem espaços.');
      if (!corpo.email) return erro(400, 'email obrigatório.');
      const w = { id: id('whk'), ...corpo }; S.webhooks.set(w.id, w); return { status: 200, json: w };
    }
    m = rota.match(/^\/webhooks\/([\w-]+)$/); if (m && metodo === 'DELETE') { S.webhooks.delete(m[1]); return { status: 200, json: { deleted: true } }; }
    return erro(404, 'Rota desconhecida: ' + metodo + ' ' + rota);
  }
  // ações do "mundo": o cliente pagou / o lojista estornou
  const pagar = (pid, status = 'RECEIVED') => { const p = S.cobrancas.get(pid); p.status = status; return p; };
  const estornar = (pid) => { const p = S.cobrancas.get(pid); p.status = 'REFUNDED'; return p; };
  let ev = 0;
  const corpoWebhook = (evento, pid, extra = {}) => { const p = S.cobrancas.get(pid) || { id: pid, value: 0, status: 'PENDING' }; return { id: extra.eventoId || `evt_${String(++ev).padStart(8, '0')}`, event: evento, dateCreated: '2026-12-15 14:30:00', payment: { object: 'payment', id: p.id, customer: p.customer, value: p.value, status: p.status, externalReference: p.externalReference, billingType: p.billingType, ...(extra.payment || {}) } }; };
  return { asaas, S, pagar, estornar, corpoWebhook };
}

// Banco em memória com a MESMA regra das funções SQL (confirmar só com pagamento e valor certos, repetido não duplica, estorno cancela, etc.).
export function criarDbSimulado({ agoraMs = () => Date.now() } = {}) {
  const D = { pedidos: new Map(), conexoes: new Map(), eventos: new Set(), lojas: new Map(), confirmacoes: 0, estornos: 0 };
  const db = {
    async pedido(id) { const p = D.pedidos.get(id); return p ? JSON.parse(JSON.stringify(p)) : null; },
    async lerConexao(u) { const c = D.conexoes.get(u); return c ? { ...c } : null; },
    async guardarConexao(u, chave, token, ambiente, webhook_id) { D.conexoes.set(u, { chave, token, ambiente, webhook_id }); },
    async removerConexao(u) { const c = D.conexoes.get(u); D.conexoes.delete(u); return c ? c.webhook_id : null; },
    async vincular(id, pagamento, fatura) { const p = D.pedidos.get(id); if (p && !p.asaas_pagamento_id) { p.asaas_pagamento_id = pagamento; p.asaas_fatura_url = fatura; } return p ? p.asaas_pagamento_id : null; },
    async confirmar(id, pagamento, valor) {
      const p = D.pedidos.get(id); if (!p) return { ok: false, erro: 'pedido_inexistente' };
      if (!['pix_online', 'cartao_online'].includes(p.pagamento) || !p.asaas_pagamento_id || p.asaas_pagamento_id !== pagamento) return { ok: false, erro: 'pagamento_divergente' };
      if (valor == null || valor < p.total_centavos) return { ok: false, erro: 'valor_menor' };
      if (p.pagamento_status === 'pago' || p.pagamento_status === 'estornado') return { ok: true, repetido: true };
      p.pagamento_status = 'pago'; p.status = 'pago'; p.pago_em = new Date(agoraMs()).toISOString(); p.expira_em = null; D.confirmacoes++; return { ok: true, status: 'pago' };
    },
    async estornar(id, pagamento) {
      const p = D.pedidos.get(id); if (!p) return { ok: false, erro: 'pedido_inexistente' };
      if (!p.asaas_pagamento_id || p.asaas_pagamento_id !== pagamento) return { ok: false, erro: 'pagamento_divergente' };
      if (p.pagamento_status === 'estornado') return { ok: true, repetido: true };
      p.pagamento_status = 'estornado'; if (!['finalizado', 'cancelado'].includes(p.status)) p.status = 'cancelado'; D.estornos++; return { ok: true };
    },
    async eventoVisto(e) { return D.eventos.has(e); },
    async registrarEvento(e) { D.eventos.add(e); },
    async nomeLoja(u) { return D.lojas.get(u) || ''; },
  };
  const novoPedido = (extra = {}) => {
    const id = extra.id || '11111111-1111-4111-8111-' + String(D.pedidos.size + 1).padStart(12, '0');
    const p = { id, user_id: 'u1', numero: D.pedidos.size + 1, status: 'aguardando_pagamento', pagamento: 'pix_online', pagamento_status: 'pendente', total_centavos: 3200, expira_em: new Date(agoraMs() + 30 * 60e3).toISOString(), asaas_pagamento_id: null, asaas_fatura_url: null, cliente_nome: 'Ana Paula', cliente_telefone: '21988887766', ...extra };
    D.pedidos.set(id, p); return p;
  };
  return { db, D, novoPedido };
}
