// Envio DIRETO de orçamento pelo WhatsApp Business (API oficial da Meta). Regras puras: quem chama entrega o usuário já
// autenticado, o `fetch` e o acesso ao banco. Assim o mesmo código roda na Edge Function do Supabase e nos testes.
// O token do WhatsApp fica só no servidor (tabela sem acesso pelo app) e NUNCA volta em nenhuma resposta.
export const VERSAO_GRAPH = 'v23.0';
export const LIMITE_POR_HORA = 60;
export const MAX_PDF_BASE64 = 6_000_000;   // ~4,5 MB de PDF

const so = (s) => String(s == null ? '' : s);
export const soDigitos = (s) => so(s).replace(/\D/g, '');
// Mesma regra do app (orcamentos.js): sem 55 na frente, acrescenta; curto demais = inválido.
export function normalizarTelefone(tel) { const d = soDigitos(tel); if (d.length < 10 || d.length > 15) return ''; return d.startsWith('55') && d.length >= 12 ? d : (d.length <= 11 ? '55' + d : d); }
const limpar = (s, max) => so(s).replace(/[\r\n\t]+/g, ' ').replace(/ {2,}/g, ' ').trim().slice(0, max);
// Parâmetro de modelo da Meta: sem quebra de linha, sem 4+ espaços seguidos, nunca vazio.
const param = (s, max = 200) => ({ type: 'text', text: limpar(s, max) || '-' });

// Códigos de erro da Meta → chave que a tela traduz.
export function traduzirErroMeta(e) {
  const c = Number(e && e.code), sub = Number(e && e.error_subcode);
  if (c === 190 || c === 102 || sub === 463 || sub === 467) return 'token';
  if (c === 131047) return 'janela';
  if (c === 131030) return 'numero_nao_permitido';
  if (c === 131026) return 'nao_entregavel';
  if (c === 132001) return 'modelo_inexistente';
  if (c === 132000 || c === 132005 || c === 132007 || c === 132012 || c === 132015 || c === 132016) return 'modelo_parametros';
  if (c === 130429 || c === 131056 || c === 80007 || c === 4 || c === 17) return 'muitas';
  if (c === 131031 || c === 131042 || c === 131053) return 'conta';
  if (c === 100) return 'pedido_invalido';
  return 'meta';
}
const respostaErro = (e) => ({ ok: false, erro: traduzirErroMeta(e), codigo: e && e.code != null ? e.code : null, detalhe: limpar((e && (e.error_data && e.error_data.details || e.message)) || '', 300) });

