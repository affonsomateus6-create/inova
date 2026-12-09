// =====================================================================================================================
// "MEU PLANO" (cliente) e "CLIENTES E ASSINATURAS" (administrador). Só tela: os dados vêm do banco por funções que conferem o
// usuário (assinaturaService.js). Nada aqui libera acesso: quem libera é a Edge Function do webhook da Cakto, depois que a
// Cakto confirma o pagamento. Os componentes comuns do app chegam por usarKitAssinatura() (chamado em App.jsx).
// =====================================================================================================================
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TelaAcesso from './TelaAcesso.jsx';
import * as S from './assinaturaService';
import { ORDEM_PLANOS, NOME_PLANO } from './planoRecursos';
const nomePlano = (p) => NOME_PLANO[p] || p || '—';

let K = {};   // T, Modal, Field, inputStyle, btnPrimary, btnGhost, PURPLE, PURPLE_TEXT, PURPLE_SOFT, ConfirmDialog, locale
export const usarKitAssinatura = (k) => { K = k; };
const t = (a, b) => K.T(a, b);
const MUDO = 'var(--k-8a84a0-text,#8A84A0)'; const TEXTO = 'var(--k-1f1b33-text,#1F1B33)'; const LINHA = 'var(--k-f0eefa-line,#F0EEFA)'; const SUAVE = 'var(--k-f6f5fc-bg,#F6F5FC)';
const ERRO = 'var(--k-b0472d-text,#B0472D)'; const ERRO_BG = 'var(--k-faece7-bg,#FAECE7)'; const OK = 'var(--k-0f6e56-text,#0F6E56)'; const OK_BG = 'var(--k-e1f5ee-bg,#E1F5EE)'; const AVISO = 'var(--k-8a6b1f-text,#8A6B1F)'; const AVISO_BG = 'var(--k-fff8e8-bg,#FFF8E8)';
const caixa = (extra) => ({ background: 'var(--k-white-bg,white)', border: `1px solid ${LINHA}`, borderRadius: 14, padding: 14, ...extra });
const mini = (cor = MUDO, fundo = SUAVE) => ({ border: 'none', background: fundo, color: cor, borderRadius: 9, padding: '8px 12px', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' });
const fd = (iso, hora) => { if (!iso) return '—'; const d = new Date(iso); if (Number.isNaN(d.getTime())) return '—'; return d.toLocaleDateString(K.locale ? K.locale() : undefined, hora ? { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: '2-digit', year: 'numeric' }); };
const brl = (c) => (Number(c || 0) / 100).toLocaleString(K.locale ? K.locale() : 'pt-BR', { style: 'currency', currency: 'BRL' });
const Aviso = ({ tipo = 'erro', children, ...r }) => <div role={tipo === 'erro' ? 'alert' : undefined} {...r} style={{ fontSize: 12.5, fontWeight: 600, lineHeight: 1.45, borderRadius: 10, padding: '9px 12px', marginBottom: 10, color: tipo === 'erro' ? ERRO : tipo === 'ok' ? OK : AVISO, background: tipo === 'erro' ? ERRO_BG : tipo === 'ok' ? OK_BG : AVISO_BG }}>{children}</div>;
const Selo = ({ cor, fundo, children, ...r }) => <span {...r} style={{ fontSize: 11.5, fontWeight: 800, color: cor, background: fundo, borderRadius: 99, padding: '3px 10px', whiteSpace: 'nowrap' }}>{children}</span>;
const Linha = ({ k, v, ...r }) => <div {...r} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 0', borderBottom: `1px solid ${LINHA}`, fontSize: 13.5 }}><span style={{ color: MUDO }}>{k}</span><span style={{ color: TEXTO, fontWeight: 700, textAlign: 'right', minWidth: 0, overflowWrap: 'anywhere' }}>{v}</span></div>;

// ---- textos de situação (valem para o cliente e para o painel) ----
export const SITUACAO = {
  em_teste: () => [t('Em teste grátis'), AVISO, AVISO_BG], teste_expirado: () => [t('Teste expirado'), ERRO, ERRO_BG], aguardando_pagamento: () => [t('Aguardando pagamento'), AVISO, AVISO_BG],
  ativa: () => [t('Ativa'), OK, OK_BG], em_atraso: () => [t('Pagamento em atraso'), ERRO, ERRO_BG], cancelada: () => [t('Cancelada'), MUDO, SUAVE], pausada: () => [t('Pausada'), AVISO, AVISO_BG],
  reembolsada: () => [t('Reembolsada'), MUDO, SUAVE], contestada: () => [t('Contestada (chargeback)'), ERRO, ERRO_BG], encerrada: () => [t('Encerrada'), MUDO, SUAVE], sem_plano: () => [t('Sem plano'), MUDO, SUAVE],
};
const SeloSituacao = ({ s, ...r }) => { const [txt, c, b] = (SITUACAO[s] || SITUACAO.sem_plano)(); return <Selo cor={c} fundo={b} {...r}>{txt}</Selo>; };
const PAG = { pago: () => [t('Pago'), OK, OK_BG], recusado: () => [t('Recusado'), ERRO, ERRO_BG], pendente: () => [t('Pendente'), AVISO, AVISO_BG], reembolsado: () => [t('Reembolsado'), MUDO, SUAVE], contestado: () => [t('Contestado'), ERRO, ERRO_BG] };
const SeloPag = ({ s }) => { const [txt, c, b] = (PAG[s] || PAG.pendente)(); return <Selo cor={c} fundo={b}>{txt}</Selo>; };
const ORIGEM = { site: () => t('Página de vendas'), whatsapp: () => 'WhatsApp', outro: () => t('Outra origem'), desconhecida: () => t('Não informada') };
const rotOrigem = (o) => (ORIGEM[o || 'desconhecida'] || ORIGEM.outro)();
const MSG_ERRO = { checkout_nao_configurado: () => t('O pagamento deste plano ainda não foi configurado. Fale com o suporte.'), muitas_tentativas: () => t('Muitas tentativas seguidas. Aguarde um pouco e tente de novo.'), plano_invalido: () => t('Este plano não está disponível.'), login: () => t('Entre na sua conta de novo.'), rede: () => t('Não foi possível agora. Verifique a internet e tente de novo.') };
export const msgCheckout = (e) => (MSG_ERRO[e] || MSG_ERRO.rede)();

const abrirCheckout = S.abrirCheckout;

// ============================================ MEU PLANO ============================================
// Link público do INOVA (sem conta, sem pagamento, sem dados de ninguém): quem tem plano ativo pode copiar e mandar para outra pessoa conhecer o app.
export const LINK_INOVA = 'https://inova-blue.vercel.app/?cadastro=1';
function CopiarLinkInova() {
  const [ok, setOk] = useState(false);
  async function copiar() {
    let feito = false;
    try { await navigator.clipboard.writeText(LINK_INOVA); feito = true; } catch (_e) { /* tenta o jeito antigo abaixo */ }
    if (!feito) { try { const el = document.createElement('textarea'); el.value = LINK_INOVA; el.setAttribute('readonly', ''); el.style.position = 'fixed'; el.style.opacity = '0'; document.body.appendChild(el); el.select(); feito = document.execCommand('copy'); document.body.removeChild(el); } catch (_e) { feito = false; } }
    setOk(feito); if (feito) setTimeout(() => setOk(false), 2500);
  }
  return (
    <div data-testid="meu-plano-compartilhar" style={{ marginTop: 14, padding: 12, borderRadius: 12, border: `1px solid ${LINHA}` }}>
      <div style={{ fontSize: 13, fontWeight: 800, color: TEXTO }}>{t('Link do INOVA')}</div>
      <div style={{ fontSize: 12, color: MUDO, margin: '4px 0 8px', lineHeight: 1.5 }}>{t('Copie e mande para outra pessoa conhecer o INOVA. Ela cria a própria conta; o seu plano e os seus dados não são compartilhados.')}</div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <code data-testid="meu-plano-link-inova" style={{ flex: '1 1 180px', minWidth: 0, fontSize: 12.5, wordBreak: 'break-all', color: TEXTO }}>{LINK_INOVA}</code>
        <button type="button" data-testid="meu-plano-copiar-link" style={mini(K.PURPLE_TEXT, K.PURPLE_SOFT)} onClick={copiar}>{ok ? t('Link copiado!') : t('Copiar link')}</button>
      </div>
    </div>);
}

export function MeuPlanoSb({ onClose, onAtualizado, onEscolherPlano }) {
  const { Modal } = K;
  const [d, setD] = useState(null); const [msg, setMsg] = useState(null); const [trab, setTrab] = useState(''); const [link, setLink] = useState(null); const [confirma, setConfirma] = useState(false);
  const carregar = useCallback(async () => { const r = await S.meuPlano(); setD(r); if (r.ok && onAtualizado) onAtualizado(r); }, [onAtualizado]);
  useEffect(() => { carregar(); }, [carregar]);
  const a = d && d.ok ? d.assinatura : null; const ac = d && d.ok ? d.acesso : null;
  const situacao = !d || !d.ok ? null : a && ['ativa', 'em_atraso', 'pausada', 'cancelada'].includes(a.status) && ac && ac.liberado ? a.status : a && a.status ? a.status : ac && ac.estado === 'teste' ? 'em_teste' : ac && ac.estado === 'expirado' ? 'teste_expirado' : 'sem_plano';
  const vigente = !!a && ['ativa', 'em_atraso', 'pausada'].includes(a.status);
  const renovacao = !a ? '—' : a.status === 'ativa' ? (a.ciclo === 'semestral' ? t('Automática a cada 6 meses') : a.ciclo === 'anual' ? t('Automática todo ano') : t('Automática todo mês')) : a.status === 'em_atraso' ? t('Cobrança recusada: atualize a forma de pagamento na Cakto') : a.status === 'cancelada' ? t('Cancelada: sem nova cobrança') : a.status === 'pausada' ? t('Pausada') : '—';
  async function cancelar() {
    setConfirma(false); setTrab('cancelar'); setMsg(null); const r = await S.pedirCancelamento(); setTrab('');
    if (!r.ok) return setMsg({ tipo: 'erro', txt: r.erro === 'sem_assinatura_ativa' ? t('Não há assinatura ativa para cancelar.') : t('Não foi possível pedir o cancelamento agora. Tente de novo.') });
    setMsg({ tipo: 'ok', txt: r.modo === 'automatico' ? t('Cancelamento pedido. Você continua com acesso até o fim do período já pago.') : r.modo === 'ja_solicitado' ? t('Você já pediu o cancelamento. Estamos processando.') : t('Pedido de cancelamento registrado. Nossa equipe confirma com você em breve. Você continua com acesso até o fim do período pago.') });
    carregar();
  }
  return (
    <Modal title={t('Meu Plano')} onClose={onClose} wide>
      <div data-testid="meu-plano-sb">
        {!d && <div style={{ color: MUDO, fontSize: 13.5 }}>{t('Carregando...')}</div>}
        {d && !d.ok && <><Aviso data-testid="meu-plano-erro">{t('Não foi possível carregar seu plano. Verifique a internet.')}</Aviso><button type="button" style={mini()} onClick={carregar}>{t('Tentar de novo')}</button></>}
        {d && d.ok && (<>
          <div style={caixa({ background: K.PURPLE_SOFT, border: 'none', marginBottom: 12 })}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12, color: MUDO, fontWeight: 700 }}>{t('Plano atual')}</div>
                <div data-testid="meu-plano-nome" style={{ fontSize: 20, fontWeight: 800, color: TEXTO }}>{a && a.nome && ac && ac.liberado ? a.nome : ac && ac.estado === 'teste' ? t('Teste grátis') : a && a.nome ? a.nome : t('Nenhum plano ativo')}</div>
              </div>
              <SeloSituacao s={situacao} data-testid="meu-plano-situacao" />
            </div>
            {a && <div data-testid="meu-plano-valor" style={{ marginTop: 6, fontSize: 15, fontWeight: 800, color: K.PURPLE_TEXT }}>{brl(a.valor_centavos)}<span style={{ fontSize: 12, color: MUDO, fontWeight: 600 }}>{a.ciclo === 'semestral' ? t('/semestre') : a.ciclo === 'anual' ? t('/ano') : t('/mês')}</span></div>}
          </div>
          {ac && ac.estado === 'teste' && <Linha k={t('Teste grátis até')} v={fd(ac.ate)} />}
          {a && <>
            <Linha k={t('Contratado em')} v={fd(a.contratada_em)} />
            <Linha k={t('Última cobrança aprovada')} v={fd(a.ultima_cobranca_em)} />
            <Linha data-testid="meu-plano-proxima" k={t('Próxima cobrança')} v={a.status === 'ativa' || a.status === 'em_atraso' ? fd(a.proxima_renovacao) : '—'} />
            <Linha k={a.status === 'cancelada' ? t('Acesso até') : t('Acesso garantido até')} v={fd(a.acesso_ate)} />
            <Linha data-testid="meu-plano-renovacao" k={t('Renovação')} v={renovacao} />
          </>}
          {a && a.status === 'em_atraso' && <Aviso tipo="aviso" style={{ marginTop: 10 }}>{t('Sua última cobrança foi recusada. Você ainda tem acesso por alguns dias. Atualize o pagamento na Cakto para não perder o acesso.')}</Aviso>}
          {d.cancelamento_solicitado && vigente && <Aviso tipo="info" style={{ marginTop: 10 }}>{t('Você pediu o cancelamento. Estamos processando.')}</Aviso>}
          <div style={{ fontSize: 12, fontWeight: 700, color: MUDO, margin: '16px 0 8px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{t('Histórico de pagamentos')}</div>
          {(d.pagamentos || []).length === 0 ? <div data-testid="meu-plano-sem-pag" style={{ fontSize: 13, color: MUDO }}>{t('Nenhum pagamento registrado ainda.')}</div> : (
            <div data-testid="meu-plano-pagamentos">{d.pagamentos.map((p, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: `1px solid ${LINHA}`, fontSize: 13 }}>
                <span style={{ color: TEXTO, minWidth: 0 }}>{fd(p.em)}<span style={{ color: MUDO }}>{p.metodo ? ' · ' + p.metodo : ''}</span></span>
                <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><b style={{ color: TEXTO }}>{p.valor_centavos != null ? brl(p.valor_centavos) : '—'}</b><SeloPag s={p.status} /></span>
              </div>))}</div>)}
          {msg && <Aviso tipo={msg.tipo} data-testid="meu-plano-msg" style={{ marginTop: 12 }}>{msg.txt}{link && msg.tipo === 'info' && <> <a href={link} target="_blank" rel="noopener noreferrer" style={{ color: K.PURPLE_TEXT, fontWeight: 800 }}>{t('Abrir pagamento')}</a></>}</Aviso>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
            <button type="button" data-testid="meu-plano-atualizar" style={mini(K.PURPLE_TEXT, K.PURPLE_SOFT)} onClick={carregar}>{t('Atualizar')}</button>
            {!vigente && <button type="button" data-testid="meu-plano-ver-planos" style={{ ...K.btnPrimary, padding: '9px 14px', fontSize: 13 }} onClick={onEscolherPlano}>{t('Ver planos')}</button>}
            {vigente && !d.cancelamento_solicitado && <button type="button" data-testid="meu-plano-cancelar" disabled={!!trab} style={mini(ERRO, ERRO_BG)} onClick={() => setConfirma(true)}>{trab === 'cancelar' ? t('Enviando...') : t('Solicitar cancelamento')}</button>}
          </div>
          {vigente && <CopiarLinkInova />}
          {vigente && <div style={{ marginTop: 12 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button type="button" data-testid="meu-plano-upgrade" style={{ ...K.btnPrimary, padding: '9px 14px', fontSize: 13 }} onClick={onEscolherPlano}>{t('Ver planos e trocar de plano')}</button></div>
            <div style={{ fontSize: 12, color: MUDO, marginTop: 8, lineHeight: 1.5 }}>{t('Depois que o pagamento do novo plano for confirmado, nossa equipe cancela o plano {0} para você não pagar duas vezes.', [nomePlano(a.plano)])}</div></div>}
        </>)}
      </div>
      {confirma && <K.ConfirmDialog title={t('Cancelar assinatura?')} message={t('Você continua usando o INOVA até o fim do período já pago. Depois disso, não haverá nova cobrança e seus dados continuam guardados.')} confirmLabel={t('Sim, cancelar')} danger onConfirm={cancelar} onClose={() => setConfirma(false)} />}
    </Modal>
  );
}

// ============================================ ESCOLHER PLANO (tela cheia, igual à de quando o app abre) ============================================
// Usada em TODO lugar onde a pessoa vai escolher plano: Meu Plano, "Conheça nossos planos", upgrade, recurso trancado e limite atingido.
// Nada aqui libera acesso: depois do pagamento só LÊ o banco (webhook da Cakto libera) e fecha quando a assinatura mudou.
export function TelaPlanosSb({ subtitulo = '', onClose }) {
  const base = useRef(null); const [atual, setAtual] = useState(null);
  useEffect(() => { let vivo = true; S.meuPlano().then((r) => { if (!vivo) return; base.current = r; const a = r && r.ok ? r.assinatura : null; setAtual(a && ['ativa', 'em_atraso', 'pausada'].includes(a.status) ? a.plano : null); }); return () => { vivo = false; }; }, []);
  async function verificar() {
    const r = await S.meuPlano(); if (!r || !r.ok) return { liberado: false };
    const a = r.assinatura; const b = base.current && base.current.ok ? base.current.assinatura : null;
    const mudou = !!a && a.status === 'ativa' && (!b || b.status !== 'ativa' || a.plano !== b.plano || a.ciclo !== b.ciclo || a.ultima_cobranca_em !== b.ultima_cobranca_em);
    return { liberado: mudou };
  }
  const fechar = () => { onClose(); try { document.dispatchEvent(new Event('visibilitychange')); } catch (e) { /* o app confere o plano sozinho a cada minuto */ } };   // faz o app reler o plano agora
  const nota = atual ? t('Depois que o pagamento do novo plano for confirmado, nossa equipe cancela o plano {0} para você não pagar duas vezes.', [nomePlano(atual)]) : '';
  return <TelaAcesso modo="planos" estado="plano" email="" acesso={null} planoAtual={atual} subtitulo={[subtitulo, nota].filter(Boolean).join(' ')} onVerificar={verificar} onFechar={fechar} onSair={() => {}} />;
}

// ============================================ ADMIN: CLIENTES E ASSINATURAS ============================================
const Cartao = ({ titulo, valor, sub, destaque, ...r }) => <div {...r} style={caixa({ padding: 12, ...(destaque ? { background: K.PURPLE_SOFT, border: 'none' } : {}) })}><div style={{ fontSize: 11.5, fontWeight: 700, color: MUDO }}>{titulo}</div><div style={{ fontSize: 20, fontWeight: 800, color: destaque ? K.PURPLE_TEXT : TEXTO, marginTop: 2 }}>{valor}</div>{sub && <div style={{ fontSize: 11.5, color: MUDO }}>{sub}</div>}</div>;
const ALERTA = { oferta_desconhecida: () => t('Oferta da Cakto sem plano cadastrado'), vinculo_pendente: () => t('Pagamento sem cliente identificado'), erro: () => t('Erro ao processar'), valor_divergente: () => t('Valor diferente do plano'), assinatura_duplicada: () => t('Cliente com duas assinaturas'), chargeback: () => t('Chargeback'), reembolso_solicitado: () => t('Reembolso solicitado'), disputa_em_defesa: () => t('Disputa em defesa'), renovacao_apos_cancelamento: () => t('Renovação depois do cancelamento'), vinculado_por_email: () => t('Vinculado pelo e-mail'), renovacao_sem_compra_previa: () => t('Renovação sem compra anterior'), produto_sem_recorrencia: () => t('Produto sem recorrência'), reembolso_de_cobranca_antiga: () => t('Reembolso de cobrança antiga'), assinatura_desconhecida: () => t('Assinatura desconhecida') };
const rotAlerta = (k) => (ALERTA[k] ? ALERTA[k]() : k);

export function AdminAssinaturas({ onClose }) {
  const { Modal, Field, inputStyle } = K;
  const [aba, setAba] = useState('resumo'); const [erro, setErro] = useState('');
  const abas = [['resumo', t('Resumo')], ['clientes', t('Clientes')], ['alertas', t('Alertas')], ['seguranca', t('Segurança')], ['config', t('Configurações')]];
  return (
    <Modal title={t('Clientes e Assinaturas')} onClose={onClose} wide>
      <div data-testid="admin-ass" style={{ minWidth: 0 }}>
        <div role="tablist" className="inova-seg" style={{ display: 'flex', gap: 6, marginBottom: 14, overflowX: 'auto' }}>
          {abas.map(([id, rot]) => <button key={id} type="button" role="tab" className="inova-seg-item" data-sel={aba === id ? '1' : '0'} aria-selected={aba === id} data-testid={'admin-aba-' + id} onClick={() => setAba(id)} style={{ ...mini(aba === id ? 'white' : K.PURPLE_TEXT, aba === id ? K.PURPLE : K.PURPLE_SOFT), whiteSpace: 'nowrap' }}>{rot}</button>)}
        </div>
        {erro && <Aviso data-testid="admin-erro">{erro}</Aviso>}
        {aba === 'resumo' && <AbaResumo onErro={setErro} />}
        {aba === 'clientes' && <AbaClientes onErro={setErro} />}
        {aba === 'alertas' && <AbaAlertas onErro={setErro} />}
        {aba === 'seguranca' && <AbaSeguranca onErro={setErro} />}
        {aba === 'config' && <AbaConfig onErro={setErro} />}
      </div>
    </Modal>
  );
}
const falhou = (e) => (/sem_permissao/.test(String((e && e.message) || e)) ? t('Você não tem permissão para ver esta área.') : t('Não foi possível carregar agora. Tente de novo.'));

function AbaResumo({ onErro }) {
  const [r, setR] = useState(null);
  useEffect(() => { let vivo = true; S.adminResumo().then((x) => vivo && (setR(x), onErro(''))).catch((e) => vivo && onErro(falhou(e))); return () => { vivo = false; }; }, [onErro]);
  if (!r) return <div style={{ color: MUDO, fontSize: 13.5 }}>{t('Carregando...')}</div>;
  const o = r.origens || {};
  return (
    <div data-testid="admin-resumo">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: 10 }}>
        <Cartao data-testid="adm-total" titulo={t('Clientes cadastrados')} valor={r.total_clientes} />
        <Cartao data-testid="adm-teste" titulo={t('Em teste grátis')} valor={r.em_teste} />
        <Cartao data-testid="adm-vencendo" titulo={t('Testes perto de vencer')} valor={r.testes_vencendo} sub={t('próximos 2 dias')} />
        <Cartao data-testid="adm-expirados" titulo={t('Testes expirados')} valor={r.testes_expirados} />
        <Cartao data-testid="adm-aguardando" titulo={t('Aguardando pagamento')} valor={r.aguardando_pagamento} />
        <Cartao data-testid="adm-ativas" titulo={t('Assinaturas ativas')} valor={r.assinaturas_ativas} destaque />
        <Cartao data-testid="adm-inicial" titulo={t('Plano Inicial')} valor={r.plano_inicial} />
        <Cartao data-testid="adm-medio" titulo={t('Plano Médio')} valor={r.plano_medio || 0} />
        <Cartao data-testid="adm-avancado" titulo={t('Plano Avançado')} valor={r.plano_avancado} />
        <Cartao data-testid="adm-atrasadas" titulo={t('Assinaturas atrasadas')} valor={r.atrasadas} sub={r.mrr_em_risco_centavos ? t('{0} em risco', [brl(r.mrr_em_risco_centavos)]) : null} />
        <Cartao data-testid="adm-canceladas" titulo={t('Canceladas')} valor={r.canceladas} />
        <Cartao data-testid="adm-reembolsos" titulo={t('Reembolsos')} valor={r.reembolsadas} sub={r.reembolsos_valor_centavos ? brl(r.reembolsos_valor_centavos) : null} />
        <Cartao data-testid="adm-mrr" titulo={t('Receita mensal recorrente')} valor={brl(r.mrr_centavos)} destaque />
      </div>
      <div style={{ fontSize: 12, fontWeight: 700, color: MUDO, margin: '16px 0 8px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{t('Origem das vendas')}</div>
      <div data-testid="adm-origens" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: 10 }}>
        {['site', 'whatsapp', 'outro', 'desconhecida'].filter((k) => k !== 'outro' || (o.outro && o.outro.cadastros)).map((k) => <Cartao key={k} data-testid={'adm-origem-' + k} titulo={rotOrigem(k)} valor={(o[k] || {}).assinantes || 0} sub={t('{0} cadastros', [(o[k] || {}).cadastros || 0])} />)}
      </div>
      {r.pendencias > 0 && <Aviso tipo="aviso" data-testid="adm-pendencias" style={{ marginTop: 14 }}>{t('Há {0} aviso(s) para você olhar na aba Alertas.', [r.pendencias])}</Aviso>}
    </div>
  );
}

function AbaClientes({ onErro }) {
  const { Field, inputStyle } = K;
  const [f, setF] = useState({ busca: '', plano: '', situacao: '', desde: '', ate: '' }); const [r, setR] = useState(null); const [aberto, setAberto] = useState(null); const [pag, setPag] = useState(0);
  const POR = 25;
  const buscar = useCallback(async (filtros, p) => {
    try { setR(await S.adminClientes({ ...filtros, desde: filtros.desde ? new Date(filtros.desde + 'T00:00:00').toISOString() : null, ate: filtros.ate ? new Date(filtros.ate + 'T23:59:59').toISOString() : null, limite: POR, offset: p * POR })); onErro(''); } catch (e) { onErro(falhou(e)); }
  }, [onErro]);
  useEffect(() => { const h = setTimeout(() => { buscar(f, pag); }, 250); return () => clearTimeout(h); }, [f, pag, buscar]);
  const mudar = (k, v) => { setPag(0); setF((x) => ({ ...x, [k]: v })); };
  if (aberto) return <HistoricoCliente uid={aberto} onVoltar={() => { setAberto(null); buscar(f, pag); }} onErro={onErro} />;
  const sel = { ...inputStyle, background: 'var(--k-white-bg,white)' };
  return (
    <div data-testid="admin-clientes">
      <input className="inova-vidro-campo" data-testid="adm-busca" style={{ ...inputStyle, marginBottom: 8 }} placeholder={t('Buscar por nome, telefone ou e-mail')} value={f.busca} onChange={(e) => mudar('busca', e.target.value)} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(130px,1fr))', gap: 8, marginBottom: 10 }}>
        <select data-testid="adm-f-plano" style={sel} value={f.plano} onChange={(e) => mudar('plano', e.target.value)}><option value="">{t('Todos os planos')}</option><option value="inicial">{t('Inicial')}</option><option value="medio">{t('Médio')}</option><option value="avancado">{t('Avançado')}</option></select>
        <select data-testid="adm-f-situacao" style={sel} value={f.situacao} onChange={(e) => mudar('situacao', e.target.value)}><option value="">{t('Todas as situações')}</option>{Object.keys(SITUACAO).map((k) => <option key={k} value={k}>{SITUACAO[k]()[0]}</option>)}</select>
        <input data-testid="adm-f-desde" type="date" aria-label={t('Cadastro desde')} style={sel} value={f.desde} onChange={(e) => mudar('desde', e.target.value)} />
        <input data-testid="adm-f-ate" type="date" aria-label={t('Cadastro até')} style={sel} value={f.ate} onChange={(e) => mudar('ate', e.target.value)} />
      </div>
      {!r ? <div style={{ color: MUDO, fontSize: 13.5 }}>{t('Carregando...')}</div> : r.itens.length === 0 ? <div data-testid="adm-vazio" style={{ color: MUDO, fontSize: 13.5, padding: '14px 0' }}>{t('Nenhum cliente encontrado com esses filtros.')}</div> : (
        <div>
          <div style={{ fontSize: 12, color: MUDO, marginBottom: 6 }} data-testid="adm-total-lista">{t('{0} cliente(s)', [r.total])}</div>
          {r.itens.map((c) => (
            <button key={c.user_id} type="button" data-testid="adm-cliente" onClick={() => setAberto(c.user_id)} style={{ display: 'block', width: '100%', textAlign: 'left', background: 'var(--k-white-bg,white)', border: `1px solid ${LINHA}`, borderRadius: 12, padding: '10px 12px', marginBottom: 8, cursor: 'pointer', fontFamily: 'inherit' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <b style={{ color: TEXTO, fontSize: 14, minWidth: 0, overflowWrap: 'anywhere' }}>{c.nome || c.email}</b><SeloSituacao s={c.situacao} />
              </div>
              <div style={{ fontSize: 12, color: MUDO, marginTop: 3, overflowWrap: 'anywhere' }}>{[c.email, c.telefone, c.plano ? (nomePlano(c.plano)) : null, rotOrigem(c.origem)].filter(Boolean).join(' · ')}</div>
            </button>))}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between', marginTop: 6 }}>
            <button type="button" disabled={pag === 0} style={{ ...mini(), opacity: pag === 0 ? 0.5 : 1 }} onClick={() => setPag((p) => Math.max(0, p - 1))}>{t('Anterior')}</button>
            <button type="button" disabled={(pag + 1) * POR >= r.total} style={{ ...mini(), opacity: (pag + 1) * POR >= r.total ? 0.5 : 1 }} onClick={() => setPag((p) => p + 1)}>{t('Próxima')}</button>
          </div>
        </div>)}
    </div>
  );
}

function HistoricoCliente({ uid, onVoltar, onErro }) {
  const [h, setH] = useState(null); const [msg, setMsg] = useState('');
  const carregar = useCallback(() => S.adminHistorico(uid).then((x) => { setH(x); onErro(''); }).catch((e) => onErro(falhou(e))), [uid, onErro]);
  useEffect(() => { carregar(); }, [carregar]);
  if (!h) return <div style={{ color: MUDO, fontSize: 13.5 }}>{t('Carregando...')}</div>;
  const c = h.cliente || {};
  // Linha do tempo única: cadastro, teste, contratação, pagamentos, eventos e cancelamentos, do mais novo para o mais antigo.
  const linha = [];
  if (c.criado_em) linha.push({ em: c.criado_em, txt: t('Cadastro ({0})', [rotOrigem(c.origem)]) });
  if (c.teste_inicio) linha.push({ em: c.teste_inicio, txt: t('Teste grátis começou (até {0})', [fd(c.teste_ate)]) });
  (h.checkouts || []).forEach((x) => linha.push({ em: x.em, txt: t('Abriu o pagamento do plano {0}', [nomePlano(x.plano)]) }));
  (h.assinaturas || []).forEach((s) => linha.push({ em: s.contratada_em || s.criado_em, txt: t('Assinatura {0} contratada ({1})', [nomePlano(s.plano), (SITUACAO[s.status] || SITUACAO.sem_plano)()[0]]) }));
  (h.pagamentos || []).forEach((p) => linha.push({ em: p.em, txt: t('Pagamento {0}: {1}', [(PAG[p.status] || PAG.pendente)()[0], p.valor_centavos != null ? brl(p.valor_centavos) : '—']) }));
  (h.eventos || []).forEach((e) => linha.push({ em: e.em, txt: t('Evento {0} → {1}', [e.tipo, e.motivo || e.resultado]) }));
  (h.cancelamentos || []).forEach((x) => linha.push({ em: x.em, txt: t('Pediu cancelamento ({0})', [x.status]) }));
  linha.sort((a, b) => String(b.em).localeCompare(String(a.em)));
  async function alternarTeste() { try { await S.adminDefinirTeste(uid, !c.teste_permitido); setMsg(c.teste_permitido ? t('Teste grátis bloqueado para este cliente.') : t('Teste grátis liberado para este cliente.')); carregar(); } catch (e) { onErro(falhou(e)); } }
  return (
    <div data-testid="admin-historico">
      <button type="button" data-testid="adm-voltar" style={{ ...mini(K.PURPLE_TEXT, K.PURPLE_SOFT), marginBottom: 12 }} onClick={onVoltar}>← {t('Voltar')}</button>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}><div style={{ fontSize: 18, fontWeight: 800, color: TEXTO, minWidth: 0, overflowWrap: 'anywhere' }}>{c.nome || c.email}</div><SeloSituacao s={c.situacao} /></div>
      <Linha k={t('ID do cliente')} v={uid} data-testid="adm-uid" /><Linha k={t('E-mail')} v={c.email || '—'} /><Linha k={t('Telefone')} v={c.telefone || '—'} /><Linha k={t('Origem')} v={rotOrigem(c.origem)} />
      <Linha k={t('Plano')} v={c.plano ? (nomePlano(c.plano)) : '—'} /><Linha k={t('Valor mensal')} v={c.valor_centavos != null ? brl(c.valor_centavos) : '—'} />
      <Linha k={t('Próxima renovação')} v={fd(c.proxima_renovacao)} /><Linha k={t('Acesso até')} v={fd(c.assinante_ate)} />
      {msg && <Aviso tipo="ok" style={{ marginTop: 10 }}>{msg}</Aviso>}
      <div style={{ margin: '10px 0' }}><button type="button" data-testid="adm-teste-alternar" style={mini()} onClick={alternarTeste}>{c.teste_permitido ? t('Bloquear teste grátis') : t('Liberar teste grátis')}</button></div>
      <div style={{ fontSize: 12, fontWeight: 700, color: MUDO, margin: '12px 0 8px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{t('Histórico')}</div>
      <div data-testid="adm-linha-tempo">{linha.map((l, i) => <div key={i} style={{ display: 'flex', gap: 10, padding: '7px 0', borderBottom: `1px solid ${LINHA}`, fontSize: 13 }}><span style={{ color: MUDO, whiteSpace: 'nowrap' }}>{fd(l.em, true)}</span><span style={{ color: TEXTO, minWidth: 0, overflowWrap: 'anywhere' }}>{l.txt}</span></div>)}</div>
    </div>
  );
}

// Registro de segurança: o que o BANCO anotou (plano/acesso mudou, administrador mexeu, teste negado, conta apagada, login travado...). Sem senha nem token.
const EVENTO_SEG = {
  acesso_alterado: () => t('Plano ou acesso alterado'), assinatura_alterada: () => t('Assinatura alterada'), administrador_alterado: () => t('Administrador alterado'),
  config_assinatura_alterada: () => t('Configuração de assinatura alterada'), perfil_email_divergente: () => t('Tentativa de gravar e-mail diferente do login'), email_da_conta_alterado: () => t('E-mail da conta alterado'),
  teste_negado: () => t('Teste grátis negado'), teste_iniciado: () => t('Teste grátis iniciado'), conta_excluida: () => t('Conta excluída'), login_bloqueado: () => t('Conta travada por senhas erradas'),
  webhook_recusado: () => t('Aviso de pagamento recusado'),
};
const GRAV_SEG = { alta: () => [t('Alta'), ERRO, ERRO_BG], media: () => [t('Média'), AVISO, AVISO_BG], info: () => [t('Info'), MUDO, SUAVE] };
function AbaSeguranca({ onErro }) {
  const [res, setRes] = useState(null); const [ev, setEv] = useState(null);
  useEffect(() => { let vivo = true; Promise.all([S.adminSegurancaResumo(), S.adminSegurancaEventos(60, null)]).then(([r, e]) => { if (!vivo) return; setRes(r || {}); setEv(Array.isArray(e) ? e : []); onErro(''); }).catch((e) => { if (vivo) onErro(falhou(e)); }); return () => { vivo = false; }; }, [onErro]);
  if (!res || !ev) return <div style={{ color: MUDO, fontSize: 13.5 }}>{t('Carregando...')}</div>;
  const n = (v) => (v == null ? '—' : String(v));
  return (
    <div data-testid="admin-seguranca">
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8, marginBottom: 12 }}>
        <Cartao data-testid="seg-eventos24" titulo={t('Eventos em 24 h')} valor={n(res.eventos_24h)} />
        <Cartao data-testid="seg-alta7" titulo={t('Gravidade alta (7 dias)')} valor={n(res.alta_7d)} destaque={res.alta_7d > 0} />
        <Cartao data-testid="seg-bloq7" titulo={t('Contas travadas (7 dias)')} valor={n(res.logins_bloqueados_7d)} />
        <Cartao data-testid="seg-webhook7" titulo={t('Pagamentos recusados (7 dias)')} valor={n(res.webhooks_recusados_7d)} />
        <Cartao data-testid="seg-logins24" titulo={t('Entradas em 24 h')} valor={n(res.logins_24h)} />
      </div>
      {!res.hook_de_senha_ativo && <Aviso tipo="aviso" data-testid="seg-hook-aviso">{t('A trava de senha por conta ainda não está ligada no Supabase (veja SEGURANCA.md). Sem ela, vale só o limite padrão do Supabase.')}</Aviso>}
      <div style={{ fontSize: 12.5, fontWeight: 800, color: MUDO, margin: '4px 0 8px' }}>{t('Últimos eventos')}</div>
      {ev.length === 0 ? <div data-testid="seg-sem-eventos" style={{ color: MUDO, fontSize: 13.5 }}>{t('Nenhum evento registrado ainda.')}</div> : ev.map((e) => {
        const [rotG, corG, fundoG] = (GRAV_SEG[e.gravidade] || GRAV_SEG.info)();
        const det = Object.entries(e.detalhe || {}).filter(([, v]) => v != null && typeof v !== 'object').map(([k, v]) => k + ': ' + v).join(' · ');
        return (
          <div key={e.id} data-testid="seg-evento" style={caixa({ marginBottom: 8, padding: 10 })}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}><b style={{ color: TEXTO, fontSize: 13 }}>{(EVENTO_SEG[e.tipo] ? EVENTO_SEG[e.tipo]() : e.tipo)}</b><Selo cor={corG} fundo={fundoG}>{rotG}</Selo></div>
            <div style={{ fontSize: 12, color: MUDO, marginTop: 3, overflowWrap: 'anywhere' }}>{fd(e.em, true)}{e.user_id ? ' · ' + t('conta {0}', [String(e.user_id).slice(0, 8)]) : ''}{det ? ' · ' + det : ''}</div>
          </div>);
      })}
    </div>
  );
}

