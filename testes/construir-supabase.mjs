// Empacota o app REAL (src/main.jsx) com o cliente Supabase SIMULADO e os plugins nativos simulados, para os testes ponta a ponta.
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { caminhoPdfLib } from './pdflib-alias.mjs';
const aqui = dirname(fileURLToPath(import.meta.url)); const raiz = join(aqui, '..');
const nm = execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim();
const esbuild = process.env.ESBUILD || '/opt/npm-tools/node_modules/.bin/esbuild';
const anon = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' + Buffer.from(JSON.stringify({ role: 'anon', iss: 'supabase' })).toString('base64url') + '.assinatura-de-teste';
const saida = process.argv[2] || '/tmp/sb/bundle.js';
execFileSync(esbuild, [join(raiz, 'src/main.jsx'), '--bundle', '--loader:.jsx=jsx', '--format=iife', `--outfile=${saida}`, '--define:process.env.NODE_ENV="development"', '--log-level=warning',
  `--define:import.meta.env.VITE_SUPABASE_URL="https://teste.supabase.co"`, `--define:import.meta.env.VITE_SUPABASE_ANON_KEY="${process.env.CHAVE_TESTE || anon}"`, `--define:import.meta.env.VITE_APP_URL="https://app.teste"`, `--define:import.meta.env.VITE_API_URL=""`, `--define:import.meta.env.VITE_ORCAMENTOS="${process.env.VITE_ORCAMENTOS || ''}"`, `--define:import.meta.env.PROD=true`,
  `--alias:@supabase/supabase-js=${join(aqui, 'fake-supabase/cliente.js')}`, `--alias:@capacitor/preferences=${join(aqui, 'fake-capacitor/preferences.js')}`, `--alias:@capacitor/core=${join(aqui, 'fake-capacitor/core.js')}`,
  `--alias:@capacitor/app=${join(aqui, 'fake-capacitor/app.js')}`, `--alias:@capacitor/app-launcher=${join(aqui, 'fake-capacitor/launcher.js')}`, `--alias:lucide-react=${join(aqui, 'lucide_stub.js')}`, `--alias:recharts=${process.env.RECHARTS_ALIAS || join(aqui, 'recharts_stub.js')}`,
  `--alias:pdf-lib=${caminhoPdfLib()}`, `--alias:react=${nm}/react`, `--alias:react-dom=${nm}/react-dom`], { stdio: 'inherit' });
console.log('bundle ok:', saida);
