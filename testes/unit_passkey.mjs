// Face ID / digital validado no SERVIDOR: o código REAL da Edge Function (supabase/functions/passkey) com um "aparelho" simulado que assina de verdade
// (ES256 e RS256) e um banco em memória. Prova o caminho feliz e cada recusa: replay, origem, desafio, assinatura adulterada, sem Face ID, contador, etc.
import { webcrypto as crypto } from 'node:crypto';
import { concluirEntrada, concluirRegistro, opcoesEntrada, opcoesRegistro, removerCredencial, minhaCredencial, MAX_PASSKEYS, TTL_DESAFIO_MS } from '../supabase/functions/passkey/logica.mjs';
import { derParaRaw, paraB64, deB64 } from '../supabase/functions/passkey/webauthn.mjs';
let ok = 0, falhas = 0; const check = (c, n, extra = '') => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n + ' ' + extra); } };
const enc = new TextEncoder(); const ORIGEM = 'https://inova-blue.vercel.app'; const PERMITIDAS = [ORIGEM]; const sha = async (b) => new Uint8Array(await crypto.subtle.digest('SHA-256', b));
const U1 = { id: '11111111-1111-4111-8111-111111111111', email: 'ana@teste.com', nome: 'Ana' }; const U2 = { id: '22222222-2222-4222-8222-222222222222', email: 'beto@teste.com', nome: 'Beto' };

function repoMemoria() {
  const S = { desafios: new Map(), creds: new Map(), usuarios: new Map([[U1.id, { ...U1 }], [U2.id, { ...U2 }]]), tokens: [], seq: 0 };
  return { S,
    async limparExpirados(iso) { for (const [k, d] of S.desafios) if (d.expira_em < iso) S.desafios.delete(k); },
    async criarDesafio(row) { const id = '00000000-0000-4000-8000-' + String(++S.seq).padStart(12, '0'); S.desafios.set(id, { id, ...row }); return id; },
    async consumirDesafio(id, tipo) { const d = S.desafios.get(id); if (!d || d.tipo !== tipo) return null; S.desafios.delete(id); return d; },
    async buscarCredencial(id) { return S.creds.get(id) || null; },
    async contarCredenciais(uid) { return [...S.creds.values()].filter((c) => c.user_id === uid).length; },
    async salvarCredencial(r) { S.creds.set(r.credential_id, { ...r }); },
    async registrarUso(id, n) { S.creds.get(id).sign_count = n; },
    async removerCredencial(uid, id) { const c = S.creds.get(id); if (c && c.user_id === uid) S.creds.delete(id); },
    async usuario(uid) { const u = S.usuarios.get(uid); return u ? { id: u.id, email: u.email, banido: !!u.banido } : null; },
    async gerarToken(email) { const t = 'tok-' + (S.tokens.length + 1) + '-' + email; S.tokens.push(t); return t; },
  };
}
const rawParaDer = (raw) => { const f = (b) => { let i = 0; while (i < b.length - 1 && b[i] === 0) i++; b = b.slice(i); if (b[0] & 0x80) b = Uint8Array.from([0, ...b]); return [0x02, b.length, ...b]; }; const r = f(raw.slice(0, 32)), s = f(raw.slice(32)); return Uint8Array.from([0x30, r.length + s.length, ...r, ...s]); };

