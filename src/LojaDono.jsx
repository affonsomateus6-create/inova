// =====================================================================================================================
// LOJA ONLINE — TELA DO DONO (aba "Loja"): link para enviar aos clientes (WhatsApp ou onde quiser), configuração da loja
// (nome, endereço do link, formas de pagamento, retirar/entregar, taxa, pedido mínimo) e os PEDIDOS recebidos, separados por situação.
// As regras ficam em lojaLogica.js e a conversa com o banco em lojaService.js. Os componentes comuns do app chegam por usarKitLoja().
// O estoque só baixa quando o pagamento é confirmado (pelo dono, ou pelo provedor de pagamento): o app do dono aplica cada baixa/devolução uma única vez (loja_estoque_confirmar).
// =====================================================================================================================
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import * as L from './lojaLogica.js';
import * as S from './lojaService.js';
import { urlDoApp } from './supabase';
import { qrParaSvg } from './qrcode.js';
import LojaPublica from './LojaPublica.jsx';
import * as Avisos from './avisosLoja.js';

// Endereço público do site para montar o link da loja. Só vale um endereço https real (no app instalado a origem é https://localhost ou capacitor://, que o cliente não consegue abrir).
const origemPublica = () => { let o = ''; try { o = String(urlDoApp() || ''); } catch (e) { o = ''; } return /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o) && !/^https:\/\/(localhost|127\.|0\.0\.0\.0)/i.test(o) ? o : L.ORIGEM_PADRAO; };

// Reduz a foto escolhida para um logotipo pequeno (JPEG até ~160 px, <= 60.000 caracteres) — é o que o banco aceita.
function reduzirLogo(arquivo) {
  return new Promise((resolve) => {
    try {
      const url = URL.createObjectURL(arquivo); const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        for (const tam of [200, 160, 120, 96]) {
          const c = document.createElement('canvas'); c.width = c.height = tam; const x = c.getContext('2d');
          x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, tam, tam);
          const esc = Math.max(tam / img.width, tam / img.height); const w = img.width * esc, h = img.height * esc; x.drawImage(img, (tam - w) / 2, (tam - h) / 2, w, h);
          for (const q of [0.85, 0.7, 0.55]) { const d = c.toDataURL('image/jpeg', q); if (L.logoValido(d)) { resolve(d); return; } }
        }
        resolve('');
      };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(''); };
      img.src = url;
    } catch (e) { resolve(''); }
  });
}
// Reduz uma imagem para capa/banner: corta no formato pedido e baixa a qualidade até caber no limite do banco.
function reduzirImagemLarga(arquivo, largura, altura, max) {
  return new Promise((resolve) => {
    try {
      const url = URL.createObjectURL(arquivo); const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        for (const f of [1, 0.8, 0.65, 0.5]) {
          const w = Math.round(largura * f), h = Math.round(altura * f); const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
          x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, w, h);
          const esc = Math.max(w / img.width, h / img.height); const iw = img.width * esc, ih = img.height * esc; x.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih);
          for (const q of [0.82, 0.68, 0.55, 0.42]) { const d = c.toDataURL('image/jpeg', q); if (d.length <= max && /^data:image\/jpeg;base64,/.test(d)) { resolve(d); return; } }
        }
        resolve('');
      };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(''); };
      img.src = url;
    } catch (e) { resolve(''); }
  });
}
// QR Code do link da loja (gerado aqui mesmo, sem depender de site de fora).
function QRLoja({ url, tam = 220 }) {
  const q = useMemo(() => qrParaSvg(url), [url]);
  if (!q) return <div style={{ fontSize: 12.5, color: MUDO }}>{t('O link é grande demais para o QR Code.')}</div>;
  return <svg data-testid="loja-qr-svg" role="img" aria-label={t('QR Code da loja')} viewBox={`0 0 ${q.tam} ${q.tam}`} width={tam} height={tam} style={{ maxWidth: '100%', borderRadius: 12, border: `1px solid ${LINHA}` }} shapeRendering="crispEdges"><rect width={q.tam} height={q.tam} fill={q.fundo} /><path d={q.caminho} fill={q.cor} /></svg>;
}
function baixarQR(url, nome) {
  try {
    const q = qrParaSvg(url); if (!q) return false;
    const esc = 12, c = document.createElement('canvas'); c.width = c.height = q.tam * esc; const x = c.getContext('2d');
    x.fillStyle = q.fundo; x.fillRect(0, 0, c.width, c.height); x.fillStyle = q.cor; x.fill(new Path2D(q.caminho.replace(/M([\d.]+) ([\d.]+)h([\d.-]+)v1h([\d.-]+)z/g, (m, a, b, w) => `M${a * esc} ${b * esc}h${w * esc}v${esc}h${-w * esc}z`)));
    const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = `qrcode-${String(nome || 'loja').replace(/[^a-z0-9-]/gi, '-').toLowerCase()}.png`; document.body.appendChild(a); a.click(); a.remove(); return true;
  } catch (e) { return false; }
}

