// =====================================================================================================================
// TELAS de: custos de produção (dentro de Investimentos), despesas da equipe (na ficha de cada funcionário e no resumo da
// Equipe e do Financeiro) e "Recebi de vendas" (Financeiro). As regras e contas ficam em custosEquipe.js; aqui só tem tela.
// Os estilos/componentes comuns do app chegam por usarKitCustos() (chamado em App.jsx).
// =====================================================================================================================
import React, { useState, useMemo } from 'react';
import * as C from './custosEquipe.js';

let K = {};   // T, brl, Modal, Field, inputStyle, btnPrimary, btnGhost, PURPLE, PURPLE_TEXT, PURPLE_SOFT, SegTabs, EmptyState, ConfirmDialog, fmtData, hojeLocal, rotuloMes
export const usarKitCustos = (k) => { K = k; };
const t = (a, b) => K.T(a, b);
const MUDO = 'var(--k-8a84a0-text,#8A84A0)'; const TEXTO = 'var(--k-1f1b33-text,#1F1B33)'; const LINHA = 'var(--k-f0eefa-line,#F0EEFA)';
const ERRO = 'var(--k-b0472d-text,#B0472D)'; const ERRO_BG = 'var(--k-faece7-bg,#FAECE7)'; const OK = 'var(--k-0f6e56-text,#0F6E56)'; const OK_BG = 'var(--k-e1f5ee-bg,#E1F5EE)';
const caixa = (extra) => ({ background: 'var(--k-white-bg,white)', border: `1px solid ${LINHA}`, borderRadius: 14, padding: 14, ...extra });
const miniBtn = (cor = 'var(--k-6b6580-text,#6B6580)', fundo = 'var(--k-f6f5fc-bg,#F6F5FC)') => ({ border: 'none', background: fundo, color: cor, borderRadius: 8, padding: '6px 10px', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' });
const Aviso = ({ children, ...r }) => <div role="alert" {...r} style={{ fontSize: 12.5, fontWeight: 600, lineHeight: 1.45, borderRadius: 10, padding: '9px 12px', marginBottom: 10, color: ERRO, background: ERRO_BG }}>{children}</div>;
const Cartao = ({ rotulo, valor, sub, id, cor }) => (
  <div style={{ ...caixa({ padding: '14px 16px' }), minWidth: 0 }}>
    <div style={{ fontSize: 12, color: MUDO, fontWeight: 600 }}>{rotulo}</div>
    <div data-testid={id} style={{ fontSize: 22, fontWeight: 800, color: cor || K.PURPLE_TEXT, margin: '4px 0 2px', letterSpacing: '-0.02em', overflowWrap: 'anywhere' }}>{valor}</div>
    {sub && <div style={{ fontSize: 11.5, color: MUDO }}>{sub}</div>}
  </div>);
const GRADE = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12, marginBottom: 16 };

const MSG = {
  nome: () => t('Escreva o nome da produção.'), data: () => t('Informe uma data válida.'), data_futura: () => t('A data não pode ser no futuro.'),
  sem_materiais: () => t('Adicione pelo menos um material.'), materiais_demais: () => t('São materiais demais em um só registro (máximo 100).'),
  material_nome: () => t('Escreva o nome do material.'), material_qtd: () => t('Informe uma quantidade maior que zero.'), material_unidade: () => t('Escolha a unidade de medida.'),
  material_valor: () => t('Informe o valor do material (maior que zero).'), valor_alto: () => t('Esse valor é alto demais. Confira.'), nao_achou: () => t('Não encontrei o registro. Atualize a tela e tente de novo.'),
  funcionario: () => t('Escolha o funcionário.'), tipo: () => t('Escolha o tipo da despesa.'), descricao: () => t('Em "Outros", escreva o que foi a despesa.'),
  descricao_longa: () => t('A descrição está muito longa (máximo 120 letras).'), valor: () => t('Informe um valor maior que zero.'),
};
const erroTexto = (e, indice) => { const m = MSG[e] ? MSG[e]() : t('Não foi possível salvar.'); return typeof indice === 'number' ? t('Material {0}: {1}', [indice + 1, m]) : m; };
const rotUn = (u) => ({ un: t('un'), kg: 'kg', g: 'g', L: 'L', ml: 'ml', cx: t('caixa'), pct: t('pacote'), dz: t('dúzia'), m: 'm' }[u] || u);
export const rotuloTipoDespesa = (x) => ({ alimentacao: t('Alimentação'), passagem: t('Passagem de ônibus'), ajuda_custo: t('Ajuda de custo'), outros: t('Outros') }[x] || x);
const fmtQtd = (q) => String(q).replace('.', ',');

// ===================================================================================== CUSTOS DE PRODUÇÃO
function FormCusto({ inicial, onSalvar, onClose }) {
  const vazio = () => ({ nome: '', data: K.hojeLocal(), observacoes: '', materiais: [{ nome: '', quantidade: '1', unidade: 'un', valor: '' }] });
  const [f, setF] = useState(() => (inicial ? { nome: inicial.nome, data: inicial.data, observacoes: inicial.observacoes || '', materiais: inicial.materiais.map((m) => ({ id: m.id, nome: m.nome, quantidade: fmtQtd(m.quantidade), unidade: m.unidade, valor: String(m.valor).replace('.', ',') })) } : vazio()));
  const [erro, setErro] = useState(null);
  const muda = (campo, v) => { setF((x) => ({ ...x, [campo]: v })); setErro(null); };
  const mudaMat = (i, campo, v) => { setF((x) => ({ ...x, materiais: x.materiais.map((m, j) => (j === i ? { ...m, [campo]: v } : m)) })); setErro(null); };
  const total = C.reais(f.materiais.reduce((a, m) => { const v = C.lerValor(m.valor); return a + (v > 0 ? C.centavos(v) : 0); }, 0));
  const salvar = () => { const r = onSalvar(f, inicial ? inicial.id : null); if (r && r.ok === false) setErro({ erro: r.erro, indice: r.indice }); };
  const campoMat = { ...K.inputStyle, padding: '10px 10px', fontSize: 15 };
  return (
    <K.Modal title={inicial ? t('Editar investimento') : t('Nova produção')} onClose={onClose} wide>
      <div data-testid="custo-form">
        <K.Field label={t('Nome da produção ou atividade')}><input data-testid="custo-nome" style={{ ...K.inputStyle, fontSize: 15 }} value={f.nome} maxLength={80} placeholder={t('Ex: Brigadeiro de festa')} onChange={(e) => muda('nome', e.target.value)} /></K.Field>
        <K.Field label={t('Data')}><input data-testid="custo-data" type="date" style={{ ...K.inputStyle, fontSize: 15 }} value={f.data} max={K.hojeLocal()} onChange={(e) => muda('data', e.target.value)} /></K.Field>
        <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--k-6b6580-text,#6B6580)', margin: '4px 0 8px' }}>{t('Materiais usados')}</div>
        {f.materiais.map((m, i) => (
          <div key={i} data-testid="material-linha" style={{ ...caixa({ padding: 10 }), marginBottom: 8, background: 'var(--k-faf9fe-bg,#FAF9FE)' }}>
            <input data-testid={'mat-nome-' + i} aria-label={t('Nome do material')} style={campoMat} value={m.nome} maxLength={80} placeholder={t('Material (ex: Chocolate)')} onChange={(e) => mudaMat(i, 'nome', e.target.value)} />
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr) minmax(0,1.2fr)', gap: 8, marginTop: 8 }}>
              <input data-testid={'mat-qtd-' + i} aria-label={t('Quantidade')} inputMode="decimal" style={campoMat} value={m.quantidade} placeholder={t('Qtd')} onChange={(e) => mudaMat(i, 'quantidade', e.target.value)} />
              <select data-testid={'mat-un-' + i} aria-label={t('Unidade de medida')} style={campoMat} value={m.unidade} onChange={(e) => mudaMat(i, 'unidade', e.target.value)}>{C.UNIDADES.map((u) => <option key={u} value={u}>{rotUn(u)}</option>)}</select>
              <input data-testid={'mat-valor-' + i} aria-label={t('Valor do material em reais')} inputMode="decimal" style={campoMat} value={m.valor} placeholder={t('Valor R$')} onChange={(e) => mudaMat(i, 'valor', e.target.value)} />
            </div>
            {f.materiais.length > 1 && <div style={{ textAlign: 'right', marginTop: 6 }}><button type="button" data-testid={'mat-remover-' + i} style={miniBtn(ERRO, ERRO_BG)} onClick={() => setF((x) => ({ ...x, materiais: x.materiais.filter((_, j) => j !== i) }))}>{t('Remover material')}</button></div>}
          </div>))}
        <button type="button" data-testid="custo-add-material" style={{ ...K.btnGhost, width: '100%', padding: '10px 14px', fontSize: 13.5, marginBottom: 12 }} onClick={() => setF((x) => ({ ...x, materiais: [...x.materiais, { nome: '', quantidade: '1', unidade: 'un', valor: '' }] }))}>+ {t('Adicionar material')}</button>
        <K.Field label={t('Observações (opcional)')}><input data-testid="custo-obs" style={{ ...K.inputStyle, fontSize: 15 }} value={f.observacoes} maxLength={300} placeholder={t('Ex: receita para 40 doces')} onChange={(e) => muda('observacoes', e.target.value)} /></K.Field>
        <div style={{ ...caixa({ padding: '12px 14px' }), display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: K.PURPLE_SOFT, border: 'none', marginBottom: 12 }}>
          <span style={{ fontWeight: 700, fontSize: 13.5, color: K.PURPLE_TEXT }}>{t('Custo total')}</span>
          <span data-testid="custo-total" style={{ fontWeight: 800, fontSize: 20, color: K.PURPLE_TEXT }}>{K.brl(total)}</span>
        </div>
        {erro && <Aviso data-testid="custo-erro">{erroTexto(erro.erro, erro.indice)}</Aviso>}
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" style={{ ...K.btnGhost, flex: 1 }} onClick={onClose}>{t('Voltar')}</button>
          <button type="button" data-testid="custo-salvar" style={{ ...K.btnPrimary, flex: 1 }} onClick={salvar}>{inicial ? t('Salvar alterações') : t('Salvar produção')}</button>
        </div>
      </div>
    </K.Modal>);
}

