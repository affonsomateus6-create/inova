// "Foto profissional" no app — partes puras: adivinhar roupa x objeto e textos de erro. (A chamada ao servidor e o canvas são testados no e2e.)
import { adivinharModo, mensagemDeErro } from '../src/fotoProfissionalLogica.js';
let ok = 0, falhas = 0; const check = (c, n) => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n); } };
for (const p of [{ nome: 'Camiseta Roxa M' }, { categoria: 'Roupas' }, { nome: 'Vestido floral' }, { subcategoria: 'Calça jeans' }, { nome: 'Conjunto moletom' }, { categoria: 'Moda fitness' }, { nome: 'Blusa de frio' }])
  check(adivinharModo(p) === 'roupa', `roupa reconhecida: ${JSON.stringify(p)}`);
for (const p of [{ nome: 'Coca-Cola 2L' }, { categoria: 'Bebidas' }, { nome: 'Caneca de porcelana' }, { nome: 'Camisinha' + 'x' }.nome ? { nome: 'Tênis esportivo' } : {}, null, undefined, {}])
  check(adivinharModo(p) === 'objeto', `não é roupa: ${JSON.stringify(p)}`);
check(mensagemDeErro('limite_diario', { limite: 5 }).includes('5 fotos') && mensagemDeErro('limite_diario', {}).includes('fotos profissionais de hoje'), 'limite diário cita o limite do plano');
for (const e of ['sem_acesso', 'ia_nao_configurada', 'ia_ocupada', 'ia_sem_imagem', 'imagem_grande', 'imagem_invalida', 'login', 'rede', 'demorou', 'qualquer_outra', undefined]) check(typeof mensagemDeErro(e) === 'string' && mensagemDeErro(e).length > 10, `mensagem para erro "${e}"`);
check(!/\b(undefined|null|NaN)\b/.test(mensagemDeErro('limite_diario', {})), 'nenhuma mensagem mostra undefined/null');
console.log(`\n${ok} OK, ${falhas} falhas`); process.exit(falhas ? 1 : 0);