let K = {};   // T, Modal, Field, inputStyle, btnPrimary, btnGhost, PURPLE, PURPLE_TEXT, PURPLE_SOFT, SegTabs, EmptyState, ConfirmDialog, notify
export const usarKitLoja = (k) => { K = k; };
const t = (a, b) => K.T(a, b);
const MUDO = 'var(--k-8a84a0-text,#8A84A0)'; const TEXTO = 'var(--k-1f1b33-text,#1F1B33)'; const LINHA = 'var(--k-f0eefa-line,#F0EEFA)'; const ERRO = 'var(--k-b0472d-text,#B0472D)'; const ERRO_BG = 'var(--k-faece7-bg,#FAECE7)';
const OK = 'var(--k-0f6e56-text,#0F6E56)'; const OK_BG = 'var(--k-e1f5ee-bg,#E1F5EE)'; const AVISO = 'var(--k-8a6b1f-text,#8A6B1F)'; const AVISO_BG = 'var(--k-fff8e8-bg,#FFF8E8)'; const SUAVE = 'var(--k-f6f5fc-bg,#F6F5FC)';
const caixa = (extra) => ({ background: 'var(--k-white-bg,white)', border: `1px solid ${LINHA}`, borderRadius: 14, padding: 14, ...extra });
const miniBtn = (cor = 'var(--k-6b6580-text,#6B6580)', fundo = SUAVE) => ({ border: 'none', background: fundo, color: cor, borderRadius: 9, padding: '9px 12px', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' });
const Aviso = ({ tipo = 'erro', children, ...r }) => <div role={tipo === 'erro' ? 'alert' : undefined} {...r} style={{ fontSize: 12.5, fontWeight: 600, lineHeight: 1.45, borderRadius: 10, padding: '9px 11px', color: tipo === 'erro' ? ERRO : tipo === 'ok' ? OK : AVISO, background: tipo === 'erro' ? ERRO_BG : tipo === 'ok' ? OK_BG : AVISO_BG }}>{children}</div>;

const ROTULO = { novo: () => t('Novo pedido'), aguardando_pagamento: () => t('Aguardando pagamento'), pago: () => t('Pago'), preparando: () => t('Em preparação'), pronto: () => t('Pronto para retirada'), saiu_entrega: () => t('Saiu para entrega'), finalizado: () => t('Finalizado'), cancelado: () => t('Cancelado') };
const COR_STATUS = { novo: [AVISO, AVISO_BG], aguardando_pagamento: [AVISO, AVISO_BG], pago: [OK, OK_BG], preparando: [AVISO, AVISO_BG], pronto: [OK, OK_BG], saiu_entrega: [OK, OK_BG], finalizado: [OK, OK_BG], cancelado: [ERRO, ERRO_BG] };
const ROTULO_PAG = { pix_online: () => t('Pix online'), cartao_online: () => t('Cartão online'), pix: () => 'Pix', dinheiro: () => t('Dinheiro'), cartao: () => t('Cartão (na entrega ou retirada)') };
const ROTULO_PROX = { novo: () => t('Aceitar e preparar'), pago: () => t('Começar a preparar'), preparando: (p) => (p.tipo === 'entrega' ? t('Pronto para entrega') : t('Pronto para retirada')), pronto: (p) => (p.tipo === 'entrega' ? t('Saiu para entrega') : t('Finalizar (retirado)')), saiu_entrega: () => t('Finalizar (entregue)') };
const MSG_ERRO = { cor: () => t('Use uma cor no formato #RRGGBB (ex.: #7C3AED).'), instagram: () => t('O Instagram aceita só letras, números, ponto e sublinhado (até 30).'), slug: () => t('Escolha um endereço para a loja: de 3 a 40 letras minúsculas, números ou hífen.'), pagamentos: () => t('Marque pelo menos uma forma de pagamento.'), receber: () => t('Marque pelo menos uma forma de receber: retirar ou entregar.'), whatsapp: () => t('O WhatsApp precisa ter DDD + número.'), nome: () => t('Dê um nome para a loja para poder abri-la.'), taxa: () => t('A taxa de entrega vai de R$ 0 a R$ 1.000.'), minimo: () => t('O pedido mínimo vai de R$ 0 a R$ 10.000.'), slug_em_uso: () => t('Esse endereço já é de outra loja. Escolha outro.'), rede: () => t('Sem conexão. Tente de novo.'), interno: () => t('Não foi possível salvar agora. Tente de novo.') };
const quando = (iso) => { const d = new Date(iso); if (isNaN(d)) return ''; const min = Math.round((Date.now() - d.getTime()) / 60000); if (min < 1) return t('agora'); if (min < 60) return t('há {0} min', [min]); if (min < 1440) return t('há {0} h', [Math.floor(min / 60)]); return d.toLocaleDateString(); };
const enderecoTxt = (e) => e ? [[e.rua, e.numero].filter(Boolean).join(', '), e.complemento, e.bairro, e.cidade].filter(Boolean).join(' - ') + (e.referencia ? ` (${t('ref.')}: ${e.referencia})` : '') : '';
const Selo = ({ status, tipo, ...r }) => { const [c, b] = COR_STATUS[status] || COR_STATUS.novo; return <span {...r} style={{ fontSize: 11.5, fontWeight: 800, color: c, background: b, borderRadius: 999, padding: '3px 9px', whiteSpace: 'nowrap' }}>{status === 'pronto' && tipo === 'entrega' ? t('Pronto para entrega') : (ROTULO[status] || ROTULO.novo)()}</span>; };
const abrirLink = (url) => { try { return !!window.open(url, '_blank', 'noopener'); } catch (e) { return false; } };


// ---------- aparência da loja (cores, capa, banners, fonte, layout…) com PRÉVIA AO VIVO ----------
const CORES_PRONTAS = [['Roxo', '#7C3AED'], ['Azul', '#2563EB'], ['Verde', '#059669'], ['Vermelho', '#DC2626'], ['Laranja', '#EA580C'], ['Rosa', '#DB2777'], ['Preto', '#111827']];
const ROTULO_FONTE = { padrao: () => t('Padrão'), serifada: () => t('Clássica (serifada)'), arredondada: () => t('Arredondada'), condensada: () => t('Compacta') };
const ROTULO_LAYOUT = { classico: () => t('Clássico'), compacto: () => t('Compacto'), centralizado: () => t('Centralizado') };
const ROTULO_ESTILO = { grade: () => t('Grade'), lista: () => t('Lista'), grande: () => t('Cartões grandes') };
const Escolha = ({ valor, opcoes, rotulos, onMudar, id }) => (
  <div role="radiogroup" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
    {opcoes.map((o) => <button key={o} type="button" role="radio" aria-checked={valor === o} data-testid={`${id}-${o}`} onClick={() => onMudar(o)} style={{ border: valor === o ? `2px solid ${K.PURPLE}` : `1px solid ${LINHA}`, background: valor === o ? 'var(--k-f3ebff-bg,#F3EBFF)' : 'var(--k-white-bg,white)', color: valor === o ? K.PURPLE_TEXT : TEXTO, borderRadius: 10, padding: '8px 12px', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>{rotulos[o]()}</button>)}
  </div>
);
function CampoCor({ id, valor, padrao, onMudar }) {
  const v = L.corValida(valor, padrao);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <input type="color" data-testid={`${id}-seletor`} aria-label={t('Escolher cor')} value={v} onChange={(e) => onMudar(e.target.value.toUpperCase())} style={{ width: 46, height: 38, border: `1px solid ${LINHA}`, borderRadius: 10, padding: 2, background: 'transparent', cursor: 'pointer' }} />
      <input data-testid={id} style={{ ...K.inputStyle, width: 110, fontFamily: 'monospace' }} maxLength={7} value={valor} onChange={(e) => onMudar(e.target.value.toUpperCase())} aria-label={t('Código da cor')} />
    </div>
  );
}
const ROTULO_CARDS_FORMATO = { quadrado: () => t('Quadrado'), vertical: () => t('Vertical') };
const ROTULO_CARDS_AJUSTE = { recortar: () => t('Recortar'), inteira: () => t('Inteira') };
const ROTULO_CARDS_CANTOS = { arredondados: () => t('Arredondados'), retos: () => t('Retos') };
const ROTULO_FAIXA = { claro: () => t('Claro'), marca: () => t('Cor da marca'), escuro: () => t('Escuro') };
// As telas do "Personalizar loja" (mesma ideia de uma lista de ajustes: toca, mexe, volta; a prévia fica sempre no topo).
const TELAS = [
  { id: 'pagina', titulo: () => t('Página inicial'), sub: (pg) => (pg.modo === 'personalizada' ? t('Personalizada, com seções') : t('Todos os produtos')) },
  { id: 'cards', titulo: () => t('Cards dos produtos'), sub: () => t('Formato, tamanho da imagem e cantos') },
  { id: 'marca', titulo: () => t('Logo e cor'), sub: () => t('Cores da loja e imagem de capa') },
  { id: 'cabecalho', titulo: () => t('Cabeçalho e rodapé'), sub: (pg) => `${FAIXA_TXT[pg.cabecalho]()} / ${FAIXA_TXT[pg.rodape]()}` },
  { id: 'fonte', titulo: () => t('Fonte'), sub: (pg, tema) => (ROTULO_FONTE[tema.fonte] || ROTULO_FONTE.padrao)() },
  { id: 'faixa', titulo: () => t('Faixa promocional'), sub: (pg, tema) => (tema.texto_cabecalho ? tema.texto_cabecalho : t('Destaque ofertas no topo da loja')) },
  { id: 'banners', titulo: () => t('Banners'), sub: () => t('Imagens para destacar ofertas') },
];
const FAIXA_TXT = ROTULO_FAIXA;
const SETA = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>;
const ico = (d) => <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const ICONES_TELA = {
  pagina: ico(<><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M4 9h16M9 9v11" /></>),
  cards: ico(<><rect x="4" y="4" width="7" height="7" rx="1.6" /><rect x="13" y="4" width="7" height="7" rx="1.6" /><rect x="4" y="13" width="7" height="7" rx="1.6" /><rect x="13" y="13" width="7" height="7" rx="1.6" /></>),
  marca: ico(<><circle cx="12" cy="12" r="8" /><circle cx="9" cy="10" r="1" /><circle cx="14.5" cy="9.5" r="1" /><circle cx="15" cy="14.5" r="1" /></>),
  cabecalho: ico(<><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M4 9h16M4 16h16" /></>),
  fonte: ico(<><path d="M5 19L12 5l7 14M8 14h8" /></>),
  faixa: ico(<><path d="M4 9v6l9 3V6L4 9z" /><path d="M13 9.5a3 3 0 010 5M7 15.5V19" /></>),
  banners: ico(<><rect x="3" y="6" width="18" height="12" rx="2.5" /><circle cx="9" cy="11" r="1.6" /><path d="M21 16l-5-4-7 6" /></>),
};
function HubTelas({ c, tema, setTela, restaurar }) {
  const pg = L.paginaLimpa(c.pagina);
  return (
    <div data-testid="loja-hub">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {TELAS.map((x) => (
          <button key={x.id} type="button" data-testid={`loja-tela-abrir-${x.id}`} onClick={() => setTela(x.id)} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left', border: `1px solid ${LINHA}`, background: 'var(--k-white-bg,white)', color: TEXTO, borderRadius: 12, padding: '12px 14px', cursor: 'pointer' }}>
            <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 12, background: 'var(--k-f3ebff-bg,#F3EBFF)', color: K.PURPLE_TEXT, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: '0 0 auto' }}>{ICONES_TELA[x.id]}</span>
            <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block', fontSize: 14.5, fontWeight: 800 }}>{x.titulo()}</span><span style={{ display: 'block', fontSize: 12, color: MUDO, marginTop: 2, overflowWrap: 'anywhere' }}>{x.sub(pg, tema)}</span></span>
            <span style={{ color: MUDO, display: 'inline-flex' }}>{SETA}</span>
          </button>
        ))}
      </div>
      <button type="button" data-testid="loja-aparencia-restaurar" onClick={restaurar} style={{ ...miniBtn(), marginTop: 12 }}>{t('Voltar ao visual padrão')}</button>
    </div>
  );
}
// Página inicial: "Todos os produtos" (a lista de sempre) ou "Personalizada" (seções que se liga, desliga e reordena).
function PaginaInicial({ c, set, inp }) {
  const pg = L.paginaLimpa(c.pagina, true); const mexe = (novo) => set('pagina', novo);
  const vant = pg.vantagens; const vantagemMuda = (i, k, v) => { const l = vant.map((x, n) => (n === i ? { ...x, [k]: v } : x)); mexe({ ...pg, vantagens: l }); };
  const opcao = (modo, titulo, sub) => (
    <button type="button" role="radio" aria-checked={pg.modo === modo} data-testid={`loja-pag-modo-${modo}`} onClick={() => mexe({ ...pg, modo })} style={{ display: 'block', width: '100%', textAlign: 'left', border: pg.modo === modo ? `2px solid ${K.PURPLE}` : `1px solid ${LINHA}`, background: pg.modo === modo ? 'var(--k-f3ebff-bg,#F3EBFF)' : 'var(--k-white-bg,white)', color: TEXTO, borderRadius: 12, padding: '11px 13px', cursor: 'pointer', marginBottom: 8 }}>
      <span style={{ display: 'block', fontWeight: 800, fontSize: 14, color: pg.modo === modo ? K.PURPLE_TEXT : TEXTO }}>{titulo}</span><span style={{ display: 'block', fontSize: 12, color: MUDO, marginTop: 2 }}>{sub}</span>
    </button>
  );
  return (
    <div>
      <div role="radiogroup" aria-label={t('Layout')}>
        {opcao('todos', t('Todos os produtos'), t('A lista de produtos com busca e categorias'))}
        {opcao('personalizada', t('Personalizada'), t('Monte a página com seções'))}
      </div>
      {pg.modo === 'personalizada' && (
        <div data-testid="loja-pag-secoes" style={{ marginTop: 6 }}>
          <div style={{ fontSize: 13, fontWeight: 800, margin: '8px 0 6px' }}>{t('Seções')}</div>
          <div style={{ fontSize: 12, color: MUDO, marginBottom: 8 }}>{t('Ligue ou desligue cada seção e use as setas para mudar a ordem.')}</div>
          {pg.secoes.map((sc, i) => (
            <div key={sc.id} data-testid={`loja-pag-secao-${sc.id}`} data-ativo={sc.ativo ? 'sim' : 'nao'} style={{ display: 'flex', alignItems: 'center', gap: 8, border: `1px solid ${LINHA}`, borderRadius: 12, padding: '9px 10px', marginBottom: 8, opacity: sc.ativo ? 1 : 0.6, background: 'var(--k-white-bg,white)' }}>
              <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 700 }}>{t(L.SECOES[sc.id])}</span>
              <button type="button" data-testid={`loja-pag-subir-${sc.id}`} aria-label={t('Mover para cima')} disabled={i === 0} onClick={() => mexe(L.moverSecao(pg, sc.id, -1))} style={{ ...miniBtn(), padding: '7px 10px', opacity: i === 0 ? 0.4 : 1 }}>↑</button>
              <button type="button" data-testid={`loja-pag-descer-${sc.id}`} aria-label={t('Mover para baixo')} disabled={i === pg.secoes.length - 1} onClick={() => mexe(L.moverSecao(pg, sc.id, 1))} style={{ ...miniBtn(), padding: '7px 10px', opacity: i === pg.secoes.length - 1 ? 0.4 : 1 }}>↓</button>
              <button type="button" role="switch" aria-checked={sc.ativo} aria-label={`${t(L.SECOES[sc.id])}: ${sc.ativo ? t('ligada') : t('desligada')}`} data-testid={`loja-pag-ligar-${sc.id}`} onClick={() => mexe(L.ligarSecao(pg, sc.id, !sc.ativo))} style={{ width: 46, height: 26, borderRadius: 999, border: 'none', cursor: 'pointer', position: 'relative', background: sc.ativo ? K.PURPLE : 'var(--k-d9d5ea-line,#D9D5EA)', flexShrink: 0 }}><span style={{ position: 'absolute', top: 3, left: sc.ativo ? 23 : 3, width: 20, height: 20, borderRadius: 999, background: '#fff', transition: 'left .15s' }} /></button>
            </div>
          ))}
          <div style={{ fontSize: 11.5, color: MUDO, marginBottom: 10 }}>{t('Seções sem produtos não aparecem na loja. "Novidades" são os últimos cadastrados e "Mais vendidos" vêm das suas vendas.')}</div>
          <div style={{ fontSize: 13, fontWeight: 800, margin: '12px 0 6px' }}>{t('Texto das vantagens')}</div>
          <div style={{ fontSize: 12, color: MUDO, marginBottom: 8 }}>{t('Até 4 destaques curtos (ex.: Envio com cuidado). Se deixar vazio, a loja mostra 3 de exemplo.')}</div>
          {vant.map((v, i) => (
            <div key={i} data-testid={`loja-pag-vantagem-${i}`} style={{ border: `1px solid ${LINHA}`, borderRadius: 12, padding: 10, marginBottom: 8 }}>
              <input data-testid={`loja-pag-vantagem-${i}-titulo`} style={{ ...inp, marginBottom: 6 }} maxLength={40} value={v.titulo} onChange={(e) => vantagemMuda(i, 'titulo', e.target.value)} placeholder={t('Título (ex.: Envio com cuidado)')} />
              <input data-testid={`loja-pag-vantagem-${i}-texto`} style={inp} maxLength={80} value={v.texto} onChange={(e) => vantagemMuda(i, 'texto', e.target.value)} placeholder={t('Texto curto (opcional)')} />
              <button type="button" data-testid={`loja-pag-vantagem-${i}-remover`} onClick={() => mexe({ ...pg, vantagens: vant.filter((_, n) => n !== i) })} style={{ ...miniBtn(ERRO, ERRO_BG), marginTop: 6 }}>{t('Remover')}</button>
            </div>
          ))}
          {vant.length < 4 && <button type="button" data-testid="loja-pag-vantagem-nova" onClick={() => mexe({ ...pg, vantagens: [...vant, { titulo: '', texto: '' }] })} style={miniBtn(K.PURPLE_TEXT, 'var(--k-f3ebff-bg,#F3EBFF)')}>+ {t('Adicionar vantagem')}</button>}
        </div>
      )}
    </div>
  );
}

function Aparencia({ c, set, produtos, taxaTxt, minTxt, erros = {}, abrirAgora = false }) {
  const [aberto, setAberto] = useState(!!abrirAgora); const [previaVisivel, setPreviaVisivel] = useState(true); const [msg, setMsg] = useState(''); const [tela, setTela] = useState(null);
  const inp = { ...K.inputStyle };
  const tema = L.temaDaLoja(c);
  const pg = L.paginaLimpa(c.pagina, true); const setPg = (patch) => set('pagina', { ...pg, ...patch });
  const previa = useMemo(() => {
    const exemplo = [['Produto de exemplo', 'Categoria', 1290], ['Outro produto', 'Categoria', 890], ['Mais um produto', 'Outra categoria', 2490], ['Produto novo', 'Outra categoria', 550]].map(([nome, categoria, preco], i) => ({ id: 'ex' + i, nome, categoria, marca: '', descricao: '', preco, unidade: 'un', estoque: 5, foto: false }));
    const banners = L.bannersLimpos(c.banners); const capa = L.capaValida(c.capa); const lista = produtos.amostra && produtos.amostra.length ? produtos.amostra : exemplo;
    return {
      loja: { nome: String(c.nome || '').trim() || t('Nome da sua loja'), descricao: String(c.descricao || ''), logo: L.logoValido(c.logo), whatsapp: L.soDigitos(c.whatsapp), pagamentos: L.PAGAMENTOS.filter((x) => (c.pagamentos || []).includes(x)), retirada: !!c.retirada, entrega: !!c.entrega, taxa_entrega: L.reaisParaCent(taxaTxt), pedido_minimo: L.reaisParaCent(minTxt), area_entrega: String(c.area_entrega || ''), endereco_loja: String(c.endereco_loja || ''), horario: String(c.horario || ''), instagram: L.instagramLimpo(c.instagram), tema: { ...tema, tem_capa: !!capa, banners: banners.length } },
      produtos: lista, fotos: produtos.fotos || {}, capa, banners,
      // na prévia, "Novidades" são os primeiros produtos e "Mais vendidos" os últimos (só para mostrar o desenho das seções)
      destaques: { novidades: lista.slice(0, 6).map((x) => x.id), mais_vendidos: lista.slice(-6).reverse().map((x) => x.id) },
    };
  }, [c, tema, produtos, taxaTxt, minTxt]);
  async function escolherCapa(arquivo) { setMsg(''); const d = await reduzirImagemLarga(arquivo, 1000, 340, L.LIM.capa); if (!L.capaValida(d)) { setMsg(t('Não consegui usar essa imagem. Tente outra foto.')); return; } set('capa', d); }
  async function escolherBanner(i, arquivo) { setMsg(''); const d = await reduzirImagemLarga(arquivo, 900, 390, L.LIM.banner); if (!d) { setMsg(t('Não consegui usar essa imagem. Tente outra foto.')); return; } const b = [...(c.banners || [])]; b[i] = { ...(b[i] || {}), imagem: d }; set('banners', b); }
  const mudaBanner = (i, k, v) => { const b = [...(c.banners || [])]; b[i] = { ...b[i], [k]: v }; set('banners', b); };
  const banners = c.banners || [];
  return (
    <div data-testid="loja-aparencia" className="lj-anima" style={{ background: 'var(--k-white-bg,white)', border: `1px solid ${LINHA}`, borderRadius: 18, marginBottom: 14, overflow: 'visible', boxShadow: '0 1px 2px rgba(31,27,51,.04)' }}>
      <button type="button" data-testid="loja-aparencia-abrir" aria-expanded={aberto} onClick={() => setAberto(!aberto)} className="lj-linha" style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 11, background: 'transparent', border: 'none', borderRadius: 18, padding: 16, cursor: 'pointer', fontFamily: 'inherit', color: TEXTO, textAlign: 'left' }}>
        <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 12, background: 'var(--k-f3ebff-bg,#F3EBFF)', color: K.PURPLE_TEXT, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: '0 0 auto' }}>{ico(<><circle cx="12" cy="12" r="8" /><circle cx="9" cy="10" r="1" /><circle cx="14.5" cy="9.5" r="1" /><circle cx="15" cy="14.5" r="1" /></>)}</span>
        <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block', fontSize: 15.5, fontWeight: 800 }}>{t('Aparência da loja')}</span><span style={{ display: 'block', fontSize: 12, color: MUDO, marginTop: 1 }}>{t('Cores, capa, banners, fonte, layout e textos — com prévia ao vivo.')}</span></span>
        <span aria-hidden="true" className="lj-seta" style={{ color: MUDO, display: 'inline-flex', transform: aberto ? 'rotate(90deg)' : 'none' }}>{SETA}</span>
      </button>
      {aberto && (
        <div className="lj-abre" style={{ padding: '0 16px 16px' }}>
          <div style={{ position: 'sticky', top: 6, zIndex: 5, background: 'var(--k-white-bg,white)', paddingBottom: 8, marginBottom: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
              <div style={{ fontSize: 12.5, fontWeight: 800, color: K.PURPLE_TEXT }}>{t('Prévia ao vivo')}</div>
              <button type="button" data-testid="loja-previa-alternar" onClick={() => setPreviaVisivel(!previaVisivel)} style={miniBtn()}>{previaVisivel ? t('Ocultar prévia') : t('Mostrar prévia')}</button>
            </div>
            {previaVisivel && (
              <div data-testid="loja-previa" style={{ maxWidth: 380, margin: '0 auto', height: 330, overflow: 'auto', border: `1px solid ${LINHA}`, borderRadius: 18, boxShadow: '0 6px 20px rgba(31,27,51,.12)', background: '#fff' }}>
                <div style={{ pointerEvents: 'none', minHeight: '100%' }}><LojaPublica slug="previa" previa={previa} /></div>
              </div>
            )}
          </div>
          {msg && <Aviso data-testid="loja-aparencia-msg" style={{ marginBottom: 8 }}>{msg}</Aviso>}
          {erros.cor && <Aviso data-testid="loja-cfg-erro-cor" style={{ marginBottom: 8 }}>{MSG_ERRO.cor()}</Aviso>}
          {erros.instagram && <Aviso data-testid="loja-cfg-erro-instagram" style={{ marginBottom: 8 }}>{MSG_ERRO.instagram()}</Aviso>}
          {tela === null ? <HubTelas c={c} tema={tema} setTela={setTela} restaurar={() => { for (const k of ['cor_principal', 'cor_botao', 'cor_fundo', 'fonte', 'layout', 'estilo_produtos', 'texto_cabecalho', 'texto_rodape']) set(k, L.TEMA_PADRAO[k]); set('capa', ''); set('banners', []); set('pagina', L.PAGINA_PADRAO); }} /> : (
            <div data-testid={`loja-tela-${tela}`}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '4px 0 10px' }}>
                <button type="button" data-testid="loja-tela-voltar" aria-label={t('Voltar')} onClick={() => setTela(null)} style={{ ...miniBtn(K.PURPLE_TEXT, 'var(--k-f3ebff-bg,#F3EBFF)'), padding: '8px 11px' }}>←</button>
                <div style={{ fontSize: 15.5, fontWeight: 800 }}>{TELAS.find((x) => x.id === tela).titulo()}</div>
              </div>
              {tela === 'pagina' && <PaginaInicial c={c} set={set} inp={inp} />}
              {tela === 'cards' && (<>
                <K.Field label={t('Como mostrar os produtos')}><Escolha id="loja-cfg-estilo" valor={tema.estilo_produtos} opcoes={Object.keys(L.ESTILOS_PRODUTOS)} rotulos={ROTULO_ESTILO} onMudar={(v) => set('estilo_produtos', v)} /></K.Field>
                <K.Field label={t('Formato da imagem')}><Escolha id="loja-card-formato" valor={pg.cards.formato} opcoes={Object.keys(L.CARDS_FORMATOS)} rotulos={ROTULO_CARDS_FORMATO} onMudar={(v) => setPg({ cards: { ...pg.cards, formato: v } })} /></K.Field>
                <K.Field label={t('Tamanho da imagem')}><Escolha id="loja-card-ajuste" valor={pg.cards.ajuste} opcoes={Object.keys(L.CARDS_AJUSTES)} rotulos={ROTULO_CARDS_AJUSTE} onMudar={(v) => setPg({ cards: { ...pg.cards, ajuste: v } })} /></K.Field>
                <div style={{ fontSize: 11.5, color: MUDO, margin: '-6px 0 10px' }}>{t('Recortar preenche o espaço (bom para fotos com fundo branco). Inteira mostra a foto toda (bom para fotos variadas).')}</div>
                <K.Field label={t('Cantos')}><Escolha id="loja-card-cantos" valor={pg.cards.cantos} opcoes={Object.keys(L.CARDS_CANTOS)} rotulos={ROTULO_CARDS_CANTOS} onMudar={(v) => setPg({ cards: { ...pg.cards, cantos: v } })} /></K.Field>
              </>)}
              {tela === 'marca' && (<>
          <K.Field label={t('Cores prontas')}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{CORES_PRONTAS.map(([nome, cor]) => <button key={cor} type="button" data-testid={`loja-cor-pronta-${nome.toLowerCase()}`} aria-label={t(nome)} title={t(nome)} onClick={() => { set('cor_principal', cor); set('cor_botao', cor); }} style={{ width: 34, height: 34, borderRadius: 999, background: cor, border: tema.cor_principal === cor ? `3px solid ${TEXTO}` : `2px solid ${LINHA}`, cursor: 'pointer' }} />)}</div>
          </K.Field>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
            <K.Field label={t('Cor principal')}><CampoCor id="loja-cfg-cor-principal" valor={c.cor_principal} padrao={L.TEMA_PADRAO.cor_principal} onMudar={(v) => set('cor_principal', v)} /></K.Field>
            <K.Field label={t('Cor dos botões')}><CampoCor id="loja-cfg-cor-botao" valor={c.cor_botao} padrao={L.TEMA_PADRAO.cor_botao} onMudar={(v) => set('cor_botao', v)} /></K.Field>
            <K.Field label={t('Cor de fundo')}><CampoCor id="loja-cfg-cor-fundo" valor={c.cor_fundo} padrao={L.TEMA_PADRAO.cor_fundo} onMudar={(v) => set('cor_fundo', v)} /></K.Field>
          </div>

          <K.Field label={t('Imagem de capa (opcional)')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              {c.capa && <img data-testid="loja-cfg-capa-previa" src={c.capa} alt="" style={{ width: 120, height: 40, objectFit: 'cover', borderRadius: 8, border: `1px solid ${LINHA}` }} />}
              <label style={{ ...miniBtn(K.PURPLE_TEXT, 'var(--k-f3ebff-bg,#F3EBFF)'), cursor: 'pointer', display: 'inline-block' }}>{c.capa ? t('Trocar capa') : t('Escolher capa')}<input data-testid="loja-cfg-capa-arquivo" type="file" accept="image/*" style={{ display: 'none' }} onChange={async (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) await escolherCapa(f); }} /></label>
              {c.capa && <button type="button" data-testid="loja-cfg-capa-remover" onClick={() => set('capa', '')} style={miniBtn(ERRO, ERRO_BG)}>{t('Remover')}</button>}
            </div>
          </K.Field>

              </>)}
              {tela === 'cabecalho' && (<>
                <K.Field label={t('Layout do cabeçalho')}><Escolha id="loja-cfg-layout" valor={tema.layout} opcoes={Object.keys(L.LAYOUTS)} rotulos={ROTULO_LAYOUT} onMudar={(v) => set('layout', v)} /></K.Field>
                <K.Field label={t('Cabeçalho')}><Escolha id="loja-cab-estilo" valor={pg.cabecalho} opcoes={Object.keys(L.FAIXAS_ESTILO)} rotulos={ROTULO_FAIXA} onMudar={(v) => setPg({ cabecalho: v })} /></K.Field>
                <K.Field label={t('Rodapé')}><Escolha id="loja-rod-estilo" valor={pg.rodape} opcoes={Object.keys(L.FAIXAS_ESTILO)} rotulos={ROTULO_FAIXA} onMudar={(v) => setPg({ rodape: v })} /></K.Field>
                <K.Field label={t('Texto do rodapé (opcional)')}><input data-testid="loja-cfg-texto-rodape" style={inp} maxLength={L.LIM.rodape} value={c.texto_rodape || ''} onChange={(e) => set('texto_rodape', e.target.value)} placeholder={t('Ex.: Obrigado pela preferência!')} /></K.Field>
                <K.Field label={t('Instagram (opcional)')}><input data-testid="loja-cfg-instagram" style={inp} autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={40} value={c.instagram || ''} onChange={(e) => set('instagram', e.target.value)} placeholder="@minhaloja" /></K.Field>
              </>)}
              {tela === 'fonte' && (<>
          <K.Field label={t('Fonte')}><Escolha id="loja-cfg-fonte" valor={tema.fonte} opcoes={Object.keys(L.FONTES)} rotulos={ROTULO_FONTE} onMudar={(v) => set('fonte', v)} /></K.Field>

              </>)}
              {tela === 'faixa' && (<>
                <div style={{ fontSize: 12.5, color: MUDO, marginBottom: 10 }}>{t('Uma faixa colorida no topo da loja para destacar uma oferta ou aviso.')}</div>
                <K.Field label={t('Aviso no topo (opcional)')}><input data-testid="loja-cfg-texto-cabecalho" style={inp} maxLength={L.LIM.cabecalho} value={c.texto_cabecalho || ''} onChange={(e) => set('texto_cabecalho', e.target.value)} placeholder={t('Ex.: Entrega grátis acima de R$ 50')} /></K.Field>
                <K.Field label={t('Cor da faixa')}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <CampoCor id="loja-faixa-cor" valor={pg.faixa_cor || L.corValida(c.cor_principal, L.TEMA_PADRAO.cor_principal)} padrao={L.TEMA_PADRAO.cor_principal} onMudar={(v) => setPg({ faixa_cor: v })} />
                    {pg.faixa_cor && <button type="button" data-testid="loja-faixa-cor-padrao" onClick={() => setPg({ faixa_cor: '' })} style={miniBtn()}>{t('Usar a cor da loja')}</button>}
                  </div>
                </K.Field>
              </>)}
              {tela === 'banners' && (<>
          <K.Field label={t('Banners promocionais (até 3)')}>
            {banners.map((b, i) => (
              <div key={i} data-testid={`loja-cfg-banner-${i}`} style={{ border: `1px solid ${LINHA}`, borderRadius: 12, padding: 10, marginBottom: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                  {b.imagem ? <img src={b.imagem} alt="" style={{ width: 96, height: 42, objectFit: 'cover', borderRadius: 8, border: `1px solid ${LINHA}` }} /> : <div style={{ width: 96, height: 42, borderRadius: 8, background: SUAVE }} />}
                  <label style={{ ...miniBtn(K.PURPLE_TEXT, 'var(--k-f3ebff-bg,#F3EBFF)'), cursor: 'pointer', display: 'inline-block' }}>{b.imagem ? t('Trocar imagem') : t('Escolher imagem')}<input data-testid={`loja-cfg-banner-${i}-arquivo`} type="file" accept="image/*" style={{ display: 'none' }} onChange={async (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) await escolherBanner(i, f); }} /></label>
                  <button type="button" data-testid={`loja-cfg-banner-${i}-remover`} onClick={() => set('banners', banners.filter((_, k) => k !== i))} style={miniBtn(ERRO, ERRO_BG)}>{t('Remover')}</button>
                </div>
                <input data-testid={`loja-cfg-banner-${i}-titulo`} style={{ ...inp, marginBottom: 6 }} maxLength={L.LIM.bannerTitulo} value={b.titulo || ''} onChange={(e) => mudaBanner(i, 'titulo', e.target.value)} placeholder={t('Título (ex.: Promoção da semana)')} />
                <input data-testid={`loja-cfg-banner-${i}-texto`} style={inp} maxLength={L.LIM.bannerTexto} value={b.texto || ''} onChange={(e) => mudaBanner(i, 'texto', e.target.value)} placeholder={t('Texto curto (opcional)')} />
              </div>
            ))}
            {banners.length < 3 && <button type="button" data-testid="loja-cfg-banner-novo" onClick={() => set('banners', [...banners, { imagem: '', titulo: '', texto: '' }])} style={miniBtn(K.PURPLE_TEXT, 'var(--k-f3ebff-bg,#F3EBFF)')}>+ {t('Adicionar banner')}</button>}
            <div style={{ fontSize: 11.5, color: MUDO, marginTop: 6 }}>{t('Banner sem imagem não aparece na loja.')}</div>
          </K.Field>

              </>)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---------- avisos ao dono: som e aviso do aparelho ----------
function AvisosPedidos() {
  const [som, setSom] = useState(Avisos.somLigado()); const [perm, setPerm] = useState(Avisos.avisoDoAparelho());
  return (
    <div data-testid="loja-avisos" style={caixa({ marginBottom: 10, padding: '10px 12px' })}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, fontWeight: 700, cursor: 'pointer' }}><input type="checkbox" data-testid="loja-aviso-som" checked={som} onChange={(e) => { setSom(e.target.checked); Avisos.definirSom(e.target.checked); if (e.target.checked) Avisos.tocarAviso(); }} style={{ width: 18, height: 18, accentColor: K.PURPLE }} />{t('Som de aviso')}</label>
        {perm === 'default' && <button type="button" data-testid="loja-aviso-aparelho" onClick={async () => setPerm(await Avisos.pedirAvisoDoAparelho())} style={miniBtn(K.PURPLE_TEXT, 'var(--k-f3ebff-bg,#F3EBFF)')}>{t('Ativar avisos')}</button>}
        {perm === 'granted' && <span data-testid="loja-aviso-aparelho-ok" style={{ fontSize: 12, fontWeight: 700, color: OK }}>✓ {t('Avisos no aparelho')}</span>}
      </div>
      <div style={{ fontSize: 11.5, color: MUDO, marginTop: 6, lineHeight: 1.4 }}>{t('Os avisos aparecem com o app aberto. Para receber com o app fechado seria preciso um serviço de notificações do celular, que ainda não está ligado.')}</div>
    </div>
  );
}


// ---------- visual e movimento da configuração da loja ----------
const CSS_LOJA = `
@keyframes lj-sobe{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@keyframes lj-abre{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:none}}
.lj-anima{animation:lj-sobe .38s cubic-bezier(.2,.8,.2,1) both}
.lj-abre{animation:lj-abre .26s ease both}
.lj-toque{transition:transform .16s ease,box-shadow .2s ease,background-color .2s ease,opacity .2s ease}
.lj-toque:active:not(:disabled){transform:scale(.97)}
.lj-linha{transition:background-color .18s ease}
.lj-linha:hover{background:var(--k-f6f5fc-bg,#F6F5FC)}
.lj-seta{transition:transform .26s cubic-bezier(.3,1.2,.5,1)}
input.lj-chave{-webkit-appearance:none;appearance:none;width:48px;height:28px;border-radius:999px;background:#D5D2E3;position:relative;cursor:pointer;transition:background-color .22s ease;flex:0 0 auto;margin:0;border:none}
input.lj-chave::after{content:"";position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.28);transition:transform .24s cubic-bezier(.3,1.35,.5,1)}
input.lj-chave:checked{background:#7C3AED}
input.lj-chave:checked::after{transform:translateX(20px)}
input.lj-chave:disabled{cursor:not-allowed}
input.lj-chave:focus-visible{outline:3px solid rgba(124,58,237,.38);outline-offset:2px}
.lj-barra{position:sticky;bottom:calc(96px + env(safe-area-inset-bottom,0px));z-index:6;display:flex;gap:8px;padding:8px;margin-top:4px;border-radius:18px;background:rgba(255,255,255,.82);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);box-shadow:0 8px 26px rgba(31,27,51,.16);border:1px solid var(--k-f0eefa-line,#F0EEFA);animation:lj-sobe .4s .1s cubic-bezier(.2,.8,.2,1) both}
@media (min-width:900px){.lj-barra{bottom:16px}}
@media (prefers-color-scheme:dark){.lj-barra{background:rgba(30,26,46,.8)}}
@media (prefers-reduced-motion:reduce){.lj-anima,.lj-abre,.lj-barra{animation:none}.lj-toque,.lj-linha,.lj-seta,input.lj-chave,input.lj-chave::after{transition:none}}
`;
const ICO_SEC = {
  dados: ico(<><path d="M4 9l1.5-5h13L20 9" /><path d="M5 9v11h14V9" /><path d="M9 20v-6h6v6" /></>),
  contato: ico(<><path d="M21 12a8.5 8.5 0 01-12.6 7.4L3 21l1.7-5.2A8.5 8.5 0 1121 12z" /></>),
  pagamentos: ico(<><rect x="3" y="6" width="18" height="12" rx="2.5" /><path d="M3 10h18M7 15h3" /></>),
  entrega: ico(<><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7" /><circle cx="7" cy="17.5" r="1.7" /><circle cx="17" cy="17.5" r="1.7" /></>),
  funcionamento: ico(<><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3 2" /></>),
};
function Secao({ id, icone, titulo, sub, children }) {
  return (
    <section data-testid={id} className="lj-anima" style={{ background: 'var(--k-white-bg,white)', border: `1px solid ${LINHA}`, borderRadius: 18, padding: 16, marginBottom: 14, boxShadow: '0 1px 2px rgba(31,27,51,.04)' }}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 11, marginBottom: 12 }}>
        <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 12, background: 'var(--k-f3ebff-bg,#F3EBFF)', color: K.PURPLE_TEXT, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: '0 0 auto' }}>{icone}</span>
        <span style={{ minWidth: 0 }}><span style={{ display: 'block', fontSize: 15.5, fontWeight: 800 }}>{titulo}</span>{sub && <span style={{ display: 'block', fontSize: 12, color: MUDO, marginTop: 1 }}>{sub}</span>}</span>
      </header>
      {children}
    </section>
  );
}
// ---------- formulário da loja ----------
function ConfigLoja({ inicial, produtos, pixCadastrado, asaasOk, onSalvo, onCancelar, soPersonalizar = false }) {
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
  const chave = (testid, marcado, aoMudar, rotulo, extra = {}) => (
    <label key={testid} className="lj-linha" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 6px', margin: '0 -6px', borderRadius: 12, fontSize: 14, fontWeight: 600, cursor: extra.disabled ? 'not-allowed' : 'pointer', opacity: extra.disabled ? 0.55 : 1 }}>
      <span style={{ flex: 1, minWidth: 0 }}>{rotulo}</span>
      <input type="checkbox" className="lj-chave" data-testid={testid} checked={marcado} onChange={aoMudar} {...extra} />
    </label>
  );
  return (
    <form onSubmit={salvar} data-testid="loja-config-form" noValidate>
      <style>{CSS_LOJA}</style>
      <div style={{ display: soPersonalizar ? 'none' : 'block' }}>
      <Secao id="loja-sec-dados" icone={ICO_SEC.dados} titulo={t('Dados da loja')} sub={t('Nome, endereço do link e logotipo')}>
      <K.Field label={t('Nome da loja')}><input data-testid="loja-cfg-nome" style={inp} maxLength={60} value={c.nome} onChange={(e) => set('nome', e.target.value)} placeholder={t('Ex.: Mercadinho do Zé')} />{erros.nome && <Aviso data-testid="loja-cfg-erro-nome" style={{ marginTop: 6 }}>{MSG_ERRO.nome()}</Aviso>}</K.Field>
      <K.Field label={t('Endereço do link da loja')}>
        <input data-testid="loja-cfg-slug" style={inp} maxLength={40} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={c.slug} onChange={(e) => set('slug', L.limparSlugDigitado(e.target.value))} placeholder="mercadinho-ze" />
        <div style={{ fontSize: 11.5, color: MUDO, marginTop: 5, overflowWrap: 'anywhere' }}>{L.slugValido(slug) ? L.urlDaLoja(slug, origemPublica()) : t('Só letras minúsculas, números e hífen.')}</div>
        {slugOk === true && <div data-testid="loja-cfg-slug-livre" style={{ fontSize: 12, fontWeight: 700, color: OK, marginTop: 4 }}>✓ {t('Endereço disponível')}</div>}
        {slugOk === false && <div data-testid="loja-cfg-slug-em-uso" style={{ fontSize: 12, fontWeight: 700, color: ERRO, marginTop: 4 }}>{MSG_ERRO.slug_em_uso()}</div>}
        {erros.slug && erros.slug !== 'slug_em_uso' && <Aviso style={{ marginTop: 6 }}>{MSG_ERRO.slug()}</Aviso>}
        {c.slug && inicial.slug && slug !== inicial.slug && <Aviso tipo="aviso" style={{ marginTop: 6 }}>{t('Se você mudar o endereço, o link antigo deixa de funcionar. Envie o novo link aos clientes.')}</Aviso>}
      </K.Field>
      <K.Field label={t('Logotipo / foto da loja (opcional)')}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div data-testid="loja-cfg-logo-previa" style={{ width: 64, height: 64, borderRadius: 16, background: SUAVE, border: `1px solid ${LINHA}`, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, color: MUDO, fontSize: 22, fontWeight: 800 }}>{c.logo ? <img src={c.logo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : (String(c.nome || '?').trim().charAt(0).toUpperCase() || '?')}</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <label style={{ ...miniBtn(K.PURPLE_TEXT, 'var(--k-f3ebff-bg,#F3EBFF)'), cursor: 'pointer', display: 'inline-block' }}>{c.logo ? t('Trocar imagem') : t('Escolher imagem')}<input data-testid="loja-cfg-logo-arquivo" type="file" accept="image/*" style={{ display: 'none' }} onChange={async (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return; const d = await reduzirLogo(f); if (d) { set('logo', d); setMsg(''); } else setMsg(t('Não consegui usar essa imagem. Tente outra.')); }} /></label>
            {c.logo && <button type="button" data-testid="loja-cfg-logo-remover" onClick={() => set('logo', '')} style={miniBtn(ERRO, ERRO_BG)}>{t('Remover')}</button>}
          </div>
        </div>
      </K.Field>
      <K.Field label={t('Descrição (opcional)')}><input data-testid="loja-cfg-descricao" style={inp} maxLength={200} value={c.descricao} onChange={(e) => set('descricao', e.target.value)} placeholder={t('Ex.: Entregamos em toda a região. Seg a sáb, 8h às 20h.')} /></K.Field>
      </Secao>
      <Secao id="loja-sec-contato" icone={ICO_SEC.contato} titulo={t('Contato')} sub={t('Como o cliente fala com você')}>
      <K.Field label={t('WhatsApp de atendimento (com DDD)')}><input data-testid="loja-cfg-whatsapp" style={inp} inputMode="tel" maxLength={20} value={c.whatsapp} onChange={(e) => set('whatsapp', e.target.value)} placeholder="21 99999-9999" />{erros.whatsapp && <Aviso style={{ marginTop: 6 }}>{MSG_ERRO.whatsapp()}</Aviso>}<div style={{ fontSize: 11.5, color: MUDO, marginTop: 5 }}>{t('O cliente usa este número para avisar você do pedido.')}</div></K.Field>
      </Secao>
      </div>
      <Aparencia c={c} set={set} produtos={produtos} taxaTxt={taxaTxt} minTxt={minTxt} erros={erros} abrirAgora={soPersonalizar} />
      <div style={{ display: soPersonalizar ? 'none' : 'block' }}>
      <Secao id="loja-sec-pagamentos" icone={ICO_SEC.pagamentos} titulo={t('Pagamentos')} sub={t('Como o cliente pode pagar')}>
        {L.PAGAMENTOS.map((p) => chave(`loja-cfg-pag-${p}`, c.pagamentos.includes(p), () => alternarPag(p), L.ehPagamentoOnline(p) ? ({ pix_online: t('Pix online (confirmação automática)'), cartao_online: t('Cartão de crédito online') })[p] : ROTULO_PAG[p](), { disabled: L.ehPagamentoOnline(p) && !asaasOk }))}
        {!asaasOk && <div data-testid="loja-cfg-aviso-online" style={{ fontSize: 12, color: MUDO, margin: '6px 0 4px', lineHeight: 1.45 }}>{t('Pix e cartão online precisam da conta Asaas conectada (na tela da loja, em "Pagamento online").')}</div>}
        {c.pagamentos.includes('pix') && !pixCadastrado && <Aviso tipo="aviso" data-testid="loja-cfg-aviso-pix" style={{ marginTop: 6 }}>{t('Você ainda não cadastrou sua chave Pix. Cadastre em Configurações → Pix e recebimentos; até lá o Pix não aparece na loja.')}</Aviso>}
        {erros.pagamentos && <Aviso style={{ marginTop: 6 }}>{MSG_ERRO.pagamentos()}</Aviso>}
      </Secao>
      <Secao id="loja-sec-entrega" icone={ICO_SEC.entrega} titulo={t('Entrega e retirada')} sub={t('Como o cliente recebe o pedido')}>
        {chave('loja-cfg-retirada', c.retirada, (e) => set('retirada', e.target.checked), t('Retirar na loja'))}
        {chave('loja-cfg-entrega', c.entrega, (e) => set('entrega', e.target.checked), t('Entrega em casa'))}
        {erros.receber && <Aviso style={{ marginTop: 6 }}>{MSG_ERRO.receber()}</Aviso>}
        <div style={{ height: 10 }} />
      <K.Field label={t('Endereço da loja (para retirada, opcional)')}><input data-testid="loja-cfg-endereco-loja" style={inp} maxLength={L.LIM.endereco} value={c.endereco_loja || ''} onChange={(e) => set('endereco_loja', e.target.value)} placeholder={t('Ex.: Rua das Flores, 120 - Centro')} /></K.Field>
      <K.Field label={t('Horário de funcionamento / retirada (opcional)')}><input data-testid="loja-cfg-horario" style={inp} maxLength={L.LIM.horario} value={c.horario || ''} onChange={(e) => set('horario', e.target.value)} placeholder={t('Ex.: Seg a sáb, 8h às 20h')} /></K.Field>
        {c.entrega && (<div className="lj-abre">
        <K.Field label={t('Taxa de entrega (R$)')}><input data-testid="loja-cfg-taxa" style={inp} inputMode="decimal" value={taxaTxt} onChange={(e) => setTaxaTxt(e.target.value)} />{erros.taxa && <Aviso style={{ marginTop: 6 }}>{MSG_ERRO.taxa()}</Aviso>}</K.Field>
        <K.Field label={t('Onde você entrega (opcional)')}><input data-testid="loja-cfg-area" style={inp} maxLength={200} value={c.area_entrega} onChange={(e) => set('area_entrega', e.target.value)} placeholder={t('Ex.: Centro e bairros vizinhos')} /></K.Field>
        </div>)}
      <K.Field label={t('Pedido mínimo (R$, opcional)')}><input data-testid="loja-cfg-minimo" style={inp} inputMode="decimal" value={minTxt} onChange={(e) => setMinTxt(e.target.value)} />{erros.minimo && <Aviso style={{ marginTop: 6 }}>{MSG_ERRO.minimo()}</Aviso>}</K.Field>
      </Secao>
      <Secao id="loja-sec-funcionamento" icone={ICO_SEC.funcionamento} titulo={t('Funcionamento')} sub={t('Abra ou feche a loja quando quiser')}>
        {chave('loja-cfg-ativa', c.ativa, (e) => set('ativa', e.target.checked), t('Loja aberta para receber pedidos'))}
      <div style={{ fontSize: 12, color: MUDO, marginTop: 6 }}>{t('Aparecem na loja os produtos com nome e preço de venda. Produtos sem estoque aparecem como "Esgotado". Para esconder um produto, abra o produto e desligue "Mostrar na loja".')} ({produtos.visiveis}/{produtos.total})</div>
      </Secao>
      </div>
      {msg && <Aviso data-testid="loja-cfg-msg" style={{ marginBottom: 10 }}>{msg}</Aviso>}
      <div className="lj-barra">
        <button type="submit" data-testid="loja-cfg-salvar" disabled={salvando} className="lj-toque" style={{ ...K.btnPrimary, flex: 1, opacity: salvando ? 0.6 : 1 }}>{salvando ? t('Salvando…') : t('Salvar loja')}</button>
        {onCancelar && <button type="button" data-testid="loja-cfg-cancelar" onClick={onCancelar} className="lj-toque" style={{ ...K.btnGhost, flex: '0 0 auto' }}>{t('Cancelar')}</button>}
      </div>
    </form>
  );
}

// ---------- pagamento online (Asaas): conectar a conta do lojista ----------
const MSG_ASAAS = { chave_invalida: () => t('O Asaas não aceitou essa chave. Confira se copiou ela inteira e se o ambiente (produção ou teste) é o mesmo da chave.'), provedor_indisponivel: () => t('O Asaas não respondeu agora. Tente de novo em instantes.'), webhook_falhou: (d) => t('A chave foi aceita, mas não consegui configurar o aviso de pagamento no Asaas.') + (d ? ` (${d})` : ''), sem_acesso: () => t('Seu acesso ao INOVA precisa estar ativo (teste grátis ou assinatura) para conectar o pagamento online.'), login: () => t('Entre na sua conta de novo para conectar.'), rede: () => t('Sem conexão. Tente de novo.'), interno: () => t('Não foi possível conectar agora. Tente de novo.') };
function PagamentoOnline({ onMudou }) {
  const [st, setSt] = useState({ carregando: true });
  const [chave, setChave] = useState(''); const [amb, setAmb] = useState('producao'); const [msg, setMsg] = useState(''); const [ocup, setOcup] = useState(false); const [confDesc, setConfDesc] = useState(false); const [aberto, setAberto] = useState(false);
  useEffect(() => {
    let v = true;
    S.asaasStatus().then((r) => { if (!v) return; if (r.ok) { setSt({ conectado: r.conectado, ambiente: r.ambiente }); onMudou(r.conectado, false); } else setSt({ erro: true }); });
    return () => { v = false; };
  }, [onMudou]);
  async function conectar(e) {
    e.preventDefault(); if (ocup) return; setMsg('');
    const k = chave.trim(); if (k.length < 20 || /\s/.test(k)) { setMsg(MSG_ASAAS.chave_invalida()); return; }
    setOcup(true); const r = await S.asaasConectar(k, amb); setOcup(false); setChave('');   // a chave sai da tela e da memória do app assim que é enviada
    if (!r.ok) { setMsg((MSG_ASAAS[r.erro] || MSG_ASAAS.interno)(r.detalhe)); return; }
    setSt({ conectado: true, ambiente: r.ambiente || amb }); onMudou(true, false);
  }
  async function desconectar() { setConfDesc(false); setOcup(true); const r = await S.asaasDesconectar(); setOcup(false); if (!r.ok) { setMsg((MSG_ASAAS[r.erro] || MSG_ASAAS.interno)()); return; } setSt({ conectado: false }); onMudou(false, true); }
  return (
    <div data-testid="loja-online-card" className="lj-anima" style={{ background: 'var(--k-white-bg,white)', border: `1px solid ${LINHA}`, borderRadius: 18, marginBottom: 14, boxShadow: '0 1px 2px rgba(31,27,51,.04)' }}>
      <button type="button" data-testid="loja-online-abrir" aria-expanded={aberto} onClick={() => setAberto(!aberto)} className="lj-linha" style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 11, background: 'transparent', border: 'none', borderRadius: 18, padding: 16, cursor: 'pointer', fontFamily: 'inherit', color: TEXTO, textAlign: 'left' }}>
        <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 12, background: 'var(--k-f3ebff-bg,#F3EBFF)', color: K.PURPLE_TEXT, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: '0 0 auto' }}>{ico(<><rect x="3" y="6" width="18" height="12" rx="2.5" /><path d="M3 10h18M7 15h3" /></>)}</span>
        <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block', fontSize: 15.5, fontWeight: 800 }}>{t('Pagamento online (Pix e cartão)')}</span><span style={{ display: 'block', fontSize: 12, color: MUDO, marginTop: 1 }}>{st.carregando ? t('Conferindo…') : st.conectado ? t('Conectado') : t('Receba Pix e cartão direto na loja')}</span></span>
        {!st.carregando && <span data-testid="loja-online-estado" style={{ fontSize: 11.5, fontWeight: 800, color: st.conectado ? OK : AVISO, background: st.conectado ? OK_BG : AVISO_BG, borderRadius: 999, padding: '3px 10px', whiteSpace: 'nowrap' }}>{st.conectado ? t('Conectado') : t('Não conectado')}</span>}
        <span aria-hidden="true" className="lj-seta" style={{ color: MUDO, display: 'inline-flex', transform: aberto ? 'rotate(90deg)' : 'none' }}>{SETA}</span>
      </button>
      <div className={aberto ? 'lj-abre' : undefined} style={{ display: aberto ? 'block' : 'none', padding: '0 16px 16px' }}>
      <div style={{ fontSize: 12.5, color: MUDO, lineHeight: 1.5, marginBottom: 10 }}>{t('O cliente paga pelo celular e o pedido muda para "Pago" sozinho quando o Asaas confirma. O dinheiro cai direto na sua conta Asaas e o estoque só baixa depois da confirmação.')}</div>
      {st.carregando && <div role="status" style={{ fontSize: 13, color: MUDO }}>{t('Conferindo…')}</div>}
      {st.erro && <Aviso>{t('Não consegui conferir o pagamento online agora.')}</Aviso>}
      {st.conectado ? (
        <>
          <div data-testid="loja-online-conectado" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11.5, fontWeight: 800, color: OK, background: OK_BG, borderRadius: 999, padding: '3px 10px' }}>{t('Conectado')}</span>
            <span style={{ fontSize: 12.5, color: MUDO }}>{st.ambiente === 'sandbox' ? t('Ambiente de teste (nenhum dinheiro de verdade)') : t('Ambiente de produção')}</span>
          </div>
          <div style={{ fontSize: 12.5, color: MUDO, marginTop: 8, lineHeight: 1.5 }}>{t('Ative "Pix online" e/ou "Cartão de crédito online" em Configurar loja → Formas de pagamento. A chave fica guardada só no servidor e não pode ser lida de volta.')}</div>
          <button type="button" data-testid="loja-online-desconectar" disabled={ocup} onClick={() => setConfDesc(true)} style={{ ...miniBtn(ERRO, ERRO_BG), marginTop: 10, padding: '10px 14px' }}>{t('Desconectar Asaas')}</button>
        </>
      ) : !st.carregando && !st.erro && (
        <form onSubmit={conectar} data-testid="loja-online-form" noValidate>
          <ol style={{ margin: '0 0 8px', paddingLeft: 18, fontSize: 12.5, color: MUDO, lineHeight: 1.6 }}>
            <li>{t('Crie sua conta grátis em asaas.com (ou use a que já tem).')}</li>
            <li>{t('No Asaas, vá em Integrações → Chave de API e gere uma chave.')}</li>
            <li>{t('Cole a chave aqui embaixo. Nós configuramos o aviso de pagamento sozinhos.')}</li>
          </ol>
          <K.Field label={t('Ambiente da chave')}>
            <select data-testid="loja-online-ambiente" value={amb} onChange={(e) => setAmb(e.target.value)} style={{ ...K.inputStyle }}><option value="producao">{t('Produção (dinheiro de verdade)')}</option><option value="sandbox">{t('Teste (sandbox do Asaas)')}</option></select>
          </K.Field>
          <K.Field label={t('Chave de API do Asaas')}>
            <input data-testid="loja-online-chave" type="password" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={chave} onChange={(e) => setChave(e.target.value)} style={{ ...K.inputStyle }} placeholder="$aact_..." />
          </K.Field>
          {msg && <Aviso data-testid="loja-online-erro" style={{ marginBottom: 8 }}>{msg}</Aviso>}
          <button type="submit" data-testid="loja-online-conectar" disabled={ocup} style={{ ...K.btnPrimary, width: '100%', opacity: ocup ? 0.6 : 1 }}>{ocup ? t('Conectando…') : t('Conectar Asaas')}</button>
        </form>
      )}
      {st.conectado && msg && <Aviso style={{ marginTop: 8 }}>{msg}</Aviso>}
      {confDesc && <K.ConfirmDialog title={t('Desconectar o Asaas?')} message={t('Pix e cartão online saem da loja. Pedidos já pagos continuam valendo. Você pode conectar de novo quando quiser.')} confirmLabel={t('Desconectar')} danger onConfirm={desconectar} onClose={() => setConfDesc(false)} />}
      </div>
    </div>
  );
}

