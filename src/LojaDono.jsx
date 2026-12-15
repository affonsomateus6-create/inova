// =====================================================================================================================
// LOJA ONLINE — TELA DO DONO (aba "Loja"): link para enviar aos clientes (WhatsApp ou onde quiser), configuração da loja
// (nome, endereço do link, formas de pagamento, retirar/entregar, taxa, pedido mínimo) e os PEDIDOS recebidos, separados por situação.
// As regras ficam em lojaLogica.js e a conversa com o banco em lojaService.js. Os componentes comuns do app chegam por usarKitLoja().
// Pedido da loja NÃO baixa estoque nem cria venda sozinho: é um pedido para o dono atender (a venda se registra na Nova venda, como sempre).
// =====================================================================================================================
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import * as L from './lojaLogica.js';
import * as S from './lojaService.js';
import { urlDoApp } from './supabase';

// Endereço público do site para montar o link da loja. Só vale um endereço https real (no app instalado a origem é https://localhost ou capacitor://, que o cliente não consegue abrir).
const origemPublica = () => { let o = ''; try { o = String(urlDoApp() || ''); } catch (e) { o = ''; } return /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o) && !/^https:\/\/(localhost|127\.|0\.0\.0\.0)/i.test(o) ? o : L.ORIGEM_PADRAO; };

