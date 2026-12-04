// Painel do LIMITE DE FIADO: mostra a conta (limite, quanto já deve, esta venda, quanto cabe) e, se o fiado passa do limite,
// deixa o DONO aumentar o limite na hora. Usado na Nova venda, no carrinho do leitor e no "acrescentar à venda".
// Recebe o texto traduzido (t) e o formatador de dinheiro (brl) por props: não depende do resto do app.
import React, { useState } from 'react';

const COR = {
  erro: { fg: 'var(--k-b0472d-text,#B0472D)', bg: 'var(--k-faece7-bg,#FAECE7)', linha: 'var(--k-faece7-line,#F3C9BD)' },
  aviso: { fg: 'var(--k-8a5a00-text,#8A5A00)', bg: 'var(--k-fff4db-bg,#FFF4DB)', linha: 'var(--k-f3dfa8-line,#F3DFA8)' },
  ok: { fg: 'var(--k-0f6e56-text,#0F6E56)', bg: 'var(--k-e1f5ee-bg,#E1F5EE)', linha: 'var(--k-c5e8dc-line,#C5E8DC)' },
  neutro: { fg: 'var(--k-6b6580-text,#6B6580)', bg: 'var(--k-f6f5fc-bg,#F6F5FC)', linha: 'var(--k-eee-line,#EEE)' },
};
const input = { width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--k-eee-line,#DDD)', fontSize: 14, fontFamily: 'inherit', background: 'var(--k-white-bg,white)', color: 'inherit' };
const btn = (cor, cheio) => ({ border: cheio ? 'none' : `1px solid ${cor.linha}`, background: cheio ? cor.fg : 'transparent', color: cheio ? 'var(--k-white-bg,white)' : cor.fg, borderRadius: 10, padding: '9px 12px', fontWeight: 700, fontSize: 12.5, cursor: 'pointer', fontFamily: 'inherit' });

export function LimiteFiadoPainel({ analise, t, brl, podeAumentar = false, semCliente = false, onAumentar, prefixo = 'lf' }) {
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState('');
  const [erro, setErro] = useState('');
  if (!analise || !analise.limitado) return null;
  const a = analise;
  const bloqueado = !a.ok;
  const cor = bloqueado ? COR.erro : a.estado === 'cheio' ? COR.aviso : a.estado === 'perto' ? COR.aviso : COR.neutro;
  const titulo = bloqueado ? t('Limite de fiado excedido') : a.estado === 'cheio' ? t('Fiado no limite') : a.estado === 'perto' ? t('Perto do limite de fiado') : t('Limite de fiado');
  const pct = Math.max(0, Math.min(100, a.percentual || 0));
  const linha = (rot, v, id, forte) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12.5, padding: '2px 0' }}>
      <span style={{ opacity: 0.85 }}>{rot}</span><b data-testid={`${prefixo}-${id}`} style={{ fontWeight: forte ? 800 : 700 }}>{v}</b>
    </div>
  );
  function abrir() { setValor(String(a.sugerido || Math.ceil(a.apos))); setErro(''); setEditando(true); }
  function salvar() {
    const r = onAumentar && onAumentar(valor);
    if (r && r.ok) { setEditando(false); setErro(''); } else setErro(t('Digite um valor válido para o novo limite.'));
  }
  function liberar() { const r = onAumentar && onAumentar({ semLimite: true }); if (r && r.ok) setEditando(false); }
  return (
    <div data-testid={`${prefixo}-painel`} data-estado={a.estado} role={bloqueado ? 'alert' : 'status'} style={{ background: cor.bg, color: cor.fg, border: `1px solid ${cor.linha}`, borderRadius: 12, padding: 12, marginBottom: 14, lineHeight: 1.45 }}>
      <div data-testid={`${prefixo}-estado`} style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 6 }}>{titulo}</div>
      {linha(a.tipo === 'padrao' ? t('Limite (padrão da loja)') : t('Limite deste cliente'), brl(a.limite), 'limite')}
      {linha(t('Já deve'), brl(a.saldo), 'deve')}
      {a.novoFiado > 0 && linha(t('Esta venda no fiado'), brl(a.novoFiado), 'venda')}
      {a.novoFiado > 0 && linha(t('Ficaria devendo'), brl(a.apos), 'apos', true)}
      {linha(t('Ainda cabe'), brl(a.disponivel), 'disponivel')}
      <div aria-hidden="true" style={{ height: 6, borderRadius: 99, background: 'rgba(127,127,127,.2)', margin: '8px 0 2px', overflow: 'hidden' }}>
        <div style={{ width: pct + '%', height: '100%', background: cor.fg, borderRadius: 99 }} />
      </div>
      {bloqueado && (
        <div data-testid={`${prefixo}-bloqueio`} style={{ fontSize: 12.5, marginTop: 8 }}>
          {a.novoFiado > 0 && a.disponivel === 0 && a.saldo >= a.limite
            ? t('Este cliente já está no limite. Para vender fiado, ele precisa pagar ou o limite precisa aumentar.')
            : t('Esta venda passa {0} do limite. Escolha outra forma de pagamento ou aumente o limite.', [brl(a.excesso)])}
        </div>
      )}
      {bloqueado && !podeAumentar && <div data-testid={`${prefixo}-aviso-dono`} style={{ fontSize: 12, marginTop: 6, fontWeight: 700 }}>{t('Só o dono pode aumentar o limite.')}</div>}
      {bloqueado && podeAumentar && semCliente && <div data-testid={`${prefixo}-aviso-sem-cliente`} style={{ fontSize: 12, marginTop: 6, fontWeight: 700 }}>{t('Cadastre o cliente e defina o limite dele, ou escolha outra forma de pagamento.')}</div>}
      {bloqueado && podeAumentar && !semCliente && !editando && (
        <button type="button" data-testid={`${prefixo}-aumentar`} onClick={abrir} style={{ ...btn(cor, true), marginTop: 10, width: '100%' }}>{t('Aumentar limite deste cliente')}</button>
      )}
      {bloqueado && podeAumentar && !semCliente && editando && (
        <div data-testid={`${prefixo}-edicao`} style={{ marginTop: 10, background: 'var(--k-white-bg,white)', color: 'var(--k-1a1626-text,#1A1626)', borderRadius: 10, padding: 10 }}>
          <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 6 }}>{t('Novo limite de fiado (R$)')}</label>
          <input data-testid={`${prefixo}-novo-valor`} inputMode="decimal" style={input} value={valor} onChange={(e) => { setValor(e.target.value); setErro(''); }} />
          {erro && <div data-testid={`${prefixo}-erro`} style={{ fontSize: 12, marginTop: 6, color: COR.erro.fg, fontWeight: 600 }}>{erro}</div>}
          <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            <button type="button" data-testid={`${prefixo}-salvar-limite`} onClick={salvar} style={{ ...btn(COR.ok, true), flex: '1 1 140px' }}>{t('Salvar novo limite')}</button>
            <button type="button" data-testid={`${prefixo}-sem-limite`} onClick={liberar} style={{ ...btn(COR.neutro, false), flex: '1 1 120px' }}>{t('Liberar sem limite')}</button>
            <button type="button" data-testid={`${prefixo}-cancelar`} onClick={() => setEditando(false)} style={{ ...btn(COR.neutro, false), flex: '0 0 auto' }}>{t('Cancelar')}</button>
          </div>
        </div>
      )}
    </div>
  );
}

// Selo pequeno para a lista de clientes: "Limite R$ 200" / "Perto do limite" / "Limite atingido".
export function SeloLimite({ situacao, t, brl }) {
  if (!situacao || situacao.nivel === 'nenhum') return null;
  const cor = situacao.nivel === 'cheio' ? COR.erro : situacao.nivel === 'perto' ? COR.aviso : COR.neutro;
  const texto = situacao.nivel === 'cheio' ? t('Limite atingido') : situacao.nivel === 'perto' ? t('Perto do limite') : t('Limite {0}', [brl(situacao.limite)]);
  return <div data-testid="selo-limite" data-nivel={situacao.nivel} style={{ display: 'inline-block', fontSize: 10.5, fontWeight: 700, color: cor.fg, background: cor.bg, border: `1px solid ${cor.linha}`, padding: '2px 8px', borderRadius: 99, marginTop: 4 }}>{texto}</div>;
}
