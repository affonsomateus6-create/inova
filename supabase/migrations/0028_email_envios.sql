-- Registro dos e-mails enviados pelo INOVA (Resend). Evita mandar o mesmo e-mail duas vezes e deixa o histórico.
-- Só a Edge Function "enviar-email" (chave de serviço) escreve aqui; o app não lê nem grava (RLS ligado, sem políticas).
create table if not exists public.email_envios (
  user_id uuid not null references auth.users(id) on delete cascade,
  tipo text not null check (tipo ~ '^[a-z_]{3,40}$'),
  resend_id text,
  enviado_em timestamptz not null default now(),
  primary key (user_id, tipo)
);
alter table public.email_envios enable row level security;
revoke all on public.email_envios from anon, authenticated;
