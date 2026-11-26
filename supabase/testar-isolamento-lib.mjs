// TESTE DE ISOLAMENTO ENTRE USUÁRIOS (contra um projeto Supabase de verdade ou contra o simulador dos testes).
// Dois usuários reais, só com a chave PÚBLICA (anon). O usuário B tenta, em TODAS as tabelas, ler, alterar, apagar e se passar pelo A.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const aqui = dirname(fileURLToPath(import.meta.url));
export const MAPA = JSON.parse(readFileSync(join(aqui, '..', 'src', 'tabelasSupabase.json'), 'utf8'));
export const TABELAS = ['perfis', 'configuracoes', ...MAPA.entidades.map((e) => e.tabela)];
const negado = (r) => !!(r && r.error);                       // erro (ex.: 42501 / RLS) conta como "bloqueado"
const vazio = (r) => !!(r && !r.error && Array.isArray(r.data) && r.data.length === 0);

export async function testarIsolamento({ criarCliente, usuarios = null, log = console.log }) {
  const resultados = []; const reg = (nome, ok, detalhe = '') => { resultados.push({ nome, ok, detalhe }); log(`${ok ? '✓' : '✗ FALHA'}  ${nome}${!ok && detalhe ? '\n      ' + detalhe : ''}`); };
  const rand = Math.random().toString(36).slice(2, 8); const senha = 'Iso!' + rand + 'x9';
  async function entrarOuCriar(cliente, email, senhaU) {
    let r = await cliente.auth.signInWithPassword({ email, password: senhaU });
    if (r.error) { const c = await cliente.auth.signUp({ email, password: senhaU }); if (c.error) throw new Error(`não consegui criar o usuário de teste ${email}: ${c.error.message}`); if (!c.data.session) throw new Error('O projeto exige CONFIRMAR O E-MAIL. Para este teste: desligue "Confirm email" em Authentication → Providers → Email (e religue depois), OU informe usuários já confirmados em ISOLAMENTO_EMAIL_A/SENHA_A/EMAIL_B/SENHA_B.'); r = await cliente.auth.signInWithPassword({ email, password: senhaU }); if (r.error) throw new Error('login do usuário de teste falhou: ' + r.error.message); }
    return r.data.user.id;
  }
  const ua = (usuarios && usuarios.a) || { email: `isolamento-a-${rand}@example.com`, senha }; const ub = (usuarios && usuarios.b) || { email: `isolamento-b-${rand}@example.com`, senha };
  const cA = criarCliente(), cB = criarCliente(), cAnon = criarCliente();
  const idA = await entrarOuCriar(cA, ua.email, ua.senha); const idB = await entrarOuCriar(cB, ub.email, ub.senha);
  reg('dois usuários distintos autenticados (A e B)', !!idA && !!idB && idA !== idB, `A=${idA} B=${idB}`);
  const nomeLinha = (t) => (t === 'configuracoes' ? { chave: 'iso-teste', valor: { dono: 'A' } } : t === 'perfis' ? { nome: 'Isolamento A', dados: { isolamento: 'A' } } : { id: 'iso-a', dados: { nome: 'DONO A', data: '2026-01-01' } });
  const conflito = (t) => (t === 'configuracoes' ? 'user_id,chave' : t === 'perfis' ? 'user_id' : 'user_id,id');
  const ler = async (c, t) => c.from(t).select('*');
  const meuDado = (t, rows) => (rows || []).find((r) => (t === 'configuracoes' ? r.chave === 'iso-teste' : t === 'perfis' ? r.dados && r.dados.isolamento === 'A' : r.id === 'iso-a'));
  // ---- A grava em todas as tabelas ----
  for (const t of TABELAS) { const r = await cA.from(t).upsert([nomeLinha(t)], { onConflict: conflito(t) }); reg(`A grava o próprio dado em ${t}`, !negado(r), r.error && r.error.message); }
  for (const t of TABELAS) { const r = await ler(cA, t); reg(`A enxerga o próprio dado em ${t}`, !negado(r) && !!meuDado(t, r.data), r.error && r.error.message); }
  // ---- B tenta de tudo ----
  for (const t of TABELAS) {
    const r1 = await ler(cB, t); const vazaram = (r1.data || []).filter((x) => x.user_id === idA);
    reg(`B NÃO lê nada do A em ${t}`, !negado(r1) ? vazaram.length === 0 : true, `B leu ${vazaram.length} linha(s) do A`);
    const r2 = await cB.from(t).select('*').eq('user_id', idA); reg(`B NÃO lê pelo user_id do A em ${t}`, negado(r2) || vazio(r2), `B leu ${(r2.data || []).length} linha(s)`);
    const invasao = t === 'configuracoes' ? { user_id: idA, chave: 'invasao', valor: {} } : t === 'perfis' ? { user_id: idA, nome: 'HACK', dados: {} } : { user_id: idA, id: 'invasao', dados: { nome: 'HACK' } };
    const r3 = await cB.from(t).upsert([invasao], { onConflict: conflito(t) }); reg(`B NÃO grava em nome do A em ${t}`, negado(r3), 'a gravação em nome do A foi ACEITA');
    await cB.from(t).delete().eq('user_id', idA);
    const alvo = t === 'configuracoes' ? ['chave', 'iso-teste'] : t === 'perfis' ? ['user_id', idA] : ['id', 'iso-a'];
    await cB.from(t).update(t === 'configuracoes' ? { valor: { dono: 'B-ALTEROU' } } : t === 'perfis' ? { nome: 'HACK-UPD' } : { dados: { nome: 'B-ALTEROU' } }).eq(alvo[0], alvo[1]);   // ALTERAR direto a linha do A
    const roubo = await cB.from(t).update({ user_id: idB }).eq(alvo[0], alvo[1]); const r4 = await cA.from(t).select('*'); const aindaDoA = (r4.data || []).some((x) => x.user_id === idA);
    reg(`B NÃO consegue "roubar" uma linha do A trocando o dono em ${t}`, aindaDoA, 'a linha do A mudou de dono!');
    if (t !== 'perfis') { const mesmo = t === 'configuracoes' ? { chave: 'iso-teste', valor: { dono: 'B-tentando' } } : { id: 'iso-a', dados: { nome: 'B-TENTANDO' } }; await cB.from(t).upsert([mesmo], { onConflict: conflito(t) }); }   // B usa a MESMA chave/id: cria a linha DELE, nunca altera a do A
    if (t === 'perfis') await cB.from(t).upsert([{ nome: 'HACK-B', dados: { isolamento: 'B' } }], { onConflict: 'user_id' });
  }
  // ---- quem NÃO fez login ----
  for (const t of TABELAS) { const r = await ler(cAnon, t); reg(`quem NÃO fez login não lê ${t}`, negado(r) || vazio(r), `leu ${(r.data || []).length} linha(s)`); const w = await cAnon.from(t).upsert([nomeLinha(t)], { onConflict: conflito(t) }); reg(`quem NÃO fez login não grava em ${t}`, negado(w), 'gravação anônima ACEITA'); }
  // ---- A continua intacto; limpeza ----
  for (const t of TABELAS) {
    const r = await ler(cA, t); const linhas = (r.data || []).filter((x) => x.user_id === idA); const m = meuDado(t, linhas);
    const intacto = !!m && (t === 'configuracoes' ? m.valor.dono === 'A' : t === 'perfis' ? m.dados.isolamento === 'A' : m.dados.nome === 'DONO A') && !linhas.some((x) => (x.id === 'invasao' || x.chave === 'invasao' || (x.nome === 'HACK')));
    reg(`o dado do A em ${t} segue INTACTO (não foi alterado nem apagado por B)`, intacto, JSON.stringify(m || null).slice(0, 120));
  }
  for (const t of TABELAS.filter((x) => x !== 'perfis')) { await cA.from(t).delete().eq(t === 'configuracoes' ? 'chave' : 'id', t === 'configuracoes' ? 'iso-teste' : 'iso-a'); await cB.from(t).delete().eq(t === 'configuracoes' ? 'chave' : 'id', t === 'configuracoes' ? 'iso-teste' : 'iso-a'); }
  await cA.from('perfis').upsert([{ nome: '', dados: {} }], { onConflict: 'user_id' }); await cB.from('perfis').upsert([{ nome: '', dados: {} }], { onConflict: 'user_id' });
  await cA.auth.signOut(); await cB.auth.signOut();
  const falhas = resultados.filter((r) => !r.ok);
  return { ok: falhas.length === 0, total: resultados.length, falhas, resultados, usuarios: [ua.email, ub.email] };
}