export function CustosProducaoView({ custos, onSalvar, onExcluir }) {
  const [form, setForm] = useState(null);          // null | {} (novo) | custo (editar)
  const [aberto, setAberto] = useState(null);
  const [apagar, setApagar] = useState(null);
  const [q, setQ] = useState(''); const [mes, setMes] = useState('');
  const resumo = useMemo(() => C.resumoCustos(custos), [custos]);
  const lista = useMemo(() => C.filtrarCustos(custos, { q, mes }), [custos, q, mes]);
  const totalFiltro = C.reais(lista.reduce((a, c) => a + C.centavos(C.totalCusto(c)), 0));
  const salvar = (f, id) => { const r = onSalvar(f, id); if (r && r.ok) setForm(null); return r; };
  return (
    <div data-testid="custos-view">
      <div style={{ fontSize: 13, color: MUDO, lineHeight: 1.5, marginBottom: 14 }}>{t('Anote quanto você gastou para produzir algo. Os materiais ficam só aqui: não entram no estoque nem no catálogo de vendas.')}</div>
      <div style={GRADE}>
        <Cartao rotulo={t('Total investido em produções')} valor={K.brl(resumo.totalInvestido)} id="custos-total" />
        <Cartao rotulo={t('Produções registradas')} valor={resumo.quantidade} id="custos-qtd" />
        <Cartao rotulo={t('Média por produção')} valor={K.brl(resumo.media)} id="custos-media" />
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14, alignItems: 'center' }}>
        <input className="inova-vidro-campo" data-testid="custos-busca" aria-label={t('Buscar produção ou material')} style={{ ...K.inputStyle, flex: '1 1 180px', minWidth: 0, fontSize: 15 }} value={q} placeholder={t('Buscar produção ou material')} onChange={(e) => setQ(e.target.value)} />
        <select data-testid="custos-mes" aria-label={t('Filtrar por mês')} style={{ ...K.inputStyle, flex: '0 1 170px', fontSize: 15 }} value={mes} onChange={(e) => setMes(e.target.value)}>
          <option value="">{t('Todos os meses')}</option>{resumo.porMes.map((m) => <option key={m.mes} value={m.mes}>{K.rotuloMes(m.mes)}</option>)}
        </select>
        <button type="button" data-testid="custos-novo" style={K.btnPrimary} onClick={() => setForm({})}>+ {t('Nova produção')}</button>
      </div>
      {(q || mes) && lista.length > 0 && <div data-testid="custos-filtro-total" style={{ fontSize: 12.5, color: MUDO, marginBottom: 8 }}>{t('{0} registro(s) • total {1}', [lista.length, K.brl(totalFiltro)])}</div>}
      {custos.length === 0
        ? <K.EmptyState titulo={t('Nenhuma produção registrada')} texto={t('Registre o que você gastou para produzir e descubra quanto custou cada receita.')} acao={t('Registrar primeira produção')} onAcao={() => setForm({})} />
        : lista.length === 0 ? <K.EmptyState titulo={t('Nada encontrado')} texto={t('Mude a busca ou o mês.')} /> : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {lista.map((c) => {
              const on = aberto === c.id;
              return (
                <div key={c.id} data-testid="custo-item" style={caixa({ padding: 0, overflow: 'hidden' })}>
                  <button type="button" data-testid="custo-abrir" aria-expanded={on} onClick={() => setAberto(on ? null : c.id)} style={{ all: 'unset', boxSizing: 'border-box', display: 'flex', width: '100%', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '14px 16px', cursor: 'pointer' }}>
                    <span style={{ minWidth: 0 }}>
                      <span style={{ display: 'block', fontWeight: 800, fontSize: 14.5, color: TEXTO, overflowWrap: 'anywhere' }}>{c.nome}</span>
                      <span style={{ display: 'block', fontSize: 12, color: MUDO, marginTop: 2 }}>{K.fmtData(c.data)} • {t('{0} material(is)', [c.materiais.length])}</span>
                    </span>
                    <span data-testid="custo-item-total" style={{ fontWeight: 800, fontSize: 16, color: K.PURPLE_TEXT, whiteSpace: 'nowrap' }}>{K.brl(C.totalCusto(c))}</span>
                  </button>
                  {on && (
                    <div data-testid="custo-detalhe" style={{ borderTop: `1px solid ${LINHA}`, padding: '10px 16px 14px' }}>
                      {c.materiais.map((m) => (
                        <div key={m.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '7px 0', borderBottom: '1px solid var(--k-f6f5fc-line,#F6F5FC)', fontSize: 13 }}>
                          <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{m.nome} <span style={{ color: MUDO }}>• {fmtQtd(m.quantidade)} {rotUn(m.unidade)}</span></span>
                          <b style={{ whiteSpace: 'nowrap' }}>{K.brl(m.valor)}</b>
                        </div>))}
                      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '9px 0 2px', fontSize: 13.5, fontWeight: 800 }}><span>{t('Custo total')}</span><span>{K.brl(C.totalCusto(c))}</span></div>
                      {c.observacoes && <div style={{ fontSize: 12.5, color: MUDO, marginTop: 6, overflowWrap: 'anywhere' }}>{c.observacoes}</div>}
                      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                        <button type="button" data-testid="custo-editar" style={miniBtn(K.PURPLE_TEXT, 'var(--k-f3f1fe-bg,#F3F1FE)')} onClick={() => setForm(c)}>{t('Editar')}</button>
                        <button type="button" data-testid="custo-excluir" style={miniBtn(ERRO, ERRO_BG)} onClick={() => setApagar(c)}>{t('Excluir')}</button>
                      </div>
                    </div>)}
                </div>);
            })}
          </div>)}
      {form && <FormCusto inicial={form.id ? form : null} onSalvar={salvar} onClose={() => setForm(null)} />}
      {apagar && <K.ConfirmDialog title={t('Excluir investimento?')} message={t('O registro "{0}" e a lista de materiais serão apagados.', [apagar.nome])} confirmLabel={t('Excluir')} danger onClose={() => setApagar(null)} onConfirm={() => { onExcluir(apagar.id); setApagar(null); setAberto(null); }} />}
    </div>);
}

