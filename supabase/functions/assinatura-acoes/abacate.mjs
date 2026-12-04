// Cliente mínimo da API v2 da AbacatePay (https://api.abacatepay.com/v2). Só roda DENTRO das Edge Functions: a chave secreta
// (ABACATEPAY_API_KEY) existe apenas nos Secrets do Supabase e nunca chega ao app. Toda resposta segue { data, error, success }.
export const BASE_ABACATE = 'https://api.abacatepay.com/v2';
export const CICLO_PRODUTO = { mensal: 'MONTHLY', semestral: 'SEMIANNUALLY', anual: 'ANNUALLY' };
export const ID_PRODUTO_OK = /^[A-Za-z0-9_-]{4,80}$/;

export function criarApiAbacate({ chaveApi, fetchImpl = globalThis.fetch, base = BASE_ABACATE, timeoutMs = 20000 }) {
  async function chamar(metodo, caminho, corpo) {
    if (!chaveApi) throw Object.assign(new Error('abacatepay_sem_chave'), { semChave: true });
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const t = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
    try {
      const r = await fetchImpl(`${base}${caminho}`, { method: metodo, headers: { Authorization: `Bearer ${chaveApi}`, ...(corpo ? { 'Content-Type': 'application/json' } : {}) }, ...(corpo ? { body: JSON.stringify(corpo) } : {}), ...(ctl ? { signal: ctl.signal } : {}) });
      let j = null; try { j = await r.json(); } catch { j = null; }
      const erro = j && typeof j.error === 'string' && j.error ? j.error : null;
      return { ok: r.ok && !erro && !(j && j.success === false), status: r.status, data: j ? j.data ?? null : null, erro: erro || (r.ok ? null : `http_${r.status}`) };
    } finally { if (t) clearTimeout(t); }
  }
  const limpo = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  return {
    configurada: !!chaveApi,
    // Se o cliente já existe (mesmo e-mail), a AbacatePay devolve o cadastro existente atualizado.
    async criarCliente({ email, nome, telefone }) {
      let r = await chamar('POST', '/customers/create', limpo({ email, name: nome, cellphone: telefone }));
      if (!r.ok && (nome || telefone)) r = await chamar('POST', '/customers/create', { email });   // nome/telefone fora do formato: tenta só com o e-mail
      return r;
    },
    // Cria o checkout da assinatura (bill_...). A assinatura (subs_...) só passa a existir depois que a pessoa paga na url.
    criarAssinatura({ produto, clienteId, externalId, completionUrl, returnUrl, metodos, metadata }) {
      return chamar('POST', '/subscriptions/create', limpo({ items: [{ id: produto, quantity: 1 }], customerId: clienteId, externalId, completionUrl, returnUrl, methods: metodos, metadata }));
    },
    cancelarAssinatura: (id) => chamar('POST', '/subscriptions/cancel', { id }),
    buscarProduto: (externalId) => chamar('GET', `/products/get?externalId=${encodeURIComponent(externalId)}`),
    criarProduto: (p) => chamar('POST', '/products/create', limpo({ externalId: p.externalId, name: p.nome, price: p.precoCentavos, currency: 'BRL', cycle: p.ciclo, description: p.descricao })),
  };
}
