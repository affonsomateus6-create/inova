import assert from 'node:assert';
import fs from 'node:fs';
import { aplicarPatch } from './patch-android.mjs';
// Aproximação do AndroidManifest do template Capacitor 6 (o arquivo real só existe depois de `npx cap add android`).
const FIXTURE = `<?xml version="1.0" encoding="utf-8" ?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <application
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:theme="@style/AppTheme">

        <activity
            android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode"
            android:name=".MainActivity"
            android:label="@string/title_activity_main"
            android:theme="@style/AppTheme.NoActionBarLaunch"
            android:launchMode="singleTask"
            android:exported="true">

            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>

        </activity>
    </application>

    <uses-permission android:name="android.permission.INTERNET" />
</manifest>
`;
let ok = 0; const t = (n, f) => { try { f(); ok++; console.log('OK  ', n); } catch (e) { console.log('FALHOU', n, '->', e.message); process.exitCode = 1; } };
const r1 = aplicarPatch(FIXTURE).xml;
t('adiciona o esquema de retorno inova://tap', () => { assert.ok(r1.includes('android:scheme="inova" android:host="tap"')); assert.ok(r1.includes('android.intent.category.BROWSABLE')); });
t('mantém o filtro LAUNCHER original', () => assert.ok(r1.includes('android.intent.category.LAUNCHER')));
t('declara <queries> para infinitepaydash ANTES de <application>', () => { assert.ok(r1.includes('android:scheme="infinitepaydash"')); assert.ok(r1.indexOf('<queries>') < r1.indexOf('<application')); });
t('IDEMPOTENTE: rodar duas vezes não duplica nada', () => { const r2 = aplicarPatch(r1).xml; assert.strictEqual(r2, r1); assert.strictEqual((r2.match(/android:scheme="inova"/g) || []).length, 1); });
t('launchMode singleTask garantido (adiciona ou corrige)', () => {
  assert.ok(aplicarPatch(FIXTURE.replace('android:launchMode="singleTask"', '')).xml.includes('android:launchMode="singleTask"'));
  assert.ok(aplicarPatch(FIXTURE.replace('singleTask', 'standard')).xml.includes('android:launchMode="singleTask"'));
});
t('reaproveita um <queries> existente em vez de criar outro', () => {
  const comQ = FIXTURE.replace('<application', '<queries><package android:name="com.exemplo" /></queries>\n    <application');
  const r = aplicarPatch(comQ).xml; assert.strictEqual((r.match(/<queries>/g) || []).length, 1); assert.ok(r.includes('com.exemplo') && r.includes('infinitepaydash'));
});
t('manifest inesperado gera erro claro', () => assert.throws(() => aplicarPatch('<foo/>'), /Manifest inesperado/));
fs.writeFileSync(new URL('./.manifest-patched.xml', import.meta.url), r1);
console.log(`${ok} testes passaram`);
