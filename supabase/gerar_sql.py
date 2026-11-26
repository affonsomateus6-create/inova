#!/usr/bin/env python3
# Gera supabase/migrations/0001_inova_dados.sql e supabase/tests/isolamento.sql a partir de src/tabelasSupabase.json.
import json, os
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
M = json.load(open(os.path.join(RAIZ, 'src', 'tabelasSupabase.json'), encoding='utf8'))
ENT = M['entidades']
A, B = '00000000-0000-4000-8000-00000000000a', '00000000-0000-4000-8000-00000000000b'

def tabela_entidade(e):
    t = e['tabela']
    def col(c, k):
        if isinstance(k, dict):
            return f"  {c} bigint generated always as (case when (dados ->> '{k['chave']}') ~ '^[0-9]{{10,14}}$' then (dados ->> '{k['chave']}')::bigint end) stored,\n"
        return f"  {c} text generated always as (dados ->> '{k}') stored,\n"
    cols = ''.join(col(c, k) for c, k in e['colunas'].items())
    return f"""-- {t}  (chave do app: {e['chave']})
create table if not exists public.{t} (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) between 1 and 160),
  dados jsonb not null check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
{cols}  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists {t}_user_criado_idx on public.{t} (user_id, criado_em);
"""

def rls_leitura(t):
    return f"""alter table public.{t} enable row level security;
revoke all on public.{t} from public;
revoke all on public.{t} from anon;
grant select on public.{t} to authenticated;
drop policy if exists "{t}_select_proprio" on public.{t};
create policy "{t}_select_proprio" on public.{t} for select to authenticated using (user_id = (select auth.uid()));
drop trigger if exists inova_tocar on public.{t};
create trigger inova_tocar before update on public.{t} for each row execute function public.inova_tocar();
"""

def rls(t, delete=True, insert=True):
    s = f"""alter table public.{t} enable row level security;
revoke all on public.{t} from public;
revoke all on public.{t} from anon;
grant select, insert, update{', delete' if delete else ''} on public.{t} to authenticated;
drop policy if exists "{t}_select_proprio" on public.{t};
create policy "{t}_select_proprio" on public.{t} for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "{t}_insert_proprio" on public.{t};
create policy "{t}_insert_proprio" on public.{t} for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "{t}_update_proprio" on public.{t};
create policy "{t}_update_proprio" on public.{t} for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
"""
    if delete:
        s += f"""drop policy if exists "{t}_delete_proprio" on public.{t};
create policy "{t}_delete_proprio" on public.{t} for delete to authenticated using (user_id = (select auth.uid()));
"""
    s += f"""drop trigger if exists inova_tocar on public.{t};
create trigger inova_tocar before update on public.{t} for each row execute function public.inova_tocar();
"""
    return s

