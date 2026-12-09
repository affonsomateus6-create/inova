// =====================================================================================================================
// TELA do CAIXA (aba "Caixa"): abrir o caixa com o troco, acompanhar o extrato do turno (hora, descrição, saldo e uma coluna por
// forma de pagamento), adicionar dinheiro, retirar valores, ver o total, conferir os meios de pagamento, contar o dinheiro
// (cédulas e moedas) e fechar o caixa. As regras ficam em caixaLogica.js; aqui só tem tela.
// Os estilos/componentes comuns do app chegam por usarKitCaixa() (chamado em App.jsx).
// =====================================================================================================================
import React, { useState, useMemo, useEffect } from 'react';
import * as C from './caixaLogica.js';
import { MOTIVOS_RETIRADA, MOTIVOS_ENTRADA } from './gestaoLoja.js';

let K = {};   // T, brl, Modal, Field, inputStyle, btnPrimary, btnGhost, PURPLE, PURPLE_TEXT, PURPLE_SOFT, SegTabs, EmptyState, fmtData, uid
export const usarKitCaixa = (k) => { K = k; };
const t = (a, b) => K.T(a, b);
const MUDO = 'var(--k-8a84a0-text,#8A84A0)'; const TEXTO = 'var(--k-1f1b33-text,#1F1B33)'; const LINHA = 'var(--k-f0eefa-line,#F0EEFA)'; const SUAVE = 'var(--k-f6f5fc-bg,#F6F5FC)';
const ERRO = 'var(--k-b0472d-text,#B0472D)'; const ERRO_BG = 'var(--k-faece7-bg,#FAECE7)'; const OK = 'var(--k-0f6e56-text,#0F6E56)'; const OK_BG = 'var(--k-e1f5ee-bg,#E1F5EE)'; const AVISO = 'var(--k-8a6b1f-text,#8A6B1F)'; const AVISO_BG = 'var(--k-fff8e8-bg,#FFF8E8)';
const cartao = (extra) => ({ background: 'var(--k-white-bg,white)', border: `1px solid ${LINHA}`, borderRadius: 16, padding: 16, ...extra });
const mini = (cor = 'var(--k-6b6580-text,#6B6580)', fundo = SUAVE) => ({ border: 'none', background: fundo, color: cor, borderRadius: 8, padding: '6px 10px', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' });
const Aviso = ({ tipo = 'erro', children, ...r }) => <div role={tipo === 'erro' ? 'alert' : undefined} {...r} style={{ fontSize: 12.5, fontWeight: 600, lineHeight: 1.45, borderRadius: 10, padding: '9px 12px', marginBottom: 10, color: tipo === 'erro' ? ERRO : tipo === 'ok' ? OK : AVISO, background: tipo === 'erro' ? ERRO_BG : tipo === 'ok' ? OK_BG : AVISO_BG }}>{children}</div>;
const MSG_ERRO = { valor: () => t('Informe um valor válido (zero ou mais).'), valor_alto: () => t('Esse valor é alto demais. Confira.'), ja_aberto: () => t('Já existe um caixa aberto.'), nao_aberto: () => t('Este caixa já foi fechado.'), hora: () => t('A hora do fechamento não pode ser antes da abertura.') };
const erroTexto = (e) => (MSG_ERRO[e] ? MSG_ERRO[e]() : t('Não foi possível concluir.'));
const nomeForma = (f) => ({ Dinheiro: t('Dinheiro'), Pix: t('Pix'), 'Cartão': t('Cartão'), Fiado: t('Fiado') }[f] || f);
const fmtDH = (d, h) => `${K.fmtData(d)}${h ? ' · ' + h : ''}`;
const sinal = (v) => (v > 0 ? '+' : v < 0 ? '−' : '');
const reaisSinal = (v) => `${sinal(v)}${K.brl(Math.abs(v))}`;

// Ícones do caixa (desenhados aqui para não depender do pacote de ícones)
const ICONES = {
  fechar: '<rect x="4" y="10" width="16" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  abrir: '<rect x="4" y="10" width="16" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 7.5-2"/>',
  total: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/>',
  mais: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
  menos: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
};
const Icone = ({ nome, tam = 22 }) => <svg width={tam} height={tam} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONES[nome] }} />;
const Acao = ({ id, nome, rotulo, onClick, destaque, desligado, dica }) => (
  <button type="button" data-testid={id} disabled={desligado} title={desligado ? dica : undefined} onClick={onClick}
    style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '12px 8px', borderRadius: 14, cursor: desligado ? 'not-allowed' : 'pointer', fontFamily: 'inherit', fontSize: 12, fontWeight: 700, textAlign: 'center', lineHeight: 1.2, minHeight: 78, minWidth: 0, overflowWrap: 'anywhere',
      border: destaque ? 'none' : `1.5px solid ${K.PURPLE_SOFT}`, color: destaque ? 'white' : K.PURPLE_TEXT, opacity: desligado ? 0.45 : 1,
      ...(destaque ? K.btnPrimary : { background: 'var(--k-white-bg,white)' }), ...(destaque ? { padding: '12px 8px', borderRadius: 14, fontSize: 12.5, minHeight: 78 } : {}) }}>
    <Icone nome={nome} />{rotulo}
  </button>
);

