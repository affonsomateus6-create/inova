-- 0003: o Supabase concede ALL a "authenticated" em toda tabela nova do schema public (privilégios padrão).
-- As migrações 0001/crud.sql só revogavam de anon/public. Aqui tiramos o que o app não usa:
--  * TRUNCATE (ignora o RLS), TRIGGER e REFERENCES em todas as tabelas;
--  * DELETE em perfis (o desenho é select/insert/update; sem política de delete o RLS já barrava, isto é defesa extra).
-- Idempotente. Comprovado no projeto real (inova01) com teste de isolamento entre dois usuários.
revoke truncate, references, trigger on all tables in schema public from authenticated;
revoke delete on public.perfis from authenticated;