// "Aparelho": guarda a chave privada e assina como o Face ID faria.
async function novoAparelho(alg = -7) {
  const par = alg === -7 ? await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) : await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const spki = paraB64(await crypto.subtle.exportKey('spki', par.publicKey)); const idCred = paraB64(crypto.getRandomValues(new Uint8Array(32)));
  return { alg, spki, id: idCred, contador: 0,
    cdj: (tipo, challenge, origem = ORIGEM) => paraB64(enc.encode(JSON.stringify({ type: tipo, challenge, origin: origem, crossOrigin: false }))),
    async assinar({ challenge, origem = ORIGEM, flags = 0x05, rp = new URL(ORIGEM).hostname, contador = null, adulterar = false }) {
      const c = contador === null ? ++this.contador : contador; const ad = new Uint8Array(37); ad.set(await sha(enc.encode(rp)), 0); ad[32] = flags; ad[33] = c >>> 24; ad[34] = (c >>> 16) & 255; ad[35] = (c >>> 8) & 255; ad[36] = c & 255;
      const cdRaw = enc.encode(JSON.stringify({ type: 'webauthn.get', challenge, origin: origem, crossOrigin: false }));
      const dados = new Uint8Array(37 + 32); dados.set(ad, 0); dados.set(await sha(cdRaw), 37);
      let sig = new Uint8Array(await crypto.subtle.sign(alg === -7 ? { name: 'ECDSA', hash: 'SHA-256' } : { name: 'RSASSA-PKCS1-v1_5' }, par.privateKey, dados)); if (alg === -7) sig = rawParaDer(sig);
      if (adulterar) sig[sig.length - 1] ^= 1;
      return { id: this.id, clientDataJSON: paraB64(cdRaw), authenticatorData: paraB64(ad), signature: paraB64(sig) };
    } };
}
const agora = () => Date.now();
async function registrar(repo, ap, usuario = U1, extra = {}) {
  const o = await opcoesRegistro({ repo, usuario, origem: ORIGEM, origensPermitidas: PERMITIDAS, agora: agora() });
  if (!o.ok) return o;
  return concluirRegistro({ repo, usuario, origensPermitidas: PERMITIDAS, agora: agora(), p: { desafioId: o.desafioId, id: ap.id, clientDataJSON: ap.cdj('webauthn.create', o.challenge), publicKey: ap.spki, alg: ap.alg, transports: ['internal'], ...extra } });
}
const entrar = async (repo, ap, opc = {}) => { const o = await opcoesEntrada({ repo, origem: ORIGEM, origensPermitidas: PERMITIDAS, agora: agora() }); const a = await ap.assinar({ challenge: o.challenge, ...opc }); return { o, a, r: await concluirEntrada({ repo, origensPermitidas: PERMITIDAS, agora: agora(), p: { desafioId: o.desafioId, ...a } }) }; };