function AbaAlertas({ onErro }) {
  const { inputStyle } = K;
  const [lista, setLista] = useState(null); const [msg, setMsg] = useState(null); const [vinc, setVinc] = useState({}); const [trab, setTrab] = useState('');
  const carregar = useCallback(() => S.adminAlertas().then((x) => { setLista(x || []); onErro(''); }).catch((e) => onErro(falhou(e))), [onErro]);
  useEffect(() => { carregar(); }, [carregar]);
  async function agir(acao, a) {
    setTrab(a.chave + acao); setMsg(null);
    const r = await S.adminAcaoEvento(acao, a.chave, acao === 'vincular' ? (vinc[a.chave] || '').trim() : null);
    setTrab('');
    if (r.ok) { setMsg({ tipo: 'ok', txt: t('Evento processado: {0}.', [r.motivo || r.resultado]) }); carregar(); } else setMsg({ tipo: 'erro', txt: r.erro === 'sem_permissao' ? t('Você não tem permissão.') : r.erro === 'pedido' ? t('Informe o ID do cliente (veja em Clientes).') : t('Não foi possível processar: {0}', [r.erro || '']) });
  }
  async function resolver(a) { try { await S.adminResolverAlerta(a.chave); carregar(); } catch (e) { onErro(falhou(e)); } }
  if (!lista) return <div style={{ color: MUDO, fontSize: 13.5 }}>{t('Carregando...')}</div>;
  return (
    <div data-testid="admin-alertas">
      {msg && <Aviso tipo={msg.tipo}>{msg.txt}</Aviso>}
      {lista.length === 0 ? <div data-testid="adm-sem-alertas" style={{ color: MUDO, fontSize: 13.5 }}>{t('Nenhum aviso pendente. Tudo certo.')}</div> : lista.map((a) => {
        const reproc = ['erro', 'vinculo_pendente', 'oferta_desconhecida'].includes(a.resultado);
        return (
          <div key={a.chave} data-testid="adm-alerta" style={caixa({ marginBottom: 10 })}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}><b style={{ color: TEXTO, fontSize: 13.5 }}>{rotAlerta(a.resultado === 'erro' || a.resultado === 'vinculo_pendente' || a.resultado === 'oferta_desconhecida' ? a.resultado : (a.alertas || [])[0])}</b><span style={{ fontSize: 12, color: MUDO }}>{fd(a.em, true)}</span></div>
            <div style={{ fontSize: 12.5, color: MUDO, margin: '4px 0', overflowWrap: 'anywhere' }}>{[a.tipo, a.nome, a.email, a.valor_centavos != null ? brl(a.valor_centavos) : null, a.oferta ? t('oferta {0}', [a.oferta]) : null].filter(Boolean).join(' · ')}</div>
            {(a.alertas || []).length > 0 && <div style={{ fontSize: 12, color: AVISO, marginBottom: 6 }}>{a.alertas.map(rotAlerta).join(' · ')}</div>}
            {a.erro && <div style={{ fontSize: 12, color: ERRO, marginBottom: 6, overflowWrap: 'anywhere' }}>{a.erro}</div>}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              {a.resultado === 'vinculo_pendente' && <><input data-testid="adm-vinc-id" aria-label={t('ID do cliente')} style={{ ...inputStyle, flex: '1 1 200px', padding: '8px 10px', fontSize: 12.5 }} placeholder={t('ID do cliente (uuid)')} value={vinc[a.chave] || ''} onChange={(e) => setVinc((v) => ({ ...v, [a.chave]: e.target.value }))} /><button type="button" data-testid="adm-vincular" disabled={!!trab} style={mini(K.PURPLE_TEXT, K.PURPLE_SOFT)} onClick={() => agir('vincular', a)}>{t('Vincular e processar')}</button></>}
              {reproc && a.resultado !== 'vinculo_pendente' && <button type="button" data-testid="adm-reprocessar" disabled={!!trab} style={mini(K.PURPLE_TEXT, K.PURPLE_SOFT)} onClick={() => agir('reprocessar', a)}>{t('Processar de novo')}</button>}
              <button type="button" data-testid="adm-resolver" style={mini()} onClick={() => resolver(a)}>{t('Marcar como resolvido')}</button>
            </div>
          </div>);
      })}
    </div>
  );
}

