// 地図の形（Meridian の geo.ts）から、ゲームで使う地理情報を作る（開発時に1回。結果は src/data/gen/geo_meta.json）。
// ・国の面積（推定）・重心・海岸の有無・隣国
// ・国を抽象的な「地域（州）」に分ける（実在の行政区画（日本なら都道府県）。資料の無い小国は格子点の k-means とボロノイ図）
// ・地域どうしの隣接（同じ国の中と、国境をはさむもの）
// 使い方：node scripts/build_admin.mjs（初回・資料の更新時）→ node scripts/build_geo.mjs
import fs from 'node:fs';
import { Delaunay } from 'd3-delaunay';

const src = fs.readFileSync(new URL('../src/data/meridian/geo.ts', import.meta.url), 'utf8');
const GEO = JSON.parse(src.match(/GEO: Record<string, string> = (\{.*?\});\n/s)[1]);
const rowsSrc = fs.readFileSync(new URL('../src/data/meridian/world_rows.ts', import.meta.url), 'utf8');
const ROWS = {};
for (const l of rowsSrc.split('\n')) {
  if (!/^[A-Z]{2}\|/.test(l)) continue;
  const f = l.split('|');
  ROWS[f[0]] = { lat: +f[5], lon: +f[6], pop: +f[11] };
}
const LAT0 = 84, K = 1000 / 360;
const toLat = (y) => LAT0 - y / K;

