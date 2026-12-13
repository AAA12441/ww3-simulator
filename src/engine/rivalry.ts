// 対立の再生産：大国間の力の接近（パワー・トランジション）、指導者の性格、外交事件、新しい領有権の主張、
// 対立の自然な解消。初期の対立は時間とともに薄れるので、これが無いと数十年後の世界が不自然に静かになる。
import type { World, Country } from './types';
import { clamp, rel, addRel, addTen, rng, news, reason, alive, CAP } from './util';
import { leaderOf } from './politics';
import { atWar, isGreat, neighborsOf } from './war';
import { disputeOf } from './diplomacy';

function addHb(w: World, a: number, b: number, d: number) {
  if (a === b) return;
  const v = clamp((w.hb[a * CAP + b] ?? 0) + d, -70, 70);
  w.hb[a * CAP + b] = v; w.hb[b * CAP + a] = v;
}

const INCIDENTS = ['国境付近での軍事的な挑発', '外交官の追放', '領空・領海の侵犯', '少数民族の扱いをめぐる非難', 'サイバー攻撃の疑い', '経済的な威圧', 'スパイ事件', '軍事演習をめぐる非難'];

export function rivalryMonth(w: World) {
  const r = rng(w, 'riv');
  const cs = alive(w).filter((c) => c.kind === 'state');
  // 1) 大国間：力が近く、体制が異なるほど対立が深まる。体制が近く協調的な指導者なら和らぐ
  const greats = [...cs].sort((a, b) => b.pw.t - a.pw.t).slice(0, 8);
  for (let i = 0; i < greats.length; i++) for (let j = i + 1; j < greats.length; j++) {
    const A = greats[i], B = greats[j];
    const ratio = A.pw.t / Math.max(1, B.pw.t);
    const close = ratio < 1.8 ? 1 : ratio < 3 ? 0.4 : 0;
    const regimeGap = Math.abs(A.dem - B.dem) / 20;
    const dipl = ((leaderOf(w, A)?.tr?.dip ?? 50) + (leaderOf(w, B)?.tr?.dip ?? 50)) / 100 - 1;
    const d = -close * (0.25 + regimeGap * 0.35) + dipl * 0.3 + (regimeGap < 0.3 ? 0.15 : 0);
    addHb(w, A.id, B.id, d);
  }
  // 2) 指導者の性格：強硬・民族主義的な指導者は近隣との関係を悪くし、協調的な指導者は改善する
  for (const c of cs) {
    const L = leaderOf(w, c);
    if (!L?.tr) continue;
    const hard = (L.tr.hawk + L.tr.nat) / 2 - 50;
    if (Math.abs(hard) < 12) continue;
    const nb = neighborsOf(w, c.id);
    for (const o of nb) if (w.c[o].kind === 'state') addHb(w, c.id, o, -hard * 0.004);
  }
  // 3) 外交事件（まれ）。関係の悪い隣国どうしで起きやすい
  for (const c of cs) {
    if (!r.chance(0.004)) continue;
    const nb = neighborsOf(w, c.id).filter((o) => w.c[o].kind === 'state' && !atWar(w, o));
    if (!nb.length) continue;
    const o = nb.reduce((b, x) => (rel(w, c.id, x) < rel(w, c.id, b) ? x : b), nb[0]);
    const what = r.pick(INCIDENTS);
    const d = 8 + r.int(14);
    addHb(w, c.id, o, -d * 0.6); addRel(w, c.id, o, -d); addTen(w, c.id, o, d * 0.8);
    const big = isGreat(w, c.id) || isGreat(w, o);
    news(w, big ? 3 : 2, '外交', `${c.name}と${w.c[o].name}の外交事件：${what}（ゲーム内の架空の出来事）`, [c.id, o]);
    reason(c, w.day, '外交', `${w.c[o].name}との外交事件（${what}）`);
  }
  // 4) 新しい領有権の主張：民族主義的な指導者・関係の悪い隣国（まれ）
  for (const c of cs) {
    const L = leaderOf(w, c);
    if (!L?.tr || L.tr.nat < 70 || !r.chance(0.003)) continue;
    const nb = neighborsOf(w, c.id).filter((o) => w.c[o].kind === 'state' && rel(w, c.id, o) < -15 && !disputeOf(w, c.id, o));
    if (!nb.length) continue;
    const o = r.pick(nb);
    const s = 25 + r.int(25);
    w.disputes.push({ a: c.id, b: o, s, why: '国境地域の領有権の主張（ゲーム内の架空の出来事）' });
    news(w, 3, '外交', `${c.name}が${w.c[o].name}との国境地域の領有権を主張（ゲーム内の架空の出来事）`, [c.id, o]);
    reason(c, w.day, '外交', `${w.c[o].name}に領有権を主張（民族主義的な指導者）`);
  }
  // 5) 領土問題の自然な解消：関係の良い時期が続くと弱まり、やがて消える
  for (const d of w.disputes) {
    if (atWar(w, d.a) && atWar(w, d.b)) continue;
    const rv = rel(w, d.a, d.b);
    if (rv > 30) d.s -= 0.03 + (rv - 30) * 0.002; // 関係の良い時期が長く続けば、数十年かけて弱まる
    else if (rv < -40) d.s = Math.min(100, d.s + 0.05);
  }
  const gone = w.disputes.filter((d) => d.s < 5);
  for (const d of gone) if (w.c[d.a]?.alive && w.c[d.b]?.alive) news(w, 3, '外交', `${w.c[d.a].name}と${w.c[d.b].name}の領土問題が事実上解決（ゲーム内の架空の出来事）`, [d.a, d.b]);
  w.disputes = w.disputes.filter((d) => d.s >= 5);
  void (null as unknown as Country);
}
