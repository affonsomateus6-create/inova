// Cliente do envio DIRETO pelo WhatsApp Business: fala com a Edge Function "whatsapp-enviar" do Supabase.
// O token do WhatsApp só trafega no momento de conectar (do app para a função, por HTTPS) e nunca volta: o servidor devolve só
// número, nome verificado e modelo. Sem conta Supabase configurada, o recurso fica indisponível e o botão de abrir o WhatsApp continua valendo.
import { supabase, supabaseConfigurado } from './supabase.js';

export const whatsappDiretoDisponivel = () => !!(supabase && supabaseConfigurado && supabase.functions);
async function chamar(corpo) {
  if (!whatsappDiretoDisponivel()) return { ok: false, erro: 'indisponivel' };
  try {
    const { data, error } = await supabase.functions.invoke('whatsapp-enviar', { body: corpo });
    if (error) return { ok: false, erro: 'rede' };
    return data && typeof data === 'object' ? data : { ok: false, erro: 'rede' };
  } catch (e) { return { ok: false, erro: 'rede' }; }
}
export const statusWhatsapp = () => chamar({ acao: 'status' });
export const conectarWhatsapp = ({ phoneNumberId, token, modelo, idioma }) => chamar({ acao: 'salvar', phoneNumberId, token, modelo, idioma });
export const desconectarWhatsapp = () => chamar({ acao: 'remover' });
export const enviarOrcamentoWhatsapp = (d) => chamar({ acao: 'enviar', ...d });
export function bytesParaBase64(bytes) { let s = ''; const bloco = 0x8000; for (let i = 0; i < bytes.length; i += bloco) s += String.fromCharCode.apply(null, bytes.subarray(i, i + bloco)); return btoa(s); }
