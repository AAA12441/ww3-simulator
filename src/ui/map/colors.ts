// 地図の色分け
import type { CRow } from '../../engine/view';

export const MODES: { k: string; name: string; legend: string }[] = [
  { k: 'territory', name: '領土', legend: '国ごとの色。斜線は占領地' },
  { k: 'war', name: '戦争', legend: '赤：交戦中の国、橙：内戦中、黄：外交危機' },
  { k: 'alliance', name: '同盟', legend: '加盟している最大の防衛同盟の色' },
  { k: 'diplomacy', name: '外交', legend: '選んだ国との関係（青：友好、赤：対立）' },
  { k: 'military', name: '軍事力', legend: '総合軍事力の指数（明るいほど強い）' },
  { k: 'gdp', name: 'GDP', legend: 'GDPの規模（明るいほど大きい）' },
  { k: 'pop', name: '人口', legend: '人口の規模' },
  { k: 'resources', name: '資源', legend: '原油の生産の重み（明るいほど多い）' },
  { k: 'regime', name: '政治体制', legend: '民主主義から権威主義まで' },
  { k: 'tension', name: '緊張', legend: '他国との最も高い緊張の平均' },
  { k: 'growth', name: '成長率', legend: '経済成長率（青：プラス、赤：マイナス）' },
  { k: 'damage', name: '戦争被害', legend: '国土の損害と占領' },
];

const SEA = '#0e1822';
export const LAND0 = '#2a3440';
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function hueColor(c: CRow) {
  if (c.fc?.length) return c.fc[0];
  const h = hash(c.iso);
  const hue = h % 360, sat = 22 + ((h >> 9) % 18), lit = 34 + ((h >> 15) % 14);
  return `hsl(${hue} ${sat}% ${lit}%)`;
}
/** 0〜1 の連続値：暗い青灰色 → 真鍮色 */
export function seq(t: number) {
  const x = Math.max(0, Math.min(1, t));
  const a = [38, 50, 64], b = [201, 162, 39];
  const m = (i: number) => Math.round(a[i] + (b[i] - a[i]) * Math.pow(x, 0.85));
  return `rgb(${m(0)},${m(1)},${m(2)})`;
}
/** -1〜1 の発散：赤 ← 灰 → 青 */
export function div(t: number) {
  const x = Math.max(-1, Math.min(1, t));
  const mid = [58, 66, 76], pos = [79, 143, 174], neg = [194, 69, 59];
  const e = x >= 0 ? pos : neg; const k = Math.abs(x);
  const m = (i: number) => Math.round(mid[i] + (e[i] - mid[i]) * k);
  return `rgb(${m(0)},${m(1)},${m(2)})`;
}
const BLOC: Record<string, string> = { nato: '#4f7fae', csto: '#a54a43', '': LAND0 };
const REGIME: Record<string, string> = { democracy: '#4f8fae', flawed: '#6c9aa6', hybrid: '#8f8a6a', oneparty: '#a5603f', monarchy: '#8d5a7a', military: '#7d6a45', theocracy: '#6f5a8f' };

export function colorFor(mode: string, c: CRow | undefined, ctx: { rel: number[] | null; sel: number; crisis: Set<number>; max: Record<string, number> }): string {
  if (!c || !c.alive) return LAND0;
  switch (mode) {
    case 'territory': return hueColor(c);
    case 'war': return c.war === 1 ? '#b8443a' : c.war === 2 ? '#c27a3a' : ctx.crisis.has(c.id) ? '#b59a3a' : LAND0;
    case 'alliance': return BLOC[c.bloc] ?? `hsl(${hash(c.bloc) % 360} 35% 42%)`;
    case 'diplomacy': return c.id === ctx.sel ? '#c9a227' : ctx.rel ? div((ctx.rel[c.id] ?? 0) / 70) : LAND0;
    case 'military': return seq(Math.log10(1 + c.pw) / Math.log10(1 + ctx.max.pw));
    case 'gdp': return seq(Math.log10(1 + c.gdp) / Math.log10(1 + ctx.max.gdp));
    case 'pop': return seq(Math.log10(1 + c.pop) / Math.log10(1 + ctx.max.pop));
    case 'resources': return seq(c.oil / Math.max(0.01, ctx.max.oil));
    case 'regime': return REGIME[c.regime] ?? LAND0;
    case 'tension': return seq(c.ten / 80);
    case 'growth': return div(c.g / 6);
    case 'damage': return c.dmg + c.occ > 0.005 ? div(-Math.min(1, c.dmg * 3 + c.occ * 1.5)) : LAND0;
  }
  return LAND0;
}
export { SEA };
