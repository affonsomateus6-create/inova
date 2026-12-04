// Regras do LIMITE DE FIADO por cliente (contas feitas à mão, sem tela).
import * as L from '../src/limiteFiado.js';
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };

// ---- ler valores
check(L.lerValorLimite(120) === 120 && L.lerValorLimite('120') === 120 && L.lerValorLimite('120,50') === 120.5 && L.lerValorLimite('120.50') === 120.5, 'lê 120, "120", "120,50" e "120.50"');
check(L.lerValorLimite('1.200,50') === 1200.5 && L.lerValorLimite('1.200') === 1200 && L.lerValorLimite('R$ 300') === 300, 'lê ponto de milhar e "R$"');
check(L.lerValorLimite('abc') === null && L.lerValorLimite('') === null && L.lerValorLimite(null) === null && L.lerValorLimite(-5) === null && L.lerValorLimite('1,2,3') === null, 'texto, vazio, negativo e lixo viram null');
check(L.lerValorLimite(1e12) === null && L.lerValorLimite(0) === 0, 'valor absurdo é recusado; zero é válido (fiado proibido)');

// ---- qual limite vale
const padrao = { limiteFiadoPadrao: 200 };
check(L.limiteDoCliente({}, {}).tipo === 'sem' && L.limiteDoCliente(null, null).tipo === 'sem', 'sem nada configurado: sem limite (app continua como era)');
check(L.limiteDoCliente({}, padrao).tipo === 'padrao' && L.limiteDoCliente({}, padrao).centavos === 20000, 'sem limite próprio: vale o padrão da loja');
check(L.limiteDoCliente({ limiteFiado: 500 }, padrao).tipo === 'proprio' && L.limiteDoCliente({ limiteFiado: 500 }, padrao).centavos === 50000, 'limite próprio ganha do padrão (mesmo sendo maior)');
check(L.limiteDoCliente({ limiteFiado: 50 }, padrao).centavos === 5000, 'limite próprio MENOR que o padrão também vale');
check(L.limiteDoCliente({ limiteFiado: '' }, padrao).tipo === 'padrao', 'limite próprio vazio segue o padrão');
check(L.limiteDoCliente({ fiadoSemLimite: true, limiteFiado: 10 }, padrao).tipo === 'sem', '"sem limite" do cliente ganha de tudo');
check(L.limiteDoCliente({ limiteFiado: 0 }, padrao).tipo === 'proprio' && L.limiteDoCliente({ limiteFiado: 0 }, padrao).centavos === 0, 'limite próprio 0 = fiado proibido (não cai no padrão)');
check(L.limiteDoCliente({}, { limiteFiadoPadrao: 0 }).tipo === 'sem' && L.limiteDoCliente({}, { limiteFiadoPadrao: '' }).tipo === 'sem', 'padrão 0 ou vazio = sem padrão');

