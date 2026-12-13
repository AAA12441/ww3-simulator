// 国家AI：各国が毎月（日をずらして）判断する。利益・能力・リスク・外交状況から点数を計算し、一定の不確実性を加えて選ぶ。
// 判断の理由は国の「判断の記録」に短い文で残す（画面の国家詳細に出る）。
import type { World, Country, Crisis } from './types';
import { links } from './war';
import { STRATS } from './types';
import { T } from './tuning';
import { clamp, rel, ten, addRel, addTen, rng, news, reason, alive, distKm, sig } from './util';
import { atWar, warsOf, declareWar, neighborsOf, hasDefense, isGreat, enemies } from './war';
import { disputeOf, join, leave, newOrg } from './diplomacy';
import { leaderOf } from './politics';
import { PROV, PROV_ADJ } from './static';
import { fmtDate, yearOf } from './calendar';
import { doctrineWeights } from './unify';

const S = (c: Country, k: string) => c.strat[STRATS.indexOf(k as never)];

/** 脅威の評価：敵対的で強く、近い国ほど大きい */
export function threats(w: World, c: Country) {
  const nb = new Set(neighborsOf(w, c.id));
  const out: { id: number; v: number }[] = [];
  for (const o of alive(w)) {
    if (o.id === c.id) continue;
    const r = rel(w, c.id, o.id);
    if (r > -15) continue;
    const near = nb.has(o.id) ? 1 : o.region === c.region ? 0.55 : isGreat(w, o.id) ? 0.4 : 0.1;
    const v = (-r / 100) * Math.sqrt(o.pw.t / (c.pw.t + 1)) * near * (0.4 + ten(w, c.id, o.id) / 100);
    if (v > 0.05) out.push({ id: o.id, v });
  }
  return out.sort((a, b) => b.v - a.v).slice(0, 5);
}

export function aiMonth(w: World, c: Country) {
  if (!c.alive) return;
  const r = rng(w, 'ai');
  const L = leaderOf(w, c);
  const th = threats(w, c);
  const threat = th.reduce((t, x) => t + x.v, 0);
  const war = atWar(w, c.id);
  // 1. 軍事予算
  const target = clamp(0.9 + Math.min(2.5, threat * 1.6) + S(c, 'hegemon') * 2 + S(c, 'defense') * 1.4 + S(c, 'expand') * 1.6 - S(c, 'econ') * 1.2 - S(c, 'neutral') * 0.8
    + w.g.tension / 80 + (war ? 1.5 + c.mobil * 3 : 0) - (c.crisis > 0 ? 1 : 0) - (c.debt > 110 ? 0.6 : 0) + (L?.tr ? (L.tr.hawk - 50) / 40 : 0), T.milexMin, c.kind === 'rebel' ? 30 : T.milexMax * (war ? 2.5 : 1));
  const old = c.milex;
  c.milex = clamp(c.milex + (target - c.milex) * (war ? 0.06 : 0.025), T.milexMin, 30);
  void old;
  if (Math.abs(c.milex - c.mx0) > 0.35) {
    const up = c.milex > c.mx0;
    const why = up ? (war ? '戦争の遂行' : th.length ? `${w.c[th[0].id].name}の脅威（脅威度 ${(th[0].v * 100).toFixed(0)}）と世界緊張の高まり` : '軍の近代化') : (c.crisis > 0 ? '経済危機による歳出の削減' : '緊張の緩和と経済の優先');
    reason(c, w.day, '軍事', `軍事費を${up ? '増額' : '削減'}（対GDP比 ${c.mx0.toFixed(1)}%→${c.milex.toFixed(1)}%）：${why}`);
    if (up && c.milex - c.mx0 > 0.8 && c.gdp > 300) news(w, 3, '軍事', `${c.name}が軍事予算を大幅に増額（対GDP比 ${c.milex.toFixed(1)}%）`, [c.id]);
    c.mx0 = c.milex;
  }
  // 2. 経済政策
  const pol = c.crisis > 0 ? 'austerity' : war ? 'war' : c.dmg > 0.05 ? 'stimulus' : c.g < 0.8 && c.debt < 90 && c.rating > 50 ? 'stimulus' : c.debt > 115 || c.deficit > 8 ? 'austerity' : 'normal';
  if (pol !== c.policy) {
    const why = { austerity: '財政赤字と債務の抑制', war: '戦時経済への移行', stimulus: c.dmg > 0.05 ? '戦後復興・インフラの復旧' : '景気の下支え', normal: '景気・財政が安定' }[pol];
    reason(c, w.day, '経済', `経済政策を「${{ austerity: '緊縮財政', war: '戦時経済', stimulus: '景気刺激', normal: '通常' }[pol]}」に変更：${why}`);
    c.policy = pol as Country['policy'];
  }
  if (c.kind === 'rebel') return;
  // 3. 外交
  diplomacy(w, c, th, L?.tr?.dip ?? 50);
  // 4. 戦争の判断
  if (!w.crises.some((x) => x.a === c.id) && r.chance(0.6)) warDecision(w, c, th);
}

