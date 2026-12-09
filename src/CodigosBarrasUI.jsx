// =====================================================================================================================
// INTERFACE do módulo de códigos de barras e etiquetas do INOVA (dentro de Produtos):
//   1) Escanear produto  2) Gerar código de barras  3) Imprimir etiquetas  4) Consultar produtos
// + o caixa com leitor (carrinho). As regras (achar produto, entrada, carrinho, venda) ficam em estoqueCodigos.js; o desenho dos
// códigos em codigoBarras.js. Aqui só tem tela. Os estilos e componentes comuns do app chegam por usarKit() (chamado em App.jsx).
// =====================================================================================================================
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { limparCodigo, codigoValido, desenharCodigo, barrasSvg, MODULO_MIN_MM, pareceGtinComErro, tipoDoCodigo } from './codigoBarras.js';
import { MODELO_PADRAO, TAM_TEXTO, FONTES, normalizarModelo, validarModelo, LIMITES } from './modeloEtiqueta.js';
import { lerImagemCinza, rgbaParaCinza } from './leitorImagem.js';
import { recursoLiberado, pedirPlano } from './planoRecursos.js';
import { LimiteFiadoPainel } from './LimiteFiadoUI.jsx';
import { acharPorCodigo, codigoDeBarrasDe, validarBarcode, gerarCodigoParaProduto, comCodigo, codigosRepetidos, carrinhoAdicionar, carrinhoAlterar, carrinhoRemover, carrinhoResumo, FORMAS_CAIXA } from './estoqueCodigos.js';

let K = {};   // kit do app: T, brl, Modal, Field, inputStyle, btnPrimary, btnGhost, PURPLE, PURPLE_TEXT, PURPLE_SOFT, PixPaymentFlow
export const usarKit = (k) => { K = k; };
const t = (a, b) => K.T(a, b);
const novoId = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
const MUDO = 'var(--k-8a84a0-text,#8A84A0)'; const TEXTO = 'var(--k-1f1b33-text,#1F1B33)'; const LINHA = 'var(--k-f0eefa-line,#F0EEFA)'; const ERRO = 'var(--k-b0472d-text,#B0472D)'; const ERRO_BG = 'var(--k-faece7-bg,#FAECE7)';
const OK = 'var(--k-0f6e56-text,#0F6E56)'; const OK_BG = 'var(--k-e1f5ee-bg,#E1F5EE)'; const AVISO = 'var(--k-8a6b1f-text,#8A6B1F)'; const AVISO_BG = 'var(--k-fff8e8-bg,#FFF8E8)';
const caixa = (extra) => ({ background: 'var(--k-white-bg,white)', border: `1px solid ${LINHA}`, borderRadius: 14, padding: 14, ...extra });
const NOME_TIPO = { EAN13: 'EAN-13', EAN8: 'EAN-8', UPCA: 'UPC-A', CODE128: 'Code 128' };

// ---------------- ícones simples (sem depender de pacote) ----------------
const Svg = ({ children, size = 18, ...r }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...r}>{children}</svg>;
export const IconeBarras = (p) => <Svg {...p}><path d="M3 5v14M7 5v14M11 5v14M15 5v14M19 5v14M21 5v14" strokeWidth="1.6" /><path d="M5 5v14M9 5v14M13 5v14M17 5v14" strokeWidth="2.6" /></Svg>;
const IconeCamera = (p) => <Svg {...p}><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></Svg>;
const IconeMais = (p) => <Svg {...p}><path d="M12 5v14M5 12h14" /></Svg>;
const IconeMenos = (p) => <Svg {...p}><path d="M5 12h14" /></Svg>;
const IconeX = (p) => <Svg {...p}><path d="M6 6l12 12M18 6L6 18" /></Svg>;
const IconeImpressora = (p) => <Svg {...p}><path d="M6 9V3h12v6M6 18H4v-7h16v7h-2M7 14h10v7H7z" /></Svg>;
const IconeLupa = (p) => <Svg {...p}><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4-4" /></Svg>;
const IconeEstoque = (p) => <Svg {...p}><path d="M12 2.5l8.5 4.5v10L12 21.5 3.5 17V7zM3.5 7L12 11.5 20.5 7M12 11.5v10" /></Svg>;

// ---------------- sons/vibração curtos ao ler ----------------
function feedback(ok) {
  try { if (navigator.vibrate) navigator.vibrate(ok ? 40 : [60, 40, 60]); } catch (e) { /* sem vibração */ }
  try { const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = new C(); const o = c.createOscillator(); const g = c.createGain(); o.frequency.value = ok ? 880 : 220; g.gain.value = 0.05; o.connect(g); g.connect(c.destination); o.start(); setTimeout(() => { try { o.stop(); c.close(); } catch (e) { /* ok */ } }, ok ? 90 : 220); } catch (e) { /* sem áudio */ }
}

// ---------------- leitor USB/Bluetooth: ele "digita" o código bem rápido e termina com Enter ----------------
export function useLeitorTeclado(onLido, ativo = true) {
  const ref = useRef(onLido); ref.current = onLido;
  useEffect(() => {
    if (!ativo) return undefined;
    let buf = ''; let ultimo = 0;
    const h = (e) => {
      const el = e.target; const tag = el && el.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (el && el.isContentEditable)) return;   // dentro de um campo, quem trata é o campo
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const agora = Date.now(); if (agora - ultimo > 120) buf = ''; ultimo = agora;   // pausa longa = era uma pessoa digitando, não o leitor
      if (e.key === 'Enter' || e.key === 'Tab') { const c = limparCodigo(buf); buf = ''; if (c.length >= 3) { e.preventDefault(); ref.current(c, 'leitor'); } return; }
      if (e.key && e.key.length === 1) buf += e.key;
    };
    window.addEventListener('keydown', h, true); return () => window.removeEventListener('keydown', h, true);
  }, [ativo]);
}