// ---- a conta do bloqueio
const c1 = { id: 'c1', limiteFiado: 100 };
let a = L.analisarFiado({ cliente: c1, saldo: 0, novoFiado: 60 });
check(a.ok && a.estado === 'ok' && a.apos === 60 && a.disponivel === 100 && a.excesso === 0 && a.percentual === 60, 'R$ 60 de limite 100, devendo 0: passa (60%)');
a = L.analisarFiado({ cliente: c1, saldo: 50, novoFiado: 40 });
check(a.ok && a.estado === 'perto' && a.apos === 90 && a.disponivel === 50, 'devendo 50 + 40 = 90 de 100: passa, mas avisa que está perto');
a = L.analisarFiado({ cliente: c1, saldo: 50, novoFiado: 50 });
check(a.ok && a.estado === 'cheio' && a.apos === 100 && a.excesso === 0, 'exatamente no limite (100 de 100) ainda passa');
a = L.analisarFiado({ cliente: c1, saldo: 50, novoFiado: 50.01 });
check(!a.ok && a.estado === 'estoura' && a.excesso === 0.01 && a.apos === 100.01, 'um centavo acima do limite barra, e o excesso é de R$ 0,01 (sem erro de ponto flutuante)');
a = L.analisarFiado({ cliente: c1, saldo: 70, novoFiado: 80 });
check(!a.ok && a.excesso === 50 && a.disponivel === 30 && a.sugerido === 150, 'devendo 70 + 80: barra, passa 50, cabem 30 e o sugerido é 150 (arredonda para cima de R$ 10)');
a = L.analisarFiado({ cliente: c1, saldo: 0, novoFiado: 143 });
check(!a.ok && a.sugerido === 150, 'sugerido arredonda 143 para 150');
a = L.analisarFiado({ cliente: c1, saldo: 150, novoFiado: 0 });
check(a.ok && a.estado === 'estoura' && a.disponivel === 0, 'dívida já passa do limite (limite baixado depois): sem venda nova não barra nada, mas cabe R$ 0');
a = L.analisarFiado({ cliente: c1, saldo: 150, novoFiado: 1 });
check(!a.ok && a.disponivel === 0, 'dívida acima do limite: qualquer fiado novo é barrado');
a = L.analisarFiado({ cliente: { limiteFiado: 0 }, saldo: 0, novoFiado: 0.01 });
check(!a.ok && a.estado === 'estoura', 'limite 0: até R$ 0,01 de fiado é barrado');
a = L.analisarFiado({ cliente: { limiteFiado: 0 }, saldo: 0, novoFiado: 0 });
check(a.ok && a.estado === 'ok', 'limite 0 e nenhum fiado na venda: tudo certo (venda em dinheiro de quem não tem fiado)');
a = L.analisarFiado({ cliente: {}, settings: {}, saldo: 9999, novoFiado: 9999 });
check(a.ok && !a.limitado && a.estado === 'livre' && a.disponivel === null, 'sem limite: nunca barra, qualquer valor');
a = L.analisarFiado({ cliente: null, settings: padrao, saldo: 0, novoFiado: 250 });
check(!a.ok && a.tipo === 'padrao' && a.limite === 200, 'cliente novo (ainda sem cadastro) usa o padrão da loja');
a = L.analisarFiado({ cliente: c1, saldo: '10,10', novoFiado: '20,20' });
check(a.ok && a.apos === 30.3, 'aceita texto "10,10" + "20,20" = 30,30');
check(L.analisarFiado({ cliente: { limiteFiado: 0.3 }, saldo: 0.1, novoFiado: 0.2 }).ok, '0,10 + 0,20 cabe em 0,30 (o clássico 0.1+0.2 do ponto flutuante não atrapalha)');
a = L.analisarFiado({ cliente: c1, saldo: -20, novoFiado: -5 });
check(a.saldo === 0 && a.novoFiado === 0, 'saldo e fiado negativos viram zero');

// ---- o fiado de uma venda ainda não gravada
check(L.fiadoDaVenda({ formaPagamento: 'Fiado', valorTotal: 80 }) === 80 && L.fiadoDaVenda({ formaPagamento: 'Pix', valorTotal: 80 }) === 0, 'fiado da venda: tudo se for Fiado, zero nas outras formas');
check(L.fiadoDaVenda({ formaPagamento: 'Misto', valorTotal: 80, pagamentos: [{ forma: 'Pix', valor: 30 }, { forma: 'Fiado', valor: 50 }] }) === 50, 'venda dividida: só a parte Fiado conta');
check(L.fiadoDasVendas([{ formaPagamento: 'Fiado', valorTotal: 10.1 }, { formaPagamento: 'Fiado', valorTotal: 20.2 }, { formaPagamento: 'Pix', valorTotal: 5 }]) === 30.3, 'carrinho: soma só as linhas fiado (30,30)');

// ---- situação para a lista de clientes
check(L.situacaoDoCliente({}, {}, 500).nivel === 'nenhum', 'lista: cliente sem limite não mostra nada');
check(L.situacaoDoCliente(c1, {}, 10).nivel === 'ok' && L.situacaoDoCliente(c1, {}, 85).nivel === 'perto' && L.situacaoDoCliente(c1, {}, 100).nivel === 'cheio' && L.situacaoDoCliente(c1, {}, 130).nivel === 'cheio', 'lista: ok (10), perto (85), cheio (100) e cheio acima do limite (130)');
check(L.situacaoDoCliente({ limiteFiado: 0 }, {}, 0).nivel === 'ok', 'lista: limite 0 sem dívida não acusa "cheio"');