function diplomacy(w: World, c: Country, th: { id: number; v: number }[], dip: number) {
  const r = rng(w, 'ai');
  const threat = th.reduce((t, x) => t + x.v, 0);
  // a. 関係改善の交渉（共通の敵・近い国・貿易）
  if (r.chance(0.35 + dip / 300)) {
    let best = -1, bs = -1e9;
    for (const o of alive(w)) {
      if (o.id === c.id || o.kind !== 'state' || enemies(w, c.id, o.id)) continue;
      const rr = rel(w, c.id, o.id);
      const common = th.some((t) => rel(w, o.id, t.id) < -30) ? 25 : 0;
      const s = (o.region === c.region ? 12 : 0) + common + Math.log10(1 + o.gdp) * 4 + (rr > -20 && rr < 70 ? 10 : -20) + S(c, 'multilat') * 20 + r.next() * 10;
      if (s > bs) { bs = s; best = o.id; }
    }
    if (best >= 0) addRel(w, c.id, best, 1.5 + dip / 30);
  }
  // b. 防衛条約・同盟への加盟
  if (threat > 0.3 && S(c, 'neutral') < 0.3 && S(c, 'isolation') < 0.3) {
    const enemy = th[0].id;
    // 既存の同盟（相互防衛）
    for (const o of w.orgs) {
      if (o.dissolved >= 0 || !o.defense || o.members.includes(c.id)) continue;
      const avg = o.members.reduce((t, m) => t + rel(w, c.id, m), 0) / Math.max(1, o.members.length);
      const hostileToEnemy = o.members.some((m) => rel(w, m, enemy) < -30);
      if (avg > 35 && hostileToEnemy && !atWar(w, c.id) && r.chance(0.04 * threat * (o.cohesion / 60))) { join(w, o, c, `${w.c[enemy].name}の脅威に備えるため`); return; }
    }
    // 二国間の防衛条約
    const partners = alive(w).filter((o) => o.id !== c.id && o.kind === 'state' && rel(w, c.id, o.id) > 55 && rel(w, o.id, enemy) < -20 && !hasDefense(w, c.id, o.id) && o.pw.t > c.pw.t * 0.5);
    if (partners.length && r.chance(0.04 * threat)) {
      const p = partners.sort((a, b) => b.pw.t - a.pw.t)[0];
      const accept = rel(w, p.id, c.id) > 55 && !atWar(w, c.id) && S(p, 'isolation') < 0.3 && S(p, 'neutral') < 0.35;
      if (accept) {
        w.pacts.push({ id: w.nextIds.pact++, a: c.id, b: p.id, kind: 'defense', since: w.day, end: -1 });
        addRel(w, c.id, p.id, 10);
        news(w, c.gdp + p.gdp > 2000 ? 4 : 3, '外交', `${c.name}と${p.name}が相互防衛条約を締結`, [c.id, p.id]);
        reason(c, w.day, '外交', `${p.name}と相互防衛条約を締結：${w.c[enemy].name}の脅威への抑止`);
        return;
      }
    }
    // 新しい同盟の結成（共通の脅威を持つ友好国が3か国以上）
    const group = alive(w).filter((o) => o.id !== c.id && o.kind === 'state' && rel(w, c.id, o.id) > 60 && rel(w, o.id, enemy) < -35);
    if (group.length >= 2 && r.chance(0.008 * threat)) {
      const members = [c.id, ...group.slice(0, 6).map((o) => o.id)];
      const already = w.orgs.some((o) => o.dissolved < 0 && o.defense && members.every((m) => o.members.includes(m)));
      if (!already) {
        const o = newOrg(w, members, `${w.c[enemy].name}に対抗する同盟`, 'alliance', true);
        news(w, 4, '外交', `新たな軍事同盟「${o.name}」が誕生（${members.map((m) => w.c[m].name).join('・')}）`, members);
        reason(c, w.day, '外交', `${o.name}の結成を主導：${w.c[enemy].name}への対抗`);
        return;
      }
    }
  }
  // c. 同盟からの離脱
  for (const id of [...c.orgs]) {
    const o = w.orgs.find((x) => x.id === id);
    if (!o || o.dissolved >= 0 || o.id === 'un' || o.id === 'npt') continue;
    const avg = o.members.filter((m) => m !== c.id).reduce((t, m) => t + rel(w, c.id, m), 0) / Math.max(1, o.members.length - 1);
    const p = (avg < -5 ? 0.04 : 0) + (o.defense && (S(c, 'neutral') > 0.35 || S(c, 'isolation') > 0.35) ? 0.02 : 0);
    if (p > 0 && r.chance(p) && !atWar(w, c.id)) { leave(w, o, c, avg < -5 ? '加盟国との関係の悪化' : '中立・孤立の方針への転換'); return; }
  }
  // d. 制裁：侵略をした国・強く対立する国。国際協調・覇権志向の国ほど使う
  if (c.gdp > 80 && r.chance(0.25)) {
    for (const x of w.wars) {
      if (x.end >= 0 || w.day - x.start > 400 || x.type === 'civil') continue;
      const agg = x.a[0];
      if (agg === c.id || x.a.includes(c.id) || rel(w, c.id, agg) > 0) continue;
      if (w.sanc.some((s) => s.end < 0 && s.by === c.id && s.t === agg)) continue;
      if (r.chance(0.15 * (S(c, 'multilat') + S(c, 'hegemon')) * 3 * (rel(w, c.id, x.b[0]) > 30 ? 1.5 : 0.6))) {
        const sev = rel(w, c.id, agg) < -50 ? 3 : 2;
        w.sanc.push({ by: c.id, t: agg, since: w.day, sev, end: -1, why: `${x.name}での軍事行動` });
        addRel(w, c.id, agg, -10);
        news(w, c.gdp > 1000 ? 4 : 2, '外交', `${c.name}が${w.c[agg].name}に経済制裁（${x.name}）`, [c.id, agg]);
        reason(c, w.day, '外交', `${w.c[agg].name}に経済制裁：${x.name}での侵略への対応`);
        return;
      }
    }
  }
  // e. 制裁の解除
  for (const s of w.sanc) {
    if (s.end >= 0 || s.by !== c.id) continue;
    const age = w.day - s.since, rv = rel(w, c.id, s.t);
    const pl = atWar(w, s.t) ? 0 : age > 365 * 8 ? 0.06 : age > 365 * 2 && rv > -25 ? 0.06 : age > 365 && rv > -55 ? 0.025 : 0;
    if (pl > 0 && r.chance(pl)) {
      s.end = w.day; addRel(w, c.id, s.t, 8);
      news(w, 2, '外交', `${c.name}が${w.c[s.t].name}への制裁を解除`, [c.id, s.t]);
      reason(c, w.day, '外交', `${w.c[s.t].name}への制裁を解除（関係の改善）`);
      return;
    }
  }
  // f. 貿易協定
  if (S(c, 'econ') + S(c, 'multilat') > 0.3 && r.chance(0.04) && w.pacts.filter((p) => p.end < 0 && p.kind === 'trade' && (p.a === c.id || p.b === c.id)).length < 12) {
    const cand = alive(w).filter((o) => o.id !== c.id && o.kind === 'state' && rel(w, c.id, o.id) > 35 && o.gdp > 20 && !w.pacts.some((p) => p.end < 0 && p.kind === 'trade' && ((p.a === c.id && p.b === o.id) || (p.a === o.id && p.b === c.id))));
    if (cand.length) {
      const o = cand.sort((a, b) => b.gdp - a.gdp)[r.int(Math.min(3, cand.length))];
      w.pacts.push({ id: w.nextIds.pact++, a: c.id, b: o.id, kind: 'trade', since: w.day, end: -1 });
      c.open = clamp(c.open * 1.02, 0, 220); o.open = clamp(o.open * 1.02, 0, 220);
      news(w, c.gdp + o.gdp > 3000 ? 3 : 1, '外交', `${c.name}と${o.name}が貿易協定を締結`, [c.id, o.id]);
      reason(c, w.day, '経済', `${o.name}と貿易協定（輸出の拡大）`);
    }
  }
  // g. 緊張の緩和の交渉（防衛重視・協調の国、緊張が高い相手と）
  for (const t of th.slice(0, 1)) {
    if (atWar(w, c.id) || enemies(w, c.id, t.id)) continue;
    if (r.chance(0.08 * (dip / 50) * (S(c, 'multilat') + S(c, 'econ') + S(c, 'neutral')) * 2)) {
      addTen(w, c.id, t.id, -6); addRel(w, c.id, t.id, 4);
      if (ten(w, c.id, t.id) > 40 && (c.gdp + w.c[t.id].gdp > 1000)) news(w, 2, '外交', `${c.name}と${w.c[t.id].name}が緊張緩和に向けた対話`, [c.id, t.id]);
    }
  }
}

