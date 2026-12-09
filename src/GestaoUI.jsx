// =====================================================================================================================
// TELAS de gestão da loja (dentro de Produtos e Financeiro): categorias com seus produtos, fornecedores do produto (renomear),
// estoque mínimo/máximo, mais e menos vendidos, busca de produto por nome ou código na venda, histórico de vendas com
// acréscimo de produtos e retiradas para uso pessoal. As regras ficam em gestaoLoja.js; aqui só tem tela.
// Os estilos/componentes comuns do app chegam por usarKitGestao() (chamado em App.jsx).
// =====================================================================================================================
import React, { useState, useMemo } from 'react';
import { acharPorCodigo, codigoDeBarrasDe, carrinhoAdicionar, carrinhoAlterar, carrinhoRemover, FORMAS_CAIXA } from './estoqueCodigos.js';
import * as G from './gestaoLoja.js';

let K = {};   // T, brl, Modal, Field, inputStyle, btnPrimary, btnGhost, PURPLE, PURPLE_TEXT, PURPLE_SOFT, SegTabs, EmptyState, ConfirmDialog, fmtData, hojeLocal, uid, nowHM
export const usarKitGestao = (k) => { K = k; };
const t = (a, b) => K.T(a, b);
const MUDO = 'var(--k-8a84a0-text,#8A84A0)'; const TEXTO = 'var(--k-1f1b33-text,#1F1B33)'; const LINHA = 'var(--k-f0eefa-line,#F0EEFA)'; const ERRO = 'var(--k-b0472d-text,#B0472D)'; const ERRO_BG = 'var(--k-faece7-bg,#FAECE7)';
const OK = 'var(--k-0f6e56-text,#0F6E56)'; const OK_BG = 'var(--k-e1f5ee-bg,#E1F5EE)'; const AVISO = 'var(--k-8a6b1f-text,#8A6B1F)'; const AVISO_BG = 'var(--k-fff8e8-bg,#FFF8E8)';
const caixa = (extra) => ({ background: 'var(--k-white-bg,white)', border: `1px solid ${LINHA}`, borderRadius: 14, padding: 14, ...extra });
const miniBtn = (cor = 'var(--k-6b6580-text,#6B6580)', fundo = 'var(--k-f6f5fc-bg,#F6F5FC)') => ({ border: 'none', background: fundo, color: cor, borderRadius: 8, padding: '6px 10px', fontSize: 12, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' });
const Aviso = ({ tipo = 'erro', children, ...r }) => <div role={tipo === 'erro' ? 'alert' : undefined} {...r} style={{ fontSize: 12.5, fontWeight: 600, lineHeight: 1.45, borderRadius: 10, padding: '9px 12px', marginBottom: 10, color: tipo === 'erro' ? ERRO : tipo === 'ok' ? OK : AVISO, background: tipo === 'erro' ? ERRO_BG : tipo === 'ok' ? OK_BG : AVISO_BG }}>{children}</div>;
const MSG = {
  vazio: () => t('Escreva um nome.'), existe: () => t('Já existe um com esse nome.'), nao_achou: () => t('Não encontrei. Atualize a tela e tente de novo.'),
  valor: () => t('Informe um valor maior que zero.'), valor_alto: () => t('Esse valor é alto demais. Confira.'), data: () => t('Data inválida.'), data_futura: () => t('A data não pode ser no futuro.'), motivo: () => t('Motivo muito longo.'),
};
const erroTexto = (e) => (MSG[e] ? MSG[e]() : t('Não foi possível concluir.'));

// ---------------------------------------------------------------- busca de produto por nome OU código (Nova venda e acréscimo)
const casa = (p, q) => { const k = G.norm(q); if (!k) return false; return G.norm(p.nome).includes(k) || G.norm(p.codigo).includes(k) || G.norm(p.categoria).includes(k) || [p.barcode, p.codigoInterno].some((c) => G.norm(c).includes(k)); };
export function acharProdutos(products, q, limite = 8) {
  const exatos = acharPorCodigo(products, q); const outros = (products || []).filter((p) => casa(p, q) && !exatos.includes(p));
  return [...exatos, ...outros].slice(0, limite);
}
export function BuscaProduto({ products, value, onChange, id = 'venda', rotulo }) {
  const [q, setQ] = useState('');
  const sel = (products || []).find((p) => p.id === value);
  const achados = useMemo(() => (q.trim() ? acharProdutos(products, q) : []), [products, q]);
  const escolher = (p) => { onChange(p.id); setQ(''); };
  return (
    <K.Field label={rotulo || t('Produto')}>
      {sel && (
        <div data-testid={`${id}-selecionado`} style={{ ...caixa({ padding: '10px 12px' }), background: 'var(--k-f6f5fc-bg,#F6F5FC)', marginBottom: 8, display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 14, color: TEXTO, overflowWrap: 'anywhere' }}>{sel.nome}</div>
            <div style={{ fontSize: 11.5, color: MUDO }}>{codigoDeBarrasDe(sel) || sel.codigo ? t('Cód.') + ' ' + (codigoDeBarrasDe(sel) || sel.codigo) + ' · ' : ''}{Number(sel.estoque) > 0 ? t('{0} em estoque', [sel.estoque]) : t('sem estoque')}</div>
          </div>
          <b style={{ color: K.PURPLE_TEXT, whiteSpace: 'nowrap' }}>{K.brl(sel.valorVenda)}</b>
        </div>
      )}
      <input className="inova-vidro-campo" data-testid={`${id}-busca`} style={K.inputStyle} value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" spellCheck={false}
        placeholder={t('Buscar por nome ou código...')}
        onKeyDown={(e) => { if (e.key === 'Enter' && achados.length) { e.preventDefault(); escolher(achados[0]); } }} />
      {q.trim() && (
        <div data-testid={`${id}-resultados`} style={{ marginTop: 6, ...caixa({ padding: 4 }) }}>
          {achados.length === 0 && <div data-testid={`${id}-nenhum`} style={{ padding: '10px 12px', fontSize: 12.5, color: MUDO }}>{t('Nenhum produto encontrado.')}</div>}
          {achados.map((p) => (
            <button key={p.id} type="button" data-testid={`${id}-item-${p.id}`} onClick={() => escolher(p)} style={{ display: 'flex', width: '100%', textAlign: 'left', alignItems: 'center', justifyContent: 'space-between', gap: 10, border: 'none', background: 'none', padding: '9px 10px', borderRadius: 9, cursor: 'pointer', fontFamily: 'inherit', color: TEXTO }}>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: 'block', fontWeight: 600, fontSize: 13.5, overflowWrap: 'anywhere' }}>{p.nome}</span>
                <span style={{ display: 'block', fontSize: 11, color: MUDO }}>{codigoDeBarrasDe(p) || p.codigo || ''}{(codigoDeBarrasDe(p) || p.codigo) ? ' · ' : ''}{Number(p.estoque) > 0 ? t('{0} em estoque', [p.estoque]) : t('sem estoque')}</span>
              </span>
              <b style={{ fontSize: 13, color: K.PURPLE_TEXT, whiteSpace: 'nowrap' }}>{K.brl(p.valorVenda)}</b>
            </button>
          ))}
        </div>
      )}
    </K.Field>
  );
}