let K = {};   // T, Modal, Field, inputStyle, btnPrimary, btnGhost, PURPLE, PURPLE_TEXT, PURPLE_SOFT, SegTabs, EmptyState, ConfirmDialog, notify
export const usarKitLoja = (k) => { K = k; };
const t = (a, b) => K.T(a, b);
const MUDO = 'var(--k-8a84a0-text,#8A84A0)'; const TEXTO = 'var(--k-1f1b33-text,#1F1B33)'; const LINHA = 'var(--k-f0eefa-line,#F0EEFA)'; const ERRO = 'var(--k-b0472d-text,#B0472D)'; const ERRO_BG = 'var(--k-faece7-bg,#FAECE7)';
const OK = 'var(--k-0f6e56-text,#0F6E56)'; const OK_BG = 'var(--k-e1f5ee-bg,#E1F5EE)'; const AVISO = 'var(--k-8a6b1f-text,#8A6B1F)'; const AVISO_BG = 'var(--k-fff8e8-bg,#FFF8E8)'; const SUAVE = 'var(--k-f6f5fc-bg,#F6F5FC)';
const caixa = (extra) => ({ background: 'var(--k-white-bg,white)', border: `1px solid ${LINHA}`, borderRadius: 14, padding: 14, ...extra });
const miniBtn = (cor = 'var(--k-6b6580-text,#6B6580)', fundo = SUAVE) => ({ border: 'none', background: fundo, color: cor, borderRadius: 9, padding: '9px 12px', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' });
const Aviso = ({ tipo = 'erro', children, ...r }) => <div role={tipo === 'erro' ? 'alert' : undefined} {...r} style={{ fontSize: 12.5, fontWeight: 600, lineHeight: 1.45, borderRadius: 10, padding: '9px 11px', color: tipo === 'erro' ? ERRO : tipo === 'ok' ? OK : AVISO, background: tipo === 'erro' ? ERRO_BG : tipo === 'ok' ? OK_BG : AVISO_BG }}>{children}</div>;

const ROTULO = { novo: () => t('Novo'), preparando: () => t('Em preparo'), pronto: () => t('Pronto'), concluido: () => t('Concluído'), cancelado: () => t('Cancelado') };
const COR_STATUS = { novo: [AVISO, AVISO_BG], preparando: [AVISO, AVISO_BG], pronto: [OK, OK_BG], concluido: [OK, OK_BG], cancelado: [ERRO, ERRO_BG] };
const ROTULO_PAG = { pix: () => 'Pix', dinheiro: () => t('Dinheiro'), cartao: () => t('Cartão (na entrega ou retirada)') };
const ROTULO_PROX = { novo: () => t('Aceitar e preparar'), preparando: (p) => (p.tipo === 'entrega' ? t('Saiu para entrega') : t('Pronto para retirar')), pronto: () => t('Concluir') };
const MSG_ERRO = { slug: () => t('Escolha um endereço para a loja: de 3 a 40 letras minúsculas, números ou hífen.'), pagamentos: () => t('Marque pelo menos uma forma de pagamento.'), receber: () => t('Marque pelo menos uma forma de receber: retirar ou entregar.'), whatsapp: () => t('O WhatsApp precisa ter DDD + número.'), nome: () => t('Dê um nome para a loja para poder abri-la.'), taxa: () => t('A taxa de entrega vai de R$ 0 a R$ 1.000.'), minimo: () => t('O pedido mínimo vai de R$ 0 a R$ 10.000.'), slug_em_uso: () => t('Esse endereço já é de outra loja. Escolha outro.'), rede: () => t('Sem conexão. Tente de novo.'), interno: () => t('Não foi possível salvar agora. Tente de novo.') };
const quando = (iso) => { const d = new Date(iso); if (isNaN(d)) return ''; const min = Math.round((Date.now() - d.getTime()) / 60000); if (min < 1) return t('agora'); if (min < 60) return t('há {0} min', [min]); if (min < 1440) return t('há {0} h', [Math.floor(min / 60)]); return d.toLocaleDateString(); };
const enderecoTxt = (e) => e ? [[e.rua, e.numero].filter(Boolean).join(', '), e.complemento, e.bairro, e.cidade].filter(Boolean).join(' - ') + (e.referencia ? ` (${t('ref.')}: ${e.referencia})` : '') : '';
const Selo = ({ status, ...r }) => { const [c, b] = COR_STATUS[status] || COR_STATUS.novo; return <span {...r} style={{ fontSize: 11.5, fontWeight: 800, color: c, background: b, borderRadius: 999, padding: '3px 9px', whiteSpace: 'nowrap' }}>{(ROTULO[status] || ROTULO.novo)()}</span>; };
const abrirLink = (url) => { try { return !!window.open(url, '_blank', 'noopener'); } catch (e) { return false; } };

// ---------- formulário da loja ----------
function ConfigLoja({ inicial, produtos, pixCadastrado, onSalvo, onCancelar }) {
  const [c, setC] = useState({ ...L.CONFIG_PADRAO, ...inicial });
  const [taxaTxt, setTaxaTxt] = useState(L.centParaCampo(inicial.taxa_entrega_centavos || 0));
  const [minTxt, setMinTxt] = useState(L.centParaCampo(inicial.pedido_minimo_centavos || 0));
  const [slugOk, setSlugOk] = useState(null);   // null = não conferido | true | false
  const [erros, setErros] = useState({}); const [msg, setMsg] = useState(''); const [salvando, setSalvando] = useState(false);
  const set = (k, v) => setC((x) => ({ ...x, [k]: v }));
  const slug = L.limparSlugDigitado(c.slug).replace(/-+$/, '');
  useEffect(() => {
    if (!L.slugValido(slug)) { setSlugOk(null); return undefined; }
    let vivo = true; setSlugOk(null);
    const id = setTimeout(async () => { const livre = await S.slugLivre(slug); if (vivo) setSlugOk(livre); }, 350);
    return () => { vivo = false; clearTimeout(id); };
  }, [slug]);
  const alternarPag = (p) => set('pagamentos', c.pagamentos.includes(p) ? c.pagamentos.filter((x) => x !== p) : [...c.pagamentos, p]);
  async function salvar(e) {
    e.preventDefault(); if (salvando) return; setMsg('');
    const v = L.validarConfigLoja({ ...c, taxa_entrega_centavos: L.reaisParaCent(taxaTxt), pedido_minimo_centavos: L.reaisParaCent(minTxt) });
    setErros(v.erros); if (!v.ok) return;
    if (slugOk === false) { setErros({ slug: 'slug_em_uso' }); return; }
    setSalvando(true); const r = await S.salvarMinhaLoja(v.valor); setSalvando(false);
    if (!r.ok) { if (r.erro === 'slug_em_uso') setErros({ slug: 'slug_em_uso' }); else setMsg((MSG_ERRO[r.erro] || MSG_ERRO.interno)()); return; }
    onSalvo(r.loja);
  }
  const inp = { ...K.inputStyle };
  return (
    <form onSubmit={salvar} data-testid="loja-config-form" noValidate>
      <K.Field label={t('Nome da loja')}><input data-testid="loja-cfg-nome" style={inp} maxLength={60} value={c.nome} onChange={(e) => set('nome', e.target.value)} placeholder={t('Ex.: Mercadinho do Zé')} />{erros.nome && <Aviso data-testid="loja-cfg-erro-nome" style={{ marginTop: 6 }}>{MSG_ERRO.nome()}</Aviso>}</K.Field>
      <K.Field label={t('Endereço do link da loja')}>
        <input data-testid="loja-cfg-slug" style={inp} maxLength={40} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={c.slug} onChange={(e) => set('slug', L.limparSlugDigitado(e.target.value))} placeholder="mercadinho-ze" />
        <div style={{ fontSize: 11.5, color: MUDO, marginTop: 5, overflowWrap: 'anywhere' }}>{L.slugValido(slug) ? L.urlDaLoja(slug, origemPublica()) : t('Só letras minúsculas, números e hífen.')}</div>
        {slugOk === true && <div data-testid="loja-cfg-slug-livre" style={{ fontSize: 12, fontWeight: 700, color: OK, marginTop: 4 }}>✓ {t('Endereço disponível')}</div>}
        {slugOk === false && <div data-testid="loja-cfg-slug-em-uso" style={{ fontSize: 12, fontWeight: 700, color: ERRO, marginTop: 4 }}>{MSG_ERRO.slug_em_uso()}</div>}
        {erros.slug && erros.slug !== 'slug_em_uso' && <Aviso style={{ marginTop: 6 }}>{MSG_ERRO.slug()}</Aviso>}
        {c.slug && inicial.slug && slug !== inicial.slug && <Aviso tipo="aviso" style={{ marginTop: 6 }}>{t('Se você mudar o endereço, o link antigo deixa de funcionar. Envie o novo link aos clientes.')}</Aviso>}
      </K.Field>
      <K.Field label={t('Descrição (opcional)')}><input data-testid="loja-cfg-descricao" style={inp} maxLength={200} value={c.descricao} onChange={(e) => set('descricao', e.target.value)} placeholder={t('Ex.: Entregamos em toda a região. Seg a sáb, 8h às 20h.')} /></K.Field>
      <K.Field label={t('WhatsApp de atendimento (com DDD)')}><input data-testid="loja-cfg-whatsapp" style={inp} inputMode="tel" maxLength={20} value={c.whatsapp} onChange={(e) => set('whatsapp', e.target.value)} placeholder="21 99999-9999" />{erros.whatsapp && <Aviso style={{ marginTop: 6 }}>{MSG_ERRO.whatsapp()}</Aviso>}<div style={{ fontSize: 11.5, color: MUDO, marginTop: 5 }}>{t('O cliente usa este número para avisar você do pedido.')}</div></K.Field>

      <K.Field label={t('Formas de pagamento')}>
        {L.PAGAMENTOS.map((p) => (
          <label key={p} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 0', fontSize: 14, cursor: 'pointer' }}>
            <input type="checkbox" data-testid={`loja-cfg-pag-${p}`} checked={c.pagamentos.includes(p)} onChange={() => alternarPag(p)} style={{ width: 20, height: 20, accentColor: K.PURPLE }} />{ROTULO_PAG[p]()}
          </label>
        ))}
        {c.pagamentos.includes('pix') && !pixCadastrado && <Aviso tipo="aviso" data-testid="loja-cfg-aviso-pix" style={{ marginTop: 6 }}>{t('Você ainda não cadastrou sua chave Pix. Cadastre em Configurações → Pix e recebimentos; até lá o Pix não aparece na loja.')}</Aviso>}
        {erros.pagamentos && <Aviso style={{ marginTop: 6 }}>{MSG_ERRO.pagamentos()}</Aviso>}
      </K.Field>
      <K.Field label={t('Como o cliente recebe')}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 0', fontSize: 14, cursor: 'pointer' }}><input type="checkbox" data-testid="loja-cfg-retirada" checked={c.retirada} onChange={(e) => set('retirada', e.target.checked)} style={{ width: 20, height: 20, accentColor: K.PURPLE }} />{t('Retirar na loja')}</label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 0', fontSize: 14, cursor: 'pointer' }}><input type="checkbox" data-testid="loja-cfg-entrega" checked={c.entrega} onChange={(e) => set('entrega', e.target.checked)} style={{ width: 20, height: 20, accentColor: K.PURPLE }} />{t('Entrega em casa')}</label>
        {erros.receber && <Aviso style={{ marginTop: 6 }}>{MSG_ERRO.receber()}</Aviso>}
      </K.Field>
      {c.entrega && (<>
        <K.Field label={t('Taxa de entrega (R$)')}><input data-testid="loja-cfg-taxa" style={inp} inputMode="decimal" value={taxaTxt} onChange={(e) => setTaxaTxt(e.target.value)} />{erros.taxa && <Aviso style={{ marginTop: 6 }}>{MSG_ERRO.taxa()}</Aviso>}</K.Field>
        <K.Field label={t('Onde você entrega (opcional)')}><input data-testid="loja-cfg-area" style={inp} maxLength={200} value={c.area_entrega} onChange={(e) => set('area_entrega', e.target.value)} placeholder={t('Ex.: Centro e bairros vizinhos')} /></K.Field>
      </>)}
      <K.Field label={t('Pedido mínimo (R$, opcional)')}><input data-testid="loja-cfg-minimo" style={inp} inputMode="decimal" value={minTxt} onChange={(e) => setMinTxt(e.target.value)} />{erros.minimo && <Aviso style={{ marginTop: 6 }}>{MSG_ERRO.minimo()}</Aviso>}</K.Field>

      <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, background: SUAVE, fontSize: 14, fontWeight: 700, cursor: 'pointer', marginBottom: 10 }}>
        <input type="checkbox" data-testid="loja-cfg-ativa" checked={c.ativa} onChange={(e) => set('ativa', e.target.checked)} style={{ width: 20, height: 20, accentColor: K.PURPLE }} />{t('Loja aberta para receber pedidos')}
      </label>
      <div style={{ fontSize: 12, color: MUDO, marginBottom: 12 }}>{t('Aparecem na loja os produtos com nome e preço de venda. Produtos sem estoque aparecem como "Esgotado". Para esconder um produto, abra o produto e desligue "Mostrar na loja".')} ({produtos.visiveis}/{produtos.total})</div>
      {msg && <Aviso data-testid="loja-cfg-msg" style={{ marginBottom: 10 }}>{msg}</Aviso>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="submit" data-testid="loja-cfg-salvar" disabled={salvando} style={{ ...K.btnPrimary, flex: 1, opacity: salvando ? 0.6 : 1 }}>{salvando ? t('Salvando…') : t('Salvar loja')}</button>
        {onCancelar && <button type="button" data-testid="loja-cfg-cancelar" onClick={onCancelar} style={{ ...K.btnGhost, flex: '0 0 auto' }}>{t('Cancelar')}</button>}
      </div>
    </form>
  );
}