function parse(d) {
  const rings = [];
  const re = /M([-\d.]+) ([-\d.]+)l([^z]*)z/g;
  let m;
  while ((m = re.exec(d))) {
    let x = +m[1], y = +m[2];
    const r = [[x, y]];
    const nums = m[3].match(/-?[\d.]+/g) ?? [];
    for (let i = 0; i + 1 < nums.length; i += 2) { x += +nums[i]; y += +nums[i + 1]; r.push([x, y]); }
    rings.push(r);
  }
  return rings;
}
function ringArea(r) { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return Math.abs(a / 2); }
function inRing(px, py, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function inside(px, py, rings) { let c = false; for (const r of rings) if (inRing(px, py, r)) c = !c; return c; }

const C = {};
for (const iso of Object.keys(ROWS)) if (!(iso in GEO)) GEO[iso] = '';
for (const [iso, d0] of Object.entries(GEO)) {
  let d = d0;
  if (!d) { const r = ROWS[iso]; const x = (r.lon + 180) * K, y = (LAT0 - r.lat) * K; d = `M${x - 0.3} ${y - 0.3}l0.6 0 0 0.6-0.6 0z`; }
  const rings = parse(d);
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const r of rings) for (const [x, y] of r) { if (x < 0 || x > 1000) continue; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  // 面積（km²の推定）：地図の1単位 = 0.36度
  let km2 = 0;
  for (const r of rings) {
    if (Math.min(...r.map((p) => p[0])) >= 1000) continue; // 経度180度をまたぐ形の写し（面積に二重に数えない）
    let cy = 0; for (const p of r) cy += p[1]; cy /= r.length;
    km2 += ringArea(r) * (0.36 * 111.32) ** 2 * Math.cos((toLat(cy) * Math.PI) / 180);
  }
  C[iso] = { rings, bbox: [x0, y0, x1, y1], km2 };
}

// 格子点
function samples(c) {
  const [x0, y0, x1, y1] = c.bbox;
  const span = Math.max(x1 - x0, y1 - y0);
  const step = Math.max(0.25, Math.min(1.2, span / 60));
  const pts = [];
  let km2 = 0;
  for (let y = y0 + step / 2; y < y1; y += step) for (let x = x0 + step / 2; x < x1; x += step) if (x >= 0 && x < 1000 && inside(x, y, c.rings)) { pts.push([x, y]); km2 += step * step * (0.36 * 111.32) ** 2 * Math.cos((toLat(y) * Math.PI) / 180); }
  if (pts.length >= 4) c.km2 = km2;
  if (pts.length < 4) { for (const r of c.rings) for (const p of r) pts.push(p); }
  return pts;
}
// v2：面積に応じて細かく分ける（(面積/4000km²)^0.55。ロシア・米国・中国は約50、日本は約12、小国は1）
function kOf(km2) { return Math.min(60, Math.max(1, Math.round(Math.pow(km2 / 4000, 0.55)))); }
function kmeans(pts, k) {
  // 決まった初期値：最も遠い点を順に選ぶ
  const cs = [pts[Math.floor(pts.length / 2)].slice()];
  while (cs.length < k) {
    let best = -1, bd = -1;
    for (let i = 0; i < pts.length; i++) {
      let d = 1e18; for (const c of cs) d = Math.min(d, (pts[i][0] - c[0]) ** 2 + (pts[i][1] - c[1]) ** 2);
      if (d > bd) { bd = d; best = i; }
    }
    cs.push(pts[best].slice());
  }
  const as = new Array(pts.length).fill(0);
  for (let it = 0; it < 30; it++) {
    for (let i = 0; i < pts.length; i++) {
      let b = 0, bd = 1e18;
      for (let j = 0; j < k; j++) { const d = (pts[i][0] - cs[j][0]) ** 2 + (pts[i][1] - cs[j][1]) ** 2; if (d < bd) { bd = d; b = j; } }
      as[i] = b;
    }
    const sx = new Array(k).fill(0), sy = new Array(k).fill(0), n = new Array(k).fill(0);
    for (let i = 0; i < pts.length; i++) { sx[as[i]] += pts[i][0]; sy[as[i]] += pts[i][1]; n[as[i]]++; }
    for (let j = 0; j < k; j++) if (n[j]) cs[j] = [sx[j] / n[j], sy[j] / n[j]];
  }
  const n = new Array(k).fill(0); for (const a of as) n[a]++;
  return { cs, as, n };
}
const r1 = (v) => Math.round(v * 10) / 10;
function polyPath(poly) {
  if (!poly) return '';
  return 'M' + poly.slice(0, -1).map(([x, y]) => `${r1(x)} ${r1(y)}`).join('L') + 'Z';
}

// ---- 実在の行政区画（build_admin.mjs が .cache/ に作る） ----
const TOPO = JSON.parse(fs.readFileSync(new URL('../.cache/admin1.topo.json', import.meta.url), 'utf8'));
const { places: PLACES, caps: CAPS } = JSON.parse(fs.readFileSync(new URL('../.cache/places.json', import.meta.url), 'utf8'));
const proj = ([lon, lat]) => [(lon + 180) * K, (LAT0 - lat) * K];
const ARCS = TOPO.arcs.map((a) => a.map(proj));
const arcPts = (i) => (i >= 0 ? ARCS[i] : ARCS[~i].slice().reverse());
const ringOf = (ids) => { const r = []; for (const i of ids) { const p = arcPts(i); r.push(...(r.length ? p.slice(1) : p)); } return r; };
const arcLen = (a) => { let s = 0; for (let i = 1; i < a.length; i++) s += Math.hypot(a[i][0] - a[i - 1][0], a[i][1] - a[i - 1][1]); return s; };
const unitKm2 = (r) => { let cy = 0; for (const p of r) cy += p[1]; cy /= r.length; return ringArea(r) * (0.36 * 111.32) ** 2 * Math.cos((toLat(cy) * Math.PI) / 180); };
function ringPath(r) {
  let s = '', lx = NaN, ly = NaN, n = 0;
  for (const [x, y] of r) { const a = r1(x), b = r1(y); if (a === lx && b === ly) continue; s += (n ? 'L' : 'M') + `${a} ${b}`; lx = a; ly = b; n++; }
  return n >= 3 ? s + 'Z' : '';
}
function linePath(a) {
  let s = '', lx = NaN, ly = NaN, n = 0;
  for (const [x, y] of a) { const u = r1(x), v = r1(y); if (u === lx && v === ly) continue; s += (n ? 'L' : 'M') + `${u} ${v}`; lx = u; ly = v; n++; }
  return n >= 2 ? s : '';
}
const GEOMS = Object.values(TOPO.objects)[0].geometries.filter((g) => g.arcs).map((g, gi) => {
  const polys = (g.type === 'Polygon' ? [g.arcs] : g.arcs).map((p) => p.map(ringOf));
  let km2 = 0, big = null, bigA = -1; const bb = [1e9, 1e9, -1e9, -1e9];
  for (const p of polys) {
    const a = unitKm2(p[0]) - p.slice(1).reduce((s, r) => s + unitKm2(r), 0); km2 += Math.max(0, a);
    if (a > bigA) { bigA = a; big = p; }
    for (const [x, y] of p[0]) { bb[0] = Math.min(bb[0], x); bb[1] = Math.min(bb[1], y); bb[2] = Math.max(bb[2], x); bb[3] = Math.max(bb[3], y); }
  }
  // 代表点：最大の部分の重心（外れたら内側の点で最も近いもの）
  let cx = 0, cy = 0, A = 0; const r0 = big[0];
  for (let i = 0, j = r0.length - 1; i < r0.length; j = i++) { const f = r0[j][0] * r0[i][1] - r0[i][0] * r0[j][1]; A += f; cx += (r0[j][0] + r0[i][0]) * f; cy += (r0[j][1] + r0[i][1]) * f; }
  if (Math.abs(A) > 1e-9) { cx /= 3 * A; cy /= 3 * A; } else { cx = r0[0][0]; cy = r0[0][1]; }
  if (!inside(cx, cy, big)) {
    let bx = r0[0][0], by = r0[0][1], bd = 1e18;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of r0) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const st = Math.max((x1 - x0) / 40, (y1 - y0) / 40, 0.02);
    for (let y = y0 + st / 2; y < y1; y += st) for (let x = x0 + st / 2; x < x1; x += st) if (inside(x, y, big)) { const d = (x - cx) ** 2 + (y - cy) ** 2; if (d < bd) { bd = d; bx = x; by = y; } }
    cx = bx; cy = by;
  }
  const cell = polys.map((p) => p.map(ringPath).join('')).join('');
  return { gi, key: g.properties.key, iso: g.properties.iso, name: g.properties.name, en: g.properties.en, polys, km2, bb, x: cx, y: cy, cell, arcs: (g.type === 'Polygon' ? [g.arcs] : g.arcs).flat(2), city: 0, coast: 0, prov: -1 };
});
// 都市の人口（その区画の人口の目安）
for (const [lon, lat, pop] of PLACES) {
  const [x, y] = proj([lon, lat]);
  for (const g of GEOMS) {
    if (x < g.bb[0] || x > g.bb[2] || y < g.bb[1] || y > g.bb[3]) continue;
    if (g.polys.some((p) => inside(x, y, p))) { g.city += pop; break; }
  }
}
// 境界の共有：2つの区画が使う弧は隣接、1つだけが使う弧は海岸
const arcUse = new Map();
for (const g of GEOMS) for (const i of g.arcs) { const k = i >= 0 ? i : ~i; (arcUse.get(k) ?? arcUse.set(k, []).get(k)).push(g); }
for (const [k, us] of arcUse) if (us.length === 1) us[0].coast += arcLen(ARCS[k]);
const byIso = {}; for (const g of GEOMS) (byIso[g.iso] ??= []).push(g);
for (const a of Object.values(byIso)) a.sort((x, y) => (x.key < y.key ? -1 : 1));

