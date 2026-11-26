// Regras puras de src/custosEquipe.js: custos de produção (Investimentos), despesas da equipe e "Recebi de vendas".
import * as C from '../src/custosEquipe.js';
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const J = JSON.stringify; const congela = (o) => { Object.values(o).forEach((v) => v && typeof v === 'object' && congela(v)); return Object.freeze(o); };
let n = 0; const uid = () => 'id' + (++n); const HOJE = '2026-11-25'; const AGORA = () => '2026-11-25T12:00:00.000Z';

// ---- ler o que a pessoa digita
check(C.lerValor('15,50') === 15.5 && C.lerValor('1.234,56') === 1234.56 && C.lerValor('R$ 8,00') === 8 && C.lerValor(15) === 15 && C.lerValor('15.5') === 15.5, 'lerValor: vírgula, ponto de milhar, R$ e número');
check(Number.isNaN(C.lerValor('abc')) && Number.isNaN(C.lerValor('')) && Number.isNaN(C.lerValor('1,2,3')) && Number.isNaN(C.lerValor(null)), 'lerValor: texto inválido vira NaN');
check(C.totalMateriais([{ valor: 0.1 }, { valor: 0.2 }]) === 0.3 && C.totalMateriais([{ valor: 15.1 }, { valor: 8.2 }, { valor: 5.3 }]) === 28.6, 'soma em centavos exatos (0,1 + 0,2 = 0,30)');

