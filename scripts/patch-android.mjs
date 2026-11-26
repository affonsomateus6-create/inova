// Ajusta o AndroidManifest.xml gerado por `npx cap add android` para a integração InfiniteTap:
//  1) esquema de retorno  inova://tap/result  (o InfinitePay chama este endereço ao terminar a venda);
//  2) <queries> para o esquema infinitepaydash (Android 11+ precisa declarar quais apps o seu pode abrir).
// É idempotente: rodar de novo não duplica nada.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const FILTRO_RETORNO = `
            <!-- Retorno do InfinitePay (InfiniteTap): inova://tap/result -->
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="inova" android:host="tap" />
            </intent-filter>
`;
export const INTENT_QUERY = `
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <data android:scheme="infinitepaydash" />
        </intent>
`;

export function aplicarPatch(xml) {
  let out = xml;
  const avisos = [];
  if (!/<manifest[\s>]/.test(out) || !/<application[\s>]/.test(out)) throw new Error('Manifest inesperado: não achei <manifest>/<application>.');

  // 1) intent-filter do esquema de retorno dentro da MainActivity
  if (!/android:scheme="inova"/.test(out)) {
    const i = out.indexOf('</activity>');
    if (i < 0) throw new Error('Não achei </activity> (MainActivity).');
    out = out.slice(0, i) + FILTRO_RETORNO + '        ' + out.slice(i);
  }
  // O retorno precisa reutilizar a Activity que já está aberta (senão abriria uma segunda janela do app).
  const act = out.slice(out.indexOf('<activity'), out.indexOf('>', out.indexOf('<activity')));
  if (!/android:launchMode="singleTask"/.test(act)) {
    if (/android:launchMode="[^"]*"/.test(act)) { out = out.replace(/android:launchMode="[^"]*"/, 'android:launchMode="singleTask"'); avisos.push('launchMode alterado para singleTask'); }
    else { out = out.replace('<activity', '<activity\n            android:launchMode="singleTask"'); avisos.push('launchMode singleTask adicionado'); }
  }
  // 2) <queries>
  if (!/android:scheme="infinitepaydash"/.test(out)) {
    if (/<queries>/.test(out)) out = out.replace('</queries>', INTENT_QUERY + '    </queries>');
    else out = out.replace(/<application[\s>]/, (m) => `<queries>${INTENT_QUERY}    </queries>\n\n    ${m}`);
  }
  return { xml: out, avisos };
}

function principal() {
  const alvo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
  if (!fs.existsSync(alvo)) { console.error('AndroidManifest.xml não encontrado. Rode antes: npx cap add android'); process.exit(1); }
  const antes = fs.readFileSync(alvo, 'utf8');
  const { xml, avisos } = aplicarPatch(antes);
  if (xml === antes) { console.log('Manifest já estava ajustado. Nada a fazer.'); return; }
  fs.writeFileSync(alvo + '.bak', antes);
  fs.writeFileSync(alvo, xml);
  console.log('AndroidManifest.xml ajustado (backup em AndroidManifest.xml.bak).' + (avisos.length ? ' ' + avisos.join('; ') + '.' : ''));
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) principal();
