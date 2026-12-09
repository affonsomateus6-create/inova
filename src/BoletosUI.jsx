// =====================================================================================================================
// TELA "Boletos" (dentro do Cofre de documentos): cadastro do boleto dos produtos por CÂMERA (código de barras), por FOTO ou DIGITANDO a
// linha digitável / o número do código de barras; lista organizada por ano > mês > dia de vencimento, com totais, situação (vencido, vence hoje,
// pago...), "marcar como pago" e "lançar em Contas a pagar". As regras ficam em boleto.js; aqui só tem tela.
// O código do boleto é lido e conferido (dígitos verificadores) — o app NÃO consulta o banco e NÃO paga o boleto: ele organiza e lembra.
// Os componentes comuns do app chegam por usarKitBoletos() (chamado em App.jsx).
// =====================================================================================================================
import React, { useState, useMemo, useRef } from 'react';
import * as B from './boleto.js';
import { CapturaCodigo } from './CodigosBarrasUI.jsx';
import { lerImagemCinza, rgbaParaCinza } from './leitorImagem.js';

let K = {};   // T, brl, Modal, Field, inputStyle, btnPrimary, btnGhost, PURPLE, PURPLE_TEXT, PURPLE_SOFT, ConfirmDialog, EmptyState, fmtData, hojeLocal, uid
export const usarKitBoletos = (k) => { K = k; };
const t = (a, b) => K.T(a, b);
const MUDO = 'var(--k-8a84a0-text,#8A84A0)'; const TEXTO = 'var(--k-1f1b33-text,#1F1B33)'; const LINHA = 'var(--k-f0eefa-line,#F0EEFA)'; const ERRO = 'var(--k-b0472d-text,#B0472D)'; const ERRO_BG = 'var(--k-faece7-bg,#FAECE7)';
const OK = 'var(--k-0f6e56-text,#0F6E56)'; const OK_BG = 'var(--k-e1f5ee-bg,#E1F5EE)'; const AVISO = 'var(--k-8a6b1f-text,#8A6B1F)'; const AVISO_BG = 'var(--k-fff8e8-bg,#FFF8E8)'; const SUAVE = 'var(--k-f6f5fc-bg,#F6F5FC)';
const caixa = (extra) => ({ background: 'var(--k-white-bg,white)', border: `1px solid ${LINHA}`, borderRadius: 14, padding: 14, ...extra });
const miniBtn = (cor = 'var(--k-6b6580-text,#6B6580)', fundo = SUAVE) => ({ border: 'none', background: fundo, color: cor, borderRadius: 9, padding: '8px 12px', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' });
const Aviso = ({ tipo = 'erro', children, ...r }) => <div role={tipo === 'erro' ? 'alert' : undefined} {...r} style={{ fontSize: 12.5, fontWeight: 600, lineHeight: 1.45, borderRadius: 10, padding: '9px 12px', marginBottom: 12, color: tipo === 'ok' ? OK : tipo === 'aviso' ? AVISO : ERRO, background: tipo === 'ok' ? OK_BG : tipo === 'aviso' ? AVISO_BG : ERRO_BG }}>{children}</div>;
const COR = { vencido: [ERRO, ERRO_BG], hoje: [AVISO, AVISO_BG], em_breve: [AVISO, AVISO_BG], a_vencer: [MUDO, SUAVE], sem_data: [MUDO, SUAVE], pago: [OK, OK_BG] };
const DIAS_SEMANA = () => [t('Domingo'), t('Segunda-feira'), t('Terça-feira'), t('Quarta-feira'), t('Quinta-feira'), t('Sexta-feira'), t('Sábado')];
const MESES = () => [t('Janeiro'), t('Fevereiro'), t('Março'), t('Abril'), t('Maio'), t('Junho'), t('Julho'), t('Agosto'), t('Setembro'), t('Outubro'), t('Novembro'), t('Dezembro')];
const brl0 = (v) => K.brl(v);

const MSG_LEITURA = {
  vazio: () => '', tamanho: (a) => t('Boleto de banco tem 47 dígitos na linha digitável (ou 44 no código de barras) e conta de consumo tem 48. Você digitou {0}.', [a.tamanho]),
  convenio_prefixo: () => t('Linha com 48 dígitos precisa começar com 8 (conta de consumo ou guia). Confira o número.'),
  dv_campo: (a) => t('O dígito verificador do campo {0} não confere. Confira se algum número foi digitado errado.', [a.campo]),
  dv_geral: () => t('O dígito verificador geral não confere. Confira os números, principalmente valor e vencimento.'),
};
const MSG_SALVAR = {
  leitura: () => t('Leia ou digite um boleto válido primeiro.'), valor: () => t('Informe o valor do boleto (maior que zero).'), vencimento: () => t('A data de vencimento é inválida.'),
  duplicado: (r) => t('Este boleto já está cadastrado{0}.', [r.existente && r.existente.vencimento ? ' (' + t('vence em') + ' ' + K.fmtData(r.existente.vencimento) + ')' : '']),
  ja_lancado: () => t('Este boleto já foi lançado em Contas a pagar.'), futuro: () => t('A data do pagamento não pode ser no futuro.'), data: () => t('Informe a data do pagamento.'),
};
const erroTexto = (r) => (MSG_SALVAR[r && r.erro] || (() => t('Não foi possível concluir.')))(r);

// ---------------------------------------------------------------- ler o código de barras de uma FOTO do boleto
// Reduz a foto em 2 tamanhos (a foto de celular é grande) e procura o ITF de 44 dígitos em muitas linhas. Devolve o código ou null.
export async function lerBoletoDeArquivo(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    for (const larg of [1600, 2400]) {
      const esc = Math.min(1, larg / img.width); const w = Math.max(2, Math.round(img.width * esc)), h = Math.max(2, Math.round(img.height * esc));
      const c = document.createElement('canvas'); c.width = w; c.height = h; const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
      const d = ctx.getImageData(0, 0, w, h); const r = lerImagemCinza(rgbaParaCinza(d.data, w, h), w, h, { soItf: true, linhas: 60 });
      if (r && r.texto && B.analisarBoleto(r.texto).ok) return r.texto;
      if (esc === 1) break;   // a foto já é menor que o tamanho: não adianta repetir
    }
    return null;
  } catch (e) { return null; } finally { URL.revokeObjectURL(url); }
}

// ---------------------------------------------------------------- cadastro
function NovoBoletoModal({ lista, fornecedores, onSalvar, onClose }) {
  const hoje = K.hojeLocal();
  const [texto, setTexto] = useState(''); const [origem, setOrigem] = useState('digitado'); const [cam, setCam] = useState(false); const [lendo, setLendo] = useState(false); const [erroFoto, setErroFoto] = useState('');
  const [f, setF] = useState({ descricao: '', fornecedorNome: '', produtos: '', valor: '', vencimento: '', obs: '' }); const [erro, setErro] = useState(''); const entradaFoto = useRef(null);
  const a = useMemo(() => (B.limparDigitos(texto) ? B.analisarBoleto(texto, { ref: hoje }) : null), [texto]);
  const dup = a && a.ok ? B.acharDuplicado(lista, a.barras) : null;
  const digitos = B.limparDigitos(texto).length;
  const aplicar = (cod, de) => { const r = B.analisarBoleto(cod, { ref: hoje }); if (!r.ok) return false; setTexto(B.formatarLinha(r.linha)); setOrigem(de); setCam(false); setErro(''); setErroFoto('');
    setF((x) => ({ ...x, valor: r.valor != null ? String(r.valor).replace('.', ',') : '', vencimento: r.vencimento || '' })); return true; };
  const digitar = (v) => { setTexto(v); setOrigem('digitado'); setErro(''); const r = B.analisarBoleto(v, { ref: hoje }); if (r.ok) setF((x) => ({ ...x, valor: r.valor != null ? String(r.valor).replace('.', ',') : x.valor, vencimento: r.vencimento || x.vencimento })); };
  async function daFoto(file) {
    if (!file) return; setLendo(true); setErroFoto(''); const cod = await lerBoletoDeArquivo(file); setLendo(false);
    if (!cod || !aplicar(cod, 'foto')) setErroFoto(t('Não consegui ler o código de barras nessa foto. Tire outra com o código na horizontal, bem iluminado e ocupando quase toda a largura — ou digite a linha digitável.'));
  }
  const salvar = () => {
    const r = B.criarBoleto(a, { ...f, valor: f.valor === '' ? '' : String(f.valor).replace(/\./g, (m, i, all) => (all.includes(',') ? '' : '.')).replace(',', '.') }, { lista, uid: () => K.uid(), hoje, origem });
    if (!r.ok) { setErro(erroTexto(r)); return; } onSalvar(r.boleto);
  };
  const pronto = a && a.ok && !dup;
  return (
    <K.Modal title={t('Novo boleto')} onClose={onClose} wide>
      <div data-testid="boleto-novo">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <button type="button" data-testid="boleto-abrir-camera" style={{ ...(cam ? K.btnGhost : K.btnPrimary), flex: '1 1 160px' }} onClick={() => setCam((c) => !c)}>{cam ? t('Parar câmera') : t('Escanear código de barras')}</button>
          <button type="button" data-testid="boleto-abrir-foto" style={{ ...K.btnGhost, flex: '1 1 160px' }} disabled={lendo} onClick={() => entradaFoto.current && entradaFoto.current.click()}>{lendo ? t('Lendo a foto…') : t('Ler de uma foto')}</button>
          <input ref={entradaFoto} data-testid="boleto-foto" type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => { const x = e.target.files[0]; e.target.value = ''; daFoto(x); }} />
        </div>
        {cam && <CapturaCodigo modo="boleto" semCampo autoIniciar compacto validar={(c) => B.analisarBoleto(c, { ref: hoje }).ok} onLido={(c, o) => { aplicar(c, o === 'camera' ? 'camera' : 'digitado'); }} />}
        {erroFoto && <Aviso data-testid="boleto-foto-erro">{erroFoto}</Aviso>}
        <K.Field label={t('Linha digitável (47 ou 48 dígitos) ou número do código de barras (44 dígitos)')}>
          <textarea data-testid="boleto-linha" rows={2} inputMode="numeric" autoComplete="off" spellCheck={false} value={texto} onChange={(e) => digitar(e.target.value)} placeholder={t('Digite ou cole aqui. Pode ter pontos e espaços.')} style={{ ...K.inputStyle, resize: 'vertical', fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: 14 }} />
          <div style={{ fontSize: 11.5, color: MUDO, marginTop: 4 }}>{digitos ? t('{0} dígitos', [digitos]) : t('Está embaixo ou em cima das barras do boleto, no PDF ou no papel.')}</div>
        </K.Field>
        {a && !a.ok && digitos >= 40 && <Aviso data-testid="boleto-leitura-erro">{(MSG_LEITURA[a.erro] || MSG_LEITURA.vazio)(a)}</Aviso>}
        {a && !a.ok && digitos > 0 && digitos < 40 && <div style={{ fontSize: 12, color: MUDO, marginBottom: 10 }}>{t('Continue digitando…')}</div>}
        {dup && <Aviso data-testid="boleto-duplicado" tipo="aviso">{t('Este boleto já está cadastrado{0}.', [dup.vencimento ? ' (' + t('vence em') + ' ' + K.fmtData(dup.vencimento) + ')' : ''])}</Aviso>}
        {pronto && (
          <div data-testid="boleto-lido" style={{ ...caixa({ background: SUAVE, marginBottom: 14 }) }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: OK, marginBottom: 6 }}>✓ {t('Boleto lido e conferido')}{origem === 'camera' ? ' · ' + t('câmera') : origem === 'foto' ? ' · ' + t('foto') : ''}</div>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 13 }}>
              <span><span style={{ color: MUDO }}>{a.tipo === 'banco' ? t('Banco') : t('Tipo')}: </span><b data-testid="boleto-lido-banco">{a.tipo === 'banco' ? (a.bancoNome ? a.banco + ' · ' + a.bancoNome : a.banco) : (a.segmentoNome || t('Conta de consumo / guia'))}</b></span>
              <span><span style={{ color: MUDO }}>{t('Valor')}: </span><b data-testid="boleto-lido-valor">{a.valor != null ? brl0(a.valor) : t('não vem no código')}</b></span>
              <span><span style={{ color: MUDO }}>{t('Vencimento')}: </span><b data-testid="boleto-lido-venc">{a.vencimento ? K.fmtData(a.vencimento) : t('não vem no código')}</b></span>
            </div>
          </div>
        )}
        {pronto && (<>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
            <K.Field label={t('Valor (R$)')}><input data-testid="boleto-valor" inputMode="decimal" style={K.inputStyle} value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} placeholder="0,00" /></K.Field>
            <K.Field label={a.vencimento ? t('Vencimento') : t('Vencimento (este boleto não traz a data: informe)')}><input data-testid="boleto-venc" type="date" style={K.inputStyle} value={f.vencimento} onChange={(e) => setF({ ...f, vencimento: e.target.value })} /></K.Field>
          </div>
          <K.Field label={t('Descrição')}><input data-testid="boleto-descricao" style={K.inputStyle} value={f.descricao} maxLength={120} onChange={(e) => setF({ ...f, descricao: e.target.value })} placeholder={t('Ex.: Compra de bebidas — NF 1234')} /></K.Field>
          <K.Field label={t('Fornecedor')}>
            <input data-testid="boleto-fornecedor" list="boletos-fornecedores" style={K.inputStyle} value={f.fornecedorNome} maxLength={80} onChange={(e) => setF({ ...f, fornecedorNome: e.target.value })} placeholder={t('Escolha ou digite')} />
            <datalist id="boletos-fornecedores">{(fornecedores || []).map((x) => <option key={x.id} value={x.nome} />)}</datalist>
          </K.Field>
          <K.Field label={t('Produtos deste boleto')}><input data-testid="boleto-produtos" style={K.inputStyle} value={f.produtos} maxLength={300} onChange={(e) => setF({ ...f, produtos: e.target.value })} placeholder={t('Ex.: Coca-Cola 2L (50 un), Guaraná 2L (30 un)')} /></K.Field>
          <K.Field label={t('Observação (opcional)')}><input data-testid="boleto-obs" style={K.inputStyle} value={f.obs} maxLength={300} onChange={(e) => setF({ ...f, obs: e.target.value })} /></K.Field>
          {erro && <Aviso data-testid="boleto-erro">{erro}</Aviso>}
          <button type="button" data-testid="boleto-salvar" style={{ ...K.btnPrimary, width: '100%' }} onClick={salvar}>{t('Guardar boleto')}</button>
        </>)}
      </div>
    </K.Modal>
  );
}

