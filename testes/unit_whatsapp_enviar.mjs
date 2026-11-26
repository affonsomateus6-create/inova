// Função de envio direto pelo WhatsApp Business (supabase/functions/whatsapp-enviar/logica.mjs) com a Meta SIMULADA (fetch falso).
import { tratar, normalizarTelefone, traduzirErroMeta, LIMITE_POR_HORA, VERSAO_GRAPH } from '../supabase/functions/whatsapp-enviar/logica.mjs';
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const J = JSON.stringify; const TOKEN = 'EAAG' + 'x'.repeat(40);
const pdfB64 = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n').toString('base64');
function mundo({ meta = {}, conta = null, envios = 0 } = {}) {
  const w = { conta, envios: [], chamadas: [], contagem: envios, removida: false };
  const fetch = async (url, init = {}) => {
    const corpo = init.body instanceof FormData ? { form: Object.fromEntries([...init.body.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : { nome: v.name, tipo: v.type, tam: v.size }])) } : init.body ? JSON.parse(init.body) : null;
    w.chamadas.push({ url, metodo: init.method || 'GET', auth: init.headers && init.headers.Authorization, corpo });
    const res = (status, j) => ({ ok: status < 400, status, json: async () => j });
    if (meta.rede) throw new Error('queda');
    if (init.headers.Authorization !== 'Bearer ' + TOKEN) return res(401, { error: { code: 190, message: 'Invalid OAuth access token.' } });
    if (/\/media$/.test(url)) return meta.upload ? res(400, meta.upload) : res(200, { id: 'MEDIA1' });
    if (/\/messages$/.test(url)) { if (meta.mensagem) return res(400, meta.mensagem); return res(200, { messages: [{ id: 'wamid.ABC' }] }); }
    return res(200, { display_phone_number: '+55 11 90000-1111', verified_name: 'Mercadinho Bom Preço' });
  };
  const db = { lerConta: async () => w.conta, salvarConta: async (c) => { w.conta = { ...c }; }, removerConta: async () => { w.conta = null; w.removida = true; }, contarEnvios: async () => w.contagem + w.envios.length, registrarEnvio: async (r) => { w.envios.push(r); } };
  return { w, env: { usuarioId: 'u1', fetch, db } };
}
const contaOk = { phone_number_id: '105500000000001', token: TOKEN, modelo: '', idioma: 'pt_BR', numero_exibido: '+55 11 90000-1111' };
const pedidoEnvio = (extra = {}) => ({ acao: 'enviar', telefone: '(11) 98888-7777', nome: 'Maria Souza', numero: 'ORC-0001', loja: 'Mercadinho Bom Preço', total: 'R$ 49,50', validade: '30/11/2026', texto: 'Olá Maria!\nSegue o orçamento.', pdf: { base64: pdfB64, nome: 'ORC-0001-Maria-Souza.pdf' }, ...extra });

check(normalizarTelefone('(11) 98888-7777') === '5511988887777' && normalizarTelefone('5511988887777') === '5511988887777' && normalizarTelefone('+55 11 98888-7777') === '5511988887777' && normalizarTelefone('123') === '' && normalizarTelefone('') === '' && normalizarTelefone('1'.repeat(16)) === '', 'telefone: 55 + DDD + número; curto ou longo demais = inválido');
check(VERSAO_GRAPH.startsWith('v') && LIMITE_POR_HORA > 0, 'versão da API e limite por hora definidos');
check(traduzirErroMeta({ code: 190 }) === 'token' && traduzirErroMeta({ code: 131047 }) === 'janela' && traduzirErroMeta({ code: 131030 }) === 'numero_nao_permitido' && traduzirErroMeta({ code: 132001 }) === 'modelo_inexistente' && traduzirErroMeta({ code: 132000 }) === 'modelo_parametros' && traduzirErroMeta({ code: 130429 }) === 'muitas' && traduzirErroMeta({ code: 999999 }) === 'meta', 'erros da Meta viram chaves que a tela traduz (token, janela de 24 h, número não permitido, modelo...)');

