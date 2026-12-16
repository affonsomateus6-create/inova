// =====================================================================================================================
// LOJA ONLINE — PÁGINA DO CLIENTE (endereço /loja/<nome-da-loja>). Abre SEM login: o cliente vê os produtos por categoria, põe no carrinho,
// escolhe retirar ou receber em casa e a forma de pagamento, e envia o pedido. Fala só com as funções públicas do banco (lojaService.js);
// quem manda no preço e no estoque é o banco. Em português do Brasil (o cliente da loja não escolhe idioma).
// =====================================================================================================================
import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import * as L from './lojaLogica.js';
import { carregarLoja, carregarFotos, carregarMidia, enviarPedido, pedidoSituacao, cobrarPedido } from './lojaService.js';
import { montarPayloadPix } from './pix.js';
import { qrParaSvg } from './qrcode.js';

// Cores e fonte vêm do tema da loja (variáveis CSS definidas no elemento .lj); sem tema valem os padrões abaixo.
const COR = 'var(--lj-cor, #7C3AED)'; const COR_ESCURA = 'var(--lj-escura, #5D2BB2)'; const COR_SUAVE = 'var(--lj-suave, #EFE8FD)'; const COR_BTN = 'var(--lj-btn, #7C3AED)'; const TXT_BTN = 'var(--lj-txtbtn, #fff)'; const TXT_COR = 'var(--lj-txtcor, #fff)'; const TEXTO = '#1F1B33'; const MUDO = '#6B6580'; const LINHA = '#E9E6F2'; const FUNDO = 'var(--lj-fundo2, #F5F4F6)'; const FUNDO_PAGINA = 'var(--lj-fundo, #FFFFFF)'; const ERRO = '#B0472D'; const OK = '#0F6E56';
const FONTE = "var(--lj-fonte, system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif)";
const CSS = `
.lj *{box-sizing:border-box}
.lj button,.lj input,.lj textarea,.lj select{font-family:inherit}
.lj button:focus-visible,.lj input:focus-visible,.lj textarea:focus-visible,.lj select:focus-visible{outline:3px solid var(--lj-cor,#7C3AED);outline-offset:2px}
.lj-grade{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
@media (min-width:640px){.lj-grade{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media (min-width:900px){.lj-grade{grid-template-columns:repeat(4,minmax(0,1fr))}}
.lj-chips{display:flex;gap:8px;overflow-x:auto;padding:2px 16px 8px;scrollbar-width:none;-webkit-overflow-scrolling:touch}
.lj-chips::-webkit-scrollbar{display:none}
.lj-lista{display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
.lj-grande{display:grid;grid-template-columns:minmax(0,1fr);gap:14px}
@media (min-width:700px){.lj-grande{grid-template-columns:repeat(2,minmax(0,1fr))}}
.lj-banners{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;padding:0 0 6px;margin:0 0 18px;scrollbar-width:none}
.lj-banners::-webkit-scrollbar{display:none}
.lj-banners figure{flex:0 0 min(88%,440px);scroll-snap-align:start;position:relative;margin:0;border-radius:16px;overflow:hidden;aspect-ratio:16/7;background:var(--lj-suave,#EFE8FD)}
.lj-banners img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
.lj-banners figcaption{position:absolute;left:0;right:0;bottom:0;padding:22px 14px 10px;background:linear-gradient(180deg,rgba(0,0,0,0),rgba(0,0,0,.62));color:#fff}
.lj-carrossel{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x proximity;padding:2px 2px 8px;margin:0 -2px;scrollbar-width:none;-webkit-overflow-scrolling:touch}
.lj-carrossel::-webkit-scrollbar{display:none}
.lj-carrossel>*{flex:0 0 min(46%,190px);scroll-snap-align:start}
.lj-categorias{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
@media (min-width:640px){.lj-categorias{grid-template-columns:repeat(4,minmax(0,1fr))}}
.lj-vantagens{display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
@media (min-width:640px){.lj-vantagens{grid-template-columns:repeat(3,minmax(0,1fr))}}
.lj-previa .lj-grade{grid-template-columns:repeat(2,minmax(0,1fr))}
.lj-previa .lj-grande{grid-template-columns:minmax(0,1fr)}
/* ===== Vidro (mesmo visual do INOVA) nas partes que flutuam: topo, botão do carrinho e painéis ===== */
.lj-vidro-topo{background:rgba(255,255,255,.78);background:color-mix(in srgb,var(--lj-fundo,#fff) 72%,transparent);-webkit-backdrop-filter:blur(18px) saturate(180%);backdrop-filter:blur(18px) saturate(180%);border-bottom:1px solid rgba(255,255,255,.55);box-shadow:0 10px 28px -16px rgba(31,27,51,.35)}
.lj-vidro-botao{background:var(--lj-btn,#7C3AED);background:color-mix(in srgb,var(--lj-btn,#7C3AED) 82%,transparent)!important;-webkit-backdrop-filter:blur(16px) saturate(180%);backdrop-filter:blur(16px) saturate(180%);border:1px solid rgba(255,255,255,.42)!important;box-shadow:0 12px 30px -10px var(--lj-sombra,rgba(124,58,237,.4)),inset 0 1px 0 rgba(255,255,255,.5)!important}
.lj-vidro-fundo{background:rgba(20,16,40,.38);-webkit-backdrop-filter:blur(7px);backdrop-filter:blur(7px)}
.lj-vidro-painel{background:rgba(255,255,255,.9);background:color-mix(in srgb,var(--lj-fundo,#fff) 40%,rgba(255,255,255,.62));-webkit-backdrop-filter:blur(26px) saturate(180%);backdrop-filter:blur(26px) saturate(180%);border:1px solid rgba(255,255,255,.65);border-bottom:none;box-shadow:0 -14px 40px -18px rgba(31,27,51,.4),inset 0 1px 0 rgba(255,255,255,.7)}
.lj-vidro-redondo{background:rgba(255,255,255,.55)!important;-webkit-backdrop-filter:blur(12px) saturate(180%);backdrop-filter:blur(12px) saturate(180%);border:1px solid rgba(255,255,255,.7)!important;box-shadow:0 4px 14px -6px rgba(31,27,51,.3)}
@media (prefers-reduced-transparency:reduce){.lj-vidro-topo,.lj-vidro-botao,.lj-vidro-fundo,.lj-vidro-painel,.lj-vidro-redondo{-webkit-backdrop-filter:none;backdrop-filter:none}.lj-vidro-topo{background:var(--lj-fundo,#fff)}.lj-vidro-botao{background:var(--lj-btn,#7C3AED)!important}.lj-vidro-painel{background:#fff}}
@keyframes lj-sobe{from{transform:translateY(30px);opacity:0}to{transform:none;opacity:1}}
@media (prefers-reduced-motion:reduce){.lj *{animation:none!important;transition:none!important}}
`;
const campo = { width: '100%', border: `1px solid ${LINHA}`, borderRadius: 12, padding: '12px 14px', fontSize: 16, color: TEXTO, background: '#fff', outline: 'none' };
const rotulo = { display: 'block', fontSize: 12.5, fontWeight: 700, color: MUDO, margin: '12px 0 5px' };
const btnPrim = (extra) => ({ border: 'none', background: COR_BTN, color: TXT_BTN, borderRadius: 14, padding: '14px 18px', fontSize: 16, fontWeight: 800, cursor: 'pointer', width: '100%', ...extra });
const btnSec = (extra) => ({ border: `1px solid ${LINHA}`, background: '#fff', color: TEXTO, borderRadius: 14, padding: '13px 18px', fontSize: 15, fontWeight: 700, cursor: 'pointer', width: '100%', ...extra });
const chip = (ativo) => ({ flex: '0 0 auto', border: ativo ? `1px solid ${COR}` : `1px solid ${LINHA}`, background: ativo ? COR : '#fff', color: ativo ? TXT_COR : TEXTO, borderRadius: 999, padding: '8px 15px', fontSize: 14, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' });
const guardar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sem armazenamento: segue sem lembrar */ } };
const ler = (k, padrao) => { try { const t = localStorage.getItem(k); return t ? JSON.parse(t) : padrao; } catch (e) { return padrao; } };
const Icone = ({ d, size = 20, cor = 'currentColor' }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={cor} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const ICONE = { carrinho: 'M6 6h15l-1.5 9h-12zM6 6L5 3H2M9 20a1 1 0 100-2 1 1 0 000 2zM18 20a1 1 0 100-2 1 1 0 000 2z', busca: 'M21 21l-4.3-4.3M11 18a7 7 0 100-14 7 7 0 000 14z', fechar: 'M18 6L6 18M6 6l12 12', mais: 'M12 5v14M5 12h14', menos: 'M5 12h14', zap: 'M21 11.5a8.5 8.5 0 01-12.5 7.5L3 20.5l1.5-5A8.5 8.5 0 1121 11.5z', ok: 'M20 6L9 17l-5-5', copiar: 'M9 9h11v11H9zM5 15V4h11' };

function Miniatura({ produto, foto, onVisivel, cards }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!produto.foto || foto || !ref.current) return undefined;
    if (typeof IntersectionObserver === 'undefined') { onVisivel(produto.id); return undefined; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { onVisivel(produto.id); io.disconnect(); } }, { rootMargin: '300px' });
    io.observe(ref.current); return () => io.disconnect();
  }, [produto.id, produto.foto, foto, onVisivel]);
  return (
    <div ref={ref} style={{ aspectRatio: cards && cards.formato === 'vertical' ? '3 / 4' : '1 / 1', background: '#fff', borderBottom: `1px solid ${LINHA}`, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      {foto ? <img src={foto} alt={produto.nome} loading="lazy" style={{ width: '100%', height: '100%', objectFit: cards && cards.ajuste === 'recortar' ? 'cover' : 'contain' }} />
        : <span aria-hidden="true" style={{ fontSize: 34, fontWeight: 800, color: '#CFC8E3' }}>{String(produto.nome || '?').trim().charAt(0).toUpperCase()}</span>}
    </div>
  );
}

function Passo({ produto, qtd, onMais, onMenos, dest }) {
  const max = L.maximoDoItem(produto);
  if (!L.disponivel(produto)) return <div style={{ fontSize: 13, fontWeight: 800, color: ERRO, padding: '9px 0', textAlign: 'center' }}>Esgotado</div>;
  if (!qtd) return <button type="button" data-testid={`loja-${dest ? 'dest-' : ''}add-${produto.id}`} onClick={onMais} style={btnPrim({ padding: '10px 12px', fontSize: 14, borderRadius: 12 })}>Adicionar</button>;
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', border: `1px solid ${COR}`, borderRadius: 12, overflow: 'hidden' }}>
      <button type="button" aria-label={`Tirar um ${produto.nome}`} data-testid={`loja-${dest ? 'dest-' : ''}menos-${produto.id}`} onClick={onMenos} style={{ border: 'none', background: COR_SUAVE, color: COR_ESCURA, width: 40, height: 40, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icone d={ICONE.menos} size={18} /></button>
      <span data-testid={`loja-${dest ? 'dest-' : ''}qtd-${produto.id}`} style={{ fontWeight: 800, fontSize: 15 }}>{qtd}</span>
      <button type="button" aria-label={`Colocar mais um ${produto.nome}`} data-testid={`loja-${dest ? 'dest-' : ''}mais-${produto.id}`} disabled={qtd >= max} onClick={onMais} style={{ border: 'none', background: COR_SUAVE, color: COR_ESCURA, width: 40, height: 40, cursor: qtd >= max ? 'not-allowed' : 'pointer', opacity: qtd >= max ? 0.4 : 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icone d={ICONE.mais} size={18} /></button>
    </div>
  );
}

function Cartao({ produto, qtd, foto, estilo, cards, onAbrir, onVisivel, onMais, onMenos, dest }) {
  const lista = estilo === 'lista'; const reto = cards && cards.cantos === 'retos';
  return (
    <article data-testid={`loja-${dest ? 'dest-' : ''}produto-${produto.id}`} data-estilo={estilo || 'grade'} style={{ background: '#fff', border: `1px solid ${LINHA}`, borderRadius: reto ? 0 : 16, overflow: 'hidden', display: 'flex', flexDirection: lista ? 'row' : 'column', opacity: L.disponivel(produto) ? 1 : 0.7 }}>
      <div onClick={onAbrir} style={{ cursor: 'pointer', ...(lista ? { width: 112, flexShrink: 0 } : null) }}><Miniatura produto={produto} foto={foto} onVisivel={onVisivel} cards={cards} /></div>
      <div style={{ padding: 12, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4, flex: 1 }}>
        <h3 style={{ margin: 0, fontSize: estilo === 'grande' ? 17 : 14.5, fontWeight: 700, lineHeight: 1.3, overflowWrap: 'anywhere' }}><button type="button" data-testid={`loja-${dest ? 'dest-' : ''}abrir-${produto.id}`} onClick={onAbrir} style={{ all: 'unset', cursor: 'pointer', display: 'block' }}>{produto.nome}</button></h3>
        {produto.marca && <div style={{ fontSize: 12, color: MUDO }}>{produto.marca}</div>}
        {produto.descricao && <div data-testid={`loja-${dest ? 'dest-' : ''}desc-${produto.id}`} style={{ fontSize: 12.5, color: MUDO, lineHeight: 1.35, overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{produto.descricao}</div>}
        <div style={{ fontSize: 17, fontWeight: 800, color: TEXTO, marginTop: 2 }}>{L.brlCent(produto.preco)}{produto.unidade && produto.unidade !== 'un' && <span style={{ fontSize: 12, fontWeight: 600, color: MUDO }}> / {produto.unidade}</span>}</div>
        <div style={{ marginTop: 'auto', paddingTop: 8 }}><Passo dest={dest} produto={produto} qtd={qtd} onMais={onMais} onMenos={onMenos} /></div>
      </div>
    </article>
  );
}


// Página de um produto (estilo vitrine): foto grande, nome, preço, estoque, quantidade + "Adicionar ao carrinho", compartilhar e informações da loja.
const IC_SHARE = { zap: ICONE.zap, link: 'M10 13a5 5 0 007 0l3-3a5 5 0 00-7-7l-1 1M14 11a5 5 0 00-7 0l-3 3a5 5 0 007 7l1-1', compartilhar: 'M18 8a3 3 0 100-6 3 3 0 000 6zM6 15a3 3 0 100-6 3 3 0 000 6zM18 22a3 3 0 100-6 3 3 0 000 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4' };
// QR Code desenhado no próprio aparelho (sem internet, sem serviço externo)
function QrPix({ texto, testid }) {
  const q = useMemo(() => qrParaSvg(texto, { cor: '#1B1036', fundo: '#FFFFFF' }), [texto]);
  if (!q) return null;
  return <div style={{ textAlign: 'center', marginBottom: 12 }}><svg data-testid={testid} role="img" aria-label="QR Code do Pix" viewBox={`0 0 ${q.tam} ${q.tam}`} shapeRendering="crispEdges" style={{ width: 210, height: 210, maxWidth: '100%', background: '#fff', borderRadius: 14, border: `1px solid ${LINHA}` }}><path d={q.caminho} fill={q.cor} /></svg></div>;
}
const telefoneBonito = (t) => { let d = String(t || '').replace(/\D/g, ''); if (d.length > 11 && d.startsWith('55')) d = d.slice(2); if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`; if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`; return String(t || ''); };
function PaginaProduto({ produto, loja, foto, qtdNoCarrinho, qtd, setQtd, adicionado, onAdicionar, onVoltar, onVerCarrinho, linkCopiado, onCopiar }) {
  const max = L.maximoDoItem(produto); const tem = L.disponivel(produto);
  const restante = Math.max(0, max - qtdNoCarrinho);
  const url = typeof window !== 'undefined' ? `${window.location.origin}${window.location.pathname}?p=${encodeURIComponent(produto.id)}` : '';
  const texto = `${produto.nome} por ${L.brlCent(produto.preco)} na ${loja.nome}: ${url}`;
  const celular = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  const podeCompartilhar = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const redonda = { width: 44, height: 44, borderRadius: 999, border: `1px solid ${LINHA}`, background: '#fff', color: TEXTO, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', textDecoration: 'none', padding: 0 };
  const zap = loja.whatsapp ? L.linkWhatsapp(loja.whatsapp, `Olá! Tenho interesse em: ${produto.nome} (${url})`) : '';
  return (
    <div data-testid="loja-produto-pagina">
      <nav aria-label="Navegação" style={{ fontSize: 14, color: MUDO, margin: '2px 0 14px' }}>
        <button type="button" data-testid="loja-produto-voltar" onClick={onVoltar} style={{ all: 'unset', cursor: 'pointer', color: MUDO, textDecoration: 'underline' }}>Produtos</button>
        <span aria-hidden="true"> / </span><span style={{ color: TEXTO, overflowWrap: 'anywhere' }}>{produto.nome}</span>
      </nav>
      <div style={{ background: '#fff', border: `1px solid ${LINHA}`, borderRadius: 22, overflow: 'hidden', aspectRatio: '1 / 1', maxWidth: 520, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {foto ? <img data-testid="loja-produto-foto" src={foto} alt={produto.nome} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          : <span aria-hidden="true" style={{ fontSize: 84, fontWeight: 800, color: '#CFC8E3' }}>{String(produto.nome || '?').trim().charAt(0).toUpperCase()}</span>}
      </div>
      <div style={{ maxWidth: 520, margin: '0 auto' }}>
        <h1 data-testid="loja-produto-nome" style={{ fontSize: 26, fontWeight: 800, margin: '22px 0 4px', overflowWrap: 'anywhere' }}>{produto.nome}</h1>
        {produto.marca && <div style={{ color: MUDO, fontSize: 14 }}>{produto.marca}</div>}
        <div data-testid="loja-produto-preco" style={{ fontSize: 32, fontWeight: 800, color: COR, margin: '10px 0 4px' }}>{L.brlCent(produto.preco)}{produto.unidade && produto.unidade !== 'un' && <span style={{ fontSize: 15, fontWeight: 600, color: MUDO }}> / {produto.unidade}</span>}</div>
        <div data-testid="loja-produto-estoque" style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 16, color: tem ? OK : ERRO, margin: '8px 0 14px' }}><span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 999, background: tem ? '#1FA855' : ERRO }} />{tem ? 'Em estoque' : 'Esgotado'}</div>
        {produto.descricao && <p data-testid="loja-produto-descricao" style={{ margin: '0 0 16px', color: MUDO, lineHeight: 1.55, overflowWrap: 'anywhere' }}>{produto.descricao}</p>}
        {tem && (
          <div style={{ display: 'flex', gap: 12, alignItems: 'stretch', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', border: `1px solid ${LINHA}`, background: '#fff', borderRadius: 14, minWidth: 140 }}>
              <button type="button" aria-label="Diminuir quantidade" data-testid="loja-produto-menos" disabled={qtd <= 1} onClick={() => setQtd(Math.max(1, qtd - 1))} style={{ border: 'none', background: 'transparent', width: 46, height: 50, fontSize: 24, cursor: qtd <= 1 ? 'not-allowed' : 'pointer', opacity: qtd <= 1 ? 0.35 : 1, color: TEXTO }}>−</button>
              <span data-testid="loja-produto-qtd" style={{ fontWeight: 800, fontSize: 17 }}>{qtd}</span>
              <button type="button" aria-label="Aumentar quantidade" data-testid="loja-produto-mais" disabled={qtd >= Math.max(1, restante)} onClick={() => setQtd(qtd + 1)} style={{ border: 'none', background: 'transparent', width: 46, height: 50, fontSize: 24, cursor: qtd >= Math.max(1, restante) ? 'not-allowed' : 'pointer', opacity: qtd >= Math.max(1, restante) ? 0.35 : 1, color: TEXTO }}>+</button>
            </div>
            <button type="button" data-testid="loja-produto-adicionar" disabled={restante < 1} onClick={onAdicionar} style={btnPrim({ flex: '1 1 200px', width: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: restante < 1 ? 0.55 : 1 })}><Icone d={ICONE.carrinho} size={20} />Adicionar ao carrinho</button>
          </div>
        )}
        {adicionado && <div data-testid="loja-produto-adicionado" role="status" style={{ marginTop: 12, background: '#E1F5EE', color: OK, borderRadius: 12, padding: '10px 14px', fontWeight: 700, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}><span>✓ Adicionado ao carrinho</span><button type="button" data-testid="loja-produto-ver-carrinho" onClick={onVerCarrinho} style={{ border: 'none', background: 'transparent', color: OK, fontWeight: 800, textDecoration: 'underline', cursor: 'pointer', fontSize: 14 }}>Ver carrinho</button></div>}
        {tem && restante < 1 && <div style={{ marginTop: 10, fontSize: 13, color: MUDO }}>Você já colocou todas as unidades disponíveis no carrinho.</div>}
        <div style={{ borderTop: `1px solid ${LINHA}`, marginTop: 22, paddingTop: 16, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ color: MUDO, fontSize: 15, marginRight: 2 }}>Compartilhar</span>
          <a data-testid="loja-produto-zap" href={`https://wa.me/?text=${encodeURIComponent(texto)}`} target="_blank" rel="noopener noreferrer" aria-label="Compartilhar no WhatsApp" style={redonda}><Icone d={IC_SHARE.zap} size={20} /></a>
          <a data-testid="loja-produto-facebook" href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`} target="_blank" rel="noopener noreferrer" aria-label="Compartilhar no Facebook" style={{ ...redonda, fontWeight: 800, fontSize: 18 }}>f</a>
          {celular && <a data-testid="loja-produto-messenger" href={`fb-messenger://share/?link=${encodeURIComponent(url)}`} aria-label="Compartilhar no Messenger" style={{ ...redonda, fontSize: 18 }}>✉</a>}
          <button type="button" data-testid="loja-produto-copiar" onClick={onCopiar} aria-label="Copiar link do produto" style={redonda}><Icone d={IC_SHARE.link} size={20} /></button>
          {podeCompartilhar && <button type="button" data-testid="loja-produto-compartilhar" onClick={() => { try { navigator.share({ title: produto.nome, text: texto, url }).catch(() => {}); } catch (e) { /* cancelado */ } }} aria-label="Mais opções de compartilhar" style={redonda}><Icone d={IC_SHARE.compartilhar} size={20} /></button>}
          {linkCopiado && <span data-testid="loja-produto-copiado" role="status" style={{ fontSize: 13, color: OK, fontWeight: 700 }}>Link copiado!</span>}
        </div>
        <section data-testid="loja-produto-loja" style={{ borderTop: `1px solid ${LINHA}`, marginTop: 22, paddingTop: 18 }}>
          <h2 style={{ fontSize: 20, margin: '0 0 12px' }}>{loja.nome}</h2>
          {(loja.whatsapp || loja.endereco_loja || loja.horario) && <h3 style={{ fontSize: 15, margin: '8px 0 6px' }}>Atendimento</h3>}
          {loja.whatsapp && <a data-testid="loja-produto-atendimento" href={zap} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: TEXTO, textDecoration: 'none', fontSize: 16 }}><Icone d={IC_SHARE.zap} size={22} />{telefoneBonito(loja.whatsapp)}</a>}
          {loja.endereco_loja && <div style={{ color: MUDO, marginTop: 6, overflowWrap: 'anywhere' }}>{loja.endereco_loja}</div>}
          {loja.horario && <div style={{ color: MUDO, overflowWrap: 'anywhere' }}>Horário: {loja.horario}</div>}
          <h3 style={{ fontSize: 15, margin: '18px 0 8px' }}>Formas de pagamento</h3>
          <div data-testid="loja-produto-pagamentos" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{loja.pagamentos.map((x) => <span key={x} style={{ border: `1px solid ${LINHA}`, background: '#fff', borderRadius: 10, padding: '7px 12px', fontSize: 14, color: MUDO }}>{L.ROTULO_PAGAMENTO[x]}</span>)}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 18 }}>
            <span aria-hidden="true" style={{ width: 46, height: 46, borderRadius: 12, background: FUNDO, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icone d="M6 11V8a6 6 0 1112 0v3M5 11h14v10H5z" size={22} /></span>
            <div><div style={{ fontWeight: 800 }}>Conexão segura</div><div style={{ color: MUDO, fontSize: 14 }}>Seus dados são enviados com criptografia.</div></div>
          </div>
        </section>
        <div style={{ borderTop: `1px solid ${LINHA}`, marginTop: 22, paddingTop: 14, color: MUDO, fontSize: 13, lineHeight: 1.5 }}>© {new Date().getFullYear()} {loja.nome}. Ofertas e produtos de responsabilidade da loja.</div>
      </div>
    </div>
  );
}

export default function LojaPublica({ slug, previa }) {
  const emPrevia = !!previa;   // prévia do dono (tela Aparência): mesma página, com os dados da tela, sem rede e sem pedido
  const chaveLS = `inova-loja-${slug}`;
  const [estado, setEstado] = useState(emPrevia ? 'ok' : 'carregando');   // carregando | ok | nao_encontrada | rede
  const [dadosReal, setDados] = useState(null);
  const [midiaReal, setMidiaReal] = useState({ capa: '', banners: [] });
  const dados = useMemo(() => (emPrevia ? { loja: previa.loja, produtos: previa.produtos || [], destaques: previa.destaques || {} } : dadosReal), [emPrevia, previa, dadosReal]);
  const midia = emPrevia ? { capa: previa.capa || '', banners: previa.banners || [] } : midiaReal;
  const [fotosReal, setFotos] = useState({});
  const fotos = emPrevia ? (previa.fotos || {}) : fotosReal;
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState('');
  const [carrinho, setCarrinho] = useState(() => (ler(chaveLS, {}).carrinho || {}));
  const [painel, setPainel] = useState(null);           // null | 'carrinho' | 'finalizar' | 'info'
  const [form, setForm] = useState(() => ({ nome: '', telefone: '', tipo: '', pagamento: '', troco: '', obs: '', endereco: { rua: '', numero: '', bairro: '', cidade: '', complemento: '', referencia: '' }, ...(ler(chaveLS, {}).form || {}) }));
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const [pedido, setPedido] = useState(null);           // pedido confirmado
  const [copiado, setCopiado] = useState(false);
  const chavePend = `${chaveLS}-pendente`;
  const [pag, setPag] = useState(null);                  // pagamento online do pedido: { fase: 'pedir_doc'|'cobrando'|'aguardando'|'pago'|'expirado'|'erro', forma, payload, imagem, url, erro }
  const [documento, setDocumento] = useState('');       // CPF/CNPJ do pagador: só na memória, vai para o provedor e não é guardado
  const fila = useRef(new Set()); const pedidos = useRef(new Set()); const timer = useRef(null);

  const carregar = useCallback(async () => {
    setEstado('carregando');
    const r = await carregarLoja(slug);
    if (r.ok) { setDados(r); setEstado('ok'); } else setEstado(r.erro === 'rede' || r.erro === 'interno' ? 'rede' : 'nao_encontrada');
  }, [slug]);
  useEffect(() => { if (!emPrevia) carregar(); }, [carregar, emPrevia]);
  // capa e banners (imagens maiores) chegam depois da primeira tela
  useEffect(() => {
    if (emPrevia || !dadosReal || !dadosReal.loja) return undefined;
    const t = dadosReal.loja.tema || {}; if (!t.tem_capa && !(t.banners > 0)) return undefined;
    let vivo = true; carregarMidia(slug).then((m) => { if (vivo && m.ok) setMidiaReal({ capa: L.capaValida(m.capa), banners: L.bannersLimpos(m.banners) }); });
    return () => { vivo = false; };
  }, [emPrevia, dadosReal, slug]);
  // Página do produto (…/loja/nome?p=<id>): foto grande, preço, estoque, quantidade, "Adicionar ao carrinho", compartilhar e informações da loja.
  const lerParamProduto = () => { try { return new URLSearchParams(window.location.search).get('p') || ''; } catch (e) { return ''; } };
  const [pAberto, setPAberto] = useState(() => (emPrevia ? '' : lerParamProduto()));
  const [qtdProduto, setQtdProduto] = useState(1); const [adicionado, setAdicionado] = useState(false); const [linkCopiado, setLinkCopiado] = useState(false);
  useEffect(() => {
    if (emPrevia) return undefined;
    const aoVoltar = () => { setPAberto(lerParamProduto()); setQtdProduto(1); setAdicionado(false); try { window.scrollTo(0, 0); } catch (e) { /* sem rolagem */ } };
    window.addEventListener('popstate', aoVoltar); return () => window.removeEventListener('popstate', aoVoltar);
  }, [emPrevia]);
  const abrirProduto = (id) => { try { window.history.pushState({}, '', `${window.location.pathname}?p=${encodeURIComponent(id)}`); } catch (e) { /* sem histórico */ } setPAberto(id); setQtdProduto(1); setAdicionado(false); try { window.scrollTo(0, 0); } catch (e) { /* sem rolagem */ } };
  const fecharProduto = () => { try { window.history.pushState({}, '', window.location.pathname); } catch (e) { /* sem histórico */ } setPAberto(''); try { window.scrollTo(0, 0); } catch (e) { /* sem rolagem */ } };
  useEffect(() => { if (!emPrevia && dados && dados.loja) document.title = `${dados.loja.nome || 'Loja'} — pedidos online`; }, [dados]);
  useEffect(() => { guardar(chaveLS, { carrinho, form: { ...form, troco: '' } }); }, [chaveLS, carrinho, form]);
  // pedido online em andamento: se a pessoa recarregar a página, volta para o pagamento (se ainda estiver no prazo)
  useEffect(() => {
    const p = ler(chavePend, null); if (!p || !p.id || !L.ehPagamentoOnline(p.pagamento)) return undefined;
    let vivo = true;
    (async () => {
      const r = await pedidoSituacao(p.id); if (!vivo || !r.ok) return;
      if (r.pagamento_status === 'pago') { setPedido(p); setPag({ fase: 'pago' }); }
      else if (r.expirado) guardar(chavePend, null);
      else { setPedido(p); setPag({ fase: 'pedir_doc' }); }
    })();
    return () => { vivo = false; };
  }, [chavePend]);
  // acompanha o pagamento: o servidor só marca "pago" quando o provedor confirma (a página nunca decide isso)
  useEffect(() => {
    if (!pedido || !pedido.id || !pag || pag.fase !== 'aguardando') return undefined;
    let vivo = true;
    const conferir = async () => {
      const r = await pedidoSituacao(pedido.id); if (!vivo || !r.ok) return;
      if (r.pagamento_status === 'pago') { setPag((x) => ({ ...(x || {}), fase: 'pago' })); guardar(chavePend, null); }
      else if (r.expirado) { setPag({ fase: 'expirado' }); guardar(chavePend, null); }
    };
    const id = setInterval(conferir, 3500); const vis = () => { if (!document.hidden) conferir(); }; document.addEventListener('visibilitychange', vis);
    return () => { vivo = false; clearInterval(id); document.removeEventListener('visibilitychange', vis); };
  }, [pedido, pag, chavePend]);

  const produtos = dados ? dados.produtos : [];
  const loja = dados ? dados.loja : null;
  const tema = L.temaDaLoja(loja ? loja.tema : null);
  const varsTema = L.variaveisDoTema(tema);
  // fotos em lotes de 12, só dos produtos que apareceram na tela
  const pedirFoto = useCallback((id) => {
    if (emPrevia || pedidos.current.has(id)) return; pedidos.current.add(id); fila.current.add(id);
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const ids = [...fila.current]; fila.current = new Set();
      for (let i = 0; i < ids.length; i += 12) { const r = await carregarFotos(slug, ids.slice(i, i + 12)); setFotos((f) => ({ ...f, ...r })); }
    }, 120);
  }, [slug, emPrevia]);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => { if (emPrevia || !pAberto || !dados) return; const pr = dados.produtos.find((x) => x.id === pAberto); if (pr && pr.foto) pedirFoto(pAberto); }, [emPrevia, pAberto, dados, pedirFoto]);

  const categorias = useMemo(() => L.agruparPorCategoria(produtos).map((g) => g.categoria), [produtos]);
  const visiveis = useMemo(() => L.filtrarCatalogo(produtos, { busca, categoria }), [produtos, busca, categoria]);
  const grupos = useMemo(() => L.agruparPorCategoria(visiveis), [visiveis]);
  // 0036: página inicial por seções (só quando a loja escolheu "Personalizada"; com busca ou categoria escolhida mostra só a lista filtrada)
  const destaques = dados && dados.destaques ? dados.destaques : {};
  const listaDe = (ids) => (Array.isArray(ids) ? ids : []).map((id) => produtos.find((x) => x.id === id)).filter(Boolean);
  const dadosSecoes = useMemo(() => ({ categorias, novidades: listaDe(destaques.novidades), mais_vendidos: listaDe(destaques.mais_vendidos) }), [categorias, destaques, produtos]);   // eslint-disable-line react-hooks/exhaustive-deps
  const filtrando = !!busca.trim() || !!categoria;
  const secoesIds = !filtrando && !(!emPrevia && pAberto) ? L.secoesVisiveis(tema.pagina, dadosSecoes) : [];
  const tipoEfetivo = loja && form.tipo === 'entrega' && loja.entrega ? 'entrega' : loja && form.tipo === 'retirada' && loja.retirada ? 'retirada' : loja && loja.retirada ? 'retirada' : 'entrega';
  const resumo = useMemo(() => L.resumoCarrinho(carrinho, produtos, { tipo: tipoEfetivo, taxaEntrega: loja ? loja.taxa_entrega : 0, pedidoMinimo: loja ? loja.pedido_minimo : 0 }), [carrinho, produtos, tipoEfetivo, loja]);
  const mudar = (p, n) => setCarrinho((c) => L.somarQtd(c, p, n));
  const setF = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setEnd = (k, v) => setForm((f) => ({ ...f, endereco: { ...f.endereco, [k]: v } }));
  const pagamentoEfetivo = form.pagamento && loja && loja.pagamentos.includes(form.pagamento) ? form.pagamento : (loja ? loja.pagamentos[0] : '');
  const temAviso = resumo.avisos.some((a) => a.motivo === 'estoque' || a.motivo === 'sumiu');

  async function finalizar(e) {
    e.preventDefault(); if (enviando) return; setErro('');
    if (!resumo.linhas.length) { setErro(L.mensagemErroPedido('carrinho_invalido')); return; }
    if (temAviso) { setErro('Ajuste o carrinho: algum item acabou ou mudou.'); return; }
    const aviso = resumo.avisos.find((a) => a.motivo === 'minimo'); if (aviso) { setErro(L.mensagemErroPedido('abaixo_do_minimo', { minimo: aviso.minimo })); return; }
    const troco = pagamentoEfetivo === 'dinheiro' ? L.reaisParaCent(form.troco) : 0;
    if (L.ehPagamentoOnline(pagamentoEfetivo) && !L.documentoValido(documento)) { setErro(L.mensagemErroPedido('documento_invalido')); return; }
    setEnviando(true);
    const r = await enviarPedido(slug, { cliente: { nome: form.nome, telefone: form.telefone }, itens: L.itensParaPedido(carrinho), tipo: tipoEfetivo, endereco: form.endereco, pagamento: pagamentoEfetivo, trocoPara: troco, obs: form.obs });
    setEnviando(false);
    if (r.ok) {
      const novo = { ...r, troco, obs: form.obs, cliente: { nome: form.nome, endereco: form.endereco } };
      setPedido(novo); setCarrinho({}); setPainel(null); setErro(''); if (typeof window !== 'undefined') window.scrollTo(0, 0);
      if (r.online && r.id) { guardar(chavePend, { id: r.id, numero: r.numero, total: r.total, subtotal: r.subtotal, taxa_entrega: r.taxa_entrega, tipo: r.tipo, pagamento: r.pagamento, itens: r.itens, expira_em: r.expira_em, online: true, cliente: { nome: form.nome } }); iniciarCobranca(novo); } else setPag(null);
      return;
    }
    setErro(L.mensagemErroPedido(r.erro, r));
    if (r.erro === 'sem_estoque' || r.erro === 'produto_indisponivel') carregar();   // atualiza estoque/produtos
  }

  async function iniciarCobranca(p) {
    setPag({ fase: 'cobrando' });
    const c = await cobrarPedido(p.id, documento);
    if (c.ok && c.ja_pago) { setPag({ fase: 'pago' }); guardar(chavePend, null); return; }
    if (c.ok) { setPag({ fase: 'aguardando', forma: c.forma, payload: c.payload || '', imagem: c.imagem || '', url: c.url || '', expira_em: c.expira_em || p.expira_em }); return; }
    if (c.erro === 'pedido_expirado' || c.erro === 'cobranca_encerrada') { setPag({ fase: 'expirado' }); guardar(chavePend, null); return; }
    setPag({ fase: c.erro === 'documento_invalido' ? 'pedir_doc' : 'erro', erro: L.mensagemErroPedido(c.erro, c) });
  }
  const copiarPix = async (codigo) => { try { await navigator.clipboard.writeText(codigo); setCopiado(true); setTimeout(() => setCopiado(false), 2500); } catch (e) { setCopiado(false); } };

  // ---------- estados da página ----------
  const casca = (filhos) => <div className={emPrevia ? 'lj lj-previa' : 'lj'} style={{ ...varsTema, minHeight: emPrevia ? '100%' : '100vh', background: FUNDO_PAGINA, color: TEXTO, fontFamily: FONTE }}><style>{CSS}</style>{filhos}</div>;
  if (estado === 'carregando') return casca(<div role="status" data-testid="loja-carregando" style={{ padding: 60, textAlign: 'center', color: MUDO, fontWeight: 600 }}>Abrindo a loja…</div>);
  if (estado === 'nao_encontrada') return casca(<main data-testid="loja-nao-encontrada" style={{ maxWidth: 420, margin: '0 auto', padding: '90px 24px', textAlign: 'center' }}><h1 style={{ fontSize: 22, margin: '0 0 8px' }}>Loja não encontrada</h1><p style={{ color: MUDO, lineHeight: 1.5, margin: 0 }}>Este endereço não existe ou a loja não está recebendo pedidos agora. Confira o link com quem enviou.</p></main>);
  if (estado === 'rede') return casca(<main data-testid="loja-erro-rede" style={{ maxWidth: 420, margin: '0 auto', padding: '90px 24px', textAlign: 'center' }}><h1 style={{ fontSize: 22, margin: '0 0 8px' }}>Sem conexão</h1><p style={{ color: MUDO, lineHeight: 1.5, margin: '0 0 18px' }}>Não consegui abrir a loja. Confira a internet e tente de novo.</p><button type="button" onClick={carregar} style={btnPrim({ width: 'auto' })}>Tentar de novo</button></main>);

  // ---------- pedido enviado ----------
  if (pedido) {
    const pix = pedido.pagamento === 'pix' && pedido.pix && pedido.pix.chave ? montarPayloadPix({ chave: pedido.pix.chave, nome: pedido.pix.nome || loja.nome, cidade: pedido.pix.cidade || 'BRASIL', valor: pedido.total / 100, txid: `PED${pedido.numero}` }) : '';
    const online = L.ehPagamentoOnline(pedido.pagamento); const pago = !!pag && pag.fase === 'pago';
    const zap = loja.whatsapp ? L.linkWhatsapp(loja.whatsapp, L.textoPedidoParaLoja(pedido, { loja: loja.nome, cliente: pedido.cliente, obs: pedido.obs, troco: pedido.troco })) : '';
    return casca(
      <main data-testid="loja-confirmacao" style={{ maxWidth: 520, margin: '0 auto', padding: '32px 18px 60px' }}>
        <div style={{ background: '#fff', border: `1px solid ${LINHA}`, borderRadius: 20, padding: 22, textAlign: 'center' }}>
          <div aria-hidden="true" style={{ width: 54, height: 54, borderRadius: 999, background: '#E1F5EE', color: OK, margin: '0 auto 10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icone d={ICONE.ok} size={28} /></div>
          <h1 data-testid="loja-pedido-numero" style={{ fontSize: 22, margin: '0 0 4px' }}>{online && !pago ? `Pedido nº ${pedido.numero} criado` : pago && online ? `Pagamento confirmado!` : `Pedido nº ${pedido.numero} enviado!`}</h1>
          <p style={{ margin: 0, color: MUDO, lineHeight: 1.5 }}>{pedido.tipo === 'entrega' ? 'A loja vai preparar e entregar no endereço informado.' : 'A loja vai separar o seu pedido para você retirar.'}</p>
          <div data-testid="loja-pedido-pagamento-status" style={{ display: 'inline-block', marginTop: 10, fontSize: 12.5, fontWeight: 800, color: pago ? OK : '#8A6B1F', background: pago ? '#E1F5EE' : '#FFF8E8', borderRadius: 999, padding: '4px 12px' }}>{pago ? `Pago — pedido nº ${pedido.numero}` : online ? 'Aguardando o pagamento' : `Pagamento pendente${pedido.tipo === 'entrega' ? '' : ' — pague na retirada'}`}</div>
          <div style={{ textAlign: 'left', marginTop: 16, borderTop: `1px solid ${LINHA}`, paddingTop: 12, fontSize: 14 }}>
            {pedido.itens.map((i) => <div key={i.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '3px 0' }}><span>{i.qtd}x {i.nome}</span><span>{L.brlCent(i.preco_centavos * i.qtd)}</span></div>)}
            {pedido.taxa_entrega > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', color: MUDO }}><span>Entrega</span><span>{L.brlCent(pedido.taxa_entrega)}</span></div>}
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0 0', fontWeight: 800, fontSize: 17 }}><span>Total</span><span data-testid="loja-pedido-total">{L.brlCent(pedido.total)}</span></div>
            <div style={{ color: MUDO, marginTop: 4 }}>Pagamento: {L.ROTULO_PAGAMENTO[pedido.pagamento]}{pedido.pagamento === 'dinheiro' && pedido.troco > 0 ? ` (troco para ${L.brlCent(pedido.troco)})` : ''}</div>
          </div>
        </div>
        {online && pag && !pago && pag.fase !== 'expirado' && (
          <div data-testid="loja-pagamento-online" style={{ background: '#fff', border: `1px solid ${LINHA}`, borderRadius: 20, padding: 18, marginTop: 14 }}>
            {(pag.fase === 'pedir_doc' || pag.fase === 'erro') && (
              <>
                <h2 style={{ fontSize: 16, margin: '0 0 4px' }}>{pedido.pagamento === 'cartao_online' ? 'Pagar com cartão' : 'Pagar com Pix'}</h2>
                {pag.erro && <div role="alert" data-testid="loja-pag-erro" style={{ color: ERRO, fontSize: 13, fontWeight: 600, margin: '6px 0' }}>{pag.erro}</div>}
                <label style={rotulo} htmlFor="lj-doc">CPF ou CNPJ de quem vai pagar</label>
                <input id="lj-doc" data-testid="loja-documento-pag" inputMode="numeric" autoComplete="off" value={L.formatarDocumento(documento)} onChange={(e) => setDocumento(e.target.value.replace(/\D/g, '').slice(0, 14))} style={campo} placeholder="000.000.000-00" />
                <button type="button" data-testid="loja-pag-continuar" onClick={() => { if (!L.documentoValido(documento)) { setPag({ ...pag, fase: 'pedir_doc', erro: L.mensagemErroPedido('documento_invalido') }); return; } iniciarCobranca(pedido); }} style={btnPrim({ marginTop: 12 })}>{pag.fase === 'erro' ? 'Tentar de novo' : 'Continuar para o pagamento'}</button>
              </>
            )}
            {pag.fase === 'cobrando' && <div role="status" data-testid="loja-pag-gerando" style={{ textAlign: 'center', color: MUDO, fontWeight: 600, padding: '10px 0' }}>Gerando o pagamento…</div>}
            {pag.fase === 'aguardando' && pag.forma === 'pix' && (
              <>
                <h2 style={{ fontSize: 16, margin: '0 0 4px' }}>Pague com Pix</h2>
                <p style={{ margin: '0 0 10px', fontSize: 13.5, color: MUDO, lineHeight: 1.45 }}>Abra o app do seu banco e escolha Pix → ler QR Code ou Pix copia e cola. O valor ({L.brlCent(pedido.total)}) já vai preenchido. Esta tela atualiza sozinha quando o pagamento for confirmado.</p>
                {pag.imagem && <div style={{ textAlign: 'center', marginBottom: 10 }}><img data-testid="loja-pag-qr" alt="QR Code do Pix" src={`data:image/png;base64,${pag.imagem}`} style={{ width: 200, height: 200, maxWidth: '100%', border: `1px solid ${LINHA}`, borderRadius: 12 }} /></div>}
                <textarea readOnly aria-label="Código Pix copia e cola" data-testid="loja-pag-codigo" value={pag.payload} rows={4} onFocus={(e) => e.target.select()} style={{ ...campo, fontSize: 12.5, fontFamily: 'ui-monospace, monospace', resize: 'none' }} />
                <button type="button" data-testid="loja-pag-copiar" onClick={() => copiarPix(pag.payload)} style={btnPrim({ marginTop: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 })}><Icone d={ICONE.copiar} size={18} />{copiado ? 'Código copiado!' : 'Copiar código Pix'}</button>
                <div data-testid="loja-pag-aguardando" role="status" style={{ marginTop: 12, textAlign: 'center', fontSize: 13, color: MUDO, fontWeight: 600 }}>Aguardando a confirmação do pagamento…{pag.expira_em ? ` Reservamos seus itens até ${new Date(pedido.expira_em || pag.expira_em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.` : ''}</div>
              </>
            )}
            {pag.fase === 'aguardando' && pag.forma === 'cartao' && (
              <>
                <h2 style={{ fontSize: 16, margin: '0 0 4px' }}>Pague com cartão de crédito</h2>
                <p style={{ margin: '0 0 10px', fontSize: 13.5, color: MUDO, lineHeight: 1.45 }}>Você vai para a página segura do banco/provedor para digitar os dados do cartão (nós não vemos nem guardamos o cartão). Depois volte aqui: a confirmação aparece sozinha.</p>
                <a data-testid="loja-pag-cartao-link" href={pag.url} target="_blank" rel="noopener noreferrer" style={{ ...btnPrim({ display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }) }}>Pagar com cartão</a>
                <div data-testid="loja-pag-aguardando" role="status" style={{ marginTop: 12, textAlign: 'center', fontSize: 13, color: MUDO, fontWeight: 600 }}>Aguardando a confirmação do pagamento…</div>
              </>
            )}
          </div>
        )}
        {online && pag && pag.fase === 'expirado' && <div data-testid="loja-pag-expirado" role="alert" style={{ background: '#FDECEC', color: ERRO, borderRadius: 16, padding: 16, marginTop: 14, fontWeight: 700, lineHeight: 1.45 }}>O tempo para pagar acabou e o pedido foi cancelado. Volte para a loja e faça o pedido de novo.</div>}
        {pix && (
          <div data-testid="loja-pix" style={{ background: '#fff', border: `1px solid ${LINHA}`, borderRadius: 20, padding: 18, marginTop: 14 }}>
            <h2 style={{ fontSize: 16, margin: '0 0 4px' }}>Pague com Pix</h2>
            <p style={{ margin: '0 0 10px', fontSize: 13.5, color: MUDO, lineHeight: 1.45 }}>Abra o app do seu banco, escolha Pix → ler QR Code e aponte para o código abaixo (ou use o copia e cola). O valor ({L.brlCent(pedido.total)}) já vai preenchido. Seu pedido já foi enviado para a loja.</p>
            <QrPix texto={pix} testid="loja-pix-qr" />
            <textarea readOnly aria-label="Código Pix copia e cola" data-testid="loja-pix-codigo" value={pix} rows={4} onFocus={(e) => e.target.select()} style={{ ...campo, fontSize: 12.5, fontFamily: 'ui-monospace, monospace', resize: 'none' }} />
            <button type="button" data-testid="loja-pix-copiar" onClick={() => copiarPix(pix)} style={btnPrim({ marginTop: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 })}><Icone d={ICONE.copiar} size={18} />{copiado ? 'Código copiado!' : 'Copiar código Pix'}</button>
            {loja.whatsapp && <a data-testid="loja-pix-paguei" href={L.linkWhatsapp(loja.whatsapp, L.textoPagamentoFeito(pedido, { loja: loja.nome, cliente: pedido.cliente }))} target="_blank" rel="noopener noreferrer" style={{ ...btnSec({ marginTop: 10 }), display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, textDecoration: 'none', color: TEXTO }}><Icone d={ICONE.ok} size={18} />Já paguei, avisar a loja</a>}
          </div>
        )}
        {pedido.pagamento === 'pix' && !pix && <div style={{ marginTop: 14, fontSize: 13.5, color: MUDO, lineHeight: 1.5 }}>A loja vai te passar a chave Pix pelo WhatsApp.</div>}
        {zap && <a data-testid="loja-avisar-zap" href={zap} target="_blank" rel="noopener noreferrer" style={{ ...btnPrim({ marginTop: 14, background: '#1FA855', color: '#fff' }), display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, textDecoration: 'none' }}><Icone d={ICONE.zap} size={18} />Avisar a loja no WhatsApp</a>}
        <button type="button" data-testid="loja-novo-pedido" onClick={() => { setPedido(null); setPag(null); if (!online || pago || (pag && pag.fase === 'expirado')) guardar(chavePend, null); }} style={btnSec({ marginTop: 10 })}>Voltar para a loja</button>
      </main>
    );
  }

  // ---------- loja ----------
  const nItens = resumo.qtdItens;
  const produtoAtual = !emPrevia && pAberto ? (produtos.find((x) => x.id === pAberto) || null) : null;
  const pg = tema.pagina; const corCab = L.coresFaixa(pg.cabecalho, tema.cor_principal); const corRod = L.coresFaixa(pg.rodape, tema.cor_principal);
  const faixaFundo = pg.faixa_cor || ''; 
  const blocoGrupos = (<>
        {grupos.map((g) => (
          <section key={g.categoria} data-testid={`loja-secao-${g.categoria}`} style={{ marginBottom: 26 }} aria-label={g.categoria}>
            <h2 style={{ fontSize: 16, fontWeight: 800, margin: '0 0 10px' }}>{g.categoria} <span style={{ fontSize: 12.5, fontWeight: 600, color: MUDO }}>({g.itens.length})</span></h2>
            <div className={tema.estilo_produtos === 'lista' ? 'lj-lista' : tema.estilo_produtos === 'grande' ? 'lj-grande' : 'lj-grade'}>{g.itens.map((p) => <Cartao key={p.id} estilo={tema.estilo_produtos} cards={tema.pagina.cards} produto={p} qtd={carrinho[p.id] || 0} foto={fotos[p.id]} onAbrir={() => (emPrevia ? null : abrirProduto(p.id))} onVisivel={pedirFoto} onMais={() => mudar(p, 1)} onMenos={() => mudar(p, -1)} />)}</div>
          </section>
        ))}
  </>);
  return casca(
    <>
      {!!tema.texto_cabecalho && <div data-testid="loja-aviso-topo" style={{ background: faixaFundo || COR, color: faixaFundo ? L.corDoTextoSobre(faixaFundo) : TXT_COR, textAlign: 'center', fontSize: 13, fontWeight: 700, padding: '8px 14px', overflowWrap: 'anywhere' }}>{tema.texto_cabecalho}</div>}
      {!produtoAtual && loja.tema && loja.tema.tem_capa && (
        <div data-testid="loja-capa" style={{ maxWidth: 1000, margin: '0 auto' }}>
          {midia.capa ? <img src={midia.capa} alt="" style={{ width: '100%', height: tema.layout === 'compacto' ? 110 : 170, objectFit: 'cover', display: 'block', borderRadius: '0 0 18px 18px' }} /> : <div aria-hidden="true" style={{ width: '100%', height: tema.layout === 'compacto' ? 110 : 170, background: COR_SUAVE, borderRadius: '0 0 18px 18px' }} />}
        </div>
      )}
      <header className="lj-vidro-topo" data-layout={tema.layout} data-estilo={pg.cabecalho} style={{ position: 'sticky', top: 0, zIndex: 20, ...(corCab.fundo ? { background: corCab.fundo, color: corCab.texto, WebkitBackdropFilter: 'none', backdropFilter: 'none' } : null) }}>
        {(() => {
          const compacto = tema.layout === 'compacto'; const central = tema.layout === 'centralizado'; const tam = compacto ? 36 : central ? 64 : 44;
          const identidade = (
            <>
              {loja.logo && <img data-testid="loja-logo" src={loja.logo} alt={`Logotipo de ${loja.nome}`} style={{ width: tam, height: tam, borderRadius: 12, objectFit: 'cover', flexShrink: 0, border: `1px solid ${LINHA}` }} />}
              <div style={{ flex: central ? 'none' : 1, minWidth: 0 }}>
                <h1 data-testid="loja-nome" style={{ margin: 0, fontSize: compacto ? 16 : central ? 21 : 19, fontWeight: 800, letterSpacing: '-0.01em', overflowWrap: 'anywhere' }}>{loja.nome}</h1>
                {!compacto && loja.descricao && <div style={{ fontSize: 12.5, color: corCab.fundo ? corCab.texto : MUDO, opacity: corCab.fundo ? 0.85 : 1, marginTop: 1, overflowWrap: 'anywhere' }}>{loja.descricao}</div>}
              </div>
            </>
          );
          const botoes = (
            <>
              <button type="button" data-testid="loja-info-abrir" onClick={() => setPainel('info')} style={{ border: `1px solid ${LINHA}`, background: '#fff', borderRadius: 12, padding: '9px 12px', fontSize: 13, fontWeight: 700, color: TEXTO, cursor: 'pointer' }}>Informações</button>
              <button type="button" data-testid="loja-carrinho-abrir" aria-label={`Abrir carrinho, ${nItens} ${nItens === 1 ? 'item' : 'itens'}`} onClick={() => setPainel('carrinho')} style={{ position: 'relative', border: 'none', background: COR_BTN, color: TXT_BTN, borderRadius: 12, width: 46, height: 42, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Icone d={ICONE.carrinho} />{nItens > 0 && <span data-testid="loja-carrinho-contador" style={{ position: 'absolute', top: -6, right: -6, background: '#fff', color: COR_ESCURA, border: `2px solid ${COR_BTN}`, borderRadius: 999, minWidth: 22, height: 22, fontSize: 12, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 4px' }}>{nItens}</span>}
              </button>
            </>
          );
          return (
            <div style={{ maxWidth: 1000, margin: '0 auto', padding: '12px 16px 6px', display: 'flex', alignItems: 'center', gap: 10, ...(central ? { flexDirection: 'column', textAlign: 'center' } : {}) }}>
              {central ? <><div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, width: '100%' }}>{identidade}</div><div style={{ display: 'flex', gap: 10 }}>{botoes}</div></> : <>{identidade}{botoes}</>}
            </div>
          );
        })()}
        {!produtoAtual && <div style={{ maxWidth: 1000, margin: '0 auto', padding: '4px 16px 8px', position: 'relative' }}>
          <span style={{ position: 'absolute', left: 28, top: 17, color: MUDO, pointerEvents: 'none' }}><Icone d={ICONE.busca} size={18} /></span>
          <input type="search" data-testid="loja-busca" aria-label="Buscar produto" placeholder="Buscar produto" value={busca} onChange={(e) => setBusca(e.target.value)} style={{ ...campo, paddingLeft: 42, background: FUNDO }} />
        </div>}
        {!produtoAtual && categorias.length > 1 && (
          <nav aria-label="Categorias" className="lj-chips" style={{ maxWidth: 1000, margin: '0 auto' }}>
            <button type="button" data-testid="loja-cat-todas" aria-pressed={!categoria} style={chip(!categoria)} onClick={() => setCategoria('')}>Todos</button>
            {categorias.map((c) => <button key={c} type="button" data-testid={`loja-cat-${c}`} aria-pressed={categoria === c} style={chip(categoria === c)} onClick={() => setCategoria(c)}>{c}</button>)}
          </nav>
        )}
      </header>

      <main style={{ maxWidth: 1000, margin: '0 auto', padding: '16px 16px 120px' }}>
        {produtoAtual && <PaginaProduto produto={produtoAtual} loja={loja} foto={fotos[produtoAtual.id]} qtdNoCarrinho={carrinho[produtoAtual.id] || 0} qtd={qtdProduto} setQtd={setQtdProduto} adicionado={adicionado} onAdicionar={() => { mudar(produtoAtual, qtdProduto); setAdicionado(true); setQtdProduto(1); }} onVoltar={fecharProduto} onVerCarrinho={() => setPainel('carrinho')} linkCopiado={linkCopiado} onCopiar={async () => { try { await navigator.clipboard.writeText(`${window.location.origin}${window.location.pathname}?p=${encodeURIComponent(produtoAtual.id)}`); setLinkCopiado(true); setTimeout(() => setLinkCopiado(false), 2500); } catch (e) { setLinkCopiado(false); } }} />}
        {!produtoAtual && (<>
        {midia.banners.length > 0 && (
          <div data-testid="loja-banners" className="lj-banners" aria-label="Promoções">
            {midia.banners.map((b, k) => (
              <figure key={k} data-testid={`loja-banner-${k}`}>
                <img src={b.imagem} alt={b.titulo || 'Promoção'} />
                {(b.titulo || b.texto) && <figcaption>{b.titulo && <div style={{ fontWeight: 800, fontSize: 15, overflowWrap: 'anywhere' }}>{b.titulo}</div>}{b.texto && <div style={{ fontSize: 12.5, opacity: 0.95, overflowWrap: 'anywhere' }}>{b.texto}</div>}</figcaption>}
              </figure>
            ))}
          </div>
        )}
        {!produtos.length && <div data-testid="loja-vazia" style={{ textAlign: 'center', color: MUDO, padding: '60px 10px' }}>Esta loja ainda não tem produtos à venda.</div>}
        {!!produtos.length && !grupos.length && <div data-testid="loja-sem-resultado" style={{ textAlign: 'center', color: MUDO, padding: '50px 10px' }}>Nenhum produto encontrado para "{busca}".</div>}
        {secoesIds.length > 0 && secoesIds.map((id) => {
          const titulo = (txt) => <h2 style={{ fontSize: 18, fontWeight: 800, margin: '0 0 10px' }}>{txt}</h2>;
          if (id === 'categorias') return (
            <section key={id} data-testid="loja-sec-categorias" style={{ marginBottom: 26 }} aria-label={L.SECOES.categorias}>{titulo(L.SECOES.categorias)}
              <div className="lj-categorias">{categorias.map((c) => (
                <button key={c} type="button" data-testid={`loja-sec-cat-${c}`} onClick={() => { setCategoria(c); try { window.scrollTo({ top: 0 }); } catch (e) { /* sem rolagem */ } }} style={{ border: `1px solid ${LINHA}`, background: '#fff', borderRadius: tema.pagina.cards.cantos === 'retos' ? 0 : 14, padding: '14px 12px', textAlign: 'left', cursor: 'pointer', color: TEXTO }}>
                  <div style={{ fontWeight: 800, fontSize: 14.5, overflowWrap: 'anywhere' }}>{c}</div><div style={{ fontSize: 12, color: MUDO, marginTop: 2 }}>{(grupos.find((g) => g.categoria === c) || { itens: [] }).itens.length || produtos.filter((x) => x.categoria === c).length} itens</div>
                </button>))}</div>
            </section>);
          if (id === 'vantagens') return (
            <section key={id} data-testid="loja-sec-vantagens" style={{ marginBottom: 26 }} aria-label={L.SECOES.vantagens}>{titulo(L.SECOES.vantagens)}
              <div className="lj-vantagens">{L.vantagensDaLoja(tema.pagina).map((v, i) => (
                <div key={i} data-testid={`loja-vantagem-${i}`} style={{ background: COR_SUAVE, borderRadius: tema.pagina.cards.cantos === 'retos' ? 0 : 14, padding: '12px 14px' }}>
                  <div style={{ fontWeight: 800, fontSize: 14, color: COR_ESCURA, overflowWrap: 'anywhere' }}>{v.titulo}</div>{v.texto && <div style={{ fontSize: 12.5, color: MUDO, marginTop: 2, overflowWrap: 'anywhere' }}>{v.texto}</div>}
                </div>))}</div>
            </section>);
          if (id === 'novidades' || id === 'mais_vendidos') return (
            <section key={id} data-testid={`loja-sec-${id}`} style={{ marginBottom: 26 }} aria-label={L.SECOES[id]}>{titulo(L.SECOES[id])}
              <div className="lj-carrossel">{dadosSecoes[id].map((p) => <Cartao key={p.id} dest estilo="grade" cards={tema.pagina.cards} produto={p} qtd={carrinho[p.id] || 0} foto={fotos[p.id]} onAbrir={() => (emPrevia ? null : abrirProduto(p.id))} onVisivel={pedirFoto} onMais={() => mudar(p, 1)} onMenos={() => mudar(p, -1)} />)}</div>
            </section>);
          return (<div key={id} data-testid="loja-sec-produtos">{blocoGrupos}</div>);
        })}
        {secoesIds.length === 0 && (<>{blocoGrupos}</>)}
        {(tema.texto_rodape || loja.horario || loja.endereco_loja || loja.instagram) && (
          <footer data-testid="loja-rodape" data-estilo={pg.rodape} style={{ marginTop: 10, paddingTop: 16, borderTop: `1px solid ${LINHA}`, fontSize: 13.5, lineHeight: 1.55, color: MUDO, textAlign: tema.layout === 'centralizado' ? 'center' : 'left', ...(corRod.fundo ? { background: corRod.fundo, color: corRod.texto, borderTop: 'none', borderRadius: 16, padding: 16 } : null) }}>
            {tema.texto_rodape && <div data-testid="loja-rodape-texto" style={{ color: corRod.fundo ? corRod.texto : TEXTO, fontWeight: 600, overflowWrap: 'anywhere' }}>{tema.texto_rodape}</div>}
            {loja.endereco_loja && <div data-testid="loja-rodape-endereco" style={{ overflowWrap: 'anywhere' }}>{loja.endereco_loja}</div>}
            {loja.horario && <div data-testid="loja-rodape-horario" style={{ overflowWrap: 'anywhere' }}>Horário: {loja.horario}</div>}
            {loja.instagram && <a data-testid="loja-rodape-instagram" href={`https://instagram.com/${encodeURIComponent(loja.instagram)}`} target="_blank" rel="noopener noreferrer" style={{ color: corRod.fundo ? corRod.texto : COR_ESCURA, fontWeight: 700, textDecoration: corRod.fundo ? 'underline' : 'none' }}>Instagram @{loja.instagram}</a>}
          </footer>
        )}
        </>)}
      </main>

      {nItens > 0 && !painel && (
        <div style={{ position: 'fixed', left: 0, right: 0, bottom: 0, padding: '10px 16px calc(10px + env(safe-area-inset-bottom, 0px))', zIndex: 25, pointerEvents: 'none' }}>
          <button type="button" className="lj-vidro-botao" data-testid="loja-ver-carrinho" onClick={() => setPainel('carrinho')} style={{ ...btnPrim({ maxWidth: 520, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', pointerEvents: 'auto' }) }}><span>Ver carrinho ({nItens})</span><span data-testid="loja-ver-carrinho-total">{L.brlCent(resumo.subtotal)}</span></button>
        </div>
      )}

      {painel && (
        <div role="dialog" aria-modal="true" aria-label={painel === 'info' ? 'Informações da loja' : painel === 'finalizar' ? 'Finalizar pedido' : 'Carrinho'} style={{ position: 'fixed', inset: 0, zIndex: 40, display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }} className="lj-vidro-fundo" onClick={(e) => { if (e.target === e.currentTarget) setPainel(null); }}>
          <div className="lj-vidro-painel" style={{ width: '100%', maxWidth: 560, maxHeight: '92vh', overflowY: 'auto', borderRadius: '22px 22px 0 0', padding: '18px 18px calc(22px + env(safe-area-inset-bottom, 0px))', animation: 'lj-sobe .22s ease-out' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <h2 style={{ margin: 0, fontSize: 19 }}>{painel === 'info' ? 'Informações da loja' : painel === 'finalizar' ? 'Finalizar pedido' : 'Seu carrinho'}</h2>
              <button type="button" data-testid="loja-fechar-painel" aria-label="Fechar" onClick={() => setPainel(null)} className="lj-vidro-redondo" style={{ border: 'none', background: FUNDO, borderRadius: 999, width: 38, height: 38, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icone d={ICONE.fechar} size={18} /></button>
            </div>

            {painel === 'info' && (
              <div style={{ fontSize: 14.5, lineHeight: 1.55 }}>
                {loja.descricao && <p style={{ margin: '4px 0 12px', color: MUDO }}>{loja.descricao}</p>}
                <h3 style={{ fontSize: 13, color: MUDO, margin: '12px 0 4px' }}>Como receber</h3>
                <div>{[loja.retirada && 'Retirar na loja', loja.entrega && `Entrega${loja.taxa_entrega > 0 ? ` (taxa ${L.brlCent(loja.taxa_entrega)})` : ' (sem taxa)'}`].filter(Boolean).join(' • ')}</div>
                {loja.entrega && loja.area_entrega && <div style={{ color: MUDO }}>{loja.area_entrega}</div>}
                {(loja.endereco_loja || loja.horario) && <><h3 style={{ fontSize: 13, color: MUDO, margin: '12px 0 4px' }}>Endereço e horário</h3>{loja.endereco_loja && <div data-testid="loja-info-endereco" style={{ overflowWrap: 'anywhere' }}>{loja.endereco_loja}</div>}{loja.horario && <div data-testid="loja-info-horario" style={{ color: MUDO, overflowWrap: 'anywhere' }}>Horário: {loja.horario}</div>}</>}
                {loja.pedido_minimo > 0 && <div style={{ color: MUDO }}>Pedido mínimo: {L.brlCent(loja.pedido_minimo)}</div>}
                <h3 style={{ fontSize: 13, color: MUDO, margin: '12px 0 4px' }}>Formas de pagamento</h3>
                <div>{loja.pagamentos.map((p) => L.ROTULO_PAGAMENTO[p]).join(' • ')}</div>
                {loja.instagram && <><h3 style={{ fontSize: 13, color: MUDO, margin: '12px 0 4px' }}>Instagram</h3><a href={`https://instagram.com/${encodeURIComponent(loja.instagram)}`} target="_blank" rel="noopener noreferrer" style={{ color: COR_ESCURA, fontWeight: 700 }}>@{loja.instagram}</a></>}
                {loja.whatsapp && <><h3 style={{ fontSize: 13, color: MUDO, margin: '12px 0 4px' }}>Atendimento</h3><a href={L.linkWhatsapp(loja.whatsapp, `Olá! Vim pela loja ${loja.nome}.`)} target="_blank" rel="noopener noreferrer" style={{ color: OK, fontWeight: 700 }}>Falar no WhatsApp</a></>}
              </div>
            )}

            {painel === 'carrinho' && (
              <div>
                {!resumo.linhas.length ? <p data-testid="loja-carrinho-vazio" style={{ color: MUDO, padding: '26px 0', textAlign: 'center' }}>Seu carrinho está vazio.</p> : (
                  <>
                    {resumo.linhas.map((l) => (
                      <div key={l.id} data-testid={`loja-linha-${l.id}`} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '10px 0', borderBottom: `1px solid ${LINHA}` }}>
                        <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontWeight: 700, fontSize: 14.5, overflowWrap: 'anywhere' }}>{l.produto.nome}</div><div style={{ fontSize: 13, color: MUDO }}>{L.brlCent(l.preco)} cada</div></div>
                        <div style={{ width: 118 }}><Passo produto={l.produto} qtd={l.qtd} onMais={() => mudar(l.produto, 1)} onMenos={() => mudar(l.produto, -1)} /></div>
                        <div style={{ width: 78, textAlign: 'right', fontWeight: 800, fontSize: 14 }}>{L.brlCent(l.total)}</div>
                      </div>
                    ))}
                    {resumo.avisos.filter((a) => a.motivo === 'estoque').map((a) => <div key={a.id} role="alert" style={{ color: ERRO, fontSize: 13, fontWeight: 600, marginTop: 8 }}>"{a.produto}": só temos {a.disponivel} em estoque.</div>)}
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 18, padding: '14px 0 4px' }}><span>Subtotal</span><span data-testid="loja-subtotal">{L.brlCent(resumo.subtotal)}</span></div>
                    {resumo.avisos.some((a) => a.motivo === 'minimo') && <div role="alert" data-testid="loja-aviso-minimo" style={{ color: ERRO, fontSize: 13, fontWeight: 600 }}>Pedido mínimo: {L.brlCent(loja.pedido_minimo)} (faltam {L.brlCent(resumo.avisos.find((a) => a.motivo === 'minimo').falta)}).</div>}
                    <button type="button" data-testid="loja-continuar" disabled={temAviso || resumo.avisos.some((a) => a.motivo === 'minimo')} onClick={() => { setErro(''); setPainel('finalizar'); }} style={btnPrim({ marginTop: 12, opacity: temAviso || resumo.avisos.some((a) => a.motivo === 'minimo') ? 0.5 : 1 })}>Continuar</button>
                  </>
                )}
              </div>
            )}

            {painel === 'finalizar' && (
              <form onSubmit={finalizar} data-testid="loja-form" noValidate>
                <label style={rotulo} htmlFor="lj-nome">Seu nome</label>
                <input id="lj-nome" data-testid="loja-nome-cliente" autoComplete="name" maxLength={80} value={form.nome} onChange={(e) => setF('nome', e.target.value)} style={campo} placeholder="Como podemos te chamar?" />
                <label style={rotulo} htmlFor="lj-tel">Seu WhatsApp (com DDD)</label>
                <input id="lj-tel" data-testid="loja-telefone" type="tel" inputMode="tel" autoComplete="tel" maxLength={20} value={form.telefone} onChange={(e) => setF('telefone', e.target.value)} style={campo} placeholder="21 99999-9999" />

                <div style={rotulo}>Como você quer receber?</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {loja.retirada && <button type="button" data-testid="loja-tipo-retirada" aria-pressed={tipoEfetivo === 'retirada'} onClick={() => setF('tipo', 'retirada')} style={{ ...chip(tipoEfetivo === 'retirada'), flex: 1, padding: '12px 8px', borderRadius: 12 }}>Retirar na loja</button>}
                  {loja.entrega && <button type="button" data-testid="loja-tipo-entrega" aria-pressed={tipoEfetivo === 'entrega'} onClick={() => setF('tipo', 'entrega')} style={{ ...chip(tipoEfetivo === 'entrega'), flex: 1, padding: '12px 8px', borderRadius: 12 }}>Receber em casa</button>}
                </div>
                {tipoEfetivo === 'retirada' && (loja.endereco_loja || loja.horario) && (
                  <div data-testid="loja-retirada-info" style={{ marginTop: 10, background: COR_SUAVE, borderRadius: 12, padding: '10px 12px', fontSize: 13.5, lineHeight: 1.5 }}>
                    <div style={{ fontWeight: 800, marginBottom: 2 }}>Retire aqui</div>
                    {loja.endereco_loja && <div style={{ overflowWrap: 'anywhere' }}>{loja.endereco_loja}</div>}
                    {loja.horario && <div style={{ color: MUDO, overflowWrap: 'anywhere' }}>Horário: {loja.horario}</div>}
                  </div>
                )}
                {tipoEfetivo === 'entrega' && (
                  <div data-testid="loja-endereco">
                    {loja.area_entrega && <div style={{ fontSize: 12.5, color: MUDO, marginTop: 8 }}>{loja.area_entrega}</div>}
                    <label style={rotulo} htmlFor="lj-rua">Rua</label>
                    <input id="lj-rua" data-testid="loja-end-rua" autoComplete="address-line1" maxLength={120} value={form.endereco.rua} onChange={(e) => setEnd('rua', e.target.value)} style={campo} />
                    <div style={{ display: 'flex', gap: 10 }}>
                      <div style={{ flex: '0 0 90px' }}><label style={rotulo} htmlFor="lj-num">Número</label><input id="lj-num" data-testid="loja-end-numero" maxLength={20} value={form.endereco.numero} onChange={(e) => setEnd('numero', e.target.value)} style={campo} /></div>
                      <div style={{ flex: 1, minWidth: 0 }}><label style={rotulo} htmlFor="lj-bairro">Bairro</label><input id="lj-bairro" data-testid="loja-end-bairro" maxLength={80} value={form.endereco.bairro} onChange={(e) => setEnd('bairro', e.target.value)} style={campo} /></div>
                    </div>
                    <label style={rotulo} htmlFor="lj-cidade">Cidade</label>
                    <input id="lj-cidade" data-testid="loja-end-cidade" maxLength={80} value={form.endereco.cidade} onChange={(e) => setEnd('cidade', e.target.value)} style={campo} />
                    <label style={rotulo} htmlFor="lj-comp">Complemento (opcional)</label>
                    <input id="lj-comp" maxLength={80} value={form.endereco.complemento} onChange={(e) => setEnd('complemento', e.target.value)} style={campo} />
                    <label style={rotulo} htmlFor="lj-ref">Ponto de referência (opcional)</label>
                    <input id="lj-ref" maxLength={100} value={form.endereco.referencia} onChange={(e) => setEnd('referencia', e.target.value)} style={campo} />
                  </div>
                )}

                <div style={rotulo}>Forma de pagamento</div>
                <div role="radiogroup" aria-label="Forma de pagamento" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {[['Pagar agora, pelo celular', loja.pagamentos.filter(L.ehPagamentoOnline)], [tipoEfetivo === 'entrega' ? 'Pagar na entrega' : 'Pagar na retirada', loja.pagamentos.filter((p) => !L.ehPagamentoOnline(p))]].filter(([, l]) => l.length).map(([titulo, lista]) => (
                    <React.Fragment key={titulo}>
                      {loja.pagamentos.some(L.ehPagamentoOnline) && <div data-testid={`loja-pag-grupo-${titulo === 'Pagar agora, pelo celular' ? 'agora' : 'loja'}`} style={{ fontSize: 12, fontWeight: 800, color: MUDO, textTransform: 'uppercase', letterSpacing: '.04em', marginTop: 4 }}>{titulo}</div>}
                      {lista.map((p) => (
                        <button key={p} type="button" role="radio" aria-checked={pagamentoEfetivo === p} data-testid={`loja-pag-${p}`} onClick={() => setF('pagamento', p)} style={{ ...btnSec({ textAlign: 'left', padding: '13px 14px', borderRadius: 12, borderColor: pagamentoEfetivo === p ? COR : LINHA, background: pagamentoEfetivo === p ? COR_SUAVE : '#fff', fontWeight: pagamentoEfetivo === p ? 800 : 600 }) }}>{L.ROTULO_PAGAMENTO[p]}</button>
                      ))}
                    </React.Fragment>
                  ))}
                </div>
                {L.ehPagamentoOnline(pagamentoEfetivo) && (<><label style={rotulo} htmlFor="lj-doc-fin">CPF ou CNPJ de quem vai pagar</label><input id="lj-doc-fin" data-testid="loja-documento" inputMode="numeric" autoComplete="off" value={L.formatarDocumento(documento)} onChange={(e) => setDocumento(e.target.value.replace(/\D/g, '').slice(0, 14))} style={campo} placeholder="000.000.000-00" /><div style={{ fontSize: 12.5, color: MUDO, marginTop: 6, lineHeight: 1.45 }}>Exigido pelo banco para gerar o pagamento. Não fica guardado na loja. Seus itens ficam reservados por 30 minutos até o pagamento.</div></>)}
                {pagamentoEfetivo === 'dinheiro' && (<><label style={rotulo} htmlFor="lj-troco">Precisa de troco? Para quanto (opcional)</label><input id="lj-troco" data-testid="loja-troco" inputMode="decimal" value={form.troco} onChange={(e) => setF('troco', e.target.value)} style={campo} placeholder="Ex.: 100,00" /></>)}
                {pagamentoEfetivo === 'pix' && <div style={{ fontSize: 12.5, color: MUDO, marginTop: 8 }}>Você envia o pedido e, na tela seguinte, aparece o QR Code do Pix da loja para pagar.</div>}

                <label style={rotulo} htmlFor="lj-obs">Observações (opcional)</label>
                <textarea id="lj-obs" data-testid="loja-obs" rows={2} maxLength={300} value={form.obs} onChange={(e) => setF('obs', e.target.value)} style={{ ...campo, resize: 'vertical' }} placeholder="Ex.: sem cebola, deixar na portaria…" />

                <div style={{ borderTop: `1px solid ${LINHA}`, marginTop: 16, paddingTop: 12, fontSize: 14.5 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>Subtotal</span><span>{L.brlCent(resumo.subtotal)}</span></div>
                  {tipoEfetivo === 'entrega' && <div style={{ display: 'flex', justifyContent: 'space-between', color: MUDO }}><span>Entrega</span><span>{L.brlCent(resumo.taxa)}</span></div>}
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 19, marginTop: 4 }}><span>Total</span><span data-testid="loja-total">{L.brlCent(resumo.total)}</span></div>
                </div>
                {erro && <div role="alert" data-testid="loja-erro" style={{ background: '#FAECE7', color: ERRO, borderRadius: 12, padding: '10px 12px', marginTop: 12, fontSize: 13.5, fontWeight: 600, lineHeight: 1.45 }}>{erro}</div>}
                <button type="submit" data-testid="loja-enviar" disabled={enviando} style={btnPrim({ marginTop: 14, opacity: enviando ? 0.6 : 1 })}>{enviando ? 'Enviando…' : L.ehPagamentoOnline(pagamentoEfetivo) ? 'Ir para o pagamento' : 'Enviar pedido'}</button>
                <button type="button" onClick={() => setPainel('carrinho')} style={btnSec({ marginTop: 8 })}>Voltar ao carrinho</button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
