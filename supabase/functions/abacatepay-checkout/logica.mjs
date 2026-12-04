// Checkout da assinatura (lógica pura, testável): o app pede { plano, ciclo }; o BANCO (RPC inova_iniciar_checkout, conferindo o login) gera o token e
// diz qual produto do AbacatePay vende aquele plano+ciclo; aqui o servidor cria o cliente + o checkout de assinatura e devolve o link de pagamento.
// NADA aqui libera acesso: quem libera é o webhook autenticado (abacatepay-webhook) quando o pagamento é confirmado.
import { ID_PRODUTO_OK } from './abacate.mjs';

export const erroDe = (m) => {
  m = String(m || '');
  if (/checkout_nao_configurado/.test(m)) return 'checkout_nao_configurado';
  if (/muitas_tentativas/.test(m)) return 'muitas_tentativas';
  if (/plano_invalido/.test(m)) return 'plano_invalido';
  if (/nao_autenticado/.test(m)) return 'login';
  return 'interno';
};
const hostOk = (u) => { try { const x = new URL(String(u)); return x.protocol === 'https:' && /(^|\.)abacatepay\.com$/i.test(x.hostname); } catch { return false; } };

export async function iniciarCheckoutAbacate({ info, api, siteUrl, metodos = ['CARD'], salvar }) {
  if (!api || !api.configurada) return { ok: false, erro: 'checkout_nao_configurado' };
  if (!info || !ID_PRODUTO_OK.test(String(info.produto || ''))) return { ok: false, erro: 'checkout_nao_configurado' };
  if (!info.email) return { ok: false, erro: 'sem_email' };
  const cli = await api.criarCliente({ email: info.email, nome: info.nome, telefone: info.telefone });
  const clienteId = cli.ok && cli.data && cli.data.id;
  if (!clienteId) return { ok: false, erro: 'gateway' };
  const site = String(siteUrl || '').replace(/\/+$/, '');
  const sub = await api.criarAssinatura({
    produto: info.produto, clienteId, externalId: info.token, metodos,
    completionUrl: site ? `${site}/?assinatura=retorno` : undefined, returnUrl: site ? `${site}/?assinatura=voltar` : undefined,
    metadata: { token: info.token, plano: info.plano, ciclo: info.ciclo },
  });
  const url = sub.ok && sub.data && sub.data.url;
  if (!url || !hostOk(url)) return { ok: false, erro: 'gateway' };
  try { await salvar({ token: info.token, checkoutId: sub.data.id || null, clienteId }); } catch { /* sem isso o webhook ainda acha o cliente pelo token (externalId) ou pelo e-mail */ }
  return { ok: true, url, plano: info.plano, ciclo: info.ciclo || 'mensal', nome_plano: info.nome_plano, valor_centavos: info.valor_centavos };
}