/** 開戦の意欲（0〜1）と理由 */
export function warDesire(w: World, c: Country, o: Country): { v: number; why: string; aim: string } {
  const L = leaderOf(w, c);
  const disp = disputeOf(w, c.id, o.id);
  const rr = rel(w, c.id, o.id), tt = ten(w, c.id, o.id);
  const grievance = (disp / 100) * 0.36 + Math.max(0, -rr / 100) * 0.26 + (tt / 100) * 0.14;
  // 相手側の味方（防衛義務・強い友好）の戦力を見込む
  let enemyPw = o.pw.t * (1 - o.weary / 200), deterrence = o.nukes > 0 ? 0.55 : 0;
  const lk = links(w, o.id);
  for (const a of alive(w)) {
    if (a.id === o.id || a.id === c.id || a.kind !== 'state') continue;
    const l = lk.get(a.id) ?? 0;
    if (!l && rel(w, a.id, o.id) < 65) continue;
    const def = l === 2, sec = l === 1;
    const pr = (def ? 0.6 : sec ? 0.4 : 0.25) * (distKm(w, a.id, o.id) < 3000 ? 1 : 0.6) * (rel(w, a.id, c.id) > 40 ? 0.3 : 1);
    enemyPw += a.pw.t * pr;
    if (a.nukes > 0) deterrence = Math.max(deterrence, (def ? 0.4 : sec ? 0.3 : 0.15) * (c.nukes > 0 ? 0.8 : 1));
  }
  const myPw = c.pw.t * (1 - c.weary / 150) * (1 - Math.min(0.6, warsOf(w, c.id).length * 0.3));
  const pr = myPw / Math.max(1, enemyPw);
  const opportunity = sig((pr - 1.4) * 2.2) * 0.32;
  const strategy = (S(c, 'expand') * 0.7 + S(c, 'hegemon') * 0.35 + S(c, 'regional') * 0.2 - S(c, 'neutral') * 0.6 - S(c, 'econ') * 0.25 - S(c, 'multilat') * 0.25 - S(c, 'isolation') * 0.2) * 0.45;
  // 世界統一：武力による統一をめざす国は、はるかに弱い相手ほど攻めたくなる（時間とともに少し強まる）
  const conq = doctrineWeights(w, c).conquest;
  let unity = conq > 0.3 && pr > 2.2 ? conq * 0.04 * Math.min(2.5, 1 + (yearOf(w.day) - 2027) / 120) : 0;
  // 世界の6割以上を治める国家は、加盟を拒み続ける国に統一戦争を考える
  if (w.uni.lead === c.id && w.uni.share >= 0.6 && pr > 2 && rr < 20) unity += 0.25 * (w.uni.share - 0.5);
  const leader = L?.tr ? (L.tr.hawk - 50) / 260 + (L.tr.risk - 50) / 500 : 0;
  const diversion = c.appr < 32 && c.stab > 30 && c.dem < 5 ? 0.05 : 0;
  const costs = 0.08 + deterrence + c.weary / 220 + (c.crisis > 0 ? 0.1 : 0) + (c.regime === 'democracy' ? (o.regime === 'democracy' || o.regime === 'flawed' ? 0.3 : 0.1) : 0) + (c.orgs.includes('un') ? 0.04 : 0)
    + (pr < 0.8 ? 0.15 : 0) + (c.gdp > 3000 && o.gdp > 300 ? 0.08 : 0) /* 大きな経済どうしの相互依存 */ + Math.min(0.15, (c.open / 100) * (rel(w, c.id, o.id) > -30 ? 0.1 : 0));
  const v = grievance + opportunity + strategy + unity + leader + diversion - costs;
  const parts: string[] = [];
  if (disp) parts.push(`領土問題（強さ ${Math.round(disp)}）`);
  if (rr < -40) parts.push(`関係の悪化（${rr.toFixed(0)}）`);
  if (pr > 1.4) parts.push(`軍事力の優位（約${pr.toFixed(1)}倍）`);
  if (diversion) parts.push('国内の不満をそらす思惑');
  if (unity > 0.03) parts.push('世界統一をめざす拡張');
  if (L?.tr && L.tr.hawk > 65) parts.push('強硬派の指導者');
  const aim = disp > 30 ? 'territory' : rr < -70 && pr > 2.5 ? 'regime' : 'punitive';
  return { v, why: parts.join('・') || '安全保障上の対立', aim };
}