// ---- custos de produção: o exemplo dos doces
const doces = { nome: 'Brigadeiro de festa', data: '2026-11-20', observacoes: 'Receita da Ana', materiais: [
  { nome: 'Chocolate', quantidade: '1', unidade: 'kg', valor: '15,00' }, { nome: 'Leite condensado', quantidade: 2, unidade: 'un', valor: 8 },
  { nome: 'Creme de leite', quantidade: 1, unidade: 'un', valor: '5' }, { nome: 'Embalagens', quantidade: 30, unidade: 'un', valor: '7,00' } ] };
{
  const r = C.criarCusto(congela(doces), uid, HOJE, AGORA);
  check(r.ok && r.custo.total === 35 && r.custo.materiais.length === 4 && r.custo.materiais.every((m) => m.id), 'cria o custo: R$ 15 + 8 + 5 + 7 = R$ 35,00 total, cada material com id', J(r));
  check(r.custo.nome === 'Brigadeiro de festa' && r.custo.data === '2026-11-20' && r.custo.criadoEm === AGORA() && r.custo.materiais[0].valor === 15 && r.custo.materiais[0].quantidade === 1, 'guarda nome, data, observações e os materiais já limpos (números)');
  check(C.totalCusto(r.custo) === 35, 'totalCusto recalcula pelos materiais');
  // erros
  const e = (f) => C.criarCusto(f, uid, HOJE, AGORA);
  check(e({ ...doces, nome: '  ' }).erro === 'nome', 'sem nome: recusa');
  check(e({ ...doces, data: '2026-13-40' }).erro === 'data' && e({ ...doces, data: '20/11/2026' }).erro === 'data' && e({ ...doces, data: undefined }).erro === 'data', 'data inválida: recusa');
  check(e({ ...doces, data: '2026-12-01' }).erro === 'data_futura', 'data no futuro: recusa');
  check(e({ ...doces, materiais: [] }).erro === 'sem_materiais' && e({ ...doces, materiais: undefined }).erro === 'sem_materiais', 'sem materiais: recusa');
  check(e({ ...doces, materiais: [{ ...doces.materiais[0], nome: '' }] }).erro === 'material_nome', 'material sem nome: recusa');
  const q = e({ ...doces, materiais: [doces.materiais[0], { ...doces.materiais[1], quantidade: 0 }] });
  check(q.erro === 'material_qtd' && q.indice === 1, 'quantidade zero: recusa e diz qual material (índice 1)');
  check(e({ ...doces, materiais: [{ ...doces.materiais[0], quantidade: -2 }] }).erro === 'material_qtd', 'quantidade negativa: recusa');
  check(e({ ...doces, materiais: [{ ...doces.materiais[0], unidade: 'galão' }] }).erro === 'material_unidade', 'unidade fora da lista: recusa');
  check(e({ ...doces, materiais: [{ ...doces.materiais[0], valor: '0' }] }).erro === 'material_valor' && e({ ...doces, materiais: [{ ...doces.materiais[0], valor: 'abc' }] }).erro === 'material_valor', 'valor zero ou texto: recusa');
  check(e({ ...doces, materiais: [{ ...doces.materiais[0], valor: 99999999 }] }).erro === 'valor_alto', 'valor absurdo: recusa');
  check(e({ ...doces, materiais: Array.from({ length: 101 }, () => doces.materiais[0]) }).erro === 'materiais_demais', 'mais de 100 materiais: recusa');
  // editar / excluir
  const c1 = r.custo; const outro = C.criarCusto({ ...doces, nome: 'Bolo', data: '2026-10-05', materiais: [{ nome: 'Farinha', quantidade: 2, unidade: 'kg', valor: 12 }] }, uid, HOJE, AGORA).custo;
  const lista = congela([c1, outro]);
  const ed = C.editarCusto(lista, c1.id, { ...c1, nome: 'Brigadeiro gourmet', materiais: [...c1.materiais, { nome: 'Granulado', quantidade: 1, unidade: 'pct', valor: 4.5 }] }, HOJE, uid, () => '2026-11-26T00:00:00Z');
  check(ed.ok && ed.custo.total === 39.5 && ed.custo.criadoEm === AGORA() && ed.custo.atualizadoEm === '2026-11-26T00:00:00Z' && ed.custos.length === 2 && ed.custos.find((x) => x.id === outro.id).nome === 'Bolo', 'editar: novo total R$ 39,50, mantém a data de criação e não mexe nos outros');
  check(ed.custo.materiais.slice(0, 4).every((m, i) => m.id === c1.materiais[i].id) && ed.custo.materiais[4].id, 'editar: materiais antigos mantêm o id e o novo ganha um');
  check(C.editarCusto(lista, 'nada', doces, HOJE, uid).erro === 'nao_achou' && C.editarCusto(lista, c1.id, { ...doces, nome: '' }, HOJE, uid).erro === 'nome', 'editar: id inexistente ou dado inválido não altera nada');
  check(C.excluirCusto(lista, c1.id).length === 1 && C.excluirCusto(lista, c1.id)[0].id === outro.id && lista.length === 2, 'excluir remove só o escolhido (sem mexer na lista original)');
  // histórico, filtro e resumo
  const f1 = C.filtrarCustos(lista, {}); check(f1.map((x) => x.nome).join() === 'Brigadeiro de festa,Bolo', 'histórico: mais novo primeiro');
  check(C.filtrarCustos(lista, { q: 'FARINHA' }).length === 1 && C.filtrarCustos(lista, { q: 'chocolate' })[0].id === c1.id && C.filtrarCustos(lista, { q: 'bríg' }).length === 1, 'busca por nome da produção ou do material, sem acento nem maiúscula');
  check(C.filtrarCustos(lista, { mes: '2026-10' }).length === 1 && C.filtrarCustos(lista, { mes: '2026-09' }).length === 0, 'filtro por mês');
  const rs = C.resumoCustos(lista);
  check(rs.quantidade === 2 && rs.totalInvestido === 47 && rs.media === 23.5 && rs.porMes.map((m) => m.mes + ':' + m.total).join() === '2026-11:35,2026-10:12', 'resumo: 2 registros, total R$ 47,00, média, por mês');
  check(C.resumoCustos([]).totalInvestido === 0 && C.resumoCustos(undefined).quantidade === 0, 'resumo vazio: zeros');
}

