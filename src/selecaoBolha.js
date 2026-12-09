// Bolha transparente nas abas e filtros (Produtos/Categorias…, Hoje/7 dias/30 dias…, Entrar/Cadastrar etc.).
// É o mesmo "círculo" de vidro da barra de baixo: fundo quase transparente com uma borda fina, nos dois temas.
// Fica num <style> próprio para valer em qualquer tela, inclusive a de login.
// Uso: trilho com className="inova-seg" e cada botão com className="inova-seg-item" + data-sel="1" no escolhido.
const CSS = `
.inova-seg { background: var(--k-f0eefa-bg,#F0EEFA) !important; border-radius: 22px !important; padding: 4px !important; gap: 4px !important; }
.inova-seg-item { border: 1px solid transparent !important; border-radius: 999px !important; background: transparent !important; background-image: none !important; box-shadow: none !important; color: var(--k-8a84a0-text,#8A84A0) !important; -webkit-tap-highlight-color: transparent; transition: background-color .22s ease, border-color .22s ease, color .22s ease; }
.inova-seg-item[data-sel="1"] { background: rgba(31,27,51,.06) !important; border-color: rgba(31,27,51,.12) !important; color: var(--k-6b1fd8-text,#6B1FD8) !important; }
html[data-tema="escuro"] .inova-seg-item[data-sel="1"] { background: rgba(255,255,255,.08) !important; border-color: rgba(255,255,255,.16) !important; }
@media (prefers-reduced-motion: reduce) { .inova-seg-item { transition: none; } }
`;

if (typeof document !== 'undefined' && !document.getElementById('inova-seg-css')) {
  const el = document.createElement('style');
  el.id = 'inova-seg-css';
  el.textContent = CSS;
  document.head.appendChild(el);
}
