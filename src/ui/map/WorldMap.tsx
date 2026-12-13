// 世界地図（SVG）。国の形は Natural Earth（Meridian の geo.ts を流用）。地域は実在の行政区画（Natural Earth Admin-1、日本なら都道府県）。
// 国の中の持ち主が1つなら国の形を1枚で塗り、分かれているときだけ地域ごとに塗る。県境は全体で1本の線（拡大したときだけ）。
// 拡大・移動はマウスのホイールとドラッグ、スマートフォンのピンチとスワイプ。
import { useRef, useState, useEffect, useMemo } from 'preact/hooks';
import { GEO as PATHS, GEO_W, GEO_H, GEO_OTHER } from '../../data/meridian/geo';
import META_RAW from '../../data/gen/geo_meta.json';
import SHAPES_RAW from '../../data/gen/geo_shapes.json';
import { frame, relRow, selected, settings } from '../store';
import { colorFor, hueColor, SEA, LAND0 } from './colors';
import type { CRow } from '../../engine/view';

interface GP { x: number; y: number; s: number; c: number; n: string; a: number }
interface GC { km2: number; cx: number; cy: number; bbox: number[]; cap: number; p: GP[]; first: number }
const META = (META_RAW as unknown as { countries: Record<string, GC> }).countries;
const ISOS = Object.keys(META);
const PXY: { x: number; y: number }[] = [];
for (const iso of ISOS) META[iso].p.forEach((p, i) => { PXY[META[iso].first + i] = { x: p.x, y: p.y }; });
const SHAPES = SHAPES_RAW as unknown as Record<string, { cells: string[]; il: string }>;
const pathOf = (iso: string) => PATHS[iso] || SHAPES[iso].cells.join('');
/** 県境（国の中の地域の境界）を1本にまとめたもの */
const INNER = ISOS.map((iso) => SHAPES[iso]?.il ?? '').join('');
export { PXY };

interface Props {
  mode: string;
  onPick?: (id: number) => void;
  owners?: number[]; // 過去の年の表示（占領は負の値：-2-占領国）
  rows?: CRow[];
  compact?: boolean;
}