const out = { countries: {}, provAdj: [] };
const provs = []; // {iso, x, y}
const neMode = {};
for (const [iso, c] of Object.entries(C)) {
  const G = byIso[iso] ?? [];
  const row = ROWS[iso];
  const cap = CAPS[iso] ?? (row ? [row.lon, row.lat] : null);
  const capX = cap ? ((cap[0] + 180) * K + 1000) % 1000 : c.bbox[0];
  const capY = cap ? (LAT0 - cap[1]) * K : c.bbox[1];
  const pts = samples(c);
  let cx = 0, cy = 0; for (const p of pts) { cx += p[0]; cy += p[1]; } cx /= pts.length; cy /= pts.length;
  const base = provs.length;
  let P; let capI = 0; let il = '';
  if (G.length >= 2 && c.km2 >= 5000 && c.km2 / G.length >= 700) {
    // 実在の行政区画
    neMode[iso] = true;
    const tot = G.reduce((s, g) => s + g.km2, 0) || 1, city = G.reduce((s, g) => s + g.city, 0);
    const wts = G.map((g) => g.city + 0.3 * city * (g.km2 / tot) + 1e-6 + (city ? 0 : g.km2));
    const wt = wts.reduce((a, b) => a + b, 0);
    capI = G.findIndex((g) => g.polys.some((p) => inside(capX, capY, p)));
    if (capI < 0) { let bd = 1e18; G.forEach((g, i) => { const d = (g.x - capX) ** 2 + (g.y - capY) ** 2; if (d < bd) { bd = d; capI = i; } }); }
    G.forEach((g, i) => { g.prov = base + i; });
    // 同じ日本語名が2つ以上ある国（資料の古い名前など）は、現地名を添えて区別する
    const cnt = {}; for (const g of G) cnt[g.name] = (cnt[g.name] ?? 0) + 1;
    for (const g of G) if (cnt[g.name] > 1 && g.en) g.name = `${g.name}（${g.en}）`;
    P = G.map((g, i) => ({ x: r1(g.x), y: r1(g.y), s: Math.round((wts[i] / wt) * 10000) / 10000, cell: g.cell, c: g.coast > 0.6 ? 1 : 0, n: g.name, a: Math.round(g.km2) }));
    const segs = [];
    for (const [k, us] of arcUse) if (us.length === 2 && us[0].iso === iso && us[1].iso === iso) segs.push(linePath(ARCS[k]));
    il = segs.join('');
  } else {
    // 区画の資料が無い・小さい国：従来の方法（格子点を k-means で分ける）
    const k = c.km2 < 5000 ? 1 : Math.min(kOf(c.km2), Math.max(1, G.length), Math.max(1, Math.floor(pts.length / 6)));
    const { cs, n } = kmeans(pts, k);
    let cd = 1e18;
    cs.forEach((p, i) => { const d = (p[0] - capX) ** 2 + (p[1] - capY) ** 2; if (d < cd) { cd = d; capI = i; } });
    const tot = n.reduce((a, b) => a + b, 0);
    let shares = n.map((v) => v / tot);
    if (k > 1) { shares = shares.map((s, i) => (i === capI ? s + 0.35 : s * 0.65)); const t = shares.reduce((a, b) => a + b, 0); shares = shares.map((s) => s / t); }
    let cells = [];
    if (k > 1) {
      const [x0, y0, x1, y1] = c.bbox;
      const v = Delaunay.from(cs).voronoi([x0 - 2, y0 - 2, x1 + 2, y1 + 2]);
      cells = cs.map((_, i) => polyPath(v.cellPolygon(i)));
      const dl = Delaunay.from(cs);
      for (let i = 0; i < k; i++) for (const j of dl.neighbors(i)) if (i < j) out.provAdj.push([base + i, base + j]);
    }
    P = cs.map((p, i) => ({ x: r1(p[0]), y: r1(p[1]), s: Math.round(shares[i] * 10000) / 10000, cell: cells[i] ?? '', c: 0, n: '', a: Math.round((c.km2 * n[i]) / tot) }));
  }
  out.countries[iso] = { km2: Math.round(c.km2), cx: r1(cx), cy: r1(cy), bbox: c.bbox.map(r1), cap: capI, p: P, first: base, il };
  P.forEach((p, i) => provs.push({ iso, i, x: p.x, y: p.y }));
}
// 実在の区画どうしの隣接（国の中と国境をはさむもの）
const neAdj = new Set();
for (const [, us] of arcUse) {
  if (us.length !== 2) continue;
  const [g, h] = us; if (g.prov < 0 || h.prov < 0 || g.prov === h.prov) continue;
  const a = Math.min(g.prov, h.prov), b = Math.max(g.prov, h.prov); neAdj.add(`${a},${b}`);
}
// 国境の頂点を国の地域に割り当てて、国の隣接と海岸を調べる（実在の区画の隣接が無い国の組だけ、ここで地域の隣接を補う）
const verts = []; // [x, y, iso, provGlobal]
for (const [iso, c] of Object.entries(C)) {
  const meta = out.countries[iso];
  for (const r of c.rings) for (const [x, y] of r) {
    let b = 0, bd = 1e18;
    meta.p.forEach((p, i) => { const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < bd) { bd = d; b = i; } });
    verts.push([x, y, iso, meta.first + b]);
  }
}
const CELL = 2;
const grid = new Map();
for (const v of verts) { const k = `${Math.floor(v[0] / CELL)},${Math.floor(v[1] / CELL)}`; (grid.get(k) ?? grid.set(k, []).get(k)).push(v); }
const TH = 1.0; // 国境とみなす距離（地図の単位）
const nb = {}; const coastN = {}; const totN = {}; const vAdj = new Map(); const provCoast = {};
for (const v of verts) {
  const gx = Math.floor(v[0] / CELL), gy = Math.floor(v[1] / CELL);
  let wet = true;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    for (const w of grid.get(`${gx + dx},${gy + dy}`) ?? []) {
      if (w[2] === v[2]) continue;
      const dd = (w[0] - v[0]) ** 2 + (w[1] - v[1]) ** 2;
      if (dd > TH * TH) continue;
      if (dd < 0.35 * 0.35) wet = false;
      (nb[v[2]] ??= new Set()).add(w[2]);
      const a = Math.min(v[3], w[3]), b = Math.max(v[3], w[3]);
      const pair = v[2] < w[2] ? `${v[2]}|${w[2]}` : `${w[2]}|${v[2]}`;
      (vAdj.get(pair) ?? vAdj.set(pair, new Set()).get(pair)).add(`${a},${b}`);
    }
  }
  totN[v[2]] = (totN[v[2]] ?? 0) + 1;
  if (wet) { coastN[v[2]] = (coastN[v[2]] ?? 0) + 1; provCoast[v[3]] = (provCoast[v[3]] ?? 0) + 1; }
}
const isoOf = provs.map((p) => p.iso);
const pairHas = new Set();
for (const k of neAdj) { const [a, b] = k.split(',').map(Number); if (isoOf[a] !== isoOf[b]) pairHas.add(isoOf[a] < isoOf[b] ? `${isoOf[a]}|${isoOf[b]}` : `${isoOf[b]}|${isoOf[a]}`); }
const pAdj = new Set(neAdj);
for (const [pair, set] of vAdj) { const [a, b] = pair.split('|'); if (!nb[a]?.has(b)) continue; if (!pairHas.has(pair)) for (const k of set) pAdj.add(k); }
// 国境の頂点からは隣国と判定されなかったが、実在の区画が接している組は隣国に足す
for (const pair of pairHas) { const [a, b] = pair.split('|'); (nb[a] ??= new Set()).add(b); (nb[b] ??= new Set()).add(a); }
for (const k of pAdj) out.provAdj.push(k.split(',').map(Number));
for (const [iso, m] of Object.entries(out.countries)) {
  m.nb = [...(nb[iso] ?? [])].sort();
  m.coast = Math.round(((coastN[iso] ?? 0) / (totN[iso] || 1)) * 100) / 100;
  if (!neMode[iso]) m.p.forEach((p, i) => { p.c = (provCoast[m.first + i] ?? 0) > 2 ? 1 : 0; });
}
// 形（地図の描画だけで使う）は別のファイルに分ける（エンジンの Web Worker に入れない）
const shapes = {};
for (const [iso, m] of Object.entries(out.countries)) { shapes[iso] = { cells: m.p.map((p) => p.cell), il: m.il }; for (const p of m.p) delete p.cell; delete m.il; }
fs.writeFileSync(new URL('../src/data/gen/geo_meta.json', import.meta.url), JSON.stringify(out));
fs.writeFileSync(new URL('../src/data/gen/geo_shapes.json', import.meta.url), JSON.stringify(shapes));
console.log('countries', Object.keys(out.countries).length, 'provinces', provs.length, 'adj', out.provAdj.length, 'real', Object.keys(neMode).length);
for (const iso of ['US', 'RU', 'UA', 'CN', 'IN', 'JP', 'DE', 'FR', 'KR', 'TW', 'IL', 'BO']) { const m = out.countries[iso]; console.log(iso, m.km2, m.p.length, m.p[m.cap].n, m.nb.join(','), m.coast); }