// ---- despesas da equipe
const equipe = congela([{ id: 'f1', nome: 'João' }, { id: 'f2', nome: 'Maria' }]);
const D = (extra) => ({ funcionarioId: 'f1', tipo: 'alimentacao', descricao: 'Almoço', valor: '25,00', data: '2026-11-10', ...extra });
{
  const r = C.criarDespesa(D(), equipe, uid, HOJE, AGORA);
  check(r.ok && r.despesa.valor === 25 && r.despesa.funcionarioId === 'f1' && r.despesa.tipo === 'alimentacao' && r.despesa.id, 'cria despesa: funcionário, tipo, descrição, valor e data', J(r));
  const e = (x) => C.criarDespesa(D(x), equipe, uid, HOJE, AGORA).erro;
  check(e({ funcionarioId: 'zz' }) === 'funcionario' && e({ funcionarioId: '' }) === 'funcionario', 'funcionário inexistente: recusa');
  check(e({ tipo: 'viagem' }) === 'tipo' && e({ tipo: '' }) === 'tipo', 'tipo inválido: recusa');
  check(e({ valor: '0' }) === 'valor' && e({ valor: '-5' }) === 'valor' && e({ valor: 'x' }) === 'valor' && e({ valor: 9999999 }) === 'valor_alto', 'valor zero, negativo, texto ou absurdo: recusa');
  check(e({ data: '2026-02-30' }) === 'data' && e({ data: '2026-12-25' }) === 'data_futura', 'data inválida ou futura: recusa');
  check(e({ descricao: 'x'.repeat(121) }) === 'descricao_longa', 'descrição muito longa: recusa');
  check(e({ tipo: 'outros', descricao: ' ' }) === 'descricao' && C.criarDespesa(D({ tipo: 'outros', descricao: 'Uniforme' }), equipe, uid, HOJE, AGORA).ok && C.criarDespesa(D({ descricao: '' }), equipe, uid, HOJE, AGORA).ok, '"Outros" exige descrição; os demais tipos não');
}
{
  // o exemplo: João - Alimentação 25, Passagem 12, Alimentação 20
  let ds = [];
  for (const x of [D({ valor: 25, data: '2026-11-03' }), D({ tipo: 'passagem', descricao: 'Ônibus', valor: 12, data: '2026-11-04' }), D({ valor: 20, data: '2026-11-05' }), D({ funcionarioId: 'f2', valor: 18.9, data: '2026-11-05' }), D({ valor: 30, data: '2026-10-20' })]) ds.push(C.criarDespesa(x, equipe, uid, HOJE, AGORA).despesa);
  ds = congela(ds);
  const joao = C.despesasDoFuncionario(ds, 'f1');
  check(joao.length === 4 && C.totalDespesas(joao) === 87 && joao[0].data === '2026-11-05' && joao[3].data === '2026-10-20', 'João: 4 despesas, total R$ 87,00, histórico completo do mais novo ao mais antigo');
  const jn = C.despesasDoFuncionario(ds, 'f1', '2026-11');
  check(jn.length === 3 && C.totalDespesas(jn) === 57 && C.totalDespesas(C.despesasDoFuncionario(ds, 'f1', '2026-10')) === 30 && C.despesasDoFuncionario(ds, 'f1', '2026-09').length === 0, 'por mês: novembro R$ 57,00 (25 + 12 + 20), outubro R$ 30,00, setembro vazio');
  check(C.despesasDoFuncionario(ds, 'f2').length === 1 && C.totalDespesas(C.despesasDoFuncionario(ds, 'f2')) === 18.9, 'a despesa de Maria não entra na de João');
  check(C.resumoPorTipo(jn).map((t) => t.tipo + ':' + t.total).join() === 'alimentacao:45,passagem:12', 'resumo por tipo de novembro: Alimentação R$ 45 e Passagem R$ 12');
  check(C.resumoPorMes(joao).map((m) => m.mes + ':' + m.total + ':' + m.quantidade).join() === '2026-11:57:3,2026-10:30:1', 'resumo por mês do funcionário');
  const eq = C.resumoEquipe(ds, equipe, '2026-11');
  check(eq.total === 75.9 && eq.quantidade === 4 && eq.porFuncionario.map((f) => f.nome + ':' + f.total).join() === 'João:57,Maria:18.9', 'visão da empresa (novembro): total R$ 75,90 e quanto foi com cada um');
  check(C.resumoEquipe(ds, equipe).total === 105.9 && C.totalDespesasMes(ds, '2026-11') === 75.9 && C.totalDespesasMes(ds, '2026-08') === 0, 'total geral e total do mês');
  check(C.resumoEquipe(ds, [equipe[1]], '2026-11').porFuncionario.find((f) => f.nome === '—').total === 57, 'funcionário que saiu da lista: as despesas continuam no total da empresa');
  const ed = C.editarDespesa(ds, ds[0].id, D({ valor: '27,50', descricao: 'Jantar' }), equipe, HOJE, () => 'T2');
  check(ed.ok && ed.despesa.valor === 27.5 && ed.despesa.descricao === 'Jantar' && ed.despesa.criadoEm === AGORA() && ed.despesa.atualizadoEm === 'T2' && ed.despesas.length === 5 && C.totalDespesas(C.despesasDoFuncionario(ed.despesas, 'f1')) === 89.5, 'editar: novo valor e total recalculado');
  check(C.editarDespesa(ds, 'nada', D(), equipe, HOJE).erro === 'nao_achou' && C.editarDespesa(ds, ds[0].id, D({ valor: 0 }), equipe, HOJE).erro === 'valor', 'editar: inexistente ou inválido não altera');
  const ex = C.excluirDespesa(ds, ds[0].id);
  check(ex.length === 4 && !ex.some((d) => d.id === ds[0].id) && C.totalDespesas(C.despesasDoFuncionario(ex, 'f1')) === 62 && ds.length === 5, 'excluir: some do histórico e o total cai (R$ 87 - 25 = R$ 62)');
}