// ---------- cartão de um pedido ----------
function CartaoPedido({ p, loja, onStatus, ocupado }) {
  const [aberto, setAberto] = useState(L.podeCancelar(p.status));   // pedidos em aberto já vêm abertos (têm botões); concluídos e cancelados vêm recolhidos
  const [confCancelar, setConfCancelar] = useState(false);
  const prox = L.proximoStatus(p.status);
  const zap = L.linkWhatsapp(p.cliente_telefone, L.textoAvisoCliente(p, p.status, loja ? loja.nome : ''));
  return (
    <div data-testid={`pedido-${p.numero}`} data-status={p.status} style={caixa({ marginBottom: 10 })}>
      <button type="button" onClick={() => setAberto(!aberto)} aria-expanded={aberto} style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 10, border: 'none', background: 'transparent', padding: 0, textAlign: 'left', cursor: 'pointer', color: TEXTO, fontFamily: 'inherit' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 800, fontSize: 14.5, overflowWrap: 'anywhere' }}>#{p.numero} · {p.cliente_nome}</div>
          <div style={{ fontSize: 12, color: MUDO, marginTop: 2 }}>{quando(p.criado_em)} · {p.tipo === 'entrega' ? t('Entrega') : t('Retirada')} · {(ROTULO_PAG[p.pagamento] || (() => p.pagamento))()}</div>
        </div>
        <div style={{ textAlign: 'right' }}><div style={{ fontWeight: 800, fontSize: 15 }}>{L.brlCent(p.total_centavos)}</div><Selo status={p.status} data-testid={`pedido-${p.numero}-status`} /></div>
      </button>
      {aberto && (
        <div data-testid={`pedido-${p.numero}-detalhe`} style={{ marginTop: 10, borderTop: `1px solid ${LINHA}`, paddingTop: 10, fontSize: 13.5 }}>
          {(p.itens || []).map((i) => <div key={i.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '2px 0' }}><span style={{ overflowWrap: 'anywhere' }}>{i.qtd}x {i.nome}</span><span>{L.brlCent(i.preco_centavos * i.qtd)}</span></div>)}
          {p.taxa_entrega_centavos > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', color: MUDO, padding: '2px 0' }}><span>{t('Entrega')}</span><span>{L.brlCent(p.taxa_entrega_centavos)}</span></div>}
          <div style={{ marginTop: 8, color: MUDO, lineHeight: 1.5 }}>
            <div>📞 {p.cliente_telefone}</div>
            {p.tipo === 'entrega' && <div data-testid={`pedido-${p.numero}-endereco`}>📍 {enderecoTxt(p.endereco)}</div>}
            {p.pagamento === 'dinheiro' && p.troco_para_centavos > 0 && <div>💵 {t('Troco para {0}', [L.brlCent(p.troco_para_centavos)])}</div>}
            {p.obs && <div data-testid={`pedido-${p.numero}-obs`}>📝 {p.obs}</div>}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
            {prox && <button type="button" data-testid={`pedido-${p.numero}-avancar`} disabled={ocupado} onClick={() => onStatus(p, prox)} style={{ ...K.btnPrimary, flex: '1 1 150px', padding: '11px 14px', fontSize: 14, opacity: ocupado ? 0.6 : 1 }}>{ROTULO_PROX[p.status](p)}</button>}
            {zap && <a data-testid={`pedido-${p.numero}-zap`} href={zap} target="_blank" rel="noopener noreferrer" style={{ ...miniBtn(OK, OK_BG), textDecoration: 'none', display: 'inline-flex', alignItems: 'center', padding: '11px 14px', fontSize: 13.5 }}>{t('Avisar no WhatsApp')}</a>}
            {L.podeCancelar(p.status) && <button type="button" data-testid={`pedido-${p.numero}-cancelar`} disabled={ocupado} onClick={() => setConfCancelar(true)} style={{ ...miniBtn(ERRO, ERRO_BG), padding: '11px 14px', fontSize: 13.5 }}>{t('Cancelar pedido')}</button>}
          </div>
        </div>
      )}
      {confCancelar && <K.ConfirmDialog title={t('Cancelar o pedido #{0}?', [p.numero])} message={t('O cliente não é avisado sozinho. Use "Avisar no WhatsApp" depois de cancelar.')} confirmLabel={t('Cancelar pedido')} danger onConfirm={() => { setConfCancelar(false); onStatus(p, 'cancelado'); }} onClose={() => setConfCancelar(false)} />}
    </div>
  );
}