function EditarBoletoModal({ b, fornecedores, onSalvar, onClose }) {
  const [f, setF] = useState({ descricao: b.descricao, fornecedorNome: b.fornecedorNome, produtos: b.produtos, valor: String(b.valor).replace('.', ','), vencimento: b.vencimento, obs: b.obs }); const [erro, setErro] = useState('');
  const pago = b.status === B.STATUS_PAGO;
  return (
    <K.Modal title={t('Editar boleto')} onClose={onClose}>
      <div style={{ fontSize: 11.5, color: MUDO, marginBottom: 10, fontFamily: 'ui-monospace, Menlo, Consolas, monospace', overflowWrap: 'anywhere' }}>{B.formatarLinha(b.linha)}</div>
      {pago && <Aviso tipo="aviso">{t('Boleto pago: valor e vencimento não podem mudar. Reabra o boleto para alterar.')}</Aviso>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
        <K.Field label={t('Valor (R$)')}><input data-testid="boleto-ed-valor" disabled={pago} inputMode="decimal" style={K.inputStyle} value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} /></K.Field>
        <K.Field label={t('Vencimento')}><input data-testid="boleto-ed-venc" disabled={pago} type="date" style={K.inputStyle} value={f.vencimento} onChange={(e) => setF({ ...f, vencimento: e.target.value })} /></K.Field>
      </div>
      <K.Field label={t('Descrição')}><input data-testid="boleto-ed-descricao" style={K.inputStyle} value={f.descricao} maxLength={120} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></K.Field>
      <K.Field label={t('Fornecedor')}><input list="boletos-fornecedores-ed" style={K.inputStyle} value={f.fornecedorNome} maxLength={80} onChange={(e) => setF({ ...f, fornecedorNome: e.target.value })} /><datalist id="boletos-fornecedores-ed">{(fornecedores || []).map((x) => <option key={x.id} value={x.nome} />)}</datalist></K.Field>
      <K.Field label={t('Produtos deste boleto')}><input style={K.inputStyle} value={f.produtos} maxLength={300} onChange={(e) => setF({ ...f, produtos: e.target.value })} /></K.Field>
      <K.Field label={t('Observação (opcional)')}><input style={K.inputStyle} value={f.obs} maxLength={300} onChange={(e) => setF({ ...f, obs: e.target.value })} /></K.Field>
      {erro && <Aviso>{erro}</Aviso>}
      <button type="button" data-testid="boleto-ed-salvar" style={{ ...K.btnPrimary, width: '100%' }} onClick={() => { const r = B.editarBoleto(b, { ...f, valor: String(f.valor).replace(',', '.') }); if (!r.ok) setErro(erroTexto(r)); else onSalvar(r.boleto); }}>{t('Salvar')}</button>
    </K.Modal>
  );
}

