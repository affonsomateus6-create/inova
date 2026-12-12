// Lógica pura da função "enviar-email" (sem Deno nem Supabase): recebe o que precisa por parâmetro, então dá para testar de verdade.
import { MODELOS } from './modelos.mjs';

export const PADROES = { appUrl: 'https://inova-blue.vercel.app', suporteUrl: 'https://wa.me/message/OFLDKCSMLLBBN1', remetente: 'INOVA <nao-responda@inova.com.br>' };
const TIPOS_DO_APP = new Set(['boas_vindas']); // só e-mails para a PRÓPRIA pessoa logada; nada de destinatário vindo do app

export const JANELA_BOAS_VINDAS_MS = 3 * 24 * 3600 * 1000; // só conta criada nos últimos 3 dias recebe boas-vindas (quem já usa o app não recebe)

export async function tratar(pedido, { usuario, env, fetch, db, agora = Date.now() }) {
  const tipo = pedido && typeof pedido.tipo === 'string' ? pedido.tipo : '';
  if (!TIPOS_DO_APP.has(tipo) || !MODELOS[tipo]) return { ok: false, erro: 'tipo' };
  if (!usuario || !usuario.id || !usuario.email) return { ok: false, erro: 'login' };
  if (tipo === 'boas_vindas' && usuario.criadoEm && agora - Date.parse(usuario.criadoEm) > JANELA_BOAS_VINDAS_MS) return { ok: true, antigo: true };
  if (!env.RESEND_API_KEY) return { ok: false, erro: 'sem_chave' };
  if (await db.jaEnviou(usuario.id, tipo)) return { ok: true, repetido: true };

  const modelo = MODELOS[tipo]({ nome: usuario.nome, appUrl: env.APP_URL || PADROES.appUrl, suporteUrl: env.SUPORTE_URL || PADROES.suporteUrl });
  let resp;
  try {
    resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json', 'Idempotency-Key': `${tipo}-${usuario.id}` },
      body: JSON.stringify({ from: env.EMAIL_REMETENTE || PADROES.remetente, to: [usuario.email], subject: modelo.assunto, html: modelo.html, text: modelo.texto, tags: [{ name: 'tipo', value: tipo }] }),
    });
  } catch (_e) { return { ok: false, erro: 'rede' }; }
  let corpo = null; try { corpo = await resp.json(); } catch (_e) { /* sem corpo */ }
  if (!resp.ok) {
    const msg = String((corpo && (corpo.message || corpo.name)) || '').toLowerCase();
    return { ok: false, erro: resp.status === 403 || /domain|verif/.test(msg) ? 'dominio' : resp.status === 429 ? 'limite' : 'resend' };
  }
  await db.registrar(usuario.id, tipo, corpo && corpo.id ? String(corpo.id) : null);
  return { ok: true };
}