// ===================================================================================== DESPESAS DA EQUIPE
function FormDespesa({ funcionario, inicial, onSalvar, onClose }) {
  const [f, setF] = useState(() => (inicial ? { tipo: inicial.tipo, descricao: inicial.descricao || '', valor: String(inicial.valor).replace('.', ','), data: inicial.data } : { tipo: 'alimentacao', descricao: '', valor: '', data: K.hojeLocal() }));
  const [erro, setErro] = useState('');
  const muda = (campo, v) => { setF((x) => ({ ...x, [campo]: v })); setErro(''); };
  const salvar = () => { const r = onSalvar({ ...f, funcionarioId: funcionario.id }, inicial ? inicial.id : null); if (r && r.ok === false) setErro(erroTexto(r.erro)); };
  return (
    <K.Modal title={inicial ? t('Editar despesa') : t('Nova despesa de {0}', [funcionario.nome])} onClose={onClose}>
      <div data-testid="desp-form">
        <K.Field label={t('Tipo da despesa')}>
          <select data-testid="desp-tipo" style={{ ...K.inputStyle, fontSize: 15 }} value={f.tipo} onChange={(e) => muda('tipo', e.target.value)}>{C.TIPOS_DESPESA.map((x) => <option key={x} value={x}>{rotuloTipoDespesa(x)}</option>)}</select>
        </K.Field>
        <K.Field label={f.tipo === 'outros' ? t('Descrição') : t('Descrição (opcional)')}><input data-testid="desp-desc" style={{ ...K.inputStyle, fontSize: 15 }} value={f.descricao} maxLength={120} placeholder={t('Ex: almoço de sexta')} onChange={(e) => muda('descricao', e.target.value)} /></K.Field>
        <K.Field label={t('Valor (R$)')}><input data-testid="desp-valor" inputMode="decimal" style={{ ...K.inputStyle, fontSize: 15 }} value={f.valor} placeholder="0,00" onChange={(e) => muda('valor', e.target.value)} /></K.Field>
        <K.Field label={t('Data')}><input data-testid="desp-data" type="date" style={{ ...K.inputStyle, fontSize: 15 }} value={f.data} max={K.hojeLocal()} onChange={(e) => muda('data', e.target.value)} /></K.Field>
        {erro && <Aviso data-testid="desp-erro">{erro}</Aviso>}
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" style={{ ...K.btnGhost, flex: 1 }} onClick={onClose}>{t('Voltar')}</button>
          <button type="button" data-testid="desp-salvar" style={{ ...K.btnPrimary, flex: 1 }} onClick={salvar}>{inicial ? t('Salvar alterações') : t('Registrar despesa')}</button>
        </div>
      </div>
    </K.Modal>);
}