// ---------- cartão de um pedido ----------
function CartaoPedido({ p, loja, onStatus, onPago, onVisto, ocupado }) {
  const naoVisto = !p.visto_em && p.status !== 'cancelado';
  const [aberto, setAberto] = useState(L.podeCancelar(p.status));   // pedidos em aberto já vêm abertos (têm botões); finalizados e cancelados vêm recolhidos
  const [confCancelar, setConfCancelar] = useState(false);
  const prox = L.proximoStatus(p.status, p);
  const zap = L.linkWhatsapp(p.cliente_telefone, L.textoAvisoCliente(p, p.status, loja ? loja.nome : ''));
  const pendente = L.pagamentoPendente(p);
  const online = L.ehPagamentoOnline(p.pagamento);
  const estornado = p.pagamento_status === 'estornado';
  const alternar = () => { setAberto(!aberto); if (naoVisto) onVisto([p.id]); };
  return (
    <div data-testid={`pedido-${p.numero}`} data-status={p.status} data-visto={naoVisto ? 'nao' : 'sim'} style={caixa({ marginBottom: 10, borderColor: naoVisto ? K.PURPLE : LINHA, boxShadow: naoVisto ? '0 0 0 2px rgba(139,47,245,0.14)' : 'none' })}>
      <button type="button" onClick={alternar} aria-expanded={aberto} style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 10, border: 'none', background: 'transparent', padding: 0, textAlign: 'left', cursor: 'pointer', color: TEXTO, fontFamily: 'inherit' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 800, fontSize: 14.5, overflowWrap: 'anywhere' }}>{naoVisto && <span data-testid={`pedido-${p.numero}-novo`} style={{ display: 'inline-block', background: K.PURPLE, color: '#fff', fontSize: 10.5, borderRadius: 999, padding: '2px 8px', marginRight: 6, verticalAlign: 'middle' }}>{t('NOVO')}</span>}#{p.numero} · {p.cliente_nome}</div>
          <div style={{ fontSize: 12, color: MUDO, marginTop: 2 }}>{quando(p.criado_em)} · {p.tipo === 'entrega' ? t('Entrega') : t('Retirada')} · {(ROTULO_PAG[p.pagamento] || (() => p.pagamento))()}</div>
        </div>
        <div style={{ textAlign: 'right' }}><div style={{ fontWeight: 800, fontSize: 15 }}>{L.brlCent(p.total_centavos)}</div><Selo status={p.status} tipo={p.tipo} data-testid={`pedido-${p.numero}-status`} /></div>
      </button>
      {p.precisa_estorno && <Aviso data-testid={`pedido-${p.numero}-estorno`} style={{ marginTop: 8 }}>{t('Este pedido foi pago online mas está cancelado: devolva o valor ao cliente pelo painel do Asaas.')}</Aviso>}
      {aberto && (
        <div data-testid={`pedido-${p.numero}-detalhe`} style={{ marginTop: 10, borderTop: `1px solid ${LINHA}`, paddingTop: 10, fontSize: 13.5 }}>
          {(p.itens || []).map((i) => <div key={i.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '2px 0' }}><span style={{ overflowWrap: 'anywhere' }}>{i.qtd}x {i.nome}</span><span>{L.brlCent(i.preco_centavos * i.qtd)}</span></div>)}
          {p.taxa_entrega_centavos > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', color: MUDO, padding: '2px 0' }}><span>{t('Entrega')}</span><span>{L.brlCent(p.taxa_entrega_centavos)}</span></div>}
          <div style={{ marginTop: 8, color: MUDO, lineHeight: 1.5 }}>
            <div>📞 {p.cliente_telefone}</div>
            <div data-testid={`pedido-${p.numero}-pagamento`} style={{ color: estornado ? ERRO : pendente ? AVISO : OK, fontWeight: 700 }}>💳 {(ROTULO_PAG[p.pagamento] || (() => p.pagamento))()} — {estornado ? t('Estornado') : pendente ? t('Pagamento pendente') : t('Pago')}</div>
            {online && pendente && p.status !== 'cancelado' && <div data-testid={`pedido-${p.numero}-aguardando-online`} style={{ marginTop: 4, fontSize: 12.5 }}>{t('Aguardando o Asaas confirmar o pagamento. Quando confirmar, o pedido muda para "Pago" sozinho e o estoque baixa.')}</div>}
            <div>🕒 {new Date(p.criado_em).toLocaleString()}</div>
            {p.tipo === 'entrega' && <div data-testid={`pedido-${p.numero}-endereco`}>📍 {enderecoTxt(p.endereco)}</div>}
            {p.pagamento === 'dinheiro' && p.troco_para_centavos > 0 && <div>💵 {t('Troco para {0}', [L.brlCent(p.troco_para_centavos)])}</div>}
            {p.obs && <div data-testid={`pedido-${p.numero}-obs`}>📝 {p.obs}</div>}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
            {pendente && !online && <button type="button" data-testid={`pedido-${p.numero}-pago`} disabled={ocupado} onClick={() => onPago(p)} style={{ ...miniBtn(OK, OK_BG), flex: '1 1 150px', padding: '11px 14px', fontSize: 14, opacity: ocupado ? 0.6 : 1 }}>{t('Marcar como pago')}</button>}
            {prox && <button type="button" data-testid={`pedido-${p.numero}-avancar`} disabled={ocupado} onClick={() => onStatus(p, prox)} style={{ ...K.btnPrimary, flex: '1 1 150px', padding: '11px 14px', fontSize: 14, opacity: ocupado ? 0.6 : 1 }}>{ROTULO_PROX[p.status](p)}</button>}
            {zap && <a data-testid={`pedido-${p.numero}-zap`} href={zap} target="_blank" rel="noopener noreferrer" style={{ ...miniBtn(OK, OK_BG), textDecoration: 'none', display: 'inline-flex', alignItems: 'center', padding: '11px 14px', fontSize: 13.5 }}>{t('Avisar no WhatsApp')}</a>}
            {L.podeCancelar(p.status) && <button type="button" data-testid={`pedido-${p.numero}-cancelar`} disabled={ocupado} onClick={() => setConfCancelar(true)} style={{ ...miniBtn(ERRO, ERRO_BG), padding: '11px 14px', fontSize: 13.5 }}>{t('Cancelar pedido')}</button>}
          </div>
        </div>
      )}
      {confCancelar && <K.ConfirmDialog title={t('Cancelar o pedido #{0}?', [p.numero])} message={online && p.pagamento_status === 'pago' ? t('Este pedido já foi pago online. Cancelar NÃO devolve o dinheiro sozinho: devolva pelo painel do Asaas. O estoque volta sozinho.') : t('O cliente não é avisado sozinho. Use "Avisar no WhatsApp" depois de cancelar. Se o estoque já tinha sido baixado, ele volta sozinho.')} confirmLabel={t('Cancelar pedido')} danger onConfirm={() => { setConfCancelar(false); onStatus(p, 'cancelado'); }} onClose={() => setConfCancelar(false)} />}
    </div>
  );
}