// ---- Recebi de vendas
const V = (id, data, valorTotal, forma, clienteId, extra = {}) => ({ id, data, hora: '10:00', valorTotal, formaPagamento: forma, clienteId, ...extra });
const PG = (id, data, valor, clienteId) => ({ id, data, hora: '11:00', valor, clienteId });
{
  const vendas = congela([V('v1', '2026-11-25', 100, 'Pix'), V('v2', '2026-11-25', 50, 'Dinheiro'), V('v3', '2026-11-24', 200, 'Fiado', 'c1'), V('v4', '2026-11-10', 80, 'Fiado', 'c2'),
    V('v5', '2026-11-25', 60, 'Pix', 'c1', { pagamentos: [{ forma: 'Pix', valor: 40 }, { forma: 'Fiado', valor: 20 }] })]);
  const pags = congela([PG('p1', '2026-11-25', 50, 'c1'), PG('p2', '2026-11-25', 30, 'c2')]);
  const t = C.resumoRecebimentos(vendas, pags);
  check(t.vendido === 490 && t.pendente === 220 && t.recebido === 270 && t.recebido + t.pendente === t.vendido, 'tudo: vendido R$ 490 = recebido R$ 270 + pendente R$ 220 (sem contar nada duas vezes)', J(t));
  check(t.recebidoNaHora === 190 && t.recebidoFiado === 80 && t.excedente === 0, 'recebido = R$ 190 na hora (100 + 50 + 40 da venda dividida) + R$ 80 de fiado pago', J(t));
  const hoje = C.resumoRecebimentos(vendas, pags, (d) => d === '2026-11-25');
  check(hoje.vendido === 210 && hoje.recebido === 100 + 50 + 40 + 50 + 30 && hoje.pendente === 220, 'só hoje: vendido R$ 210; recebido inclui os pagamentos de fiado de hoje; pendente continua o total atual', J(hoje));
  // cliente pagou a mais: o excedente não vira "recebido de vendas"
  const mais = C.resumoRecebimentos(congela([V('a', '2026-11-01', 100, 'Fiado', 'c1')]), congela([PG('x', '2026-11-02', 70, 'c1'), PG('y', '2026-11-03', 70, 'c1')]));
  check(mais.vendido === 100 && mais.recebido === 100 && mais.pendente === 0 && mais.excedente === 40, 'pagou R$ 140 de uma dívida de R$ 100: recebido R$ 100, pendente 0 e R$ 40 de excedente', J(mais));
  // pagamento de cliente sem dívida
  const sem = C.resumoRecebimentos(congela([V('a', '2026-11-01', 100, 'Pix')]), congela([PG('x', '2026-11-02', 30, 'cx')]));
  check(sem.recebido === 100 && sem.excedente === 30 && sem.pendente === 0, 'pagamento sem dívida correspondente não aumenta o recebido de vendas');
  // centavos
  const cent = C.resumoRecebimentos(congela([V('a', '2026-11-01', 0.1, 'Pix'), V('b', '2026-11-01', 0.2, 'Fiado', 'c1')]), congela([PG('x', '2026-11-02', 0.1, 'c1')]));
  check(cent.vendido === 0.3 && cent.recebido === 0.2 && cent.pendente === 0.1, 'centavos exatos: 0,10 + 0,20 vendidos, 0,20 recebidos, 0,10 pendentes', J(cent));
  const zero = C.resumoRecebimentos([], []); check(zero.vendido === 0 && zero.recebido === 0 && zero.pendente === 0, 'sem vendas: tudo zero');
  const dupl = C.resumoRecebimentos(congela([V('a', '2026-11-01', 100, 'Fiado', 'c1')]), congela([PG('x', '2026-11-02', 100, 'c1')]));
  check(dupl.recebido === 100 && dupl.pendente === 0 && dupl.vendido === 100, 'dívida quitada: recebido R$ 100, pendente 0 (não conta o fiado duas vezes)');
}
console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
