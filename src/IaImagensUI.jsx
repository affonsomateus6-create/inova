// "IA de Imagens" no cadastro de produto: identifica o tipo do produto na foto, deixa escolher modelo/pose/cenário/estilo (ou só o fundo do produto),
// mostra a prévia grande, compara com o original, guarda as versões e devolve a escolhida para o formulário (que mantém a original e atualiza a loja).
// Recebe o tradutor (t) e os estilos do app por props: não depende do resto do App.jsx. A chamada ao servidor vem por `servico`.
// Regras: nada é salvo aqui — só `onUsar`/`onGuardar` (ação explícita da pessoa) devolvem a imagem; imagem com falha nunca vira versão.
import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, X, Camera, Image as IconeImagem, Download, RefreshCw, Check, ThumbsUp, ThumbsDown } from 'lucide-react';
import * as F from './fotoProfissionalLogica.js';
import { ExemploEstilo } from './iaExemplos.jsx';

const MUDO = 'var(--k-8a84a0-text,#8A84A0)'; const LINHA = 'var(--k-e4e1f0-line,#E4E1F0)'; const FUNDO = 'var(--k-f6f5fc-bg,#F6F5FC)'; const ERRO = 'var(--k-b0472d-text,#B0472D)'; const OK = 'var(--k-0f6e56-text,#0F6E56)';
const MSGS_GERANDO = ['Analisando o produto…', 'Montando a cena…', 'Criando a imagem…', 'Ajustando os detalhes…', 'Quase pronto…'];
const VOANDO = new Map();   // identificação em andamento por foto (não chama o servidor duas vezes)
const CACHE_ANALISE = new Map();   // foto -> { tipo, genero } (não gasta o limite de novo ao reabrir o painel)
const chaveFoto = (d) => `${String(d || '').length}:${String(d || '').slice(-80)}`;

const CSS = `
@keyframes ia-gira{to{transform:rotate(360deg)}}
@keyframes ia-pulsa{0%,100%{opacity:.55;transform:scale(.96)}50%{opacity:1;transform:scale(1.03)}}
@keyframes ia-brilho{0%{transform:translateX(-120%)}100%{transform:translateX(120%)}}
.ia-gerando-caixa{position:relative;overflow:hidden}
.ia-gerando-caixa::after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 30%,rgba(139,47,245,.28) 50%,transparent 70%);animation:ia-brilho 1.6s ease-in-out infinite}
@media (prefers-reduced-motion:reduce){.ia-gerando-caixa::after,.ia-orbita,.ia-pulso{animation:none!important}}
`;

