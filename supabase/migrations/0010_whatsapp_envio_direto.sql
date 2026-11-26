-- INOVA — migração 0010: envio direto de orçamentos pelo WhatsApp Business (API oficial da Meta).
-- Só CRIA duas tabelas novas. Segurança: RLS ligado e NENHUMA política = o app (anon/authenticated) não lê nem escreve nelas.
-- Só a Edge Function "whatsapp-enviar" acessa, com a chave de serviço do próprio Supabase. O token do WhatsApp nunca volta para o app.
-- Pode rodar de novo (idempotente).

create table if not exists public.whatsapp_contas (
  user_id uuid primary key references auth.users (id) on delete cascade,
  phone_number_id text not null check (char_length(phone_number_id) between 5 and 30),
  token text not null check (char_length(token) between 20 and 1000),
  modelo text not null default '' check (modelo = '' or modelo ~ '^[a-z0-9_]{1,512}$'),
  idioma text not null default 'pt_BR',
  numero_exibido text not null default '',
  nome_verificado text not null default '',
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
alter table public.whatsapp_contas enable row level security;
revoke all on public.whatsapp_contas from public;
revoke all on public.whatsapp_contas from anon;
revoke all on public.whatsapp_contas from authenticated;

create table if not exists public.whatsapp_envios (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  telefone_fim text not null default '',
  ok boolean not null default false,
  codigo text not null default '',
  modelo boolean not null default false,
  criado_em timestamptz not null default now()
);
create index if not exists whatsapp_envios_user_criado_idx on public.whatsapp_envios (user_id, criado_em);
alter table public.whatsapp_envios enable row level security;
revoke all on public.whatsapp_envios from public;
revoke all on public.whatsapp_envios from anon;
revoke all on public.whatsapp_envios from authenticated;
