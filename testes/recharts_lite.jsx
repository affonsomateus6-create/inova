// Gráficos simples em SVG, só para a pré-visualização (mesma interface do Recharts que o app usa).
import React, { useRef, useState, useEffect } from 'react';
const mk = (n) => { const C = () => null; C.displayName = n; return C; };
export const Bar = mk('Bar'), Line = mk('Line'), XAxis = mk('XAxis'), YAxis = mk('YAxis'), Tooltip = mk('Tooltip'), CartesianGrid = mk('CartesianGrid'), Cell = mk('Cell');
const kids = (children, nome) => React.Children.toArray(children).filter((c) => c && c.type && c.type.displayName === nome);
const fmt = (v) => (Math.abs(v) >= 1000 ? (v / 1000).toFixed(v % 1000 === 0 ? 0 : 1) + 'k' : String(Math.round(v)));
const css = (v) => v || '#8B2FF5';
export function ResponsiveContainer({ children, height = '100%' }) {
  const ref = useRef(null); const [dim, setDim] = useState({ w: 320, h: 200 });
  useEffect(() => { const medir = () => { const e = ref.current; if (e) setDim({ w: Math.max(120, e.clientWidth), h: Math.max(80, e.clientHeight) }); }; medir(); const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(medir) : null; if (ro && ref.current) ro.observe(ref.current); window.addEventListener('resize', medir); return () => { window.removeEventListener('resize', medir); ro && ro.disconnect(); }; }, []);
  return <div ref={ref} style={{ width: '100%', height: '100%', minHeight: 80, minWidth: 0, position: 'relative', overflow: 'hidden' }}><div style={{ position: 'absolute', left: 0, top: 0 }}>{React.cloneElement(React.Children.only(children), { width: dim.w, height: dim.h })}</div></div>;
}
export function BarChart({ data = [], layout, width = 320, height = 200, children, margin = {} }) {
  const bars = kids(children, 'Bar'); const x = kids(children, 'XAxis')[0], y = kids(children, 'YAxis')[0];
  const horiz = layout === 'vertical'; const cat = (horiz ? y : x)?.props.dataKey || 'nome';
  const pad = { l: horiz ? (y?.props.width || 90) : 46, r: 14, t: 10, b: horiz ? 22 : 26 };
  const W = width - pad.l - pad.r, H = height - pad.t - pad.b;
  const vals = data.flatMap((d) => bars.map((b) => Number(d[b.props.dataKey]) || 0)); const max = Math.max(1, ...vals) * 1.08;
  const n = Math.max(1, data.length), g = (horiz ? H : W) / n, bw = Math.min(30, (g * 0.62) / Math.max(1, bars.length));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const cells = (b) => kids(b.props.children, 'Cell');
  return (<svg width={width} height={height} style={{ display: 'block', fontSize: 11 }}>
    {ticks.map((t, i) => horiz
      ? <g key={i}><line x1={pad.l + (t / max) * W} x2={pad.l + (t / max) * W} y1={pad.t} y2={pad.t + H} stroke="#EDE9F7" strokeDasharray="3 3" /><text x={pad.l + (t / max) * W} y={height - 6} textAnchor="middle" fill="#A39DBA">{fmt(t)}</text></g>
      : <g key={i}><line x1={pad.l} x2={pad.l + W} y1={pad.t + H - (t / max) * H} y2={pad.t + H - (t / max) * H} stroke="#EDE9F7" strokeDasharray="3 3" /><text x={pad.l - 6} y={pad.t + H - (t / max) * H + 4} textAnchor="end" fill="#A39DBA">{fmt(t)}</text></g>)}
    {data.map((d, i) => { const c0 = pad.l + (horiz ? 0 : i * g + (g - bw * bars.length) / 2), label = String(d[cat] ?? '');
      return (<g key={i}>
        {horiz ? <text x={pad.l - 8} y={pad.t + i * g + g / 2 + 4} textAnchor="end" fill="#6B6580">{label.length > 16 ? label.slice(0, 15) + '…' : label}</text>
               : <text x={pad.l + i * g + g / 2} y={height - 8} textAnchor="middle" fill="#A39DBA">{label.length > 8 ? label.slice(0, 7) + '…' : label}</text>}
        {bars.map((b, j) => { const v = Number(d[b.props.dataKey]) || 0, cl = cells(b)[i]; const fill = css(cl ? cl.props.fill : b.props.fill);
          return horiz ? <rect key={j} x={pad.l} y={pad.t + i * g + (g - bw) / 2 + j * bw} width={(v / max) * W} height={bw} rx={5} fill={fill} />
                       : <rect key={j} x={c0 + j * bw} y={pad.t + H - (v / max) * H} width={bw - 2} height={(v / max) * H} rx={5} fill={fill} />; })}
      </g>); })}
  </svg>);
}
export function LineChart({ data = [], width = 320, height = 200, children }) {
  const lines = kids(children, 'Line'); const x = kids(children, 'XAxis')[0]; const cat = x?.props.dataKey || 'mes';
  const pad = { l: 46, r: 14, t: 12, b: 26 }; const W = width - pad.l - pad.r, H = height - pad.t - pad.b;
  const max = Math.max(1, ...data.flatMap((d) => lines.map((l) => Number(d[l.props.dataKey]) || 0))) * 1.1; const n = Math.max(2, data.length);
  const px = (i) => pad.l + (i / (n - 1)) * W, py = (v) => pad.t + H - (v / max) * H;
  return (<svg width={width} height={height} style={{ display: 'block', fontSize: 11 }}>
    {[0, 0.25, 0.5, 0.75, 1].map((t, i) => <g key={i}><line x1={pad.l} x2={pad.l + W} y1={py(t * max)} y2={py(t * max)} stroke="#EDE9F7" strokeDasharray="3 3" /><text x={pad.l - 6} y={py(t * max) + 4} textAnchor="end" fill="#A39DBA">{fmt(t * max)}</text></g>)}
    {data.map((d, i) => <text key={i} x={px(i)} y={height - 8} textAnchor="middle" fill="#A39DBA">{String(d[cat] ?? '')}</text>)}
    {lines.map((l, j) => { const pts = data.map((d, i) => [px(i), py(Number(d[l.props.dataKey]) || 0)]); const cor = css(l.props.stroke);
      return <g key={j}><polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke={cor} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />{pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="3.4" fill="white" stroke={cor} strokeWidth="2" />)}</g>; })}
  </svg>);
}
