// 1日の進行。処理の周期は機能ごとに分ける（戦闘・危機：毎日、外交：毎週を7日に分散、経済・軍事・政治：毎月、国家AI：各国を月の中で日をずらして）。
// 高速進行でも1日ずつ必ず計算する（重要な出来事の計算を省かない）。
import type { World } from './types';
import { dateOf } from './calendar';
import { crisisDay, aiMonth } from './ai';
import { warDay, warMonth, activeWars, checkGone } from './war';
import { rel } from './util';
import { rivalryMonth } from './rivalry';
import { diplomacyWeek, updateTension, orgsMonth, nuclearMonth } from './diplomacy';
import { unifyMonth } from './unify';
import { globalMonth, econMonth } from './econ';
import { militaryMonth } from './military';
import { politicsMonth, election } from './politics';
import { recordSeries, recordYear, snapshotYear } from './history';
import { invalidateRelCtx } from './init';

export function step(w: World) {
  w.day++;
  const d = dateOf(w.day);
  invalidateRelCtx();
  // 毎日
  crisisDay(w);
  for (const x of activeWars(w)) if (x.talks.st !== 'ceasefire') warDay(w, x);
  for (const c of w.c) if (c.alive && c.elected && c.nextElec >= 0 && c.nextElec <= w.day) election(w, c);
  // 国家AI：国ごとに月の中の日をずらす（負荷の分散）
  const slot = w.day % 28;
  for (const c of w.c) if (c.alive && c.id % 28 === slot) aiMonth(w, c);
  // 毎週
  if (w.day % 7 === 0) { diplomacyWeek(w); updateTension(w); }
  // 毎月（1日）
  if (d.d === 1) {
    globalMonth(w);
    for (const c of w.c) {
      if (!c.alive) continue;
      econMonth(w, c);
      militaryMonth(w, c);
      politicsMonth(w, c);
      nuclearMonth(w, c);
      c.weary = Math.max(0, c.weary - (activeWars(w).some((x) => x.a.includes(c.id) || x.b.includes(c.id)) ? 0 : 1.6));
    }
    for (const x of activeWars(w)) warMonth(w, x);
    orgsMonth(w);
    rivalryMonth(w);
    w.truces = w.truces.filter((t) => t.until > w.day);
    // 関係が悪化した貿易協定は停止。終わった条約・制裁は10年で記録から外す（保存データの肥大化を防ぐ）
    for (const p of w.pacts) if (p.end < 0 && p.kind === 'trade' && rel(w, p.a, p.b) < -15) p.end = w.day;
    if (d.m === 1) {
      w.pacts = w.pacts.filter((p) => p.end < 0 || w.day - p.end < 3650);
      w.sanc = w.sanc.filter((s) => s.end < 0 || w.day - s.end < 3650);
    }
    checkGone(w);
    unifyMonth(w);
    recordSeries(w);
    if (d.m === 1) { recordYear(w); snapshotYear(w); }
  }
}
/** n 日進める。重要な出来事（ポップアップの対象）が起きたら止まる設定もできる */
export function run(w: World, days: number, stopOnMajor = false) {
  for (let i = 0; i < days; i++) {
    step(w);
    if (stopOnMajor && w.popups.length) return i + 1;
  }
  return days;
}
