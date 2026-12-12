-- Auditoria de segurança (12/12/2026): "pagamentos_pendentes" tinha INSERT/UPDATE/DELETE concedidos ao papel "authenticated".
-- O RLS já barrava (só existe a política de leitura do administrador), mas permissão a mais é defesa a menos:
-- se alguém criar uma política errada no futuro, a tabela já nasceria aberta. O app nunca grava nela (só o servidor / RPCs de administrador).
-- Backup feito antes em backup_seg_20261212 (schema fechado: sem acesso para anon/authenticated).
revoke insert, update, delete, truncate, references, trigger on public.pagamentos_pendentes from authenticated, anon;
revoke all on public.pagamentos_pendentes from anon;