function warDecision(w: World, c: Country, th: { id: number; v: number }[]) {
  const r = rng(w, 'ai');
  const nb = neighborsOf(w, c.id);
  const cand = new Set<number>(nb);
  for (const d of w.disputes) { if (d.a === c.id) cand.add(d.b); if (d.b === c.id) cand.add(d.a); }
  for (const t of th) cand.add(t.id);
  let best: { o: number; v: number; why: string; aim: string } | null = null;
  for (const id of cand) {
    const o = w.c[id];
    if (!o?.alive || o.kind !== 'state' || enemies(w, c.id, id)) continue;
    if (w.truces.some((t) => t.until > w.day && ((t.a === c.id && t.b === id) || (t.a === id && t.b === c.id)))) continue;
    if (!nb.includes(id) && !isGreat(w, c.id) && distKm(w, c.id, id) > 1500) continue;
    const d = warDesire(w, c, o);
    const v = d.v + r.norm() * 0.06;
    if (!best || v > best.v) best = { o: id, v, why: d.why, aim: d.aim };
  }
  if (!best || best.v < T.warDesireThreshold) return;
  // 外交危機（最後通牒）。すぐには開戦しない
  const o = w.c[best.o];
  const cr: Crisis = { id: w.nextIds.crisis++, a: c.id, b: best.o, start: w.day, due: w.day + T.crisisDays[0] + r.int(T.crisisDays[1] - T.crisisDays[0]), why: best.why, level: best.v };
  w.crises.push(cr);
  addTen(w, c.id, best.o, 15); addRel(w, c.id, best.o, -8);
  const big = c.gdp + o.gdp > 1500 || c.pw.t + o.pw.t > 4e5;
  news(w, big ? 4 : 3, '外交', `外交危機：${c.name}と${o.name}の対立が激化（${best.why}）`, [c.id, o.id]);
  reason(c, w.day, '外交', `${o.name}に強硬な要求を突きつけた：${best.why}`);
  (cr as unknown as { aim: string }).aim = best.aim;
}

