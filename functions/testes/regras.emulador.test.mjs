// TESTE COM EMULADOR DO FIRESTORE — executa as regras DE VERDADE. NÃO FOI EXECUTADO no ambiente de desenvolvimento
// (não há emulador nem rede lá). Rode no seu computador:
//   npm i -D @firebase/rules-unit-testing firebase && npx firebase emulators:exec --only firestore "node functions/testes/regras.emulador.test.mjs"
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { readFileSync } from 'node:fs';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, getDocs, collection, query, where } from 'firebase/firestore';
const env = await initializeTestEnvironment({ projectId: 'inova-teste', firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') } });
const AGORA = Date.now(); const DIA = 86400000;
let ok = 0, falhas = 0; const t = async (n, f) => { try { await f(); ok++; console.log('OK    ' + n); } catch (e) { falhas++; console.log('FALHOU ' + n + ' — ' + e.message.split('\n')[0]); } };
const semear = async (assin) => env.withSecurityRulesDisabled(async (c) => { const db = c.firestore();
  await setDoc(doc(db, 'config/geral'), { exigirAssinatura: true, diasCarencia: 3, toleranciaRenovacaoHoras: 24 });
  await setDoc(doc(db, 'planos/inicial'), { id: 'inicial', recursos: { clientes: true, equipe: false } }); await setDoc(doc(db, 'planos/avancado'), { id: 'avancado', recursos: { clientes: true, equipe: true } });
  if (assin) await setDoc(doc(db, 'assinaturas/u1'), assin); });
const u1 = () => env.authenticatedContext('u1', { email: 'a@a.com' }).firestore(); const u2 = () => env.authenticatedContext('u2', { email: 'b@b.com' }).firestore(); const anon = () => env.unauthenticatedContext().firestore();
const ativa = (planoId, extra = {}) => ({ uid: 'u1', planoId, status: 'ativa', acessoAteMs: AGORA + 10 * DIA, ...extra });

await env.clearFirestore(); await semear(ativa('inicial'));
await t('cliente NÃO consegue alterar o próprio plano, status, preço ou data (create/update/delete)', async () => { const d = u1();
  await assertFails(updateDoc(doc(d, 'assinaturas/u1'), { planoId: 'avancado' })); await assertFails(setDoc(doc(d, 'assinaturas/u1'), ativa('avancado'))); await assertFails(updateDoc(doc(d, 'assinaturas/u1'), { status: 'ativa', acessoAteMs: AGORA + 999 * DIA })); await assertFails(deleteDoc(doc(d, 'assinaturas/u1')));
  await assertFails(setDoc(doc(d, 'assinaturas/novo'), ativa('avancado'))); });
await t('cliente NÃO consegue editar planos, preços, configuração, pagamentos nem coleções internas', async () => { const d = u1();
  await assertFails(updateDoc(doc(d, 'planos/inicial'), { recursos: { equipe: true } })); await assertFails(setDoc(doc(d, 'planos/gratis'), { id: 'gratis' })); await assertFails(updateDoc(doc(d, 'config/geral'), { exigirAssinatura: false }));
  await assertFails(setDoc(doc(d, 'pagamentos/p1'), { uid: 'u1', status: 'pago' })); await assertFails(setDoc(doc(d, 'checkouts/x'), { uid: 'u1' })); await assertFails(getDoc(doc(d, 'eventosPagamento/x'))); await assertFails(getDoc(doc(d, 'alertasAdmin/x'))); });
await t('leitura: o dono lê a PRÓPRIA assinatura; não lê a dos outros, nem lista; planos e config legíveis só logado', async () => {
  await assertSucceeds(getDoc(doc(u1(), 'assinaturas/u1'))); await assertFails(getDoc(doc(u2(), 'assinaturas/u1'))); await assertFails(getDocs(collection(u1(), 'assinaturas'))); await assertFails(getDoc(doc(anon(), 'assinaturas/u1')));
  await assertSucceeds(getDoc(doc(u1(), 'planos/inicial'))); await assertSucceeds(getDoc(doc(u1(), 'config/geral'))); await assertFails(getDoc(doc(anon(), 'planos/inicial'))); });
await t('pagamentos: lê só os próprios', async () => { await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'pagamentos/p1'), { uid: 'u1' }); await setDoc(doc(c.firestore(), 'pagamentos/p2'), { uid: 'u2' }); });
  await assertSucceeds(getDoc(doc(u1(), 'pagamentos/p1'))); await assertFails(getDoc(doc(u1(), 'pagamentos/p2'))); await assertSucceeds(getDocs(query(collection(u1(), 'pagamentos'), where('uid', '==', 'u1')))); await assertFails(getDocs(collection(u1(), 'pagamentos'))); });