// ---------------------------------------------------------------- no cadastro do produto: categoria, fornecedores, mínimo e máximo
export function CampoCategoria({ form, setForm, nomesCategorias }) {
  return (
    <K.Field label={t('Categoria')}>
      <input data-testid="produto-categoria" list="inova-categorias" style={K.inputStyle} value={form.categoria || ''} onChange={(e) => setForm({ ...form, categoria: e.target.value })} placeholder={t('Escolha ou digite uma nova')} />
      <datalist id="inova-categorias">{(nomesCategorias || []).map((n) => <option key={n} value={n} />)}</datalist>
    </K.Field>
  );
}
export function FornecedoresDoProduto({ form, setForm, fornecedores, onCriar, onRenomear }) {
  const [editando, setEditando] = useState(''); const [nomeEdit, setNomeEdit] = useState(''); const [novo, setNovo] = useState(''); const [erro, setErro] = useState('');
  const ids = form.fornecedorIds || []; const ligados = (fornecedores || []).filter((f) => ids.includes(f.id)); const livres = (fornecedores || []).filter((f) => !ids.includes(f.id));
  const ligar = (id) => { if (id && !ids.includes(id)) setForm({ ...form, fornecedorIds: [...ids, id] }); };
  const desligar = (id) => setForm({ ...form, fornecedorIds: ids.filter((x) => x !== id) });
  const salvarNome = (id) => { const r = onRenomear(id, nomeEdit); if (r.ok) { setEditando(''); setErro(''); } else setErro(erroTexto(r.erro)); };
  const criar = () => { const r = onCriar(novo); if (r.ok) { ligar(r.fornecedor.id); setNovo(''); setErro(''); } else if (r.erro === 'existe' && r.existente) { ligar(r.existente.id); setNovo(''); setErro(''); } else setErro(erroTexto(r.erro)); };
  return (
    <div data-testid="produto-fornecedores" style={{ ...caixa({ padding: 12 }), marginBottom: 14 }}>
      <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--k-6b6580-text,#6B6580)', marginBottom: 8 }}>{t('Fornecedores deste produto')}</div>
      {erro && <Aviso data-testid="forn-erro">{erro}</Aviso>}
      {ligados.length === 0 && <div style={{ fontSize: 12, color: MUDO, marginBottom: 8 }}>{t('Nenhum fornecedor ligado. Escolha abaixo ou cadastre um novo.')}</div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
        {ligados.map((f) => (
          <div key={f.id} data-testid={`forn-chip-${f.id}`} style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', background: 'var(--k-f6f5fc-bg,#F6F5FC)', borderRadius: 10, padding: '7px 10px' }}>
            {editando === f.id ? (
              <>
                <input data-testid={`forn-nome-${f.id}`} autoFocus style={{ ...K.inputStyle, flex: '1 1 140px', padding: '7px 10px' }} value={nomeEdit} onChange={(e) => setNomeEdit(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); salvarNome(f.id); } }} />
                <button type="button" data-testid={`forn-salvar-${f.id}`} onClick={() => salvarNome(f.id)} style={miniBtn('white', K.PURPLE)}>{t('Salvar')}</button>
                <button type="button" onClick={() => { setEditando(''); setErro(''); }} style={miniBtn()}>{t('Cancelar')}</button>
              </>
            ) : (
              <>
                <span style={{ flex: '1 1 120px', fontWeight: 600, fontSize: 13, color: TEXTO, overflowWrap: 'anywhere' }}>{f.nome}</span>
                <button type="button" data-testid={`forn-renomear-${f.id}`} onClick={() => { setEditando(f.id); setNomeEdit(f.nome); setErro(''); }} style={miniBtn(K.PURPLE_TEXT, 'var(--k-f3f1fe-bg,#F3F1FE)')}>{t('Trocar nome')}</button>
                <button type="button" data-testid={`forn-remover-${f.id}`} onClick={() => desligar(f.id)} style={miniBtn(ERRO, ERRO_BG)}>{t('Tirar')}</button>
              </>
            )}
          </div>
        ))}
      </div>
      {livres.length > 0 && (
        <select data-testid="forn-adicionar" style={{ ...K.inputStyle, marginBottom: 8 }} value="" onChange={(e) => ligar(e.target.value)}>
          <option value="">{t('Ligar um fornecedor já cadastrado...')}</option>
          {livres.map((f) => <option key={f.id} value={f.id}>{f.nome}</option>)}
        </select>
      )}
      <div style={{ display: 'flex', gap: 6 }}>
        <input data-testid="forn-novo-nome" style={{ ...K.inputStyle, flex: 1 }} value={novo} onChange={(e) => setNovo(e.target.value)} placeholder={t('Ou cadastre um novo fornecedor')} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); criar(); } }} />
        <button type="button" data-testid="forn-novo-criar" onClick={criar} disabled={!novo.trim()} style={{ ...K.btnGhost, padding: '10px 14px', opacity: novo.trim() ? 1 : 0.5 }}>{t('Cadastrar')}</button>
      </div>
    </div>
  );
}
export function CamposMinMax({ form, setForm }) {
  const v = G.validarMinMax(form.estoqueMinimo, form.estoqueMaximo);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value === '' ? '' : Number(e.target.value) });
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <K.Field label={t('Estoque mínimo')}><input data-testid="produto-minimo" type="number" min="0" step="1" inputMode="numeric" style={K.inputStyle} value={form.estoqueMinimo ?? ''} onChange={set('estoqueMinimo')} placeholder={String(G.MINIMO_PADRAO)} /></K.Field>
        <K.Field label={t('Estoque máximo')}><input data-testid="produto-maximo" type="number" min="0" step="1" inputMode="numeric" style={K.inputStyle} value={form.estoqueMaximo ?? ''} onChange={set('estoqueMaximo')} placeholder={t('opcional')} /></K.Field>
      </div>
      <div style={{ fontSize: 11.5, color: MUDO, lineHeight: 1.45, marginTop: -6 }}>{t('Abaixo do mínimo o app avisa que está acabando. O máximo mostra quanto comprar para repor. Sem mínimo, vale 5.')}</div>
      {!v.ok && <Aviso data-testid="produto-minmax-erro">{v.erro === 'maximo_menor' ? t('O máximo não pode ser menor que o mínimo.') : t('Use números inteiros, de zero para cima.')}</Aviso>}
    </div>
  );
}
export const minMaxValido = (form) => G.validarMinMax(form.estoqueMinimo, form.estoqueMaximo).ok;
// Grava no produto só números válidos (vazio = sem valor próprio).
export const limparMinMax = (form) => { const v = G.validarMinMax(form.estoqueMinimo, form.estoqueMaximo); const { estoqueMinimo, estoqueMaximo, ...resto } = form; return { ...resto, ...(v.minimo !== null ? { estoqueMinimo: v.minimo } : {}), ...(v.maximo !== null ? { estoqueMaximo: v.maximo } : {}) }; };