function AbaConfig({ onErro }) {
  const { inputStyle } = K;
  const [d, setD] = useState(null); const [msg, setMsg] = useState(null);
  useEffect(() => { let vivo = true; S.adminConfig().then((x) => { if (vivo) { setD({ planos: (x.planos || []).map((p) => ({ ...p, ofertasTxt: (p.ofertas || []).join(', '), produtosTxt: (p.produtos || []).join(', ') })), ciclos: (x.ciclos || []).map((p) => ({ ...p, ofertasTxt: (p.ofertas || []).join(', '), produtosTxt: (p.produtos || []).join(', ') })), config: x.config }); onErro(''); } }).catch((e) => vivo && onErro(falhou(e))); return () => { vivo = false; }; }, [onErro]);
  if (!d) return <div style={{ color: MUDO, fontSize: 13.5 }}>{t('Carregando...')}</div>;
  const lista = (s) => String(s || '').split(/[,\s;]+/).map((x) => x.trim()).filter(Boolean);
  const setP = (i, k, v) => setD((x) => ({ ...x, planos: x.planos.map((p, j) => (j === i ? { ...p, [k]: v } : p)) }));
  const setC = (k, v) => setD((x) => ({ ...x, config: { ...x.config, [k]: v } }));
  const setCi = (plano, ciclo, k, v) => setD((x) => ({ ...x, ciclos: (x.ciclos || []).map((p) => (p.plano === plano && p.ciclo === ciclo ? { ...p, [k]: v } : p)) }));
  async function salvarCiclo(p) {
    try { await S.adminSalvarCiclo({ plano: p.plano, ciclo: p.ciclo, checkout_url: p.checkout_url, ofertas: lista(p.ofertasTxt), produtos: lista(p.produtosTxt), ativo: p.ativo }); setMsg({ tipo: 'ok', txt: t('Plano {0} {1} salvo.', [nomePlano(p.plano), p.ciclo === 'anual' ? t('Anual') : t('Semestral')]) }); } catch (e) { setMsg({ tipo: 'erro', txt: /link_invalido/.test(String(e && e.message)) ? t('O link do checkout precisa ser um endereço https://pay.cakto.com.br/...') : falhou(e) }); }
  }
  async function salvarPlano(p) {
    try { await S.adminSalvarPlano({ plano: p.plano, checkout_url: p.checkout_url, ofertas: lista(p.ofertasTxt), produtos: lista(p.produtosTxt), ativo: p.ativo }); setMsg({ tipo: 'ok', txt: t('Plano {0} salvo.', [p.nome]) }); } catch (e) { setMsg({ tipo: 'erro', txt: /link_invalido/.test(String(e && e.message)) ? t('O link do checkout precisa ser um endereço https://pay.cakto.com.br/...') : falhou(e) }); }
  }
  async function salvarConfig() {
    const c = d.config; const n = (v) => Math.round(Number(v));
    try { await S.adminSalvarConfig({ dias_tolerancia: n(c.dias_tolerancia), folga_renovacao_horas: n(c.folga_renovacao_horas), teste_habilitado: !!c.teste_habilitado, teste_dias: n(c.teste_dias), limitar_plano_inicial: !!c.limitar_plano_inicial }); setMsg({ tipo: 'ok', txt: t('Configurações salvas.') }); } catch (e) { setMsg({ tipo: 'erro', txt: t('Valores inválidos. Confira os números.') }); }
  }
  const rot = { fontSize: 12, fontWeight: 700, color: MUDO, margin: '8px 0 4px', display: 'block' };
  return (
    <div data-testid="admin-config">
      {msg && <Aviso tipo={msg.tipo} data-testid="adm-config-msg">{msg.txt}</Aviso>}
      <div style={{ fontSize: 12, fontWeight: 700, color: MUDO, margin: '0 0 8px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{t('Planos e ofertas da Cakto')}</div>
      {d.planos.map((p, i) => (
        <div key={p.plano} data-testid={'adm-plano-' + p.plano} style={caixa({ marginBottom: 10 })}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><b style={{ color: TEXTO }}>{p.nome}</b><b style={{ color: K.PURPLE_TEXT }}>{brl(p.valor_centavos)}{t('/mês')}</b></div>
          <label style={rot}>{t('Link do checkout')}<input data-testid={'adm-link-' + p.plano} style={inputStyle} value={p.checkout_url} onChange={(e) => setP(i, 'checkout_url', e.target.value)} /></label>
          <label style={rot}>{t('IDs das ofertas (separe por vírgula)')}<input data-testid={'adm-ofertas-' + p.plano} style={inputStyle} value={p.ofertasTxt} onChange={(e) => setP(i, 'ofertasTxt', e.target.value)} /></label>
          <label style={rot}>{t('IDs dos produtos (opcional)')}<input data-testid={'adm-produtos-' + p.plano} style={inputStyle} value={p.produtosTxt} onChange={(e) => setP(i, 'produtosTxt', e.target.value)} /></label>
          <label style={{ ...rot, display: 'flex', alignItems: 'center', gap: 8 }}><input type="checkbox" checked={!!p.ativo} onChange={(e) => setP(i, 'ativo', e.target.checked)} />{t('Plano à venda')}</label>
          <button type="button" data-testid={'adm-salvar-plano-' + p.plano} style={{ ...mini(K.PURPLE_TEXT, K.PURPLE_SOFT), marginTop: 8 }} onClick={() => salvarPlano(p)}>{t('Salvar plano')}</button>
        </div>))}
      <div style={{ fontSize: 12, fontWeight: 700, color: MUDO, margin: '4px 0 6px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{t('Semestral (9%) e Anual (16%)')}</div>
      <div style={{ fontSize: 12, color: MUDO, margin: '0 0 8px', lineHeight: 1.5 }}>{t('Crie uma oferta na Cakto para cada ciclo (recorrência de 6 meses ou 12 meses, com o valor abaixo) e cole o link e o ID da oferta. Sem o link, o ciclo mostra "pagamento ainda não configurado".')}</div>
      {(d.ciclos || []).map((p) => (
        <div key={p.plano + p.ciclo} data-testid={'adm-ciclo-' + p.plano + '-' + p.ciclo} style={caixa({ marginBottom: 10 })}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><b style={{ color: TEXTO }}>{nomePlano(p.plano)} · {p.ciclo === 'anual' ? t('Anual') : t('Semestral')}</b><b style={{ color: K.PURPLE_TEXT }}>{brl(p.valor_centavos)}{p.ciclo === 'anual' ? t('/ano') : t('/semestre')}</b></div>
          <label style={rot}>{t('Link do checkout')}<input data-testid={'adm-link-' + p.plano + '-' + p.ciclo} style={inputStyle} value={p.checkout_url} onChange={(e) => setCi(p.plano, p.ciclo, 'checkout_url', e.target.value)} /></label>
          <label style={rot}>{t('IDs das ofertas (separe por vírgula)')}<input data-testid={'adm-ofertas-' + p.plano + '-' + p.ciclo} style={inputStyle} value={p.ofertasTxt} onChange={(e) => setCi(p.plano, p.ciclo, 'ofertasTxt', e.target.value)} /></label>
          <label style={rot}>{t('IDs dos produtos (opcional)')}<input data-testid={'adm-produtos-' + p.plano + '-' + p.ciclo} style={inputStyle} value={p.produtosTxt} onChange={(e) => setCi(p.plano, p.ciclo, 'produtosTxt', e.target.value)} /></label>
          <label style={{ ...rot, display: 'flex', alignItems: 'center', gap: 8 }}><input type="checkbox" checked={!!p.ativo} onChange={(e) => setCi(p.plano, p.ciclo, 'ativo', e.target.checked)} />{t('À venda')}</label>
          <button type="button" data-testid={'adm-salvar-ciclo-' + p.plano + '-' + p.ciclo} style={{ ...mini(K.PURPLE_TEXT, K.PURPLE_SOFT), marginTop: 8 }} onClick={() => salvarCiclo(p)}>{t('Salvar')}</button>
        </div>))}
      <div style={{ fontSize: 12, color: MUDO, margin: '-2px 0 14px', lineHeight: 1.5 }}>{t('O preço mostrado é o do cadastro do plano. Para mudar o valor, altere a oferta na Cakto e peça a atualização do valor no app.')}</div>
      <div style={{ fontSize: 12, fontWeight: 700, color: MUDO, margin: '0 0 8px', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{t('Regras')}</div>
      <div style={caixa()}>
        <label style={rot}>{t('Dias de tolerância depois de uma cobrança recusada')}<input data-testid="adm-tolerancia" type="number" min="0" max="60" style={inputStyle} value={d.config.dias_tolerancia} onChange={(e) => setC('dias_tolerancia', e.target.value)} /></label>
        <label style={rot}>{t('Folga para o aviso de renovação chegar (horas)')}<input data-testid="adm-folga" type="number" min="0" max="240" style={inputStyle} value={d.config.folga_renovacao_horas} onChange={(e) => setC('folga_renovacao_horas', e.target.value)} /></label>
        <label style={{ ...rot, display: 'flex', alignItems: 'center', gap: 8 }}><input data-testid="adm-teste-hab" type="checkbox" checked={!!d.config.teste_habilitado} onChange={(e) => setC('teste_habilitado', e.target.checked)} />{t('Oferecer teste grátis para novos cadastros')}</label>
        <label style={rot}>{t('Dias do teste grátis (vale para os próximos testes)')}<input data-testid="adm-teste-dias" type="number" min="1" max="60" style={inputStyle} value={d.config.teste_dias} onChange={(e) => setC('teste_dias', e.target.value)} /></label>
        <label style={{ ...rot, display: 'flex', alignItems: 'center', gap: 8 }}><input data-testid="adm-limitar" type="checkbox" checked={!!d.config.limitar_plano_inicial} onChange={(e) => setC('limitar_plano_inicial', e.target.checked)} />{t('Planos Inicial e Médio com limites e telas restritas (desligue para liberar tudo)')}</label>
        <button type="button" data-testid="adm-salvar-config" style={{ ...mini(K.PURPLE_TEXT, K.PURPLE_SOFT), marginTop: 8 }} onClick={salvarConfig}>{t('Salvar regras')}</button>
      </div>
    </div>
  );
}