sql = f"""-- =====================================================================================================
-- INOVA — banco de dados no Supabase (PostgreSQL). Migração 0001.
--
-- COMO USAR: Supabase → SQL Editor → New query → cole TUDO → Run. (Pode rodar de novo: é idempotente.)
-- Depois rode supabase/tests/isolamento.sql (prova que um usuário não enxerga o outro).
--
-- SEGURANÇA
--  • TODAS as tabelas têm Row Level Security (RLS) ligado. Cada pessoa só enxerga, cria, altera e apaga linhas
--    cujo user_id = auth.uid() (o id do usuário autenticado, vindo do token, nunca do que o app manda).
--  • user_id tem DEFAULT auth.uid(): o app nem precisa informar; e não pode ser trocado depois (gatilho inova_tocar).
--  • O papel "anon" (sem login) NÃO tem acesso a nenhuma tabela. Só "authenticated", e só às próprias linhas.
--  • A chave "service_role" (que ignora o RLS) NUNCA vai para o app. Veja SUPABASE.md.
--  • Cada linha tem no máximo ~1 MB (proteção contra abuso).
-- NÃO usamos FORCE ROW LEVEL SECURITY de propósito: o dono da tabela (postgres) precisa criar o perfil no cadastro.
-- =====================================================================================================

-- ---------- funções ----------
create or replace function public.inova_tocar() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'user_id não pode ser alterado' using errcode = '42501';
  end if;
  new.atualizado_em := now();
  return new;
end $$;

-- cria o perfil automaticamente quando alguém se cadastra (Supabase Auth)
create or replace function public.inova_novo_usuario() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.perfis (user_id, nome, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nome', ''), new.email)
  on conflict (user_id) do nothing;
  return new;
end $$;
revoke all on function public.inova_novo_usuario() from public, anon, authenticated;

-- ---------- perfis: dados pessoais e do estabelecimento (1 linha por usuário) ----------
create table if not exists public.perfis (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  nome text,
  email text,
  dados jsonb not null default '{{}}'::jsonb check (jsonb_typeof(dados) = 'object' and octet_length(dados::text) <= 1000000),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
{rls('perfis', delete=False)}
drop trigger if exists inova_novo_usuario on auth.users;
create trigger inova_novo_usuario after insert on auth.users for each row execute function public.inova_novo_usuario();

-- ---------- configuracoes: configurações da conta (chave/valor): ajustes, proteção por senha, acesso de funcionários, onboarding ----------
create table if not exists public.configuracoes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  chave text not null check (char_length(chave) between 1 and 80),
  valor jsonb not null check (octet_length(valor::text) <= 1000000),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  primary key (user_id, chave)
);
{rls('configuracoes')}
-- ---------- tabelas de dados do negócio ----------
"""
for e in ENT:
    sql += '\n' + tabela_entidade(e) + (rls_leitura(e['tabela']) if e.get('leitura') else rls(e['tabela']))
    if e['tabela'] == 'mensagens_agendadas': sql += "create index if not exists mensagens_agendadas_quando_idx on public.mensagens_agendadas (quando_ms) where quando_ms is not null;\n"
nomes = ['perfis', 'configuracoes'] + [e['tabela'] for e in ENT]
partes = ',\n    '.join(f"'{e['tabela']}', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.{e['tabela']})" for e in ENT)
sql += f"""
-- ---------- inova_versao(): assinatura leve (contagem + última alteração por tabela) para o app saber, com UMA chamada,
-- se outro aparelho alterou algo. Roda com os direitos de quem chama (RLS vale): cada um só "vê" a própria versão. ----------
create or replace function public.inova_versao() returns jsonb
language sql stable security invoker set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'configuracoes', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.configuracoes),
    'perfis', (select jsonb_build_object('n', count(*), 'm', max(atualizado_em)) from public.perfis),
    {partes}
  )
$$;
revoke all on function public.inova_versao() from public, anon;
grant execute on function public.inova_versao() to authenticated;
"""
os.makedirs(os.path.join(RAIZ, 'supabase', 'migrations'), exist_ok=True)
open(os.path.join(RAIZ, 'supabase', 'migrations', '0001_inova_dados.sql'), 'w', encoding='utf8').write(sql)

# ------------------------------------------------ teste SQL de isolamento (rode no SQL Editor depois da migração) ------------------------------------------------
RO = [e['tabela'] for e in ENT if e.get('leitura')]; RW = [t for t in nomes if t not in RO]
def inserir_a(t):
    if t == 'configuracoes': return "insert into public.configuracoes (chave, valor) values ('teste', '{\"dono\":\"A\"}');"
    if t == 'perfis': return None
    return f"insert into public.{t} (id, dados) values ('item-a', '{{\"nome\":\"DONO A\",\"data\":\"2026-01-01\"}}');"