async function graph(fetchFn, conta, caminho, init = {}) {
  let r; try { r = await fetchFn(`https://graph.facebook.com/${VERSAO_GRAPH}/${caminho}`, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${conta.token}` } }); } catch (e) { return { ok: false, erro: 'rede_meta' }; }
  let j = null; try { j = await r.json(); } catch (e) { j = null; }
  if (!r.ok || (j && j.error)) return respostaErro(j && j.error ? j.error : { code: r.status, message: 'HTTP ' + r.status });
  return { ok: true, dados: j || {} };
}

function validarConta(d) {
  const phone = soDigitos(d && d.phoneNumberId), token = so(d && d.token).trim(), modelo = so(d && d.modelo).trim(), idioma = so(d && d.idioma).trim() || 'pt_BR';
  if (phone.length < 5 || phone.length > 30) return { erro: 'phone_id' };
  if (token.length < 20 || token.length > 1000 || /\s/.test(token)) return { erro: 'token_formato' };
  if (modelo && !/^[a-z0-9_]{1,512}$/.test(modelo)) return { erro: 'modelo_nome' };
  if (!/^[a-z]{2,3}(_[A-Za-z]{2,4})?$/.test(idioma)) return { erro: 'idioma' };
  return { conta: { phone_number_id: phone, token, modelo, idioma } };
}

// pedido: { acao, ... }. env: { usuarioId, fetch, agora?, db }
// db: { lerConta(), salvarConta(c), removerConta(), contarEnvios(desdeISO), registrarEnvio(r) }
export async function tratar(pedido, env) {
  const p = pedido || {}; const { db, fetch: fetchFn } = env; const agora = env.agora ? env.agora() : new Date();
  if (p.acao === 'status') {
    const c = await db.lerConta(); if (!c) return { ok: true, configurado: false };
    return { ok: true, configurado: true, modelo: c.modelo || '', idioma: c.idioma || 'pt_BR', numero: c.numero_exibido || '', nome: c.nome_verificado || '' };
  }
  if (p.acao === 'remover') { await db.removerConta(); return { ok: true, configurado: false }; }
  if (p.acao === 'salvar') {
    const v = validarConta(p); if (v.erro) return { ok: false, erro: v.erro };
    // confere de verdade com a Meta antes de guardar (token errado / número errado aparece já aqui)
    const g = await graph(fetchFn, v.conta, `${v.conta.phone_number_id}?fields=display_phone_number,verified_name`); if (!g.ok) return { ok: false, erro: g.erro === 'meta' || g.erro === 'pedido_invalido' ? 'credenciais' : g.erro, codigo: g.codigo, detalhe: g.detalhe };
    const conta = { ...v.conta, numero_exibido: limpar(g.dados.display_phone_number, 40), nome_verificado: limpar(g.dados.verified_name, 80) };
    await db.salvarConta(conta); return { ok: true, configurado: true, modelo: conta.modelo, idioma: conta.idioma, numero: conta.numero_exibido, nome: conta.nome_verificado };
  }
  if (p.acao === 'enviar') {
    const conta = await db.lerConta(); if (!conta) return { ok: false, erro: 'nao_configurado' };
    const para = normalizarTelefone(p.telefone); if (!para) return { ok: false, erro: 'telefone' };
    const b64 = so(p.pdf && p.pdf.base64); if (!b64) return { ok: false, erro: 'pdf' }; if (b64.length > MAX_PDF_BASE64) return { ok: false, erro: 'pdf_grande' };
    let bytes; try { const bin = atob(b64); bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); } catch (e) { return { ok: false, erro: 'pdf' }; }
    if (String.fromCharCode(...bytes.slice(0, 5)) !== '%PDF-') return { ok: false, erro: 'pdf' };
    const desde = new Date(agora.getTime() - 3600_000).toISOString();
    if ((await db.contarEnvios(desde)) >= LIMITE_POR_HORA) return { ok: false, erro: 'limite' };
    const nomeArq = (limpar(p.pdf && p.pdf.nome, 80).replace(/[^A-Za-z0-9._-]+/g, '-') || 'orcamento') .replace(/(\.pdf)?$/i, '.pdf');
    const registrar = (ok, codigo) => db.registrarEnvio({ telefone_fim: para.slice(-4), ok, codigo: codigo == null ? '' : String(codigo), modelo: !!conta.modelo });
    // 1) sobe o PDF para a Meta
    const form = new FormData(); form.append('messaging_product', 'whatsapp'); form.append('type', 'application/pdf'); form.append('file', new Blob([bytes], { type: 'application/pdf' }), nomeArq);
    const up = await graph(fetchFn, conta, `${conta.phone_number_id}/media`, { method: 'POST', body: form }); if (!up.ok) { await registrar(false, up.codigo || up.erro); return up; }
    const mediaId = up.dados.id; if (!mediaId) { await registrar(false, 'sem_media'); return { ok: false, erro: 'meta' }; }
    // 2) manda a mensagem: com modelo aprovado (vale a qualquer hora) ou, sem modelo, o PDF com legenda (só dentro da janela de 24 h)
    const base = { messaging_product: 'whatsapp', recipient_type: 'individual', to: para };
    const corpo = conta.modelo
      ? { ...base, type: 'template', template: { name: conta.modelo, language: { code: conta.idioma || 'pt_BR' }, components: [
          { type: 'header', parameters: [{ type: 'document', document: { id: mediaId, filename: nomeArq } }] },
          { type: 'body', parameters: [param(so(p.nome).split(' ')[0] || 'cliente', 60), param(p.numero, 30), param(p.loja, 80), param(p.total, 30), param(p.validade, 30)] },
        ] } }
      : { ...base, type: 'document', document: { id: mediaId, filename: nomeArq, caption: so(p.texto).replace(/\r/g, '').trim().slice(0, 1000) } };
    const env2 = await graph(fetchFn, conta, `${conta.phone_number_id}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });
    if (!env2.ok) { await registrar(false, env2.codigo || env2.erro); return { ...env2, via: conta.modelo ? 'modelo' : 'documento' }; }
    const idMsg = env2.dados.messages && env2.dados.messages[0] && env2.dados.messages[0].id || '';
    await registrar(true, ''); return { ok: true, id: idMsg, via: conta.modelo ? 'modelo' : 'documento' };
  }
  return { ok: false, erro: 'acao' };
}