export function WorldMap({ mode, onPick, owners: ownersOverride, rows, compact }: Props) {
  const f = frame.value;
  const svg = useRef<SVGSVGElement>(null);
  const g = useRef<SVGGElement>(null);
  const view = useRef({ z: 1, x: 0, y: 0 });
  const [z, setZ] = useState(1);
  const [vw, setVw] = useState({ z: 1, x: 0, y: 0 });
  const cs = rows ?? f?.countries ?? [];
  const sel = selected.value;

  // 所有と占領
  let owner: number[] = [], occ: number[] = [];
  if (ownersOverride) { owner = ownersOverride.map((o) => (o <= -2 ? -1 : o)); occ = ownersOverride.map(() => -1); }
  else if (f) { owner = f.owners; occ = f.occ; }
  if (ownersOverride) {
    // 占領中の地域は元の持ち主が分からないので、占領国の色で表示する
    ownersOverride.forEach((o, i) => { if (o <= -2) { owner[i] = -2 - o; occ[i] = -2 - o; } });
  }

  const ctx = useMemo(() => {
    const max: Record<string, number> = { pw: 1, gdp: 1, pop: 1, oil: 0.01 };
    for (const c of cs) if (c.alive) { max.pw = Math.max(max.pw, c.pw); max.gdp = Math.max(max.gdp, c.gdp); max.pop = Math.max(max.pop, c.pop); max.oil = Math.max(max.oil, c.oil); }
    const crisis = new Set<number>(); for (const x of f?.crises ?? []) { crisis.add(x.a); crisis.add(x.b); }
    return { rel: relRow.value, sel, crisis, max };
  }, [cs, relRow.value, sel, f?.crises]);
  const col = (id: number) => (id < 0 ? LAND0 : colorFor(mode, cs[id], ctx));

  // 拡大・移動
  const apply = () => { const v = view.current; g.current?.setAttribute('transform', `translate(${v.x} ${v.y}) scale(${v.z})`); };
  const zoomAt = (fx: number, fy: number, k: number) => {
    const v = view.current; const nz = Math.max(1, Math.min(40, v.z * k)); const kk = nz / v.z;
    v.x = fx - (fx - v.x) * kk; v.y = fy - (fy - v.y) * kk; v.z = nz; clampView(); apply();
    scheduleZ();
  };
  // 表示枠（縦長の画面では地図の上下にも余白が見える）に合わせて、地図が枠の外へ逃げないようにする
  const visible = () => {
    const r = svg.current?.getBoundingClientRect(); if (!r || !r.width || !r.height) return { ox: 0, oy: 0 };
    const k = Math.max(GEO_W / r.width, GEO_H / r.height);
    return { ox: (r.width * k - GEO_W) / 2, oy: (r.height * k - GEO_H) / 2 };
  };
  const clampView = () => {
    const v = view.current; const { ox, oy } = visible();
    const fit = (pos: number, size: number, base: number, o: number) => (size >= base + 2 * o ? Math.min(-o, Math.max(base + o - size, pos)) : (base - size) / 2);
    v.x = fit(v.x, GEO_W * v.z, GEO_W, ox); v.y = fit(v.y, GEO_H * v.z, GEO_H, oy);
  };
  useEffect(() => {
    // 縦長の画面では、最初から高さに合わせて拡大する（大西洋〜ユーラシアを中心に）
    const r = svg.current?.getBoundingClientRect(); if (!r || compact) return;
    const aspect = (r.height / r.width) / (GEO_H / GEO_W);
    if (aspect > 1.3) { const z0 = Math.min(4, aspect * 0.8); view.current = { z: z0, x: GEO_W / 2 - 590 * z0, y: GEO_H / 2 - 175 * z0 }; clampView(); apply(); scheduleZ(); }
  }, []);
  const zt = useRef(0);
  const scheduleZ = () => { clearTimeout(zt.current); zt.current = window.setTimeout(() => { setZ(view.current.z); setVw({ ...view.current }); }, 120); };
  const toSvg = (cx: number, cy: number) => { const r = svg.current!.getBoundingClientRect(); return { x: ((cx - r.left) / r.width) * GEO_W, y: ((cy - r.top) / r.height) * GEO_H, k: GEO_W / r.width }; };

  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef({ moved: 0, pinch: 0 });
  useEffect(() => {
    const el = svg.current!; if (!el) return;
    const wheel = (e: WheelEvent) => { e.preventDefault(); const p = toSvg(e.clientX, e.clientY); zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0015)); };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);
  const down = (e: PointerEvent) => {
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.current.size === 1) drag.current.moved = 0;
    if (ptrs.current.size === 2) { const [a, b] = [...ptrs.current.values()]; drag.current.pinch = Math.hypot(a.x - b.x, a.y - b.y); }
  };
  const move = (e: PointerEvent) => {
    const prev = ptrs.current.get(e.pointerId); if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    ptrs.current.set(e.pointerId, cur);
    if (ptrs.current.size === 2) {
      const [a, b] = [...ptrs.current.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (drag.current.pinch > 0) { const m = toSvg((a.x + b.x) / 2, (a.y + b.y) / 2); zoomAt(m.x, m.y, d / drag.current.pinch); }
      drag.current.pinch = d; drag.current.moved += 10; return;
    }
    const k = toSvg(0, 0).k;
    const dx = (cur.x - prev.x) * k, dy = (cur.y - prev.y) * k;
    drag.current.moved += Math.abs(cur.x - prev.x) + Math.abs(cur.y - prev.y);
    const v = view.current; v.x += dx; v.y += dy; clampView(); apply(); scheduleZ();
  };
  const up = (e: PointerEvent) => {
    const was = ptrs.current.size;
    ptrs.current.delete(e.pointerId);
    if (ptrs.current.size < 2) drag.current.pinch = 0;
    if (was === 1 && drag.current.moved < 6 && onPick) {
      const t = e.target as Element; const o = t?.getAttribute?.('data-o');
      onPick(o != null ? Number(o) : -1);
    }
  };
  const reset = () => { view.current = { z: 1, x: 0, y: 0 }; clampView(); apply(); scheduleZ(); };
  const focus = (id: number) => {
    const iso = cs[id]?.iso; const m = META[iso]; if (!m) return;
    const [x0, y0, x1, y1] = m.bbox; const w = Math.max(x1 - x0, 8), h = Math.max(y1 - y0, 8);
    const nz = Math.max(1, Math.min(14, Math.min(GEO_W / (w * 1.8), GEO_H / (h * 1.8))));
    view.current = { z: nz, x: GEO_W / 2 - ((x0 + x1) / 2) * nz, y: GEO_H / 2 - ((y0 + y1) / 2) * nz }; clampView(); apply(); scheduleZ();
  };
  (WorldMap as unknown as { focus: (id: number) => void }).focus = focus;

  // 国ごとの描画
  const defs: preact.JSX.Element[] = [];
  const shapes: preact.JSX.Element[] = [];
  const overlays: preact.JSX.Element[] = [];
  const occupiers = new Set<number>();
  for (const iso of ISOS) {
    const m = META[iso]; const n = m.p.length; const first = m.first;
    let uni = true; const o0 = owner[first];
    for (let i = 0; i < n; i++) if (owner[first + i] !== o0 || occ[first + i] >= 0) { uni = false; break; }
    const d = pathOf(iso);
    if (uni) {
      shapes.push(<path key={iso} d={d} fill={col(o0)} data-o={o0} class={o0 === sel ? 'm-sel' : undefined} />);
    } else {
      defs.push(<clipPath key={iso} id={`cl-${iso}`}><path d={d} /></clipPath>);
      const cells: preact.JSX.Element[] = [];
      // 下地：行政区画の形と国の輪郭のわずかなずれを、首都の地域の持ち主の色で埋める
      const base = owner[first + m.cap];
      cells.push(<path key="base" d={d} fill={col(base)} data-o={base} />);
      const sh = SHAPES[iso].cells;
      for (let i = 0; i < n; i++) {
        const p = first + i; const ow = owner[p], oc = occ[p];
        const show = mode === 'territory' && oc >= 0 ? oc : ow;
        cells.push(<path key={p} d={sh[i]} fill={col(show)} data-o={ow} class={ow === sel ? 'm-selc' : undefined} />);
        if (oc >= 0) { occupiers.add(oc); cells.push(<path key={`h${p}`} d={sh[i]} fill="url(#hatch)" data-o={ow} />); }
      }
      shapes.push(<g key={iso} clip-path={`url(#cl-${iso})`}>{cells}</g>);
      overlays.push(<path key={`b${iso}`} d={d} fill="none" class="m-border" />);
    }
  }
  // 前線
  const fronts: preact.JSX.Element[] = [];
  if (!ownersOverride) for (const x of f?.activeWars ?? []) for (const fr of x.fronts) {
    const p = PXY[fr.p]; if (!p) continue;
    fronts.push(<circle key={`${x.id}-${fr.p}`} cx={p.x} cy={p.y} r={Math.max(0.6, 2.2 / Math.sqrt(z))} class={x.type === 'civil' || x.type === 'independence' ? 'm-front civil' : 'm-front'} />);
  }
  // 国名
  const labels: preact.JSX.Element[] = [];
  if (settings.value.labels && !compact) {
    for (const c of cs) {
      if (!c.alive || c.kind !== 'state') continue;
      const m = META[c.iso]; if (!m) continue;
      const span = Math.max(m.bbox[2] - m.bbox[0], m.bbox[3] - m.bbox[1]);
      if (span * z < 34 || m.bbox[2] - m.bbox[0] > 300) continue;
      if (owner[m.first + m.cap] !== c.id) continue;
      labels.push(<text key={c.id} x={m.cx} y={m.cy} font-size={Math.max(1, 9 / z)} class="m-label">{c.name.length > 8 ? c.name.slice(0, 8) : c.name}</text>);
    }
  }

  // 地域（県）の名前：大きく拡大したときだけ、画面に入っていて十分に大きく見える地域
  const plabels: preact.JSX.Element[] = [];
  if (settings.value.labels && !compact && z >= 3) {
    const x0 = -vw.x / vw.z, y0 = -vw.y / vw.z, x1 = (GEO_W - vw.x) / vw.z, y1 = (GEO_H - vw.y) / vw.z;
    for (const iso of ISOS) {
      const m = META[iso]; if (m.p.length < 2) continue;
      const [bx0, by0, bx1, by1] = m.bbox; if (bx1 < x0 || bx0 > x1 || by1 < y0 || by0 > y1) continue;
      m.p.forEach((p, i) => {
        if (!p.n || p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1 || plabels.length > 160) return;
        if ((Math.sqrt(p.a) / 40) * z < 9) return;
        plabels.push(<text key={`p${m.first + i}`} x={p.x} y={p.y} font-size={Math.max(0.3, 7.5 / z)} class="m-plabel">{p.n.length > 9 ? p.n.slice(0, 9) : p.n}</text>);
      });
    }
  }

  return (
    <div class={`map-wrap${compact ? ' compact' : ''}`}>
      <svg ref={svg} viewBox={`0 0 ${GEO_W} ${GEO_H}`} class="map" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} role="img" aria-label="世界地図">
        <rect width={GEO_W} height={GEO_H} fill={SEA} />
        <defs>
          <pattern id="hatch" width="2.2" height="2.2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="2.2" height="2.2" fill="transparent" />
            <line x1="0" y1="0" x2="0" y2="2.2" stroke="rgba(10,14,20,.75)" stroke-width="0.9" />
          </pattern>
          {defs}
        </defs>
        <g ref={g}>
          <path d={GEO_OTHER} fill="#232c36" />
          <g class="m-shapes">{shapes}</g>
          {z >= 1.8 && !compact && <path d={INNER} class="m-inner" fill="none" />}
          <g class="m-over">{overlays}</g>
          <g>{fronts}</g>
          <g class="m-labels">{plabels}{labels}</g>
        </g>
      </svg>
      {!compact && (
        <div class="map-zoom">
          <button aria-label="拡大" onClick={() => zoomAt(GEO_W / 2, GEO_H / 2, 1.6)}>＋</button>
          <button aria-label="縮小" onClick={() => zoomAt(GEO_W / 2, GEO_H / 2, 1 / 1.6)}>－</button>
          <button aria-label="全体を表示" onClick={reset}>全体</button>
        </div>
      )}
      {mode === 'territory' && occupiers.size > 0 && !compact && <div class="map-note">斜線：占領地（占領している国の色）</div>}
    </div>
  );
}
export const focusMap = (id: number) => (WorldMap as unknown as { focus?: (id: number) => void }).focus?.(id);
export { hueColor };
