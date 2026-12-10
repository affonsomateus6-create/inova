import React from "react";
import { MarcaINOVA } from "./App.jsx";

// TELA DE CARREGAMENTO do INOVA (entre o login e o app abrir): mesmo roxo e mesma estrela da abertura, para a transição ser contínua.
// A estrela "respira" com brilho branco suave, o nome INOVA fica embaixo e uma barrinha de luz corre por baixo. Só transform/opacity (leve, 60 fps).
const CSS = `
@keyframes inova-ca-estrela { 0%, 100% { transform: scale(1); filter: drop-shadow(0 0 14px rgba(255,255,255,.35)); } 50% { transform: scale(1.09); filter: drop-shadow(0 0 26px rgba(255,255,255,.6)); } }
@keyframes inova-ca-orbita { to { transform: rotate(360deg); } }
@keyframes inova-ca-barra { 0% { transform: translate3d(-110%,0,0); } 100% { transform: translate3d(260%,0,0); } }
@keyframes inova-ca-entra { from { opacity: 0; transform: translate3d(0,6px,0); } to { opacity: 1; transform: none; } }
.inova-ca { position: fixed; inset: 0; z-index: 1500; background: #6D28D9; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 22px; font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; contain: strict; }
.inova-ca-palco { position: relative; width: 168px; height: 168px; display: flex; align-items: center; justify-content: center; }
.inova-ca-anel { position: absolute; inset: 0; border-radius: 50%; border: 2px solid rgba(255,255,255,.14); }
.inova-ca-orbita { position: absolute; inset: 0; animation: inova-ca-orbita 1.4s linear infinite; will-change: transform; }
.inova-ca-orbita::before { content: ""; position: absolute; top: -4px; left: calc(50% - 4px); width: 8px; height: 8px; border-radius: 50%; background: #fff; box-shadow: 0 0 12px 2px rgba(255,255,255,.7); }
.inova-ca-estrela { animation: inova-ca-estrela 1.6s ease-in-out infinite; will-change: transform, filter; display: flex; }
.inova-ca-nome { color: #fff; font-weight: 800; font-size: 20px; letter-spacing: .32em; padding-left: .32em; animation: inova-ca-entra .5s ease .1s both; }
.inova-ca-trilho { width: 120px; height: 3px; border-radius: 999px; background: rgba(255,255,255,.18); overflow: hidden; animation: inova-ca-entra .5s ease .2s both; }
.inova-ca-trilho > span { display: block; width: 40%; height: 100%; border-radius: 999px; background: #fff; animation: inova-ca-barra 1.3s ease-in-out infinite; will-change: transform; }
.inova-ca-so-leitor { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@media (prefers-reduced-motion: reduce) { .inova-ca-orbita, .inova-ca-estrela, .inova-ca-trilho > span { animation-duration: 3.2s; } }
`;
export default function Carregando({ texto = "Carregando seus dados..." }) {
  return (
    <div className="inova-ca" role="status" aria-live="polite" data-testid="carregando-inova">
      <style>{CSS}</style>
      <div className="inova-ca-palco" aria-hidden="true">
        <div className="inova-ca-anel" /><div className="inova-ca-orbita" />
        <div className="inova-ca-estrela"><MarcaINOVA semFundo size={96} /></div>
      </div>
      <div className="inova-ca-nome" aria-hidden="true">INOVA</div>
      <div className="inova-ca-trilho" aria-hidden="true"><span /></div>
      <span className="inova-ca-so-leitor" data-testid="carregando-dados">{texto}</span>
    </div>
  );
}
