// Checkout do AbacatePay (criado PELO SERVIDOR) e criação dos 9 produtos, com a API do AbacatePay SIMULADA.
import { criarApiAbacate } from '../supabase/functions/abacatepay-checkout/abacate.mjs';
import { iniciarCheckoutAbacate, erroDe } from '../supabase/functions/abacatepay-checkout/logica.mjs';
import { sincronizarProdutos, externalIdProduto } from '../supabase/functions/abacatepay-setup/logica.mjs';
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const TOK = 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4';
const info = { token: TOK, produto: 'prod_Qdznk01YDTJmLjDwR0ZGGjN1', plano: 'medio', ciclo: 'anual', nome_plano: 'Médio', valor_centavos: 89712, email: 'ana@loja.com', nome: 'Ana Souza', telefone: '11988887766' };

// servidor AbacatePay de mentira: guarda as chamadas e responde no formato { data, error, success }
function servidor({ clienteFalha = 0, urlAssinatura = 'https://app.abacatepay.com/pay/bill_XYZ', assinaturaErro = null } = {}) {
  const chamadas = []; let falhasCliente = clienteFalha; const produtos = {};
  const fetchImpl = async (url, init) => {
    const u = new URL(url); const corpo = init.body ? JSON.parse(init.body) : null; chamadas.push({ metodo: init.method, caminho: u.pathname + u.search, corpo, auth: init.headers.Authorization });
    const res = (status, j) => ({ ok: status < 400, status, json: async () => j });
    if (u.pathname === '/v2/customers/create') { if (falhasCliente-- > 0) return res(400, { success: false, data: null, error: 'Invalid cellphone' }); return res(200, { success: true, error: null, data: { id: 'cust_1', email: corpo.email } }); }
    if (u.pathname === '/v2/subscriptions/create') return assinaturaErro ? res(400, { success: false, data: null, error: assinaturaErro }) : res(200, { success: true, error: null, data: { id: 'bill_XYZ', url: urlAssinatura, status: 'PENDING' } });
    if (u.pathname === '/v2/products/get') { const p = produtos[u.searchParams.get('externalId')]; return p ? res(200, { success: true, error: null, data: p }) : res(404, { success: false, data: null, error: 'Product not found' }); }
    if (u.pathname === '/v2/products/create') { if (produtos[corpo.externalId]) return res(400, { success: false, data: null, error: 'Product with externalId already exists' }); const p = { id: 'prod_' + corpo.externalId.replace(/-/g, ''), ...corpo }; produtos[corpo.externalId] = p; return res(200, { success: true, error: null, data: p }); }
    return res(404, { success: false, error: 'rota' });
  };
  return { chamadas, produtos, api: criarApiAbacate({ chaveApi: 'abc_dev_segredo', fetchImpl }) };
}