(async () => {
  // DER: r/s com zero na frente, com bit alto e curtos viram sempre 64 bytes
  const raw = new Uint8Array(64); raw[0] = 0x80; raw[31] = 7; raw[32] = 0; raw[33] = 1; raw[63] = 9; const volta = derParaRaw(rawParaDer(raw)); check(volta.length === 64 && volta.every((v, i) => v === raw[i]), 'DER ↔ r||s: valores com bit alto, zeros à esquerda e curtos voltam idênticos');
  const rp = repoMemoria(); const ap = await novoAparelho(-7);
  const o = await opcoesRegistro({ repo: rp, usuario: U1, origem: ORIGEM, origensPermitidas: PERMITIDAS, agora: agora() });
  check(o.ok && o.rp.id === 'inova-blue.vercel.app' && o.challenge.length >= 43 && deB64(o.challenge).length === 32 && o.desafioId, 'registro: o servidor sorteia um desafio de 32 bytes e o rpId vem do endereço do app');
  check((await opcoesRegistro({ repo: rp, usuario: null, origem: ORIGEM, origensPermitidas: PERMITIDAS, agora: agora() })).erro === 'login', 'registro: sem estar logado é recusado');
  check((await opcoesRegistro({ repo: rp, usuario: U1, origem: 'https://site-falso.com', origensPermitidas: PERMITIDAS, agora: agora() })).erro === 'origem', 'registro: pedido vindo de outro site é recusado');
  const reg = await concluirRegistro({ repo: rp, usuario: U1, origensPermitidas: PERMITIDAS, agora: agora(), p: { desafioId: o.desafioId, id: ap.id, clientDataJSON: ap.cdj('webauthn.create', o.challenge), publicKey: ap.spki, alg: -7, transports: ['internal', 'xxx'] } });
  check(reg.ok && rp.S.creds.get(ap.id).user_id === U1.id && rp.S.creds.get(ap.id).transports.join() === 'internal' && !/PRIVATE/.test(JSON.stringify([...rp.S.creds.values()])), 'registro: guarda só a chave PÚBLICA, ligada à conta (transports desconhecidos descartados)');
  check((await concluirRegistro({ repo: rp, usuario: U1, origensPermitidas: PERMITIDAS, agora: agora(), p: { desafioId: o.desafioId, id: ap.id, clientDataJSON: ap.cdj('webauthn.create', o.challenge), publicKey: ap.spki, alg: -7 } })).ok === false, 'registro: o desafio é de uso ÚNICO (repetir o mesmo pedido falha)');
  // outros ataques no registro
  const ap2 = await novoAparelho(-7); const o2 = await opcoesRegistro({ repo: rp, usuario: U1, origem: ORIGEM, origensPermitidas: PERMITIDAS, agora: agora() });
  check((await concluirRegistro({ repo: rp, usuario: U2, origensPermitidas: PERMITIDAS, agora: agora(), p: { desafioId: o2.desafioId, id: ap2.id, clientDataJSON: ap2.cdj('webauthn.create', o2.challenge), publicKey: ap2.spki, alg: -7 } })).ok === false, 'registro: o desafio de uma conta não vale para outra');
  const o3 = await opcoesRegistro({ repo: rp, usuario: U1, origem: ORIGEM, origensPermitidas: PERMITIDAS, agora: agora() });
  check((await concluirRegistro({ repo: rp, usuario: U1, origensPermitidas: PERMITIDAS, agora: agora(), p: { desafioId: o3.desafioId, id: ap2.id, clientDataJSON: ap2.cdj('webauthn.create', 'outro-desafio'), publicKey: ap2.spki, alg: -7 } })).ok === false, 'registro: desafio errado no clientData é recusado');
  const o4 = await opcoesRegistro({ repo: rp, usuario: U1, origem: ORIGEM, origensPermitidas: PERMITIDAS, agora: agora() });
  check((await concluirRegistro({ repo: rp, usuario: U1, origensPermitidas: PERMITIDAS, agora: agora(), p: { desafioId: o4.desafioId, id: ap2.id, clientDataJSON: ap2.cdj('webauthn.create', o4.challenge, 'https://site-falso.com'), publicKey: ap2.spki, alg: -7 } })).ok === false, 'registro: clientData de outra origem é recusado');
  const o5 = await opcoesRegistro({ repo: rp, usuario: U1, origem: ORIGEM, origensPermitidas: PERMITIDAS, agora: agora() });
  check((await concluirRegistro({ repo: rp, usuario: U1, origensPermitidas: PERMITIDAS, agora: agora(), p: { desafioId: o5.desafioId, id: ap2.id, clientDataJSON: ap2.cdj('webauthn.create', o5.challenge), publicKey: paraB64(crypto.getRandomValues(new Uint8Array(40))), alg: -7 } })).ok === false, 'registro: chave pública inválida é recusada');
  const o6 = await opcoesRegistro({ repo: rp, usuario: U1, origem: ORIGEM, origensPermitidas: PERMITIDAS, agora: agora() });
  check((await concluirRegistro({ repo: rp, usuario: U1, origensPermitidas: PERMITIDAS, agora: agora() + TTL_DESAFIO_MS + 1000, p: { desafioId: o6.desafioId, id: ap2.id, clientDataJSON: ap2.cdj('webauthn.create', o6.challenge), publicKey: ap2.spki, alg: -7 } })).ok === false, 'registro: desafio vencido (mais de 2 min) é recusado');
  const outro = await registrar(rp, { ...ap, spki: ap2.spki, cdj: ap.cdj, alg: -7 }, U2);
  check(outro.ok === false && rp.S.creds.get(ap.id).user_id === U1.id, 'registro: credencial que já é de uma conta NUNCA é tomada por outra');

  // ENTRAR
  const e1 = await entrar(rp, ap);
  check(e1.o.ok && e1.r.ok && e1.r.email === 'ana@teste.com' && /^tok-/.test(e1.r.token_hash), 'entrar: assinatura certa => o servidor devolve o token de entrada da conta certa');
  check(rp.S.creds.get(ap.id).sign_count === 1, 'entrar: o contador do aparelho é guardado');
  check((await concluirEntrada({ repo: rp, origensPermitidas: PERMITIDAS, agora: agora(), p: { desafioId: e1.o.desafioId, ...e1.a } })).ok === false, 'entrar: repetir a MESMA resposta (replay) falha: o desafio já foi usado');
  check((await entrar(rp, ap, { adulterar: true })).r.ok === false, 'entrar: assinatura adulterada (1 bit) é recusada');
  check((await entrar(rp, ap, { origem: 'https://site-falso.com' })).r.ok === false, 'entrar: assinado para outro site (phishing) é recusado');
  check((await entrar(rp, ap, { rp: 'site-falso.com' })).r.ok === false, 'entrar: rpIdHash de outro domínio é recusado');
  check((await entrar(rp, ap, { flags: 0x01 })).r.ok === false, 'entrar: sem confirmação do Face ID/digital (flag UV desligada) é recusado');
  check((await entrar(rp, ap, { flags: 0x04 })).r.ok === false, 'entrar: sem "usuário presente" (flag UP) é recusado');
  const ant = rp.S.creds.get(ap.id).sign_count; check((await entrar(rp, ap, { contador: ant })).r.ok === false, 'entrar: contador que não subiu (chave possivelmente copiada) é recusado');
  check((await entrar(rp, ap, { contador: ant + 5 })).r.ok === true, 'entrar: contador maior é aceito');
  // outra chave tentando entrar com o id da credencial
  const ladrao = await novoAparelho(-7); ladrao.id = ap.id; check((await entrar(rp, ladrao)).r.ok === false, 'entrar: outra chave usando o id da credencial é recusada');
  check((await entrar(rp, await novoAparelho(-7))).r.ok === false, 'entrar: credencial desconhecida é recusada');
  // desafio do tipo errado e vencido
  const oReg = await opcoesRegistro({ repo: rp, usuario: U1, origem: ORIGEM, origensPermitidas: PERMITIDAS, agora: agora() }); const aReg = await ap.assinar({ challenge: oReg.challenge });
  check((await concluirEntrada({ repo: rp, origensPermitidas: PERMITIDAS, agora: agora(), p: { desafioId: oReg.desafioId, ...aReg } })).ok === false, 'entrar: desafio de REGISTRO não vale para entrar');
  const oV = await opcoesEntrada({ repo: rp, origem: ORIGEM, origensPermitidas: PERMITIDAS, agora: agora() }); const aV = await ap.assinar({ challenge: oV.challenge });
  check((await concluirEntrada({ repo: rp, origensPermitidas: PERMITIDAS, agora: agora() + TTL_DESAFIO_MS + 1000, p: { desafioId: oV.desafioId, ...aV } })).ok === false, 'entrar: desafio vencido é recusado');
  check((await concluirEntrada({ repo: rp, origensPermitidas: PERMITIDAS, agora: agora(), p: { desafioId: 'nao-e-uuid', ...aV } })).erro === 'pedido' && (await concluirEntrada({ repo: rp, origensPermitidas: PERMITIDAS, agora: agora(), p: null })).erro === 'pedido', 'entrar: pedido malformado é recusado sem quebrar');
  rp.S.usuarios.get(U1.id).banido = true; check((await entrar(rp, ap, { contador: 99 })).r.ok === false, 'entrar: conta bloqueada não abre sessão'); rp.S.usuarios.get(U1.id).banido = false;
  check(rp.S.tokens.length === 2, 'só as entradas válidas geraram token (' + rp.S.tokens.length + ')');
  // RS256 (Windows Hello)
  const rs = await novoAparelho(-257); const rr = await registrar(rp, rs, U2); check(rr.ok && (await entrar(rp, rs)).r.email === 'beto@teste.com', 'RS256 (Windows Hello): registra e entra');
  // ES256 com chave RSA registrada como ES256 não passa
  const err = await novoAparelho(-257); const o7 = await opcoesRegistro({ repo: rp, usuario: U2, origem: ORIGEM, origensPermitidas: PERMITIDAS, agora: agora() });
  check((await concluirRegistro({ repo: rp, usuario: U2, origensPermitidas: PERMITIDAS, agora: agora(), p: { desafioId: o7.desafioId, id: err.id, clientDataJSON: err.cdj('webauthn.create', o7.challenge), publicKey: err.spki, alg: -7 } })).ok === false, 'registro: algoritmo que não bate com a chave é recusado');
  // limite, remover, verificar
  const rl = repoMemoria(); let n = 0; for (let i = 0; i < MAX_PASSKEYS; i++) { const a = await novoAparelho(-7); if ((await registrar(rl, a)).ok) n++; }
  const extra = await novoAparelho(-7); check(n === MAX_PASSKEYS && (await registrar(rl, extra)).erro === 'limite', 'limite de ' + MAX_PASSKEYS + ' aparelhos por conta');
  const id1 = [...rl.S.creds.keys()][0];
  check((await minhaCredencial({ repo: rl, usuario: U1, id: id1 })).ativa === true && (await minhaCredencial({ repo: rl, usuario: U2, id: id1 })).ativa === false, 'verificar: só o dono vê a credencial como ativa');
  await removerCredencial({ repo: rl, usuario: U2, id: id1 }); check(rl.S.creds.has(id1), 'remover: outra conta não remove');
  await removerCredencial({ repo: rl, usuario: U1, id: id1 }); check(!rl.S.creds.has(id1), 'remover: o dono remove a credencial do servidor');
  console.log('\n' + ok + ' OK, ' + falhas + ' falhas'); process.exit(falhas ? 1 : 0);
})();
