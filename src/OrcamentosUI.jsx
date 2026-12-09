// =====================================================================================================================
// TELA "Orçamentos e Pedidos": orçamento de venda (cliente, produtos com quantidade e preço, desconto, total, status
// rascunho/enviado/aprovado), PDF com a logo e os dados da empresa, envio por WhatsApp e a aba de pedidos
// (rascunho / em andamento / finalizado). As regras ficam em orcamentos.js e o PDF em orcamentoPdf.js; aqui só tem tela.
// Orçamento e pedido NÃO mexem em estoque, vendas nem financeiro: são documentos. Os componentes comuns do app chegam
// por usarKitOrcamentos() (chamado em App.jsx).
// =====================================================================================================================
import React, { useState, useMemo, useEffect } from 'react';
import * as O from './orcamentos.js';
import { BuscaProduto } from './GestaoUI.jsx';

let K = {};   // T, brl, Modal, Field, inputStyle, btnPrimary, btnGhost, PURPLE, PURPLE_TEXT, ConfirmDialog, EmptyState, fmtData, hojeLocal, uid, nowHM, comprimirFoto
export const usarKitOrcamentos = (k) => { K = k; };
const t = (a, b) => K.T(a, b);
const MUDO = 'var(--k-8a84a0-text,#8A84A0)'; const TEXTO = 'var(--k-1f1b33-text,#1F1B33)'; const LINHA = 'var(--k-f0eefa-line,#F0EEFA)'; const ERRO = 'var(--k-b0472d-text,#B0472D)'; const ERRO_BG = 'var(--k-faece7-bg,#FAECE7)';
const OK = 'var(--k-0f6e56-text,#0F6E56)'; const OK_BG = 'var(--k-e1f5ee-bg,#E1F5EE)'; const AVISO = 'var(--k-8a6b1f-text,#8A6B1F)'; const AVISO_BG = 'var(--k-fff8e8-bg,#FFF8E8)'; const SUAVE = 'var(--k-f6f5fc-bg,#F6F5FC)';
const caixa = (extra) => ({ background: 'var(--k-white-bg,white)', border: `1px solid ${LINHA}`, borderRadius: 14, padding: 14, ...extra });
const miniBtn = (cor = 'var(--k-6b6580-text,#6B6580)', fundo = SUAVE) => ({ border: 'none', background: fundo, color: cor, borderRadius: 9, padding: '8px 12px', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' });
const Aviso = ({ tipo = 'erro', children, ...r }) => <div role={tipo === 'erro' ? 'alert' : undefined} {...r} style={{ fontSize: 12.5, fontWeight: 600, lineHeight: 1.45, borderRadius: 10, padding: '9px 12px', marginBottom: 10, color: tipo === 'erro' ? ERRO : tipo === 'ok' ? OK : AVISO, background: tipo === 'erro' ? ERRO_BG : tipo === 'ok' ? OK_BG : AVISO_BG }}>{children}</div>;
const num = (s) => { const n = Number(String(s == null ? '' : s).replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const fmtQtd = (q) => String(Number(q) || 0).replace('.', ',');

const ROTULO_ORC = { rascunho: () => t('Rascunho'), enviado: () => t('Enviado'), aprovado: () => t('Aprovado') };
const ROTULO_PED = { rascunho: () => t('Rascunho'), em_andamento: () => t('Em andamento'), finalizado: () => t('Finalizado') };
const COR_STATUS = { rascunho: [MUDO, SUAVE], enviado: [AVISO, AVISO_BG], aprovado: [OK, OK_BG], em_andamento: [AVISO, AVISO_BG], finalizado: [OK, OK_BG] };
const Selo = ({ status, rotulos, ...r }) => { const [c, b] = COR_STATUS[status] || COR_STATUS.rascunho; return <span {...r} style={{ fontSize: 11.5, fontWeight: 800, color: c, background: b, borderRadius: 99, padding: '3px 10px', whiteSpace: 'nowrap' }}>{(rotulos[status] || (() => status))()}</span>; };

const MSG = {
  itens: () => t('Adicione pelo menos um produto.'), item_nome: () => t('Dê um nome para todos os itens.'), quantidade: () => t('A quantidade precisa ser maior que zero.'), preco: () => t('O preço não pode ser negativo.'),
  desconto: () => t('O desconto não pode ser maior que o total dos itens.'), total: () => t('O total precisa ser maior que zero.'), validade: () => t('A validade vai de 1 a 365 dias.'),
  cliente: () => t('Escolha ou digite o nome do cliente para enviar ou aprovar.'), aprovado: () => t('Orçamento aprovado não pode ser editado. Duplique para fazer outro.'),
  tem_pedido: () => t('Esse orçamento já virou pedido e não pode ser reaberto.'), reabrir_como_enviado: () => t('Um orçamento aprovado só pode voltar para "Enviado".'),
  nao_aprovado: () => t('Só orçamento aprovado vira pedido.'), ja_tem_pedido: () => t('Esse orçamento já tem pedido.'),
};
const erroTexto = (e) => (MSG[e] ? MSG[e]() : t('Não foi possível concluir.'));
// Envio direto (WhatsApp Business): mensagens de erro em português para os códigos que a função do servidor devolve.
const MSG_ZAP = {
  nao_configurado: () => t('Conecte o WhatsApp Business em "Dados da empresa" para enviar direto.'), telefone: () => t('O telefone do cliente é inválido. Use DDD + número.'),
  pdf: () => t('Não consegui preparar o PDF para o envio.'), pdf_grande: () => t('O PDF ficou grande demais para enviar.'), limite: () => t('Limite de envios por hora atingido. Tente mais tarde.'),
  token: () => t('O WhatsApp recusou a chave (token). Conecte de novo em "Dados da empresa".'),
  janela: () => t('O cliente não fala com você há mais de 24 h, então o WhatsApp só aceita uma mensagem de modelo aprovado. Informe o nome do modelo em "Dados da empresa" ou use "Enviar por WhatsApp".'),
  numero_nao_permitido: () => t('Seu número do WhatsApp Business está em modo de teste: só envia para números da lista de teste da Meta.'),
  nao_entregavel: () => t('O WhatsApp não conseguiu entregar para esse número. Confira se ele tem WhatsApp.'),
  modelo_inexistente: () => t('O modelo não existe ou ainda não foi aprovado na Meta. Confira o nome e o idioma.'),
  modelo_parametros: () => t('O modelo aprovado não bate com o que o app envia (PDF no cabeçalho e 5 variáveis). Veja WHATSAPP-DIRETO.md.'),
  muitas: () => t('O WhatsApp pediu para esperar um pouco. Tente de novo daqui a pouco.'), conta: () => t('Há um problema na sua conta do WhatsApp Business. Veja no painel da Meta.'),
  phone_id: () => t('O "ID do número" tem só dígitos (aparece na Meta, ao lado do telefone).'), token_formato: () => t('Cole o token completo, sem espaços.'),
  modelo_nome: () => t('O nome do modelo usa só letras minúsculas, números e _ (sem acento).'), idioma: () => t('Idioma inválido. Exemplo: pt_BR.'),
  credenciais: () => t('A Meta não aceitou esse ID/token. Confira se o ID é o "Phone number ID" e se o token tem permissão para enviar mensagens.'),
  rede: () => t('Não consegui falar com o serviço de envio. Confira a internet e tente de novo.'),
};
const erroZap = (r) => { const base = (MSG_ZAP[r && r.erro] || (() => t('O WhatsApp recusou o envio.')))(); return r && r.detalhe && !MSG_ZAP[r.erro] ? base + ' (' + r.detalhe + ')' : base; };
const fmtT = () => ({ t: (a, b) => t(a, b), brl: (v) => K.brl(v), data: (d) => K.fmtData(d) });

// ---------------------------------------------------------------- PDF: baixar e compartilhar
async function montarPdf(doc, empresa, tipo) {
  const { gerarPdf, nomeArquivo } = await import('./orcamentoPdf.js');
  const bytes = await gerarPdf(doc, empresa, { tipo, t: (a, b) => t(a, b), fmt: { brl: (v) => K.brl(v), data: (d) => K.fmtData(d) } });
  return { bytes, nome: nomeArquivo(doc, tipo) };
}
function baixar(bytes, nome) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })); const a = document.createElement('a'); a.href = url; a.download = nome; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
const podeCompartilharArquivo = () => { try { if (typeof navigator === 'undefined' || !navigator.share || !navigator.canShare || typeof File === 'undefined') return false; return navigator.canShare({ files: [new File([new Uint8Array(1)], 'a.pdf', { type: 'application/pdf' })] }); } catch (e) { return false; } };

// ---------------------------------------------------------------- módulo (aba)
export function OrcamentosModule({ orcamentos, setOrcamentos, pedidos, setPedidos, clients, products, empresa, setEmpresa, loja, notify }) {
  const [aba, setAba] = useState('orcamentos'); const [statusO, setStatusO] = useState('todos'); const [statusP, setStatusP] = useState('todos'); const [busca, setBusca] = useState('');
  const [form, setForm] = useState(null);       // null | { orcamento? } — modal de criar/editar
  const [detalhe, setDetalhe] = useState(null);  // { tipo: 'orcamento'|'pedido', id }
  const [dadosEmpresa, setDadosEmpresa] = useState(false);
  const hoje = K.hojeLocal();
  const contO = useMemo(() => O.contarPorStatus(orcamentos, O.STATUS_ORCAMENTO), [orcamentos]); const contP = useMemo(() => O.contarPorStatus(pedidos, O.STATUS_PEDIDO), [pedidos]);
  const listaO = useMemo(() => O.filtrar(orcamentos, { status: statusO, busca }), [orcamentos, statusO, busca]);
  const listaP = useMemo(() => O.filtrar(pedidos, { status: statusP, busca }), [pedidos, statusP, busca]);
  const orcDe = (p) => orcamentos.find((o) => o.id === p.orcamentoId);
  const aberto = detalhe && (detalhe.tipo === 'pedido' ? pedidos : orcamentos).find((x) => x.id === detalhe.id);

  const salvarOrcamento = (d, statusDesejado) => {
    if (form && form.orcamento) {
      const base = orcamentos.find((o) => o.id === form.orcamento.id); if (!base) return { ok: false, erro: 'nao_achou' };
      let r = O.atualizarOrcamento(base, d, { clientes: clients, hojeISO: hoje }); if (!r.ok) return r;
      let novo = r.orcamento; if (statusDesejado && statusDesejado !== novo.status) { const m = O.mudarStatusOrcamento(novo, statusDesejado, hoje); if (!m.ok) return m; novo = m.orcamento; }
      setOrcamentos((os) => os.map((o) => (o.id === novo.id ? novo : o))); notify(t('Orçamento {0} salvo.', [O.rotuloNumero(novo.numero)])); return { ok: true, orcamento: novo };
    }
    const r = O.criarOrcamento({ ...d, status: statusDesejado || 'rascunho' }, { orcamentos, clientes: clients, uidFn: K.uid, hojeISO: hoje, horaAgora: K.nowHM() }); if (!r.ok) return r;
    setOrcamentos((os) => [...os, r.orcamento]); notify(t('Orçamento {0} salvo.', [O.rotuloNumero(r.orcamento.numero)])); return r;
  };
  const CAMPOS_STATUS = ['status', 'enviadoEm', 'aprovadoEm', 'atualizadoEm'];   // só estes mudam ao trocar o status (não desfaz, por exemplo, um telefone digitado no mesmo instante)
  const trocarStatusOrc = (o, novo) => { const r = O.mudarStatusOrcamento(orcamentos.find((x) => x.id === o.id) || o, novo, hoje); if (!r.ok) return r; setOrcamentos((os) => os.map((x) => { if (x.id !== o.id) return x; const m = { ...x }; CAMPOS_STATUS.forEach((k) => { if (k in r.orcamento) m[k] = r.orcamento[k]; else delete m[k]; }); return m; })); return r; };
  const gerarPedido = (o) => { const r = O.gerarPedido(o, { pedidos, uidFn: K.uid, hojeISO: hoje }); if (!r.ok) return r; setPedidos((ps) => [...ps, r.pedido]); setOrcamentos((os) => os.map((x) => (x.id === o.id ? r.orcamento : x))); notify(t('Pedido {0} criado.', [O.rotuloPedido(r.pedido.numero)])); return r; };
  const trocarStatusPed = (p, novo) => { const r = O.mudarStatusPedido(p, novo, hoje); if (!r.ok) return r; setPedidos((ps) => ps.map((x) => (x.id === p.id ? r.pedido : x))); return r; };
  const duplicar = (o) => { const c = O.duplicarOrcamento(o, { orcamentos, uidFn: K.uid, hojeISO: hoje }); setOrcamentos((os) => [...os, c]); notify(t('Cópia criada em rascunho: {0}.', [O.rotuloNumero(c.numero)])); return c; };
  const excluirOrc = (o) => { setOrcamentos((os) => os.filter((x) => x.id !== o.id)); notify(t('Orçamento excluído.')); };
  const excluirPed = (p) => { setPedidos((ps) => ps.filter((x) => x.id !== p.id)); setOrcamentos((os) => os.map((x) => (x.pedidoId === p.id ? { ...x, pedidoId: '' } : x))); notify(t('Pedido excluído.')); };

  const abas = [['orcamentos', t('Orçamentos'), orcamentos.length], ['pedidos', t('Pedidos'), pedidos.length]];
  return (
    <div data-testid="orcamentos">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 20, fontWeight: 800, color: TEXTO }}>{t('Orçamentos e pedidos')}</div>
          <div style={{ fontSize: 12.5, color: MUDO, lineHeight: 1.45, maxWidth: 520 }}>{t('Monte orçamentos para seus clientes, gere o PDF com sua logo e envie por WhatsApp. Aprovou? Vire pedido e acompanhe até finalizar.')}</div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" data-testid="orc-empresa" onClick={() => setDadosEmpresa(true)} style={miniBtn()}>{t('Dados da empresa')}</button>
          <button type="button" data-testid="orc-novo" onClick={() => setForm({})} style={{ ...K.btnPrimary, padding: '10px 16px', fontSize: 13.5 }}>{t('Novo orçamento')}</button>
        </div>
      </div>
      {!empresa.nome && !empresa.logo && <div data-testid="orc-dica-empresa" style={{ marginBottom: 12 }}><Aviso tipo="aviso">{t('Para o PDF sair com sua logo e seus dados, preencha "Dados da empresa".')}</Aviso></div>}

      <div role="tablist" className="inova-seg" style={{ display: 'flex', background: 'var(--k-f0eefa-bg,#F0EEFA)', borderRadius: 12, padding: 3, marginBottom: 14, gap: 2 }}>
        {abas.map(([id, rot, n]) => <button key={id} type="button" role="tab" className="inova-seg-item" data-sel={aba === id ? '1' : '0'} aria-selected={aba === id} data-testid={`orc-aba-${id}`} onClick={() => { setAba(id); setBusca(''); }} style={{ flex: 1, border: 'none', borderRadius: 9, padding: '10px 8px', fontWeight: 800, fontSize: 13, cursor: 'pointer', fontFamily: 'inherit', background: aba === id ? 'var(--k-white-bg,white)' : 'transparent', color: aba === id ? K.PURPLE_TEXT : MUDO, boxShadow: aba === id ? '0 1px 4px rgba(0,0,0,0.08)' : 'none' }}>{rot} <span style={{ fontWeight: 600, opacity: 0.8 }}>({n})</span></button>)}
      </div>

      <input data-testid="orc-pesquisa" style={{ ...K.inputStyle, marginBottom: 10 }} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={t('Buscar por cliente, produto ou número...')} />

      {aba === 'orcamentos' ? (
        <>
          <Filtros id="orc-filtro" itens={['todos', ...O.STATUS_ORCAMENTO]} valor={statusO} onChange={setStatusO} cont={{ ...contO, todos: orcamentos.length }} rotulos={{ todos: () => t('Todos'), ...ROTULO_ORC }} />
          {orcamentos.length === 0 && <K.EmptyState titulo={t('Nenhum orçamento ainda')} texto={t('Toque em "Novo orçamento" para criar o primeiro.')} />}
          {orcamentos.length > 0 && listaO.length === 0 && <div data-testid="orc-nenhum" style={{ ...caixa(), color: MUDO, fontSize: 13 }}>{t('Nenhum orçamento encontrado.')}</div>}
          <div style={{ display: 'grid', gap: 10 }}>
            {listaO.map((o) => (
              <button key={o.id} type="button" data-testid={`orc-linha-${o.numero}`} onClick={() => setDetalhe({ tipo: 'orcamento', id: o.id })} style={{ ...caixa(), textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit', color: TEXTO, width: '100%' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}>
                  <b style={{ fontSize: 13 }}>{O.rotuloNumero(o.numero)}</b>
                  <span style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    {O.vencido(o, hoje) && <span data-testid={`orc-vencido-${o.numero}`} style={{ fontSize: 11, fontWeight: 800, color: ERRO, background: ERRO_BG, borderRadius: 99, padding: '3px 9px' }}>{t('Vencido')}</span>}
                    {o.pedidoId && <span style={{ fontSize: 11, fontWeight: 800, color: K.PURPLE_TEXT, background: SUAVE, borderRadius: 99, padding: '3px 9px' }}>{t('Virou pedido')}</span>}
                    <Selo status={o.status} rotulos={ROTULO_ORC} data-testid={`orc-status-${o.numero}`} />
                  </span>
                </div>
                <div style={{ marginTop: 6, fontSize: 15, fontWeight: 700, overflowWrap: 'anywhere' }}>{o.clienteNome || t('Cliente não informado')}</div>
                <div style={{ marginTop: 2, display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12.5, color: MUDO }}>
                  <span>{K.fmtData(o.criadoEm)} · {t('{0} item(ns)', [o.itens.length])}</span><b data-testid={`orc-total-${o.numero}`} style={{ color: K.PURPLE_TEXT, fontSize: 15 }}>{K.brl(o.total)}</b>
                </div>
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <Filtros id="ped-filtro" itens={['todos', ...O.STATUS_PEDIDO]} valor={statusP} onChange={setStatusP} cont={{ ...contP, todos: pedidos.length }} rotulos={{ todos: () => t('Todos'), ...ROTULO_PED }} />
          {pedidos.length === 0 && <K.EmptyState titulo={t('Nenhum pedido ainda')} texto={t('Aprove um orçamento e toque em "Gerar pedido".')} />}
          {pedidos.length > 0 && listaP.length === 0 && <div data-testid="ped-nenhum" style={{ ...caixa(), color: MUDO, fontSize: 13 }}>{t('Nenhum pedido encontrado.')}</div>}
          <div style={{ display: 'grid', gap: 10 }}>
            {listaP.map((p) => (
              <div key={p.id} data-testid={`ped-linha-${p.numero}`} style={{ ...caixa() }}>
                <button type="button" data-testid={`ped-abrir-${p.numero}`} onClick={() => setDetalhe({ tipo: 'pedido', id: p.id })} style={{ all: 'unset', cursor: 'pointer', display: 'block', width: '100%', color: TEXTO }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}><b style={{ fontSize: 13 }}>{O.rotuloPedido(p.numero)}{orcDe(p) ? <span style={{ fontWeight: 500, color: MUDO }}> · {t('de')} {O.rotuloNumero(orcDe(p).numero)}</span> : null}</b><Selo status={p.status} rotulos={ROTULO_PED} data-testid={`ped-status-${p.numero}`} /></div>
                  <div style={{ marginTop: 6, fontSize: 15, fontWeight: 700, overflowWrap: 'anywhere' }}>{p.clienteNome || t('Cliente não informado')}</div>
                  <div style={{ marginTop: 2, display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12.5, color: MUDO }}><span>{K.fmtData(p.criadoEm)} · {t('{0} item(ns)', [p.itens.length])}</span><b style={{ color: K.PURPLE_TEXT, fontSize: 15 }}>{K.brl(p.total)}</b></div>
                </button>
                <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                  {p.status === 'rascunho' && <button type="button" data-testid={`ped-iniciar-${p.numero}`} onClick={() => trocarStatusPed(p, 'em_andamento')} style={miniBtn('white', K.PURPLE)}>{t('Iniciar')}</button>}
                  {p.status === 'em_andamento' && <button type="button" data-testid={`ped-finalizar-${p.numero}`} onClick={() => trocarStatusPed(p, 'finalizado')} style={miniBtn('white', 'var(--k-0f6e56-text,#0F6E56)')}>{t('Finalizar')}</button>}
                  {p.status === 'em_andamento' && <button type="button" data-testid={`ped-voltar-${p.numero}`} onClick={() => trocarStatusPed(p, 'rascunho')} style={miniBtn()}>{t('Voltar para rascunho')}</button>}
                  {p.status === 'finalizado' && <button type="button" data-testid={`ped-reabrir-${p.numero}`} onClick={() => trocarStatusPed(p, 'em_andamento')} style={miniBtn()}>{t('Reabrir')}</button>}
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {form && <OrcamentoForm inicial={form.orcamento} clients={clients} products={products} onSalvar={salvarOrcamento} onClose={() => setForm(null)} onSalvoEEnviar={(o, abriu) => { setForm(null); if (!abriu) setDetalhe({ tipo: 'orcamento', id: o.id, enviar: true }); }} nomeLoja={empresa.nome || loja || ''} />}
      {aberto && <Detalhe tipo={detalhe.tipo} doc={aberto} empresa={empresa} loja={loja} orcDe={orcDe} notify={notify} abrirAoEnviar={!!detalhe.enviar}
        onClose={() => setDetalhe(null)} onEditar={(o) => { setDetalhe(null); setForm({ orcamento: o }); }} onDuplicar={(o) => { const c = duplicar(o); setDetalhe({ tipo: 'orcamento', id: c.id }); }}
        onStatusOrc={trocarStatusOrc} onGerarPedido={(o) => { const r = gerarPedido(o); if (r.ok) { setAba('pedidos'); setDetalhe({ tipo: 'pedido', id: r.pedido.id }); } return r; }}
        onStatusPed={trocarStatusPed} onExcluirOrc={(o) => { excluirOrc(o); setDetalhe(null); }} onExcluirPed={(p) => { excluirPed(p); setDetalhe(null); }} onVerOrc={(o) => { setAba('orcamentos'); setDetalhe({ tipo: 'orcamento', id: o.id }); }}
        onTelefone={(o, tel) => setOrcamentos((os) => os.map((x) => (x.id === o.id ? { ...x, clienteTelefone: tel } : x)))} />}
      {dadosEmpresa && <EmpresaModal empresa={empresa} loja={loja} onSalvar={(e) => { setEmpresa(O.limparEmpresa(e)); notify(t('Dados da empresa salvos.')); setDadosEmpresa(false); }} onClose={() => setDadosEmpresa(false)} />}
    </div>
  );
}

function Filtros({ id, itens, valor, onChange, cont, rotulos }) {
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
      {itens.map((s) => <button key={s} type="button" data-testid={`${id}-${s}`} aria-pressed={valor === s} onClick={() => onChange(s)} style={{ ...miniBtn(valor === s ? 'white' : 'var(--k-4b4560-text,#4B4560)', valor === s ? K.PURPLE : SUAVE), borderRadius: 99, padding: '7px 13px' }}>{rotulos[s]()} <span style={{ opacity: 0.85 }}>({cont[s] || 0})</span></button>)}
    </div>
  );
}

// ---------------------------------------------------------------- formulário: criar / editar orçamento
function OrcamentoForm({ inicial, clients, products, onSalvar, onClose, onSalvoEEnviar, nomeLoja }) {
  const ed = !!inicial;
  const [clienteId, setClienteId] = useState(inicial ? inicial.clienteId || '' : ''); const [nome, setNome] = useState(inicial && !inicial.clienteId ? inicial.clienteNome || '' : ''); const [tel, setTel] = useState(inicial && !inicial.clienteId ? inicial.clienteTelefone || '' : '');
  const [itens, setItens] = useState(inicial ? inicial.itens.map((i) => ({ ...i })) : []); const [desconto, setDesconto] = useState(inicial && inicial.desconto ? String(inicial.desconto).replace('.', ',') : '');
  const [validade, setValidade] = useState(String(inicial ? inicial.validadeDias : O.VALIDADE_PADRAO_DIAS)); const [obs, setObs] = useState(inicial ? inicial.observacoes || '' : ''); const [status, setStatus] = useState(inicial ? inicial.status : 'rascunho');
  const [prodSel, setProdSel] = useState(''); const [qtdNova, setQtdNova] = useState('1'); const [avulso, setAvulso] = useState({ nome: '', qtd: '1', preco: '' }); const [mostrarAvulso, setMostrarAvulso] = useState(false); const [erro, setErro] = useState('');
  const totais = O.calcularTotais(itens.map((i) => ({ ...i, quantidade: num(i.quantidade), valorUnitario: num(i.valorUnitario) })), num(desconto));
  const cliente = clients.find((c) => c.id === clienteId);
  const dados = () => ({ clienteId, clienteNome: clienteId ? '' : nome, clienteTelefone: clienteId ? '' : tel, itens: itens.map((i) => ({ ...i, quantidade: num(i.quantidade), valorUnitario: num(i.valorUnitario) })), desconto: num(desconto), validadeDias: num(validade), observacoes: obs });

  const adicionar = () => {
    const p = products.find((x) => x.id === prodSel); if (!p) return setErro(t('Escolha um produto na busca.'));
    const r = O.adicionarItem(itens.map((i) => ({ ...i, quantidade: num(i.quantidade), valorUnitario: num(i.valorUnitario) })), { id: p.id, nome: p.nome, valorVenda: p.valorVenda }, num(qtdNova)); if (!r.ok) return setErro(erroTexto(r.erro));
    setItens(r.itens); setProdSel(''); setQtdNova('1'); setErro('');
  };
  const adicionarAvulso = () => { if (!avulso.nome.trim()) return setErro(t('Dê um nome para todos os itens.')); const r = O.itemAvulso(avulso.nome, num(avulso.qtd), num(avulso.preco)); setItens((is) => [...is, r]); setAvulso({ nome: '', qtd: '1', preco: '' }); setMostrarAvulso(false); setErro(''); };
  const mudarItem = (i, campo, v) => setItens((is) => is.map((x, k) => (k === i ? { ...x, [campo]: v } : x)));
  const salvar = (depoisEnviar) => {
    const r = onSalvar(dados(), depoisEnviar && status === 'rascunho' ? 'enviado' : status); if (!r.ok) return setErro(erroTexto(r.erro));
    if (!depoisEnviar) return onClose();
    // abre o WhatsApp já aqui (ainda dentro do toque do usuário, senão o navegador bloqueia); sem telefone, abre o detalhe pedindo o número
    const link = O.linkWhatsapp(r.orcamento.clienteTelefone, O.textoWhatsapp(r.orcamento, { loja: nomeLoja, fmt: fmtT() })); let abriu = false;
    if (link) abriu = !!window.open(link, '_blank', 'noopener');
    onSalvoEEnviar(r.orcamento, abriu);
  };
  return (
    <K.Modal title={ed ? t('Editar orçamento {0}', [O.rotuloNumero(inicial.numero)]) : t('Novo orçamento')} onClose={onClose}>
      {erro && <Aviso data-testid="orc-erro">{erro}</Aviso>}
      <K.Field label={t('Cliente')}>
        <select data-testid="orc-cliente" style={K.inputStyle} value={clienteId} onChange={(e) => setClienteId(e.target.value)}>
          <option value="">{t('Outro (digitar o nome)')}</option>
          {[...clients].sort((a, b) => String(a.nome).localeCompare(String(b.nome))).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
        </select>
      </K.Field>
      {clienteId ? (cliente && cliente.telefone ? <div style={{ fontSize: 12, color: MUDO, marginTop: -6, marginBottom: 10 }}>{cliente.telefone}</div> : <div style={{ fontSize: 12, color: AVISO, marginTop: -6, marginBottom: 10 }}>{t('Esse cliente não tem telefone cadastrado.')}</div>) : (
        <>
          <K.Field label={t('Nome do cliente')}><input data-testid="orc-cliente-nome" style={K.inputStyle} value={nome} onChange={(e) => setNome(e.target.value)} maxLength={80} placeholder={t('Ex.: Padaria do Zé')} /></K.Field>
          <K.Field label={t('WhatsApp do cliente (opcional)')}><input data-testid="orc-cliente-tel" inputMode="tel" style={K.inputStyle} value={tel} onChange={(e) => setTel(e.target.value)} maxLength={30} placeholder="(11) 90000-0000" /></K.Field>
        </>
      )}

      <div style={{ ...caixa({ background: SUAVE, padding: 12 }), marginBottom: 12 }}>
        <BuscaProduto products={products} value={prodSel} onChange={setProdSel} id="orc" rotulo={t('Adicionar produto')} />
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div style={{ width: 100 }}><K.Field label={t('Quantidade')}><input data-testid="orc-qtd" inputMode="decimal" style={K.inputStyle} value={qtdNova} onChange={(e) => setQtdNova(e.target.value)} /></K.Field></div>
          <button type="button" data-testid="orc-adicionar" onClick={adicionar} style={{ ...K.btnPrimary, padding: '11px 16px', fontSize: 13.5, marginBottom: 14 }}>{t('Adicionar')}</button>
          <button type="button" data-testid="orc-avulso-abrir" onClick={() => setMostrarAvulso((v) => !v)} style={{ ...miniBtn(), marginBottom: 14 }}>{t('Item avulso')}</button>
        </div>
        {mostrarAvulso && (
          <div data-testid="orc-avulso" style={{ display: 'grid', gap: 8, gridTemplateColumns: 'minmax(0,1fr)' }}>
            <input data-testid="orc-avulso-nome" style={K.inputStyle} placeholder={t('Descrição (ex.: Frete)')} value={avulso.nome} onChange={(e) => setAvulso({ ...avulso, nome: e.target.value })} maxLength={120} />
            <div style={{ display: 'flex', gap: 8 }}>
              <input data-testid="orc-avulso-qtd" inputMode="decimal" style={{ ...K.inputStyle, flex: 1, minWidth: 0 }} placeholder={t('Qtd')} value={avulso.qtd} onChange={(e) => setAvulso({ ...avulso, qtd: e.target.value })} />
              <input data-testid="orc-avulso-preco" inputMode="decimal" style={{ ...K.inputStyle, flex: 2, minWidth: 0 }} placeholder={t('Preço unitário')} value={avulso.preco} onChange={(e) => setAvulso({ ...avulso, preco: e.target.value })} />
              <button type="button" data-testid="orc-avulso-ok" onClick={adicionarAvulso} style={{ ...K.btnPrimary, padding: '10px 14px', fontSize: 13 }}>{t('Incluir')}</button>
            </div>
          </div>
        )}
      </div>

      <div data-testid="orc-itens" style={{ marginBottom: 12 }}>
        {itens.length === 0 && <div data-testid="orc-itens-vazio" style={{ fontSize: 13, color: MUDO, padding: '4px 0 8px' }}>{t('Nenhum item ainda. Busque um produto acima.')}</div>}
        {itens.map((it, i) => (
          <div key={i} data-testid={`orc-item-${i}`} style={{ ...caixa({ padding: 10 }), marginBottom: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
              <div style={{ fontWeight: 700, fontSize: 13.5, overflowWrap: 'anywhere', minWidth: 0 }}>{it.nome}</div>
              <button type="button" data-testid={`orc-item-remover-${i}`} aria-label={t('Remover item')} onClick={() => setItens((is) => is.filter((_, k) => k !== i))} style={miniBtn(ERRO, ERRO_BG)}>×</button>
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'center' }}>
              <label style={{ flex: 1, minWidth: 0, fontSize: 11, color: MUDO }}>{t('Qtd')}<input data-testid={`orc-item-qtd-${i}`} inputMode="decimal" style={{ ...K.inputStyle, marginTop: 3 }} value={String(it.quantidade).replace('.', ',')} onChange={(e) => mudarItem(i, 'quantidade', e.target.value)} /></label>
              <label style={{ flex: 1.3, minWidth: 0, fontSize: 11, color: MUDO }}>{t('Preço unit. (R$)')}<input data-testid={`orc-item-preco-${i}`} inputMode="decimal" style={{ ...K.inputStyle, marginTop: 3 }} value={String(it.valorUnitario).replace('.', ',')} onChange={(e) => mudarItem(i, 'valorUnitario', e.target.value)} /></label>
              <div style={{ flex: 1.2, minWidth: 0, textAlign: 'right' }}><div style={{ fontSize: 11, color: MUDO }}>{t('Subtotal')}</div><b data-testid={`orc-item-sub-${i}`} style={{ fontSize: 14 }}>{K.brl(O.subtotalItem({ quantidade: num(it.quantidade), valorUnitario: num(it.valorUnitario) }))}</b></div>
            </div>
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 130 }}><K.Field label={t('Desconto (R$)')}><input data-testid="orc-desconto" inputMode="decimal" style={K.inputStyle} value={desconto} onChange={(e) => setDesconto(e.target.value)} placeholder="0,00" /></K.Field></div>
        <div style={{ flex: 1, minWidth: 130 }}><K.Field label={t('Validade (dias)')}><input data-testid="orc-validade" inputMode="numeric" style={K.inputStyle} value={validade} onChange={(e) => setValidade(e.target.value)} /></K.Field></div>
      </div>
      <K.Field label={t('Observações (aparecem no PDF)')}><textarea data-testid="orc-obs" style={{ ...K.inputStyle, minHeight: 64, resize: 'vertical' }} value={obs} onChange={(e) => setObs(e.target.value)} maxLength={600} placeholder={t('Ex.: entrega na sexta, pagamento em Pix')} /></K.Field>

      <div style={{ background: SUAVE, borderRadius: 12, padding: '12px 14px', marginBottom: 12 }}>
        {totais.desconto > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: MUDO }}><span>{t('Subtotal')}</span><span data-testid="orc-subtotal">{K.brl(totais.subtotal)}</span></div>}
        {totais.desconto > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: MUDO }}><span>{t('Desconto')}</span><span>- {K.brl(totais.desconto)}</span></div>}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}><b style={{ fontSize: 14 }}>{t('Total')}</b><b data-testid="orc-total" style={{ fontSize: 22, color: K.PURPLE_TEXT }}>{K.brl(totais.total)}</b></div>
      </div>

      <K.Field label={t('Status do orçamento')}>
        <div role="group" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {O.STATUS_ORCAMENTO.map((s) => <button key={s} type="button" data-testid={`orc-form-status-${s}`} aria-pressed={status === s} onClick={() => setStatus(s)} disabled={ed && inicial.status === 'aprovado'} style={{ ...miniBtn(status === s ? 'white' : 'var(--k-4b4560-text,#4B4560)', status === s ? K.PURPLE : SUAVE), borderRadius: 99, padding: '8px 14px' }}>{ROTULO_ORC[s]()}</button>)}
        </div>
      </K.Field>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" data-testid="orc-salvar" onClick={() => salvar(false)} style={{ ...K.btnPrimary, flex: 1, minWidth: 140 }}>{t('Salvar orçamento')}</button>
        <button type="button" data-testid="orc-salvar-enviar" onClick={() => salvar(true)} style={{ ...K.btnGhost, flex: 1, minWidth: 140 }}>{t('Salvar e enviar')}</button>
      </div>
    </K.Modal>
  );
}

// ---------------------------------------------------------------- detalhe (orçamento ou pedido): ações, PDF e WhatsApp
function Detalhe({ tipo, doc, empresa, loja, orcDe, notify, abrirAoEnviar, onClose, onEditar, onDuplicar, onStatusOrc, onGerarPedido, onStatusPed, onExcluirOrc, onExcluirPed, onVerOrc, onTelefone }) {
  const ehPed = tipo === 'pedido'; const rot = ehPed ? O.rotuloPedido(doc.numero) : O.rotuloNumero(doc.numero);
  const [erro, setErro] = useState(abrirAoEnviar ? t('Informe o WhatsApp do cliente com DDD.') : ''); const [ocupado, setOcupado] = useState(false); const [apagar, setApagar] = useState(false); const [telEdit, setTelEdit] = useState(''); const [pedirTel, setPedirTel] = useState(!!abrirAoEnviar);
  const orig = ehPed ? orcDe(doc) : null; const hoje = K.hojeLocal(); const compartilha = podeCompartilharArquivo();
  const [zapSt, setZapSt] = useState(null); const [direto, setDireto] = useState(false); const [modoTel, setModoTel] = useState('wa'); const [okDireto, setOkDireto] = useState('');
  useEffect(() => { let vivo = true; if (!ehPed && K.zap && K.zap.disponivel()) K.zap.status().then((r) => { if (vivo) setZapSt(r && r.ok ? r : null); }); return () => { vivo = false; }; }, [ehPed]);
  const pdf = async (acao) => {
    setOcupado(true); setErro('');
    try {
      const { bytes, nome } = await montarPdf(doc, empresa, tipo);
      if (acao === 'compartilhar') { const arq = new File([bytes], nome, { type: 'application/pdf' }); try { await navigator.share({ files: [arq], title: rot, text: t('{0} de {1}', [rot, empresa.nome || loja || ''])  }); } catch (e) { if (e && e.name !== 'AbortError') baixar(bytes, nome); } }
      else { baixar(bytes, nome); notify(t('PDF gerado: {0}', [nome])); }
    } catch (e) { setErro(t('Não consegui gerar o PDF. Tente de novo.')); }
    setOcupado(false);
  };
  const enviarWhats = (telefone) => {
    const tel = telefone != null ? telefone : doc.clienteTelefone; const link = O.linkWhatsapp(tel, O.textoWhatsapp(doc, { loja: empresa.nome || loja || '', fmt: fmtT() }));
    if (!link) { setPedirTel(true); setErro(t('Informe o WhatsApp do cliente com DDD.')); return; }
    setErro(''); setPedirTel(false);
    if (telefone != null && telefone !== doc.clienteTelefone && !doc.clienteId) onTelefone(doc, telefone);
    const w = window.open(link, '_blank', 'noopener'); if (!w) setErro(t('O navegador bloqueou a abertura do WhatsApp. Permita pop-ups e tente de novo.'));
    if (!ehPed && doc.status === 'rascunho') { const r = onStatusOrc(doc, 'enviado'); if (r.ok) notify(t('Orçamento marcado como enviado.')); }
  };
  const enviarDireto = async (telefone) => {
    const tel = telefone != null ? telefone : doc.clienteTelefone; if (!O.telefoneWhatsapp(tel)) { setModoTel('direto'); setPedirTel(true); setErro(t('Informe o WhatsApp do cliente com DDD.')); return; }
    setDireto(true); setErro(''); setOkDireto(''); setPedirTel(false);
    if (telefone != null && telefone !== doc.clienteTelefone && !doc.clienteId) onTelefone(doc, telefone);   // guarda o número digitado, mesmo que o envio falhe
    try {
      const { bytes, nome } = await montarPdf(doc, empresa, 'orcamento'); const f = fmtT(); const nomeLoja = empresa.nome || loja || '';
      const r = await K.zap.enviar({ telefone: tel, nome: doc.clienteNome, numero: O.rotuloNumero(doc.numero), loja: nomeLoja, total: K.brl(doc.total), validade: K.fmtData(O.validadeAte(doc)), texto: O.textoWhatsapp(doc, { loja: nomeLoja, fmt: f }), pdf: { base64: K.zap.base64(bytes), nome } });
      if (!r.ok) setErro(erroZap(r));
      else {
        if (doc.status === 'rascunho') onStatusOrc(doc, 'enviado');
        setOkDireto(t('Enviado para o WhatsApp de {0}.', [doc.clienteNome || tel])); notify(t('Orçamento enviado pelo WhatsApp.'));
      }
    } catch (e) { setErro(t('Não consegui gerar o PDF. Tente de novo.')); }
    setDireto(false);
  };
  const aprovar = (s) => { const r = onStatusOrc(doc, s); if (!r.ok) setErro(erroTexto(r.erro)); else setErro(''); };
  return (
    <K.Modal title={`${ehPed ? t('Pedido') : t('Orçamento')} ${rot}`} onClose={onClose}>
      {erro && <Aviso data-testid="orc-detalhe-erro">{erro}</Aviso>}
      {okDireto && <Aviso tipo="ok" data-testid="orc-direto-ok">{okDireto}</Aviso>}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
        <Selo status={doc.status} rotulos={ehPed ? ROTULO_PED : ROTULO_ORC} data-testid="orc-detalhe-status" />
        {!ehPed && O.vencido(doc, hoje) && <span data-testid="orc-detalhe-vencido" style={{ fontSize: 12, fontWeight: 800, color: ERRO }}>{t('Vencido em {0}', [K.fmtData(O.validadeAte(doc))])}</span>}
        {!ehPed && !O.vencido(doc, hoje) && <span style={{ fontSize: 12, color: MUDO }}>{t('Válido até {0}', [K.fmtData(O.validadeAte(doc))])}</span>}
      </div>
      <div style={{ fontSize: 16, fontWeight: 800, overflowWrap: 'anywhere' }}>{doc.clienteNome || t('Cliente não informado')}</div>
      <div style={{ fontSize: 12.5, color: MUDO, marginBottom: 10 }}>{doc.clienteTelefone || t('Sem telefone')} · {K.fmtData(doc.criadoEm)}</div>
      {ehPed && orig && <button type="button" data-testid="ped-ver-orcamento" onClick={() => onVerOrc(orig)} style={{ ...miniBtn(K.PURPLE_TEXT), marginBottom: 10 }}>{t('Ver orçamento {0}', [O.rotuloNumero(orig.numero)])}</button>}
      {!ehPed && doc.pedidoId && <div style={{ fontSize: 12.5, color: K.PURPLE_TEXT, fontWeight: 700, marginBottom: 10 }}>{t('Esse orçamento já virou pedido.')}</div>}

      <div data-testid="orc-detalhe-itens" style={{ ...caixa({ padding: 0 }), marginBottom: 10 }}>
        {doc.itens.map((it, i) => (
          <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '10px 12px', borderTop: i ? `1px solid ${LINHA}` : 'none' }}>
            <span style={{ minWidth: 0 }}><span style={{ display: 'block', fontWeight: 600, fontSize: 13.5, overflowWrap: 'anywhere' }}>{it.nome}</span><span style={{ fontSize: 12, color: MUDO }}>{fmtQtd(it.quantidade)} × {K.brl(it.valorUnitario)}</span></span>
            <b style={{ whiteSpace: 'nowrap', fontSize: 13.5 }}>{K.brl(O.subtotalItem(it))}</b>
          </div>
        ))}
        <div style={{ padding: '10px 12px', borderTop: `1px solid ${LINHA}`, background: SUAVE, borderRadius: '0 0 14px 14px' }}>
          {doc.desconto > 0 && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: MUDO }}><span>{t('Desconto')}</span><span>- {K.brl(doc.desconto)}</span></div>}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}><b>{t('Total')}</b><b data-testid="orc-detalhe-total" style={{ fontSize: 20, color: K.PURPLE_TEXT }}>{K.brl(doc.total)}</b></div>
        </div>
      </div>
      {doc.observacoes && <div style={{ fontSize: 13, color: 'var(--k-4b4560-text,#4B4560)', marginBottom: 12, overflowWrap: 'anywhere' }}>{doc.observacoes}</div>}

      {pedirTel && (
        <div style={{ ...caixa({ background: AVISO_BG, padding: 12 }), marginBottom: 12 }}>
          <K.Field label={t('WhatsApp do cliente')}><input data-testid="orc-tel-envio" inputMode="tel" style={K.inputStyle} value={telEdit} onChange={(e) => setTelEdit(e.target.value)} placeholder="(11) 90000-0000" autoFocus /></K.Field>
          <button type="button" data-testid="orc-tel-enviar" onClick={() => (modoTel === 'direto' ? enviarDireto(telEdit) : enviarWhats(telEdit))} style={{ ...K.btnPrimary, width: '100%' }}>{modoTel === 'direto' ? t('Enviar agora') : t('Abrir WhatsApp')}</button>
        </div>
      )}

      <div style={{ display: 'grid', gap: 8 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" data-testid="orc-pdf" disabled={ocupado} onClick={() => pdf('baixar')} style={{ ...K.btnPrimary, flex: 1, minWidth: 140, opacity: ocupado ? 0.6 : 1 }}>{ocupado ? t('Gerando...') : t('Gerar PDF')}</button>
          {compartilha && <button type="button" data-testid="orc-pdf-compartilhar" disabled={ocupado} onClick={() => pdf('compartilhar')} style={{ ...K.btnGhost, flex: 1, minWidth: 140 }}>{t('Compartilhar PDF')}</button>}
          <button type="button" data-testid="orc-whatsapp" onClick={() => { setModoTel('wa'); enviarWhats(); }} style={{ ...K.btnGhost, flex: 1, minWidth: 140 }}>{t('Enviar por WhatsApp')}</button>
          {!ehPed && zapSt && zapSt.configurado && <button type="button" data-testid="orc-whatsapp-direto" disabled={direto} onClick={() => enviarDireto()} style={{ ...K.btnPrimary, flex: '1 1 100%', opacity: direto ? 0.6 : 1 }}>{direto ? t('Enviando...') : t('Enviar direto para o cliente')}</button>}
        </div>
        {!ehPed && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {doc.status === 'rascunho' && <button type="button" data-testid="orc-marcar-enviado" onClick={() => aprovar('enviado')} style={miniBtn()}>{t('Marcar como enviado')}</button>}
            {doc.status !== 'aprovado' && <button type="button" data-testid="orc-aprovar" onClick={() => aprovar('aprovado')} style={miniBtn('white', 'var(--k-0f6e56-text,#0F6E56)')}>{t('Aprovar')}</button>}
            {doc.status === 'aprovado' && !doc.pedidoId && <button type="button" data-testid="orc-gerar-pedido" onClick={() => { const r = onGerarPedido(doc); if (!r.ok) setErro(erroTexto(r.erro)); }} style={miniBtn('white', K.PURPLE)}>{t('Gerar pedido')}</button>}
            {doc.status === 'aprovado' && !doc.pedidoId && <button type="button" data-testid="orc-reabrir" onClick={() => aprovar('enviado')} style={miniBtn()}>{t('Reabrir (volta para enviado)')}</button>}
            {O.podeEditarOrcamento(doc) && <button type="button" data-testid="orc-editar" onClick={() => onEditar(doc)} style={miniBtn()}>{t('Editar')}</button>}
            <button type="button" data-testid="orc-duplicar" onClick={() => onDuplicar(doc)} style={miniBtn()}>{t('Duplicar')}</button>
          </div>
        )}
        {ehPed && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {doc.status === 'rascunho' && <button type="button" data-testid="ped-detalhe-iniciar" onClick={() => onStatusPed(doc, 'em_andamento')} style={miniBtn('white', K.PURPLE)}>{t('Iniciar')}</button>}
            {doc.status === 'em_andamento' && <button type="button" data-testid="ped-detalhe-finalizar" onClick={() => onStatusPed(doc, 'finalizado')} style={miniBtn('white', 'var(--k-0f6e56-text,#0F6E56)')}>{t('Finalizar')}</button>}
            {doc.status === 'em_andamento' && <button type="button" onClick={() => onStatusPed(doc, 'rascunho')} style={miniBtn()}>{t('Voltar para rascunho')}</button>}
            {doc.status === 'finalizado' && <button type="button" onClick={() => onStatusPed(doc, 'em_andamento')} style={miniBtn()}>{t('Reabrir')}</button>}
          </div>
        )}
        <button type="button" data-testid="orc-excluir" onClick={() => setApagar(true)} style={{ ...miniBtn(ERRO, ERRO_BG), justifySelf: 'start' }}>{t('Excluir')}</button>
      </div>
      {apagar && <K.ConfirmDialog title={t('Excluir')} danger confirmLabel={t('Excluir')} message={ehPed ? t('Excluir o pedido {0}? O orçamento de origem continua salvo.', [rot]) : t('Excluir o orçamento {0}?', [rot]) + (doc.pedidoId ? ' ' + t('O pedido gerado continua salvo.') : '')} onClose={() => setApagar(false)} onConfirm={() => { setApagar(false); ehPed ? onExcluirPed(doc) : onExcluirOrc(doc); }} />}
    </K.Modal>
  );
}