/** 毎日：外交危機の期限が来たら、開戦か緊張緩和かを決める（仲介で収まることもある） */
export function crisisDay(w: World) {
  const r = rng(w, 'ai');
  for (const cr of [...w.crises]) {
    const A = w.c[cr.a], B = w.c[cr.b];
    if (!A.alive || !B.alive || enemies(w, A.id, B.id)) { w.crises = w.crises.filter((x) => x !== cr); continue; }
    // 仲介（国連・中立の大国）：毎日少しずつの確率
    if (r.chance(0.004 * (1 + w.orgs.find((o) => o.id === 'un')!.cohesion / 100))) {
      w.crises = w.crises.filter((x) => x !== cr);
      addTen(w, A.id, B.id, -15);
      news(w, 3, '外交', `${A.name}と${B.name}の危機が外交交渉で沈静化`, [A.id, B.id]);
      reason(A, w.day, '外交', `${B.name}との危機は交渉で沈静化`);
      continue;
    }
    if (w.day < cr.due) continue;
    w.crises = w.crises.filter((x) => x !== cr);
    const d = warDesire(w, A, B);
    if (d.v + r.norm() * 0.05 > T.warDesireThreshold - 0.04) {
      const nb = neighborsOf(w, A.id).includes(B.id);
      const aim = (cr as unknown as { aim?: string }).aim ?? d.aim;
      const provs = aim === 'territory' ? w.prov.map((p, i) => (p.owner === B.id && PROV_ADJ[i].some((q) => w.prov[q].owner === A.id) ? i : -1)).filter((i) => i >= 0) : [];
      const type = nb && d.v < 0.75 && aim === 'territory' ? 'border' : 'interstate';
      declareWar(w, A.id, B.id, type, `${d.why}（${fmtDate(cr.start)}からの危機の末）`, aim, provs.length ? provs : aim === 'territory' ? w.prov.map((p, i) => (p.owner === B.id && PROV[i].coast ? i : -1)).filter((i) => i >= 0).slice(0, 1) : []);
    } else {
      addTen(w, A.id, B.id, -10);
      news(w, 2, '外交', `${A.name}と${B.name}の危機は開戦に至らず緩和`, [A.id, B.id]);
      reason(A, w.day, '外交', `${B.name}への開戦は見送り（予想される損失・国際社会の反応）`);
    }
  }
}
export { STRATS };
