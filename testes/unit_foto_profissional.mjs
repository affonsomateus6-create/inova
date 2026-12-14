// "Foto profissional" no app — partes puras: adivinhar roupa x objeto e textos de erro. (A chamada ao servidor e o canvas são testados no e2e.)
import { adivinharModo, adivinharCategoria, estiloPadraoDaCategoria, estilosDaCategoria, CATEGORIAS_FP, ESTILOS_FP, mensagemDeErro } from '../src/fotoProfissionalLogica.js';
import { ESTILOS } from '../supabase/functions/foto-produto/logica.mjs';
let ok = 0, falhas = 0; const check = (c, n) => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n); } };
for (const p of [{ nome: 'Camiseta Roxa M' }, { categoria: 'Roupas' }, { nome: 'Vestido floral' }, { subcategoria: 'Calça jeans' }, { nome: 'Conjunto moletom' }, { categoria: 'Moda fitness' }, { nome: 'Blusa de frio' }])
  check(adivinharModo(p) === 'roupa', `roupa reconhecida: ${JSON.stringify(p)}`);
for (const p of [{ nome: 'Coca-Cola 2L' }, { categoria: 'Bebidas' }, { nome: 'Caneca de porcelana' }, { nome: 'Camisinha' + 'x' }.nome ? { nome: 'Tênis esportivo' } : {}, null, undefined, {}])
  check(adivinharModo(p) === 'objeto', `não é roupa: ${JSON.stringify(p)}`);
check(mensagemDeErro('limite_diario', { limite: 5 }).includes('5 fotos') && mensagemDeErro('limite_diario', {}).includes('fotos profissionais de hoje'), 'limite diário cita o limite do plano');
for (const e of ['sem_acesso', 'ia_nao_configurada', 'ia_ocupada', 'ia_sem_imagem', 'imagem_grande', 'imagem_invalida', 'login', 'rede', 'demorou', 'qualquer_outra', undefined]) check(typeof mensagemDeErro(e) === 'string' && mensagemDeErro(e).length > 10, `mensagem para erro "${e}"`);
check(!/\b(undefined|null|NaN)\b/.test(mensagemDeErro('limite_diario', {})), 'nenhuma mensagem mostra undefined/null');

// estilos: a lista do app e a do servidor têm que ser a MESMA (o app manda só o id)
const idsApp = ESTILOS_FP.map((e) => e.id).sort(), idsServ = Object.keys(ESTILOS).sort();
check(JSON.stringify(idsApp) === JSON.stringify(idsServ), 'estilos do app = estilos do servidor (mesmos ids)');
check(new Set(idsApp).size === idsApp.length && ESTILOS_FP.every((e) => e.rotulo && e.fundo && CATEGORIAS_FP.some((c) => c.id === e.cat)), 'sem id repetido; todo estilo tem rótulo, miniatura e categoria válida');
check(CATEGORIAS_FP.every((c) => estilosDaCategoria(c.id).length >= 2 && estilosDaCategoria(c.id).some((e) => e.id === c.padrao)), 'toda categoria tem pelo menos 2 estilos e o padrão pertence a ela');
for (const [p, cat] of [[{ nome: 'Camiseta Roxa M' }, 'vestuario'], [{ categoria: 'Roupas' }, 'vestuario'], [{ nome: 'Colar de prata' }, 'joias'], [{ categoria: 'Joias' }, 'joias'], [{ nome: 'Relógio digital' }, 'joias'], [{ nome: 'Batom vermelho' }, 'beleza'], [{ categoria: 'Cosméticos' }, 'beleza'], [{ nome: 'Pizza calabresa' }, 'alimentos'], [{ categoria: 'Bebidas' }, 'alimentos'], [{ nome: 'Coxinha' }, 'alimentos'], [{ nome: 'Caneca de porcelana' }, 'geral'], [null, 'geral'], [{}, 'geral']])
  check(adivinharCategoria(p) === cat, `categoria de ${JSON.stringify(p)} => ${cat}`);
check(estiloPadraoDaCategoria('vestuario') === 'cabide' && estiloPadraoDaCategoria('geral') === 'branco' && estiloPadraoDaCategoria('inexistente') === 'branco', 'estilo que já vem marcado em cada categoria');
console.log(`\n${ok} OK, ${falhas} falhas`); process.exit(falhas ? 1 : 0);
