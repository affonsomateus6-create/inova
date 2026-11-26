// Arrastar para o lado para trocar de aba (celular). Regras puras + a checagem de "dá para arrastar daqui?".
// O App só liga os eventos de toque a estas funções e anima o conteúdo.
export const LIMITE_TROCA = 70;          // px arrastados para valer a troca
export const LIMITE_FLICK = 36;          // px mínimos de um "peteleco" rápido
export const VELOCIDADE_FLICK = 0.35;    // px/ms
export const INICIO_ARRASTO = 12;        // px até reconhecer que é um arrasto (e não um toque)

// A pessoa está arrastando na horizontal? (e não rolando a tela para cima/baixo)
export const eHorizontal = (dx, dy) => Math.abs(dx) >= INICIO_ARRASTO && Math.abs(dx) >= Math.abs(dy) * 1.3;

// Para onde ir ao arrastar dx? dx < 0 (dedo para a esquerda) = próxima aba; dx > 0 = anterior. null = não há (fim da fila).
export function vizinhaDaAba(ordem, atual, dx) {
  const i = (ordem || []).indexOf(atual);
  if (i < 0 || !dx) return null;
  const j = dx < 0 ? i + 1 : i - 1;
  return j >= 0 && j < ordem.length ? ordem[j] : null;
}

// O que fazer quando o dedo solta: trocar ou voltar? Peteleco rápido também vale.
export function soltou({ dx, dy = 0, ms = 1000 }) {
  if (!eHorizontal(dx, dy)) return false;
  const v = Math.abs(dx) / Math.max(ms, 1);
  return Math.abs(dx) >= LIMITE_TROCA || (Math.abs(dx) >= LIMITE_FLICK && v >= VELOCIDADE_FLICK);
}

// O conteúdo segue o dedo com "resistência": normal onde existe aba vizinha; mais duro no fim da fila (elástico).
export function deslocamento(dx, temDestino) {
  const f = temDestino ? 0.62 : 0.2;
  const max = temDestino ? 150 : 46;
  const v = dx * f;
  return Math.max(-max, Math.min(max, v));
}
export const transparencia = (dx, temDestino) => 1 - Math.min(Math.abs(dx) / 460, 0.38) * (temDestino ? 1 : 0.4);

// Só começa a arrastar se o toque NÃO foi em algo que usa o gesto horizontal para si:
// campos de digitar, controles deslizantes, janelas (modais), vídeo/câmera/gráficos e áreas que rolam para o lado (tabelas).
export function alvoPodeArrastar(el, raiz) {
  for (let n = el; n && n !== raiz && n.nodeType === 1; n = n.parentElement) {
    const tag = n.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'VIDEO' || tag === 'CANVAS' || tag === 'IFRAME') return false;
    if (n.isContentEditable || n.getAttribute('role') === 'slider' || n.getAttribute('role') === 'dialog' || n.hasAttribute('data-sem-gesto')) return false;
    if (n.classList && (n.classList.contains('inova-modal') || n.classList.contains('inova-modal-fundo'))) return false;
    if (n.scrollWidth > n.clientWidth + 2) {
      const ox = (typeof getComputedStyle === 'function' ? getComputedStyle(n).overflowX : '');
      if (ox === 'auto' || ox === 'scroll') return false;
    }
  }
  return true;
}
