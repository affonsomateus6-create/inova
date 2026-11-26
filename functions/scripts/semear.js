// Cria os planos e a configuração iniciais (SEM sobrescrever o que já existe, a menos que use --forcar).
// Uso:  cd functions && GOOGLE_APPLICATION_CREDENTIALS=chave-servico.json node scripts/semear.js
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { PLANOS_PADRAO, CONFIG_PADRAO } from '../src/core/catalogo.js';
initializeApp({ credential: applicationDefault(), projectId: 'inova-4d8b5' });
const db = getFirestore(); const forcar = process.argv.includes('--forcar');
for (const p of Object.values(PLANOS_PADRAO)) {
  const ref = db.collection('planos').doc(p.id);
  if (!forcar && (await ref.get()).exists) { console.log(`plano "${p.id}" já existe — mantido`); continue; }
  await ref.set({ ...p, atualizadoEm: new Date().toISOString() }); console.log(`plano "${p.id}" criado`);
}
const cfg = db.collection('config').doc('geral');
if (!forcar && (await cfg.get()).exists) console.log('config já existe — mantida'); else { await cfg.set({ ...CONFIG_PADRAO, atualizadoEm: new Date().toISOString() }); console.log('config criada (exigirAssinatura = false: ninguém é bloqueado até você ligar)'); }