// ---------------------------------------------------------------- dados da empresa (aparecem no PDF)
function EmpresaModal({ empresa, loja, onSalvar, onClose }) {
  const [e, setE] = useState({ logo: '', nome: loja || '', documento: '', telefone: '', email: '', endereco: '', rodape: '', ...empresa, ...(empresa.nome ? {} : { nome: loja || '' }) }); const [erro, setErro] = useState('');
  const set = (k, v) => setE((x) => ({ ...x, [k]: v }));
  const escolherLogo = async (ev) => {
    const f = ev.target.files && ev.target.files[0]; if (!f) return; if (!/^image\//.test(f.type)) return setErro(t('Escolha um arquivo de imagem.'));
    const url = await K.comprimirFoto(f, 360, 0.85); const limpo = O.limparEmpresa({ logo: url }).logo;
    if (!limpo) { setErro(t('Não consegui usar essa imagem. Use PNG ou JPG.')); return; } set('logo', limpo); setErro('');
  };
  const campo = (k, rotulo, extra = {}) => <K.Field label={rotulo}><input data-testid={`emp-${k}`} style={K.inputStyle} value={e[k] || ''} onChange={(ev) => set(k, ev.target.value)} {...extra} /></K.Field>;
  return (
    <K.Modal title={t('Dados da empresa')} onClose={onClose}>
      <div style={{ fontSize: 12.5, color: MUDO, lineHeight: 1.45, marginBottom: 12 }}>{t('Esses dados aparecem no topo do PDF do orçamento e do pedido.')}</div>
      {erro && <Aviso data-testid="emp-erro">{erro}</Aviso>}
      <K.Field label={t('Logo')}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <div style={{ width: 72, height: 72, borderRadius: 12, border: `1px dashed ${LINHA}`, display: 'flex', alignItems: 'center', justifyContent: 'center', background: SUAVE, overflow: 'hidden', flexShrink: 0 }}>
            {e.logo ? <img data-testid="emp-logo-previa" alt={t('Logo')} src={e.logo} style={{ maxWidth: '100%', maxHeight: '100%' }} /> : <span style={{ fontSize: 11, color: MUDO }}>{t('sem logo')}</span>}
          </div>
          <div style={{ display: 'grid', gap: 6 }}>
            <label style={{ ...miniBtn(K.PURPLE_TEXT), display: 'inline-block', textAlign: 'center' }}>{e.logo ? t('Trocar logo') : t('Escolher logo')}<input data-testid="emp-logo" type="file" accept="image/png,image/jpeg" onChange={escolherLogo} style={{ display: 'none' }} /></label>
            {e.logo && <button type="button" data-testid="emp-logo-remover" onClick={() => set('logo', '')} style={miniBtn(ERRO, ERRO_BG)}>{t('Remover')}</button>}
          </div>
        </div>
      </K.Field>
      {campo('nome', t('Nome da empresa'), { maxLength: 80 })}
      {campo('documento', t('CNPJ ou CPF'), { maxLength: 30, placeholder: '00.000.000/0000-00' })}
      {campo('telefone', t('Telefone / WhatsApp'), { maxLength: 30, inputMode: 'tel' })}
      {campo('email', t('E-mail'), { maxLength: 80, inputMode: 'email' })}
      {campo('endereco', t('Endereço'), { maxLength: 160 })}
      {campo('rodape', t('Rodapé do PDF'), { maxLength: 200, placeholder: t('Ex.: Obrigado pela preferência! Pix: seu@email.com') })}
      <ZapConexao />
      <button type="button" data-testid="emp-salvar" onClick={() => onSalvar(e)} style={{ ...K.btnPrimary, width: '100%' }}>{t('Salvar dados')}</button>
    </K.Modal>
  );
}

// ---------------------------------------------------------------- conexão com o WhatsApp Business (envio direto)
function ZapConexao() {
  const zap = K.zap; const [st, setSt] = useState(null); const [carregando, setCarregando] = useState(true); const [f, setF] = useState({ phoneNumberId: '', token: '', modelo: '', idioma: 'pt_BR' }); const [erro, setErro] = useState(''); const [ok, setOk] = useState(''); const [ocupado, setOcupado] = useState(false);
  useEffect(() => { let vivo = true; if (zap && zap.disponivel()) zap.status().then((r) => { if (vivo) { setSt(r && r.ok ? r : null); setCarregando(false); } }); else setCarregando(false); return () => { vivo = false; }; }, []);
  if (!zap || !zap.disponivel()) return null;
  const conectar = async () => { setOcupado(true); setErro(''); setOk(''); const r = await zap.conectar(f); setOcupado(false); if (!r.ok) return setErro(erroZap(r)); setSt(r); setF({ ...f, token: '' }); setOk(t('WhatsApp Business conectado.')); };
  const desconectar = async () => { setOcupado(true); setErro(''); setOk(''); const r = await zap.desconectar(); setOcupado(false); if (!r.ok) return setErro(erroZap(r)); setSt(r); setOk(t('WhatsApp Business desconectado.')); };
  return (
    <div data-testid="zap-secao" style={{ ...caixa({ background: SUAVE, padding: 12 }), margin: '4px 0 14px' }}>
      <div style={{ fontWeight: 800, fontSize: 13.5, marginBottom: 4 }}>{t('Envio direto pelo WhatsApp Business')}</div>
      <div style={{ fontSize: 12, color: MUDO, lineHeight: 1.45, marginBottom: 10 }}>{t('Opcional. Com isso conectado, o botão "Enviar direto para o cliente" manda o PDF sem você abrir o WhatsApp. Precisa de uma conta WhatsApp Business (API da Meta). Passo a passo em WHATSAPP-DIRETO.md.')}</div>
      {erro && <Aviso data-testid="zap-erro">{erro}</Aviso>}{ok && <Aviso tipo="ok" data-testid="zap-ok">{ok}</Aviso>}
      {carregando && <div style={{ fontSize: 12.5, color: MUDO }}>{t('Verificando...')}</div>}
      {!carregando && st && st.configurado && (
        <div>
          <div data-testid="zap-estado" style={{ fontSize: 13, fontWeight: 700, color: OK, marginBottom: 4 }}>{t('Conectado')}: {st.numero || ''}{st.nome ? ' · ' + st.nome : ''}</div>
          <div style={{ fontSize: 12, color: MUDO, marginBottom: 10 }}>{st.modelo ? t('Modelo aprovado: {0} ({1})', [st.modelo, st.idioma]) : t('Sem modelo: só funciona com clientes que falaram com você nas últimas 24 h.')}</div>
          <button type="button" data-testid="zap-desconectar" disabled={ocupado} onClick={desconectar} style={miniBtn(ERRO, ERRO_BG)}>{t('Desconectar')}</button>
        </div>
      )}
      {!carregando && !(st && st.configurado) && (
        <div>
          <K.Field label={t('ID do número (Phone number ID)')}><input data-testid="zap-phone" inputMode="numeric" style={K.inputStyle} value={f.phoneNumberId} onChange={(e) => setF({ ...f, phoneNumberId: e.target.value })} autoComplete="off" /></K.Field>
          <K.Field label={t('Token de acesso')}><input data-testid="zap-token" type="password" style={K.inputStyle} value={f.token} onChange={(e) => setF({ ...f, token: e.target.value })} autoComplete="off" spellCheck={false} /></K.Field>
          <K.Field label={t('Nome do modelo aprovado (opcional)')}><input data-testid="zap-modelo" style={K.inputStyle} value={f.modelo} onChange={(e) => setF({ ...f, modelo: e.target.value })} placeholder="orcamento_enviado" autoCapitalize="none" /></K.Field>
          <K.Field label={t('Idioma do modelo')}><input data-testid="zap-idioma" style={K.inputStyle} value={f.idioma} onChange={(e) => setF({ ...f, idioma: e.target.value })} placeholder="pt_BR" /></K.Field>
          <button type="button" data-testid="zap-conectar" disabled={ocupado} onClick={conectar} style={{ ...K.btnPrimary, width: '100%', opacity: ocupado ? 0.6 : 1 }}>{ocupado ? t('Conectando...') : t('Conectar WhatsApp Business')}</button>
        </div>
      )}
    </div>
  );
}
