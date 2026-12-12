// E-mail de boas-vindas (Resend): o código REAL da Edge Function (supabase/functions/enviar-email) com um Resend e um banco simulados.
import { tratar, PADROES } from '../supabase/functions/enviar-email/logica.mjs';
import { MODELOS } from '../supabase/functions/enviar-email/modelos.mjs';
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const U = { id: 'u1', email: 'ana@teste.com', nome: 'Ana Souza' };
const bd = () => { const S = new Set(); return { S, async jaEnviou(u, t) { return S.has(u + t); }, async registrar(u, t, id) { S.add(u + t); S.id = id; } }; };
const resend = (status = 200, corpo = { id: 're_123' }) => { const chamadas = []; const f = async (url, init) => { chamadas.push({ url, init, body: JSON.parse(init.body) }); return { ok: status < 300, status, json: async () => corpo }; }; f.chamadas = chamadas; return f; };
const env = { RESEND_API_KEY: 're_chave' };

(async () => {
  let d = bd(), f = resend();
  let r = await tratar({ tipo: 'boas_vindas' }, { usuario: U, env, fetch: f, db: d });
  check(r.ok === true && f.chamadas.length === 1, 'boas-vindas: envia 1 e-mail pelo Resend', JSON.stringify(r));
  const c = f.chamadas[0];
  check(c.url === 'https://api.resend.com/emails' && c.init.headers.Authorization === 'Bearer re_chave', 'chama a API do Resend com a chave do servidor');
  check(JSON.stringify(c.body.to) === '["ana@teste.com"]', 'vai só para o e-mail da própria pessoa logada');
  check(c.body.from === PADROES.remetente && c.body.subject === 'Bem-vindo ao INOVA, Ana!' && c.body.html.includes('Olá, Ana!') && c.body.text.includes('7 dias'), 'remetente, assunto e texto em português com o primeiro nome');
  check(c.init.headers['Idempotency-Key'] === 'boas_vindas-u1', 'chave de idempotência por pessoa (retry não duplica)');
  check(d.S.has('u1boas_vindas') && d.S.id === 're_123', 'registra o envio com o id do Resend');
  r = await tratar({ tipo: 'boas_vindas' }, { usuario: U, env, fetch: f, db: d });
  check(r.ok && r.repetido && f.chamadas.length === 1, 'segunda chamada: não manda de novo');

  d = bd(); f = resend();
  r = await tratar({ tipo: 'boas_vindas', para: 'vitima@x.com', to: ['vitima@x.com'] }, { usuario: U, env, fetch: f, db: d });
  check(f.chamadas[0].body.to.length === 1 && f.chamadas[0].body.to[0] === 'ana@teste.com', 'destinatário vindo do app é ignorado (sem spam por ali)');
  r = await tratar({ tipo: 'cobranca_geral' }, { usuario: U, env, fetch: f, db: d }); check(r.ok === false && r.erro === 'tipo', 'tipo desconhecido é recusado');
  r = await tratar(null, { usuario: U, env, fetch: f, db: d }); check(r.ok === false && r.erro === 'tipo', 'pedido vazio é recusado');
  r = await tratar({ tipo: 'boas_vindas' }, { usuario: null, env, fetch: f, db: d }); check(r.ok === false && r.erro === 'login', 'sem login não envia');
  r = await tratar({ tipo: 'boas_vindas' }, { usuario: U, env: {}, fetch: f, db: d }); check(r.ok === false && r.erro === 'sem_chave', 'sem RESEND_API_KEY: avisa e não quebra');

  d = bd(); r = await tratar({ tipo: 'boas_vindas' }, { usuario: U, env, fetch: resend(403, { name: 'validation_error', message: 'The inova.com.br domain is not verified' }), db: d });
  check(r.ok === false && r.erro === 'dominio' && d.S.size === 0, 'domínio ainda não verificado: erro "dominio" e NÃO marca como enviado (tenta de novo depois)');
  d = bd(); r = await tratar({ tipo: 'boas_vindas' }, { usuario: U, env, fetch: resend(429, { message: 'rate' }), db: d }); check(r.erro === 'limite' && d.S.size === 0, 'limite do Resend: erro "limite", sem marcar');
  d = bd(); r = await tratar({ tipo: 'boas_vindas' }, { usuario: U, env, fetch: async () => { throw new Error('x'); }, db: d }); check(r.erro === 'rede' && d.S.size === 0, 'rede caiu: erro "rede", sem marcar');

  d = bd(); f = resend(); const AGORA = Date.parse('2026-12-12T12:00:00Z');
  r = await tratar({ tipo: 'boas_vindas' }, { usuario: { ...U, criadoEm: '2026-11-14T12:00:00Z' }, env, fetch: f, db: d, agora: AGORA });
  check(r.ok && r.antigo && f.chamadas.length === 0 && d.S.size === 0, 'conta antiga (criada há mais de 3 dias) NÃO recebe boas-vindas');
  r = await tratar({ tipo: 'boas_vindas' }, { usuario: { ...U, criadoEm: '2026-12-12T11:00:00Z' }, env, fetch: f, db: d, agora: AGORA });
  check(r.ok && !r.antigo && f.chamadas.length === 1, 'conta criada agora recebe');
  const m = MODELOS.boas_vindas({ nome: '<script>alert(1)</script> Zé', appUrl: 'https://x.com', suporteUrl: 'https://wa.me/1' });
  check(!m.html.includes('<script>'), 'nome malicioso é escapado no HTML');
  const sem = MODELOS.boas_vindas({ nome: '', appUrl: 'https://x.com', suporteUrl: 'https://wa.me/1' }); check(sem.assunto === 'Bem-vindo ao INOVA!' && sem.html.includes('Olá!'), 'sem nome: saudação genérica');
  console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
})();