// ---- aumentar / definir limite
let r = L.definirLimite(c1, 250, {}, { data: '2026-12-04', hora: '09:00', por: 'Dono' });
check(r.ok && r.cliente.limiteFiado === 250 && r.cliente.fiadoSemLimite === false && r.cliente.historicoLimite.length === 1 && r.cliente.historicoLimite[0].de === '100' && r.cliente.historicoLimite[0].para === '250' && r.cliente.historicoLimite[0].por === 'Dono', 'aumentar para 250: grava e anota no histórico (de 100 para 250, por quem)');
check(c1.limiteFiado === 100 && !c1.historicoLimite, 'o cliente original não é alterado (devolve um novo)');
r = L.definirLimite(c1, '300,50', {});
check(r.ok && r.cliente.limiteFiado === 300.5, 'aceita texto ao aumentar');
check(L.definirLimite(c1, 'abc', {}).erro === 'valor' && L.definirLimite(c1, -1, {}).erro === 'valor' && L.definirLimite(c1, '', {}).erro === 'valor' && L.definirLimite(null, 10, {}).erro === 'cliente', 'valor inválido ou cliente inexistente é recusado');
r = L.definirLimite(c1, { semLimite: true }, {});
check(r.ok && r.cliente.fiadoSemLimite === true && L.limiteDoCliente(r.cliente, padrao).tipo === 'sem' && r.cliente.historicoLimite[0].para === 'sem limite', 'liberar sem limite: nunca mais barra e fica no histórico');
r = L.definirLimite(c1, 100, {});
check(r.ok && !r.cliente.historicoLimite, 'definir o mesmo valor não polui o histórico');
let cc = { id: 'x', limiteFiado: 1 };
for (let i = 2; i <= 30; i++) cc = L.definirLimite(cc, i, {}).cliente;
check(cc.historicoLimite.length === 20 && cc.historicoLimite[19].para === '30', 'histórico guarda só os últimos 20');
r = L.definirLimite({ id: 'y' }, 400, padrao);
check(r.cliente.historicoLimite[0].de === '200' && r.cliente.historicoLimite[0].para === '400', 'histórico mostra o padrão da loja como "de" quando o cliente não tinha limite próprio');

// ---- formulário do cliente
check(L.camposDoFormulario({ limiteFiado: '', fiadoSemLimite: false }).campos.limiteFiado === '' && L.camposDoFormulario({ limiteFiado: '', fiadoSemLimite: false }).campos.fiadoSemLimite === false, 'formulário vazio: segue o padrão');
check(L.camposDoFormulario({ limiteFiado: '150,5', fiadoSemLimite: false }).campos.limiteFiado === 150.5, 'formulário: "150,5" vira 150,50');
check(L.camposDoFormulario({ limiteFiado: '150', fiadoSemLimite: true }).campos.fiadoSemLimite === true && L.camposDoFormulario({ limiteFiado: '150', fiadoSemLimite: true }).campos.limiteFiado === '', 'formulário: "sem limite" marcado ignora o valor');
check(L.camposDoFormulario({ limiteFiado: 'abc', fiadoSemLimite: false }).ok === false && L.camposDoFormulario({ limiteFiado: '0', fiadoSemLimite: false }).campos.limiteFiado === 0, 'formulário: texto inválido recusa; "0" é aceito (fiado proibido)');
check(L.padraoDoFormulario('').valor === 0 && L.padraoDoFormulario('200').valor === 200 && L.padraoDoFormulario('x').ok === false, 'padrão da loja: vazio = 0, número aceito, lixo recusado');

// ---- mudança feita pelo formulário também vai para o histórico
const antes = { id: 'z', limiteFiado: 100 };
const depois = L.registrarMudanca(antes, { ...antes, limiteFiado: 80 }, {}, { data: '2026-12-04', hora: '10:00', por: 'Dono' });
check(depois.historicoLimite.length === 1 && depois.historicoLimite[0].de === '100' && depois.historicoLimite[0].para === '80', 'editar o cliente e baixar o limite (100 → 80) também entra no histórico');
check(L.registrarMudanca(antes, { ...antes, obs: 'oi' }, {}, {}).historicoLimite === undefined, 'editar outro campo não mexe no histórico');

console.log(`\n${ok} OK, ${falhas} falhas`);
process.exit(falhas ? 1 : 0);