// Aba "Despesas" da ficha do funcionário: histórico completo, total e consulta por mês.
export function DespesasFuncionario({ f, despesas, mes, onSalvar, onExcluir }) {
  const [modo, setModo] = useState('mes');         // 'mes' (o mês escolhido lá em cima) | 'todos'
  const [form, setForm] = useState(null); const [apagar, setApagar] = useState(null);
  const todas = useMemo(() => C.despesasDoFuncionario(despesas, f.id), [despesas, f.id]);
  const lista = modo === 'mes' ? todas.filter((d) => C.mesDe(d.data) === mes) : todas;
  const salvar = (dados, id) => { const r = onSalvar(dados, id); if (r && r.ok) setForm(null); return r; };
  const tipos = C.resumoPorTipo(lista);
  return (
    <div data-testid="desp-aba">
      <div style={{ ...GRADE, marginBottom: 12 }}>
        <Cartao rotulo={t('Total gasto com {0}', [f.nome])} valor={K.brl(C.totalDespesas(todas))} sub={t('{0} lançamento(s) no total', [todas.length])} id="desp-total-geral" />
        <Cartao rotulo={modo === 'mes' ? t('Em {0}', [K.rotuloMes(mes)]) : t('Na lista abaixo')} valor={K.brl(C.totalDespesas(lista))} sub={t('{0} lançamento(s)', [lista.length])} id="desp-total-lista" />
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', marginBottom: 10 }}>
        <div role="group" aria-label={t('Período')} style={{ display: 'flex', gap: 6 }}>
          <button type="button" data-testid="desp-modo-mes" aria-pressed={modo === 'mes'} style={{ ...miniBtn(modo === 'mes' ? K.PURPLE_TEXT : undefined, modo === 'mes' ? K.PURPLE_SOFT : undefined), padding: '8px 12px' }} onClick={() => setModo('mes')}>{t('Mês escolhido')}</button>
          <button type="button" data-testid="desp-modo-todos" aria-pressed={modo === 'todos'} style={{ ...miniBtn(modo === 'todos' ? K.PURPLE_TEXT : undefined, modo === 'todos' ? K.PURPLE_SOFT : undefined), padding: '8px 12px' }} onClick={() => setModo('todos')}>{t('Histórico completo')}</button>
        </div>
        <button type="button" data-testid="desp-nova" style={{ ...K.btnPrimary, padding: '9px 14px', fontSize: 13.5 }} onClick={() => setForm({})}>+ {t('Despesa')}</button>
      </div>
      {tipos.length > 0 && <div data-testid="desp-por-tipo" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>{tipos.map((x) => <span key={x.tipo} style={{ fontSize: 11.5, fontWeight: 700, color: K.PURPLE_TEXT, background: K.PURPLE_SOFT, borderRadius: 999, padding: '4px 10px' }}>{rotuloTipoDespesa(x.tipo)}: {K.brl(x.total)}</span>)}</div>}
      {lista.length === 0
        ? <div data-testid="desp-vazio" style={{ textAlign: 'center', fontSize: 13, color: MUDO, padding: '22px 10px', border: '1px dashed var(--k-e4e1f0-line,#E4E1F0)', borderRadius: 12 }}>{modo === 'mes' ? t('Nenhuma despesa neste mês.') : t('Nenhuma despesa registrada para este funcionário.')}</div>
        : lista.map((d) => (
          <div key={d.id} data-testid="desp-item" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '10px 0', borderBottom: '1px solid var(--k-f6f5fc-line,#F6F5FC)' }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 13.5 }}>{rotuloTipoDespesa(d.tipo)}</div>
              <div style={{ fontSize: 11.5, color: MUDO, overflowWrap: 'anywhere' }}>{K.fmtData(d.data)}{d.descricao ? ' • ' + d.descricao : ''}</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <b data-testid="desp-item-valor" style={{ fontSize: 14, marginRight: 2 }}>{K.brl(d.valor)}</b>
              <button type="button" data-testid="desp-editar" aria-label={t('Editar despesa')} style={miniBtn(K.PURPLE_TEXT, 'var(--k-f3f1fe-bg,#F3F1FE)')} onClick={() => setForm(d)}>{t('Editar')}</button>
              <button type="button" data-testid="desp-excluir" aria-label={t('Excluir despesa')} style={miniBtn(ERRO, ERRO_BG)} onClick={() => setApagar(d)}>{t('Excluir')}</button>
            </div>
          </div>))}
      {form && <FormDespesa funcionario={f} inicial={form.id ? form : null} onSalvar={salvar} onClose={() => setForm(null)} />}
      {apagar && <K.ConfirmDialog title={t('Excluir despesa?')} message={t('{0}: {1} em {2} será apagada do histórico.', [rotuloTipoDespesa(apagar.tipo), K.brl(apagar.valor), K.fmtData(apagar.data)])} confirmLabel={t('Excluir')} danger onClose={() => setApagar(null)} onConfirm={() => { onExcluir(apagar.id); setApagar(null); }} />}
    </div>);
}

