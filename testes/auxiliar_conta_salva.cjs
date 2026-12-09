// Ajuda dos testes ANTIGOS (que saem da conta e entram de novo com e-mail e senha): quando aparece a tela da CONTA SALVA, toca em "Entrar com outra conta"
// para chegar ao login normal. Quem testa a tela da conta salva de verdade é o e2e_conta_salva.cjs (que NÃO usa isto).
module.exports = function ignorarContaSalva() {
  setInterval(() => {
    try {
      if (!document.querySelector('[data-testid="conta-salva"]')) return;
      const o = document.querySelector('[data-testid="conta-salva-outra"]');
      if (o) { o.click(); return; }
      const m = document.querySelector('[data-testid="conta-salva-menu"]'); if (m) m.click();
    } catch (e) { /* tenta de novo */ }
  }, 150);
};