export function SeloEstoque({ p }) {
  const n = G.nivelEstoque(p); if (n === 'ok') return null;
  const m = { zerado: [t('Zerado'), ERRO, ERRO_BG], baixo: [t('Acabando'), AVISO, AVISO_BG], acima: [t('Acima do máximo'), K.PURPLE_TEXT, 'var(--k-f3f1fe-bg,#F3F1FE)'] }[n];
  return <span data-testid={`selo-${n}-${p.id}`} style={{ display: 'inline-block', marginTop: 4, marginRight: 6, fontSize: 10.5, fontWeight: 700, color: m[1], background: m[2], borderRadius: 99, padding: '2px 8px' }}>{m[0]}</span>;
}

// ---------------------------------------------------------------- Categorias: cada categoria com seus produtos
export function CategoriasView({ categorias, products, fornecedores, onCriar, onRenomear, onExcluir, onMover, onAbrirProduto }) {
  const [nova, setNova] = useState(''); const [erro, setErro] = useState(''); const [editando, setEditando] = useState(''); const [nomeEdit, setNomeEdit] = useState(''); const [apagar, setApagar] = useState(null); const [aberta, setAberta] = useState({});
  const { categorias: lista, semCategoria } = useMemo(() => G.listarCategorias(categorias, products), [categorias, products]);
  const nomes = lista.map((c) => c.nome);
  const criar = () => { const r = onCriar(nova); if (r.ok) { setNova(''); setErro(''); } else setErro(erroTexto(r.erro)); };
  const salvar = (c) => { const r = onRenomear(c.nome, nomeEdit); if (r.ok) { setEditando(''); setErro(''); } else setErro(erroTexto(r.erro)); };
  const Linha = ({ p }) => (
    <div data-testid={`cat-produto-${p.id}`} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '8px 0', borderTop: `1px solid ${LINHA}` }}>
      <button type="button" onClick={() => onAbrirProduto(p)} style={{ flex: '1 1 120px', minWidth: 0, textAlign: 'left', border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'inherit', color: TEXTO, padding: 0 }}>
        <span style={{ display: 'block', fontWeight: 600, fontSize: 13.5, overflowWrap: 'anywhere' }}>{p.nome}</span>
        <span style={{ display: 'block', fontSize: 11.5, color: MUDO }}>{t('{0} em estoque', [p.estoque])} · {K.brl(p.valorVenda)}{(fornecedores || []).filter((f) => (p.fornecedorIds || []).includes(f.id)).map((f) => f.nome).join(', ') ? ' · ' + (fornecedores || []).filter((f) => (p.fornecedorIds || []).includes(f.id)).map((f) => f.nome).join(', ') : ''}</span>
      </button>
      <select data-testid={`cat-mover-${p.id}`} aria-label={t('Mudar de categoria')} value="" onChange={(e) => e.target.value !== '' && onMover(p.id, e.target.value === '__sem' ? '' : e.target.value)} style={{ ...K.inputStyle, width: 'auto', maxWidth: 150, padding: '6px 8px', fontSize: 12 }}>
        <option value="">{t('Mover para...')}</option>
        {nomes.filter((n) => G.norm(n) !== G.norm(p.categoria)).map((n) => <option key={n} value={n}>{n}</option>)}
        {p.categoria && <option value="__sem">{t('Sem categoria')}</option>}
      </select>
    </div>
  );
  return (
    <div data-testid="categorias-view">
      <div style={{ fontSize: 12.5, color: MUDO, lineHeight: 1.5, marginBottom: 12 }}>{t('Organize os produtos por categoria. Toque numa categoria para ver os produtos dela.')}</div>
      {erro && <Aviso data-testid="cat-erro">{erro}</Aviso>}
      <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
        <input data-testid="cat-nova-nome" style={{ ...K.inputStyle, flex: 1 }} value={nova} onChange={(e) => setNova(e.target.value)} placeholder={t('Nova categoria (ex.: Bebidas)')} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); criar(); } }} />
        <button type="button" data-testid="cat-nova-criar" onClick={criar} disabled={!nova.trim()} style={{ ...K.btnPrimary, opacity: nova.trim() ? 1 : 0.55 }}>{t('Criar')}</button>
      </div>
      {lista.length === 0 && semCategoria.length === 0 && <K.EmptyState titulo={t('Nenhuma categoria ainda')} texto={t('Crie a primeira acima e depois mova os produtos para ela.')} />}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {lista.map((c) => {
          const abre = aberta[c.chave] !== false && (aberta[c.chave] || lista.length <= 6);
          return (
            <div key={c.chave} data-testid={`cat-${c.chave}`} style={caixa()}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {editando === c.chave ? (
                  <>
                    <input data-testid={`cat-nome-${c.chave}`} autoFocus style={{ ...K.inputStyle, flex: '1 1 140px', padding: '8px 10px' }} value={nomeEdit} onChange={(e) => setNomeEdit(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); salvar(c); } }} />
                    <button type="button" data-testid={`cat-salvar-${c.chave}`} onClick={() => salvar(c)} style={miniBtn('white', K.PURPLE)}>{t('Salvar')}</button>
                    <button type="button" onClick={() => { setEditando(''); setErro(''); }} style={miniBtn()}>{t('Cancelar')}</button>
                  </>
                ) : (
                  <>
                    <button type="button" data-testid={`cat-abrir-${c.chave}`} onClick={() => setAberta({ ...aberta, [c.chave]: !abre })} aria-expanded={abre} style={{ flex: '1 1 140px', textAlign: 'left', border: 'none', background: 'none', cursor: 'pointer', fontFamily: 'inherit', padding: 0, color: TEXTO }}>
                      <span style={{ fontWeight: 800, fontSize: 15 }}>{c.nome}</span>
                      <span data-testid={`cat-qtd-${c.chave}`} style={{ marginLeft: 8, fontSize: 12, color: MUDO }}>{c.produtos.length === 1 ? t('1 produto') : t('{0} produtos', [c.produtos.length])}</span>
                    </button>
                    <button type="button" data-testid={`cat-renomear-${c.chave}`} onClick={() => { setEditando(c.chave); setNomeEdit(c.nome); setErro(''); }} style={miniBtn(K.PURPLE_TEXT, 'var(--k-f3f1fe-bg,#F3F1FE)')}>{t('Trocar nome')}</button>
                    <button type="button" data-testid={`cat-excluir-${c.chave}`} onClick={() => setApagar(c)} style={miniBtn(ERRO, ERRO_BG)}>{t('Excluir')}</button>
                  </>
                )}
              </div>
              {abre && editando !== c.chave && (
                <div style={{ marginTop: 8 }}>
                  {c.produtos.length === 0 && <div style={{ fontSize: 12, color: MUDO, padding: '6px 0' }}>{t('Nenhum produto aqui ainda. Use "Mover para..." em outro produto.')}</div>}
                  {c.produtos.map((p) => <Linha key={p.id} p={p} />)}
                </div>
              )}
            </div>
          );
        })}
        {semCategoria.length > 0 && (
          <div data-testid="cat-sem" style={caixa()}>
            <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 4 }}>{t('Sem categoria')} <span style={{ fontSize: 12, fontWeight: 400, color: MUDO }}>{semCategoria.length === 1 ? t('1 produto') : t('{0} produtos', [semCategoria.length])}</span></div>
            {semCategoria.map((p) => <Linha key={p.id} p={p} />)}
          </div>
        )}
      </div>
      {apagar && <K.ConfirmDialog title={t('Excluir categoria')} danger confirmLabel={t('Excluir')} message={t('Excluir "{0}"? Os {1} produtos dela NÃO são apagados: ficam sem categoria.', [apagar.nome, apagar.produtos.length])} onClose={() => setApagar(null)} onConfirm={() => { onExcluir(apagar.nome); setApagar(null); }} />}
    </div>
  );
}