function useEstreito(limite = 600) {
  const [e, setE] = useState(() => (typeof window !== 'undefined' ? window.innerWidth < limite : false));
  useEffect(() => { const f = () => setE(window.innerWidth < limite); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, [limite]);
  return e;
}
// Abas do Caixa: 2×2 no celular (com o nome inteiro) e uma linha só nas telas largas.
function Abas({ value, onChange, items }) {
  return (
    <div role="tablist" className="inova-seg" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 4, background: 'var(--k-f0eefa-bg,#F0EEFA)', borderRadius: 12, padding: 4, marginBottom: 16 }}>
      {items.map(([id, label]) => <button key={id} type="button" role="tab" className="inova-seg-item" data-sel={value === id ? '1' : '0'} aria-selected={value === id} onClick={() => onChange(id)} style={{ border: 'none', borderRadius: 9, padding: '10px 8px', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit', background: value === id ? 'var(--k-white-bg,white)' : 'transparent', color: value === id ? K.PURPLE_TEXT : MUDO, boxShadow: value === id ? '0 1px 4px rgba(0,0,0,0.08)' : 'none' }}>{label}</button>)}
    </div>
  );
}
const lerValor = (txt) => C.lerCentavos(txt) / 100;
function CampoDinheiro({ id, valor, onChange, placeholder = '0,00', autoFocus }) {
  return <input data-testid={id} autoFocus={autoFocus} inputMode="decimal" style={K.inputStyle} value={valor} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />;
}

// ---------------------------------------------------------------- módulo principal
export function CaixaModule({ caixas, setCaixas, sales, payments, entradas, retiradas, clients, products, onEntrada, onRetirada, quem = '', notificar }) {
  const [aba, setAba] = useState('atual'); const [modal, setModal] = useState(null); const [detalhe, setDetalhe] = useState(null);
  const [conf, setConf] = useState({ Dinheiro: '', Pix: '', 'Cartão': '' }); const [qtds, setQtds] = useState({});
  const aberto = C.caixaAberto(caixas);
  const dados = useMemo(() => ({ sales, payments, entradas, retiradas, clients, products }), [sales, payments, entradas, retiradas, clients, products]);
  const extrato = useMemo(() => (aberto ? C.montarExtrato(aberto, dados, { caixas }) : null), [aberto, dados, caixas]);
  const anteriores = useMemo(() => C.caixasAnteriores(caixas), [caixas]);
  const avisar = (m) => { if (notificar) notificar(m); };
  const abrir = ({ valorInicial, obs }) => { const r = C.abrirCaixa({ valorInicial, obs, quem }, { caixas, uid: K.uid }); if (r.ok) { setCaixas((cs) => [...cs, r.caixa]); setConf({ Dinheiro: '', Pix: '', 'Cartão': '' }); setQtds({}); avisar(t('Caixa aberto.')); } return r; };
  const fechar = ({ contado, obs }) => { const r = C.fecharCaixa(aberto, { contado, obs }, dados, { caixas }); if (r.ok) { setCaixas((cs) => cs.map((c) => (c.id === aberto.id ? r.caixa : c))); setConf({ Dinheiro: '', Pix: '', 'Cartão': '' }); setQtds({}); setAba('anteriores'); setDetalhe(r.caixa.id); avisar(t('Caixa fechado.')); } return r; };
  const semCaixa = t('Abra o caixa primeiro.');
  return (
    <div data-testid="caixa">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.02em', color: TEXTO }}>{t('Caixa')}</div>
        <span data-testid="caixa-status" data-aberto={aberto ? '1' : '0'} style={{ fontSize: 12, fontWeight: 700, borderRadius: 99, padding: '6px 12px', color: aberto ? OK : MUDO, background: aberto ? OK_BG : SUAVE }}>
          {aberto ? t('Aberto desde {0}', [fmtDH(aberto.abertoData, aberto.abertoHora)]) : t('Caixa fechado')}
        </span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8, marginBottom: 14 }}>
        {aberto ? <Acao id="caixa-fechar" nome="fechar" rotulo={t('Fechar caixa')} destaque onClick={() => setModal('fechar')} /> : <Acao id="caixa-abrir" nome="abrir" rotulo={t('Abrir caixa')} destaque onClick={() => setModal('abrir')} />}
        <Acao id="caixa-total" nome="total" rotulo={t('Ver total')} desligado={!aberto} dica={semCaixa} onClick={() => setModal('total')} />
        <Acao id="caixa-entrada" nome="mais" rotulo={t('Adicionar dinheiro')} desligado={!aberto} dica={semCaixa} onClick={() => setModal('entrada')} />
        <Acao id="caixa-retirada" nome="menos" rotulo={t('Retirar valores')} desligado={!aberto} dica={semCaixa} onClick={() => setModal('retirada')} />
      </div>
      <Abas value={aba} onChange={setAba} items={[['atual', t('Caixa atual')], ['anteriores', t('Caixas anteriores')], ['conferir', t('Conferir pagamento')], ['contador', t('Contador de dinheiro')]]} />
      {aba === 'atual' && <CaixaAtual aberto={aberto} extrato={extrato} anterior={anteriores[0]} onAbrir={() => setModal('abrir')} />}
      {aba === 'anteriores' && <CaixasAnteriores lista={anteriores} aberto={aberto} detalhe={detalhe} setDetalhe={setDetalhe} />}
      {aba === 'conferir' && <ConferirMeios aberto={aberto} extrato={extrato} conf={conf} setConf={setConf} onFechar={() => setModal('fechar')} />}
      {aba === 'contador' && <ContadorDinheiro qtds={qtds} setQtds={setQtds} aberto={aberto} onUsar={(v) => { setConf((c) => ({ ...c, Dinheiro: String(v).replace('.', ',') })); avisar(t('Valor levado para o fechamento.')); }} onFechar={() => setModal('fechar')} />}
      {modal === 'abrir' && <AbrirModal onAbrir={(d) => { const r = abrir(d); if (r.ok) { setModal(null); setAba('atual'); } return r; }} onClose={() => setModal(null)} />}
      {modal === 'fechar' && aberto && extrato && <FecharModal aberto={aberto} totais={extrato.totais} confInicial={conf} onFechar={(d) => { const r = fechar(d); if (r.ok) setModal(null); return r; }} onContador={() => { setModal(null); setAba('contador'); }} onClose={() => setModal(null)} />}
      {modal === 'total' && aberto && extrato && <TotalModal aberto={aberto} totais={extrato.totais} onClose={() => setModal(null)} />}
      {modal === 'entrada' && <MovimentoModal tipo="entrada" onSalvar={onEntrada} onClose={() => setModal(null)} />}
      {modal === 'retirada' && <MovimentoModal tipo="retirada" onSalvar={onRetirada} onClose={() => setModal(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------- Caixa atual: totais + extrato
function descricao(l) {
  if (l.tipo === 'abertura') return { titulo: t('Abertura do caixa'), sub: l.obs || '' };
  if (l.tipo === 'venda') { const itens = (l.itens || []).map((i) => `${i.nome || t('Produto')} ×${i.quantidade}`); const resumo = itens.length > 2 ? `${itens.slice(0, 2).join(', ')} +${itens.length - 2}` : itens.join(', '); return { titulo: `${t('Venda')} · ${l.cliente || t('Avulsa')}`, sub: resumo }; }
  if (l.tipo === 'recebimento') return { titulo: `${t('Recebimento de fiado')} · ${l.cliente || t('Cliente')}`, sub: l.obs || '' };
  if (l.tipo === 'entrada') return { titulo: `${t('Entrada')} · ${t(l.motivo || 'Troco')}`, sub: l.obs || '' };
  return { titulo: `${t('Retirada')} · ${t(l.motivo || 'Outros')}`, sub: l.obs || '' };
}
function Celula({ v, tipo }) {
  if (!v) return <span style={{ color: 'var(--k-c9c5d8-text,#C9C5D8)' }}>—</span>;
  const cor = v < 0 ? ERRO : tipo === 'entrada' ? OK : TEXTO;
  return <span style={{ color: cor, fontWeight: v < 0 || tipo === 'entrada' ? 700 : 500 }}>{v < 0 || tipo === 'entrada' ? reaisSinal(v) : K.brl(v)}</span>;
}
function CaixaAtual({ aberto, extrato, anterior, onAbrir }) {
  if (!aberto) {
    return (
      <div data-testid="caixa-fechado" style={cartao({ textAlign: 'center', padding: '30px 18px' })}>
        <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 6 }}>{t('Nenhum caixa aberto')}</div>
        <div style={{ fontSize: 13, color: MUDO, lineHeight: 1.5, maxWidth: 360, margin: '0 auto 16px' }}>{t('Abra o caixa com o troco do dia. Tudo o que você vender, receber de fiado, colocar ou retirar aparece aqui até você fechar.')}</div>
        <button type="button" data-testid="caixa-abrir-2" onClick={onAbrir} style={{ ...K.btnPrimary, padding: '12px 22px' }}>{t('Abrir caixa')}</button>
        {anterior && <div data-testid="caixa-ultimo" style={{ marginTop: 18, fontSize: 12.5, color: MUDO }}>{t('Último caixa fechado em {0}: vendeu {1}', [fmtDH(anterior.fechadoData, anterior.fechadoHora), K.brl(anterior.resumo ? anterior.resumo.totalVendido : 0)])}</div>}
      </div>
    );
  }
  const T = extrato.totais; const L = extrato.linhas; const estreito = useEstreito();
  const th = { textAlign: 'right', padding: '9px 10px', fontSize: 11.5, fontWeight: 700, color: MUDO, whiteSpace: 'nowrap', borderBottom: `1px solid ${LINHA}`, position: 'sticky', top: 0, background: 'var(--k-white-bg,white)' };
  const td = { padding: '10px 10px', fontSize: 13, textAlign: 'right', whiteSpace: 'nowrap', borderBottom: `1px solid ${LINHA}` };
  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8, marginBottom: 12 }}>
        <div style={cartao({ background: 'var(--k-f1e7fe-bg,#F1E7FE)', border: 'none' })}><div style={{ fontSize: 11.5, color: K.PURPLE_TEXT, fontWeight: 700 }}>{t('Dinheiro que deve ter no caixa')}</div><div data-testid="caixa-saldo" style={{ fontSize: 24, fontWeight: 800, color: K.PURPLE_TEXT, marginTop: 2 }}>{K.brl(T.saldoDinheiro)}</div></div>
        <div style={cartao()}><div style={{ fontSize: 11.5, color: MUDO, fontWeight: 700 }}>{t('Vendido neste caixa')}</div><div data-testid="caixa-vendido" style={{ fontSize: 22, fontWeight: 800, marginTop: 2 }}>{K.brl(T.totalVendido)}</div><div style={{ fontSize: 11.5, color: MUDO }}>{t('{0} venda(s)', [T.nVendas])}</div></div>
      </div>
      <div data-testid="caixa-extrato" style={{ ...cartao({ padding: 0 }), overflow: 'hidden' }}>
        <div style={{ padding: '14px 16px 6px', fontSize: 14, fontWeight: 800 }}>{t('Extrato do caixa')}</div>
        {estreito && (
          <div data-testid="caixa-extrato-cartoes">
            <div data-testid="caixa-linha-total" style={{ background: SUAVE, padding: '12px 16px', borderTop: `1px solid ${LINHA}`, borderBottom: `1px solid ${LINHA}` }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}><b style={{ fontSize: 13 }}>{t('Total')}</b><span style={{ fontSize: 12, color: MUDO }}>{t('Saldo do caixa')}: <b data-testid="caixa-total-saldo" style={{ fontSize: 14, color: TEXTO }}>{K.brl(T.saldoDinheiro)}</b></span></div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
                {C.COLUNAS.map((f) => <div key={f} style={{ background: 'var(--k-white-bg,white)', borderRadius: 10, padding: '7px 8px', minWidth: 0 }}><div style={{ fontSize: 10.5, color: MUDO, fontWeight: 700 }}>{nomeForma(f)}</div><div data-testid={`caixa-total-${f}`} style={{ fontSize: 12.5, fontWeight: 800, overflowWrap: 'anywhere' }}>{K.brl(T.porColuna[f])}</div></div>)}
              </div>
            </div>
            {L.map((l) => { const d = descricao(l); return (
              <div key={l.id} data-testid={`caixa-linha-${l.tipo}`} data-linha={l.id} style={{ padding: '11px 16px', borderBottom: `1px solid ${LINHA}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
                  <div style={{ minWidth: 0 }}><div style={{ fontSize: 13, fontWeight: 700 }}><span style={{ color: MUDO, fontWeight: 600, marginRight: 8 }}>{l.hora || '—'}</span>{d.titulo}</div>{d.sub && <div style={{ fontSize: 11.5, color: MUDO, marginTop: 2 }}>{d.sub}</div>}</div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}><div style={{ fontSize: 10, color: MUDO, fontWeight: 600 }}>{t('Saldo do caixa')}</div><div style={{ fontSize: 13, fontWeight: 800 }}>{K.brl(l.saldo)}</div></div>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 7 }}>
                  {l.tipo === 'abertura' ? <span style={{ fontSize: 11.5, fontWeight: 700, borderRadius: 99, padding: '3px 10px', background: SUAVE, color: MUDO }}>{t('Troco inicial')}: {K.brl(l.valorInicial)}</span>
                    : C.COLUNAS.filter((f) => l.valores[f]).map((f) => <span key={f} style={{ fontSize: 11.5, fontWeight: 700, borderRadius: 99, padding: '3px 10px', background: l.valores[f] < 0 ? ERRO_BG : f === 'Dinheiro' && l.tipo === 'entrada' ? OK_BG : SUAVE, color: l.valores[f] < 0 ? ERRO : f === 'Dinheiro' && l.tipo === 'entrada' ? OK : TEXTO }}>{nomeForma(f)} {l.valores[f] < 0 || (f === 'Dinheiro' && l.tipo === 'entrada') ? reaisSinal(l.valores[f]) : K.brl(l.valores[f])}</span>)}
                </div>
              </div>); })}
          </div>
        )}
        {!estreito && <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', minWidth: 640, borderCollapse: 'collapse' }}>
            <thead><tr><th style={{ ...th, textAlign: 'left' }}>{t('Hora')}</th><th style={{ ...th, textAlign: 'left' }}>{t('Descrição')}</th><th style={th}>{t('Saldo do caixa')}</th><th style={th}>{t('Dinheiro')}</th><th style={th}>{t('Pix')}</th><th style={th}>{t('Cartão')}</th><th style={th}>{t('Fiado')}</th></tr></thead>
            <tbody>
              <tr data-testid="caixa-linha-total" style={{ background: SUAVE }}>
                <td style={{ ...td, textAlign: 'left' }} />
                <td style={{ ...td, textAlign: 'left', fontWeight: 800 }}>{t('Total')}</td>
                <td data-testid="caixa-total-saldo" style={{ ...td, fontWeight: 800 }}>{K.brl(T.saldoDinheiro)}</td>
                <td data-testid="caixa-total-Dinheiro" style={{ ...td, fontWeight: 800 }}>{K.brl(T.porColuna.Dinheiro)}</td>
                <td data-testid="caixa-total-Pix" style={{ ...td, fontWeight: 800 }}>{K.brl(T.porColuna.Pix)}</td>
                <td data-testid="caixa-total-Cartão" style={{ ...td, fontWeight: 800 }}>{K.brl(T.porColuna['Cartão'])}</td>
                <td data-testid="caixa-total-Fiado" style={{ ...td, fontWeight: 800 }}>{K.brl(T.porColuna.Fiado)}</td>
              </tr>
              {L.map((l) => { const d = descricao(l); return (
                <tr key={l.id} data-testid={`caixa-linha-${l.tipo}`} data-linha={l.id}>
                  <td style={{ ...td, textAlign: 'left', color: MUDO }}>{l.hora || '—'}</td>
                  <td style={{ ...td, textAlign: 'left', whiteSpace: 'normal', minWidth: 170 }}><div style={{ fontWeight: 600 }}>{d.titulo}</div>{d.sub && <div style={{ fontSize: 11.5, color: MUDO }}>{d.sub}</div>}</td>
                  <td style={{ ...td, fontWeight: 700 }}>{K.brl(l.saldo)}</td>
                  {l.tipo === 'abertura'
                    ? <td style={td} colSpan={4}><span style={{ color: MUDO, fontSize: 12 }}>{t('Troco inicial')}: <b style={{ color: TEXTO }}>{K.brl(l.valorInicial)}</b></span></td>
                    : C.COLUNAS.map((f) => <td key={f} style={td}><Celula v={l.valores[f]} tipo={f === 'Dinheiro' ? l.tipo : ''} /></td>)}
                </tr>); })}
            </tbody>
          </table>
        </div>}
        {L.length === 1 && <div data-testid="caixa-sem-movimento" style={{ padding: '14px 16px', fontSize: 13, color: MUDO }}>{t('Ainda não há movimento neste caixa. Faça uma venda e ela aparece aqui.')}</div>}
        <div style={{ padding: '10px 16px 14px', fontSize: 11.5, color: MUDO, lineHeight: 1.45 }}>{t('Saldo do caixa = só o dinheiro da gaveta (troco inicial + vendas e recebimentos em dinheiro + entradas − retiradas). Pix, cartão e fiado não entram no saldo.')}</div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Ver total
const Linha = ({ rot, v, id, forte, cor }) => <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: forte ? 14.5 : 13, fontWeight: forte ? 800 : 500, padding: '5px 0', color: cor || (forte ? TEXTO : 'var(--k-4b4560-text,#4B4560)') }}><span>{rot}</span><span data-testid={id} style={{ whiteSpace: 'nowrap' }}>{v}</span></div>;
function TotalModal({ aberto, totais: T, onClose }) {
  return (
    <K.Modal title={t('Total do caixa')} onClose={onClose}>
      <div data-testid="total-modal">
        <div style={{ fontSize: 12, color: MUDO, marginBottom: 10 }}>{t('Aberto desde {0}', [fmtDH(aberto.abertoData, aberto.abertoHora)])}</div>
        <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 2 }}>{t('Dinheiro na gaveta')}</div>
        <Linha rot={t('Troco inicial')} v={K.brl(T.abertura)} id="tt-abertura" />
        <Linha rot={t('Vendas em dinheiro')} v={`+ ${K.brl(T.vendasEmDinheiro)}`} id="tt-vendas-din" />
        <Linha rot={t('Fiado recebido em dinheiro')} v={`+ ${K.brl(T.recebimentosEmDinheiro)}`} id="tt-receb-din" />
        <Linha rot={t('Entradas (troco, reforço)')} v={`+ ${K.brl(T.entradas)}`} id="tt-entradas" />
        <Linha rot={t('Retiradas')} v={`− ${K.brl(T.retiradas)}`} id="tt-retiradas" />
        <div style={{ borderTop: `1px solid ${LINHA}`, marginTop: 4, paddingTop: 4 }}><Linha rot={t('Deve ter na gaveta')} v={K.brl(T.saldoDinheiro)} id="tt-saldo" forte /></div>
        <div style={{ fontSize: 13, fontWeight: 800, margin: '14px 0 2px' }}>{t('Outras formas de receber')}</div>
        <Linha rot={t('Pix (vendas e fiado)')} v={K.brl(T.esperado.Pix)} id="tt-pix" />
        <Linha rot={t('Cartão (vendas e fiado)')} v={K.brl(T.esperado['Cartão'])} id="tt-cartao" />
        <div style={{ fontSize: 13, fontWeight: 800, margin: '14px 0 2px' }}>{t('Vendas')}</div>
        <Linha rot={t('Total vendido ({0} venda(s))', [T.nVendas])} v={K.brl(T.totalVendido)} id="tt-vendido" forte />
        <Linha rot={t('Vendido no fiado (a receber)')} v={K.brl(T.fiadoGerado)} id="tt-fiado" cor={AVISO} />
        <div style={{ fontSize: 11.5, color: MUDO, lineHeight: 1.45, marginTop: 10 }}>{t('É uma estimativa para conferir o caixa: não sabe o troco que você devolveu aos clientes.')}</div>
      </div>
    </K.Modal>
  );
}

// ---------------------------------------------------------------- Abrir / Fechar
function AbrirModal({ onAbrir, onClose }) {
  const [valor, setValor] = useState(''); const [obs, setObs] = useState(''); const [erro, setErro] = useState('');
  const salvar = () => { const r = onAbrir({ valorInicial: valor, obs }); if (!r.ok) setErro(erroTexto(r.erro)); };
  return (
    <K.Modal title={t('Abrir caixa')} onClose={onClose}>
      {erro && <Aviso data-testid="abrir-erro">{erro}</Aviso>}
      <div style={{ fontSize: 12.5, color: MUDO, lineHeight: 1.5, marginBottom: 12 }}>{t('Quanto de troco você está colocando no caixa agora? Pode ser zero.')}</div>
      <K.Field label={t('Troco inicial (R$)')}><CampoDinheiro id="abrir-valor" autoFocus valor={valor} onChange={setValor} placeholder="100,00" /></K.Field>
      <K.Field label={t('Observação (opcional)')}><input data-testid="abrir-obs" style={K.inputStyle} value={obs} maxLength={140} onChange={(e) => setObs(e.target.value)} placeholder={t('Ex.: turno da manhã')} /></K.Field>
      <button type="button" data-testid="abrir-confirmar" onClick={salvar} style={{ ...K.btnPrimary, width: '100%' }}>{t('Abrir caixa')}</button>
    </K.Modal>
  );
}
function FecharModal({ aberto, totais: T, confInicial, onFechar, onContador, onClose }) {
  const [cont, setCont] = useState({ ...confInicial }); const [obs, setObs] = useState(''); const [erro, setErro] = useState('');
  const conf = C.conferirMeios(T.esperado, cont);
  const cor = (s) => (s === 'ok' ? OK : s === 'falta' ? ERRO : s === 'sobra' ? AVISO : MUDO);
  const texto = (c) => (c.situacao === 'ok' ? t('Bateu') : c.situacao === 'falta' ? t('Falta {0}', [K.brl(Math.abs(c.diferenca))]) : c.situacao === 'sobra' ? t('Sobra {0}', [K.brl(c.diferenca)]) : c.situacao === 'invalido' ? t('Valor inválido') : t('Não conferido'));
  const salvar = () => { const r = onFechar({ contado: cont, obs }); if (!r.ok) setErro(erroTexto(r.erro)); };
  return (
    <K.Modal title={t('Fechar caixa')} onClose={onClose} wide>
      {erro && <Aviso data-testid="fechar-erro">{erro}</Aviso>}
      <div style={{ fontSize: 12.5, color: MUDO, lineHeight: 1.5, marginBottom: 12 }}>{t('Conte o que realmente tem e digite ao lado do que o INOVA espera. Você pode deixar em branco o que não quiser conferir.')}</div>
      {C.CONFERIR.map((f) => (
        <div key={f} data-testid={`fechar-${f}`} style={{ ...cartao({ padding: 12 }), marginBottom: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13, marginBottom: 8 }}><b>{nomeForma(f)}</b><span>{t('Esperado')}: <b data-testid={`fechar-esperado-${f}`}>{K.brl(conf[f].esperado)}</b></span></div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ flex: 1 }}><CampoDinheiro id={`fechar-contado-${f}`} valor={cont[f] || ''} onChange={(v) => setCont((c) => ({ ...c, [f]: v }))} placeholder={t('Contei')} /></div>
            <span data-testid={`fechar-situacao-${f}`} data-situacao={conf[f].situacao} style={{ fontSize: 12, fontWeight: 700, color: cor(conf[f].situacao), minWidth: 92, textAlign: 'right' }}>{texto(conf[f])}</span>
          </div>
          {f === 'Dinheiro' && <button type="button" data-testid="fechar-contador" onClick={onContador} style={{ ...mini(K.PURPLE_TEXT, K.PURPLE_SOFT), marginTop: 8 }}>{t('Contar cédulas e moedas')}</button>}
        </div>
      ))}
      <K.Field label={t('Observação (opcional)')}><input data-testid="fechar-obs" style={K.inputStyle} value={obs} maxLength={140} onChange={(e) => setObs(e.target.value)} placeholder={t('Ex.: faltou troco de R$ 2')} /></K.Field>
      <div style={{ fontSize: 11.5, color: MUDO, marginBottom: 12, lineHeight: 1.45 }}>{t('Ao fechar, o resultado fica guardado em "Caixas anteriores" e o próximo caixa começa do zero.')}</div>
      <button type="button" data-testid="fechar-confirmar" onClick={salvar} style={{ ...K.btnPrimary, width: '100%' }}>{t('Fechar caixa agora')}</button>
    </K.Modal>
  );
}

// ---------------------------------------------------------------- Adicionar dinheiro / Retirar valores
function MovimentoModal({ tipo, onSalvar, onClose }) {
  const ent = tipo === 'entrada'; const motivos = ent ? MOTIVOS_ENTRADA : [...MOTIVOS_RETIRADA, 'Depósito no banco'];
  const [valor, setValor] = useState(''); const [motivo, setMotivo] = useState(motivos[0]); const [obs, setObs] = useState(''); const [erro, setErro] = useState('');
  const salvar = () => {
    const v = lerValor(valor); if (!(v > 0)) { setErro(t('Informe um valor maior que zero.')); return; }
    const hoje = new Date(); const data = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
    const r = onSalvar({ valor: v, motivo, obs, data }); if (r && r.ok) onClose(); else setErro(t('Não foi possível concluir.'));
  };
  return (
    <K.Modal title={ent ? t('Adicionar dinheiro') : t('Retirar valores')} onClose={onClose}>
      {erro && <Aviso data-testid="mov-erro">{erro}</Aviso>}
      <div style={{ fontSize: 12.5, color: MUDO, lineHeight: 1.5, marginBottom: 12 }}>{ent ? t('Dinheiro que você coloca na gaveta (troco, reforço). Não é venda nem lucro.') : t('Dinheiro que sai da gaveta (lanche, depósito, sangria). Não é venda nem despesa lançada.')}</div>
      <K.Field label={t('Valor (R$)')}><CampoDinheiro id="mov-valor" autoFocus valor={valor} onChange={setValor} placeholder="50,00" /></K.Field>
      <K.Field label={t('Motivo')}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{motivos.map((m) => <button key={m} type="button" data-testid={`mov-motivo-${m}`} aria-pressed={motivo === m} onClick={() => setMotivo(m)} style={{ ...mini(motivo === m ? 'white' : 'var(--k-4b4560-text,#4B4560)', motivo === m ? K.PURPLE : SUAVE), padding: '8px 12px', fontSize: 12.5 }}>{t(m)}</button>)}</div>
      </K.Field>
      <K.Field label={t('Observação (opcional)')}><input data-testid="mov-obs" style={K.inputStyle} value={obs} maxLength={140} onChange={(e) => setObs(e.target.value)} /></K.Field>
      <button type="button" data-testid="mov-salvar" onClick={salvar} style={{ ...K.btnPrimary, width: '100%' }}>{ent ? t('Adicionar ao caixa') : t('Registrar retirada')}</button>
    </K.Modal>
  );
}

// ---------------------------------------------------------------- Caixas anteriores
function SelosituacaoCaixa({ c }) {
  const s = C.situacaoDoCaixa(c); const d = C.CONFERIR.reduce((a, f) => a + (c.diferenca && c.diferenca[f] ? c.diferenca[f] : 0), 0);
  const mapa = { ok: [t('Bateu'), OK, OK_BG], sobra: [t('Sobrou {0}', [K.brl(Math.abs(d))]), AVISO, AVISO_BG], falta: [t('Faltou {0}', [K.brl(Math.abs(d))]), ERRO, ERRO_BG], misto: [t('Com diferença'), ERRO, ERRO_BG], sem_conferencia: [t('Sem conferência'), MUDO, SUAVE] };
  const [rot, cor, bg] = mapa[s]; return <span data-testid="caixa-selo" data-situacao={s} style={{ fontSize: 11.5, fontWeight: 700, borderRadius: 99, padding: '4px 10px', color: cor, background: bg, whiteSpace: 'nowrap' }}>{rot}</span>;
}
function CaixasAnteriores({ lista, aberto, detalhe, setDetalhe }) {
  if (lista.length === 0) return <K.EmptyState titulo={t('Nenhum caixa fechado ainda')} texto={aberto ? t('Quando você fechar o caixa de hoje, o resumo aparece aqui.') : t('Abra um caixa, trabalhe e feche: o histórico fica guardado aqui.')} />;
  return (
    <div data-testid="caixa-anteriores">
      {lista.map((c) => { const aberta = detalhe === c.id; const r = c.resumo || {}; return (
        <div key={c.id} data-testid={`caixa-ant-${c.id}`} style={{ ...cartao({ padding: 0 }), marginBottom: 10, overflow: 'hidden' }}>
          <button type="button" data-testid={`caixa-ant-abrir-${c.id}`} onClick={() => setDetalhe(aberta ? null : c.id)} style={{ width: '100%', textAlign: 'left', background: 'none', border: 'none', padding: 14, cursor: 'pointer', fontFamily: 'inherit', color: TEXTO, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <span style={{ minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 13.5, fontWeight: 800 }}>{K.fmtData(c.abertoData)} · {c.abertoHora} → {c.fechadoData !== c.abertoData ? K.fmtData(c.fechadoData) + ' · ' : ''}{c.fechadoHora}</span>
              <span style={{ display: 'block', fontSize: 12, color: MUDO }}>{t('Vendeu {0} em {1} venda(s)', [K.brl(r.totalVendido || 0), r.nVendas || 0])}{c.quem ? ' · ' + c.quem : ''}</span>
            </span>
            <SelosituacaoCaixa c={c} />
          </button>
          {aberta && (
            <div data-testid={`caixa-ant-detalhe-${c.id}`} style={{ padding: '0 14px 14px', borderTop: `1px solid ${LINHA}` }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr 1fr', gap: 4, fontSize: 11.5, color: MUDO, fontWeight: 700, padding: '10px 0 4px' }}><span /><span style={{ textAlign: 'right' }}>{t('Esperado')}</span><span style={{ textAlign: 'right' }}>{t('Contado')}</span><span style={{ textAlign: 'right' }}>{t('Diferença')}</span></div>
              {C.CONFERIR.map((f) => { const dif = c.diferenca ? c.diferenca[f] : null; return (
                <div key={f} style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr 1fr', gap: 4, fontSize: 13, padding: '5px 0' }}>
                  <b>{nomeForma(f)}</b><span style={{ textAlign: 'right' }}>{K.brl(c.esperado ? c.esperado[f] : 0)}</span>
                  <span style={{ textAlign: 'right' }}>{c.contado && c.contado[f] !== null && c.contado[f] !== undefined ? K.brl(c.contado[f]) : '—'}</span>
                  <span style={{ textAlign: 'right', fontWeight: 700, color: dif === null || dif === undefined ? MUDO : dif === 0 ? OK : dif < 0 ? ERRO : AVISO }}>{dif === null || dif === undefined ? '—' : dif === 0 ? t('Bateu') : reaisSinal(dif)}</span>
                </div>); })}
              <div style={{ borderTop: `1px solid ${LINHA}`, marginTop: 6, paddingTop: 6 }}>
                <Linha rot={t('Troco inicial')} v={K.brl(c.valorInicial || 0)} />
                <Linha rot={t('Entradas')} v={`+ ${K.brl(r.entradas || 0)}`} /><Linha rot={t('Retiradas')} v={`− ${K.brl(r.retiradas || 0)}`} />
                <Linha rot={t('Vendido no fiado')} v={K.brl(r.fiadoGerado || 0)} cor={AVISO} />
              </div>
              {c.obs || c.obsFechamento ? <div style={{ fontSize: 12, color: MUDO, marginTop: 6 }}>{[c.obs, c.obsFechamento].filter(Boolean).join(' · ')}</div> : null}
            </div>)}
        </div>); })}
    </div>
  );
}

// ---------------------------------------------------------------- Conferir pagamento
function ConferirMeios({ aberto, extrato, conf, setConf, onFechar }) {
  if (!aberto) return <K.EmptyState titulo={t('Abra o caixa para conferir')} texto={t('A conferência compara o que o INOVA espera receber com o que você realmente tem.')} />;
  const res = C.conferirMeios(extrato.totais.esperado, conf);
  const dicas = { Dinheiro: t('Conte o dinheiro da gaveta (use o contador, se quiser).'), Pix: t('Veja o total recebido no app do seu banco.'), 'Cartão': t('Veja o total no relatório da maquininha.') };
  const cor = (s) => (s === 'ok' ? OK : s === 'falta' ? ERRO : s === 'sobra' ? AVISO : MUDO); const bg = (s) => (s === 'ok' ? OK_BG : s === 'falta' ? ERRO_BG : s === 'sobra' ? AVISO_BG : SUAVE);
  const texto = (c) => (c.situacao === 'ok' ? t('Bateu certinho') : c.situacao === 'falta' ? t('Faltam {0}', [K.brl(Math.abs(c.diferenca))]) : c.situacao === 'sobra' ? t('Sobram {0}', [K.brl(c.diferenca)]) : c.situacao === 'invalido' ? t('Valor inválido') : t('Digite o valor para conferir'));
  return (
    <div data-testid="caixa-conferir">
      {C.CONFERIR.map((f) => (
        <div key={f} data-testid={`conf-${f}`} style={{ ...cartao(), marginBottom: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}><b style={{ fontSize: 14 }}>{nomeForma(f)}</b><span style={{ fontSize: 12, color: MUDO }}>{t('Esperado')}</span></div>
          <div data-testid={`conf-esperado-${f}`} style={{ fontSize: 22, fontWeight: 800, textAlign: 'right', marginBottom: 4 }}>{K.brl(res[f].esperado)}</div>
          <div style={{ fontSize: 12, color: MUDO, marginBottom: 8 }}>{dicas[f]}</div>
          <CampoDinheiro id={`conf-valor-${f}`} valor={conf[f] || ''} onChange={(v) => setConf((c) => ({ ...c, [f]: v }))} placeholder={t('Valor conferido')} />
          <div data-testid={`conf-situacao-${f}`} data-situacao={res[f].situacao} style={{ marginTop: 8, fontSize: 12.5, fontWeight: 700, borderRadius: 10, padding: '8px 12px', color: cor(res[f].situacao), background: bg(res[f].situacao) }}>{texto(res[f])}</div>
        </div>
      ))}
      <button type="button" data-testid="conf-fechar" onClick={onFechar} style={{ ...K.btnPrimary, width: '100%' }}>{t('Levar para o fechamento')}</button>
    </div>
  );
}

// ---------------------------------------------------------------- Contador de dinheiro
function ContadorDinheiro({ qtds, setQtds, aberto, onUsar, onFechar }) {
  const total = C.totalContador(qtds);
  const troca = (d, delta) => setQtds((q) => ({ ...q, [d]: Math.max(0, Math.min(99999, (Math.floor(Number(q[d]) || 0)) + delta)) }));
  const digita = (d, v) => setQtds((q) => ({ ...q, [d]: String(v).replace(/\D/g, '').slice(0, 5) }));
  return (
    <div data-testid="caixa-contador">
      <div style={{ fontSize: 12.5, color: MUDO, lineHeight: 1.5, marginBottom: 10 }}>{t('Diga quantas cédulas e moedas de cada valor você tem. O total aparece embaixo.')}</div>
      <div style={{ ...cartao({ padding: 6 }), marginBottom: 12 }}>
        {C.DENOMINACOES.map((d, i) => { const q = Math.floor(Number(qtds[d]) || 0); return (
          <div key={d} data-testid={`cont-linha-${d}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '8px 10px', borderTop: i ? `1px solid ${LINHA}` : 'none' }}>
            <span style={{ fontWeight: 700, fontSize: 14, minWidth: 64 }}>{C.rotuloDenominacao(d)}</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button type="button" aria-label={t('Menos')} data-testid={`cont-menos-${d}`} onClick={() => troca(d, -1)} style={{ ...mini(), width: 32, height: 32, fontSize: 16 }}>−</button>
              <input data-testid={`cont-qtd-${d}`} inputMode="numeric" value={qtds[d] === undefined || qtds[d] === 0 || qtds[d] === '' ? '' : qtds[d]} placeholder="0" onChange={(e) => digita(d, e.target.value)} style={{ ...K.inputStyle, width: 64, textAlign: 'center', padding: '7px 6px' }} />
              <button type="button" aria-label={t('Mais')} data-testid={`cont-mais-${d}`} onClick={() => troca(d, 1)} style={{ ...mini(K.PURPLE_TEXT, K.PURPLE_SOFT), width: 32, height: 32, fontSize: 16 }}>+</button>
            </span>
            <span style={{ minWidth: 82, textAlign: 'right', fontSize: 13, color: q ? TEXTO : 'var(--k-c9c5d8-text,#C9C5D8)', fontWeight: q ? 700 : 500 }}>{K.brl(q * d)}</span>
          </div>); })}
      </div>
      <div style={{ ...cartao({ background: 'var(--k-f1e7fe-bg,#F1E7FE)', border: 'none' }), display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10 }}><span style={{ fontSize: 13, fontWeight: 700, color: K.PURPLE_TEXT }}>{t('Total contado')}</span><b data-testid="cont-total" style={{ fontSize: 24, color: K.PURPLE_TEXT }}>{K.brl(total)}</b></div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" data-testid="cont-zerar" onClick={() => setQtds({})} style={{ ...K.btnGhost, flex: '1 1 120px', padding: '11px 14px' }}>{t('Zerar')}</button>
        <button type="button" data-testid="cont-usar" onClick={() => { onUsar(total); if (aberto) onFechar(); }} disabled={!aberto} title={aberto ? undefined : t('Abra o caixa primeiro.')} style={{ ...K.btnPrimary, flex: '2 1 180px', padding: '11px 14px', opacity: aberto ? 1 : 0.45, cursor: aberto ? 'pointer' : 'not-allowed' }}>{t('Usar no fechamento')}</button>
      </div>
    </div>
  );
}