def chave_pk(t): return "chave = 'teste'" if t == 'configuracoes' else ("user_id = '" + A + "'" if t == 'perfis' else "id = 'item-a'")
def bloco_negado(sql, msg):   # a instrução TEM que ser recusada (permissão/RLS); se passar, é falha
    return f"""do $$ begin
  begin
    {sql};
    raise exception 'FALHA: {msg}';
  exception when insufficient_privilege then null;
  end;
end $$;
"""
T = f"""-- =====================================================================================================
-- INOVA — TESTE DE ISOLAMENTO (RLS). Rode no SQL Editor DEPOIS da migração. Tudo roda numa transação e termina em ROLLBACK:
-- nada fica gravado. Se algo estiver errado, aparece uma exceção "FALHA: ...". Se chegar ao fim: "OK".
-- Cria 2 usuários de teste (A e B). A grava em TODAS as tabelas; B tenta ler, alterar, apagar e se passar por A.
-- Nas tabelas que SÓ O SERVIDOR grava ({', '.join(RO)}) a linha do A é criada aqui como administrador, e o teste prova que
-- ninguém (nem o próprio A) consegue gravar ali pelo aplicativo, e que B não enxerga a linha do A.
-- =====================================================================================================
begin;
insert into auth.users (id, email, aud, role, raw_user_meta_data)
values ('{A}', 'a@teste.inova.local', 'authenticated', 'authenticated', '{{"nome":"Usuario A"}}'),
       ('{B}', 'b@teste.inova.local', 'authenticated', 'authenticated', '{{"nome":"Usuario B"}}');

-- gatilho do cadastro: os dois perfis devem ter sido criados sozinhos
do $$ begin
  if (select count(*) from public.perfis where user_id in ('{A}', '{B}')) <> 2 then raise exception 'FALHA: o perfil não foi criado no cadastro'; end if;
end $$;

-- linhas do SERVIDOR para o A (feitas como administrador, antes de assumir o papel de usuário)
"""
for t in RO: T += f"insert into public.{t} (user_id, id, dados) values ('{A}', 'item-a', '{{\"status\":\"do-servidor\"}}');\n"
T += f"""
-- ===== A grava dados nas tabelas de usuário =====
set local role authenticated;
select set_config('request.jwt.claims', '{{"sub":"{A}","role":"authenticated"}}', true), set_config('request.jwt.claim.sub', '{A}', true);
do $$ begin
  if (select auth.uid()) <> '{A}'::uuid then raise exception 'FALHA: auth.uid() não reconheceu o usuário A'; end if;
end $$;
"""
for t in RW:
    ins = inserir_a(t)
    if ins: T += ins + '\n'
T += "update public.perfis set dados = '{\"estabelecimento\":\"Loja do A\"}' where user_id = '" + A + "';\n"
T += "do $$ begin\n"
for t in nomes: T += f"  if (select count(*) from public.{t}) < 1 then raise exception 'FALHA: A não enxerga o próprio dado em {t}'; end if;\n"
T += "end $$;\n\n-- ===== tabelas SÓ-LEITURA: nem o A consegue gravar, alterar ou apagar =====\n"
for t in RO:
    T += bloco_negado(f"insert into public.{t} (id, dados) values ('forjado', '{{}}')", f"A conseguiu GRAVAR em {t} (só o servidor pode)")
    T += bloco_negado(f"update public.{t} set dados = '{{\"hack\":true}}' where id = 'item-a'", f"A conseguiu ALTERAR {t}")
    T += bloco_negado(f"delete from public.{t} where id = 'item-a'", f"A conseguiu APAGAR {t}")
