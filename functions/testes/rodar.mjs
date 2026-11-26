import { registro } from './ajuda.mjs';
const arquivos = ['seguranca', 'ciclo', 'upgrade', 'servicos', 'regras', 'paridade'];
for (const a of arquivos) await import(`./${a}.test.mjs`);
let ok = 0, falhas = 0;
for (const [nome, fn] of registro) {
  try { await fn(); ok++; console.log('OK    ' + nome); }
  catch (e) { falhas++; console.log('FALHOU ' + nome + '\n       ' + String(e.message).split('\n').slice(0, 4).join('\n       ')); }
}
console.log(`\n${ok} testes passaram, ${falhas} falharam`);
process.exit(falhas ? 1 : 0);
