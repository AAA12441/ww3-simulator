// 歴史の記録：毎月の世界の指標、国ごとの直近60か月と毎年の指標、毎年の世界の状態（任意の年代を見られるように）。
import type { World } from './types';
import { activeWars } from './war';
import { alive, rleEncode } from './util';
import { leaderOf } from './politics';
import { yearOf } from './calendar';

export const C_METRICS = ['gdp', 'pop', 'pw', 'pl', 'ps', 'pa', 'stab', 'appr', 'weary', 'milex', 'debt', 'infl', 'g', 'tech', 'ind', 'mbud', 'infl'] as const;
function metrics(w: World, id: number): Record<string, number> {
  const c = w.c[id];
  return { gdp: c.gdp, pop: c.pop, pw: c.pw.t, pl: c.pw.l, ps: c.pw.s, pa: c.pw.a, stab: c.stab, appr: c.appr, weary: c.weary, milex: c.milex, debt: c.debt, infl: c.infl, g: c.g, tech: c.tech, ind: c.ind, mbud: (c.gdp * c.milex) / 100, dip: 0 };
}
const r3 = (v: number) => (Math.abs(v) >= 100 ? Math.round(v) : Math.round(v * 100) / 100);

export function recordSeries(w: World) {
  const s = w.ser;
  s.m.push(w.day);
  const g = w.g;
  const gm: Record<string, number> = { tension: g.tension, oil: g.oil, food: g.food, trade: g.trade, wg: g.wg, winfl: g.winfl, wars: activeWars(w).filter((x) => x.type !== 'civil').length, civil: activeWars(w).filter((x) => x.type === 'civil' || x.type === 'independence').length, states: alive(w).filter((c) => c.kind === 'state').length, wgdp: alive(w).reduce((t, c) => t + c.gdp, 0) };
  for (const [k, v] of Object.entries(gm)) (s.g[k] ??= []).push(r3(v));
  s.cmd.push(w.day);
  const drop = s.cmd.length > 60;
  if (drop) s.cmd.shift();
  for (const c of w.c) {
    if (!c.alive && !s.cm[c.id]) continue;
    const m = metrics(w, c.id);
    const rec = (s.cm[c.id] ??= {});
    const n = s.cmd.length;
    for (const [k, v] of Object.entries(m)) {
      const a = (rec[k] ??= []);
      while (a.length < n - 1) a.push(NaN);
      a.push(c.alive ? r3(v) : NaN);
      while (a.length > n) a.shift();
    }
  }
}
export function recordYear(w: World) {
  const s = w.ser;
  s.yd.push(yearOf(w.day));
  const n = s.yd.length;
  for (const c of w.c) {
    if (!c.alive && !s.cy[c.id]) continue;
    const m = metrics(w, c.id);
    const rec = (s.cy[c.id] ??= {});
    for (const [k, v] of Object.entries(m)) {
      const a = (rec[k] ??= []);
      while (a.length < n - 1) a.push(NaN);
      a.push(c.alive ? r3(v) : NaN);
    }
  }
}
export function snapshotYear(w: World) {
  w.snaps.push({
    y: yearOf(w.day), ow: rleEncode(w.prov.map((p) => (p.occ >= 0 ? -2 - p.occ : p.owner))),
    c: w.c.map((c) => ({ id: c.id, gdp: Math.round(c.gdp), pop: Math.round(c.pop * 10) / 10, pw: Math.round(c.pw.t), reg: c.regime, ld: leaderOf(w, c)?.name ?? '', alive: c.alive, stab: Math.round(c.stab), weary: Math.round(c.weary) })),
    wars: activeWars(w).map((x) => x.id), orgs: w.orgs.filter((o) => o.dissolved < 0).map((o) => ({ id: o.id, m: o.members.length })), tension: Math.round(w.g.tension), g: { ...w.g, tensionParts: {} }, states: alive(w).filter((c) => c.kind === 'state').length,
  });
}