await t('PLANO INICIAL: pode gravar em users/u1/clientes, NÃO em users/u1/equipe (nem pelo curinga)', async () => { await assertSucceeds(setDoc(doc(u1(), 'users/u1/clientes/c1'), { nome: 'x' })); await assertFails(setDoc(doc(u1(), 'users/u1/equipe/f1'), { nome: 'x' })); });
await t('PLANO AVANÇADO: pode gravar em users/u1/equipe', async () => { await env.clearFirestore(); await semear(ativa('avancado')); await assertSucceeds(setDoc(doc(u1(), 'users/u1/equipe/f1'), { nome: 'x' })); });
await t('outro usuário não grava nas coleções do dono', async () => { await assertFails(setDoc(doc(u2(), 'users/u1/clientes/c1'), { nome: 'x' })); });
await t('assinatura VENCIDA, ENCERRADA ou sem assinatura: módulos protegidos negados', async () => {
  for (const a of [ativa('avancado', { acessoAteMs: AGORA - 5 * DIA }), ativa('avancado', { status: 'encerrada' }), ativa('avancado', { status: 'pausada' }), ativa('avancado', { acessoAteMs: null }), null]) { await env.clearFirestore(); await semear(a); await assertFails(setDoc(doc(u1(), 'users/u1/equipe/f1'), { nome: 'x' })); } });
await t('em atraso dentro da carência (3 dias) vale; cancelada vale até o fim do período', async () => {
  await env.clearFirestore(); await semear(ativa('avancado', { status: 'em_atraso', acessoAteMs: AGORA - 2 * DIA })); await assertSucceeds(setDoc(doc(u1(), 'users/u1/equipe/f1'), { n: 1 }));
  await env.clearFirestore(); await semear(ativa('avancado', { status: 'em_atraso', acessoAteMs: AGORA - 4 * DIA })); await assertFails(setDoc(doc(u1(), 'users/u1/equipe/f1'), { n: 1 }));
  await env.clearFirestore(); await semear(ativa('avancado', { status: 'cancelada', acessoAteMs: AGORA + 2 * DIA })); await assertSucceeds(setDoc(doc(u1(), 'users/u1/equipe/f1'), { n: 1 })); });
await t('SEM a config => NEGADO (falha fechada); com exigirAssinatura=false (lançamento) => liberado', async () => {
  await env.clearFirestore(); await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'assinaturas/u1'), ativa('avancado')); await setDoc(doc(c.firestore(), 'planos/avancado'), { id: 'avancado', recursos: { equipe: true } }); }); await assertFails(setDoc(doc(u1(), 'users/u1/equipe/f1'), { n: 1 }));
  await env.clearFirestore(); await semear(null); await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'config/geral'), { exigirAssinatura: false }); }); await assertSucceeds(setDoc(doc(u1(), 'users/u1/equipe/f1'), { n: 1 })); });
await t('perfil: continua sem aceitar campos de plano', async () => { await assertFails(setDoc(doc(u1(), 'users/u1'), { email: 'a@a.com', nome: 'x', planoId: 'avancado' })); });
console.log(`\n${ok} OK, ${falhas} falhas`); await env.cleanup(); process.exit(falhas ? 1 : 0);