export function PainelIaImagens({ t, ctx, produto, fonte, galeria = [], servico, comprimir, onFonte, onUsar, onGuardar, onFechar, onPedirPlano, restanteInicial = null }) {
  const { PURPLE, PURPLE_TEXT, btnPrimary, btnGhost } = ctx;
  const chip = (ativo) => ({ border: 'none', borderRadius: 999, padding: '6px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer', background: ativo ? PURPLE : 'var(--k-white-bg,#fff)', color: ativo ? 'white' : 'var(--k-6b6580-text,#6B6580)', boxShadow: ativo ? 'none' : `inset 0 0 0 1px ${LINHA}`, flex: '0 0 auto', fontFamily: 'inherit' });
  const rotulo = { fontSize: 11.5, fontWeight: 800, color: MUDO, textTransform: 'uppercase', letterSpacing: '.04em', margin: '12px 0 6px' };
  const linha = { display: 'flex', gap: 6, flexWrap: 'wrap' };

  const catInicial = F.adivinharCategoria(produto);
  const tipoNome = F.adivinharTipoIA(produto); const genNome = F.adivinharGeneroIA(produto);
  const [op, setOp] = useState(() => F.opcoesPadraoIA(tipoNome, genNome));
  const [cat, setCat] = useState(catInicial); const [estilo, setEstilo] = useState(F.estiloPadraoDaCategoria(catInicial));
  const [doZero, setDoZero] = useState(false);
  const [leitura, setLeitura] = useState(fonte ? 'lendo' : 'sem_foto');   // 'lendo' | 'ia' | 'nome' (palpite pelo nome) | 'sem_foto'
  const tipoManual = useRef(false); const tocou = useRef(false);   // tocou = a pessoa já mexeu nas opções: a leitura da foto não pode desfazer isso
  const [fase, setFase] = useState('idle'); const [erro, setErro] = useState('');
  const [versoes, setVersoes] = useState([]); const [sel, setSel] = useState(-1); const [vista, setVista] = useState('depois'); const [corte, setCorte] = useState(50); const [segurando, setSegurando] = useState(false); const [gostou, setGostou] = useState({});
  const [restantes, setRestantes] = useState(restanteInicial); const [totalCred, setTotalCred] = useState(null); const [saldoLido, setSaldoLido] = useState(false); const [msgI, setMsgI] = useState(0); const [aviso, setAviso] = useState('');
  const idGer = useRef(0); const topo = useRef(null); const variacao = useRef(0);

  // ---- saldo de créditos (consulta ao abrir; não gasta nada) ----
  useEffect(() => {
    if (!servico.creditos) return undefined; let vivo = true;
    Promise.resolve(servico.creditos()).then((r) => { if (!vivo) return; if (r && r.ok) { setTotalCred(r.total); setRestantes(r.restantes); } setSaldoLido(true); }, () => {});
    return () => { vivo = false; };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const semCreditos = totalCred !== null && restantes !== null && restantes !== undefined && restantes <= 0;
  const temTotal = totalCred !== null;

  // ---- identifica o produto na foto (uma vez por foto; falhou => fica o palpite pelo nome) ----
  useEffect(() => {
    if (!fonte) { setLeitura('sem_foto'); return undefined; }
    const k = chaveFoto(fonte); const c = CACHE_ANALISE.get(k);
    if (c) { if (!tipoManual.current) setOp((o) => (tocou.current ? { ...o, tipo: c.tipo } : F.opcoesPadraoIA(c.tipo, c.genero || genNome))); setLeitura('ia'); return undefined; }
    let vivo = true; setLeitura('lendo');
    let chamada = VOANDO.get(k); if (!chamada) { chamada = servico.analisar(fonte); VOANDO.set(k, chamada); const solta = () => VOANDO.delete(k); chamada.then(solta, solta); }
    chamada.then((r) => {
      if (!vivo) return;
      if (r && r.ok && F.TIPOS_IA.some((x) => x.id === r.tipo)) { if (CACHE_ANALISE.size > 20) CACHE_ANALISE.clear(); CACHE_ANALISE.set(k, { tipo: r.tipo, genero: r.genero }); if (!tipoManual.current) setOp((o) => (tocou.current ? { ...o, tipo: r.tipo } : F.opcoesPadraoIA(r.tipo, r.genero || genNome))); setLeitura('ia'); }
      else setLeitura('nome');
    });
    return () => { vivo = false; };
  }, [fonte]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ---- mensagens que giram enquanto gera ----
  useEffect(() => {
    if (fase !== 'gerando') return undefined; setMsgI(0);
    const id = setInterval(() => setMsgI((i) => Math.min(i + 1, MSGS_GERANDO.length - 1)), 4500); return () => clearInterval(id);
  }, [fase]);
  useEffect(() => () => { idGer.current++; }, []);

  const tipo = F.tipoIA(op.tipo); const vestivel = !!tipo.vestir; const modoModelo = op.modo === 'modelo' && vestivel && !doZero;
  const set = (k, v) => { tocou.current = true; setOp((o) => ({ ...o, [k]: v })); };
  const textoRuim = F.textoProibidoIA(op.texto);
  const nomeOk = String((produto && produto.nome) || '').trim().length >= 2;
  const podeCriar = (!!fonte || (doZero && nomeOk)) && !textoRuim && fase !== 'gerando';

  const opcoesEnvio = () => {
    const base = { tipo: op.tipo, finalidade: op.finalidade, texto: F.limparTextoIA(op.texto) };
    if (doZero) return { ...base, modo: 'produto', do_zero: true, nome: String(produto.nome || '').slice(0, 80) };
    if (modoModelo) return { ...base, modo: 'modelo', genero: op.genero, pele: op.pele, cabelo: op.cabelo, pose: op.pose, enquadramento: op.enquadramento, cenario: op.cenario, estilo_foto: op.estilo_foto };
    return { ...base, modo: 'produto' };
  };
  async function gerar(proxima) {
    if (!podeCriar) return;
    if (proxima) variacao.current = (variacao.current + 1) % 10;
    const meu = ++idGer.current; setFase('gerando'); setErro(''); setAviso('');
    const opcoes = opcoesEnvio();
    const r = await servico.gerar(doZero ? null : fonte, { estilo, variacao: variacao.current, opcoes });
    if (meu !== idGer.current) return;   // cancelou ou fechou: descarta
    if (r.ok) {
      setRestantes(r.restantes); if (r.total !== undefined) setTotalCred(r.total);
      setVersoes((v) => { const novo = [...v, { img: r.imagem, rotulo: F.resumoOpcoesIA(opcoes, estilo), proporcao: opcoes.finalidade === 'redes' ? '4 / 5' : '1 / 1' }].slice(-6); setSel(novo.length - 1); return novo; });
      setVista('depois'); setFase('pronto');
    } else { if (r.erro === 'sem_creditos') { setRestantes(0); if (typeof r.total === 'number') setTotalCred(r.total); } setErro(F.mensagemDeErro(r.erro, { limite: r.limite })); setFase('erro'); }
  }
  const cancelar = () => { idGer.current++; setFase(versoes.length ? 'pronto' : 'idle'); setAviso(t('Geração cancelada.')); };
  const atual = sel >= 0 ? versoes[sel] : null;
  // "Descartar": tira ESTA versão da tela (nada é salvo no produto); sem outras versões, volta às opções.
  const descartar = () => { const resto = versoes.filter((_, i) => i !== sel); setVersoes(resto); setGostou({}); setVista('depois'); setSel(resto.length ? resto.length - 1 : -1); setFase(resto.length ? 'pronto' : 'idle'); setAviso(t('Imagem descartada.')); try { topo.current && topo.current.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { /* sem rolagem */ } };
  const trocarFonte = async (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return; const d = await comprimir(f); if (d) { tipoManual.current = false; setDoZero(false); onFonte(d); } };
  const baixar = () => { if (!atual) return; try { const a = document.createElement('a'); a.href = atual.img; a.download = `${String(produto.nome || 'produto').replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 40) || 'produto'}-ia.${/^data:image\/png/.test(atual.img) ? 'png' : 'jpg'}`; document.body.appendChild(a); a.click(); a.remove(); } catch (e) { /* sem download */ } };
  const meta = () => ({ rotulo: atual ? atual.rotulo : '' });
  const mostrando = vista === 'antes' || segurando ? 'original' : 'depois';

  const bt = (id, ativo, rot, onClick, extra = {}) => <button key={id} type="button" data-testid={`produto-fp-${id}`} aria-pressed={ativo} disabled={fase === 'gerando'} style={chip(ativo)} onClick={onClick} {...extra}>{rot}</button>;
  const opcoesLista = (nome, lista, atualId, aoEscolher, prefixo) => (
    <div style={linha}>{lista.map((x) => bt(`${prefixo}-${x.id || 'nenhuma'}`, atualId === x.id, t(x.rotulo), () => aoEscolher(x.id)))}</div>
  );

  return (
    <div data-testid="produto-fp-painel" ref={topo} style={{ marginTop: 10, borderRadius: 14, padding: 12, background: FUNDO, border: `1px solid ${LINHA}` }}>
      <style>{CSS}</style>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <div style={{ fontWeight: 800, fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}><Sparkles size={15} color={PURPLE_TEXT} />{t('IA de Imagens')}
          {temTotal && restantes !== null && restantes !== undefined && <span data-testid="produto-fp-creditos" style={{ marginLeft: 4, fontSize: 11.5, fontWeight: 800, padding: '2px 9px', borderRadius: 99, background: semCreditos ? 'rgba(176,71,45,.12)' : 'rgba(124,58,237,.12)', color: semCreditos ? ERRO : PURPLE_TEXT, whiteSpace: 'nowrap' }}>✦ {restantes}</span>}
        </div>
        <button type="button" data-testid="produto-fp-fechar" aria-label={t('Fechar')} onClick={() => { idGer.current++; onFechar(); }} style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 4, color: MUDO }}><X size={16} /></button>
      </div>
      <div style={{ fontSize: 12, lineHeight: 1.45, color: MUDO, marginTop: 4 }}>{t('A inteligência artificial transforma a foto do seu produto em uma imagem profissional, sem estúdio e sem fotógrafo. A foto original continua guardada.')}</div>

      {/* ---------- 1. foto de partida ---------- */}
      <div data-testid="produto-fp-fonte" style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 12, flexWrap: 'wrap' }}>
        <div style={{ width: 72, height: 72, borderRadius: 12, background: '#fff', border: `1px solid ${LINHA}`, overflow: 'hidden', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {fonte && !doZero ? <img src={fonte} alt={t('Foto de partida')} style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : <Sparkles size={22} color={PURPLE_TEXT} />}
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', flex: 1, minWidth: 0 }}>
          <label style={{ ...btnGhost, padding: '8px 12px', fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}><Camera size={14} />{t('Tirar foto')}<input data-testid="produto-fp-camera" type="file" accept="image/*" capture="environment" onChange={trocarFonte} style={{ display: 'none' }} /></label>
          <label style={{ ...btnGhost, padding: '8px 12px', fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}><IconeImagem size={14} />{t('Galeria')}<input data-testid="produto-fp-galeria-input" type="file" accept="image/*" onChange={trocarFonte} style={{ display: 'none' }} /></label>
        </div>
      </div>
      {galeria.length > 0 && (
        <div data-testid="produto-fp-existentes" style={{ marginTop: 8 }}>
          <div style={{ ...rotulo, margin: '2px 0 6px' }}>{t('Imagens já cadastradas deste produto')}</div>
          <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 2 }}>
            {galeria.map((g) => <button key={g.id} type="button" data-testid={`produto-fp-existente-${g.id}`} aria-pressed={fonte === g.src && !doZero} disabled={fase === 'gerando'} onClick={() => { tipoManual.current = false; setDoZero(false); onFonte(g.src); }} style={{ flex: '0 0 auto', width: 62, border: 'none', background: 'transparent', padding: 0, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'center' }}>
              <span style={{ display: 'block', width: 62, height: 62, borderRadius: 10, overflow: 'hidden', background: '#fff', border: fonte === g.src && !doZero ? `2px solid ${PURPLE}` : `1px solid ${LINHA}` }}><img src={g.src} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /></span>
              <span style={{ display: 'block', fontSize: 10.5, marginTop: 3, color: MUDO, fontWeight: 600 }}>{t(g.rotulo)}</span>
            </button>)}
          </div>
        </div>
      )}
      {!fonte && (
        <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12, marginTop: 10, lineHeight: 1.4, cursor: nomeOk ? 'pointer' : 'not-allowed', opacity: nomeOk ? 1 : 0.6 }}>
          <input type="checkbox" data-testid="produto-fp-zero" checked={doZero} disabled={!nomeOk} onChange={(e) => setDoZero(e.target.checked)} style={{ width: 18, height: 18, accentColor: PURPLE, flexShrink: 0 }} />
          <span>{t('Criar só pelo nome do produto (sem foto). A IA inventa a aparência: use uma foto sempre que puder.')}{!nomeOk && <> <b>{t('Preencha o nome do produto primeiro.')}</b></>}</span>
        </label>
      )}

      {/* ---------- 2. o que a IA reconheceu ---------- */}
      {(fonte || doZero) && (
        <div data-testid="produto-fp-tipo" data-leitura={leitura} style={{ marginTop: 12, background: '#fff', border: `1px solid ${LINHA}`, borderRadius: 12, padding: '9px 11px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
            {leitura === 'lendo' ? <span className="ia-orbita" style={{ width: 14, height: 14, borderRadius: 999, border: `2px solid ${LINHA}`, borderTopColor: PURPLE, display: 'inline-block', animation: 'ia-gira .8s linear infinite' }} /> : <Check size={14} color={OK} />}
            <span data-testid="produto-fp-tipo-texto" style={{ fontWeight: 700 }}>{leitura === 'lendo' ? t('Identificando o produto…') : leitura === 'ia' ? t('Identificamos: {0}', [t(tipo.rotulo)]) : t('Parece ser: {0}', [t(tipo.rotulo)])}</span>
          </div>
          <div style={{ fontSize: 11, color: MUDO, marginTop: 2 }}>{t('Não é isso? Escolha o tipo certo:')}</div>
          <div data-testid="produto-fp-tipos" style={{ display: 'flex', gap: 6, overflowX: 'auto', marginTop: 6, paddingBottom: 2 }}>
            {F.TIPOS_IA.map((x) => bt(`tipo-${x.id}`, op.tipo === x.id, t(x.rotulo), () => { tipoManual.current = true; setOp((o) => ({ ...F.opcoesPadraoIA(x.id, o.genero), texto: o.texto, finalidade: o.finalidade })); }))}
          </div>
        </div>
      )}

      {/* ---------- 3. modo ---------- */}
      <div style={rotulo}>{t('Tipo de imagem')}</div>
      <div style={linha}>
        {bt('modo-produto', !modoModelo, t('Só o produto'), () => set('modo', 'produto'))}
        {bt('modo-modelo', modoModelo, t('Em um modelo'), () => set('modo', 'modelo'), { disabled: fase === 'gerando' || !vestivel || doZero })}
      </div>
      {!vestivel && !doZero && <div data-testid="produto-fp-modelo-aviso" style={{ fontSize: 11.5, color: MUDO, marginTop: 4 }}>{t('Esse tipo de produto é mostrado sozinho. Para ver numa pessoa, escolha roupa, calçado, bolsa ou joia acima.')}</div>}

      {modoModelo ? (
        <div data-testid="produto-fp-opcoes-modelo">
          <div style={rotulo}>{t('Modelo')}</div>
          {opcoesLista('genero', F.GENEROS_IA, op.genero, (v) => set('genero', v), 'genero')}
          <div style={{ fontSize: 11, color: MUDO, margin: '8px 0 4px' }}>{t('Cor de pele')}</div>
          <div style={linha}>{F.PELES_IA.map((x) => <button key={x.id || 'nenhuma'} type="button" data-testid={`produto-fp-pele-${x.id || 'nenhuma'}`} aria-pressed={op.pele === x.id} aria-label={t(x.rotulo)} title={t(x.rotulo)} disabled={fase === 'gerando'} onClick={() => set('pele', x.id)} style={{ width: 34, height: 34, borderRadius: 999, background: x.cor, border: op.pele === x.id ? `3px solid ${PURPLE}` : `1px solid ${LINHA}`, cursor: 'pointer', padding: 0 }} />)}</div>
          <div style={{ fontSize: 11, color: MUDO, margin: '8px 0 4px' }}>{t('Cabelo')}</div>
          {opcoesLista('cabelo', F.CABELOS_IA, op.cabelo, (v) => set('cabelo', v), 'cabelo')}
          <div style={rotulo}>{t('Pose')}</div>
          {opcoesLista('pose', F.POSES_IA, op.pose, (v) => set('pose', v), 'pose')}
          <div style={rotulo}>{t('Enquadramento')}</div>
          {opcoesLista('enq', F.ENQUADRAMENTOS_IA, op.enquadramento, (v) => set('enquadramento', v), 'enq')}
          <div style={rotulo}>{t('Cenário')}</div>
          <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 2 }}>
            {F.CENARIOS_IA.map((c) => { const s = op.cenario === c.id; return (
              <button key={c.id} type="button" data-testid={`produto-fp-cenario-${c.id}`} aria-pressed={s} disabled={fase === 'gerando'} onClick={() => set('cenario', c.id)} style={{ flex: '0 0 auto', width: 78, border: 'none', background: 'transparent', padding: 0, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'center' }}>
                <span style={{ display: 'block', width: 78, height: 56, borderRadius: 12, background: c.fundo, border: s ? `2px solid ${PURPLE}` : `1px solid ${LINHA}` }} />
                <span style={{ display: 'block', fontSize: 11, marginTop: 4, fontWeight: s ? 800 : 600, color: s ? PURPLE_TEXT : MUDO }}>{t(c.rotulo)}</span>
              </button>); })}
          </div>
          <div style={rotulo}>{t('Estilo da fotografia')}</div>
          {opcoesLista('estilofoto', F.ESTILOS_FOTO_IA, op.estilo_foto, (v) => set('estilo_foto', v), 'estilofoto')}
        </div>
      ) : (
        <div data-testid="produto-fp-opcoes-produto">
          <div data-testid="produto-fp-categorias" style={{ display: 'flex', gap: 6, overflowX: 'auto', marginTop: 8, paddingBottom: 2, WebkitOverflowScrolling: 'touch' }}>
            {F.CATEGORIAS_FP.map((c) => bt(`cat-${c.id}`, cat === c.id, t(c.rotulo), () => { if (cat !== c.id) { setCat(c.id); setEstilo(F.estiloPadraoDaCategoria(c.id)); } }))}
          </div>
          <div data-testid="produto-fp-estilos" role="listbox" aria-label={t('Estilo da foto')} style={{ display: 'flex', gap: 8, overflowX: 'auto', marginTop: 8, padding: '2px 2px 6px', WebkitOverflowScrolling: 'touch' }}>
            {F.estilosDaCategoria(cat).map((e) => { const s = estilo === e.id; return (
              <button key={e.id} type="button" role="option" aria-selected={s} data-testid={`produto-fp-estilo-${e.id}`} disabled={fase === 'gerando'} onClick={() => setEstilo(e.id)} style={{ flex: '0 0 auto', width: 92, border: 'none', background: 'transparent', padding: 0, cursor: 'pointer', textAlign: 'center', fontFamily: 'inherit' }}>
                <span style={{ display: 'block', width: 92, height: 92, borderRadius: 14, background: e.fundo, border: s ? `2px solid ${PURPLE}` : `1px solid ${LINHA}`, boxShadow: s ? '0 0 0 3px rgba(124,58,237,.16)' : 'none', position: 'relative', overflow: 'hidden' }}>
                  <ExemploEstilo id={e.id} tamanho={92} />
                  {s && <span style={{ position: 'absolute', right: 5, bottom: 5, width: 18, height: 18, borderRadius: 999, background: PURPLE, color: '#fff', fontSize: 11, fontWeight: 900, lineHeight: '18px' }}>✓</span>}
                </span>
                <span style={{ display: 'block', fontSize: 11, lineHeight: 1.25, marginTop: 5, fontWeight: s ? 800 : 600, color: s ? PURPLE_TEXT : MUDO }}>{t(e.rotulo)}</span>
              </button>); })}
          </div>
        </div>
      )}

      {/* ---------- 4. finalidade e pedido em texto ---------- */}
      <div style={rotulo}>{t('Para que vai usar')}</div>
      {opcoesLista('finalidade', F.FINALIDADES_IA, op.finalidade, (v) => set('finalidade', v), 'finalidade')}
      <div style={rotulo}><label htmlFor="ia-texto">{t('Descreva o que você quer (opcional)')}</label></div>
      <textarea id="ia-texto" data-testid="produto-fp-texto" rows={2} maxLength={F.TEXTO_MAX_IA} value={op.texto} disabled={fase === 'gerando'} onChange={(e) => set('texto', e.target.value)}
        placeholder={t('Ex.: Coloque essa camiseta em um modelo masculino, com calça preta, em um estúdio com fundo branco.')}
        style={{ width: '100%', boxSizing: 'border-box', border: `1.5px solid ${LINHA}`, borderRadius: 12, padding: '9px 12px', fontSize: 13, fontFamily: 'inherit', resize: 'vertical', background: 'var(--k-white-bg,white)', color: 'var(--k-1f1b33-text,#1F1B33)' }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 11, color: MUDO, marginTop: 2 }}><span style={{ minWidth: 0 }}>{t('A IA nunca muda o produto: só o modelo, a pose e o cenário.')}</span><span style={{ flexShrink: 0, whiteSpace: 'nowrap' }}>{op.texto.length}/{F.TEXTO_MAX_IA}</span></div>
      {textoRuim && <div data-testid="produto-fp-texto-erro" role="alert" style={{ marginTop: 6, fontSize: 12, fontWeight: 600, color: ERRO, lineHeight: 1.4 }}>{t(F.mensagemDeErro('texto_invalido'))}</div>}

      {/* ---------- 5. criar / gerando / erro ---------- */}
      {fase !== 'gerando' && <button type="button" data-testid="produto-fp-gerar" disabled={!podeCriar || semCreditos} style={{ ...btnPrimary, marginTop: 12, width: '100%', opacity: podeCriar && !semCreditos ? 1 : 0.55, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }} onClick={() => gerar(versoes.length > 0 && fase !== 'erro')}><Sparkles size={16} />{fase === 'erro' ? t('Tentar de novo') : versoes.length ? t('Criar outra versão') : t('Criar imagem')}{temTotal && !semCreditos && <span data-testid="produto-fp-custo" style={{ opacity: 0.85, fontWeight: 700 }}>(1 ✦)</span>}</button>}
      {semCreditos && fase !== 'gerando' && (
        <div data-testid="produto-fp-sem-creditos" role="status" style={{ marginTop: 10, padding: 12, borderRadius: 12, background: 'rgba(124,58,237,.08)', border: `1px solid ${LINHA}`, textAlign: 'center' }}>
          <div style={{ fontWeight: 800, fontSize: 13 }}>{t('Seus créditos de imagem acabaram')}</div>
          <div style={{ fontSize: 12, color: MUDO, lineHeight: 1.45, marginTop: 3 }}>{t('O plano Avançado libera a IA de Imagens completa.')}</div>
          {onPedirPlano && <button type="button" data-testid="produto-fp-upgrade" style={{ ...btnPrimary, marginTop: 8, width: '100%' }} onClick={onPedirPlano}>{t('Ver planos')}</button>}
        </div>
      )}
      {aviso && fase !== 'gerando' && !atual && <div data-testid="produto-fp-aviso" style={{ marginTop: 6, fontSize: 12, color: MUDO, textAlign: 'center' }}>{aviso}</div>}
      {fase === 'erro' && erro && <div data-testid="produto-fp-erro" role="alert" style={{ marginTop: 8, fontSize: 12, lineHeight: 1.45, fontWeight: 600, color: ERRO }}>{t(erro)}</div>}
      {fase === 'gerando' && (
        <div data-testid="produto-fp-gerando" role="status" aria-live="polite" style={{ marginTop: 12, textAlign: 'center' }}>
          <div className="ia-gerando-caixa" style={{ width: 'min(260px,100%)', aspectRatio: '1 / 1', margin: '0 auto', borderRadius: 16, background: '#fff', border: `1px solid ${LINHA}` }}>
            {fonte && !doZero && <img src={fonte} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', opacity: 0.4, filter: 'blur(2px)' }} />}
            <span className="ia-pulso" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'ia-pulsa 1.8s ease-in-out infinite' }}><Sparkles size={40} color={PURPLE} /></span>
          </div>
          <div data-testid="produto-fp-msg" style={{ fontSize: 13, fontWeight: 800, marginTop: 10 }}>{t(MSGS_GERANDO[msgI])}</div>
          <div style={{ fontSize: 11.5, color: MUDO, marginTop: 2 }}>{t('Pode levar até 40 segundos. Não feche esta tela.')}</div>
          <button type="button" data-testid="produto-fp-cancelar" style={{ ...btnGhost, marginTop: 10, padding: '8px 16px', fontSize: 13 }} onClick={cancelar}>{t('Cancelar')}</button>
        </div>
      )}

      {/* ---------- 6. resultado: prévia grande, comparar, versões e ações ---------- */}
      {atual && fase !== 'gerando' && (
        <div data-testid="produto-fp-resultado" style={{ marginTop: 12 }}>
          <div style={{ display: 'flex', gap: 6, justifyContent: 'center', marginBottom: 8 }}>
            {bt('ver-depois', vista === 'depois', t('Imagem da IA'), () => setVista('depois'))}
            {bt('ver-antes', vista === 'antes', t('Original'), () => setVista('antes'), { disabled: !fonte })}
            {bt('ver-comparar', vista === 'comparar', t('Comparar'), () => setVista('comparar'), { disabled: !fonte })}
          </div>
          {vista === 'comparar' && fonte ? (
            <div data-testid="produto-fp-comparar" style={{ width: 'min(420px,100%)', aspectRatio: atual.proporcao, margin: '0 auto', borderRadius: 16, background: '#fff', border: `1px solid ${LINHA}`, position: 'relative', overflow: 'hidden', userSelect: 'none' }}>
              <img src={atual.img} alt={t('Imagem da IA')} draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }} />
              <img data-testid="produto-fp-comparar-original" src={fonte} alt={t('Original')} draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', background: '#fff', clipPath: `inset(0 ${100 - corte}% 0 0)` }} />
              <span style={{ position: 'absolute', top: 0, bottom: 0, left: `${corte}%`, width: 2, background: PURPLE, boxShadow: '0 0 0 1px rgba(255,255,255,.7)' }} />
              <span style={{ position: 'absolute', top: 8, left: 8, background: 'rgba(20,16,40,.72)', color: '#fff', fontSize: 11, fontWeight: 800, borderRadius: 999, padding: '3px 10px' }}>{t('Original')}</span>
              <span style={{ position: 'absolute', top: 8, right: 8, background: PURPLE, color: '#fff', fontSize: 11, fontWeight: 800, borderRadius: 999, padding: '3px 10px' }}>{t('Depois')}</span>
              <input type="range" min="0" max="100" value={corte} data-testid="produto-fp-slider" aria-label={t('Comparar original e imagem da IA')} onChange={(e) => setCorte(Number(e.target.value))} style={{ position: 'absolute', left: 0, right: 0, bottom: 8, width: '100%', accentColor: PURPLE }} />
            </div>
          ) : (
            <div data-testid="produto-fp-preview" role="img" aria-label={t('Imagem criada pela IA')} onContextMenu={(e) => e.preventDefault()}
              onPointerDown={() => setSegurando(true)} onPointerUp={() => setSegurando(false)} onPointerLeave={() => setSegurando(false)} onPointerCancel={() => setSegurando(false)}
              style={{ width: 'min(420px,100%)', aspectRatio: atual.proporcao, margin: '0 auto', borderRadius: 16, background: '#FFFFFF', border: `1px solid ${LINHA}`, position: 'relative', overflow: 'hidden', touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', cursor: 'pointer' }}>
              <img data-testid="produto-fp-imagem" data-mostrando={mostrando} src={mostrando === 'original' && fonte ? fonte : atual.img} alt="" draggable={false} style={{ width: '100%', height: '100%', objectFit: 'contain', pointerEvents: 'none' }} />
              <span style={{ position: 'absolute', top: 8, left: 8, background: mostrando === 'original' ? 'rgba(20,16,40,.72)' : PURPLE, color: '#fff', fontSize: 11, fontWeight: 800, borderRadius: 999, padding: '3px 10px' }}>{mostrando === 'original' ? t('Original') : t('Depois')}</span>
            </div>
          )}
          {vista === 'depois' && fonte && <div style={{ fontSize: 11.5, textAlign: 'center', color: MUDO, marginTop: 6 }}>{t('Segure a imagem para ver o original')}</div>}

          {versoes.length > 1 && (
            <div data-testid="produto-fp-versoes" style={{ display: 'flex', gap: 8, overflowX: 'auto', marginTop: 10, justifyContent: versoes.length < 4 ? 'center' : 'flex-start' }}>
              {versoes.map((v, i) => <button key={i} type="button" data-testid={`produto-fp-versao-${i}`} aria-pressed={sel === i} aria-label={t('Versão {0}', [i + 1])} onClick={() => { setSel(i); setVista('depois'); }} style={{ flex: '0 0 auto', width: 58, height: 58, borderRadius: 10, padding: 0, overflow: 'hidden', cursor: 'pointer', background: '#fff', border: sel === i ? `2px solid ${PURPLE}` : `1px solid ${LINHA}` }}><img src={v.img} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /></button>)}
            </div>
          )}
          <div style={{ fontSize: 11.5, textAlign: 'center', color: MUDO, marginTop: 6 }}>{atual.rotulo}</div>

          <div data-testid="produto-fp-feedback" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 12, paddingTop: 10, borderTop: `1px solid ${LINHA}`, fontSize: 12.5, color: MUDO }}>
            <span>{gostou[sel] === 'sim' ? t('Que bom! Fico feliz que gostou.') : gostou[sel] === 'nao' ? t('Obrigado! Toque em "Gerar outra" para tentar de novo.') : t('Gostou do resultado?')}</span>
            {!gostou[sel] && <>
              <button type="button" data-testid="produto-fp-gostei" aria-label={t('Gostei')} onClick={() => setGostou((g) => ({ ...g, [sel]: 'sim' }))} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: PURPLE_TEXT, padding: 4, display: 'inline-flex' }}><ThumbsUp size={18} /></button>
              <button type="button" data-testid="produto-fp-nao-gostei" aria-label={t('Não gostei')} onClick={() => setGostou((g) => ({ ...g, [sel]: 'nao' }))} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: PURPLE_TEXT, padding: 4, display: 'inline-flex' }}><ThumbsDown size={18} /></button>
            </>}
          </div>
          <button type="button" data-testid="produto-fp-usar" style={{ ...btnPrimary, width: '100%', marginTop: 10, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }} onClick={() => onUsar(atual.img, meta())}><Check size={17} />{t('Usar no produto')}</button>
          <button type="button" data-testid="produto-fp-descartar" style={{ display: 'block', width: '100%', border: 'none', background: 'transparent', cursor: 'pointer', color: MUDO, fontWeight: 600, fontSize: 14, padding: '12px 0 4px' }} onClick={descartar}>{t('Descartar')}</button>
          <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
            <button type="button" data-testid="produto-fp-outra" style={{ ...btnGhost, flex: '1 1 130px', padding: '9px 12px', fontSize: 12.5, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }} onClick={() => gerar(true)}><RefreshCw size={14} />{t('Gerar outra')}</button>
            <button type="button" data-testid="produto-fp-guardar" style={{ ...btnGhost, flex: '1 1 130px', padding: '9px 12px', fontSize: 12.5 }} onClick={() => { onGuardar(atual.img, meta()); setAviso(t('Guardada na galeria do produto. A foto principal continua a mesma.')); }}>{t('Guardar na galeria')}</button>
            <button type="button" data-testid="produto-fp-baixar" style={{ ...btnGhost, flex: '1 1 90px', padding: '9px 12px', fontSize: 12.5, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }} onClick={baixar}><Download size={14} />{t('Baixar')}</button>
            <button type="button" data-testid="produto-fp-mudar-opcoes" style={{ ...btnGhost, flex: '1 1 130px', padding: '9px 12px', fontSize: 12.5 }} onClick={() => { try { topo.current && topo.current.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { /* sem rolagem */ } }}>{t('Mudar opções')}</button>
          </div>
          {aviso && <div data-testid="produto-fp-aviso" role="status" style={{ marginTop: 8, fontSize: 12, color: OK, fontWeight: 700, textAlign: 'center' }}>{aviso}</div>}
        </div>
      )}

      <div style={{ fontSize: 11, lineHeight: 1.45, color: MUDO, marginTop: 10 }}>{t('Imagem feita por IA: confira se a cor, a estampa e os detalhes ficaram iguais ao produto real.')}{restantes !== null && restantes !== undefined && (temTotal ? <> {t('Você ainda tem {0} de {1} créditos de imagem.', [restantes, totalCred])}</> : <> {t('Você ainda pode gerar {0} foto(s) hoje.', [restantes])}</>)}</div>
    </div>
  );
}
