#!/usr/bin/env node
// Verificador ESTÁTICO da migração (não executa SQL: confere se a segurança está escrita em TODAS as tabelas).
// Uso: node supabase/verificar-sql.mjs [migracao.sql] [teste-isolamento.sql]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const aqui = dirname(fileURLToPath(import.meta.url));
const arqMig = process.argv[2] || join(aqui, 'migrations', '0001_inova_dados.sql');
const arqTeste = process.argv[3] || join(aqui, 'tests', 'isolamento.sql');
const mapa = JSON.parse(readFileSync(join(aqui, '..', 'src', 'tabelasSupabase.json'), 'utf8'));
// Sem argumento: a base (0001) + as migrações que criaram tabelas novas depois (0023 = caixas). Cada uma precisa trazer a segurança completa.
const EXTRAS = process.argv[2] ? [] : ['0023_caixa.sql'];
const sqlBruto = [arqMig, ...EXTRAS.map((f) => join(aqui, 'migrations', f))].map((f) => readFileSync(f, 'utf8')).join('\n'); const teste = readFileSync(arqTeste, 'utf8');
const sql = sqlBruto.split('\n').filter(l => !l.trim().startsWith('--')).join('\n');   // ignora comentários
const erros = []; const falha = (m) => erros.push(m);
const tabelas = ['perfis', 'configuracoes', ...mapa.entidades.map(e => e.tabela)];
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
for (const t of tabelas) {
  if (!new RegExp(`create table if not exists public\\.${esc(t)}\\s*\\(`).test(sql)) falha(`${t}: tabela não é criada`);
  if (!new RegExp(`alter table public\\.${esc(t)} enable row level security;`).test(sql)) falha(`${t}: RLS NÃO está ligado`);
  if (!new RegExp(`revoke all on public\\.${esc(t)} from anon;`).test(sql)) falha(`${t}: acesso do papel "anon" não é revogado`);
  if (!new RegExp(`revoke all on public\\.${esc(t)} from public;`).test(sql)) falha(`${t}: acesso do papel "public" não é revogado`);
  const g = sql.match(new RegExp(`grant ([a-z, ]+) on public\\.${esc(t)} to ([a-z_, ]+);`));
  if (!g) falha(`${t}: falta o grant para "authenticated"`); else if (g[2].trim() !== 'authenticated') falha(`${t}: grant para papel inesperado (${g[2]})`);
  const ops = t === 'perfis' ? ['select', 'insert', 'update'] : ['select', 'insert', 'update', 'delete'];
  for (const op of ops) {
    const m = sql.match(new RegExp(`create policy "${esc(t)}_${op}_proprio" on public\\.${esc(t)} for ${op} to authenticated ([^;]+);`));
    if (!m) { falha(`${t}: falta a política de ${op.toUpperCase()} (para "authenticated")`); continue; }
    const corpo = m[1];
    if (/\btrue\b/i.test(corpo)) falha(`${t}: política de ${op} libera tudo ("true")`);
    const esperado = op === 'insert' ? /^with check \(user_id = \(select auth\.uid\(\)\)\)$/ : op === 'update' ? /^using \(user_id = \(select auth\.uid\(\)\)\) with check \(user_id = \(select auth\.uid\(\)\)\)$/ : /^using \(user_id = \(select auth\.uid\(\)\)\)$/;
    if (!esperado.test(corpo.trim())) falha(`${t}: política de ${op} NÃO compara user_id com auth.uid() (${corpo.trim().slice(0, 70)})`);
  }
  if (t === 'perfis' && /create policy "perfis_delete/.test(sql)) falha('perfis: não deveria existir política de DELETE (a exclusão vem do cascade)');
  if (!new RegExp(`create trigger inova_tocar before update on public\\.${esc(t)}`).test(sql)) falha(`${t}: falta o gatilho que trava a troca de user_id`);
  if (t !== 'perfis' && !new RegExp(`public\\.${esc(t)} \\(\\s*user_id uuid not null default auth\\.uid\\(\\) references auth\\.users \\(id\\) on delete cascade`).test(sql)) falha(`${t}: user_id sem "default auth.uid()" / referência a auth.users / cascade`);
  if (t === 'perfis' && !/perfis \(\s*user_id uuid primary key default auth\.uid\(\) references auth\.users \(id\) on delete cascade/.test(sql)) falha('perfis: user_id sem default auth.uid() / referência / cascade');
  if (!teste.includes(`public.${t}`)) falha(`${t}: o teste de isolamento não cobre esta tabela`);
}
if (/disable row level security/i.test(sql)) falha('há "disable row level security"');
if (/grant [^;]*\bto\b[^;]*\b(anon|public)\b/i.test(sql)) falha('há grant para anon/public');
if (/create policy[^;]*\bto\s+(anon|public)\b/i.test(sql)) falha('há política para anon/public');
if (/service_role/i.test(sql)) falha('a migração menciona service_role');
for (const m of sql.matchAll(/create or replace function ([\w.]+)\(\)[^$]*?security definer([^$]*?)\$\$/gs)) if (!/set search_path/i.test(m[2]) && !/set search_path/i.test(m[0])) falha(`função security definer ${m[1]} sem "set search_path"`);
if (!/create or replace function public\.inova_novo_usuario\(\)[\s\S]*?security definer[\s\S]*?set search_path/.test(sql)) falha('inova_novo_usuario precisa ser security definer com search_path fixo');
if (!/create or replace function public\.inova_versao\(\)[\s\S]*?security invoker/.test(sql)) falha('inova_versao precisa ser security invoker (para o RLS valer)');
if (!/grant execute on function public\.inova_versao\(\) to authenticated;/.test(sql) || !/revoke all on function public\.inova_versao\(\) from public, anon;/.test(sql)) falha('permissões de inova_versao() incorretas');
const tabelasNoSql = [...sql.matchAll(/create table if not exists public\.(\w+)/g)].map(m => m[1]);
for (const t of tabelasNoSql) if (!tabelas.includes(t)) falha(`${t}: tabela no SQL que não está no mapa tabelasSupabase.json`);
if (!/rollback;/.test(teste) || !/set local role anon;/.test(teste) || !/set local role authenticated;/.test(teste)) falha('o teste de isolamento precisa usar rollback e simular os papéis authenticated e anon');
const politicas = (sql.match(/create policy/g) || []).length;
if (erros.length) { console.error(`✗ ${erros.length} problema(s) na migração:\n` + erros.map(e => '  - ' + e).join('\n')); process.exit(1); }
console.log(`✓ ${tabelas.length} tabelas, ${politicas} políticas: RLS ligado em todas; "anon" sem acesso; cada política compara user_id com auth.uid(); user_id imutável; funções seguras.`);