function PagarBoletoModal({ b, onPagar, onClose }) {
  const hoje = K.hojeLocal(); const [data, setData] = useState(hoje); const [valor, setValor] = useState(String(b.valor).replace('.', ',')); const [erro, setErro] = useState('');
  return (
    <K.Modal title={t('Marcar como pago')} onClose={onClose}>
      <div style={{ fontSize: 13, color: MUDO, marginBottom: 12 }}>{b.descricao || b.fornecedorNome || b.bancoNome || t('Boleto')} · {brl0(b.valor)}</div>
      <K.Field label={t('Data do pagamento')}><input data-testid="boleto-pg-data" type="date" max={hoje} style={K.inputStyle} value={data} onChange={(e) => setData(e.target.value)} /></K.Field>
      <K.Field label={t('Valor pago (R$)')}><input data-testid="boleto-pg-valor" inputMode="decimal" style={K.inputStyle} value={valor} onChange={(e) => setValor(e.target.value)} /><div style={{ fontSize: 11.5, color: MUDO, marginTop: 4 }}>{t('Mude se pagou com juros, multa ou desconto.')}</div></K.Field>
      {erro && <Aviso>{erro}</Aviso>}
      <button type="button" data-testid="boleto-pg-confirmar" style={{ ...K.btnPrimary, width: '100%' }} onClick={() => { const r = B.marcarPago(b, { data, valor: String(valor).replace(',', '.'), hoje }); if (!r.ok) setErro(erroTexto(r)); else onPagar(r.boleto); }}>{t('Confirmar pagamento')}</button>
    </K.Modal>
  );
}

