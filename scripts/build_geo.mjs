// 地図の形（Meridian の geo.ts）から、ゲームで使う地理情報を作る（開発時に1回。結果は src/data/gen/geo_meta.json）。
// ・国の面積（推定）・重心・海岸の有無・隣国
// ・国を抽象的な「地域（州）」に分ける（面積に応じて1〜8。格子点を k-means で分け、ボロノイ図で境界を作る）
// ・地域どうしの隣接（同じ国の中と、国境をはさむもの）
// 使い方：node scripts/build_geo.mjs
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
function kOf(km2) {
  if (km2 < 40000) return 1; if (km2 < 160000) return 2; if (km2 < 450000) return 3; if (km2 < 1200000) return 4;
  if (km2 < 3000000) return 5; if (km2 < 6000000) return 6; return 8;
}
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

const out = { countries: {}, provAdj: [] };
const provs = []; // {iso, x, y}
for (const [iso, c] of Object.entries(C)) {
  const pts = samples(c);
  const k = Math.min(kOf(c.km2), Math.max(1, Math.floor(pts.length / 6)));
  const { cs, n } = kmeans(pts, k);
  // 首都に最も近い地域を首都の地域にする（人口の割合を多めにする）
  const row = ROWS[iso];
  const capX = row ? ((row.lon + 180) * K + 1000) % 1000 : cs[0][0];
  const capY = row ? (LAT0 - row.lat) * K : cs[0][1];
  let capI = 0, cd = 1e18;
  cs.forEach((p, i) => { const d = (p[0] - capX) ** 2 + (p[1] - capY) ** 2; if (d < cd) { cd = d; capI = i; } });
  const tot = n.reduce((a, b) => a + b, 0);
  let shares = n.map((v) => v / tot);
  if (k > 1) { shares = shares.map((s, i) => (i === capI ? s + 0.35 : s * 0.65)); const t = shares.reduce((a, b) => a + b, 0); shares = shares.map((s) => s / t); }
  let cells = [];
  if (k > 1) {
    const [x0, y0, x1, y1] = c.bbox;
    const v = Delaunay.from(cs).voronoi([x0 - 2, y0 - 2, x1 + 2, y1 + 2]);
    cells = cs.map((_, i) => polyPath(v.cellPolygon(i)));
  }
  let cx = 0, cy = 0; for (const p of pts) { cx += p[0]; cy += p[1]; } cx /= pts.length; cy /= pts.length;
  const base = provs.length;
  out.countries[iso] = {
    km2: Math.round(c.km2), cx: r1(cx), cy: r1(cy), bbox: c.bbox.map(r1), cap: capI,
    p: cs.map((p, i) => ({ x: r1(p[0]), y: r1(p[1]), s: Math.round(shares[i] * 1000) / 1000, cell: cells[i] ?? '' })),
    first: base,
  };
  cs.forEach((p, i) => provs.push({ iso, i, x: p[0], y: p[1] }));
  if (k > 1) {
    const dl = Delaunay.from(cs);
    for (let i = 0; i < k; i++) for (const j of dl.neighbors(i)) if (i < j) out.provAdj.push([base + i, base + j]);
  }
}

// 国境の頂点を国の地域に割り当てて、国の隣接と海岸を調べる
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
const nb = {}; const coastN = {}; const totN = {}; const pAdj = new Set(); const provCoast = {};
for (const v of verts) {
  const gx = Math.floor(v[0] / CELL), gy = Math.floor(v[1] / CELL);
  let near = false, wet = true;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    for (const w of grid.get(`${gx + dx},${gy + dy}`) ?? []) {
      if (w[2] === v[2]) continue;
      const dd = (w[0] - v[0]) ** 2 + (w[1] - v[1]) ** 2;
      if (dd > TH * TH) continue;
      near = true;
      if (dd < 0.35 * 0.35) wet = false;
      (nb[v[2]] ??= new Set()).add(w[2]);
      const a = Math.min(v[3], w[3]), b = Math.max(v[3], w[3]);
      pAdj.add(`${a},${b}`);
    }
  }
  totN[v[2]] = (totN[v[2]] ?? 0) + 1;
  if (wet) { coastN[v[2]] = (coastN[v[2]] ?? 0) + 1; provCoast[v[3]] = (provCoast[v[3]] ?? 0) + 1; }
}
for (const k of pAdj) out.provAdj.push(k.split(',').map(Number));
for (const [iso, m] of Object.entries(out.countries)) {
  m.nb = [...(nb[iso] ?? [])].sort();
  m.coast = Math.round(((coastN[iso] ?? 0) / (totN[iso] || 1)) * 100) / 100;
  m.p.forEach((p, i) => { p.c = (provCoast[m.first + i] ?? 0) > 2 ? 1 : 0; });
}
fs.writeFileSync(new URL('../src/data/gen/geo_meta.json', import.meta.url), JSON.stringify(out));
console.log('countries', Object.keys(out.countries).length, 'provinces', provs.length, 'adj', out.provAdj.length);
for (const iso of ['US', 'RU', 'UA', 'CN', 'IN', 'JP', 'DE', 'FR', 'KR', 'TW', 'IL', 'BO']) console.log(iso, out.countries[iso].km2, out.countries[iso].p.length, out.countries[iso].nb.join(','), out.countries[iso].coast);
