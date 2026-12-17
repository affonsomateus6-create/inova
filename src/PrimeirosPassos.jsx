// "Comece por aqui": cartão da tela inicial que guia o lojista novo em 3 passos (produto, cliente, primeira venda).
// Some sozinho quando os 3 passos estão feitos. Também pergunta o ramo da loja (opcional) aqui dentro, em vez de no cadastro.
import React from 'react';
import { Check, Package, Users, ShoppingCart, ChevronRight } from 'lucide-react';

const LINHA = 'var(--k-f0eefa-line,#F0EEFA)';
const MUDO = 'var(--k-8a84a0-text,#8A84A0)';
const ROXO = '#7C3AED';
const ROXO_TXT = 'var(--k-6b1fd8-text,#6B1FD8)';

export function guiaPendente({ produtos, clientes, vendas }) { return !(produtos > 0 && clientes > 0 && vendas > 0); }

export default function PrimeirosPassos({ T, nome, produtos, clientes, vendas, ramoAtual, ramos, rotuloRamo, onProduto, onCliente, onVenda, onRamo, onOcultar }) {
  const passos = [
    { id: 'produto', icone: Package, feito: produtos > 0, titulo: T('Cadastre seu primeiro produto'), texto: T('Nome, preço de venda e estoque. Leva menos de 1 minuto.'), botao: T('Cadastrar produto'), acao: onProduto },
    { id: 'cliente', icone: Users, feito: clientes > 0, titulo: T('Cadastre seu primeiro cliente'), texto: T('Nome e telefone, para registrar fiado e cobrar pelo WhatsApp.'), botao: T('Cadastrar cliente'), acao: onCliente },
    { id: 'venda', icone: ShoppingCart, feito: vendas > 0, titulo: T('Faça sua primeira venda'), texto: T('Escolha o produto, o cliente e a forma de pagamento.'), botao: T('Fazer venda'), acao: onVenda },
  ];
  const feitos = passos.filter((p) => p.feito).length;
  const proximo = passos.find((p) => !p.feito);
  return (
    <div data-testid="primeiros-passos" data-feitos={feitos} style={{ background: 'var(--k-white-bg,white)', borderRadius: 18, border: `1px solid ${LINHA}`, padding: 16, marginBottom: 16, boxShadow: '0 10px 28px rgba(124,58,237,.08)' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 800, letterSpacing: '-0.01em' }}>{T('Comece por aqui')}{nome ? `, ${nome}` : ''}</div>
          <div style={{ fontSize: 12.5, color: MUDO, marginTop: 2 }}>{T('3 passos para começar a usar o INOVA hoje.')}</div>
        </div>
        <span data-testid="passos-progresso" style={{ flex: '0 0 auto', fontSize: 12, fontWeight: 800, color: ROXO_TXT, background: 'var(--k-f3ebff-bg,#F3EBFF)', borderRadius: 999, padding: '5px 10px' }}>{feitos}/3</span>
      </div>
      <div aria-hidden="true" style={{ display: 'flex', gap: 5, margin: '12px 0 4px' }}>{passos.map((p) => <div key={p.id} style={{ flex: 1, height: 5, borderRadius: 5, background: p.feito ? ROXO : 'var(--k-eeecf8-bg,#EEECF8)' }} />)}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
        {passos.map((p, i) => { const Icone = p.icone; const atual = proximo && proximo.id === p.id; return (
          <div key={p.id} data-testid={`passo-${p.id}`} data-feito={p.feito ? '1' : '0'} style={{ display: 'flex', alignItems: 'center', gap: 12, borderRadius: 14, padding: '11px 12px', background: atual ? 'var(--k-f3ebff-bg,#F3EBFF)' : 'var(--k-f6f5fc-bg,#F6F5FC)', border: atual ? `1.5px solid ${ROXO}` : '1.5px solid transparent', opacity: p.feito ? 0.75 : 1 }}>
            <span aria-hidden="true" style={{ width: 34, height: 34, borderRadius: 12, flex: '0 0 auto', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: p.feito ? '#16A34A' : ROXO, color: '#fff' }}>{p.feito ? <Check size={18} /> : <Icone size={17} />}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 14, fontWeight: 800, textDecoration: p.feito ? 'line-through' : 'none' }}>{i + 1}. {p.titulo}</span>
              {!p.feito && <span style={{ display: 'block', fontSize: 12, color: MUDO, marginTop: 2, lineHeight: 1.35 }}>{p.texto}</span>}
            </span>
            {!p.feito && <button type="button" data-testid={`passo-${p.id}-abrir`} onClick={p.acao} style={{ flex: '0 0 auto', display: 'inline-flex', alignItems: 'center', gap: 4, border: atual ? 'none' : `1.5px solid ${ROXO}`, background: atual ? ROXO : 'transparent', color: atual ? '#fff' : ROXO_TXT, borderRadius: 999, padding: '9px 13px', fontSize: 12.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'inherit' }}>{p.botao}<ChevronRight size={14} /></button>}
          </div>); })}
      </div>
      {!ramoAtual && (
        <div data-testid="passos-ramo" style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${LINHA}` }}>
          <div style={{ fontSize: 12.5, fontWeight: 800 }}>{T('Qual é o ramo da sua loja?')} <span style={{ fontWeight: 600, color: MUDO }}>({T('opcional').toLowerCase()})</span></div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
            {ramos.map((r, i) => <button key={r} type="button" data-testid={`passo-ramo-${i}`} onClick={() => onRamo(r)} style={{ border: `1.5px solid ${LINHA}`, background: 'var(--k-white-bg,white)', color: 'inherit', borderRadius: 999, padding: '7px 12px', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>{rotuloRamo(r)}</button>)}
          </div>
        </div>
      )}
      <div style={{ textAlign: 'right', marginTop: 10 }}><button type="button" data-testid="passos-ocultar" onClick={onOcultar} style={{ border: 'none', background: 'transparent', color: MUDO, fontSize: 12, fontWeight: 600, cursor: 'pointer', padding: 4, fontFamily: 'inherit' }}>{T('Ocultar este guia')}</button></div>
    </div>
  );
}