// ---------------------------------------------------------------- tela principal
export function BoletosModule({ boletos, setBoletos, contasPagar, setContasPagar, fornecedores, notify }) {
  const hoje = K.hojeLocal();
  const [filtro, setFiltro] = useState('abertos'); const [busca, setBusca] = useState(''); const [decresc, setDecresc] = useState(false);
  const [modal, setModal] = useState(null);   // { tipo: 'novo' | 'editar' | 'pagar' | 'excluir', b }
  const [copiado, setCopiado] = useState('');
  const resumo = useMemo(() => B.resumoBoletos(boletos, hoje), [boletos, hoje]);
  const lista = useMemo(() => B.filtrarBoletos(boletos, { filtro, busca, hoje }), [boletos, filtro, busca, hoje]);
  const grupos = useMemo(() => B.agruparBoletos(lista, { decrescente: decresc }), [lista, decresc]);
  const aviso = (m) => { if (notify) notify(m); };
  const troca = (b) => setBoletos((l) => l.map((x) => (x.id === b.id ? b : x)));

  function guardar(b) { setBoletos((l) => [...l, b]); setModal(null); aviso(t('Boleto guardado.')); }
  function pagar(b) {
    troca(b); setModal(null);
    const conta = (contasPagar || []).find((c) => c.id === b.contaPagarId || (c.origem && c.origem.tipo === 'boleto' && c.origem.id === b.id));
    const baixada = B.baixarContaDoBoleto(conta, b); if (baixada) setContasPagar((cs) => cs.map((c) => (c.id === baixada.id ? baixada : c)));
    aviso(baixada ? t('Boleto pago. A conta ligada em Contas a pagar também foi baixada.') : t('Boleto marcado como pago.'));
  }
  function lancar(b) {
    const r = B.boletoParaConta(b, { uid: () => K.uid(), hoje, contas: contasPagar || [] });
    if (!r.ok) { aviso(r.erro === 'vencimento' ? t('Informe o vencimento do boleto (Editar) para lançar em Contas a pagar.') : erroTexto(r)); return; }
    setContasPagar((cs) => [...cs, r.conta]); troca({ ...b, contaPagarId: r.conta.id }); aviso(t('Boleto lançado em Contas a pagar.'));
  }
  async function copiar(b) { try { await navigator.clipboard.writeText(B.limparDigitos(b.linha)); setCopiado(b.id); setTimeout(() => setCopiado(''), 1600); } catch (e) { aviso(B.formatarLinha(b.linha)); } }

  const rotuloSit = (b) => { const s = B.situacaoBoleto(b, hoje); const d = B.diasAte(b.vencimento, hoje);
    return s === 'pago' ? t('Pago em {0}', [K.fmtData(b.pagoEm)]) : s === 'vencido' ? t('Vencido há {0} dia(s)', [-d]) : s === 'hoje' ? t('Vence hoje') : s === 'sem_data' ? t('Sem vencimento') : t('Vence em {0} dia(s)', [d]); };
  const FILTROS = [['abertos', t('Em aberto')], ['semana', t('Vencem em 7 dias')], ['vencidos', t('Vencidos')], ['pagos', t('Pagos')], ['todos', t('Todos')]];
  const card = (testid, titulo, valor, qtd, cor) => <div data-testid={testid} style={{ ...caixa({ padding: 12 }), flex: '1 1 140px' }}><div style={{ fontSize: 11.5, color: MUDO, fontWeight: 700 }}>{titulo}</div><div style={{ fontSize: 18, fontWeight: 800, color: cor || TEXTO }}>{brl0(valor)}</div><div style={{ fontSize: 11.5, color: MUDO }}>{t('{0} boleto(s)', [qtd])}</div></div>;
  const dsem = DIAS_SEMANA(); const nomesMes = MESES();

  return (
    <div data-testid="boletos">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 200 }}><div style={{ fontSize: 20, fontWeight: 800, color: TEXTO }}>{t('Boletos dos produtos')}</div><div style={{ fontSize: 12.5, color: MUDO }}>{t('Escaneie ou digite o boleto do fornecedor. Eles ficam organizados por data de vencimento (ano, mês e dia).')}</div></div>
        <button type="button" data-testid="boleto-novo-abrir" style={K.btnPrimary} onClick={() => setModal({ tipo: 'novo' })}>+ {t('Novo boleto')}</button>
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
        {card('boleto-res-aberto', t('Em aberto'), resumo.valorAberto, resumo.abertos)}
        {card('boleto-res-vencido', t('Vencidos'), resumo.valorVencido, resumo.vencidos, resumo.vencidos ? ERRO : undefined)}
        {card('boleto-res-semana', t('Vencem em 7 dias'), resumo.valorSemana, resumo.semana, resumo.semana ? AVISO : undefined)}
        {card('boleto-res-pago', t('Pagos'), resumo.valorPago, resumo.pagos, resumo.pagos ? OK : undefined)}
      </div>
      <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 8 }}>
        {FILTROS.map(([id, rot]) => <button key={id} type="button" data-testid={'boleto-filtro-' + id} aria-pressed={filtro === id} onClick={() => setFiltro(id)} style={{ border: 'none', borderRadius: 999, padding: '7px 12px', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', whiteSpace: 'nowrap', background: filtro === id ? K.PURPLE : SUAVE, color: filtro === id ? 'white' : 'var(--k-6b6580-text,#6B6580)' }}>{rot}</button>)}
      </div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        <input className="inova-vidro-campo" data-testid="boleto-busca" style={{ ...K.inputStyle, flex: '1 1 200px' }} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={t('Buscar por descrição, fornecedor, produto, valor ou código...')} />
        <button type="button" data-testid="boleto-ordem" style={miniBtn()} onClick={() => setDecresc((d) => !d)}>{decresc ? t('Mais novos primeiro') : t('Mais antigos primeiro')} ↕</button>
      </div>
      {boletos.length === 0 && <K.EmptyState titulo={t('Nenhum boleto ainda')} texto={t('Toque em "Novo boleto" e escaneie o código de barras ou digite a linha digitável.')} acao={t('Novo boleto')} onAcao={() => setModal({ tipo: 'novo' })} />}
      {boletos.length > 0 && lista.length === 0 && <div data-testid="boleto-vazio" style={{ textAlign: 'center', color: MUDO, padding: '30px 10px', fontSize: 13.5 }}>{t('Nenhum boleto nesse filtro.')}</div>}
      {grupos.map((A) => (
        <section key={A.ano} data-testid={'boleto-ano-' + A.ano} style={{ marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, borderBottom: `2px solid ${K.PURPLE}`, paddingBottom: 4, marginBottom: 8, flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: TEXTO }}>{A.ano === 'sem' ? t('Sem vencimento') : A.ano}</h3>
            <span style={{ fontSize: 12.5, color: MUDO }}>{t('{0} boleto(s)', [A.qtd])} · {t('Total')} {brl0(A.total)} · {t('Em aberto')} <b style={{ color: TEXTO }}>{brl0(A.aberto)}</b></span>
          </div>
          {A.meses.map((M) => (
            <div key={M.chave} data-testid={'boleto-mes-' + M.chave} style={{ marginBottom: 12 }}>
              {M.mes && <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, margin: '6px 0', flexWrap: 'wrap' }}>
                <div style={{ fontWeight: 800, fontSize: 14.5, color: K.PURPLE_TEXT }}>{nomesMes[Number(M.mes) - 1]} {t('de')} {A.ano}</div>
                <span data-testid={'boleto-mes-total-' + M.chave} style={{ fontSize: 12, color: MUDO }}>{brl0(M.total)} · {t('em aberto')} {brl0(M.aberto)}</span>
              </div>}
              {M.dias.map((D) => (
                <div key={D.data || 'sem'} data-testid={'boleto-dia-' + (D.data || 'sem')}>
                  {D.dia && <div style={{ fontSize: 12, fontWeight: 700, color: MUDO, margin: '8px 0 4px' }}>{t('Dia {0}', [D.dia])} · {dsem[new Date(D.data + 'T12:00:00').getDay()]}</div>}
                  {D.itens.map((b) => { const s = B.situacaoBoleto(b, hoje); const [cor, fundo] = COR[s]; return (
                    <div key={b.id} data-testid="boleto-item" data-id={b.id} data-situacao={s} data-venc={b.vencimento} className="inova-surgir" style={{ ...caixa({ padding: 12 }), marginBottom: 8, borderLeft: `4px solid ${cor}` }}>
                      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                        <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 14, color: TEXTO, overflowWrap: 'anywhere' }}>{b.descricao || b.fornecedorNome || b.bancoNome || (b.segmento || t('Boleto'))}</div>
                          <div style={{ fontSize: 12, color: MUDO, overflowWrap: 'anywhere' }}>{[b.fornecedorNome && b.descricao ? b.fornecedorNome : '', b.tipo === 'banco' ? (b.bancoNome || (b.banco ? t('Banco') + ' ' + b.banco : '')) : b.segmento, b.produtos].filter(Boolean).join(' • ')}</div>
                          <span data-testid="boleto-situacao" style={{ display: 'inline-block', marginTop: 5, fontSize: 11, fontWeight: 800, color: cor, background: fundo, borderRadius: 99, padding: '2px 9px' }}>{rotuloSit(b)}</span>
                          {b.contaPagarId && <span data-testid="boleto-lancado" style={{ display: 'inline-block', marginTop: 5, marginLeft: 6, fontSize: 11, fontWeight: 700, color: K.PURPLE_TEXT, background: K.PURPLE_SOFT, borderRadius: 99, padding: '2px 9px' }}>{t('Em Contas a pagar')}</span>}
                        </div>
                        <div style={{ textAlign: 'right' }}><div data-testid="boleto-valor-item" style={{ fontWeight: 800, fontSize: 16, color: s === 'pago' ? OK : TEXTO }}>{brl0(s === 'pago' && b.valorPago ? b.valorPago : b.valor)}</div>{b.vencimento && <div style={{ fontSize: 11.5, color: MUDO }}>{t('Vence em')} {K.fmtData(b.vencimento)}</div>}</div>
                      </div>
                      <div style={{ fontSize: 11, color: MUDO, marginTop: 6, fontFamily: 'ui-monospace, Menlo, Consolas, monospace', overflowWrap: 'anywhere' }}>{B.formatarLinha(b.linha)}</div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                        {s !== 'pago' ? <button type="button" data-testid="boleto-pagar" style={miniBtn('white', OK)} onClick={() => setModal({ tipo: 'pagar', b })}>{t('Marcar como pago')}</button> : <button type="button" data-testid="boleto-reabrir" style={miniBtn()} onClick={() => { troca(B.reabrirBoleto(b)); aviso(t('Boleto reaberto.')); }}>{t('Reabrir')}</button>}
                        <button type="button" data-testid="boleto-copiar" style={miniBtn()} onClick={() => copiar(b)}>{copiado === b.id ? t('Copiado!') : t('Copiar código')}</button>
                        {!b.contaPagarId && setContasPagar && <button type="button" data-testid="boleto-lancar" style={miniBtn(K.PURPLE_TEXT, K.PURPLE_SOFT)} onClick={() => lancar(b)}>{t('Lançar em Contas a pagar')}</button>}
                        <button type="button" data-testid="boleto-editar" style={miniBtn()} onClick={() => setModal({ tipo: 'editar', b })}>{t('Editar')}</button>
                        <button type="button" data-testid="boleto-excluir" style={miniBtn(ERRO, ERRO_BG)} onClick={() => setModal({ tipo: 'excluir', b })}>{t('Excluir')}</button>
                      </div>
                    </div>); })}
                </div>
              ))}
            </div>
          ))}
        </section>
      ))}
      <div style={{ fontSize: 11.5, color: MUDO, lineHeight: 1.5, marginTop: 10 }}>{t('O aplicativo lê e confere o código do boleto, mas não consulta o banco nem paga o boleto. Pague pelo seu banco e depois marque como pago aqui. Os boletos ficam salvos na sua conta (não só neste aparelho).')}</div>
      {modal && modal.tipo === 'novo' && <NovoBoletoModal lista={boletos} fornecedores={fornecedores} onSalvar={guardar} onClose={() => setModal(null)} />}
      {modal && modal.tipo === 'editar' && <EditarBoletoModal b={modal.b} fornecedores={fornecedores} onSalvar={(b) => { troca(b); setModal(null); aviso(t('Boleto atualizado.')); }} onClose={() => setModal(null)} />}
      {modal && modal.tipo === 'pagar' && <PagarBoletoModal b={modal.b} onPagar={pagar} onClose={() => setModal(null)} />}
      {modal && modal.tipo === 'excluir' && <K.ConfirmDialog title={t('Excluir boleto?')} danger confirmLabel={t('Excluir')} message={t('O boleto será removido da lista. Se ele foi lançado em Contas a pagar, a conta continua lá.')} onConfirm={() => { setBoletos((l) => l.filter((x) => x.id !== modal.b.id)); setModal(null); aviso(t('Boleto excluído.')); }} onClose={() => setModal(null)} />}
    </div>
  );
}