// ---------- aba "Loja" ----------
// ---------- link da loja em outras telas (Início, Produtos e cada produto) ----------
// Lê a loja do próprio usuário e monta o link. `versao` muda quando a loja pode ter mudado (volta para a tela, por exemplo).
export function useLinkLoja(versao) {
  const [st, setSt] = useState({ estado: 'carregando', loja: null });
  useEffect(() => {
    let v = true;
    S.carregarMinhaLoja().then((r) => { if (v) setSt(r.ok ? { estado: 'pronto', loja: r.loja } : { estado: 'erro', loja: null }); }).catch(() => { if (v) setSt({ estado: 'erro', loja: null }); });
    return () => { v = false; };
  }, [versao]);
  const url = st.loja && L.slugValido(st.loja.slug) ? L.urlDaLoja(st.loja.slug, origemPublica()) : '';
  return { ...st, url };
}
const Ico = ({ d, tam = 18, cor = 'currentColor' }) => <svg width={tam} height={tam} viewBox="0 0 24 24" fill="none" stroke={cor} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: '0 0 auto' }}><path d={d} /></svg>;
const IC = {
  copiar: 'M9 9h10v10H9z M5 15V5h10',
  compartilhar: 'M18 8a3 3 0 1 0-2.8-4M6 15a3 3 0 1 0 0-6M18 21a3 3 0 1 0-2.8-4M8.6 13.5l6.8 4M15.4 6.5l-6.8 4',
  qr: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h3v3h-3z M20 14v1 M14 20h1 M18 18h3v3h-3z',
  abrir: 'M14 4h6v6 M20 4l-9 9 M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  imagem: 'M4 5h16v14H4z M4 16l5-5 4 4 3-3 4 4 M9 9.5h.01',
  zap: 'M21 12a8.5 8.5 0 0 1-12.6 7.4L3 21l1.7-5.2A8.5 8.5 0 1 1 21 12z',
  engrenagem: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  loja: 'M4 9l1-5h14l1 5M4 9v11h16V9M4 9a3 3 0 0 0 5.3 1.9 3 3 0 0 0 5.4 0A3 3 0 0 0 20 9 M9 20v-6h6v6',
};
async function compartilharLink(loja, url) {
  const texto = t('Faça seu pedido na {0}: {1}', [loja.nome || t('nossa loja'), url]);
  try { if (navigator.share) { await navigator.share({ title: loja.nome || t('Minha loja'), text: texto, url }); return 'compartilhado'; } } catch (e) { if (e && e.name === 'AbortError') return 'cancelado'; }
  try { await navigator.clipboard.writeText(url); return 'copiado'; } catch (e) { return 'erro'; }
}
function ModalQR({ loja, url, onClose }) {
  const [erro, setErro] = useState('');
  return (
    <K.Modal title={t('QR Code da loja')} onClose={onClose}>
      <div data-testid="loja-qr-modal" style={{ textAlign: 'center' }}>
        <QRLoja url={url} />
        <div style={{ fontSize: 12.5, color: MUDO, margin: '10px 0 14px', overflowWrap: 'anywhere' }}>{url}</div>
        <div style={{ fontSize: 13, color: TEXTO, marginBottom: 14, lineHeight: 1.45 }}>{t('Cole no balcão ou na vitrine: o cliente aponta a câmera do celular e abre a loja.')}</div>
        {erro && <div role="alert" style={{ color: ERRO, fontSize: 12.5, marginBottom: 8 }}>{erro}</div>}
        <button type="button" data-testid="loja-qr-baixar" onClick={() => { if (!baixarQR(url, loja.slug)) setErro(t('Não foi possível baixar a imagem agora.')); }} style={{ ...K.btnPrimary, width: '100%' }}>{t('Baixar imagem do QR Code')}</button>
      </div>
    </K.Modal>
  );
}
// Cartão roxo "Compartilhe com seus clientes": link, copiar, compartilhar e QR Code. Sem loja criada, convida a criar.
export function CartaoLoja({ versao, onAbrir, testid = 'cartao-loja' }) {
  const { estado, loja, url } = useLinkLoja(versao);
  const [copiado, setCopiado] = useState(false); const [qr, setQr] = useState(false); const [aviso, setAviso] = useState('');
  if (estado === 'carregando' || estado === 'erro') return null;   // sem rede ou carregando: a tela segue sem o cartão (nada quebra)
  const fundo = `linear-gradient(135deg, ${K.PURPLE} 0%, #6B1FD8 100%)`;
  if (!loja || !url) {
    return (
      <div data-testid={`${testid}-criar`} style={{ background: fundo, color: 'white', borderRadius: 20, padding: 18, marginBottom: 14 }}>
        <div style={{ fontWeight: 800, fontSize: 17 }}>{t('Crie sua loja online')}</div>
        <div style={{ fontSize: 13, opacity: 0.85, margin: '4px 0 12px', lineHeight: 1.45 }}>{t('Seus produtos já cadastrados viram uma loja com link: o cliente escolhe, põe no carrinho e faz o pedido.')}</div>
        {onAbrir && <button type="button" data-testid={`${testid}-criar-botao`} onClick={onAbrir} style={{ border: 'none', borderRadius: 12, padding: '11px 16px', background: 'white', color: K.PURPLE_TEXT, fontWeight: 800, fontSize: 14, cursor: 'pointer', fontFamily: 'inherit' }}>{t('Criar minha loja')}</button>}
      </div>
    );
  }
  async function copiar() { try { await navigator.clipboard.writeText(url); setCopiado(true); setAviso(''); setTimeout(() => setCopiado(false), 2200); } catch (e) { setAviso(t('Não consegui copiar. Segure o link e copie.')); } }
  async function compartilhar() { const r = await compartilharLink(loja, url); if (r === 'copiado') { setCopiado(true); setAviso(t('Seu aparelho não tem o menu de compartilhar. O link foi copiado: cole onde quiser.')); setTimeout(() => setCopiado(false), 2500); } else if (r === 'erro') setAviso(t('Não consegui compartilhar agora.')); else setAviso(''); }
  const botao = (principal) => ({ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, border: 'none', borderRadius: 14, padding: '13px 10px', fontWeight: 700, fontSize: 15, cursor: 'pointer', fontFamily: 'inherit', background: principal ? 'white' : 'rgba(255,255,255,.18)', color: principal ? K.PURPLE_TEXT : 'white' });
  return (
    <div data-testid={testid} style={{ background: fundo, color: 'white', borderRadius: 20, padding: 18, marginBottom: 14 }}>
      {qr && <ModalQR loja={loja} url={url} onClose={() => setQr(false)} />}
      <div style={{ fontWeight: 800, fontSize: 18, letterSpacing: '-0.01em' }}>{t('Compartilhe com seus clientes')}</div>
      <div style={{ fontSize: 13.5, opacity: 0.8, margin: '2px 0 12px' }}>{loja.ativa ? t('Esse é o link da sua loja') : t('Sua loja está fechada: ligue em Loja para receber pedidos.')}</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(0,0,0,.2)', borderRadius: 14, padding: '4px 4px 4px 14px' }}>
        <span data-testid={`${testid}-url`} style={{ flex: 1, minWidth: 0, fontSize: 14.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{url.replace(/^https:\/\//, '')}</span>
        <button type="button" data-testid={`${testid}-copiar`} onClick={copiar} aria-label={t('Copiar link')} style={{ border: 'none', background: 'transparent', color: 'white', padding: 10, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12.5, fontFamily: 'inherit' }}>{copiado ? <><Ico d="M5 12l5 5L20 7" />{t('Copiado!')}</> : <Ico d={IC.copiar} />}</button>
      </div>
      <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
        <button type="button" data-testid={`${testid}-compartilhar`} onClick={compartilhar} style={botao(true)}><Ico d={IC.compartilhar} />{t('Compartilhar')}</button>
        <button type="button" data-testid={`${testid}-qr`} onClick={() => setQr(true)} style={botao(false)}><Ico d={IC.qr} />{t('QR Code')}</button>
      </div>
      {aviso && <div role="status" style={{ fontSize: 12.5, marginTop: 10, opacity: 0.95, lineHeight: 1.4 }}>{aviso}</div>}
    </div>
  );
}

// Imagem de divulgação de um produto (foto, nome, preço, QR do produto) para mandar no status/WhatsApp.
function carregarImg(src) { return new Promise((res) => { if (!src) { res(null); return; } const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; }); }
function quebrar(x, texto, larg, max) {
  const palavras = String(texto || '').split(/\s+/).filter(Boolean); const linhas = []; let atual = '';
  for (const p of palavras) { const t2 = atual ? atual + ' ' + p : p; if (x.measureText(t2).width <= larg || !atual) atual = t2; else { linhas.push(atual); atual = p; } }
  if (atual) linhas.push(atual);
  if (linhas.length > max) { const l = linhas.slice(0, max); let u = l[max - 1]; while (u.length > 1 && x.measureText(u + '…').width > larg) u = u.slice(0, -1); l[max - 1] = u + '…'; return l; }
  return linhas;
}
// Cor do fundo da foto (lê os 4 cantos): se forem todos quase iguais devolve essa cor (ex.: branco), senão null.
function corDeFundoFoto(img) {
  try {
    const c = document.createElement('canvas'); c.width = c.height = 48; const k = c.getContext('2d', { willReadFrequently: true }); k.drawImage(img, 0, 0, 48, 48);
    const pts = [[1, 1], [46, 1], [1, 46], [46, 46]].map(([px, py]) => { const d = k.getImageData(px, py, 1, 1).data; return [d[0], d[1], d[2], d[3]]; });
    if (pts.some((q) => q[3] < 200)) return null;
    const med = [0, 1, 2].map((i) => Math.round(pts.reduce((a, q) => a + q[i], 0) / pts.length));
    if (pts.some((q) => Math.abs(q[0] - med[0]) > 22 || Math.abs(q[1] - med[1]) > 22 || Math.abs(q[2] - med[2]) > 22)) return null;
    return `rgb(${med[0]},${med[1]},${med[2]})`;
  } catch (e) { return null; }
}
async function gerarImagemProduto(produto, loja, urlProduto) {
  const W = 1080, H = 1350; const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  const roxo = K.PURPLE || '#8B2FF5'; const fonte = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, W, H);
  const g = x.createLinearGradient(0, 0, W, 170); g.addColorStop(0, roxo); g.addColorStop(1, '#6B1FD8'); x.fillStyle = g; x.fillRect(0, 0, W, 170);
  x.fillStyle = '#FFFFFF'; x.font = `800 54px ${fonte}`; x.textBaseline = 'middle'; x.textAlign = 'left';
  { const nome = quebrar(x, loja.nome || '', W - 120, 1)[0] || ''; x.fillText(nome, 60, 86); }
  // foto: a área ganha a MESMA cor do fundo da foto (foto de fundo branco = área branca), então não aparecem faixas nem cantos "cortados" em volta do produto.
  const area = { x: 100, y: 230, w: 880, h: 640 };
  const img = await carregarImg(produto.foto && String(produto.foto).startsWith('data:image/') ? produto.foto : '');
  const fundoFoto = img ? corDeFundoFoto(img) : null;
  x.save(); x.beginPath(); x.roundRect(area.x, area.y, area.w, area.h, 40); x.clip();
  x.fillStyle = fundoFoto || '#F6F5FC'; x.fillRect(area.x, area.y, area.w, area.h);
  if (img) {
    const m = 18; const esc = Math.min((area.w - m * 2) / img.width, (area.h - m * 2) / img.height); const w = img.width * esc, h = img.height * esc; const ix = area.x + (area.w - w) / 2, iy = area.y + (area.h - h) / 2;
    if (!fundoFoto) { x.save(); x.beginPath(); x.roundRect(ix, iy, w, h, 28); x.clip(); x.drawImage(img, ix, iy, w, h); x.restore(); } else x.drawImage(img, ix, iy, w, h);
  } else { x.fillStyle = roxo; x.font = `800 300px ${fonte}`; x.textAlign = 'center'; x.fillText(String(produto.nome || '?').trim().charAt(0).toUpperCase() || '?', W / 2, area.y + area.h / 2); }
  x.restore();
  x.strokeStyle = '#E4E1F0'; x.lineWidth = 2; x.beginPath(); x.roundRect(area.x, area.y, area.w, area.h, 40); x.stroke();
  // nome e preço
  x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.fillStyle = '#1F1B33'; x.font = `800 60px ${fonte}`;
  const linhas = quebrar(x, produto.nome || '', W - 200, 2); linhas.forEach((l, i) => x.fillText(l, 100, 960 + i * 70));
  const preco = Number(String(produto.valorVenda ?? '').replace(',', '.')); x.fillStyle = roxo; x.font = `800 96px ${fonte}`;
  x.fillText(Number.isFinite(preco) && preco > 0 ? L.brlCent(Math.round(preco * 100)) : '', 100, 960 + linhas.length * 70 + 100);
  // QR do produto + chamada
  const q = qrParaSvg(urlProduto);
  if (q) { const lado = 230, px = W - 100 - lado, py = H - 60 - lado; x.fillStyle = '#FFFFFF'; x.fillRect(px - 10, py - 10, lado + 20, lado + 20); x.save(); x.translate(px, py); x.scale(lado / q.tam, lado / q.tam); x.fillStyle = q.fundo; x.fillRect(0, 0, q.tam, q.tam); x.fillStyle = q.cor; x.fill(new Path2D(q.caminho)); x.restore(); }
  x.fillStyle = '#6B6585'; x.font = `600 34px ${fonte}`; x.fillText('Peça pelo link ou', 100, H - 150); x.fillText('aponte a câmera para o QR Code', 100, H - 105);
  return await new Promise((res) => c.toBlob((b) => res(b), 'image/png'));
}
// Ações de um produto já cadastrado: ver na loja, compartilhar o link e compartilhar como imagem.
export function AcoesProdutoLoja({ produto }) {
  const { estado, loja, url } = useLinkLoja(0);
  const [aviso, setAviso] = useState(''); const [ocupado, setOcupado] = useState(false);
  if (estado !== 'pronto' || !loja || !url || !produto || !produto.id) return null;
  const link = `${url}?p=${encodeURIComponent(produto.id)}`;
  const escondido = !!produto.lojaOculto; const preco = Number(String(produto.valorVenda ?? '').replace(',', '.'));
  const texto = `${produto.nome || ''}${Number.isFinite(preco) && preco > 0 ? ' — ' + L.brlCent(Math.round(preco * 100)) : ''}\n${t('Peça aqui: {0}', [link])}`;
  function ver() { try { const w = window.open(link, '_blank', 'noopener'); if (!w) window.location.href = link; } catch (e) { setAviso(t('Não consegui abrir agora.')); } }
  async function compartilhar() {
    setAviso('');
    try { if (navigator.share) { await navigator.share({ title: produto.nome || t('Produto'), text: texto, url: link }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(link); setAviso(t('Link do produto copiado: cole onde quiser.')); } catch (e) { setAviso(t('Não consegui compartilhar agora.')); }
  }
  async function imagem() {
    setAviso(''); setOcupado(true);
    try {
      const blob = await gerarImagemProduto(produto, loja, link); if (!blob) throw new Error('sem imagem');
      const arq = new File([blob], `produto-${String(produto.id).slice(0, 8)}.png`, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [arq] })) { try { await navigator.share({ files: [arq], title: produto.nome || t('Produto'), text: texto }); setOcupado(false); return; } catch (e) { if (e && e.name === 'AbortError') { setOcupado(false); return; } } }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = arq.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      setAviso(t('A imagem foi baixada: envie pelo WhatsApp ou Instagram.'));
    } catch (e) { setAviso(t('Não consegui gerar a imagem agora.')); }
    setOcupado(false);
  }
  const linha = (id, icone, rotulo, acao, desab) => <button key={id} type="button" data-testid={`produto-loja-${id}`} disabled={desab} onClick={acao} style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'left', border: 'none', borderTop: `1px solid ${LINHA}`, background: 'transparent', padding: '13px 4px', fontSize: 14.5, fontWeight: 600, color: TEXTO, cursor: desab ? 'default' : 'pointer', opacity: desab ? 0.55 : 1, fontFamily: 'inherit' }}><span style={{ color: K.PURPLE_TEXT, display: 'flex' }}><Ico d={icone} tam={20} /></span>{rotulo}</button>;
  return (
    <div data-testid="produto-loja-acoes" style={{ background: SUAVE, borderRadius: 14, padding: '10px 12px 2px', marginBottom: 14 }}>
      <div style={{ fontSize: 12.5, fontWeight: 800, color: MUDO, textTransform: 'uppercase', letterSpacing: '.04em', marginBottom: 6 }}>{t('Loja online')}</div>
      {escondido && <div data-testid="produto-loja-escondido" style={{ fontSize: 12.5, color: AVISO, background: AVISO_BG, borderRadius: 10, padding: '8px 10px', marginBottom: 8, lineHeight: 1.4 }}>{t('Este produto está escondido da loja: o cliente não vê. Ligue "Mostrar na loja online" e salve.')}</div>}
      {linha('ver', IC.abrir, t('Ver na loja'), ver, escondido)}
      {linha('compartilhar', IC.compartilhar, t('Compartilhar'), compartilhar, escondido)}
      {linha('imagem', IC.imagem, ocupado ? t('Gerando imagem…') : t('Compartilhar como imagem'), imagem, escondido || ocupado)}
      {aviso && <div role="status" data-testid="produto-loja-aviso" style={{ fontSize: 12.5, color: MUDO, padding: '4px 4px 10px', lineHeight: 1.4 }}>{aviso}</div>}
    </div>
  );
}

export function LojaModule({ products = [], account = {}, settings = {}, onNovos, onEstoque, abrirProdutos }) {
  const [estado, setEstado] = useState('carregando');   // carregando | pronto | erro
  const [loja, setLoja] = useState(null);
  const [pedidos, setPedidos] = useState([]);
  const [aba, setAba] = useState('pedidos');            // pedidos | loja
  const [grupo, setGrupo] = useState('novos');
  const [qrAberto, setQrAberto] = useState(false);
  const [asaasOk, setAsaasOk] = useState(false);
  const asaasMudou = useCallback((conectado, recarregar) => { setAsaasOk(conectado); if (recarregar) carregarTudoRef.current(true); }, []);
  const carregarTudoRef = useRef(() => {});
  const [avisoCompart, setAvisoCompart] = useState('');
  const [editando, setEditando] = useState(false); const [personalizando, setPersonalizando] = useState(false);   // personalizando = abre só a tela "Personalizar loja"
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState(''); const [copiado, setCopiado] = useState(false);
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const estatProdutos = useMemo(() => { const lista = Array.isArray(products) ? products : []; const ok = lista.filter((p) => p && String(p.nome || '').trim() && Number(p.valorVenda) > 0 && !p.lojaOculto); const amostra = ok.slice(0, 6); const fotos = {};
    const prods = amostra.map((p) => { const tf = typeof p.foto === 'string' && p.foto.startsWith('data:image/') && p.foto.length <= 400000; if (tf) fotos[p.id] = p.foto; return { id: p.id, nome: String(p.nome).slice(0, 120), categoria: String(p.categoria || '').trim() || 'Outros', marca: String(p.marca || '').slice(0, 60), descricao: String(p.descricao || '').slice(0, 300), preco: Math.round(Number(p.valorVenda) * 100), unidade: p.unidade || 'un', estoque: Math.max(0, Math.floor(Number(p.estoque) || 0)), foto: tf }; });
    return { total: lista.length, visiveis: ok.length, amostra: prods, fotos }; }, [products]);
  const pixCadastrado = !!String(settings.pixKey || '').trim();

  const carregarTudo = useCallback(async (silencioso) => {
    if (!silencioso) setEstado('carregando');
    const [a, b] = await Promise.all([S.carregarMinhaLoja(), S.listarPedidos()]);
    if (!vivo.current) return;
    if (!a.ok || !b.ok) { if (!silencioso) setEstado('erro'); return; }
    setLoja(a.loja); setPedidos(b.pedidos); setEstado('pronto');
    if (!a.loja) setAba('loja');
    if (onEstoque) onEstoque();
  }, [onEstoque]);
  // avisa o app (selo do menu e aviso de pedido novo) sempre que a lista de pedidos muda — fora das funções de atualização, que não podem ter efeito colateral
  useEffect(() => { if (estado === 'pronto' && onNovos) onNovos(L.contarNovos(pedidos)); }, [pedidos, estado, onNovos]);
  carregarTudoRef.current = carregarTudo;
  useEffect(() => { let v = true; S.asaasStatus().then((r) => { if (v && r.ok) setAsaasOk(r.conectado); }); return () => { v = false; }; }, []);
  useEffect(() => { carregarTudo(false); }, [carregarTudo]);
  // enquanto a aba está aberta, confere pedidos novos a cada 20 s (e quando o app volta ao primeiro plano)
  useEffect(() => {
    const id = setInterval(() => { if (typeof document === 'undefined' || !document.hidden) carregarTudo(true); }, 20000);
    const vis = () => { if (!document.hidden) carregarTudo(true); }; document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', vis); };
  }, [carregarTudo]);

  const grupos = useMemo(() => L.agruparPedidos(pedidos), [pedidos]);
  const naoVistosN = L.contarNovos(pedidos);
  const url = loja && L.slugValido(loja.slug) ? L.urlDaLoja(loja.slug, origemPublica()) : '';
  const aplicar = (r) => setPedidos((l) => l.map((x) => (x.id === r.pedido.id ? { ...x, ...r.pedido } : x)));
  async function mudarStatus(p, status) {
    setOcupado(true); setAviso('');
    const r = await S.mudarStatusPedido(p.id, status); setOcupado(false);
    if (!r.ok || !r.pedido) { setAviso(t('Não foi possível atualizar o pedido agora. Tente de novo.')); return; }
    aplicar(r); if (onEstoque) onEstoque();
  }
  async function marcarPago(p) {
    setOcupado(true); setAviso('');
    const r = await S.marcarPedidoPago(p.id); setOcupado(false);
    if (!r.ok || !r.pedido) { setAviso(t('Não foi possível atualizar o pedido agora. Tente de novo.')); return; }
    aplicar(r); if (onEstoque) onEstoque();
  }
  const verIds = useCallback(async (ids) => {
    const ja = new Set(ids); const agora = new Date().toISOString();
    setPedidos((l) => l.map((x) => (ja.has(x.id) && !x.visto_em ? { ...x, visto_em: agora } : x)));
    await S.marcarVistos(ids);
  }, []);
  async function copiar() { try { await navigator.clipboard.writeText(url); setCopiado(true); setTimeout(() => setCopiado(false), 2500); } catch (e) { setCopiado(false); } }
  async function compartilhar() {
    setAvisoCompart('');
    try {
      if (navigator.share) { await navigator.share({ title: loja.nome || t('Minha loja'), text: textoCompartilhar, url }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    await copiar(); setAvisoCompart(t('Seu aparelho não tem o menu de compartilhar. O link foi copiado: cole onde quiser.'));
  }
  const textoCompartilhar = loja ? t('Faça seu pedido na {0}: {1}', [loja.nome || t('nossa loja'), url]) : '';
  async function ligarDesligar() { if (!loja) return; const r = await S.salvarMinhaLoja({ ...loja, ativa: !loja.ativa }); if (r.ok) setLoja(r.loja); else setAviso(t('Não foi possível salvar agora. Tente de novo.')); }

  if (estado === 'carregando') return <div data-testid="loja-dono" role="status" style={{ padding: 40, textAlign: 'center', color: MUDO }}>{t('Carregando a loja…')}</div>;
  if (estado === 'erro') return <div data-testid="loja-dono" style={caixa({ textAlign: 'center' })}><div style={{ fontWeight: 700, marginBottom: 6 }}>{t('Não consegui carregar a loja.')}</div><div style={{ fontSize: 12.5, color: MUDO, marginBottom: 12 }}>{t('Confira a internet e tente de novo.')}</div><button type="button" data-testid="loja-recarregar" onClick={() => carregarTudo(false)} style={K.btnPrimary}>{t('Tentar de novo')}</button></div>;

  const inicialCfg = loja ? { ...L.CONFIG_PADRAO, ...loja } : { ...L.CONFIG_PADRAO, nome: account.nomeLoja || '', slug: L.slugDeNome(account.nomeLoja || ''), whatsapp: account.whatsapp || '', ativa: true };
  const lista = grupos[grupo];

  return (
    <div data-testid="loja-dono">
      <style>{CSS_LOJA}</style>
      {qrAberto && loja && (
        <K.Modal title={t('QR Code da loja')} onClose={() => setQrAberto(false)}>
          <div data-testid="loja-qr-modal" style={{ textAlign: 'center' }}>
            <QRLoja url={url} />
            <div style={{ fontSize: 12.5, color: MUDO, margin: '10px 0 14px', overflowWrap: 'anywhere' }}>{url}</div>
            <div style={{ fontSize: 13, color: TEXTO, marginBottom: 14, lineHeight: 1.45 }}>{t('Cole no balcão ou na vitrine: o cliente aponta a câmera do celular e abre a loja.')}</div>
            <button type="button" data-testid="loja-qr-baixar" onClick={() => { if (!baixarQR(url, loja.slug)) setAviso(t('Não foi possível baixar a imagem agora.')); }} style={{ ...K.btnPrimary, width: '100%' }}>{t('Baixar imagem do QR Code')}</button>
          </div>
        </K.Modal>
      )}
      <h2 style={{ fontSize: 20, fontWeight: 800, margin: '0 0 4px' }}>{t('Loja online')}</h2>
      <div style={{ fontSize: 13, color: MUDO, marginBottom: 14 }}>{t('Mande o link da sua loja por WhatsApp. O cliente escolhe os produtos, faz o pedido e ele aparece aqui.')}</div>
      <K.SegTabs value={aba} onChange={setAba} items={[['pedidos', `${t('Pedidos da loja')}${naoVistosN ? ` (${naoVistosN})` : ''}`], ['loja', t('Minha loja')]]} />
      {aviso && <Aviso style={{ marginBottom: 10 }}>{aviso}</Aviso>}

      {aba === 'loja' && (
        <div data-testid="loja-aba-loja">
          {!loja && !editando && <div style={caixa({ textAlign: 'center', marginBottom: 12 })}><div style={{ fontWeight: 800, fontSize: 15, marginBottom: 4 }}>{t('Crie sua loja online')}</div><div style={{ fontSize: 13, color: MUDO, marginBottom: 12, lineHeight: 1.5 }}>{t('Seus produtos viram um catálogo por categoria, com carrinho, retirada ou entrega e pagamento.')}</div></div>}
          {(editando || !loja) ? (
            <div className="lj-abre"><ConfigLoja inicial={inicialCfg} produtos={estatProdutos} pixCadastrado={pixCadastrado} asaasOk={asaasOk} onSalvo={(l) => { setLoja(l); setEditando(false); setPersonalizando(false); setAviso(''); }} onCancelar={loja ? () => { setEditando(false); setPersonalizando(false); } : null} soPersonalizar={personalizando} /></div>
          ) : (
            <>
              <div data-testid="loja-link-card" className="lj-anima" style={{ background: `linear-gradient(135deg, ${K.PURPLE} 0%, #6B1FD8 100%)`, color: '#fff', borderRadius: 22, padding: 18, marginBottom: 14, boxShadow: '0 10px 28px rgba(109,40,217,.28)' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
                  <div style={{ fontWeight: 800, fontSize: 18, letterSpacing: '-0.01em', overflowWrap: 'anywhere' }}>{loja.nome || t('Minha loja')}</div>
                  <span data-testid="loja-situacao" style={{ fontSize: 11.5, fontWeight: 800, color: loja.ativa ? '#0B5D47' : '#7A5A12', background: loja.ativa ? '#CFF5E7' : '#FFF1C9', borderRadius: 999, padding: '4px 11px', flex: '0 0 auto' }}>{loja.ativa ? t('Aberta') : t('Fechada')}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(0,0,0,.22)', borderRadius: 14, padding: '4px 4px 4px 14px' }}>
                  <span data-testid="loja-url" style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={url}>{url}</span>
                  <button type="button" data-testid="loja-copiar" onClick={copiar} className="lj-toque" style={{ flex: '0 0 auto', display: 'inline-flex', alignItems: 'center', gap: 6, border: 'none', borderRadius: 11, padding: '10px 13px', background: '#fff', color: K.PURPLE_TEXT, fontWeight: 800, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit' }}><Ico d={IC.copiar} tam={15} />{copiado ? t('Link copiado!') : t('Copiar link')}</button>
                </div>
                {avisoCompart && <div data-testid="loja-aviso-compartilhar" style={{ fontSize: 12.5, opacity: 0.92, marginTop: 8, lineHeight: 1.4 }}>{avisoCompart}</div>}
                {!loja.ativa && <div style={{ marginTop: 10, fontSize: 12.5, lineHeight: 1.45, background: 'rgba(255,255,255,.16)', borderRadius: 12, padding: '9px 11px' }}>{t('A loja está fechada: quem abrir o link verá "Loja não encontrada". Abra a loja para receber pedidos.')}</div>}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8, marginTop: 12 }}>
                  {[['loja-compartilhar', IC.compartilhar, t('Compartilhar'), compartilhar], ['loja-qr', IC.qr, t('QR Code'), () => setQrAberto(true)], ['loja-enviar-zap', IC.zap, t('Enviar no WhatsApp'), () => abrirLink(`https://wa.me/?text=${encodeURIComponent(textoCompartilhar)}`)], ['loja-abrir', IC.abrir, t('Ver loja'), () => abrirLink(url)]].map(([id, d, rot, acao]) => (
                    <button key={id} type="button" data-testid={id} onClick={acao} className="lj-toque" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-start', gap: 6, border: 'none', borderRadius: 14, padding: '11px 4px 9px', background: 'rgba(255,255,255,.18)', color: '#fff', fontWeight: 700, fontSize: 11.5, lineHeight: 1.2, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'center', minWidth: 0 }}><Ico d={d} tam={20} /><span>{rot}</span></button>
                  ))}
                </div>
              </div>
              <div data-testid="loja-gerenciar" className="lj-anima" style={{ background: 'var(--k-white-bg,white)', border: `1px solid ${LINHA}`, borderRadius: 18, padding: 6, marginBottom: 14, boxShadow: '0 1px 2px rgba(31,27,51,.04)' }}>
                <button type="button" data-testid="loja-personalizar" onClick={() => { setPersonalizando(true); setEditando(true); }} className="lj-toque" style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'left', border: 'none', cursor: 'pointer', fontFamily: 'inherit', color: '#fff', borderRadius: 14, padding: '13px 14px', background: 'linear-gradient(135deg,#7C3AED,#A855F7)', boxShadow: '0 6px 16px rgba(124,58,237,.28)' }}>
                  <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 12, background: 'rgba(255,255,255,.22)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: '0 0 auto' }}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l1.8 4.6L18.5 9l-4.7 1.4L12 15l-1.8-4.6L5.5 9l4.7-1.4z" /><path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" /></svg></span>
                  <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block', fontSize: 15, fontWeight: 800 }}>{t('Personalizar loja')}</span><span style={{ display: 'block', fontSize: 12, opacity: 0.9, marginTop: 2 }}>{t('Página inicial, cards, cores, cabeçalho, fonte e banners')}</span></span>
                  <span aria-hidden="true" style={{ display: 'inline-flex' }}>{SETA}</span>
                </button>
                <button type="button" data-testid="loja-editar" onClick={() => { setPersonalizando(false); setEditando(true); }} className="lj-linha lj-toque" style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'left', border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit', color: TEXTO, borderRadius: 14, padding: '12px 14px', marginTop: 4 }}>
                  <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 12, background: SUAVE, color: K.PURPLE_TEXT, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: '0 0 auto' }}><Ico d={IC.engrenagem} tam={19} /></span>
                  <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block', fontSize: 14.5, fontWeight: 800 }}>{t('Configurar loja')}</span><span style={{ display: 'block', fontSize: 12, color: MUDO, marginTop: 2 }}>{t('Dados, pagamentos, entrega e retirada')}</span></span>
                  <span aria-hidden="true" style={{ color: MUDO, display: 'inline-flex' }}>{SETA}</span>
                </button>
                <button type="button" data-testid="loja-ligar" role="switch" aria-checked={!!loja.ativa} onClick={ligarDesligar} className="lj-linha lj-toque" style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'left', border: 'none', background: 'transparent', cursor: 'pointer', fontFamily: 'inherit', color: TEXTO, borderRadius: 14, padding: '12px 14px' }}>
                  <span aria-hidden="true" style={{ width: 38, height: 38, borderRadius: 12, background: loja.ativa ? OK_BG : AVISO_BG, color: loja.ativa ? OK : AVISO, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: '0 0 auto' }}><Ico d={IC.loja} tam={19} /></span>
                  <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block', fontSize: 14.5, fontWeight: 800 }}>{loja.ativa ? t('Loja aberta') : t('Loja fechada')}</span><span style={{ display: 'block', fontSize: 12, color: MUDO, marginTop: 2 }}>{loja.ativa ? t('Toque para fechar a loja') : t('Toque para abrir e receber pedidos')}</span></span>
                  <span aria-hidden="true" style={{ position: 'relative', width: 48, height: 28, borderRadius: 999, background: loja.ativa ? '#7C3AED' : '#D5D2E3', transition: 'background-color .22s ease', flex: '0 0 auto' }}><span style={{ position: 'absolute', top: 3, left: 3, width: 22, height: 22, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.28)', transform: loja.ativa ? 'translateX(20px)' : 'none', transition: 'transform .24s cubic-bezier(.3,1.35,.5,1)' }} /></span>
                </button>
              </div>
              <PagamentoOnline onMudou={asaasMudou} />
              <div data-testid="loja-resumo-produtos" className="lj-anima" style={{ background: 'var(--k-white-bg,white)', border: `1px solid ${LINHA}`, borderRadius: 18, padding: '13px 16px', fontSize: 13, color: MUDO, lineHeight: 1.5 }}>
                {t('{0} de {1} produtos aparecem na loja (precisam de nome e preço de venda).', [estatProdutos.visiveis, estatProdutos.total])}
                {abrirProdutos && <> <button type="button" onClick={abrirProdutos} style={{ border: 'none', background: 'transparent', color: K.PURPLE_TEXT, fontWeight: 700, cursor: 'pointer', padding: 0, fontSize: 13 }}>{t('Ver produtos')}</button></>}
              </div>
            </>
          )}
        </div>
      )}

      {aba === 'pedidos' && (
        <div data-testid="loja-aba-pedidos">
          <AvisosPedidos />
          <div style={{ display: 'flex', gap: 6, overflowX: 'auto', marginBottom: 12, paddingBottom: 2 }}>
            {[['novos', t('Novos')], ['aguardando', t('Aguardando pagamento')], ['andamento', t('Em andamento')], ['finalizados', t('Finalizados')], ['cancelados', t('Cancelados')]].map(([id, rot]) => (
              <button key={id} type="button" data-testid={`pedidos-grupo-${id}`} aria-pressed={grupo === id} onClick={() => setGrupo(id)} style={{ flex: '0 0 auto', border: grupo === id ? `1px solid ${K.PURPLE}` : `1px solid ${LINHA}`, background: grupo === id ? K.PURPLE : 'var(--k-white-bg,white)', color: grupo === id ? '#fff' : TEXTO, borderRadius: 999, padding: '8px 14px', fontSize: 13, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>{rot} <span data-testid={`pedidos-contagem-${id}`}>({grupos[id].length})</span></button>
            ))}
            <button type="button" data-testid="pedidos-atualizar" onClick={() => carregarTudo(true)} style={{ ...miniBtn(), flex: '0 0 auto' }}>{t('Atualizar')}</button>
            {naoVistosN > 0 && <button type="button" data-testid="pedidos-marcar-vistos" onClick={() => verIds(L.naoVistos(pedidos).map((x) => x.id))} style={{ ...miniBtn(), flex: '0 0 auto' }}>{t('Marcar todos como vistos')}</button>}
          </div>
          {!lista.length ? (
            <K.EmptyState titulo={grupo === 'novos' ? t('Nenhum pedido novo') : t('Nenhum pedido aqui')} texto={!loja ? t('Crie sua loja para começar a receber pedidos.') : t('Quando um cliente fizer um pedido na loja, ele aparece aqui.')} acao={!loja ? t('Criar minha loja') : undefined} onAcao={!loja ? () => setAba('loja') : undefined} />
          ) : lista.map((p) => <CartaoPedido key={p.id} p={p} loja={loja} onStatus={mudarStatus} onPago={marcarPago} onVisto={verIds} ocupado={ocupado} />)}
        </div>
      )}
    </div>
  );
}
