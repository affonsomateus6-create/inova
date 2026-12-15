// LOJA ONLINE — avisos ao dono (pedido novo, pagamento confirmado, pedido cancelado): som e aviso do aparelho.
// Funciona com o app ABERTO (o app confere a loja a cada minuto). Aviso com o app FECHADO (push de verdade) exige um serviço de notificações do celular, que não está ligado.
const CHAVE_SOM = 'inova-loja-som';
const ler = () => { try { return localStorage.getItem(CHAVE_SOM); } catch (e) { return null; } };
export const somLigado = () => ler() !== 'off';   // ligado por padrão
export const definirSom = (ligado) => { try { localStorage.setItem(CHAVE_SOM, ligado ? 'on' : 'off'); } catch (e) { /* sem armazenamento */ } };
let ctx = null;
// Dois tons curtos. Navegadores só liberam áudio depois de um toque do usuário no app: se ainda não liberou, não toca (e não dá erro).
export function tocarAviso() {
  if (!somLigado()) return false;
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
    ctx = ctx || new AC(); if (ctx.state === 'suspended') ctx.resume();
    const t0 = ctx.currentTime;
    [[880, 0], [1175, 0.16]].forEach(([f, d]) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t0 + d); g.gain.exponentialRampToValueAtTime(0.25, t0 + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.22); o.connect(g); g.connect(ctx.destination); o.start(t0 + d); o.stop(t0 + d + 0.25); });
    return true;
  } catch (e) { return false; }
}
export const avisoDoAparelho = () => (typeof Notification === 'undefined' ? 'indisponivel' : Notification.permission);   // 'granted' | 'denied' | 'default' | 'indisponivel'
export async function pedirAvisoDoAparelho() { try { if (typeof Notification === 'undefined') return 'indisponivel'; return await Notification.requestPermission(); } catch (e) { return avisoDoAparelho(); } }
export function avisar(titulo, corpo) {
  tocarAviso();
  try { if (typeof Notification !== 'undefined' && Notification.permission === 'granted') new Notification(titulo, { body: corpo, tag: 'inova-loja' }); } catch (e) { /* alguns aparelhos só aceitam aviso por service worker */ }
}
