import type { World, Country, News } from './types';
import { Rng } from './rng';

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** なめらかに上限へ近づける（x が大きくても lim を超えない） */
export const soft = (x: number, lim: number) => lim * Math.tanh(x / lim);
export const sig = (x: number) => 1 / (1 + Math.exp(-x));

export const CAP = 320; // 関係の行列の大きさ（国の数の上限。新しい国が生まれても足りるように余裕を持つ）
export const rel = (w: World, a: number, b: number) => w.rel[a * w.cap + b];
export function setRel(w: World, a: number, b: number, v: number) { const x = clamp(v, -100, 100); w.rel[a * w.cap + b] = x; w.rel[b * w.cap + a] = x; }
export function addRel(w: World, a: number, b: number, d: number) { if (a !== b) setRel(w, a, b, rel(w, a, b) + d); }
export const ten = (w: World, a: number, b: number) => w.ten[a * w.cap + b];
export function setTen(w: World, a: number, b: number, v: number) { const x = clamp(v, 0, 100); w.ten[a * w.cap + b] = x; w.ten[b * w.cap + a] = x; }
export function addTen(w: World, a: number, b: number, d: number) { if (a !== b) setTen(w, a, b, ten(w, a, b) + d); }
export const hb = (w: World, a: number, b: number) => w.hb[a * w.cap + b];

const RNG_CACHE = new WeakMap<World, Map<string, Rng>>();
/** サブシステムごとの乱数（状態は w.rs に保存） */
export function rng(w: World, key: string): Rng {
  let m = RNG_CACHE.get(w);
  if (!m) { m = new Map(); RNG_CACHE.set(w, m); }
  let r = m.get(key);
  if (!r) {
    r = new Rng(w.rs[key] ?? (w.seed ^ hashStr(key)));
    const orig = r.next.bind(r);
    r.next = () => { const v = orig(); w.rs[key] = r!.s; return v; };
    m.set(key, r);
  }
  return r;
}
function hashStr(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
/** セーブを読み込んだ後などに乱数のキャッシュを捨てる */
export function resetRng(w: World) { RNG_CACHE.delete(w); }

export const alive = (w: World) => w.c.filter((c) => c.alive);
export const cname = (w: World, id: number) => (id >= 0 && w.c[id] ? w.c[id].name : '—');
export const gdppc = (c: Country) => (c.pop > 0 ? (c.gdp * 1000) / c.pop : 0); // 米ドル
export function distKm(w: World, a: number, b: number): number {
  const A = w.c[a], B = w.c[b];
  const pa = w.prov.length ? capXY(w, A) : [0, 0], pb = capXY(w, B);
  const dx = Math.abs(pa[0] - pb[0]); const ddx = Math.min(dx, 1000 - dx);
  const lat = (84 - (pa[1] + pb[1]) / 2 * 0.36) * Math.PI / 180;
  return Math.sqrt((ddx * 0.36 * Math.cos(lat)) ** 2 + ((pa[1] - pb[1]) * 0.36) ** 2) * 111.3;
}
import { PROV } from './static';
export function capXY(_w: World, c: Country): [number, number] { const p = PROV[c.capProv]; return p ? [p.x, p.y] : [0, 0]; }

/** 文中の数字の小数点以下を1桁までにする（計算の途中の値がそのまま文章に入らないように） */
export const tidy = (t: string) => t.replace(/(\d+\.\d)\d+/g, '$1');
export function news(w: World, s: number, c: string, t: string, k: number[] = [], war = -1) {
  t = tidy(t);
  const n: News = { d: w.day, s, c, t, k, w: war };
  w.news.push(n);
  w.newsSeq++;
  if (w.news.length > 4000) w.news.splice(0, w.news.length - 3000);
  if (s >= 3) { w.hist.push({ d: w.day, t, k, cat: c }); }
  if (s >= 4) { w.major.push(n); if (w.major.length > 3000) w.major.splice(0, 500); }
  if (s >= 5) w.popups.push(n);
}
export function reason(c: Country, d: number, cat: string, t: string) {
  c.reasons.push({ d, cat, t: tidy(t) });
  if (c.reasons.length > 40) c.reasons.splice(0, c.reasons.length - 30);
}
export const fmtPct = (v: number, d = 1) => `${v >= 0 ? '' : '−'}${Math.abs(v).toFixed(d)}%`;

/** 地域の持ち主の並び（同じ値が続く）を短い文字列にする：「値*回数,値,…」 */
export function rleEncode(a: number[]): string {
  const out: string[] = [];
  for (let i = 0; i < a.length;) { let j = i + 1; while (j < a.length && a[j] === a[i]) j++; out.push(j - i > 1 ? `${a[i]}*${j - i}` : `${a[i]}`); i = j; }
  return out.join(',');
}
export function rleDecode(s: string): number[] {
  const out: number[] = [];
  if (!s) return out;
  for (const t of s.split(',')) { const k = t.indexOf('*'); if (k < 0) out.push(+t); else { const v = +t.slice(0, k), n = +t.slice(k + 1); for (let i = 0; i < n; i++) out.push(v); } }
  return out;
}
