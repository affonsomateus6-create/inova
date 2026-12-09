-- 0027: PASSKEYS (Face ID / digital) validadas no SERVIDOR.
-- Só ADICIONA duas tabelas; não mexe em nada existente. Pode rodar de novo (idempotente).
--
-- Como funciona: o aparelho cria uma chave (WebAuthn, autenticador de plataforma = Face ID / digital) e o INOVA guarda aqui só a
-- parte PÚBLICA dela. Para entrar, o servidor manda um desafio, o aparelho o assina com o Face ID e a Edge Function "passkey" confere
-- a assinatura com a chave pública. Só então ela libera a sessão. O rosto e a digital nunca saem do aparelho.
-- As tabelas são só do servidor (a Edge Function usa a chave de serviço): o app e o papel "anon" não têm acesso nenhum.

create table if not exists public.passkeys (
  credential_id text primary key,                                        -- id da credencial (base64url)
  user_id uuid not null references auth.users (id) on delete cascade,
  public_key text not null,                                              -- chave PÚBLICA (SPKI, base64url)
  alg integer not null check (alg in (-7, -257)),                        -- -7 = ES256 (iPhone/Android), -257 = RS256 (Windows Hello)
  sign_count bigint not null default 0,                                  -- contador do aparelho: serve para detectar cópia da chave
  transports text[] not null default '{}',
  apelido text,
  criado_em timestamptz not null default now(),
  usado_em timestamptz
);
create index if not exists passkeys_user_idx on public.passkeys (user_id);
alter table public.passkeys enable row level security;
revoke all on public.passkeys from public, anon, authenticated;

create table if not exists public.passkey_desafios (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('registrar', 'entrar')),
  challenge text not null,                                               -- desafio aleatório (base64url), de uso ÚNICO e curto
  user_id uuid references auth.users (id) on delete cascade,             -- só no registro (quem está registrando)
  expira_em timestamptz not null,
  criado_em timestamptz not null default now()
);
create index if not exists passkey_desafios_expira_idx on public.passkey_desafios (expira_em);
alter table public.passkey_desafios enable row level security;
revoke all on public.passkey_desafios from public, anon, authenticated;