// Aba Equipe: quanto a empresa gastou com a equipe no mês e com cada pessoa.
export function ResumoDespesasEquipe({ despesas, funcionarios, mes }) {
  const r = useMemo(() => C.resumoEquipe(despesas, funcionarios, mes), [despesas, funcionarios, mes]);
  return (
    <div data-testid="eq-despesas" style={{ ...caixa(), marginBottom: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 13.5, fontWeight: 800 }}>{t('Despesas da equipe em {0}', [K.rotuloMes(mes)])}</div>
        <div data-testid="eq-despesas-total" style={{ fontSize: 20, fontWeight: 800, color: K.PURPLE_TEXT }}>{K.brl(r.total)}</div>
      </div>
      {r.porFuncionario.length === 0
        ? <div style={{ fontSize: 12.5, color: MUDO, marginTop: 6 }}>{t('Nenhuma despesa lançada neste mês. Abra um funcionário e use a aba Despesas.')}</div>
        : r.porFuncionario.map((x) => <div key={x.id} data-testid="eq-despesas-linha" style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, padding: '7px 0', borderTop: '1px solid var(--k-f6f5fc-line,#F6F5FC)', marginTop: 6 }}><span style={{ overflowWrap: 'anywhere' }}>{x.nome} <span style={{ color: MUDO }}>• {t('{0} lançamento(s)', [x.quantidade])}</span></span><b>{K.brl(x.total)}</b></div>)}
    </div>);
}

