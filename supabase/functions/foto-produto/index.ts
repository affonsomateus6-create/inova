// Edge Function "foto-produto" = IA de Imagens (exige login). Duas ações: 'analisar' (identifica o tipo do produto na foto) e 'gerar' (devolve a imagem profissional:
// produto isolado, ou vestido/usado por um modelo, conforme as opções). O app só manda IDs de listas fixas e um texto curto filtrado.
// Ordem das conferências, todas no servidor: login -> pedido válido (imagem de verdade, tamanho, modo) -> conta com acesso liberado -> chave do provedor
// configurada -> limite diário do plano (reserva atômica no banco; falha do provedor devolve a cota) -> chamada ao modelo de imagem.
// A chave do provedor (secret GEMINI_API_KEY) existe só aqui no Supabase; nunca vai para o app, nunca aparece em log. Responde 200 com { ok, ... }.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { MODELO_PADRAO, LIMITE_ANALISES, LIMITE_DIARIO, creditosDoAcesso, validarPedido, montarPromptIA, montarCorpoModelo, montarCorpoAnalise, interpretarAnalise, extrairImagem } from './logica.mjs';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, erro: 'metodo' }, 405);
  const url = Deno.env.get('SUPABASE_URL')!, anon = Deno.env.get('SUPABASE_ANON_KEY')!, servico = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const quem = createClient(url, anon, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user } } = await quem.auth.getUser();
  if (!user) return json({ ok: false, erro: 'login' }, 401);
  let texto = ''; try { texto = await req.text(); } catch { return json({ ok: false, erro: 'pedido' }); }
  if (texto.length > 2_300_000) return json({ ok: false, erro: 'imagem_grande' });
  let p: unknown; try { p = JSON.parse(texto); } catch { return json({ ok: false, erro: 'pedido' }); }
  const v = validarPedido(p);
  if (!v.ok) return json({ ok: false, erro: v.erro });
  const { data: acesso } = await quem.rpc('inova_meu_acesso');                    // o banco decide: teste vigente ou assinatura em dia
  if (!acesso || acesso.liberado !== true) return json({ ok: false, erro: 'sem_acesso' });
  const creditos = creditosDoAcesso(acesso);   // total de imagens da conta (null = sem total)
  const dbSaldo = createClient(url, servico, { auth: { persistSession: false, autoRefreshToken: false } });
  if (v.acao === 'creditos') {                                                    // só mostra o saldo (não gasta nada, não precisa da chave do provedor)
    const { data: usados } = await dbSaldo.rpc('inova_foto_ia_creditos_usados', { p_user: user.id });
    const u = typeof usados === 'number' ? usados : 0;
    return json({ ok: true, total: creditos, usados: u, restantes: creditos === null ? null : Math.max(0, creditos - u) });
  }
  const chave = Deno.env.get('GEMINI_API_KEY') ?? '';
  if (!chave) return json({ ok: false, erro: 'ia_nao_configurada' });
  const modeloEnv = Deno.env.get('FOTO_IA_MODELO') ?? '';
  const modelo = /^[a-z0-9.-]{3,60}$/.test(modeloEnv) ? modeloEnv : MODELO_PADRAO;
  const db = createClient(url, servico, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    // ---- ação "analisar": identifica o tipo do produto (limite próprio, bem maior que o de imagens) ----
    if (v.acao === 'analisar') {
      const imgA = v.imagem; if (!imgA) return json({ ok: false, erro: 'pedido' });
      const { data: rs } = await db.rpc('inova_foto_ia_reservar', { p_user: user.id, p_limite: LIMITE_ANALISES, p_tipo: 'analise' });
      if (!rs) return json({ ok: false, erro: 'limite_analises' });
      const marcarA = async (status: string) => { try { await db.from('foto_ia_uso').update({ status }).eq('id', rs); } catch (_e) { /* só registro */ } };
      const modeloTxtEnv = Deno.env.get('FOTO_IA_MODELO_TEXTO') ?? '';
      const modeloTxt = /^[a-z0-9.-]{3,60}$/.test(modeloTxtEnv) ? modeloTxtEnv : 'gemini-flash-latest';
      try {
        const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 25_000);
        const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modeloTxt}:generateContent`, {
          method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': chave },
          body: JSON.stringify(montarCorpoAnalise({ mime: imgA.mime, base64: imgA.base64 })),
        });
        clearTimeout(t);
        if (!r.ok) { await marcarA('falhou'); return json({ ok: false, erro: r.status === 429 ? 'ia_ocupada' : 'ia_falhou' }); }
        const a = interpretarAnalise(await r.json());
        if (!a) { await marcarA('falhou'); return json({ ok: false, erro: 'ia_sem_resposta' }); }
        await marcarA('ok');
        return json({ ok: true, tipo: a.tipo, genero: a.genero });
      } catch (_e) { await marcarA('falhou'); return json({ ok: false, erro: 'ia_falhou' }); }
    }
    const { data: rc } = await db.rpc('inova_foto_ia_reservar_creditos', { p_user: user.id, p_creditos: creditos, p_diario: LIMITE_DIARIO.avancado });
    if (!rc || rc.ok !== true) return json({ ok: false, erro: rc && rc.erro === 'sem_creditos' ? 'sem_creditos' : rc && rc.erro === 'limite_diario' ? 'limite_diario' : rc && rc.erro === 'ritmo' ? 'ritmo' : 'interno', total: creditos, limite: LIMITE_DIARIO.avancado });
    const reserva = rc.id;
    const marcar = async (status: string) => { try { await db.from('foto_ia_uso').update({ status }).eq('id', reserva); } catch (_e) { /* só registro */ } };
    let imagem: { mime: string; base64: string } | null = null;
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 75_000);
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
        method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': chave },
        body: JSON.stringify(montarCorpoModelo({ prompt: montarPromptIA({ estilo: v.estilo, variacao: v.variacao, opcoes: v.opcoes }), mime: v.imagem ? v.imagem.mime : '', base64: v.imagem ? v.imagem.base64 : '' })),
      });
      clearTimeout(t);
      if (!r.ok) { await marcar('falhou'); return json({ ok: false, erro: r.status === 429 ? 'ia_ocupada' : 'ia_falhou' }); }
      imagem = extrairImagem(await r.json());
    } catch (_e) { await marcar('falhou'); return json({ ok: false, erro: 'ia_falhou' }); }
    if (!imagem) { await marcar('falhou'); return json({ ok: false, erro: 'ia_sem_imagem' }); }
    await marcar('ok');
    const restantes = creditos === null ? null : Math.max(0, creditos - Number(rc.usados || 0));
    return json({ ok: true, imagem: `data:${imagem.mime};base64,${imagem.base64}`, restantes, total: creditos });
  } catch (_e) { return json({ ok: false, erro: 'interno' }); }
});