{ // status / conectar / desconectar
  const m = mundo(); let r = await tratar({ acao: 'status' }, m.env); check(r.ok && r.configurado === false, 'sem conexão: status "não configurado"');
  r = await tratar({ acao: 'salvar', phoneNumberId: '105500000000001', token: 'curto' }, m.env); check(!r.ok && r.erro === 'token_formato' && m.w.conta === null && m.w.chamadas.length === 0, 'token curto: recusado antes de falar com a Meta');
  r = await tratar({ acao: 'salvar', phoneNumberId: 'abc', token: TOKEN }, m.env); check(r.erro === 'phone_id', 'ID do número inválido: recusado');
  r = await tratar({ acao: 'salvar', phoneNumberId: '105500000000001', token: TOKEN, modelo: 'Orçamento Enviado' }, m.env); check(r.erro === 'modelo_nome', 'nome do modelo precisa ser minúsculo/sem acento (regra da Meta)');
  r = await tratar({ acao: 'salvar', phoneNumberId: '105500000000001', token: 'EAAG' + 'y'.repeat(40) }, m.env); check(!r.ok && r.erro === 'token' && m.w.conta === null, 'token errado: a Meta recusa (190) e NADA é salvo');
  r = await tratar({ acao: 'salvar', phoneNumberId: '105500000000001', token: TOKEN, modelo: 'orcamento_enviado', idioma: 'pt_BR' }, m.env);
  check(r.ok && r.configurado && r.numero === '+55 11 90000-1111' && r.nome === 'Mercadinho Bom Preço' && r.modelo === 'orcamento_enviado' && m.w.conta.token === TOKEN, 'credenciais certas: confere com a Meta, guarda e devolve número e nome verificado');
  check(!J(r).includes(TOKEN) && !J(await tratar({ acao: 'status' }, m.env)).includes(TOKEN), 'o token NUNCA aparece nas respostas');
  check(m.w.chamadas[m.w.chamadas.length - 1].url.includes('/105500000000001?fields=display_phone_number') && m.w.chamadas[m.w.chamadas.length - 1].auth === 'Bearer ' + TOKEN && m.w.chamadas.every(c => !c.url.includes(TOKEN)), 'a conferência usa o token no cabeçalho Authorization (nunca na URL)');
  r = await tratar({ acao: 'remover' }, m.env); check(r.ok && !r.configurado && m.w.removida && (await tratar({ acao: 'status' }, m.env)).configurado === false, 'desconectar apaga o token');
  check((await tratar({ acao: 'xyz' }, m.env)).erro === 'acao' && (await tratar(null, m.env)).erro === 'acao', 'ação desconhecida é recusada');
}
{ // envio sem modelo: PDF com legenda
  const m = mundo({ conta: { ...contaOk } }); const r = await tratar(pedidoEnvio(), m.env);
  check(r.ok && r.id === 'wamid.ABC' && r.via === 'documento', 'envio sem modelo: manda o PDF com legenda e devolve o id da mensagem');
  const up = m.w.chamadas[0], msg = m.w.chamadas[1];
  check(up.url.endsWith('/105500000000001/media') && up.corpo.form.messaging_product === 'whatsapp' && up.corpo.form.type === 'application/pdf' && up.corpo.form.file.nome === 'ORC-0001-Maria-Souza.pdf' && up.corpo.form.file.tipo === 'application/pdf' && up.corpo.form.file.tam === Buffer.from(pdfB64, 'base64').length, 'sobe o PDF (application/pdf, mesmo tamanho, nome certo) para a Meta');
  check(msg.corpo.document.caption.includes('\n') && msg.url.endsWith('/105500000000001/messages') && msg.corpo.to === '5511988887777' && msg.corpo.type === 'document' && msg.corpo.document.id === 'MEDIA1' && msg.corpo.document.filename === 'ORC-0001-Maria-Souza.pdf' && msg.corpo.document.caption.includes('Olá Maria!') && msg.corpo.messaging_product === 'whatsapp', 'mensagem: documento do PDF enviado para 5511988887777 com a legenda', J(msg.corpo));
  check(m.w.envios.length === 1 && m.w.envios[0].ok === true && m.w.envios[0].telefone_fim === '7777' && !J(m.w.envios[0]).includes('Maria') && !J(m.w.envios[0]).includes('8888'), 'registra o envio sem guardar o telefone inteiro nem o conteúdo (só os 4 últimos dígitos)');
}
{ // envio com modelo aprovado
  const m = mundo({ conta: { ...contaOk, modelo: 'orcamento_enviado' } }); const r = await tratar(pedidoEnvio({ nome: 'Maria Souza', loja: 'Loja\ncom\nquebra' }), m.env); const t = m.w.chamadas[1].corpo;
  check(r.ok && r.via === 'modelo' && t.type === 'template' && t.template.name === 'orcamento_enviado' && t.template.language.code === 'pt_BR', 'com modelo: manda como mensagem de modelo (vale fora da janela de 24 h)');
  const [h, b] = t.template.components;
  check(h.type === 'header' && h.parameters[0].type === 'document' && h.parameters[0].document.id === 'MEDIA1' && h.parameters[0].document.filename.endsWith('.pdf'), 'cabeçalho do modelo = o PDF enviado');
  check(b.type === 'body' && b.parameters.map(x => x.text).join('|') === 'Maria|ORC-0001|Loja com quebra|R$ 49,50|30/11/2026', 'corpo do modelo: {{1}} nome, {{2}} número, {{3}} loja, {{4}} total, {{5}} validade (sem quebra de linha)', J(b.parameters));
  const m2 = mundo({ conta: { ...contaOk, modelo: 'm' } }); await tratar(pedidoEnvio({ loja: '', validade: '' }), m2.env); check(m2.w.chamadas[1].corpo.template.components[1].parameters.every(x => x.text.length > 0), 'campo vazio vira "-" (a Meta recusa parâmetro vazio)');
}
{ // erros no envio
  let m = mundo(); let r = await tratar(pedidoEnvio(), m.env); check(!r.ok && r.erro === 'nao_configurado' && m.w.chamadas.length === 0, 'sem conta conectada: recusa sem chamar a Meta');
  m = mundo({ conta: { ...contaOk } }); r = await tratar(pedidoEnvio({ telefone: '12' }), m.env); check(r.erro === 'telefone' && m.w.chamadas.length === 0, 'telefone inválido: recusa sem chamar a Meta');
  r = await tratar(pedidoEnvio({ pdf: { base64: Buffer.from('não é pdf').toString('base64'), nome: 'a.pdf' } }), m.env); check(r.erro === 'pdf' && m.w.chamadas.length === 0, 'arquivo que não é PDF: recusado');
  r = await tratar(pedidoEnvio({ pdf: { base64: '@@@', nome: 'a.pdf' } }), m.env); check(r.erro === 'pdf', 'base64 inválido: recusado');
  r = await tratar(pedidoEnvio({ pdf: { base64: 'A'.repeat(6_000_001), nome: 'a.pdf' } }), m.env); check(r.erro === 'pdf_grande' && m.w.chamadas.length === 0, 'PDF grande demais: recusado');
  r = await tratar(pedidoEnvio({ pdf: undefined }), m.env); check(r.erro === 'pdf', 'sem PDF: recusado');
  m = mundo({ conta: { ...contaOk }, meta: { mensagem: { error: { code: 131047, message: 'Re-engagement message' } } } }); r = await tratar(pedidoEnvio(), m.env);
  check(!r.ok && r.erro === 'janela' && r.codigo === 131047 && m.w.envios[0].ok === false && m.w.envios[0].codigo === '131047', 'fora da janela de 24 h sem modelo: erro "janela" (a tela explica) e a falha fica registrada');
  m = mundo({ conta: { ...contaOk }, meta: { mensagem: { error: { code: 131030, message: 'x', error_data: { details: 'Recipient phone number not in allowed list' } } } } }); r = await tratar(pedidoEnvio(), m.env); check(r.erro === 'numero_nao_permitido' && r.detalhe.includes('allowed list'), 'número fora da lista de teste da Meta: erro claro com o detalhe');
  m = mundo({ conta: { ...contaOk, modelo: 'inexistente' }, meta: { mensagem: { error: { code: 132001, message: 'Template name does not exist' } } } }); r = await tratar(pedidoEnvio(), m.env); check(r.erro === 'modelo_inexistente' && r.via === 'modelo', 'modelo que não existe/aprovado: erro claro');
  m = mundo({ conta: { ...contaOk }, meta: { upload: { error: { code: 100, message: 'bad' } } } }); r = await tratar(pedidoEnvio(), m.env); check(!r.ok && m.w.chamadas.length === 1 && m.w.envios[0].ok === false, 'falha ao subir o PDF: para aí (não tenta mandar mensagem)');
  m = mundo({ conta: { ...contaOk }, meta: { rede: true } }); r = await tratar(pedidoEnvio(), m.env); check(!r.ok && r.erro === 'rede_meta', 'Meta fora do ar: erro de rede tratado, sem travar');
  m = mundo({ conta: { ...contaOk, token: 'EAAG' + 'z'.repeat(40) } }); r = await tratar(pedidoEnvio(), m.env); check(r.erro === 'token', 'token vencido/revogado no meio do uso: erro "token"');
  m = mundo({ conta: { ...contaOk }, envios: LIMITE_POR_HORA }); r = await tratar(pedidoEnvio(), m.env); check(r.erro === 'limite' && m.w.chamadas.length === 0, `limite de ${LIMITE_POR_HORA} envios por hora: recusa sem chamar a Meta`);
  m = mundo({ conta: { ...contaOk }, envios: LIMITE_POR_HORA - 1 }); r = await tratar(pedidoEnvio(), m.env); check(r.ok, 'um a menos que o limite ainda envia');
}
console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