// ---------- aba "Loja" ----------
export function LojaModule({ products = [], account = {}, settings = {}, onNovos, abrirProdutos }) {
  const [estado, setEstado] = useState('carregando');   // carregando | pronto | erro
  const [loja, setLoja] = useState(null);
  const [pedidos, setPedidos] = useState([]);
  const [aba, setAba] = useState('pedidos');            // pedidos | loja
  const [grupo, setGrupo] = useState('novos');
  const [editando, setEditando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState(''); const [copiado, setCopiado] = useState(false);
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const estatProdutos = useMemo(() => { const lista = Array.isArray(products) ? products : []; const ok = lista.filter((p) => p && String(p.nome || '').trim() && Number(p.valorVenda) > 0 && !p.lojaOculto); return { total: lista.length, visiveis: ok.length }; }, [products]);
  const pixCadastrado = !!String(settings.pixKey || '').trim();

  const carregarTudo = useCallback(async (silencioso) => {
    if (!silencioso) setEstado('carregando');
    const [a, b] = await Promise.all([S.carregarMinhaLoja(), S.listarPedidos()]);
    if (!vivo.current) return;
    if (!a.ok || !b.ok) { if (!silencioso) setEstado('erro'); return; }
    setLoja(a.loja); setPedidos(b.pedidos); setEstado('pronto');
    if (!a.loja) setAba('loja');
    if (onNovos) onNovos(L.contarNovos(b.pedidos));
  }, [onNovos]);
  useEffect(() => { carregarTudo(false); }, [carregarTudo]);
  // enquanto a aba está aberta, confere pedidos novos a cada 20 s (e quando o app volta ao primeiro plano)
  useEffect(() => {
    const id = setInterval(() => { if (typeof document === 'undefined' || !document.hidden) carregarTudo(true); }, 20000);
    const vis = () => { if (!document.hidden) carregarTudo(true); }; document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', vis); };
  }, [carregarTudo]);

  const grupos = useMemo(() => L.agruparPedidos(pedidos), [pedidos]);
  const url = loja && L.slugValido(loja.slug) ? L.urlDaLoja(loja.slug, origemPublica()) : '';
  async function mudarStatus(p, status) {
    setOcupado(true); setAviso('');
    const r = await S.mudarStatusPedido(p.id, status); setOcupado(false);
    if (!r.ok) { setAviso(t('Não foi possível atualizar o pedido agora. Tente de novo.')); return; }
    setPedidos((l) => { const n = l.map((x) => (x.id === p.id ? { ...x, ...r.pedido } : x)); if (onNovos) onNovos(L.contarNovos(n)); return n; });
  }
  async function copiar() { try { await navigator.clipboard.writeText(url); setCopiado(true); setTimeout(() => setCopiado(false), 2500); } catch (e) { setCopiado(false); } }
  const textoCompartilhar = loja ? t('Faça seu pedido na {0}: {1}', [loja.nome || t('nossa loja'), url]) : '';
  async function ligarDesligar() { if (!loja) return; const r = await S.salvarMinhaLoja({ ...loja, ativa: !loja.ativa }); if (r.ok) setLoja(r.loja); else setAviso(t('Não foi possível salvar agora. Tente de novo.')); }

  if (estado === 'carregando') return <div data-testid="loja-dono" role="status" style={{ padding: 40, textAlign: 'center', color: MUDO }}>{t('Carregando a loja…')}</div>;
  if (estado === 'erro') return <div data-testid="loja-dono" style={caixa({ textAlign: 'center' })}><div style={{ fontWeight: 700, marginBottom: 6 }}>{t('Não consegui carregar a loja.')}</div><div style={{ fontSize: 12.5, color: MUDO, marginBottom: 12 }}>{t('Confira a internet e tente de novo.')}</div><button type="button" data-testid="loja-recarregar" onClick={() => carregarTudo(false)} style={K.btnPrimary}>{t('Tentar de novo')}</button></div>;

  const inicialCfg = loja ? { ...L.CONFIG_PADRAO, ...loja } : { ...L.CONFIG_PADRAO, nome: account.nomeLoja || '', slug: L.slugDeNome(account.nomeLoja || ''), whatsapp: account.whatsapp || '', ativa: true };
  const lista = grupos[grupo];

  return (
    <div data-testid="loja-dono">
      <h2 style={{ fontSize: 20, fontWeight: 800, margin: '0 0 4px' }}>{t('Loja online')}</h2>
      <div style={{ fontSize: 13, color: MUDO, marginBottom: 14 }}>{t('Mande o link da sua loja por WhatsApp. O cliente escolhe os produtos, faz o pedido e ele aparece aqui.')}</div>
      <K.SegTabs value={aba} onChange={setAba} items={[['pedidos', `${t('Pedidos')}${grupos.novos.length ? ` (${grupos.novos.length})` : ''}`], ['loja', t('Minha loja')]]} />
      {aviso && <Aviso style={{ marginBottom: 10 }}>{aviso}</Aviso>}

      {aba === 'loja' && (
        <div data-testid="loja-aba-loja">
          {!loja && !editando && <div style={caixa({ textAlign: 'center', marginBottom: 12 })}><div style={{ fontWeight: 800, fontSize: 15, marginBottom: 4 }}>{t('Crie sua loja online')}</div><div style={{ fontSize: 13, color: MUDO, marginBottom: 12, lineHeight: 1.5 }}>{t('Seus produtos viram um catálogo por categoria, com carrinho, retirada ou entrega e pagamento.')}</div></div>}
          {(editando || !loja) ? (
            <div style={caixa()}><ConfigLoja inicial={inicialCfg} produtos={estatProdutos} pixCadastrado={pixCadastrado} onSalvo={(l) => { setLoja(l); setEditando(false); setAviso(''); }} onCancelar={loja ? () => setEditando(false) : null} /></div>
          ) : (
            <>
              <div data-testid="loja-link-card" style={caixa({ marginBottom: 12 })}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
                  <div style={{ fontWeight: 800, fontSize: 15, overflowWrap: 'anywhere' }}>{loja.nome || t('Minha loja')}</div>
                  <span data-testid="loja-situacao" style={{ fontSize: 11.5, fontWeight: 800, color: loja.ativa ? OK : AVISO, background: loja.ativa ? OK_BG : AVISO_BG, borderRadius: 999, padding: '3px 10px' }}>{loja.ativa ? t('Aberta') : t('Fechada')}</span>
                </div>
                <div data-testid="loja-url" style={{ fontSize: 13, background: SUAVE, borderRadius: 10, padding: '10px 12px', overflowWrap: 'anywhere', color: TEXTO }}>{url}</div>
                {!loja.ativa && <Aviso tipo="aviso" style={{ marginTop: 8 }}>{t('A loja está fechada: quem abrir o link verá "Loja não encontrada". Abra a loja para receber pedidos.')}</Aviso>}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
                  <button type="button" data-testid="loja-copiar" onClick={copiar} style={{ ...K.btnPrimary, flex: '1 1 130px', padding: '11px 14px', fontSize: 14 }}>{copiado ? t('Link copiado!') : t('Copiar link')}</button>
                  <button type="button" data-testid="loja-enviar-zap" onClick={() => abrirLink(`https://wa.me/?text=${encodeURIComponent(textoCompartilhar)}`)} style={{ ...miniBtn(OK, OK_BG), flex: '1 1 130px', padding: '11px 14px', fontSize: 14 }}>{t('Enviar no WhatsApp')}</button>
                  <button type="button" data-testid="loja-abrir" onClick={() => abrirLink(url)} style={{ ...miniBtn(), flex: '1 1 100px', padding: '11px 14px', fontSize: 14 }}>{t('Ver loja')}</button>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                  <button type="button" data-testid="loja-editar" onClick={() => setEditando(true)} style={{ ...miniBtn(), padding: '10px 14px' }}>{t('Configurar loja')}</button>
                  <button type="button" data-testid="loja-ligar" onClick={ligarDesligar} style={{ ...miniBtn(loja.ativa ? ERRO : OK, loja.ativa ? ERRO_BG : OK_BG), padding: '10px 14px' }}>{loja.ativa ? t('Fechar loja') : t('Abrir loja')}</button>
                </div>
              </div>
              <div data-testid="loja-resumo-produtos" style={caixa({ fontSize: 13, color: MUDO, lineHeight: 1.5 })}>
                {t('{0} de {1} produtos aparecem na loja (precisam de nome e preço de venda).', [estatProdutos.visiveis, estatProdutos.total])}
                {abrirProdutos && <> <button type="button" onClick={abrirProdutos} style={{ border: 'none', background: 'transparent', color: K.PURPLE_TEXT, fontWeight: 700, cursor: 'pointer', padding: 0, fontSize: 13 }}>{t('Ver produtos')}</button></>}
              </div>
            </>
          )}
        </div>
      )}

      {aba === 'pedidos' && (
        <div data-testid="loja-aba-pedidos">
          <div style={{ display: 'flex', gap: 6, overflowX: 'auto', marginBottom: 12, paddingBottom: 2 }}>
            {[['novos', t('Novos')], ['andamento', t('Em andamento')], ['concluidos', t('Concluídos')], ['cancelados', t('Cancelados')]].map(([id, rot]) => (
              <button key={id} type="button" data-testid={`pedidos-grupo-${id}`} aria-pressed={grupo === id} onClick={() => setGrupo(id)} style={{ flex: '0 0 auto', border: grupo === id ? `1px solid ${K.PURPLE}` : `1px solid ${LINHA}`, background: grupo === id ? K.PURPLE : 'var(--k-white-bg,white)', color: grupo === id ? '#fff' : TEXTO, borderRadius: 999, padding: '8px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>{rot} <span data-testid={`pedidos-contagem-${id}`}>({grupos[id].length})</span></button>
            ))}
            <button type="button" data-testid="pedidos-atualizar" onClick={() => carregarTudo(true)} style={{ ...miniBtn(), flex: '0 0 auto' }}>{t('Atualizar')}</button>
          </div>
          {!lista.length ? (
            <K.EmptyState titulo={grupo === 'novos' ? t('Nenhum pedido novo') : t('Nenhum pedido aqui')} texto={!loja ? t('Crie sua loja para começar a receber pedidos.') : t('Quando um cliente fizer um pedido na loja, ele aparece aqui.')} acao={!loja ? t('Criar minha loja') : undefined} onAcao={!loja ? () => setAba('loja') : undefined} />
          ) : lista.map((p) => <CartaoPedido key={p.id} p={p} loja={loja} onStatus={mudarStatus} ocupado={ocupado} />)}
        </div>
      )}
    </div>
  );
}
