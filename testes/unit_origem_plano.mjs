// Regras puras do app: origem do cadastro (?origem=) e o que cada plano abre. Mais: nenhuma chave administrativa no código do app.
import fs from 'node:fs'; import path from 'node:path';
import { normalizarOrigem, origemDaUrl, querCadastro, registrarOrigem, origemAtual } from '../src/origem.js';
import { recursoLiberado, planoLimitado, RECURSOS_INICIAL, LIMITES_INICIAL, LIMITES_POR_PLANO, ORDEM_PLANOS, PRECO_PADRAO_CENTAVOS, planoMinimoDoRecurso, proximoPlano, conferirLimite, contarVendasDoMes } from '../src/planoRecursos.js';
import { montarUrlCheckout } from '../src/assinaturaService.js';
let ok = 0, falhas = 0; const check = (c, n) => { if (c) { ok++; console.log('OK    ' + n); } else { falhas++; console.log('FALHOU ' + n); } };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
check(normalizarOrigem('WhatsApp') === 'whatsapp' && normalizarOrigem('wpp') === 'whatsapp' && normalizarOrigem('x1') === 'whatsapp', 'origem: variações de WhatsApp viram "whatsapp"');
check(normalizarOrigem('site') === 'site' && normalizarOrigem('landing') === 'site' && normalizarOrigem('instagram') === 'outro' && normalizarOrigem('') === null, 'origem: site, outra e vazia');
check(origemDaUrl('?origem=whatsapp') === 'whatsapp' && origemDaUrl('?utm_source=site&x=1') === 'site' && origemDaUrl('?nada=1') === null, 'origem lida da URL');
check(querCadastro('?cadastro=1') && querCadastro('?origem=whatsapp') && !querCadastro('') && !querCadastro('?x=1'), 'link com origem ou cadastro=1 abre o cadastro');
check(normalizarOrigem('a'.repeat(5000) + '<script>') === 'outro', 'origem malucha vira "outro" (nunca é repassada crua)');
{ const st = mem(); check(origemAtual(st) === 'site', 'sem nada: origem padrão "site"'); registrarOrigem('?origem=whatsapp', st); check(origemAtual(st) === 'whatsapp' && registrarOrigem('', st) === 'whatsapp', 'origem fica guardada para o cadastro e o checkout'); registrarOrigem('?origem=site', st); check(origemAtual(st) === 'site', 'o link mais recente vale'); }
const ass = { estado: 'assinante', plano: 'inicial', limitarInicial: true };
const med = { ...ass, plano: 'medio' }; const av = { ...ass, plano: 'avancado' };
const livres = ['dashboard', 'clientes', 'cobranca', 'produtos'];
const trancadosInicial = ['financeiro', 'scanner', 'equipe', 'cofre', 'orcamentos', 'contas', 'fornecedores', 'investimentos', 'simulador', 'cartao_tap', 'robo_mensagens'];
check(ORDEM_PLANOS.join() === 'inicial,medio,avancado' && PRECO_PADRAO_CENTAVOS.inicial === 4700 && PRECO_PADRAO_CENTAVOS.medio === 8900 && PRECO_PADRAO_CENTAVOS.avancado === 13700, 'três planos: Inicial R$ 47, Médio R$ 89, Avançado R$ 137');
check(RECURSOS_INICIAL.every((r) => recursoLiberado(r, ass)) && livres.every((r) => recursoLiberado(r, ass)) && trancadosInicial.every((r) => !recursoLiberado(r, ass)), 'Inicial abre Início, Clientes, Cobranças e Produtos; o resto fica restrito');
check(['financeiro', 'scanner', 'investimentos', 'cartao_tap'].every((r) => recursoLiberado(r, med)) && livres.every((r) => recursoLiberado(r, med)) && ['equipe', 'cofre', 'orcamentos', 'contas', 'fornecedores', 'simulador', 'protecao_senha', 'acesso_funcionarios'].every((r) => !recursoLiberado(r, med)), 'Médio abre o Inicial + Financeiro, Scanner, Investimentos e InfinitePay (cartão); o resto fica restrito');
check(trancadosInicial.every((r) => recursoLiberado(r, av)) && recursoLiberado('orcamentos', { estado: 'teste' }) && recursoLiberado('orcamentos', { ...ass, limitarInicial: false }) && recursoLiberado('orcamentos', null), 'Avançado, teste, limitação desligada e ausência de dados: tudo liberado');
check(planoLimitado(ass) && planoLimitado(med) && !planoLimitado(av), 'planoLimitado vale para assinante do Inicial e do Médio, não do Avançado');
check(planoMinimoDoRecurso('financeiro') === 'medio' && planoMinimoDoRecurso('clientes') === 'inicial' && planoMinimoDoRecurso('orcamentos') === 'avancado' && proximoPlano('inicial') === 'medio' && proximoPlano('medio') === 'avancado', 'plano mínimo de cada tela e próximo plano para o upgrade');
// Limites de quantidade por plano
check(LIMITES_POR_PLANO.inicial.clientes === 30 && LIMITES_POR_PLANO.inicial.produtos === 20 && LIMITES_POR_PLANO.inicial.vendasMes === 50 && LIMITES_POR_PLANO.medio.clientes === 70 && LIMITES_POR_PLANO.medio.produtos === 35 && LIMITES_POR_PLANO.medio.vendasMes === 100 && LIMITES_INICIAL.clientes === 30, 'limites: Inicial 30/20/50 e Médio 70/35/100 (clientes/produtos/vendas por mês)');
check(!conferirLimite('clientes', 29, ass).bloqueado && conferirLimite('clientes', 30, ass).bloqueado && conferirLimite('clientes', 30, ass).limite === 30 && conferirLimite('clientes', 30, ass).proximo === 'medio' && conferirLimite('clientes', 500, ass).bloqueado, 'Inicial: libera até 29 clientes, trava no 30º já cadastrado e aponta o Médio');
check(!conferirLimite('clientes', 69, med).bloqueado && conferirLimite('clientes', 70, med).bloqueado && conferirLimite('clientes', 70, med).proximo === 'avancado' && !conferirLimite('clientes', 30, med).bloqueado, 'Médio: libera até 69 clientes, trava no 70º e aponta o Avançado');
check(!conferirLimite('produtos', 19, ass).bloqueado && conferirLimite('produtos', 20, ass).bloqueado && !conferirLimite('produtos', 34, med).bloqueado && conferirLimite('produtos', 35, med).bloqueado && !conferirLimite('vendasMes', 49, ass).bloqueado && conferirLimite('vendasMes', 50, ass).bloqueado && !conferirLimite('vendasMes', 99, med).bloqueado && conferirLimite('vendasMes', 100, med).bloqueado, 'produtos (20/35) e vendas do mês (50/100)');
check(!conferirLimite('clientes', 9999, av).bloqueado && !conferirLimite('produtos', 9999, { estado: 'teste' }).bloqueado && !conferirLimite('clientes', 9999, { ...ass, limitarInicial: false }).bloqueado && !conferirLimite('clientes', 9999, null).bloqueado && !conferirLimite('inventado', 9999, ass).bloqueado, 'sem limite: Avançado, teste, limitação desligada, sem dados e tipo desconhecido');
check(contarVendasDoMes([{ id: 'a', data: '2026-11-02' }, { id: 'b', data: '2026-11-03', operacaoId: 'x' }, { id: 'c', data: '2026-11-03', operacaoId: 'x' }, { id: 'd', data: '2026-10-30' }, null, { id: 'e' }], '2026-11') === 2, 'vendas do mês: carrinho com vários itens conta UMA vez e outro mês não entra');
const info = { url: 'https://pay.cakto.com.br/39gcapd', token: 'abc123abc123abc123abc123', origem: 'whatsapp', email: 'a@b.com', nome: 'Ana', telefone: '11988887766' };
const u = new URL(montarUrlCheckout(info, 'whatsapp')); check(u.searchParams.get('sck') === info.token && u.searchParams.get('callback') === info.token && u.searchParams.get('utm_source') === 'whatsapp' && u.searchParams.get('email') === 'a@b.com', 'checkout: sck/callback/origem/e-mail na URL');
let barrou = 0; for (const bad of ['http://pay.cakto.com.br/x', 'https://evil.com/x', 'https://pay.cakto.com.br.evil.com/x', 'javascript:alert(1)']) { try { montarUrlCheckout({ ...info, url: bad }); } catch (e) { barrou++; } }
check(barrou === 4, 'checkout só aceita https da Cakto (recusa http, outro domínio, domínio disfarçado e javascript:)');
// SEGURANÇA ESTÁTICA: nada de chave administrativa no código do app e nenhuma gravação de plano/assinatura direto pelo app
const raiz = process.cwd();   // a suíte roda a partir da raiz do projeto
const arqs = fs.readdirSync(path.join(raiz, 'src')).filter((f) => /\.(jsx?|mjs)$/.test(f));
const proibido = arqs.filter((f) => /service_role|SERVICE_ROLE|CAKTO_WEBHOOK_SECRET|CAKTO_CLIENT_SECRET|sb_secret_[A-Za-z0-9]/.test(fs.readFileSync(path.join(raiz, 'src', f), 'utf8')) && f !== 'supabase.js');
check(proibido.length === 0, 'nenhum arquivo do app cita chave de serviço/secret da Cakto' + (proibido.length ? ' → ' + proibido : ''));
const escrevePlano = arqs.filter((f) => /from\(["'](assinaturas|assinatura_pagamentos|cakto_eventos|checkouts|assinatura_planos)["']\)\.(insert|update|upsert|delete)/.test(fs.readFileSync(path.join(raiz, 'src', f), 'utf8')));
check(escrevePlano.length === 0, 'o app nunca grava direto nas tabelas de assinatura/pagamento/eventos');
const sql = fs.readFileSync(path.join(raiz, 'supabase/migrations/0011_assinaturas_cakto.sql'), 'utf8');
check(/revoke all on function public\.cakto_aplicar\(jsonb, jsonb\) from public, anon, authenticated/.test(sql) && /grant execute on function public\.cakto_aplicar\(jsonb, jsonb\) to service_role/.test(sql), 'SQL: cakto_aplicar só pode ser chamada pela chave de serviço (Edge Function)');
for (const t of ['assinaturas', 'assinatura_pagamentos', 'cakto_eventos', 'checkouts', 'cancelamentos_solicitados', 'testes_gratis', 'assinatura_config', 'assinatura_planos', 'admins']) check(new RegExp('alter table public\\.' + t + ' enable row level security').test(sql), 'SQL: RLS ligado em ' + t);
check(!/grant (insert|update|delete)[^;]*on public\.(assinaturas|assinatura_pagamentos|cakto_eventos|checkouts)[^;]*to (anon|authenticated)/i.test(sql), 'SQL: nenhum INSERT/UPDATE/DELETE liberado ao cliente nas tabelas de assinatura');
console.log(`\n${ok} OK, ${falhas} falharam`); process.exit(falhas ? 1 : 0);
