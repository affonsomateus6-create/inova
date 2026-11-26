// Teste ESTÁTICO das regras (roda sem emulador): garante, lendo o próprio arquivo, que ninguém abriu uma brecha por engano.
// Não substitui o teste com emulador (regras.emulador.test.mjs), que executa as regras de verdade.
import { teste, assert } from './ajuda.mjs';
import { readFileSync } from 'node:fs';
import { IDS_RECURSOS } from '../src/core/catalogo.js';
const regras = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
const semComentarios = regras.replace(/\/\/.*$/gm, '');
const bloco = (nome) => { const i = semComentarios.search(new RegExp(`match /${nome}/\\{`)); assert.ok(i >= 0, `bloco ${nome} não existe`); let d = 0, k = semComentarios.indexOf('{', semComentarios.indexOf('{', i) + 1); const ini = k; for (; k < semComentarios.length; k++) { if (semComentarios[k] === '{') d++; if (semComentarios[k] === '}') { d--; if (d === 0) break; } } return semComentarios.slice(i, k + 1); };

teste('REGRAS: chaves e parênteses balanceados; nenhuma regra libera tudo ("if true")', () => {
  for (const [a, b] of [['{', '}'], ['(', ')'], ['[', ']']]) assert.equal(semComentarios.split(a).length, semComentarios.split(b).length, `${a}${b} desbalanceado`);
  assert.ok(!/allow[^;]*:\s*if\s+true\s*;/.test(semComentarios), 'existe "allow ... if true"');
});
teste('REGRAS: planos, config, assinaturas, pagamentos e as coleções internas NÃO aceitam escrita do app (write: if false)', () => {
  for (const c of ['planos', 'config', 'assinaturas', 'pagamentos', 'checkouts', 'eventosPagamento', 'assinaturasProvedor', 'vinculosPendentes', 'alertasAdmin', 'logsAdmin']) {
    const b = bloco(c); assert.match(b, /allow (read, )?write: if false;/, `${c}: falta "write: if false"`);
    assert.ok(!/allow[^;]*(create|update|delete)[^;]*:/.test(b), `${c}: tem create/update/delete explícito`);
    for (const m of b.matchAll(/allow ([^:]*write[^:]*):\s*if ([^;]*);/g)) assert.equal(m[2].trim(), 'false', `${c}: write com condição "${m[2]}"`);
  }
});
teste('REGRAS: a assinatura só pode ser LIDA pelo dono, sem listar; pagamentos só os próprios; coleções internas não são legíveis', () => {
  const a = bloco('assinaturas'); assert.match(a, /allow get: if dono\(uid\);/); assert.match(a, /allow list: if false;/);
  assert.match(bloco('pagamentos'), /resource\.data\.uid == request\.auth\.uid/);
  for (const c of ['checkouts', 'eventosPagamento', 'assinaturasProvedor', 'vinculosPendentes', 'alertasAdmin', 'logsAdmin']) assert.match(bloco(c), /allow read, write: if false;/, c);
});
teste('REGRAS: TODO módulo do catálogo que depende de plano tem regra com recursoLiberado e o curinga o EXCLUI (senão o OU anula o bloqueio)', () => {
  const modulos = ['clientes', 'produtos', 'cobranca', 'financeiro', 'investimentos', 'contas', 'fornecedores', 'equipe', 'cofre'];
  for (const m of modulos) { assert.ok(IDS_RECURSOS.includes(m), `${m} não está no catálogo`); assert.match(semComentarios, new RegExp(`match /${m}/\\{docId\\}\\s*\\{[^}]*recursoLiberado\\('${m}'\\)`), `${m}: sem recursoLiberado`); }
  const curinga = /match \/\{colecao\}\/\{docId\} \{([^}]*)\}/.exec(semComentarios)[1];
  for (const m of ['onboarding', ...modulos]) assert.ok(curinga.includes(`'${m}'`), `curinga não exclui ${m}`);
});
teste('REGRAS: sem configuração ou sem assinatura => NEGADO (falha fechada); acesso só com status válido e prazo conferido pelo servidor', () => {
  const f = /function recursoLiberado[\s\S]*?\n    \}/.exec(semComentarios)[0];
  assert.match(f, /exists\(\/databases\/\$\(database\)\/documents\/config\/geral\)/); assert.match(f, /exists\(\/databases\/\$\(database\)\/documents\/assinaturas\/\$\(request\.auth\.uid\)\)/); assert.match(f, /recursos\.get\(recurso, false\) == true/);
  const v = /function assinaturaVale[\s\S]*?\n    \}/.exec(semComentarios)[0]; assert.match(v, /'ativa', 'em_atraso', 'cancelada'/); assert.match(v, /get\('acessoAteMs', null\) is number/); assert.match(v, /a\.acessoAteMs \+/); assert.match(v, /request\.time\.toMillis\(\)/);
});
teste('REGRAS: o perfil do usuário continua SEM campos de plano/assinatura/preço (o cliente não pode se auto-promover por aí)', () => {
  const perfil = /function perfilValido[\s\S]*?hasOnly\(\[([^\]]*)\]\)/.exec(semComentarios)[1];
  assert.ok(!/plano|assinatura|status|preco|valor|admin/i.test(perfil), perfil);
});
