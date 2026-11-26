#!/usr/bin/env node
// Roda o teste de isolamento no SEU projeto Supabase (usa só a chave PÚBLICA). Uso:
//   npm install   (instala @supabase/supabase-js)
//   node --env-file=.env supabase/testar-isolamento.mjs
// Cria 2 usuários de teste (isolamento-a-xxxx@example.com / isolamento-b-xxxx@example.com), tenta ler/alterar/apagar/se passar pelo outro em todas as tabelas
// e termina com código 0 (aprovado) ou 1 (REPROVADO). Apague os 2 usuários de teste depois em Authentication → Users.
import { createClient } from '@supabase/supabase-js';
import { testarIsolamento } from './testar-isolamento-lib.mjs';
const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL; const chave = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
if (!url || !chave) { console.error('Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY (veja .env.example).'); process.exit(2); }
const payload = (() => { try { return JSON.parse(Buffer.from(chave.split('.')[1], 'base64url').toString()); } catch (e) { return null; } })();
if (/^sb_secret_/.test(chave) || (payload && payload.role === 'service_role')) { console.error('Esta é uma chave SECRETA (service_role). Ela ignora o RLS e deixaria o teste sem sentido. Use a chave anon/publishable.'); process.exit(2); }
const criarCliente = () => createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
const env = process.env; const usuarios = env.ISOLAMENTO_EMAIL_A ? { a: { email: env.ISOLAMENTO_EMAIL_A, senha: env.ISOLAMENTO_SENHA_A }, b: { email: env.ISOLAMENTO_EMAIL_B, senha: env.ISOLAMENTO_SENHA_B } } : null;
try {
  const r = await testarIsolamento({ criarCliente, usuarios });
  console.log(`\n${r.ok ? '✅ APROVADO' : '❌ REPROVADO'}: ${r.total - r.falhas.length}/${r.total} verificações. Usuários de teste: ${r.usuarios.join(', ')}`);
  process.exit(r.ok ? 0 : 1);
} catch (e) { console.error('Não foi possível rodar o teste: ' + e.message); process.exit(2); }