// ---------------- captura: campo (leitor físico/digitar) + câmera ----------------
// A câmera lê o código de barras que JÁ VEM no produto (EAN-13, EAN-8, UPC-A, Code 128). Motor: o leitor nativo do navegador (BarcodeDetector,
// Chrome/Android) quando existe; senão o leitor próprio em JavaScript (src/leitorImagem.js), que funciona em qualquer navegador, inclusive iPhone/Safari.
const LARG_MAX_JS = 960;   // quadro reduzido para no máx. 960 px de largura antes de decodificar (equilíbrio entre nitidez e velocidade)
const CAMERA_PEDIDO = { width: { ideal: 1280 }, height: { ideal: 720 } };
// modo 'boleto': lê o código de barras do boleto (ITF de 44 dígitos). semCampo: esconde o campo de digitar. validar(c): só aceita leituras que passam (ex.: dígito verificador do boleto).
export function CapturaCodigo({ onLido, ativo = true, compacto = false, autoIniciar = false, modo = 'produto', semCampo = false, validar = null }) {
  const boleto = modo === 'boleto'; const validarRef = useRef(validar); validarRef.current = validar;
  const [texto, setTexto] = useState(''); const [cam, setCam] = useState(!!autoIniciar); const [erroCam, setErroCam] = useState(''); const [cameras, setCameras] = useState([]); const [camId, setCamId] = useState('');
  const [motor, setMotor] = useState(''); const [lanterna, setLanterna] = useState({ ok: false, on: false }); const [piscou, setPiscou] = useState(0); const [aberta, setAberta] = useState(false);
  const videoRef = useRef(null); const trilhaRef = useRef(null); const lidoRef = useRef(onLido); lidoRef.current = onLido;
  useLeitorTeclado((c, o) => lidoRef.current(c, o), ativo);
  const entrar = () => { const c = limparCodigo(texto); setTexto(''); if (c) lidoRef.current(c, 'digitado'); };
  useEffect(() => {
    if (!cam || !ativo) return undefined;
    let parado = false; let stream = null; let timer = null; let ultimo = ''; let ultimaVista = 0; let pendente = null; let quadro = 0;
    setAberta(false); setMotor('');
    // Aceita uma leitura. Leitura "alta" (nativa, ou vista em 2 retas diferentes do mesmo quadro) vale na hora; "baixa" precisa se repetir em outro quadro.
    // O mesmo código só conta de novo depois que SAIU de vista por ~0,8 s (segurar o produto parado na frente da câmera conta uma vez só).
    const aceitar = (c, alta) => {
      if (validarRef.current && !validarRef.current(c)) return;   // leitura que não passa na validação é ignorada: segue procurando
      const agora = Date.now(); const aindaLa = c === ultimo && agora - ultimaVista < 800; if (c === ultimo) ultimaVista = agora; if (aindaLa) return;
      if (!alta) { if (!pendente || pendente.c !== c || agora - pendente.t > 1600) { pendente = { c, t: agora }; return; } pendente = null; }
      ultimo = c; ultimaVista = agora; setPiscou(n => n + 1); lidoRef.current(c, 'camera');
    };
    (async () => {
      try {
        if (typeof location !== 'undefined' && location.protocol === 'http:' && !/^(localhost|127\.|\[::1\])/.test(location.hostname)) { setErroCam('inseguro'); setCam(false); return; }
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { setErroCam(window.isSecureContext === false ? 'inseguro' : 'sem_api'); setCam(false); return; }
        let detector = null;
        if ('BarcodeDetector' in window && !window.__soLeitorJs) {
          try {
            let formatos = boleto ? ['itf'] : ['ean_13', 'ean_8', 'upc_a', 'code_128'];
            try { const sup = await window.BarcodeDetector.getSupportedFormats(); formatos = formatos.filter(f => sup.includes(f)); } catch (e) { /* usa a lista toda */ }
            if (formatos.length) detector = new window.BarcodeDetector({ formats: formatos });
          } catch (e) { detector = null; }
        }
        stream = await navigator.mediaDevices.getUserMedia({ video: camId ? { deviceId: { exact: camId }, ...CAMERA_PEDIDO } : { facingMode: { ideal: 'environment' }, ...CAMERA_PEDIDO }, audio: false });
        if (parado) { stream.getTracks().forEach(x => x.stop()); return; }
        const v = videoRef.current; if (!v) { stream.getTracks().forEach(x => x.stop()); return; }
        v.srcObject = stream; await v.play().catch(() => {});
        const tr = stream.getVideoTracks()[0]; trilhaRef.current = tr || null;
        try {
          const cap = tr && tr.getCapabilities ? tr.getCapabilities() : {};
          if (cap.focusMode && cap.focusMode.includes('continuous')) await tr.applyConstraints({ advanced: [{ focusMode: 'continuous' }] });   // foco automático contínuo, quando o aparelho deixa
          setLanterna({ ok: !!cap.torch, on: false });
        } catch (e) { /* sem controles extras */ }
        try { const l = await navigator.mediaDevices.enumerateDevices(); setCameras(l.filter(d => d.kind === 'videoinput')); } catch (e) { /* sem lista */ }
        setErroCam(''); setMotor(detector ? 'nativo' : 'js'); setAberta(true);
        const canvas = detector ? null : document.createElement('canvas'); const c2d = canvas ? canvas.getContext('2d', { willReadFrequently: true }) : null;
        const volta = async () => {
          if (parado) return; let espera = 120;
          try {
            if (v.readyState >= 2 && v.videoWidth) {
              if (detector) {
                const r = await detector.detect(v);
                if (r && r.length) { const c = limparCodigo(r[0].rawValue); if (c) aceitar(c, true); }
              } else {
                const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
                const esc = Math.min(1, (boleto ? 1280 : LARG_MAX_JS) / v.videoWidth); const w = Math.max(2, Math.round(v.videoWidth * esc)); const h = Math.max(2, Math.round(v.videoHeight * esc));
                if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
                c2d.drawImage(v, 0, 0, w, h);
                const img = c2d.getImageData(0, 0, w, h);
                const r = lerImagemCinza(rgbaParaCinza(img.data, w, h), w, h, { tentarTudo: quadro++ % 3 === 0, ...(boleto ? { soItf: true } : {}) });   // 2 de cada 3 quadros só olham na horizontal (mais leve); o 3º olha em todos os ângulos
                if (r && r.texto) aceitar(limparCodigo(r.texto), r.confianca === 'alta');
                espera = Math.max(100, ((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) * 2);   // no máx. ~1/3 do tempo do aparelho ocupado decodificando
              }
            }
          } catch (e) { /* quadro ruim: tenta o próximo */ }
          timer = setTimeout(volta, espera);
        };
        volta();
      } catch (e) {
        const n = e && e.name;
        setErroCam(n === 'NotAllowedError' || n === 'SecurityError' ? 'permissao' : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'sem_camera' : n === 'NotReadableError' || n === 'AbortError' ? 'ocupada' : 'falha'); setCam(false);
      }
    })();
    return () => { parado = true; if (timer) clearTimeout(timer); if (stream) stream.getTracks().forEach(x => x.stop()); trilhaRef.current = null; setAberta(false); };
  }, [cam, camId, ativo]);
  const alternarLanterna = async () => { const tr = trilhaRef.current; if (!tr) return; const novo = !lanterna.on; try { await tr.applyConstraints({ advanced: [{ torch: novo }] }); setLanterna(l => ({ ...l, on: novo })); } catch (e) { setLanterna({ ok: false, on: false }); } };
  const MSG = { sem_api: t('Este navegador não deixa usar a câmera aqui. Use o leitor ou digite o código.'),
    inseguro: t('A câmera só funciona em conexão segura. Abra o aplicativo pelo endereço que começa com https://.'),
    permissao: t('A câmera foi bloqueada. Libere a permissão da câmera para este site e tente de novo.'), sem_camera: t('Nenhuma câmera foi encontrada neste aparelho.'),
    ocupada: t('A câmera está sendo usada por outro aplicativo. Feche-o e tente de novo.'), falha: t('Não foi possível abrir a câmera. Tente de novo ou use o leitor.') };
  return (
    <div data-testid="captura" style={{ marginBottom: compacto ? 10 : 14 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" data-testid="captura-camera" className="inova-vidro-acao" onClick={() => { setErroCam(''); setCam(c => !c); }} style={{ ...(cam ? K.btnGhost : K.btnPrimary), display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, flex: '1 1 100%', padding: '13px 14px', fontSize: 14.5 }}><IconeCamera size={18} />{cam ? t('Parar câmera') : t('Escanear com a câmera')}</button>
        {!semCampo && <>
        <input className="inova-vidro-campo" data-testid="captura-campo" inputMode="text" autoComplete="off" autoCapitalize="off" spellCheck={false} value={texto} onChange={e => setTexto(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' || e.key === 'Tab') { if (texto) { e.preventDefault(); entrar(); } } }}
          placeholder={t('Aponte o leitor ou digite o código e aperte Enter')} style={{ ...K.inputStyle, flex: '1 1 200px', fontFamily: 'ui-monospace, Menlo, Consolas, monospace' }} />
        <button type="button" data-testid="captura-buscar" className="inova-vidro-acao" onClick={entrar} disabled={!texto.trim()} style={{ ...K.btnPrimary, opacity: texto.trim() ? 1 : 0.5 }}>{t('Buscar')}</button>
        </>}
      </div>
      {erroCam && <div data-testid="captura-erro" role="alert" style={{ marginTop: 8, fontSize: 12.5, color: ERRO, background: ERRO_BG, borderRadius: 10, padding: '8px 12px', lineHeight: 1.45 }}>{MSG[erroCam]}</div>}
      {cam && (
        <div style={{ marginTop: 10 }}>
          <div data-testid="captura-quadro" data-motor={motor} style={{ position: 'relative', borderRadius: 14, overflow: 'hidden', background: '#000', aspectRatio: '4 / 3', maxHeight: compacto ? 240 : 320, width: '100%' }}>
            <video data-testid="captura-video" ref={videoRef} playsInline muted autoPlay style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
            <div aria-hidden="true" key={piscou} style={{ position: 'absolute', left: '8%', right: '8%', top: '30%', bottom: '30%', border: `3px solid ${piscou ? 'rgba(80,220,140,.95)' : 'rgba(255,255,255,.9)'}`, borderRadius: 10, boxShadow: '0 0 0 999px rgba(0,0,0,.30)', transition: 'border-color .4s' }} />
            {lanterna.ok && <button type="button" data-testid="captura-lanterna" className="inova-vidro-sobre" onClick={alternarLanterna} aria-pressed={lanterna.on} style={{ position: 'absolute', right: 8, bottom: 8, border: 'none', borderRadius: 99, padding: '7px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer', background: lanterna.on ? 'rgba(255,216,74,.9)' : undefined, color: lanterna.on ? '#000' : '#fff' }}>{lanterna.on ? t('Lanterna ligada') : t('Lanterna')}</button>}
          </div>
          {cameras.length > 1 && (
            <select data-testid="captura-camera-escolha" value={camId} onChange={e => setCamId(e.target.value)} style={{ ...K.inputStyle, marginTop: 8 }}>
              <option value="">{t('Câmera automática')}</option>
              {cameras.map((c, i) => <option key={c.deviceId || i} value={c.deviceId}>{c.label || t('Câmera {0}', [i + 1])}</option>)}
            </select>
          )}
          <div data-testid="captura-status" style={{ fontSize: 12, color: MUDO, marginTop: 6, lineHeight: 1.45 }}>{aberta ? (boleto ? t('Aponte para as BARRAS do boleto (não para os números), com boa luz, o papel esticado e o código na horizontal. Chegue perto até as barras ocuparem quase toda a largura.') : t('Aponte para o código de barras do produto, com boa luz, a uns 15–25 cm. Lê EAN-13, EAN-8, UPC-A e Code 128.')) : t('Abrindo a câmera…')}</div>
        </div>
      )}
    </div>
  );
}

// ---------------- código de barras desenhado ----------------
export function Barras({ codigo, altura = 56, testid }) {
  const d = useMemo(() => desenharCodigo(codigo), [codigo]);
  if (!d) return <div style={{ fontSize: 12, color: ERRO }}>{t('Este código não pode virar código de barras.')}</div>;
  const b = barrasSvg({ bits: d.bits, silencio: d.silencio });
  return (
    <svg data-testid={testid} data-tipo={d.tipo} role="img" aria-label={`${NOME_TIPO[d.tipo]} ${d.texto}`} viewBox={b.viewBox} preserveAspectRatio="none" shapeRendering="crispEdges" style={{ width: '100%', height: altura, display: 'block', background: '#fff' }}>
      <rect width={b.modulos} height={b.altura} fill="#fff" /><path d={b.path} fill="#000" />
    </svg>
  );
}
const MiniFoto = ({ p, tam = 40 }) => (
  <div style={{ width: tam, height: tam, borderRadius: 10, background: K.PURPLE_SOFT, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', flexShrink: 0, color: K.PURPLE_TEXT }}>
    {p && p.foto ? <img src={p.foto} alt={p.nome} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <IconeEstoque size={Math.round(tam * 0.45)} />}
  </div>
);
const Selo = ({ cor, fundo, children, ...r }) => <span {...r} style={{ display: 'inline-block', fontSize: 10.5, fontWeight: 700, color: cor, background: fundo, borderRadius: 99, padding: '2px 8px', whiteSpace: 'nowrap' }}>{children}</span>;
function seloCodigo(p) {
  if (p.codigoInterno) return <Selo cor={K.PURPLE_TEXT} fundo={K.PURPLE_SOFT}>{t('Código interno')}</Selo>;
  const c = codigoDeBarrasDe(p); if (!c) return <Selo cor={AVISO} fundo={AVISO_BG}>{t('Sem código')}</Selo>;
  const ti = tipoDoCodigo(c); return <Selo cor={MUDO} fundo="var(--k-f6f5fc-bg,#F6F5FC)">{p.barcode ? NOME_TIPO[p.barcodeTipo || ti.tipo] || 'Code 128' : t('Código do cadastro')}</Selo>;
}
const Aviso = ({ tipo = 'erro', children, ...r }) => { const [c, f] = tipo === 'ok' ? [OK, OK_BG] : tipo === 'aviso' ? [AVISO, AVISO_BG] : [ERRO, ERRO_BG]; return <div {...r} role={tipo === 'erro' ? 'alert' : 'status'} style={{ fontSize: 12.5, color: c, background: f, borderRadius: 10, padding: '9px 12px', lineHeight: 1.45, marginBottom: 10 }}>{children}</div>; };
const estoqueCor = (n) => (Number(n) <= 5 ? ERRO : TEXTO);

// =====================================================================================================================
// 1) ESCANEAR PRODUTO (estoque)
// =====================================================================================================================
export function EscanearView({ products, onEntrada, onCadastrar, onEditar, codigoInicial }) {
  const [lido, setLido] = useState(''); const [achados, setAchados] = useState([]); const [escolhido, setEscolhido] = useState(null); const [qtd, setQtd] = useState('1'); const [op, setOp] = useState(novoId);
  const [res, setRes] = useState(null); const [hist, setHist] = useState([]); const [invalido, setInvalido] = useState(''); const inicialFeito = useRef(false);
  const [auto, setAuto] = useState(true); const [sessao, setSessao] = useState({});   // auto: cada leitura PELA CÂMERA soma +1 ao estoque na hora; sessao: quantas vezes cada produto foi lido agora
  function tratar(codigo, origem) {
    const c = limparCodigo(codigo);
    if (c.length < 3 || !codigoValido(c)) { setInvalido(c); setLido(''); setAchados([]); setEscolhido(null); setRes(null); feedback(false); return; }
    const a = acharPorCodigo(products, c);
    setInvalido(''); setLido(c); setAchados(a); setEscolhido(a.length === 1 ? a[0].id : null); setQtd('1'); setOp(novoId()); setRes(null);
    setHist(h => [{ c, nome: a.length === 1 ? a[0].nome : a.length ? t('{0} produtos', [a.length]) : '', ok: a.length > 0, origem, quando: new Date().toTimeString().slice(0, 5) }, ...h].slice(0, 6));
    if (origem === 'camera' && auto && a.length === 1) {   // câmera + produto único: já soma +1 (cada leitura tem seu próprio id de operação, então nada é somado em dobro)
      const r = onEntrada({ produtoId: a[0].id, quantidade: 1, operacaoId: novoId() }); setRes(r);
      if (r && r.ok) setSessao(m => ({ ...m, [a[0].id]: (m[a[0].id] || 0) + 1 })); feedback(!!(r && r.ok));
    } else feedback(a.length > 0);
  }
  useEffect(() => { if (codigoInicial && !inicialFeito.current) { inicialFeito.current = true; tratar(codigoInicial, 'cadastro'); } }, [codigoInicial]);   // eslint-disable-line
  const prod = products.find(p => p.id === escolhido) || null;
  const n = Number(qtd);
  function confirmar() {
    if (!prod || (res && res.ok)) return;
    setRes(onEntrada({ produtoId: prod.id, quantidade: n, operacaoId: op }));
  }
  const ERROS = { quantidade: t('Informe uma quantidade inteira maior que zero.'), quantidade_grande: t('Quantidade grande demais. Confira o número.'), produto: t('Produto não encontrado. Ele pode ter sido apagado.'), operacao: t('Operação inválida. Leia o produto de novo.') };
  return (
    <div data-testid="escanear">
      <div style={{ fontSize: 12.5, color: MUDO, marginBottom: 10, lineHeight: 1.5 }}>{t('Aponte a câmera para o código de barras que já vem no produto. O app reconhece o produto sozinho. Não precisa criar etiqueta.')}</div>
      <label data-testid="escanear-auto-rotulo" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13, fontWeight: 600, marginBottom: 12, cursor: 'pointer', lineHeight: 1.4 }}>
        <input data-testid="escanear-auto" type="checkbox" checked={auto} onChange={e => setAuto(e.target.checked)} style={{ marginTop: 3, width: 18, height: 18, accentColor: 'var(--k-6c4fe0-bg,#6C4FE0)' }} />
        <span>{t('Somar +1 ao estoque a cada leitura pela câmera')}<span style={{ display: 'block', fontWeight: 400, fontSize: 11.5, color: MUDO }}>{t('Desligue se quiser digitar a quantidade antes de confirmar.')}</span></span>
      </label>
      <CapturaCodigo onLido={tratar} />
      {invalido !== '' && <Aviso data-testid="escanear-invalido">{t('Leitura inválida: "{0}". Tente ler de novo.', [invalido])}</Aviso>}
      {lido && achados.length === 0 && (
        <div data-testid="escanear-naoachou" style={caixa({ borderColor: AVISO_BG, background: AVISO_BG })}>
          <div style={{ fontWeight: 800, fontSize: 14, color: AVISO }}>{t('Produto não cadastrado')}</div>
          <div style={{ fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: 15, margin: '6px 0 10px', wordBreak: 'break-all', color: TEXTO }}>{lido}</div>
          {pareceGtinComErro(lido) && <div style={{ fontSize: 12, color: AVISO, marginBottom: 8 }}>{t('Atenção: o dígito verificador deste código não confere. Pode ter sido lido errado.')}</div>}
          <button data-testid="escanear-cadastrar" onClick={() => onCadastrar(lido)} style={{ ...K.btnPrimary, width: '100%' }}>{t('Cadastrar produto com este código')}</button>
        </div>
      )}
      {lido && achados.length > 1 && !prod && (
        <div data-testid="escanear-varios" style={caixa()}>
          <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 8 }}>{t('Mais de um produto usa este código. Escolha:')}</div>
          {achados.map(p => <button key={p.id} data-testid={`escanear-escolher-${p.id}`} onClick={() => setEscolhido(p.id)} style={{ ...K.btnGhost, width: '100%', textAlign: 'left', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 10 }}><MiniFoto p={p} tam={32} />{p.nome}</button>)}
        </div>
      )}
      {prod && (
        <div data-testid="escanear-produto" style={caixa({ borderColor: K.PURPLE_SOFT })}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <MiniFoto p={prod} tam={64} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div data-testid="escanear-nome" style={{ fontWeight: 800, fontSize: 16, lineHeight: 1.25 }}>{prod.nome}</div>
              <div style={{ fontSize: 12, color: MUDO, fontFamily: 'ui-monospace, Menlo, Consolas, monospace', wordBreak: 'break-all' }}>{lido}</div>
              <div style={{ marginTop: 4 }}>{seloCodigo(prod)}</div>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, margin: '12px 0' }}>
            <div style={{ background: 'var(--k-f6f5fc-bg,#F6F5FC)', borderRadius: 12, padding: '10px 12px' }}><div style={{ fontSize: 11, color: MUDO }}>{t('Preço de venda')}</div><div data-testid="escanear-preco" style={{ fontWeight: 800, fontSize: 17, color: K.PURPLE_TEXT }}>{K.brl(prod.valorVenda)}</div></div>
            <div style={{ background: 'var(--k-f6f5fc-bg,#F6F5FC)', borderRadius: 12, padding: '10px 12px' }}><div style={{ fontSize: 11, color: MUDO }}>{t('Em estoque')}</div><div data-testid="escanear-estoque" style={{ fontWeight: 800, fontSize: 17, color: estoqueCor(prod.estoque) }}>{Number(prod.estoque) || 0}</div></div>
          </div>
          {res && res.ok && (
            <Aviso tipo="ok" data-testid="escanear-ok">{res.repetida ? t('Esta entrada já tinha sido registrada. Nada foi somado de novo.') : t('Entrada registrada: +{0}. Estoque de {1} para {2}.', [n, res.estoqueAntes, res.estoqueDepois]) + ((sessao[prod.id] || 0) > 1 ? ' ' + t('Lido {0} vezes agora.', [sessao[prod.id]]) : '')}</Aviso>
          )}
          {res && !res.ok && <Aviso data-testid="escanear-erro">{ERROS[res.erro] || t('Não foi possível registrar a entrada.')}</Aviso>}
          {!(res && res.ok) ? (
            <>
              <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--k-6b6580-text,#6B6580)', marginBottom: 6 }}>{t('Quantidade que está entrando')}</div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <button type="button" aria-label={t('Menos')} onClick={() => setQtd(String(Math.max(1, (Number(qtd) || 1) - 1)))} style={{ ...K.btnGhost, padding: 12 }}><IconeMenos size={16} /></button>
                <input data-testid="escanear-qtd" type="number" inputMode="numeric" min="1" step="1" value={qtd} onChange={e => setQtd(e.target.value)} style={{ ...K.inputStyle, textAlign: 'center', fontWeight: 800, fontSize: 18 }} />
                <button type="button" aria-label={t('Mais')} onClick={() => setQtd(String((Number(qtd) || 0) + 1))} style={{ ...K.btnGhost, padding: 12 }}><IconeMais size={16} /></button>
              </div>
              <button data-testid="escanear-confirmar" onClick={confirmar} style={{ ...K.btnPrimary, width: '100%', marginTop: 12 }}>{t('Adicionar ao estoque')}</button>
            </>
          ) : (
            <button data-testid="escanear-outra" onClick={() => { setRes(null); setQtd('1'); setOp(novoId()); }} style={{ ...K.btnGhost, width: '100%' }}>{t('Registrar outra entrada deste produto')}</button>
          )}
          <button data-testid="escanear-editar" onClick={() => onEditar(prod)} style={{ border: 'none', background: 'none', color: K.PURPLE_TEXT, fontWeight: 700, fontSize: 12.5, cursor: 'pointer', padding: '10px 0 0' }}>{t('Abrir cadastro do produto')}</button>
        </div>
      )}
      {hist.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: MUDO, marginBottom: 6 }}>{t('Últimas leituras')}</div>
          {hist.map((h, i) => (
            <div key={i} data-testid="escanear-hist" style={{ display: 'flex', gap: 8, fontSize: 12, padding: '5px 0', borderTop: `1px solid ${LINHA}`, color: h.ok ? TEXTO : AVISO }}>
              <span style={{ color: MUDO }}>{h.quando}</span><span style={{ fontFamily: 'ui-monospace, Menlo, Consolas, monospace' }}>{h.c}</span><span style={{ flex: 1, textAlign: 'right', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{h.nome || t('não cadastrado')}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// =====================================================================================================================
// 2) GERAR CÓDIGO DE BARRAS (códigos internos Code 128)
// =====================================================================================================================
export function GerarView({ products, onGerar, onGerarLote, onImprimir }) {
  const [busca, setBusca] = useState(''); const [filtro, setFiltro] = useState('sem'); const [recente, setRecente] = useState(null); const [confirmaLote, setConfirmaLote] = useState(false); const [erro, setErro] = useState('');
  const semCodigo = products.filter(p => !codigoDeBarrasDe(p));
  const termo = busca.trim().toLowerCase();
  const lista = products.filter(p => (filtro === 'sem' ? !codigoDeBarrasDe(p) : true) && (!termo || p.nome.toLowerCase().includes(termo) || codigoDeBarrasDe(p).toLowerCase().includes(termo)));
  function gerar(p) {
    setErro(''); const r = onGerar(p.id);
    if (r && r.ok) setRecente({ id: p.id, nome: p.nome, codigo: r.codigo });
    else setErro(r && r.erro === 'ja_tem' ? t('Este produto já tem código de barras.') : r && r.erro === 'esgotado' ? t('Não foi possível gerar um código novo. Tente de novo.') : t('Não foi possível gerar o código.'));
  }
  function lote() { const r = onGerarLote(semCodigo.map(p => p.id)); setConfirmaLote(false); setRecente(null); setErro(''); if (r) setFiltro('com'); }
  return (
    <div data-testid="gerar">
      <div style={{ fontSize: 12.5, color: MUDO, marginBottom: 12, lineHeight: 1.5 }}>{t('Para produtos que não têm código de barras de fábrica. O INOVA cria um código interno exclusivo da sua empresa (Code 128, começa com INV). Não é um código oficial de fabricante.')}</div>
      {recente && (
        <div data-testid="gerar-recente" style={caixa({ borderColor: K.PURPLE_SOFT, marginBottom: 12 })}>
          <div style={{ fontSize: 12, color: OK, fontWeight: 700, marginBottom: 4 }}>{t('Código gerado e salvo no cadastro')}</div>
          <div style={{ fontWeight: 800, fontSize: 15 }}>{recente.nome}</div>
          <div style={{ background: '#fff', borderRadius: 8, padding: '8px 4px 2px', margin: '8px 0', border: `1px solid ${LINHA}` }}><Barras codigo={recente.codigo} altura={64} testid="gerar-barras" /><div data-testid="gerar-codigo" style={{ textAlign: 'center', fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: 14, letterSpacing: '.08em', color: '#000', paddingBottom: 4 }}>{recente.codigo}</div></div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button data-testid="gerar-imprimir" onClick={() => onImprimir([recente.id])} style={{ ...K.btnPrimary, flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}><IconeImpressora size={16} />{t('Imprimir etiqueta')}</button>
            <button onClick={() => setRecente(null)} style={K.btnGhost}>{t('Fechar')}</button>
          </div>
        </div>
      )}
      {erro && <Aviso data-testid="gerar-erro">{erro}</Aviso>}
      <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 180px', position: 'relative' }}><span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: MUDO, display: 'flex' }}><IconeLupa size={15} /></span><input className="inova-vidro-campo" data-testid="gerar-busca" value={busca} onChange={e => setBusca(e.target.value)} placeholder={t('Buscar produto')} style={{ ...K.inputStyle, paddingLeft: 34 }} /></div>
        <div style={{ display: 'flex', gap: 6 }}>
          {[['sem', t('Sem código ({0})', [semCodigo.length])], ['com', t('Todos')]].map(([id, nome]) => <button key={id} data-testid={`gerar-filtro-${id}`} onClick={() => setFiltro(id)} style={{ ...(filtro === id ? K.btnPrimary : K.btnGhost), padding: '10px 14px', fontSize: 13 }}>{nome}</button>)}
        </div>
      </div>
      {semCodigo.length > 1 && (
        confirmaLote ? (
          <div style={{ ...caixa({ marginBottom: 10, borderColor: AVISO_BG, background: AVISO_BG }) }}>
            <div style={{ fontSize: 13, marginBottom: 8 }}>{t('Gerar código para os {0} produtos sem código? Os que já têm código não mudam.', [semCodigo.length])}</div>
            <div style={{ display: 'flex', gap: 8 }}><button data-testid="gerar-lote-confirmar" onClick={lote} style={{ ...K.btnPrimary, flex: 1 }}>{t('Sim, gerar')}</button><button onClick={() => setConfirmaLote(false)} style={K.btnGhost}>{t('Cancelar')}</button></div>
          </div>
        ) : <button data-testid="gerar-lote" onClick={() => setConfirmaLote(true)} style={{ ...K.btnGhost, width: '100%', marginBottom: 10 }}>{t('Gerar para todos sem código ({0})', [semCodigo.length])}</button>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {lista.map(p => {
          const c = codigoDeBarrasDe(p);
          return (
            <div key={p.id} data-testid={`gerar-linha-${p.id}`} style={caixa({ display: 'flex', alignItems: 'center', gap: 10, padding: 10 })}>
              <MiniFoto p={p} tam={36} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 13.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.nome}</div>
                <div style={{ fontSize: 11.5, color: MUDO, fontFamily: 'ui-monospace, Menlo, Consolas, monospace' }}>{c || t('Sem código')}</div>
              </div>
              {c ? <button onClick={() => onImprimir([p.id])} style={{ ...K.btnGhost, padding: '8px 12px', fontSize: 12.5 }}>{t('Etiqueta')}</button>
                : <button data-testid={`gerar-btn-${p.id}`} onClick={() => gerar(p)} style={{ ...K.btnPrimary, padding: '8px 12px', fontSize: 12.5 }}>{t('Gerar código de barras')}</button>}
            </div>
          );
        })}
        {lista.length === 0 && <div style={{ textAlign: 'center', padding: 28, color: MUDO, fontSize: 13 }}>{products.length === 0 ? t('Nenhum produto cadastrado.') : filtro === 'sem' && !termo ? t('Todos os produtos já têm código de barras.') : t('Nenhum produto encontrado.')}</div>}
      </div>
    </div>
  );
}

// =====================================================================================================================
// 3) ETIQUETAS DE PRODUTOS
// =====================================================================================================================
export const TAMANHOS = [
  { id: '40x30', nome: '40 × 30 mm (térmica)', w: 40, h: 30, tipo: 'rolo' },
  { id: '50x30', nome: '50 × 30 mm (térmica)', w: 50, h: 30, tipo: 'rolo' },
  { id: '60x40', nome: '60 × 40 mm (térmica)', w: 60, h: 40, tipo: 'rolo' },
  { id: '100x50', nome: '100 × 50 mm (térmica)', w: 100, h: 50, tipo: 'rolo' },
  { id: 'a4-3x7', nome: 'Folha A4 — 21 por folha (63,5 × 38,1 mm)', w: 63.5, h: 38.1, tipo: 'a4', cols: 3, rows: 7 },
  { id: 'a4-40x30', nome: 'Folha A4 — 36 por folha (40 × 30 mm)', w: 40, h: 30, tipo: 'a4', cols: 4, rows: 9 },
  { id: 'custom', nome: 'Tamanho personalizado', tipo: 'rolo' },
];
export const MAX_ETIQUETAS = 1000;
const num1 = (n) => Math.round(n * 100) / 100;

// Uma etiqueta. TODAS as medidas são em mm (a impressão respeita o tamanho físico). Nada é cortado: o texto se encolhe/limita antes de passar da borda.
// `modelo` = jeito escolhido pela empresa (informações, texto, borda, alinhamento) — ver modeloEtiqueta.js. Sem modelo, usa o padrão.
export function Etiqueta({ p, w, h, empresa, modelo }) {
  const mo = modelo || MODELO_PADRAO; const k = TAM_TEXTO[mo.tamanhoTexto] || 1;
  const codigo = codigoDeBarrasDe(p); const d = desenharCodigo(codigo);
  const borW = mo.borda === 'fina' ? 0.25 : mo.borda === 'grossa' ? 0.6 : mo.borda === 'arredondada' ? 0.3 : 0;
  const pad = Math.max(1, Math.min(2, Math.min(w, h) / 20)) + (borW ? 0.4 : 0); const inner = w - 2 * pad - 2 * borW;
  const comNome = !!mo.mostrarNome; const comBarras = !!mo.mostrarCodigo && !!d; const comNumero = !!mo.mostrarNumero && !!d; const comPreco = !!mo.mostrarPreco;
  const comRodape = comNumero || comPreco;
  const nomeFs = Math.max(2.2, Math.min(3.6, h / 9)) * k; const pequeno = Math.max(1.8, Math.min(2.4, h / 14)) * k;
  const soPreco = comPreco && !comNome && !comBarras; const precoBase = soPreco ? Math.min(h * 0.45, inner / 5) : Math.max(3, Math.min(5.5, h / 5.5)) * k;
  const comEmp = !!(mo.mostrarEmpresa && empresa); const empH = comEmp ? pequeno * 1.2 : 0; const gap = 0.6;
  const precoTxt = comPreco ? K.brl(p.valorVenda) : '';
  const codigoW = comNumero ? d.texto.length * pequeno * 0.62 : 0;
  const precoFs = precoTxt ? Math.max(2, Math.min(precoBase, (inner - codigoW - 1 - (mo.precoEstilo === 'destaque' ? 2 : 0)) / (precoTxt.length * 0.6))) : 0;
  const footH = comRodape ? Math.max(precoFs, comNumero ? pequeno : 0) * 1.2 + (mo.precoEstilo === 'destaque' && comPreco ? 0.8 : 0) : 0;
  const gaps = (comBarras ? 2 : 0) * gap;
  let linhas = comBarras ? 2 : Math.max(2, Math.min(4, Math.floor((h - 2 * pad - empH - footH) / (nomeFs * 1.15))));
  let bh = comBarras ? h - 2 * pad - 2 * borW - empH - (comNome ? nomeFs * 1.15 * linhas : 0) - footH - gaps : 0;
  if (comBarras && comNome && bh < 7) { linhas = 1; bh = h - 2 * pad - 2 * borW - empH - nomeFs * 1.15 - footH - gaps; }
  bh = comBarras ? Math.max(4, bh) : 0;
  let m = 0.25; let svg = null;
  if (d && comBarras) { const b = barrasSvg({ bits: d.bits, silencio: d.silencio }); m = inner / b.modulos; m = m >= MODULO_MIN_MM ? Math.floor(m / 0.125) * 0.125 : Math.floor(m * 16) / 16; m = Math.max(m, 0.05); svg = { b, w: b.modulos * m }; }
  const alin = mo.alinhamento === 'centro' ? 'center' : mo.alinhamento === 'direita' ? 'flex-end' : 'flex-start'; const alinTxt = mo.alinhamento === 'centro' ? 'center' : mo.alinhamento === 'direita' ? 'right' : 'left';
  const estPreco = mo.precoEstilo === 'destaque' ? { background: '#000', color: '#fff', padding: '0.3mm 1mm', borderRadius: '0.7mm', fontWeight: 800 } : { fontWeight: mo.precoEstilo === 'normal' ? 400 : 800 };
  const caixa = { width: `${w}mm`, height: `${h}mm`, boxSizing: 'border-box', padding: `${pad}mm`, background: '#fff', color: '#000', display: 'flex', flexDirection: 'column', overflow: 'hidden', fontFamily: FONTES[mo.fonte] || FONTES.sans, lineHeight: 1.15, breakInside: 'avoid', pageBreakInside: 'avoid', border: borW ? `${borW}mm solid #000` : 'none', borderRadius: mo.borda === 'arredondada' ? '2mm' : 0 };
  return (
    <div className="inova-etq" data-testid="etiqueta" data-codigo={codigo} data-modulo={svg ? num1(m * 1000) / 1000 : ''} style={caixa}>
      {comEmp && <div style={{ fontSize: `${pequeno}mm`, height: `${empH}mm`, textTransform: 'uppercase', letterSpacing: '.04em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: 700, textAlign: alinTxt }}>{empresa}</div>}
      {comNome && <div style={{ fontSize: `${nomeFs}mm`, ...(comBarras ? { height: `${nomeFs * 1.15 * linhas}mm` } : { flex: 1, minHeight: 0 }), fontWeight: 700, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: linhas, WebkitBoxOrient: 'vertical', wordBreak: 'break-word', textAlign: alinTxt }}>{p.nome}</div>}
      {comBarras && <div style={{ height: `${bh}mm`, marginTop: `${gap}mm`, marginBottom: `${gap}mm`, display: 'flex', justifyContent: alin }}>
        <svg viewBox={svg.b.viewBox} preserveAspectRatio="none" shapeRendering="crispEdges" style={{ width: `${svg.w}mm`, height: `${bh}mm`, display: 'block' }}><rect width={svg.b.modulos} height={svg.b.altura} fill="#fff" /><path d={svg.b.path} fill="#000" /></svg>
      </div>}
      {!comNome && !comBarras && !comRodape && !comEmp && <div style={{ fontSize: `${pequeno}mm`, alignSelf: 'center' }}>{t('Nada selecionado')}</div>}
      {comRodape && <div style={{ height: `${footH}mm`, display: 'flex', alignItems: 'center', justifyContent: comNumero && comPreco ? 'space-between' : alin, gap: '1mm', overflow: 'hidden', ...(!comNome && !comBarras ? { flex: 1, height: 'auto' } : {}) }}>
        {comNumero && <span style={{ fontFamily: 'Courier New, monospace', fontSize: `${pequeno}mm`, whiteSpace: 'nowrap' }}>{d.texto}</span>}
        {precoTxt && <span style={{ ...estPreco, fontSize: `${precoFs}mm`, whiteSpace: 'nowrap' }}>{precoTxt}</span>}
      </div>}
    </div>
  );
}

function CssImpressao({ tam, w, h }) {
  const css = tam.tipo === 'a4'
    ? '@page { size: A4; margin: 0; }'
    : `@page { size: ${w}mm ${h}mm; margin: 0; }`;
  return <style>{`
    #inova-impressao { display: none; }
    @media print {
      ${css}
      html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; height: auto !important; }
      body > *:not(#inova-impressao) { display: none !important; }
      #inova-impressao { display: block !important; }
      .inova-etq-pag { break-after: page; page-break-after: always; overflow: hidden; }
      .inova-etq-pag:last-child { break-after: auto; page-break-after: auto; }
      .inova-etq { outline: none !important; }
    }`}</style>;
}

// Etiqueta de exemplo para a prévia antes de marcar produtos: usa o primeiro produto com código; sem produto, um modelo claramente de exemplo.
const comCodigoExemplo = (products) => products.find(x => codigoDeBarrasDe(x)) || { nome: 'Nome do produto', valorVenda: 12.9, barcode: '7891000100103' };
export function EtiquetasView({ products, nomeEmpresa, preSelecionados, onGerarCodigo, modelo: modeloSalvo, onModelo }) {
  const [busca, setBusca] = useState('');
  const [sel, setSel] = useState(() => Object.fromEntries((preSelecionados || []).map(id => [id, true])));
  const [qtd, setQtd] = useState(() => Object.fromEntries((preSelecionados || []).map(id => [id, 1])));
  const idsTam = TAMANHOS.map(x => x.id);
  const [mo, setMo] = useState(() => normalizarModelo(modeloSalvo, idsTam));
  const [cw, setCw] = useState(() => String(mo.largura)); const [ch, setCh] = useState(() => String(mo.altura));
  // toda mudança é corrigida (normalizarModelo) e guardada na conta (onModelo) — volta igual depois de sair e entrar
  const mudar = (patch) => { const n = normalizarModelo({ ...mo, ...patch }, idsTam); setMo(n); if (onModelo) onModelo(n); };
  const tamId = mo.tamId; const tam = TAMANHOS.find(x => x.id === tamId) || TAMANHOS[0];
  const w = tam.id === 'custom' ? Math.min(LIMITES.larguraMax, Math.max(LIMITES.larguraMin, Number(String(cw).replace(',', '.')) || 0)) : tam.w; const h = tam.id === 'custom' ? Math.min(LIMITES.alturaMax, Math.max(LIMITES.alturaMin, Number(String(ch).replace(',', '.')) || 0)) : tam.h;
  const exemplo = comCodigoExemplo(products);
  const erroModelo = validarModelo(mo, { temEmpresa: !!nomeEmpresa });
  const comCodigo_ = products.filter(p => codigoDeBarrasDe(p));
  const termo = busca.trim().toLowerCase();
  const lista = products.filter(p => !termo || p.nome.toLowerCase().includes(termo) || (codigoDeBarrasDe(p) || '').toLowerCase().includes(termo));
  const itens = comCodigo_.filter(p => sel[p.id] && Number(qtd[p.id]) > 0).map(p => ({ p, n: Math.min(MAX_ETIQUETAS, Math.floor(Number(qtd[p.id]))) }));
  const total = itens.reduce((a, i) => a + i.n, 0);
  const etiquetas = useMemo(() => { const r = []; for (const { p, n } of itens) for (let i = 0; i < n; i++) r.push(p); return r.slice(0, MAX_ETIQUETAS); }, [JSON.stringify(itens.map(i => [i.p.id, i.n, i.p.nome, i.p.valorVenda]))]);   // eslint-disable-line
  const larguraOk = (() => { if (!mo.mostrarCodigo) return true; const d = etiquetas[0] && desenharCodigo(codigoDeBarrasDe(etiquetas[0])); if (!d) return true; return (w - 2 * Math.max(1, Math.min(2, Math.min(w, h) / 20))) / (d.bits.length + d.silencio * 2) >= 0.19; })();
  // marcar sem quantidade = 1 etiqueta (senão o total ficaria 0 e confundiria)
  const marcar = (id, v) => { setSel(s => ({ ...s, [id]: v })); if (v) setQtd(q => (Number(q[id]) > 0 ? q : { ...q, [id]: 1 })); };  const todosMarcados = comCodigo_.length > 0 && comCodigo_.every(p => sel[p.id]);
  const imprimir = () => { if (total > 0 && !erroModelo) setTimeout(() => window.print(), 30); };
  const porFolha = tam.tipo === 'a4' ? tam.cols * tam.rows : 0;
  const folhas = []; if (porFolha) for (let i = 0; i < etiquetas.length; i += porFolha) folhas.push(etiquetas.slice(i, i + porFolha));
  const seta = (id, delta) => { setQtd(q => ({ ...q, [id]: Math.max(0, (Number(q[id]) || 0) + delta) })); setSel(s => ({ ...s, [id]: true })); };
  return (
    <div data-testid="etiquetas">
      <div style={{ fontSize: 12.5, color: MUDO, marginBottom: 12, lineHeight: 1.5 }}>{t('Escolha os produtos, quantas etiquetas de cada um e o tamanho. Confira a prévia e imprima. Funciona em impressora comum (folha A4) e térmica de etiquetas.')}</div>
      <div data-testid="etq-previa" style={{ background: 'var(--k-f6f5fc-bg,#F6F5FC)', borderRadius: 14, padding: 12, marginBottom: 12, position: 'sticky', top: 0, zIndex: 3, maxHeight: '40vh', overflowY: 'auto', boxShadow: '0 4px 14px rgba(60,40,120,.12)' }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: MUDO, marginBottom: 8 }}>{t('Prévia no tamanho real')} · {w} × {h} mm{tam.tipo === 'a4' ? ' · ' + t('{0} por folha', [porFolha]) : ''}</div>
        {etiquetas.length === 0 ? (
          <div>
            <div style={{ outline: `1px dashed ${MUDO}`, maxWidth: '100%', overflow: 'auto', width: 'fit-content' }}><Etiqueta p={exemplo} w={w} h={h} empresa={nomeEmpresa} modelo={mo} /></div>
            <div data-testid="etq-exemplo" style={{ fontSize: 12, color: MUDO, marginTop: 8 }}>{t('Exemplo de como a etiqueta fica. Marque um produto e informe a quantidade para ver e imprimir as etiquetas de verdade.')}</div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, overflow: 'hidden', maxHeight: 460 }}>
            {etiquetas.slice(0, 6).map((p, i) => <div key={i} style={{ outline: `1px dashed ${MUDO}`, maxWidth: '100%', overflow: 'auto', flexShrink: 0 }}><Etiqueta p={p} w={w} h={h} empresa={nomeEmpresa} modelo={mo} /></div>)}
            {etiquetas.length > 6 && <div style={{ alignSelf: 'center', fontSize: 12.5, color: MUDO }}>{t('+ {0} etiquetas', [etiquetas.length - 6])}</div>}
          </div>
        )}
      </div>
      <div data-testid="etq-personalizar" style={{ border: `1px solid ${LINHA}`, borderRadius: 14, padding: 12, marginBottom: 12, background: 'var(--k-white-bg,white)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <div style={{ fontWeight: 800, fontSize: 14, color: TEXTO }}>{t('Personalizar etiqueta')}</div>
          <button type="button" data-testid="etq-restaurar" onClick={() => { const n = { ...MODELO_PADRAO, tamId: mo.tamId, largura: mo.largura, altura: mo.altura }; setMo(n); if (onModelo) onModelo(n); }} style={{ border: 'none', background: 'none', color: K.PURPLE_TEXT, fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>{t('Voltar ao modelo padrão')}</button>
        </div>
        <div style={{ fontSize: 12, fontWeight: 700, color: MUDO, marginBottom: 6 }}>{t('Tamanho')}</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10 }}>
          <K.Field label={t('Tamanho da etiqueta')}>
            <select data-testid="etq-tamanho" value={tamId} onChange={e => mudar({ tamId: e.target.value })} style={K.inputStyle}>{TAMANHOS.map(x => <option key={x.id} value={x.id}>{t(x.nome)}</option>)}</select>
          </K.Field>
          {tam.id === 'custom' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <K.Field label={t('Largura (mm)')}><input data-testid="etq-largura" type="number" min={LIMITES.larguraMin} max={LIMITES.larguraMax} value={cw} onChange={e => { setCw(e.target.value); mudar({ largura: e.target.value }); }} style={K.inputStyle} /></K.Field>
              <K.Field label={t('Altura (mm)')}><input data-testid="etq-altura" type="number" min={LIMITES.alturaMin} max={LIMITES.alturaMax} value={ch} onChange={e => { setCh(e.target.value); mudar({ altura: e.target.value }); }} style={K.inputStyle} /></K.Field>
            </div>
          )}
        </div>
        <div style={{ fontSize: 12, fontWeight: 700, color: MUDO, margin: '4px 0 6px' }}>{t('O que aparece na etiqueta')}</div>
        <div style={{ display: 'flex', gap: '8px 16px', flexWrap: 'wrap', margin: '0 0 10px' }}>
          {[['etq-nome', 'mostrarNome', t('Nome do produto')], ['etq-preco', 'mostrarPreco', t('Preço')], ['etq-codigo', 'mostrarCodigo', t('Código de barras')], ['etq-numero', 'mostrarNumero', t('Número do código')]].map(([id, campo, rotulo]) => (
            <label key={id} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}><input data-testid={id} type="checkbox" checked={!!mo[campo]} onChange={e => mudar({ [campo]: e.target.checked })} style={{ accentColor: K.PURPLE }} />{rotulo}</label>))}
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, opacity: nomeEmpresa ? 1 : 0.5 }}><input data-testid="etq-empresa" type="checkbox" disabled={!nomeEmpresa} checked={mo.mostrarEmpresa && !!nomeEmpresa} onChange={e => mudar({ mostrarEmpresa: e.target.checked })} style={{ accentColor: K.PURPLE }} />{nomeEmpresa ? t('Mostrar nome da empresa ({0})', [nomeEmpresa]) : t('Nome da empresa (cadastre em Configurações)')}</label>
        </div>
        {erroModelo && <Aviso tipo="aviso" data-testid="etq-erro-modelo">{t(erroModelo)}</Aviso>}
        <div style={{ fontSize: 12, fontWeight: 700, color: MUDO, margin: '4px 0 6px' }}>{t('Aparência')}</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(130px,1fr))', gap: 10 }}>
          <K.Field label={t('Tamanho do texto')}><select data-testid="etq-texto" value={mo.tamanhoTexto} onChange={e => mudar({ tamanhoTexto: e.target.value })} style={K.inputStyle}><option value="pequeno">{t('Pequeno')}</option><option value="medio">{t('Médio')}</option><option value="grande">{t('Grande')}</option></select></K.Field>
          <K.Field label={t('Letra')}><select data-testid="etq-fonte" value={mo.fonte} onChange={e => mudar({ fonte: e.target.value })} style={K.inputStyle}><option value="sans">{t('Simples (Arial)')}</option><option value="serif">{t('Clássica (com serifa)')}</option><option value="mono">{t('Máquina de escrever')}</option></select></K.Field>
          <K.Field label={t('Alinhamento')}><select data-testid="etq-alinhar" value={mo.alinhamento} onChange={e => mudar({ alinhamento: e.target.value })} style={K.inputStyle}><option value="esquerda">{t('Esquerda')}</option><option value="centro">{t('Centralizado')}</option><option value="direita">{t('Direita')}</option></select></K.Field>
          <K.Field label={t('Borda')}><select data-testid="etq-borda" value={mo.borda} onChange={e => mudar({ borda: e.target.value })} style={K.inputStyle}><option value="nenhuma">{t('Sem borda')}</option><option value="fina">{t('Borda fina')}</option><option value="grossa">{t('Borda grossa')}</option><option value="arredondada">{t('Borda arredondada')}</option></select></K.Field>
          <K.Field label={t('Estilo do preço')}><select data-testid="etq-preco-estilo" value={mo.precoEstilo} onChange={e => mudar({ precoEstilo: e.target.value })} style={K.inputStyle}><option value="normal">{t('Normal')}</option><option value="negrito">{t('Negrito')}</option><option value="destaque">{t('Destaque (fundo preto)')}</option></select></K.Field>
        </div>
        <div data-testid="etq-salvo-aviso" style={{ fontSize: 11.5, color: MUDO, marginTop: 8 }}>{t('Suas escolhas ficam salvas nesta conta e valem para as próximas impressões.')}</div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ flex: '1 1 160px', position: 'relative' }}><span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: MUDO, display: 'flex' }}><IconeLupa size={15} /></span><input className="inova-vidro-campo" data-testid="etq-busca" value={busca} onChange={e => setBusca(e.target.value)} placeholder={t('Buscar produto')} style={{ ...K.inputStyle, paddingLeft: 34 }} /></div>
        <button data-testid="etq-todos" onClick={() => { if (todosMarcados) setSel({}); else { setSel(Object.fromEntries(comCodigo_.map(p => [p.id, true]))); setQtd(q => { const n = { ...q }; for (const p of comCodigo_) if (!(Number(n[p.id]) > 0)) n[p.id] = 1; return n; }); } }} style={{ border: 'none', background: 'none', color: K.PURPLE_TEXT, fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>{todosMarcados ? t('Desmarcar todos') : t('Selecionar todos')}</button>
        <button data-testid="etq-estoque" onClick={() => { setQtd(Object.fromEntries(products.map(p => [p.id, Math.max(0, Number(p.estoque) || 0)]))); }} style={{ border: 'none', background: 'none', color: K.PURPLE_TEXT, fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>{t('Usar estoque atual')}</button>
      </div>
      <div style={{ maxHeight: 300, overflowY: 'auto', border: `1px solid ${LINHA}`, borderRadius: 12, marginBottom: 12 }}>
        {lista.map((p, i) => {
          const c = codigoDeBarrasDe(p);
          return (
            <div key={p.id} data-testid={`etq-linha-${p.id}`} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px', borderBottom: i < lista.length - 1 ? `1px solid ${LINHA}` : 'none' }}>
              <input type="checkbox" data-testid={`etq-sel-${p.id}`} disabled={!c} checked={!!sel[p.id] && !!c} onChange={e => marcar(p.id, e.target.checked)} style={{ width: 16, height: 16, accentColor: K.PURPLE, flexShrink: 0 }} />
              <MiniFoto p={p} tam={30} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.nome}</div>
                <div style={{ fontSize: 11, color: MUDO, fontFamily: 'ui-monospace, Menlo, Consolas, monospace' }}>{c || t('Sem código')}</div>
              </div>
              {c ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <button type="button" aria-label={t('Menos')} onClick={() => seta(p.id, -1)} style={{ border: 'none', background: K.PURPLE_SOFT, color: K.PURPLE_TEXT, borderRadius: 8, width: 28, height: 28, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><IconeMenos size={14} /></button>
                  <input data-testid={`etq-qtd-${p.id}`} type="number" min="0" max={MAX_ETIQUETAS} value={qtd[p.id] == null ? '' : qtd[p.id]} placeholder="0" onChange={e => { setQtd(q => ({ ...q, [p.id]: e.target.value })); if (Number(e.target.value) > 0) marcar(p.id, true); }} style={{ width: 52, border: '1.5px solid var(--k-e4e1f0-line,#E4E1F0)', borderRadius: 8, padding: '5px 4px', fontSize: 13, textAlign: 'center', background: 'var(--k-white-bg,white)', color: TEXTO }} />
                  <button type="button" aria-label={t('Mais')} onClick={() => seta(p.id, 1)} style={{ border: 'none', background: K.PURPLE_SOFT, color: K.PURPLE_TEXT, borderRadius: 8, width: 28, height: 28, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><IconeMais size={14} /></button>
                </div>
              ) : <button data-testid={`etq-gerar-${p.id}`} onClick={() => { const r = onGerarCodigo(p.id); if (r && r.ok) { marcar(p.id, true); setQtd(q => ({ ...q, [p.id]: 1 })); } }} style={{ ...K.btnGhost, padding: '6px 10px', fontSize: 12 }}>{t('Gerar código')}</button>}
            </div>
          );
        })}
        {lista.length === 0 && <div style={{ textAlign: 'center', padding: 24, color: MUDO, fontSize: 13 }}>{products.length === 0 ? t('Nenhum produto cadastrado.') : t('Nenhum produto encontrado.')}</div>}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
        <span style={{ fontSize: 12.5, color: MUDO }}>{t('Total de etiquetas')}</span><span data-testid="etq-total" style={{ fontWeight: 800, fontSize: 16, color: K.PURPLE_TEXT }}>{total}</span>
      </div>
      {total > MAX_ETIQUETAS && <Aviso tipo="aviso" data-testid="etq-limite">{t('Máximo de {0} etiquetas por impressão. Imprima em partes.', [MAX_ETIQUETAS])}</Aviso>}
      {!larguraOk && etiquetas.length > 0 && <Aviso tipo="aviso" data-testid="etq-estreita">{t('O código de barras fica muito apertado neste tamanho e pode não ler. Escolha uma etiqueta mais larga.')}</Aviso>}
      <button data-testid="etq-imprimir" onClick={imprimir} disabled={total === 0 || total > MAX_ETIQUETAS || w < 20 || h < 15 || !!erroModelo} style={{ ...K.btnPrimary, width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, opacity: total === 0 || total > MAX_ETIQUETAS || erroModelo ? 0.5 : 1 }}><IconeImpressora size={16} />{t('Imprimir {0} etiquetas', [total])}</button>
      <div style={{ fontSize: 11.5, color: MUDO, marginTop: 8, lineHeight: 1.5 }}>{t('Na janela de impressão: tamanho do papel = o da etiqueta (ou A4), margens "Nenhuma" e escala 100%. Assim nada é cortado nem reduzido.')}</div>
      {typeof document !== 'undefined' && createPortal(
        <div id="inova-impressao" data-testid="impressao">
          <CssImpressao tam={tam} w={w} h={h} />
          {tam.tipo === 'a4'
            ? folhas.map((fo, i) => (
              <div key={i} className="inova-etq-pag" style={{ width: '210mm', height: '297mm', boxSizing: 'border-box', paddingLeft: `${(210 - tam.cols * tam.w) / 2}mm`, paddingTop: `${(297 - tam.rows * tam.h) / 2}mm`, display: 'grid', gridTemplateColumns: `repeat(${tam.cols}, ${tam.w}mm)`, gridAutoRows: `${tam.h}mm`, alignContent: 'start' }}>
                {fo.map((p, j) => <Etiqueta key={j} p={p} w={tam.w} h={tam.h} empresa={nomeEmpresa} modelo={mo} />)}
              </div>))
            : etiquetas.map((p, i) => <div key={i} className="inova-etq-pag" style={{ width: `${w}mm`, height: `${h}mm` }}><Etiqueta p={p} w={w} h={h} empresa={nomeEmpresa} modelo={mo} /></div>)}
        </div>, document.body)}
    </div>
  );
}

// =====================================================================================================================
// 4) CONSULTAR PRODUTOS CADASTRADOS (+ histórico de entradas e saídas)
// =====================================================================================================================
export function ConsultarView({ products, movEstoque, onEditar, onImprimir, onGerarCodigo }) {
  const [busca, setBusca] = useState(''); const [filtro, setFiltro] = useState('todos'); const [aberto, setAberto] = useState(null);
  const repetidos = useMemo(() => codigosRepetidos(products), [products]);
  const idsRepetidos = new Set(repetidos.flatMap(r => r.produtoIds));
  const termo = busca.trim().toLowerCase(); const termoCod = limparCodigo(busca).toLowerCase();
  const lista = products.filter(p => {
    const c = codigoDeBarrasDe(p);
    const passa = filtro === 'todos' ? true : filtro === 'sem' ? !c : filtro === 'etiqueta' ? !!c && p.etiqueta !== false : filtro === 'repetido' ? idsRepetidos.has(p.id) : true;
    if (!passa) return false;
    if (!termo) return true;
    return p.nome.toLowerCase().includes(termo) || (p.categoria || '').toLowerCase().includes(termo) || (!!termoCod && [p.barcode, p.codigoInterno, p.codigo].some(x => limparCodigo(x).toLowerCase().includes(termoCod)));
  });
  const nSem = products.filter(p => !codigoDeBarrasDe(p)).length;
  const histDe = (id) => (movEstoque || []).filter(m => m.produtoId === id).slice().sort((a, b) => String(b.data + (b.hora || '')).localeCompare(String(a.data + (a.hora || '')))).slice(0, 12);
  return (
    <div data-testid="consultar">
      {repetidos.length > 0 && (
        <Aviso tipo="aviso" data-testid="consultar-repetidos">{t('Atenção: {0} código(s) estão em mais de um produto (cadastros antigos). A leitura vai pedir para escolher. Corrija em "Repetidos".', [repetidos.length])}</Aviso>
      )}
      <div style={{ position: 'relative', marginBottom: 10 }}><span style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: MUDO, display: 'flex' }}><IconeLupa size={15} /></span><input className="inova-vidro-campo" data-testid="consultar-busca" value={busca} onChange={e => setBusca(e.target.value)} placeholder={t('Buscar por nome, categoria ou código')} style={{ ...K.inputStyle, paddingLeft: 34 }} /></div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
        {[['todos', t('Todos ({0})', [products.length])], ['etiqueta', t('Com etiqueta')], ['sem', t('Sem código ({0})', [nSem])], ...(repetidos.length ? [['repetido', t('Repetidos')]] : [])].map(([id, nome]) => (
          <button key={id} data-testid={`consultar-filtro-${id}`} onClick={() => setFiltro(id)} style={{ ...(filtro === id ? K.btnPrimary : K.btnGhost), padding: '7px 12px', fontSize: 12.5 }}>{nome}</button>))}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {lista.map(p => {
          const c = codigoDeBarrasDe(p); const h = aberto === p.id ? histDe(p.id) : [];
          return (
            <div key={p.id} data-testid={`consultar-linha-${p.id}`} style={caixa({ padding: 12 })}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <MiniFoto p={p} tam={42} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>{p.nome}</div>
                  <div style={{ fontSize: 11.5, color: MUDO, fontFamily: 'ui-monospace, Menlo, Consolas, monospace', wordBreak: 'break-all' }}>{c || t('Sem código')}</div>
                  <div style={{ marginTop: 3, display: 'flex', gap: 4, flexWrap: 'wrap' }}>{seloCodigo(p)}{idsRepetidos.has(p.id) && <Selo cor={ERRO} fundo={ERRO_BG}>{t('Código repetido')}</Selo>}</div>
                </div>
                <div style={{ textAlign: 'right' }}><div style={{ fontWeight: 800, fontSize: 13, color: estoqueCor(p.estoque) }}>{Number(p.estoque) || 0} {t('em estoque')}</div><div style={{ fontSize: 12, color: MUDO }}>{K.brl(p.valorVenda)}</div></div>
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
                {c ? <button onClick={() => onImprimir([p.id])} style={{ ...K.btnGhost, padding: '6px 12px', fontSize: 12.5 }}>{t('Etiqueta')}</button> : <button data-testid={`consultar-gerar-${p.id}`} onClick={() => onGerarCodigo(p.id)} style={{ ...K.btnPrimary, padding: '6px 12px', fontSize: 12.5 }}>{t('Gerar código de barras')}</button>}
                <button data-testid={`consultar-hist-${p.id}`} onClick={() => setAberto(aberto === p.id ? null : p.id)} style={{ ...K.btnGhost, padding: '6px 12px', fontSize: 12.5 }}>{aberto === p.id ? t('Ocultar histórico') : t('Histórico')}</button>
                <button onClick={() => onEditar(p)} style={{ ...K.btnGhost, padding: '6px 12px', fontSize: 12.5 }}>{t('Editar')}</button>
              </div>
              {aberto === p.id && (
                <div data-testid={`consultar-historico-${p.id}`} style={{ marginTop: 10, borderTop: `1px solid ${LINHA}`, paddingTop: 8 }}>
                  {h.length === 0 ? <div style={{ fontSize: 12.5, color: MUDO }}>{t('Nenhuma entrada ou saída registrada ainda.')}</div> : h.map(m => (
                    <div key={m.id} data-testid="consultar-mov" style={{ display: 'flex', gap: 8, fontSize: 12, padding: '3px 0', alignItems: 'baseline' }}>
                      <span style={{ color: MUDO, minWidth: 92 }}>{m.data ? m.data.split('-').reverse().join('/') : ''} {m.hora || ''}</span>
                      <b style={{ color: m.tipo === 'entrada' ? OK : ERRO }}>{m.tipo === 'entrada' ? '+' : '−'}{m.quantidade}</b>
                      <span style={{ flex: 1, color: MUDO }}>{m.origem === 'leitor' ? t('Leitor') : m.origem === 'pedido' ? t('Pedido ao fornecedor') : m.origem === 'venda' ? t('Venda no caixa') : (m.origem || '')}{m.usuario ? ' · ' + m.usuario : ''}</span>
                      {m.saldoDepois != null && <span style={{ color: MUDO }}>{t('saldo {0}', [m.saldoDepois])}</span>}
                    </div>))}
                </div>
              )}
            </div>
          );
        })}
        {lista.length === 0 && <div style={{ textAlign: 'center', padding: 28, color: MUDO, fontSize: 13 }}>{products.length === 0 ? t('Nenhum produto cadastrado.') : t('Nenhum produto encontrado.')}</div>}
      </div>
    </div>
  );
}

// =====================================================================================================================
// ÁREA "Código de barras" dentro de Produtos: 4 botões + a janela com as 4 telas
// =====================================================================================================================
export const AREAS_CODIGOS = [
  { id: 'escanear', nome: 'Escanear produto', icone: (p) => <IconeCamera {...p} /> },
  { id: 'vender', nome: 'Vender escaneando', icone: (p) => <IconeEstoque {...p} /> },
  { id: 'consultar', nome: 'Consultar produtos cadastrados', icone: (p) => <IconeLupa {...p} /> },
  { id: 'gerar', nome: 'Gerar código de barras', icone: (p) => <IconeBarras {...p} />, extra: true },
  { id: 'etiquetas', nome: 'Imprimir etiquetas', icone: (p) => <IconeImpressora {...p} />, extra: true },
];
export function CodigosHub({ onAbrir }) {
  return (
    <div data-testid="codigos-hub" style={{ background: 'var(--k-white-bg,white)', border: `1px solid ${LINHA}`, borderRadius: 16, padding: 14, marginBottom: 16 }}>
      <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 2, color: TEXTO }}>{t('Código de barras e etiquetas')}</div>
      <div style={{ fontSize: 12, color: MUDO, marginBottom: 10 }}>{t('Aponte a câmera para o código que já vem no produto: o app reconhece, soma no estoque ou monta a conta do cliente.')}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(138px,1fr))', gap: 8 }}>
        {AREAS_CODIGOS.filter(a => !a.extra).map(a => (
          <button key={a.id} data-testid={`hub-${a.id}`} onClick={() => onAbrir(a.id)} style={{ background: K.PURPLE_SOFT, color: K.PURPLE_TEXT, border: 'none', borderRadius: 12, padding: '12px 10px', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12.5, textAlign: 'center', lineHeight: 1.25, fontFamily: 'inherit' }}>
            {a.icone({ size: 22 })}{t(a.nome)}
          </button>))}
      </div>
      <div style={{ marginTop: 10, paddingTop: 8, borderTop: `1px solid ${LINHA}`, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: 11.5, color: MUDO }}>{t('Produto sem código de fábrica?')}</span>
        {AREAS_CODIGOS.filter(a => a.extra).map(a => <button key={a.id} data-testid={`hub-${a.id}`} onClick={() => onAbrir(a.id)} style={{ border: 'none', background: 'none', color: K.PURPLE_TEXT, fontWeight: 700, fontSize: 12, cursor: 'pointer', padding: '4px 2px', fontFamily: 'inherit', textDecoration: 'underline' }}>{t(a.nome)}</button>)}
      </div>
    </div>
  );
}
export function CodigosModulo({ inicial = 'escanear', onClose, ...ctx }) {
  const [aba, setAba] = useState(inicial); const [selEtiquetas, setSelEtiquetas] = useState(ctx.preSelecionados || []);
  useEffect(() => { setAba(inicial); }, [inicial]);
  const irEtiquetas = (ids) => { ctx.guardarEtiquetas(() => { setSelEtiquetas(ids || []); setAba('etiquetas'); }); };
  const abrir = (id) => { if (id === 'etiquetas') irEtiquetas(selEtiquetas); else if ((id === 'escanear' || id === 'vender') && !recursoLiberado('scanner')) pedirPlano('scanner'); else setAba(id); };   // leitor de código de barras = plano Médio ou maior
  return (
    <K.Modal title={t('Código de barras e etiquetas')} onClose={onClose} wide>
      <div role="tablist" className="inova-seg" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
        {AREAS_CODIGOS.map(a => <button key={a.id} role="tab" className="inova-seg-item" data-sel={aba === a.id ? '1' : '0'} aria-selected={aba === a.id} data-testid={`aba-${a.id}`} onClick={() => abrir(a.id)} style={{ ...(aba === a.id ? K.btnPrimary : K.btnGhost), padding: '8px 12px', fontSize: 12.5, whiteSpace: 'nowrap' }}>{t(a.nome)}</button>)}
      </div>
      {aba === 'escanear' && <EscanearView products={ctx.products} onEntrada={ctx.onEntrada} onCadastrar={ctx.onCadastrar} onEditar={ctx.onEditar} codigoInicial={ctx.codigoInicial} />}
      {aba === 'vender' && <CaixaLeitorCorpo products={ctx.products} clients={ctx.clients || []} onFinalizar={ctx.onFinalizarCaixa} limiteFiado={ctx.limiteFiado} pix={ctx.pix} autoIniciar />}
      {aba === 'gerar' && <GerarView products={ctx.products} onGerar={ctx.onGerarCodigo} onGerarLote={ctx.onGerarLote} onImprimir={irEtiquetas} />}
      {aba === 'etiquetas' && <EtiquetasView key={selEtiquetas.join(',')} products={ctx.products} nomeEmpresa={ctx.nomeEmpresa} preSelecionados={selEtiquetas} onGerarCodigo={ctx.onGerarCodigo} modelo={ctx.modeloEtiqueta} onModelo={ctx.onModeloEtiqueta} />}
      {aba === 'consultar' && <ConsultarView products={ctx.products} movEstoque={ctx.movEstoque} onEditar={ctx.onEditar} onImprimir={irEtiquetas} onGerarCodigo={ctx.onGerarCodigo} />}
    </K.Modal>
  );
}

// =====================================================================================================================
// CAMPO "Código de barras" do cadastro de produto (usado dentro do ProductForm)
// =====================================================================================================================
export function CampoCodigoBarras({ form, setForm, products }) {
  const v = validarBarcode(form.barcode, products, form.id); const [lendo, setLendo] = useState(false);
  const lerPelaCamera = (c) => { const cod = limparCodigo(c); if (!cod || !codigoValido(cod)) { feedback(false); return; } feedback(true); setForm({ ...form, barcode: cod, codigoInterno: undefined }); setLendo(false); };
  const gerar = () => { const r = gerarCodigoParaProduto({ ...form }, products, { substituir: !!limparCodigo(form.barcode) }); if (r.ok) setForm(r.produto); };
  return (
    <div data-testid="campo-barcode">
      <K.Field label={t('Código de barras')}>
        <div style={{ display: 'flex', gap: 8 }}>
          <input data-testid="produto-barcode" style={{ ...K.inputStyle, fontFamily: 'ui-monospace, Menlo, Consolas, monospace' }} autoComplete="off" spellCheck={false} placeholder={t('Leia com o leitor, digite ou gere')} value={form.barcode || ''} onChange={e => setForm({ ...form, barcode: e.target.value.replace(/\s+/g, ''), codigoInterno: undefined })} />
          <button type="button" data-testid="produto-gerar-codigo" onClick={gerar} style={{ ...K.btnGhost, padding: '10px 12px', whiteSpace: 'nowrap', fontSize: 13 }}>{form.barcode ? t('Trocar por código novo') : t('Gerar código de barras')}</button>
        </div>
        <button type="button" data-testid="produto-escanear" onClick={() => { if (!recursoLiberado('scanner')) { pedirPlano('scanner'); return; } setLendo(x => !x); }} style={{ ...(lendo ? K.btnGhost : K.btnPrimary), width: '100%', marginTop: 8, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}><IconeCamera size={16} />{lendo ? t('Cancelar leitura') : t('Escanear o código do produto com a câmera')}</button>
        {lendo && <div style={{ marginTop: 8 }}><CapturaCodigo onLido={lerPelaCamera} compacto autoIniciar /></div>}
        {!v.ok && v.erro === 'formato' && <div data-testid="produto-barcode-erro" style={{ fontSize: 12, color: ERRO, marginTop: 6 }}>{t('Use só letras, números e símbolos comuns, sem espaços (até 64 caracteres).')}</div>}
        {!v.ok && v.erro === 'duplicado' && <div data-testid="produto-barcode-erro" style={{ fontSize: 12, color: ERRO, marginTop: 6 }}>{t('Este código já é do produto "{0}". Cada código só pode ter um produto.', [v.produto.nome])}</div>}
        {v.ok && v.aviso === 'digito' && <div style={{ fontSize: 12, color: AVISO, marginTop: 6 }}>{t('O dígito verificador não confere. Se o código for de fábrica, confira se foi digitado certo.')}</div>}
        {v.ok && v.codigo && <div style={{ marginTop: 8, background: '#fff', borderRadius: 8, border: `1px solid ${LINHA}`, padding: '6px 4px 2px' }}><Barras codigo={v.codigo} altura={44} testid="produto-barras" /><div style={{ textAlign: 'center', fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: 12, color: '#000', paddingBottom: 3 }}>{v.codigo}{form.codigoInterno ? ' · ' + t('interno') : ''}</div></div>}
      </K.Field>
    </div>
  );
}
export const barcodeInvalido = (form, products) => !validarBarcode(form.barcode, products, form.id).ok;
export const finalizarFormProduto = (form) => { const r = comCodigo(form, form.barcode); return r; };

// =====================================================================================================================
// CAIXA COM LEITOR: ler adiciona ao carrinho, reler aumenta, altera/remove, e o estoque só baixa quando a venda é CONFIRMADA
// =====================================================================================================================
export function CaixaLeitorCorpo({ products, clients, onFinalizar, pix, limiteFiado, autoIniciar = false }) {
  const [cart, setCart] = useState([]); const [desc, setDesc] = useState(''); const [forma, setForma] = useState('Dinheiro'); const [clienteId, setClienteId] = useState('');
  const [etapa, setEtapa] = useState('carrinho'); const [op, setOp] = useState(novoId); const [msg, setMsg] = useState(null); const [vendido, setVendido] = useState(null); const [escolher, setEscolher] = useState(null); const [ocupado, setOcupado] = useState(false);
  const resumo = carrinhoResumo(cart, products, Number(desc) || 0);
  const ERROS = { estoque: (r) => t('Estoque insuficiente. Disponível: {0}.', [r.disponivel]), sem_preco: () => t('Este produto está sem preço de venda. Cadastre o preço antes.'), produto: () => t('Produto não encontrado.'), quantidade: () => t('Quantidade inválida.'),
    vazio: () => t('O carrinho está vazio.'), fiado_sem_cliente: () => t('Para vender fiado, escolha o cliente.'), limite_fiado: (r) => t('Fiado não registrado: passa {0} do limite de {1}.', [K.brl(r.analise.excesso), K.brl(r.analise.limite)]), forma: () => t('Escolha a forma de pagamento.'), desconto: () => t('Desconto inválido. Não pode ser maior que o total.'), total_zero: () => t('O total da venda precisa ser maior que zero.'), operacao: () => t('Operação inválida. Tente de novo.'), duplicado_no_carrinho: () => t('Produto repetido no carrinho.') };
  const falhou = (r) => setMsg({ tipo: 'erro', texto: (ERROS[r.erro] || (() => t('Não foi possível concluir.')))(r) + (r.nome ? ` (${r.nome})` : '') });
  function adicionar(produtoId) {
    const r = carrinhoAdicionar(cart, products, produtoId, 1); const p = products.find(x => x.id === produtoId);
    if (!r.ok) { setMsg({ tipo: 'erro', texto: (ERROS[r.erro] || ERROS.quantidade)(r) + (p ? ` (${p.nome})` : '') }); feedback(false); return; }
    setCart(r.cart); setMsg({ tipo: 'ok', texto: t('{0}: {1} no carrinho', [p.nome, r.quantidade]) }); feedback(true);
  }
  function lido(codigo) {
    if (etapa !== 'carrinho') return;
    const c = limparCodigo(codigo); if (c.length < 3 || !codigoValido(c)) { setMsg({ tipo: 'erro', texto: t('Leitura inválida: "{0}". Tente ler de novo.', [c]) }); feedback(false); return; }
    const a = acharPorCodigo(products, c);
    if (a.length === 0) { setMsg({ tipo: 'erro', texto: t('Código {0} não cadastrado.', [c]) }); feedback(false); return; }
    if (a.length > 1) { setEscolher(a); return; }
    adicionar(a[0].id);
  }
  function mudarQtd(id, v) { const r = carrinhoAlterar(cart, products, id, v); if (!r.ok) { falhou(r); return; } setCart(r.cart); setMsg(null); }
  function confirmar() {
    if (ocupado) return; setOcupado(true);
    const r = onFinalizar({ cart, desconto: Number(desc) || 0, formaPagamento: forma, clienteId, operacaoId: op });
    setOcupado(false);
    if (!r.ok) { falhou(r); setEtapa('carrinho'); return; }
    setVendido({ total: resumo.total, itens: resumo.itens, repetida: !!r.repetida }); setCart([]); setDesc(''); setMsg(null); setEtapa('ok');
  }
  function novaVenda() { setVendido(null); setOp(novoId()); setEtapa('carrinho'); setForma('Dinheiro'); setClienteId(''); setMsg(null); }
  const fiadoSemCliente = forma === 'Fiado' && !clienteId;
  const analiseLimite = forma === 'Fiado' && clienteId && limiteFiado ? limiteFiado.analisar(clienteId, resumo.total) : null;   // limite de fiado do cliente
  const limiteBarra = !!analiseLimite && !analiseLimite.ok;
  return (
      <div data-testid="caixa">
        {etapa === 'ok' && vendido && (
          <div data-testid="caixa-ok" style={{ textAlign: 'center', padding: '10px 0' }}>
            <div style={{ width: 54, height: 54, borderRadius: 99, background: OK_BG, color: OK, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 10px', fontSize: 28, fontWeight: 800 }}>✓</div>
            <div style={{ fontWeight: 800, fontSize: 18 }}>{vendido.repetida ? t('Esta venda já estava registrada') : t('Venda registrada')}</div>
            <div style={{ color: MUDO, fontSize: 13, margin: '4px 0 14px' }}>{(vendido.itens === 1 ? t('1 item') : t('{0} itens', [vendido.itens]))} · <b data-testid="caixa-ok-total" style={{ color: K.PURPLE_TEXT }}>{K.brl(vendido.total)}</b> · {t('estoque atualizado')}</div>
            <button data-testid="caixa-nova" onClick={novaVenda} style={{ ...K.btnPrimary, width: '100%' }}>{t('Nova venda')}</button>
          </div>
        )}
        {etapa === 'pix' && pix && (
          <K.PixPaymentFlow valor={resumo.total} clienteId={clienteId} itens={resumo.linhas.map(l => ({ produtoId: l.produtoId, quantidade: l.quantidade, desconto: 0 }))} pixKey={pix.pixKey} pixCodigoManual={pix.pixCodigoManual} nomeLoja={pix.nomeLoja} pixCidade={pix.pixCidade} onCancel={() => setEtapa('confirmar')} onConfirmado={confirmar} />
        )}
        {(etapa === 'carrinho' || etapa === 'confirmar') && (
          <>
            {etapa === 'carrinho' && resumo.linhas.length > 0 && (
              <div data-testid="caixa-topo" style={{ position: 'sticky', top: 0, zIndex: 5, background: 'var(--k-white-bg,white)', padding: '8px 2px', marginBottom: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderBottom: `1px solid ${LINHA}` }}>
                <span style={{ fontSize: 13, color: MUDO, fontWeight: 600 }}>{resumo.itens === 1 ? t('1 item') : t('{0} itens', [resumo.itens])}</span>
                <span style={{ fontSize: 13, color: MUDO }}>{t('Total')} <b data-testid="caixa-total-topo" style={{ fontSize: 22, color: K.PURPLE_TEXT, marginLeft: 4 }}>{K.brl(resumo.total)}</b></span>
              </div>
            )}
            {etapa === 'carrinho' && <CapturaCodigo onLido={lido} compacto autoIniciar={autoIniciar} />}
            {msg && <Aviso tipo={msg.tipo === 'ok' ? 'ok' : 'erro'} data-testid="caixa-msg">{msg.texto}</Aviso>}
            {escolher && (
              <div data-testid="caixa-escolher" style={caixa({ marginBottom: 10 })}>
                <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 8 }}>{t('Mais de um produto usa este código. Escolha:')}</div>
                {escolher.map(p => <button key={p.id} onClick={() => { setEscolher(null); adicionar(p.id); }} style={{ ...K.btnGhost, width: '100%', textAlign: 'left', marginBottom: 6 }}>{p.nome} — {K.brl(p.valorVenda)}</button>)}
              </div>
            )}
            <div data-testid="caixa-itens" style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
              {resumo.linhas.length === 0 && <div style={{ textAlign: 'center', padding: '22px 8px', color: MUDO, fontSize: 13, border: `1.5px dashed ${LINHA}`, borderRadius: 12 }}>{t('Carrinho vazio. Leia o código de um produto para começar.')}</div>}
              {resumo.linhas.map(l => (
                <div key={l.produtoId} data-testid={`caixa-linha-${l.produtoId}`} style={caixa({ padding: 10, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' })}>
                  <MiniFoto p={l.produto} tam={38} />
                  <div style={{ flex: '1 1 120px', minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>{l.nome}</div>
                    <div style={{ fontSize: 12, color: MUDO }}>{K.brl(l.unitarioC / 100)} · {t('estoque {0}', [Number(l.produto && l.produto.estoque) || 0])}</div>
                  </div>
                  {etapa === 'carrinho' ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <button type="button" data-testid={`caixa-menos-${l.produtoId}`} aria-label={t('Menos')} onClick={() => mudarQtd(l.produtoId, l.quantidade - 1)} style={{ border: 'none', background: K.PURPLE_SOFT, color: K.PURPLE_TEXT, borderRadius: 8, width: 30, height: 30, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><IconeMenos size={14} /></button>
                      <input data-testid={`caixa-qtd-${l.produtoId}`} type="number" min="0" value={l.quantidade} onChange={e => mudarQtd(l.produtoId, e.target.value === '' ? 0 : Number(e.target.value))} style={{ width: 52, border: '1.5px solid var(--k-e4e1f0-line,#E4E1F0)', borderRadius: 8, padding: '6px 4px', fontSize: 14, textAlign: 'center', fontWeight: 700, background: 'var(--k-white-bg,white)', color: TEXTO }} />
                      <button type="button" data-testid={`caixa-mais-${l.produtoId}`} aria-label={t('Mais')} onClick={() => mudarQtd(l.produtoId, l.quantidade + 1)} style={{ border: 'none', background: K.PURPLE_SOFT, color: K.PURPLE_TEXT, borderRadius: 8, width: 30, height: 30, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><IconeMais size={14} /></button>
                    </div>
                  ) : <b>{l.quantidade}×</b>}
                  <div data-testid={`caixa-sub-${l.produtoId}`} style={{ fontWeight: 800, minWidth: 70, textAlign: 'right' }}>{K.brl(l.subtotalC / 100)}</div>
                  {etapa === 'carrinho' && <button type="button" data-testid={`caixa-remover-${l.produtoId}`} aria-label={t('Remover')} onClick={() => setCart(carrinhoRemover(cart, l.produtoId))} style={{ border: 'none', background: ERRO_BG, color: ERRO, borderRadius: 8, width: 30, height: 30, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><IconeX size={14} /></button>}
                </div>
              ))}
            </div>
            {resumo.linhas.length > 0 && (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: etapa === 'carrinho' ? '1fr 1fr' : '1fr', gap: 10 }}>
                  {etapa === 'carrinho' && <K.Field label={t('Desconto (R$)')}><input data-testid="caixa-desconto" type="number" min="0" step="0.01" inputMode="decimal" value={desc} placeholder="0,00" onChange={e => setDesc(e.target.value)} style={K.inputStyle} /></K.Field>}
                  {etapa === 'carrinho' && <K.Field label={t('Forma de pagamento')}>
                    <select data-testid="caixa-forma" value={forma} onChange={e => setForma(e.target.value)} style={K.inputStyle}>{FORMAS_CAIXA.map(f => <option key={f} value={f}>{f === 'Cartão' ? t('Cartão (já passado na maquininha)') : t(f)}</option>)}</select>
                  </K.Field>}
                </div>
                {etapa === 'carrinho' && (
                  <K.Field label={forma === 'Fiado' ? t('Cliente (obrigatório no fiado)') : t('Cliente (opcional)')}>
                    <select data-testid="caixa-cliente" value={clienteId} onChange={e => setClienteId(e.target.value)} style={K.inputStyle}>
                      <option value="">{forma === 'Fiado' ? t('Escolha o cliente') : t('Cliente avulso (sem cadastro)')}</option>
                      {clients.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
                    </select>
                  </K.Field>
                )}
                {analiseLimite && <LimiteFiadoPainel analise={analiseLimite} t={t} brl={K.brl} prefixo="lf-caixa" podeAumentar={limiteFiado.podeAumentar} onAumentar={(v) => limiteFiado.aumentar(clienteId, v)} />}
                <div style={{ background: 'var(--k-f6f5fc-bg,#F6F5FC)', borderRadius: 12, padding: '12px 14px', marginBottom: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: MUDO }}><span>{resumo.itens === 1 ? t('1 item') : t('{0} itens', [resumo.itens])}</span><span data-testid="caixa-subtotal">{K.brl(resumo.subtotal)}</span></div>
                  {resumo.descontoC > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: MUDO }}><span>{t('Desconto')}</span><span>− {K.brl(resumo.desconto)}</span></div>}
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 20, marginTop: 4 }}><span>{t('Total')}</span><span data-testid="caixa-total" style={{ color: K.PURPLE_TEXT }}>{K.brl(resumo.total)}</span></div>
                </div>
                {etapa === 'carrinho' ? (
                  <button data-testid="caixa-finalizar" disabled={fiadoSemCliente || limiteBarra || resumo.totalC <= 0} onClick={() => { setMsg(null); setEtapa('confirmar'); }} style={{ ...K.btnPrimary, width: '100%', opacity: fiadoSemCliente || limiteBarra || resumo.totalC <= 0 ? 0.5 : 1 }}>{fiadoSemCliente ? t('Escolha o cliente para vender fiado') : limiteBarra ? t('Limite de fiado excedido') : t('Finalizar venda')}</button>
                ) : (
                  <div data-testid="caixa-confirmacao" style={caixa({ borderColor: K.PURPLE_SOFT })}>
                    <div style={{ fontWeight: 800, marginBottom: 6 }}>{t('Confirmar a venda?')}</div>
                    <div style={{ fontSize: 13, color: MUDO, marginBottom: 10, lineHeight: 1.5 }}>{t('{0} itens, total {1}, pagamento: {2}.', [resumo.itens, K.brl(resumo.total), forma === 'Cartão' ? t('Cartão (já passado na maquininha)') : t(forma)])} {t('O estoque só baixa agora, ao confirmar.')}</div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button data-testid="caixa-voltar" onClick={() => setEtapa('carrinho')} style={{ ...K.btnGhost, flex: 1 }}>{t('Voltar')}</button>
                      <button data-testid="caixa-confirmar" disabled={ocupado} onClick={() => (forma === 'Pix' && pix ? setEtapa('pix') : confirmar())} style={{ ...K.btnPrimary, flex: 2 }}>{forma === 'Pix' && pix ? t('Gerar cobrança Pix') : t('Confirmar e registrar')}</button>
                    </div>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
  );
}
export function CaixaLeitorModal({ products, clients, onFinalizar, onClose, pix, limiteFiado }) {
  return <K.Modal title={t('Venda com leitor')} onClose={onClose} wide><CaixaLeitorCorpo products={products} clients={clients} onFinalizar={onFinalizar} limiteFiado={limiteFiado} pix={pix} autoIniciar /></K.Modal>;
}
