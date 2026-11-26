// Mini biblioteca de gráficos (SVG) SÓ PARA A DEMONSTRAÇÃO: o build real usa o "recharts" de verdade.
// Cobre o que o INOVA usa: BarChart (vertical/horizontal), LineChart, ResponsiveContainer, Tooltip, eixos e grade.
import React from 'react';
const h = React.createElement;
export function CartesianGrid() { return null; } export function XAxis() { return null; } export function YAxis() { return null; } export function Tooltip() { return null; }
export function Bar() { return null; } export function Line() { return null; } export function Cell() { return null; }
const filhos = (c) => React.Children.toArray(c).filter(React.isValidElement);
const acha = (c, t) => filhos(c).find((k) => k.type === t);
const todos = (c, t) => filhos(c).filter((k) => k.type === t);
const TXT = '#A39DBA';
const curto = (v) => { const n = Number(v); if (!isFinite(n)) return ''; const a = Math.abs(n); return a >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : a >= 1000 ? (n / 1000).toFixed(a >= 10000 ? 0 : 1).replace('.0', '') + 'k' : String(Math.round(n * 10) / 10); };
function escala(max) { const alvo = max > 0 ? max : 1; const passo0 = alvo / 4, mag = Math.pow(10, Math.floor(Math.log10(passo0))), f = passo0 / mag; const passo = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * mag; const topo = Math.ceil(alvo / passo) * passo; const ticks = []; for (let t = 0; t <= topo + 1e-9; t += passo) ticks.push(t); return { topo, ticks }; }
export function ResponsiveContainer({ children, width = '100%', height = '100%' }) {
  const ref = React.useRef(null); const [d, setD] = React.useState({ w: 0, h: 0 });
  React.useLayoutEffect(() => { const el = ref.current; if (!el) return; const med = () => setD({ w: el.clientWidth, h: el.clientHeight }); med(); const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(med) : null; if (ro) ro.observe(el); window.addEventListener('resize', med); return () => { if (ro) ro.disconnect(); window.removeEventListener('resize', med); }; }, []);
  return h('div', { ref, style: { width, height, position: 'relative' } }, d.w > 0 && d.h > 0 ? React.cloneElement(React.Children.only(children), { width: d.w, height: d.h }) : null);
}
function Grafico({ tipo, data = [], width, height, layout, margin = {}, children }) {
  const [sel, setSel] = React.useState(-1);
  const vertical = layout === 'vertical', ex = acha(children, XAxis), ey = acha(children, YAxis), grade = acha(children, CartesianGrid), tip = acha(children, Tooltip);
  const series = todos(children, tipo === 'bar' ? Bar : Line); if (!series.length || !data.length) return null;
  const chaveCat = (vertical ? ey : ex) && (vertical ? ey : ex).props.dataKey;
  const ml = margin.left || 0, mr = margin.right != null ? margin.right : (vertical ? 22 : 8), mt = margin.top || 6, mb = margin.bottom || 0;
  const wY = vertical ? (ey && ey.props.width) || 60 : ey ? (ey.props.width || 40) : 0;
  const esq = ml + wY, topo = mt, dir = width - mr, base = height - mb - 22;
  const pw = Math.max(10, dir - esq), ph = Math.max(10, base - topo);
  const vals = data.flatMap((d) => series.map((s) => Number(d[s.props.dataKey]))).filter((v) => isFinite(v));
  const { topo: vmax, ticks } = escala(Math.max(0, ...vals));
  const n = data.length, banda = (vertical ? ph : pw) / n;
  const vx = (v) => esq + (v / vmax) * pw, vy = (v) => base - (v / vmax) * ph;
  const cx = (i) => esq + banda * (i + 0.5), cy = (i) => topo + banda * (i + 0.5);
  const passoRot = Math.max(1, Math.ceil(34 / banda));
  const el = [];
  if (!grade || grade.props.horizontal !== false || vertical === false) { /* linhas horizontais */ }
  ticks.forEach((t, k) => {
    if (!vertical) { if (!grade || grade.props.horizontal !== false) el.push(h('line', { key: 'gh' + k, x1: esq, x2: dir, y1: vy(t), y2: vy(t), stroke: (grade && grade.props.stroke) || '#EEE', strokeWidth: 1 })); el.push(h('text', { key: 'ty' + k, x: esq - 4, y: vy(t) + 3, textAnchor: 'end', fontSize: 10.5, fill: TXT }, curto(t))); }
    else { if (!grade || grade.props.vertical !== false) el.push(h('line', { key: 'gv' + k, x1: vx(t), x2: vx(t), y1: topo, y2: base, stroke: (grade && grade.props.stroke) || '#EEE' })); el.push(h('text', { key: 'tx' + k, x: vx(t), y: base + 14, textAnchor: 'middle', fontSize: 10.5, fill: TXT }, curto(t))); }
  });
  data.forEach((d, i) => {
    const rot = String(d[chaveCat] == null ? '' : d[chaveCat]);
    if (!vertical && i % passoRot === 0) el.push(h('text', { key: 'cx' + i, x: cx(i), y: base + 15, textAnchor: 'middle', fontSize: 10.5, fill: TXT }, rot));
    if (vertical) el.push(h('text', { key: 'cy' + i, x: esq - 6, y: cy(i) + 3.5, textAnchor: 'end', fontSize: 11, fill: '#6B6580' }, rot.length > 14 ? rot.slice(0, 13) + '…' : rot));
  });
  if (tipo === 'bar') {
    series.forEach((s, si) => {
      const cels = todos(s.props.children, Cell); const k = s.props.dataKey;
      data.forEach((d, i) => { const v = Number(d[k]); if (!isFinite(v)) return; const c = cels[i] ? cels[i].props : {}; const fill = c.fill || s.props.fill || '#7C3AED', op = c.fillOpacity == null ? 1 : c.fillOpacity, bw = banda * 0.7;
        const p = vertical ? { x: esq, y: cy(i) - bw / 2, width: Math.max(0, vx(v) - esq), height: bw } : { x: cx(i) - bw / 2, y: vy(v), width: bw, height: Math.max(0, base - vy(v)) };
        el.push(h('rect', { key: 'b' + si + '_' + i, ...p, rx: 4, fill, fillOpacity: sel === i ? 1 : op })); });
    });
  } else {
    series.forEach((s, si) => { const k = s.props.dataKey; let dpath = '', pen = false; data.forEach((d, i) => { const v = d[k]; if (v == null || !isFinite(Number(v))) { pen = false; return; } dpath += (pen ? 'L' : 'M') + cx(i).toFixed(1) + ' ' + vy(Number(v)).toFixed(1); pen = true; }); el.push(h('path', { key: 'l' + si, d: dpath, fill: 'none', stroke: s.props.stroke || '#7C3AED', strokeWidth: s.props.strokeWidth || 2.5, strokeLinejoin: 'round', strokeLinecap: 'round' })); });
  }
  const alvo = (ev) => { const r = ev.currentTarget.getBoundingClientRect(); const p = ev.touches && ev.touches[0] ? ev.touches[0] : ev; const pos = vertical ? p.clientY - r.top - topo : p.clientX - r.left - esq; const i = Math.floor(pos / banda); setSel(i >= 0 && i < n ? i : -1); };
  let caixa = null;
  if (tip && sel >= 0) { const d = data[sel], s = series[0], v = d[s.props.dataKey]; const f = tip.props.formatter ? tip.props.formatter(v, s.props.name || s.props.dataKey, { payload: d }) : v; const txt = Array.isArray(f) ? f[0] : f; const lab = tip.props.labelFormatter ? tip.props.labelFormatter(d[chaveCat], [{ payload: d }]) : d[chaveCat];
    const x = Math.min(Math.max(vertical ? vx(Number(v)) : cx(sel), 70), width - 70), y = vertical ? cy(sel) : vy(Number(v) || 0);
    caixa = h('div', { style: { position: 'absolute', left: x, top: Math.max(0, y - 50), transform: 'translateX(-50%)', pointerEvents: 'none', background: '#fff', border: '1px solid #EEE', borderRadius: 8, padding: '4px 8px', fontSize: 12, color: '#1F1B33', boxShadow: '0 4px 14px rgba(0,0,0,.12)', whiteSpace: 'nowrap', zIndex: 2 } }, h('div', { style: { color: '#6B6580', fontSize: 11 } }, String(lab == null ? '' : lab)), h('b', null, String(txt))); }
  return h('div', { style: { position: 'relative', width, height } }, h('svg', { width, height, style: { display: 'block', touchAction: 'pan-y' }, onMouseMove: alvo, onTouchStart: alvo, onMouseLeave: () => setSel(-1) }, el), caixa);
}
export const BarChart = (p) => h(Grafico, { ...p, tipo: 'bar' });
export const LineChart = (p) => h(Grafico, { ...p, tipo: 'line' });
