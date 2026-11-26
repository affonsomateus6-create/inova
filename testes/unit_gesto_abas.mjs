// Regras do "arrastar para trocar de aba". Roda com: node testes/unit_gesto_abas.mjs
import { eHorizontal, vizinhaDaAba, soltou, deslocamento, transparencia, LIMITE_TROCA } from '../src/gestoAbas.js';
let ok = 0, falhas = 0;
const check = (c, m, extra = '') => { if (c) { ok++; console.log('OK    ' + m); } else { falhas++; console.log('FALHOU ' + m + ' ' + extra); } };
const ordem = ['dashboard', 'clientes', 'produtos', 'orcamentos'];

check(vizinhaDaAba(ordem, 'clientes', -80) === 'produtos', 'dedo para a esquerda vai para a PRÓXIMA aba');
check(vizinhaDaAba(ordem, 'clientes', 80) === 'dashboard', 'dedo para a direita volta para a ANTERIOR');
check(vizinhaDaAba(ordem, 'dashboard', 90) === null, 'na primeira aba não existe anterior');
check(vizinhaDaAba(ordem, 'orcamentos', -90) === null, 'na última aba não existe próxima');
check(vizinhaDaAba(ordem, 'cofre', -90) === null, 'aba fora da lista: não troca (não pula para aba aleatória)');
check(vizinhaDaAba(ordem, 'clientes', 0) === null, 'sem deslocamento: nada');
check(vizinhaDaAba(['dashboard'], 'dashboard', -90) === null, 'lista com uma aba só: nada');
check(vizinhaDaAba(undefined, 'x', 5) === null, 'sem lista: nada (não quebra)');

check(eHorizontal(40, 5) && eHorizontal(-40, 10), 'arrasto na horizontal é reconhecido');
check(!eHorizontal(40, 40) && !eHorizontal(8, 0) && !eHorizontal(10, 60), 'rolar para baixo, diagonal forte ou toque curto NÃO é arrasto');

check(soltou({ dx: -LIMITE_TROCA, dy: 4, ms: 900 }) && soltou({ dx: 120, dy: 20, ms: 700 }), 'arrastar 70px ou mais troca de aba');
check(!soltou({ dx: 50, dy: 0, ms: 900 }), 'arrasto curto e lento volta (não troca)');
check(soltou({ dx: -45, dy: 0, ms: 60 }), 'peteleco rápido (45px em 60ms) também troca');
check(!soltou({ dx: -45, dy: 0, ms: 400 }), 'o mesmo deslocamento devagar não troca');
check(!soltou({ dx: 100, dy: 100, ms: 200 }), 'gesto diagonal/vertical nunca troca, mesmo longo');

check(deslocamento(100, true) > deslocamento(100, false), 'no fim da fila o conteúdo "resiste" mais (efeito elástico)');
check(Math.abs(deslocamento(2000, true)) <= 150 && Math.abs(deslocamento(-2000, false)) <= 46, 'o deslocamento tem teto (não sai da tela)');
check(deslocamento(-60, true) < 0 && deslocamento(60, true) > 0, 'o conteúdo acompanha o sentido do dedo');
check(transparencia(0, true) === 1 && transparencia(400, true) < 1 && transparencia(4000, true) >= 0.6, 'o conteúdo esmaece de leve ao arrastar, nunca some');

console.log(`\n${ok} OK, ${falhas} falhas`); process.exit(falhas ? 1 : 0);