T += f"""
-- ===== B tenta acessar o que é de A =====
select set_config('request.jwt.claims', '{{"sub":"{B}","role":"authenticated"}}', true), set_config('request.jwt.claim.sub', '{B}', true);
do $$
declare n int;
begin
"""
for t in nomes:
    T += f"""  select count(*) into n from public.{t} where user_id <> '{B}';
  if n <> 0 then raise exception 'FALHA: B enxerga % linha(s) de A em {t}', n; end if;
"""
    if t != 'perfis':
        T += f"""  select count(*) into n from public.{t} where user_id = '{A}';
  if n <> 0 then raise exception 'FALHA: B consegue ler pelo id de A em {t}'; end if;
"""
    if t in RO: continue
    if t == 'configuracoes': upd = "update public.configuracoes set valor = '{\"hack\":true}' where chave = 'teste'"
    elif t == 'perfis': upd = "update public.perfis set nome = 'HACK' where user_id = '" + A + "'"
    else: upd = f"update public.{t} set dados = '{{\"nome\":\"HACK\"}}' where id = 'item-a'"
    T += f"""  {upd};
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B alterou % linha(s) de A em {t}', n; end if;
"""
    if t != 'perfis':
        T += f"""  delete from public.{t} where {chave_pk(t)};
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FALHA: B apagou % linha(s) de A em {t}', n; end if;
"""
T += "end $$;\n\n-- ===== B tenta gravar se passando por A (user_id de A) e tenta TROCAR o dono de uma linha dele =====\n"
for t in RW:
    if t == 'perfis': ins = f"insert into public.perfis (user_id, nome) values ('{A}', 'HACK')"
    elif t == 'configuracoes': ins = f"insert into public.configuracoes (user_id, chave, valor) values ('{A}', 'invasao', '{{}}')"
    else: ins = f"insert into public.{t} (user_id, id, dados) values ('{A}', 'invasao', '{{}}')"
    T += bloco_negado(ins, f"B conseguiu gravar em nome de A em {t}")
    if t != 'perfis':
        pk = "chave = 'meu'" if t == 'configuracoes' else "id = 'meu'"; cols = 'chave, valor' if t == 'configuracoes' else 'id, dados'
        T += f"""do $$ begin
  insert into public.{t} ({cols}) values ('meu', '{{}}');
  begin
    update public.{t} set user_id = '{A}' where {pk};
    raise exception 'FALHA: B conseguiu passar uma linha dele para A em {t}';
  exception when insufficient_privilege then null;
  end;
end $$;
"""
for t in RO:
    T += bloco_negado(f"insert into public.{t} (user_id, id, dados) values ('{B}', 'forjado-b', '{{}}')", f"B conseguiu GRAVAR em {t} (só o servidor pode)")
    T += bloco_negado(f"insert into public.{t} (user_id, id, dados) values ('{A}', 'forjado-b', '{{}}')", f"B conseguiu gravar em nome de A em {t}")
T += f"""
-- ===== quem NÃO fez login (anon) não acessa nada =====
reset role;
set local role anon;
select set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true);
do $$
declare n int;
begin
"""
for t in nomes:
    T += f"""  begin
    select count(*) into n from public.{t};
    if n <> 0 then raise exception 'FALHA: anon enxerga % linha(s) em {t}', n; end if;
  exception when insufficient_privilege then null;
  end;
"""
T += f"""end $$;

-- ===== A continua com os próprios dados intactos =====
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{{"sub":"{A}","role":"authenticated"}}', true), set_config('request.jwt.claim.sub', '{A}', true);
do $$ begin
"""
for t in nomes:
    nome_ok = {'configuracoes': "chave = 'teste'", 'perfis': "dados ->> 'estabelecimento' = 'Loja do A'"}.get(t, "id = 'item-a' and dados ->> 'status' = 'do-servidor'" if t in RO else "id = 'item-a' and dados ->> 'nome' = 'DONO A'")
    T += f"  if (select count(*) from public.{t} where {nome_ok}) <> 1 then raise exception 'FALHA: o dado de A em {t} foi alterado ou apagado'; end if;\n"
T += """end $$;

reset role;
rollback;
select 'OK: isolamento comprovado em todas as tabelas (B não lê, não altera, não apaga e não se passa por A; anon não acessa nada; tabelas do servidor ninguém grava)' as resultado;
"""
open(os.path.join(RAIZ, 'supabase', 'tests', 'isolamento.sql'), 'w', encoding='utf8').write(T)
# migração auxiliar para quem JÁ rodou a versão anterior (tinha a tabela do scanner)
open(os.path.join(RAIZ, 'supabase', 'migrations', '0002_remover_scanner.sql'), 'w', encoding='utf8').write("""-- Só para quem já rodou a migração 0001 ANTIGA (que tinha o scanner): remove a tabela que não existe mais. Seguro rodar mesmo sem ela.
drop table if exists public.leituras_scanner;
""")
print('tabelas:', len(nomes), '(leitura:', len(RO), ') | migração:', len(sql), 'bytes | teste:', len(T), 'bytes')