// ---------------------------------------------------------------- Mais e menos vendidos + o que repor (mínimo/máximo)
export function GiroView({ sales, products, onAbrirProduto }) {
  const [per, setPer] = useState('mes');
  const hoje = K.hojeLocal(); const r = useMemo(() => { const { desde } = G.periodoGiro(per, hoje); return G.rankingGiro(sales, products, { desde }); }, [sales, products, per, hoje]);   // sem limite final: o app grava a data da venda em UTC, que à noite já é "amanhã" no Brasil
  const repor = G.produtosParaRepor(products);
  const maxQ = Math.max(1, ...r.linhas.map((l) => l.quantidade));
  const Destaque = ({ id, titulo, l, cor, fundo }) => (
    <div data-testid={id} style={{ ...caixa(), flex: '1 1 200px', background: fundo }}>
      <div style={{ fontSize: 11.5, fontWeight: 700, color: cor, textTransform: 'uppercase', letterSpacing: '.04em' }}>{titulo}</div>
      {l ? <><div style={{ fontWeight: 800, fontSize: 16, color: TEXTO, margin: '4px 0 2px', overflowWrap: 'anywhere' }}>{l.nome}</div>
        <div style={{ fontSize: 12.5, color: MUDO }}>{l.quantidade === 1 ? t('1 unidade') : t('{0} unidades', [l.quantidade])}{l.quantidade > 0 ? ' · ' + K.brl(l.receita) : ''}</div></>
        : <div style={{ fontSize: 13, color: MUDO, marginTop: 6 }}>{t('Sem vendas no período.')}</div>}
    </div>
  );
  return (
    <div data-testid="giro-view">
      <K.SegTabs value={per} onChange={setPer} compacto items={[['mes', t('Este mês')], ['30', t('30 dias')], ['90', t('90 dias')], ['tudo', t('Tudo')]]} />
      {products.length === 0 ? <K.EmptyState titulo={t('Nenhum produto')} texto={t('Cadastre produtos para ver o que mais e o que menos sai.')} /> : (
        <>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
            <Destaque id="giro-mais" titulo={t('Mais vendido')} l={r.maisVendido} cor={OK} fundo={OK_BG} />
            <Destaque id="giro-menos" titulo={t('Menos vendido')} l={r.menosVendido} cor={AVISO} fundo={AVISO_BG} />
          </div>
          {r.semVenda.length > 0 && <div data-testid="giro-sem-venda" style={{ fontSize: 12.5, color: AVISO, background: AVISO_BG, borderRadius: 10, padding: '9px 12px', marginBottom: 14, lineHeight: 1.45 }}>{t('Não venderam nada neste período:')} <b>{r.semVenda.map((l) => l.nome).join(', ')}</b></div>}
          <div style={{ ...caixa(), marginBottom: 16 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 8 }}>{t('Ranking de vendas')}</div>
            {r.linhas.map((l, i) => (
              <div key={l.produtoId} data-testid={`giro-linha-${l.produtoId}`} style={{ padding: '7px 0', borderTop: i ? `1px solid ${LINHA}` : 'none' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13 }}>
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}><span style={{ color: MUDO, marginRight: 6 }}>{i + 1}º</span>{l.nome}</span>
                  <b style={{ whiteSpace: 'nowrap' }}>{l.quantidade} {t('un.')}</b>
                </div>
                <div style={{ height: 5, borderRadius: 99, background: 'var(--k-f0eefa-bg,#F0EEFA)', marginTop: 5 }}><div style={{ height: 5, borderRadius: 99, width: `${(l.quantidade / maxQ) * 100}%`, background: K.PURPLE }} /></div>
              </div>
            ))}
          </div>
          <div data-testid="repor-lista" style={caixa()}>
            <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 2 }}>{t('Para repor (no mínimo ou abaixo)')}</div>
            <div style={{ fontSize: 11.5, color: MUDO, marginBottom: 6 }}>{t('Defina mínimo e máximo no cadastro do produto para ver quanto comprar.')}</div>
            {repor.length === 0 && <div style={{ fontSize: 13, color: OK, padding: '6px 0' }}>{t('Tudo certo: nenhum produto abaixo do mínimo.')}</div>}
            {repor.map((p) => {
              const s = G.sugestaoReposicao(p);
              return (
                <button key={p.id} type="button" data-testid={`repor-${p.id}`} onClick={() => onAbrirProduto(p)} style={{ display: 'flex', width: '100%', justifyContent: 'space-between', gap: 10, textAlign: 'left', border: 'none', borderTop: `1px solid ${LINHA}`, background: 'none', padding: '9px 0', cursor: 'pointer', fontFamily: 'inherit', color: TEXTO }}>
                  <span style={{ minWidth: 0 }}><span style={{ display: 'block', fontWeight: 600, fontSize: 13.5, overflowWrap: 'anywhere' }}>{p.nome}</span><span style={{ fontSize: 11.5, color: MUDO }}>{t('Estoque {0} · mínimo {1}', [p.estoque, G.minimoDe(p)])}{G.maximoDe(p) !== null ? ' · ' + t('máximo {0}', [G.maximoDe(p)]) : ''}</span></span>
                  <b style={{ whiteSpace: 'nowrap', color: s > 0 ? K.PURPLE_TEXT : MUDO, fontSize: 13 }}>{s > 0 ? t('Comprar {0}', [s]) : (Number(p.estoque) <= 0 ? t('Zerado') : t('Acabando'))}</b>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Histórico de vendas + acrescentar produtos
export function HistoricoVendasView({ sales, products, clients, onAcrescentar }) {
  const [busca, setBusca] = useState(''); const [alvo, setAlvo] = useState(null); const [aberta, setAberta] = useState('');
  const nomeCli = (id) => { const c = (clients || []).find((x) => x.id === id); return c ? c.nome : ''; };
  const nomeProd = (id) => { const p = (products || []).find((x) => x.id === id); return p ? p.nome : t('Produto removido'); };
  const grupos = useMemo(() => G.agruparVendas(sales), [sales]);
  const filtrados = useMemo(() => { const k = G.norm(busca); if (!k) return grupos; return grupos.filter((g) => G.norm(nomeCli(g.clienteId)).includes(k) || g.data.includes(busca.trim()) || K.fmtData(g.data).includes(busca.trim()) || g.itens.some((s) => G.norm(nomeProd(s.produtoId)).includes(k))); }, [grupos, busca, products, clients]);
  const alvoAtual = alvo ? grupos.find((g) => g.chave === alvo) : null;
  return (
    <div data-testid="historico-vendas">
      <div style={{ fontSize: 12.5, color: MUDO, lineHeight: 1.5, marginBottom: 10 }}>{t('Todas as vendas. Se o cliente quiser mais produtos, use "Acrescentar produtos": entra na mesma venda, sem cadastrar nada de novo.')}</div>
      <input className="inova-vidro-campo" data-testid="hist-busca" style={{ ...K.inputStyle, marginBottom: 12 }} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={t('Buscar por cliente, produto ou data')} />
      {grupos.length === 0 && <K.EmptyState titulo={t('Nenhuma venda ainda')} texto={t('As vendas aparecem aqui assim que você registrar a primeira.')} />}
      {grupos.length > 0 && filtrados.length === 0 && <div style={{ textAlign: 'center', padding: 30, color: MUDO, fontSize: 13.5 }}>{t('Nenhuma venda encontrada.')}</div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {filtrados.slice(0, 200).map((g) => {
          const abre = aberta === g.chave;
          return (
            <div key={g.chave} data-testid={`hist-venda-${g.chave}`} style={caixa({ padding: 12 })}>
              <button type="button" data-testid={`hist-abrir-${g.chave}`} onClick={() => setAberta(abre ? '' : g.chave)} aria-expanded={abre} style={{ display: 'flex', width: '100%', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start', textAlign: 'left', border: 'none', background: 'none', padding: 0, cursor: 'pointer', fontFamily: 'inherit', color: TEXTO }}>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', fontWeight: 700, fontSize: 14, overflowWrap: 'anywhere' }}>{nomeCli(g.clienteId) || t('Cliente avulso')}</span>
                  <span style={{ display: 'block', fontSize: 11.5, color: MUDO }}>{K.fmtData(g.data)}{g.hora ? ' · ' + g.hora : ''} · {g.unidades === 1 ? t('1 unidade') : t('{0} unidades', [g.unidades])} · {g.formas.map((f) => t(f)).join(' + ')}</span>
                  {g.acrescentada && <span style={{ display: 'inline-block', marginTop: 4, fontSize: 10.5, fontWeight: 700, color: K.PURPLE_TEXT, background: 'var(--k-f3f1fe-bg,#F3F1FE)', borderRadius: 99, padding: '2px 8px' }}>{t('Teve produtos acrescentados')}</span>}
                </span>
                <b data-testid={`hist-total-${g.chave}`} style={{ whiteSpace: 'nowrap', color: K.PURPLE_TEXT, fontSize: 15 }}>{K.brl(g.total)}</b>
              </button>
              {abre && (
                <div style={{ marginTop: 10 }}>
                  {g.itens.map((s) => (
                    <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, padding: '6px 0', borderTop: `1px solid ${LINHA}` }}>
                      <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{s.quantidade} × {nomeProd(s.produtoId)}{s.acrescimo ? <em style={{ color: MUDO, fontSize: 11.5 }}> · {t('acrescentado')} {K.fmtData(s.data)}{s.hora ? ' ' + s.hora : ''}</em> : null}</span>
                      <span style={{ whiteSpace: 'nowrap' }}>{K.brl(s.valorTotal)}</span>
                    </div>
                  ))}
                  <button type="button" data-testid={`hist-acrescentar-${g.chave}`} onClick={() => setAlvo(g.chave)} style={{ ...K.btnPrimary, width: '100%', marginTop: 10 }}>{t('Acrescentar produtos')}</button>
                </div>
              )}
            </div>
          );
        })}
        {filtrados.length > 200 && <div style={{ fontSize: 12, color: MUDO, textAlign: 'center' }}>{t('Mostrando as 200 mais recentes. Use a busca para achar as antigas.')}</div>}
      </div>
      {alvoAtual && <AcrescentarModal grupo={alvoAtual} products={products} nomeCliente={nomeCli(alvoAtual.clienteId)} onConfirmar={onAcrescentar} onClose={() => setAlvo(null)} />}
    </div>
  );
}
const ERROS_ACR = { vazio: 'Escolha ao menos um produto.', estoque: 'Não há estoque suficiente de um dos produtos.', fiado_sem_cliente: 'Fiado precisa de um cliente. Esta venda não tem cliente: escolha outra forma de pagamento.', sem_preco: 'Um dos produtos está sem preço de venda.', forma: 'Forma de pagamento inválida.' };
export function AcrescentarModal({ grupo, products, nomeCliente, onConfirmar, onClose }) {
  const [cart, setCart] = useState([]); const [sel, setSel] = useState(''); const [qtd, setQtd] = useState(1); const [erro, setErro] = useState('');
  const original = (grupo.formas || [])[0]; const [forma, setForma] = useState(FORMAS_CAIXA.includes(original) ? original : 'Dinheiro');
  const [acrId] = useState(() => K.uid());
  const resumo = G.carrinhoResumo(cart, products, 0);
  const adicionar = () => {
    if (!sel) { setErro(t('Busque e escolha um produto.')); return; }
    const r = carrinhoAdicionar(cart, products, sel, Number(qtd) || 1);
    if (!r.ok) { setErro(r.erro === 'estoque' ? t('Só há {0} em estoque.', [r.disponivel]) : r.erro === 'sem_preco' ? t('Este produto está sem preço de venda.') : t('Quantidade inválida.')); return; }
    setCart(r.cart); setSel(''); setQtd(1); setErro('');
  };
  const alterar = (id, q) => { const r = carrinhoAlterar(cart, products, id, q); if (r.ok) { setCart(r.cart); setErro(''); } else setErro(r.erro === 'estoque' ? t('Só há {0} em estoque.', [r.disponivel]) : t('Quantidade inválida.')); };
  const confirmar = () => { const r = onConfirmar({ grupo, cart, formaPagamento: forma, acrescimoId: acrId }); if (r && r.ok) onClose(); else if (r && r.erro === 'limite_fiado' && r.analise) setErro(t('Fiado não registrado: passa {0} do limite de {1}.', [K.brl(r.analise.excesso), K.brl(r.analise.limite)]) + ' ' + t('Aumente o limite do cliente na aba Clientes ou escolha outra forma de pagamento.')); else setErro(ERROS_ACR[r && r.erro] ? t(ERROS_ACR[r.erro]) : t('Não foi possível acrescentar.')); };
  return (
    <K.Modal title={t('Acrescentar produtos')} onClose={onClose} wide>
      <div data-testid="acr-modal">
        <div style={{ fontSize: 12.5, color: MUDO, marginBottom: 10, lineHeight: 1.45 }}>{t('Venda de {0} em {1}, total atual {2}.', [nomeCliente || t('cliente avulso'), K.fmtData(grupo.data), K.brl(grupo.total)])}</div>
        {erro && <Aviso data-testid="acr-erro">{erro}</Aviso>}
        <BuscaProduto id="acr" products={products} value={sel} onChange={setSel} />
        <div style={{ display: 'flex', gap: 8, marginBottom: 14, alignItems: 'flex-end' }}>
          <div style={{ width: 100 }}><K.Field label={t('Quantidade')}><input data-testid="acr-qtd" type="number" min="1" step="1" style={K.inputStyle} value={qtd} onChange={(e) => setQtd(e.target.value)} /></K.Field></div>
          <button type="button" data-testid="acr-add" onClick={adicionar} style={{ ...K.btnGhost, flex: 1, marginBottom: 14 }}>{t('Adicionar à lista')}</button>
        </div>
        {resumo.linhas.length > 0 && (
          <div data-testid="acr-lista" style={{ ...caixa({ padding: 10 }), marginBottom: 12 }}>
            {resumo.linhas.map((l) => (
              <div key={l.produtoId} data-testid={`acr-linha-${l.produtoId}`} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 0', flexWrap: 'wrap' }}>
                <span style={{ flex: '1 1 120px', minWidth: 0, fontSize: 13, overflowWrap: 'anywhere' }}>{l.nome}</span>
                <input data-testid={`acr-qtd-${l.produtoId}`} type="number" min="0" aria-label={t('Quantidade')} style={{ ...K.inputStyle, width: 70, padding: '6px 8px' }} value={l.quantidade} onChange={(e) => alterar(l.produtoId, e.target.value)} />
                <b style={{ minWidth: 70, textAlign: 'right', fontSize: 13 }}>{K.brl(l.subtotalC / 100)}</b>
                <button type="button" aria-label={t('Remover')} onClick={() => setCart(carrinhoRemover(cart, l.produtoId))} style={miniBtn(ERRO, ERRO_BG)}>×</button>
              </div>
            ))}
          </div>
        )}
        <K.Field label={t('Forma de pagamento do que está sendo acrescentado')}>
          <select data-testid="acr-forma" style={K.inputStyle} value={forma} onChange={(e) => setForma(e.target.value)}>
            {FORMAS_CAIXA.map((f) => <option key={f} value={f}>{t(f)}</option>)}
          </select>
        </K.Field>
        {forma === 'Fiado' && !grupo.clienteId && <Aviso tipo="aviso">{t('Fiado precisa de um cliente, e esta venda não tem. Escolha outra forma de pagamento.')}</Aviso>}
        <div style={{ background: 'var(--k-f6f5fc-bg,#F6F5FC)', borderRadius: 10, padding: 12, marginBottom: 14, display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
          <span>{t('Total a acrescentar')}</span><span data-testid="acr-total" style={{ color: K.PURPLE_TEXT }}>{K.brl(resumo.total)}</span>
        </div>
        <button type="button" data-testid="acr-confirmar" disabled={!cart.length} onClick={confirmar} style={{ ...K.btnPrimary, width: '100%', opacity: cart.length ? 1 : 0.55 }}>{t('Confirmar e baixar do estoque')}</button>
      </div>
    </K.Modal>
  );
}

// ---------------------------------------------------------------- Financeiro: retiradas para uso pessoal (separado do dinheiro da loja)
export function RetiradasSection({ retiradas, onAdicionar, onExcluir }) {
  const hoje = K.hojeLocal(); const [mes, setMes] = useState(hoje.slice(0, 7)); const [novo, setNovo] = useState(false); const [apagar, setApagar] = useState(null);
  const r = useMemo(() => G.resumoRetiradas(retiradas, mes), [retiradas, mes]);
  const nomeMes = (m) => { const [a, mm] = m.split('-').map(Number); try { return new Date(a, mm - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }); } catch (e) { return m; } };
  const ehAtual = mes === hoje.slice(0, 7);
  return (
    <div data-testid="retiradas" style={{ ...caixa({ padding: 18 }), marginBottom: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 4 }}>
        <div style={{ fontSize: 14, fontWeight: 800 }}>{t('Retiradas para uso pessoal')}</div>
        <button type="button" data-testid="ret-novo" onClick={() => setNovo(true)} style={{ ...K.btnPrimary, padding: '9px 14px', fontSize: 13 }}>{t('Registrar retirada')}</button>
      </div>
      <div style={{ fontSize: 12, color: MUDO, lineHeight: 1.45, marginBottom: 12 }}>{t('Dinheiro que você pegou do caixa para si (ex.: R$ 2,00 para o pão). Fica separado das vendas e das contas da loja.')}</div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
        <button type="button" data-testid="ret-mes-anterior" aria-label={t('Mês anterior')} onClick={() => setMes(G.mesAnterior(mes))} style={miniBtn()}>‹</button>
        <span data-testid="ret-mes" style={{ fontWeight: 700, fontSize: 13.5, textTransform: 'capitalize' }}>{nomeMes(mes)}</span>
        <button type="button" data-testid="ret-mes-proximo" aria-label={t('Próximo mês')} disabled={ehAtual} onClick={() => setMes(G.mesAnterior(mes, -1))} style={{ ...miniBtn(), opacity: ehAtual ? 0.4 : 1 }}>›</button>
      </div>
      <div style={{ background: AVISO_BG, borderRadius: 12, padding: '12px 14px', marginBottom: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
        <span style={{ fontSize: 12.5, color: AVISO, fontWeight: 700 }}>{t('Retirado para uso pessoal no mês')}</span>
        <b data-testid="ret-total" style={{ fontSize: 20, color: AVISO }}>{K.brl(r.total)}</b>
      </div>
      {r.porMotivo.length > 0 && (
        <div data-testid="ret-motivos" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
          {r.porMotivo.map((m) => <span key={m.motivo} style={{ fontSize: 11.5, background: 'var(--k-f6f5fc-bg,#F6F5FC)', borderRadius: 99, padding: '4px 10px', color: 'var(--k-4b4560-text,#4B4560)' }}>{t(m.motivo)}: <b>{K.brl(m.total)}</b></span>)}
        </div>
      )}
      {r.lista.length === 0 && <div data-testid="ret-vazio" style={{ fontSize: 13, color: MUDO, padding: '6px 0' }}>{t('Nenhuma retirada neste mês.')}</div>}
      {r.lista.map((x) => (
        <div key={x.id} data-testid={`ret-linha-${x.id}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '8px 0', borderTop: `1px solid ${LINHA}` }}>
          <span style={{ minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 13.5, fontWeight: 600 }}>{t(x.motivo)}{x.obs ? <span style={{ fontWeight: 400, color: MUDO }}> · {x.obs}</span> : null}</span>
            <span style={{ display: 'block', fontSize: 11.5, color: MUDO }}>{K.fmtData(x.data)}{x.hora ? ' · ' + x.hora : ''}</span>
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <b style={{ whiteSpace: 'nowrap' }}>{K.brl(x.valor)}</b>
            <button type="button" data-testid={`ret-excluir-${x.id}`} aria-label={t('Excluir retirada')} onClick={() => setApagar(x)} style={miniBtn(ERRO, ERRO_BG)}>×</button>
          </span>
        </div>
      ))}
      {novo && <RetiradaModal onSalvar={(d) => { const res = onAdicionar(d); if (res.ok) setNovo(false); return res; }} onClose={() => setNovo(false)} />}
      {apagar && <K.ConfirmDialog title={t('Excluir retirada')} danger confirmLabel={t('Excluir')} message={t('Excluir a retirada de {0} ({1})?', [K.brl(apagar.valor), t(apagar.motivo)])} onClose={() => setApagar(null)} onConfirm={() => { onExcluir(apagar.id); setApagar(null); }} />}
    </div>
  );
}
function RetiradaModal({ onSalvar, onClose }) {
  const [valor, setValor] = useState(''); const [motivo, setMotivo] = useState('Lanche'); const [obs, setObs] = useState(''); const [data, setData] = useState(K.hojeLocal()); const [erro, setErro] = useState('');
  const salvar = () => { const r = onSalvar({ valor: Number(String(valor).replace(',', '.')), motivo, obs, data }); if (!r.ok) setErro(erroTexto(r.erro)); };
  return (
    <K.Modal title={t('Registrar retirada')} onClose={onClose}>
      {erro && <Aviso data-testid="ret-erro">{erro}</Aviso>}
      <K.Field label={t('Valor (R$)')}><input data-testid="ret-valor" autoFocus inputMode="decimal" style={K.inputStyle} value={valor} onChange={(e) => setValor(e.target.value)} placeholder="2,00" /></K.Field>
      <K.Field label={t('Para quê?')}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {G.MOTIVOS_RETIRADA.map((m) => <button key={m} type="button" data-testid={`ret-motivo-${m}`} aria-pressed={motivo === m} onClick={() => setMotivo(m)} style={{ ...miniBtn(motivo === m ? 'white' : 'var(--k-4b4560-text,#4B4560)', motivo === m ? K.PURPLE : 'var(--k-f6f5fc-bg,#F6F5FC)'), padding: '8px 12px', fontSize: 12.5 }}>{t(m)}</button>)}
        </div>
      </K.Field>
      <K.Field label={t('Observação (opcional)')}><input data-testid="ret-obs" style={K.inputStyle} value={obs} onChange={(e) => setObs(e.target.value)} placeholder={t('Ex.: pão da manhã')} maxLength={140} /></K.Field>
      <K.Field label={t('Data')}><input data-testid="ret-data" type="date" style={K.inputStyle} value={data} max={K.hojeLocal()} onChange={(e) => setData(e.target.value)} /></K.Field>
      <button type="button" data-testid="ret-salvar" onClick={salvar} style={{ ...K.btnPrimary, width: '100%' }}>{t('Salvar retirada')}</button>
    </K.Modal>
  );
}

// ---------------------------------------------------------------- Financeiro: entradas de dinheiro no caixa (troco, reforço, aporte) + dinheiro esperado no caixa
export function EntradasSection({ entradas, retiradas, sales, payments, onAdicionar, onExcluir }) {
  const hoje = K.hojeLocal(); const [mes, setMes] = useState(hoje.slice(0, 7)); const [novo, setNovo] = useState(false); const [apagar, setApagar] = useState(null);
  const r = useMemo(() => G.resumoEntradas(entradas, mes), [entradas, mes]);
  const cx = useMemo(() => G.caixaDinheiroDoMes({ sales, payments, entradas, retiradas }, mes), [sales, payments, entradas, retiradas, mes]);
  const nomeMes = (m) => { const [a, mm] = m.split('-').map(Number); try { return new Date(a, mm - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }); } catch (e) { return m; } };
  const ehAtual = mes === hoje.slice(0, 7);
  const Linha = ({ rot, v, id, forte, sinal }) => <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: forte ? 14 : 12.5, fontWeight: forte ? 800 : 500, padding: '4px 0', color: forte ? TEXTO : 'var(--k-4b4560-text,#4B4560)' }}><span>{rot}</span><span data-testid={id} style={{ whiteSpace: 'nowrap' }}>{sinal}{K.brl(v)}</span></div>;
  return (
    <div data-testid="entradas" style={{ ...caixa({ padding: 18 }), marginBottom: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 4 }}>
        <div style={{ fontSize: 14, fontWeight: 800 }}>{t('Entradas de dinheiro no caixa')}</div>
        <button type="button" data-testid="ent-novo" onClick={() => setNovo(true)} style={{ ...K.btnPrimary, padding: '9px 14px', fontSize: 13 }}>{t('Registrar entrada')}</button>
      </div>
      <div style={{ fontSize: 12, color: MUDO, lineHeight: 1.45, marginBottom: 12 }}>{t('Dinheiro que você coloca no caixa, como o troco do dia ou um reforço. Não é venda nem lucro: fica separado.')}</div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
        <button type="button" data-testid="ent-mes-anterior" aria-label={t('Mês anterior')} onClick={() => setMes(G.mesAnterior(mes))} style={miniBtn()}>‹</button>
        <span data-testid="ent-mes" style={{ fontWeight: 700, fontSize: 13.5, textTransform: 'capitalize' }}>{nomeMes(mes)}</span>
        <button type="button" data-testid="ent-mes-proximo" aria-label={t('Próximo mês')} disabled={ehAtual} onClick={() => setMes(G.mesAnterior(mes, -1))} style={{ ...miniBtn(), opacity: ehAtual ? 0.4 : 1 }}>›</button>
      </div>
      <div style={{ background: OK_BG, borderRadius: 12, padding: '12px 14px', marginBottom: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
        <span style={{ fontSize: 12.5, color: OK, fontWeight: 700 }}>{t('Entrou no caixa no mês')}</span>
        <b data-testid="ent-total" style={{ fontSize: 20, color: OK }}>{K.brl(r.total)}</b>
      </div>
      {r.porMotivo.length > 0 && (
        <div data-testid="ent-motivos" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
          {r.porMotivo.map((m) => <span key={m.motivo} style={{ fontSize: 11.5, background: 'var(--k-f6f5fc-bg,#F6F5FC)', borderRadius: 99, padding: '4px 10px', color: 'var(--k-4b4560-text,#4B4560)' }}>{t(m.motivo)}: <b>{K.brl(m.total)}</b></span>)}
        </div>
      )}
      {r.lista.length === 0 && <div data-testid="ent-vazio" style={{ fontSize: 13, color: MUDO, padding: '6px 0' }}>{t('Nenhuma entrada neste mês.')}</div>}
      {r.lista.map((x) => (
        <div key={x.id} data-testid={`ent-linha-${x.id}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '8px 0', borderTop: `1px solid ${LINHA}` }}>
          <span style={{ minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 13.5, fontWeight: 600 }}>{t(x.motivo)}{x.obs ? <span style={{ fontWeight: 400, color: MUDO }}> · {x.obs}</span> : null}</span>
            <span style={{ display: 'block', fontSize: 11.5, color: MUDO }}>{K.fmtData(x.data)}{x.hora ? ' · ' + x.hora : ''}</span>
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <b style={{ whiteSpace: 'nowrap' }}>{K.brl(x.valor)}</b>
            <button type="button" data-testid={`ent-excluir-${x.id}`} aria-label={t('Excluir entrada')} onClick={() => setApagar(x)} style={miniBtn(ERRO, ERRO_BG)}>×</button>
          </span>
        </div>
      ))}
      <div data-testid="caixa-dinheiro" style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${LINHA}` }}>
        <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 4 }}>{t('Dinheiro esperado no caixa (no mês)')}</div>
        <Linha rot={t('Entradas (troco, reforço)')} v={cx.entradas} id="cx-entradas" sinal="+ " />
        <Linha rot={t('Vendas recebidas em dinheiro')} v={cx.vendasDinheiro} id="cx-vendas" sinal="+ " />
        <Linha rot={t('Dívidas pagas em dinheiro')} v={cx.pagamentosDinheiro} id="cx-pagamentos" sinal="+ " />
        <Linha rot={t('Retiradas para uso pessoal')} v={cx.retiradas} id="cx-retiradas" sinal="− " />
        <div style={{ borderTop: `1px solid ${LINHA}`, marginTop: 4, paddingTop: 4 }}><Linha rot={t('Deve ter no caixa')} v={cx.saldo} id="cx-saldo" forte /></div>
        <div style={{ fontSize: 11.5, color: MUDO, lineHeight: 1.45, marginTop: 6 }}>{t('É uma estimativa para conferir o caixa: não sabe o troco que você devolveu aos clientes.')}</div>
      </div>
      {novo && <EntradaModal onSalvar={(d) => { const res = onAdicionar(d); if (res.ok) setNovo(false); return res; }} onClose={() => setNovo(false)} />}
      {apagar && <K.ConfirmDialog title={t('Excluir entrada')} danger confirmLabel={t('Excluir')} message={t('Excluir a entrada de {0} ({1})?', [K.brl(apagar.valor), t(apagar.motivo)])} onClose={() => setApagar(null)} onConfirm={() => { onExcluir(apagar.id); setApagar(null); }} />}
    </div>
  );
}
function EntradaModal({ onSalvar, onClose }) {
  const [valor, setValor] = useState(''); const [motivo, setMotivo] = useState('Troco'); const [obs, setObs] = useState(''); const [data, setData] = useState(K.hojeLocal()); const [erro, setErro] = useState('');
  const salvar = () => { const r = onSalvar({ valor: Number(String(valor).replace(',', '.')), motivo, obs, data }); if (!r.ok) setErro(erroTexto(r.erro)); };
  return (
    <K.Modal title={t('Registrar entrada de dinheiro')} onClose={onClose}>
      {erro && <Aviso data-testid="ent-erro">{erro}</Aviso>}
      <K.Field label={t('Valor (R$)')}><input data-testid="ent-valor" autoFocus inputMode="decimal" style={K.inputStyle} value={valor} onChange={(e) => setValor(e.target.value)} placeholder="100,00" /></K.Field>
      <K.Field label={t('Motivo')}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {G.MOTIVOS_ENTRADA.map((m) => <button key={m} type="button" data-testid={`ent-motivo-${m}`} aria-pressed={motivo === m} onClick={() => setMotivo(m)} style={{ ...miniBtn(motivo === m ? 'white' : 'var(--k-4b4560-text,#4B4560)', motivo === m ? K.PURPLE : 'var(--k-f6f5fc-bg,#F6F5FC)'), padding: '8px 12px', fontSize: 12.5 }}>{t(m)}</button>)}
        </div>
      </K.Field>
      <K.Field label={t('Observação (opcional)')}><input data-testid="ent-obs" style={K.inputStyle} value={obs} onChange={(e) => setObs(e.target.value)} placeholder={t('Ex.: troco para o dia')} maxLength={140} /></K.Field>
      <K.Field label={t('Data')}><input data-testid="ent-data" type="date" style={K.inputStyle} value={data} max={K.hojeLocal()} onChange={(e) => setData(e.target.value)} /></K.Field>
      <button type="button" data-testid="ent-salvar" onClick={salvar} style={{ ...K.btnPrimary, width: '100%' }}>{t('Salvar entrada')}</button>
    </K.Modal>
  );
}

// ---------------------------------------------------------------- Nova venda: pagamento dividido em duas formas, com o valor de cada uma
// Controlado pela venda: `div` = { a, b, v1 } (v1 = texto digitado na 1ª forma). O valor da 2ª é sempre o que sobra do total.
const num = (v) => { const n = Number(String(v == null ? '' : v).replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const txt = (n) => (n > 0 ? String(n).replace('.', ',') : '');
export const divisaoInicial = () => ({ a: 'Pix', b: 'Dinheiro', v1: '' });
export const partesDaDivisao = (total, div) => [{ forma: div.a, valor: num(div.v1) }, { forma: div.b, valor: G.restoDaDivisao(total, num(div.v1)) }];
const MSG_DIV = {
  soma: (r) => (r.diferenca > 0 ? t('Faltam {0} para fechar o total.', [K.brl(r.diferenca)]) : t('Passou {0} do total.', [K.brl(-r.diferenca)])),
  valor: () => t('Digite quanto vai em cada forma (maior que zero).'), forma_repetida: () => t('Escolha duas formas diferentes.'),
  fiado_sem_cliente: () => t('Fiado precisa de um cliente: escolha um acima ou informe o nome.'), total: () => t('Escolha um produto com preço antes de dividir.'),
};
export function PagamentoDividido({ total, div, setDiv, clienteId, resultado }) {
  const v2 = G.restoDaDivisao(total, num(div.v1));
  const op = (excluir) => FORMAS_CAIXA.filter((f) => f !== excluir).map((f) => <option key={f} value={f}>{t(f)}</option>);
  const linha = (n, forma, setForma, valor, setValor, outra) => (
    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', marginBottom: 8 }}>
      <div style={{ flex: '1 1 0', minWidth: 0 }}><div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--k-6b6580-text,#6B6580)', marginBottom: 4 }}>{n}ª {t('forma')}</div>
        <select data-testid={`div-forma-${n}`} style={K.inputStyle} value={forma} onChange={(e) => setForma(e.target.value)}>{op(outra)}</select></div>
      <div style={{ flex: '1 1 0', minWidth: 0 }}><div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--k-6b6580-text,#6B6580)', marginBottom: 4 }}>{t('Valor (R$)')}</div>
        <input data-testid={`div-valor-${n}`} inputMode="decimal" style={K.inputStyle} value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" /></div>
    </div>
  );
  return (
    <div data-testid="pagamento-dividido" style={{ ...caixa({ padding: 12 }), marginBottom: 14 }}>
      {linha(1, div.a, (f) => setDiv({ ...div, a: f, b: f === div.b ? FORMAS_CAIXA.find((x) => x !== f) : div.b }), div.v1, (v) => setDiv({ ...div, v1: v }), div.b)}
      {linha(2, div.b, (f) => setDiv({ ...div, b: f, a: f === div.a ? FORMAS_CAIXA.find((x) => x !== f) : div.a }), txt(v2), (v) => setDiv({ ...div, v1: txt(G.restoDaDivisao(total, num(v))) }), div.a)}
      {resultado && resultado.ok
        ? <Aviso tipo="ok" data-testid="div-status">{t('Confere: {0} + {1} = {2}', [K.brl(resultado.partes[0].valor), K.brl(resultado.partes[1].valor), K.brl(total)])}</Aviso>
        : <Aviso tipo="aviso" data-testid="div-status">{resultado && MSG_DIV[resultado.erro] ? MSG_DIV[resultado.erro](resultado) : t('Digite o valor da 1ª forma. A 2ª completa sozinha.')}</Aviso>}
      <div style={{ fontSize: 11.5, color: MUDO, lineHeight: 1.45 }}>{t('Pix e cartão são registrados como já recebidos. A parte em Fiado vira dívida do cliente.')}</div>
    </div>
  );
}