// ===================================================================================== FINANCEIRO
const periodos = () => [['hoje', t('Hoje')], ['semana', t('Semana')], ['mes', t('Mês')], ['tudo', t('Total')]];
// Recebi de vendas: o que foi vendido, o que já entrou e o que ainda falta, calculado direto das vendas e dos pagamentos.
export function RecebiDeVendas({ sales, payments, hoje, inicioSemana, mesAtual }) {
  const [p, setP] = useState('mes');
  const pred = p === 'hoje' ? (d) => d === hoje : p === 'semana' ? (d) => d >= inicioSemana : p === 'mes' ? (d) => String(d || '').startsWith(mesAtual) : () => true;
  const r = useMemo(() => C.resumoRecebimentos(sales, payments, pred), [sales, payments, p, hoje, inicioSemana, mesAtual]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div data-testid="recebi-vendas" style={{ ...caixa({ padding: 16 }), marginBottom: 16 }}>
      <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 4 }}>{t('Recebi de vendas')}</div>
      <div style={{ fontSize: 12.5, color: MUDO, marginBottom: 12, lineHeight: 1.45 }}>{t('Quanto você vendeu, quanto já entrou de verdade e quanto ainda falta receber.')}</div>
      <K.SegTabs compacto value={p} onChange={setP} items={periodos()} />
      <div style={GRADE}>
        <Cartao rotulo={t('Total vendido')} valor={K.brl(r.vendido)} id="rv-vendido" />
        <Cartao rotulo={t('Já recebi')} valor={K.brl(r.recebido)} sub={r.recebidoFiado > 0 ? t('{0} na hora + {1} de fiado pago', [K.brl(r.recebidoNaHora), K.brl(r.recebidoFiado)]) : t('Dinheiro, Pix e cartão')} id="rv-recebido" cor={OK} />
        <Cartao rotulo={t('Falta receber')} valor={K.brl(r.pendente)} sub={t('Fiado em aberto (total de hoje)')} id="rv-pendente" cor={r.pendente > 0 ? 'var(--k-8a6b1f-text,#8A6B1F)' : undefined} />
      </div>
      {r.excedente > 0 && <div data-testid="rv-excedente" style={{ fontSize: 12, color: MUDO, lineHeight: 1.45 }}>{t('Há {0} em pagamentos acima da dívida dos clientes; esse valor não conta como venda.', [K.brl(r.excedente)])}</div>}
      {p === 'tudo' && <div style={{ fontSize: 11.5, color: OK, background: OK_BG, borderRadius: 8, padding: '6px 10px', marginTop: 8, display: 'inline-block' }}>{t('Vendido = recebido + falta receber')}</div>}
    </div>);
}

