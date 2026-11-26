// Onde achar o pdf-lib nos testes: o do projeto (npm install) ou, se não estiver instalado, a cópia global.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
export function caminhoPdfLib() {
  try { return dirname(createRequire(join(raiz, 'package.json')).resolve('pdf-lib/package.json')); } catch { /* cai para o global */ }
  return join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'pdf-lib');
}
