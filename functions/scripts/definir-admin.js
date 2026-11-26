// Dá o selo de administrador a UMA conta existente (o selo vai no token de login; a pessoa precisa sair e entrar de novo).
// Uso:  cd functions && GOOGLE_APPLICATION_CREDENTIALS=chave-servico.json node scripts/definir-admin.js seu@email.com
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
initializeApp({ credential: applicationDefault(), projectId: 'inova-4d8b5' });
const email = process.argv[2]; if (!email) { console.error('Informe o e-mail da conta.'); process.exit(1); }
const auth = getAuth(); const u = await auth.getUserByEmail(email);
await auth.setCustomUserClaims(u.uid, { ...(u.customClaims || {}), admin: true });
console.log(`Selo de administrador aplicado a ${email} (uid ${u.uid}). Saia e entre de novo no app.`);