// Financeiro: só o TOTAL das despesas da equipe (cada funcionário fica na aba Equipe) e o que sobra do lucro das vendas.
export function DespesasEquipeFinanceiro({ despesas, mes, lucroVendasMes }) {
  const total = C.totalDespesasMes(despesas, mes);
  const qtd = (despesas || []).filter((d) => C.mesDe(d.data) === mes).length;
  const sobra = C.reais(C.centavos(lucroVendasMes) - C.centavos(total));
  return (
    <div data-testid="fin-despesas-equipe" style={{ ...caixa({ padding: 16 }), marginBottom: 16 }}>
      <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 4 }}>{t('Despesas da equipe')} <span style={{ fontWeight: 600, color: MUDO, fontSize: 12.5 }}>• {K.rotuloMes(mes)}</span></div>
      <div style={{ fontSize: 12.5, color: MUDO, marginBottom: 12, lineHeight: 1.45 }}>{t('Soma de tudo que foi gasto com a equipe no mês. Os gastos de cada funcionário ficam na aba Equipe.')}</div>
      <div style={GRADE}>
        <Cartao rotulo={t('Lucro das vendas no mês')} valor={K.brl(lucroVendasMes)} id="fin-lucro-mes" />
        <Cartao rotulo={t('Despesas da equipe')} valor={K.brl(total)} sub={t('{0} lançamento(s)', [qtd])} id="fin-desp-equipe" cor={total > 0 ? ERRO : undefined} />
        <Cartao rotulo={t('Sobra do mês')} valor={K.brl(sobra)} sub={t('Lucro das vendas - despesas da equipe')} id="fin-sobra" cor={sobra < 0 ? ERRO : OK} />
      </div>
    </div>);
}
