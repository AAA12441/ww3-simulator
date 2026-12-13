// 小さな部品：国旗、国名、棒、タブ、表の見出し、折れ線グラフ
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { frame, go } from '../store';
import { hueColor } from '../map/colors';
import type { CRow } from '../../engine/view';

export function Flag({ c, size = 18 }: { c?: CRow | { iso: string; flag: string; fc: string[] } | null; size?: number }) {
  if (!c) return null;
  if (c.flag) return <span class="flag" style={{ fontSize: `${size}px` }} aria-hidden="true">{c.flag}</span>;
  const fc = c.fc?.length ? c.fc : [hueColor(c as CRow), '#ddd', '#444'];
  return (
    <svg class="flag-svg" width={size * 1.4} height={size} viewBox="0 0 14 10" aria-hidden="true">
      <rect width="14" height="10" fill={fc[0]} /><rect y="3.33" width="14" height="3.34" fill={fc[1]} /><rect y="6.67" width="14" height="3.33" fill={fc[2]} />
    </svg>
  );
}
/** 国名（押すと国の詳細へ） */
export function CName({ id, flag = true, link = true }: { id: number; flag?: boolean; link?: boolean }) {
  const c = frame.value?.countries[id];
  if (!c) return <span>—</span>;
  const body = <>{flag && <Flag c={c} size={15} />}<span class={c.alive ? '' : 'gone'}>{c.name}</span></>;
  return link ? <a class="cname" href={`#/c/${id}`} onClick={(e) => { e.preventDefault(); go(`/c/${id}`); }}>{body}</a> : <span class="cname">{body}</span>;
}
export function CList({ ids, max = 12 }: { ids: number[]; max?: number }) {
  const [all, setAll] = useState(false);
  const show = all ? ids : ids.slice(0, max);
  return <span class="clist">{show.map((id) => <CName key={id} id={id} />)}{ids.length > max && !all && <button class="link" onClick={() => setAll(true)}>ほか{ids.length - max}か国</button>}</span>;
}
export function Bar({ v, max = 100, tone = '' }: { v: number; max?: number; tone?: string }) {
  return <span class={`bar ${tone}`}><i style={{ width: `${Math.max(0, Math.min(100, (v / max) * 100))}%` }} /></span>;
}
export function Tabs({ tabs, cur, set }: { tabs: [string, string][]; cur: string; set: (k: string) => void }) {
  return (
    <div class="tabs" role="tablist">
      {tabs.map(([k, n]) => <button key={k} role="tab" aria-selected={cur === k} class={cur === k ? 'on' : ''} onClick={() => set(k)}>{n}</button>)}
    </div>
  );
}
export function Stat({ label, value, sub }: { label: string; value: ComponentChildren; sub?: ComponentChildren }) {
  return <div class="stat"><div class="stat-l">{label}</div><div class="stat-v">{value}</div>{sub != null && <div class="stat-s">{sub}</div>}</div>;
}
export function Section({ title, children, aside }: { title: string; children: ComponentChildren; aside?: ComponentChildren }) {
  return <section class="sec"><header class="sec-h"><h2>{title}</h2>{aside}</header>{children}</section>;
}
export function Empty({ children }: { children: ComponentChildren }) { return <p class="empty">{children}</p>; }

const PAL = ['#c9a227', '#4f8fae', '#b8443a', '#6fa27a', '#9a7bb8', '#c27a3a', '#7aa6b8', '#b8a07a', '#8f8f8f', '#a35f7f'];
export { PAL };
/** 折れ線グラフ（複数系列。NaN は途切れ） */
export function LineChart({ series, x, height = 160, fmt = (v: number) => String(Math.round(v)), xfmt = (v: number) => String(v), yMin }: {
  series: { name: string; v: number[]; color?: string }[]; x: number[]; height?: number; fmt?: (v: number) => string; xfmt?: (v: number) => string; yMin?: number;
}) {
  const W = 600, H = height, L = 46, R = 8, T = 8, B = 22;
  const vals = series.flatMap((s) => s.v).filter((v) => Number.isFinite(v));
  if (!vals.length || x.length < 2) return <Empty>まだ記録がありません（時間を進めると表示されます）</Empty>;
  let lo = yMin ?? Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < 1e-9) { hi += 1; lo -= yMin != null ? 0 : 1; }
  const pad = (hi - lo) * 0.06; hi += pad; if (yMin == null) lo -= pad;
  const n = x.length;
  const sx = (i: number) => L + (i / (n - 1)) * (W - L - R);
  const sy = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => lo + (hi - lo) * t);
  const xt = [0, Math.floor((n - 1) / 2), n - 1];
  const [hover, setHover] = useState(-1);
  return (
    <div class="chart">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ height: `${H}px` }}
        onPointerMove={(e) => { const r = (e.currentTarget as SVGElement).getBoundingClientRect(); const px = ((e.clientX - r.left) / r.width) * W; setHover(Math.max(0, Math.min(n - 1, Math.round(((px - L) / (W - L - R)) * (n - 1))))); }}
        onPointerLeave={() => setHover(-1)}>
        {ticks.map((t, i) => <g key={i}><line x1={L} x2={W - R} y1={sy(t)} y2={sy(t)} class="grid" /><text x={L - 4} y={sy(t) + 3} class="axis" text-anchor="end">{fmt(t)}</text></g>)}
        {xt.map((i) => <text key={i} x={sx(i)} y={H - 6} class="axis" text-anchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}>{xfmt(x[i])}</text>)}
        {series.map((s, k) => {
          let d = ''; let pen = false;
          const off = n - s.v.length;
          s.v.forEach((v, i) => { if (!Number.isFinite(v)) { pen = false; return; } d += `${pen ? 'L' : 'M'}${sx(i + off).toFixed(1)} ${sy(v).toFixed(1)}`; pen = true; });
          return <path key={k} d={d} fill="none" stroke={s.color ?? PAL[k % PAL.length]} stroke-width="1.6" vector-effect="non-scaling-stroke" />;
        })}
        {hover >= 0 && <line x1={sx(hover)} x2={sx(hover)} y1={T} y2={H - B} class="hover" />}
      </svg>
      <div class="legend">
        <span class="lg-x" style={{ visibility: hover >= 0 ? 'visible' : 'hidden' }}>{xfmt(x[hover >= 0 ? hover : n - 1])}</span>
        {series.map((s, k) => { const off = n - s.v.length; const v = hover >= 0 ? s.v[hover - off] : s.v[s.v.length - 1]; return <span key={k} class="lg"><i style={{ background: s.color ?? PAL[k % PAL.length] }} />{s.name}{v != null && Number.isFinite(v) ? `：${fmt(v)}` : ''}</span>; })}
      </div>
    </div>
  );
}
/** 世界緊張度のメーター（5段階の帯） */
export function TensionMeter({ v, label, wide }: { v: number; label: string; wide?: boolean }) {
  return (
    <div class={`tmeter${wide ? ' wide' : ''}`} title={`世界緊張度 ${Math.round(v)}（${label}）`}>
      <div class="tm-band">{[0, 1, 2, 3, 4].map((i) => <i key={i} class={`b${i}`} />)}<b style={{ left: `${Math.min(100, v)}%` }} /></div>
      <div class="tm-txt"><span class="tm-v">{Math.round(v)}</span><span class={`tm-l l${Math.min(4, Math.floor(Math.max(0, v - 0.01) / 20))}`}>{label}</span></div>
    </div>
  );
}
export const SEV_NAME = ['', '小', '中', '重要', '重大', '最重要'];
