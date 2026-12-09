import React, { useEffect, useState } from "react";
import { MarcaINOVA } from "./App.jsx";

// ABERTURA do app (estilo Cakto): fundo preto → o nome "INOVA" aparece com fade (0,6 s) → some → no mesmo lugar surge só a ESTRELA do INOVA
// (a de 4 pontas com a estrelinha) com escala/brilho (0,6 s) → fade para a tela seguinte. Total ≈ 1,8 s.
// NÃO trava o app: ela fica POR CIMA enquanto os dados carregam por baixo; se terminarem antes, a animação segue normalmente até o fim.
export const SPLASH_MS = { nome: 600, trocar: 900, estrela: 1500, sair: 1600, fim: 1900 };
const CSS = `
@keyframes inova-sp-nome { 0% { opacity: 0; transform: translate3d(0,6px,0) scale(.98); } 100% { opacity: 1; transform: none; } }
@keyframes inova-sp-nome-sai { to { opacity: 0; transform: scale(1.04); } }
@keyframes inova-sp-estrela { 0% { opacity: 0; transform: scale(.55) rotate(-14deg); filter: drop-shadow(0 0 0 rgba(139,47,245,0)); } 60% { opacity: 1; transform: scale(1.08) rotate(2deg); filter: drop-shadow(0 0 34px rgba(139,47,245,.95)); } 100% { opacity: 1; transform: scale(1) rotate(0); filter: drop-shadow(0 0 22px rgba(139,47,245,.7)); } }
.inova-sp { position: fixed; inset: 0; z-index: 2000; background: #000; display: flex; align-items: center; justify-content: center; transition: opacity .3s ease; contain: strict; }
.inova-sp[data-saindo="1"] { opacity: 0; pointer-events: none; }
.inova-sp-nome { position: absolute; color: #fff; font: 800 44px/1 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; letter-spacing: .2em; padding-left: .2em; text-shadow: 0 0 28px rgba(139,47,245,.55); animation: inova-sp-nome ${SPLASH_MS.nome}ms cubic-bezier(.22,1,.36,1) both; will-change: transform, opacity; }
.inova-sp[data-fase="estrela"] .inova-sp-nome, .inova-sp[data-fase="saida"] .inova-sp-nome { animation: inova-sp-nome-sai .18s ease-in forwards; }
.inova-sp-estrela { position: absolute; opacity: 0; will-change: transform, opacity, filter; }
.inova-sp[data-fase="estrela"] .inova-sp-estrela, .inova-sp[data-fase="saida"] .inova-sp-estrela { animation: inova-sp-estrela ${SPLASH_MS.estrela - SPLASH_MS.trocar}ms cubic-bezier(.34,1.4,.64,1) both; }
@media (prefers-reduced-motion: reduce) { .inova-sp-nome, .inova-sp-estrela, .inova-sp[data-fase="estrela"] .inova-sp-estrela { animation-duration: 1ms !important; } }
`;
export default function Splash({ onFim }) {
  const [fase, setFase] = useState("nome");           // nome → estrela → saida
  const [saindo, setSaindo] = useState(false);
  useEffect(() => {
    const t = [setTimeout(() => setFase("estrela"), SPLASH_MS.trocar), setTimeout(() => { setFase("saida"); setSaindo(true); }, SPLASH_MS.sair), setTimeout(() => onFim && onFim(), SPLASH_MS.fim)];
    return () => t.forEach(clearTimeout);
  }, []);
  return (
    <div className="inova-sp" data-testid="splash" data-fase={fase} data-saindo={saindo ? "1" : "0"} role="status" aria-label="INOVA">
      <style>{CSS}</style>
      <div className="inova-sp-nome" data-testid="splash-nome">INOVA</div>
      <div className="inova-sp-estrela" data-testid="splash-estrela"><MarcaINOVA semFundo size={128} /></div>
    </div>
  );
}