{ // fluxo feliz
  const s = servidor(); const salvos = [];
  const r = await iniciarCheckoutAbacate({ info, api: s.api, siteUrl: 'https://inova-blue.vercel.app/', salvar: async (x) => salvos.push(x) });
  check(r.ok && r.url === 'https://app.abacatepay.com/pay/bill_XYZ' && r.plano === 'medio' && r.ciclo === 'anual' && r.valor_centavos === 89712, 'devolve o link de pagamento do AbacatePay com plano, ciclo e valor');
  const [c1, c2] = s.chamadas;
  check(c1.caminho === '/v2/customers/create' && c1.corpo.email === 'ana@loja.com' && c1.corpo.name === 'Ana Souza' && c1.auth === 'Bearer abc_dev_segredo', 'cria/atualiza o cliente com o e-mail da conta (Bearer com a chave secreta do servidor)');
  check(c2.caminho === '/v2/subscriptions/create' && c2.corpo.items.length === 1 && c2.corpo.items[0].id === info.produto && c2.corpo.items[0].quantity === 1 && c2.corpo.customerId === 'cust_1', 'checkout de assinatura: UM item (o produto do plano+ciclo) e o cliente');
  check(c2.corpo.externalId === TOK && c2.corpo.metadata.token === TOK && c2.corpo.methods[0] === 'CARD', 'o token do banco vai como externalId (é ele que o webhook devolve para achar quem pagou)');
  check(c2.corpo.completionUrl === 'https://inova-blue.vercel.app/?assinatura=retorno' && c2.corpo.returnUrl === 'https://inova-blue.vercel.app/?assinatura=voltar', 'a pessoa volta para o NOSSO domínio depois de pagar (a volta nunca libera nada)');
  check(salvos.length === 1 && salvos[0].token === TOK && salvos[0].checkoutId === 'bill_XYZ' && salvos[0].clienteId === 'cust_1', 'guarda bill_ e cust_ no checkout (segunda forma de achar o cliente no webhook)');
}
{ // telefone inválido: tenta de novo só com o e-mail
  const s = servidor({ clienteFalha: 1 }); const r = await iniciarCheckoutAbacate({ info, api: s.api, siteUrl: 'https://x.app', salvar: async () => {} });
  check(r.ok && s.chamadas.filter((c) => c.caminho === '/v2/customers/create').length === 2 && Object.keys(s.chamadas[1].corpo).join() === 'email', 'telefone/nome recusados: repete o cadastro do cliente só com o e-mail');
}
{ // falhas
  const s = servidor({ urlAssinatura: 'https://evil.com/pay' }); let r = await iniciarCheckoutAbacate({ info, api: s.api, siteUrl: 'https://x.app', salvar: async () => {} });
  check(!r.ok && r.erro === 'gateway', 'link que não é do AbacatePay é recusado');
  r = await iniciarCheckoutAbacate({ info, api: servidor({ assinaturaErro: 'Product not found' }).api, salvar: async () => {} }); check(!r.ok && r.erro === 'gateway', 'erro do AbacatePay ao criar a assinatura: "gateway" (sem vazar detalhes)');
  r = await iniciarCheckoutAbacate({ info, api: servidor({ clienteFalha: 9 }).api, salvar: async () => {} }); check(!r.ok && r.erro === 'gateway', 'cliente não criado: não segue');
  r = await iniciarCheckoutAbacate({ info, api: criarApiAbacate({ chaveApi: '' }), salvar: async () => {} }); check(!r.ok && r.erro === 'checkout_nao_configurado', 'sem ABACATEPAY_API_KEY: "pagamento não configurado" (nada é cobrado)');
  const s2 = servidor(); r = await iniciarCheckoutAbacate({ info: { ...info, produto: '' }, api: s2.api, salvar: async () => {} }); check(!r.ok && r.erro === 'checkout_nao_configurado' && !s2.chamadas.length, 'plano sem produto cadastrado: não chama o AbacatePay');
  r = await iniciarCheckoutAbacate({ info: { ...info, produto: "prod_x'; drop" }, api: s2.api, salvar: async () => {} }); check(!r.ok && !s2.chamadas.length, 'ID de produto com formato estranho é recusado');
  r = await iniciarCheckoutAbacate({ info: { ...info, email: null }, api: s2.api, salvar: async () => {} }); check(!r.ok && r.erro === 'sem_email', 'conta sem e-mail: recusa');
  r = await iniciarCheckoutAbacate({ info, api: servidor().api, siteUrl: 'https://x.app', salvar: async () => { throw new Error('banco fora'); } }); check(r.ok, 'falha ao gravar bill_/cust_ não derruba o checkout (o webhook ainda acha pelo token)');
}
check(erroDe('checkout_nao_configurado') === 'checkout_nao_configurado' && erroDe('muitas_tentativas') === 'muitas_tentativas' && erroDe('plano_invalido') === 'plano_invalido' && erroDe('nao_autenticado') === 'login' && erroDe('qualquer coisa') === 'interno', 'erros do banco viram códigos que o app traduz');

{ // criação dos 9 produtos
  const linhas = ['inicial', 'medio', 'avancado'].flatMap((plano, i) => [['mensal', [4700, 8900, 13700][i]], ['semestral', [25662, 48594, 74802][i]], ['anual', [47376, 89712, 138096][i]]].map(([ciclo, v]) => ({ plano, ciclo, valor_centavos: v })));
  const s = servidor(); const gravados = {}; let r = await sincronizarProdutos({ api: s.api, linhas, salvar: async ({ plano, ciclo, produto }) => { gravados[plano + '/' + ciclo] = produto; } });
  check(r.ok && r.itens.length === 9 && r.itens.every((x) => x.situacao === 'criado') && Object.keys(gravados).length === 9, 'cria os 9 produtos (3 planos x 3 ciclos) e grava os IDs nos planos');
  const p = s.produtos[externalIdProduto('avancado', 'anual')];
  check(p.price === 138096 && p.cycle === 'ANNUALLY' && p.currency === 'BRL' && s.produtos['inova-inicial-mensal'].cycle === 'MONTHLY' && s.produtos['inova-medio-semestral'].cycle === 'SEMIANNUALLY', 'preço em centavos do banco e ciclo certo (MONTHLY / SEMIANNUALLY / ANNUALLY)');
  const antes = s.chamadas.length; r = await sincronizarProdutos({ api: s.api, linhas, salvar: async () => {} });
  check(r.ok && r.itens.every((x) => x.situacao === 'reaproveitado') && s.chamadas.slice(antes).every((c) => c.metodo === 'GET'), 'rodar de novo reaproveita os produtos (não duplica)');
  s.produtos['inova-medio-mensal'].price = 1; r = await sincronizarProdutos({ api: s.api, linhas, salvar: async () => {} });
  check(r.itens.find((x) => x.plano === 'medio' && x.ciclo === 'mensal').aviso === 'preco_diferente_do_cadastro', 'produto existente com preço diferente do cadastro: avisa');
  const s3 = servidor(); s3.api.criarProduto = async () => ({ ok: false, erro: 'Invalid cycle' }); r = await sincronizarProdutos({ api: s3.api, linhas: linhas.slice(0, 2), salvar: async () => {} });
  check(!r.ok && r.itens.every((x) => x.situacao === 'erro' && x.erro), 'erro ao criar produto: relata item a item');
}
console.log(`\n${ok} ok, ${falhas} falhas`); process.exit(falhas ? 1 : 0);
