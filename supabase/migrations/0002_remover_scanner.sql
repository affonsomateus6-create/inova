-- Só para quem já rodou a migração 0001 ANTIGA (que tinha o scanner): remove a tabela que não existe mais. Seguro rodar mesmo sem ela.
drop table if exists public.leituras_scanner;
