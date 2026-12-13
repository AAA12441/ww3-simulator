// 外交：関係値の変化・緊張・世界緊張度・国際組織（加盟・脱退・分裂・解散・新しい同盟）・制裁・条約・軍縮・核拡散・国家統合。
import type { World, Country, Org } from './types';
import { clamp, rel, setRel, addRel, ten, setTen, addTen, rng, news, reason, alive, hb, CAP } from './util';
import { baseRelation } from './init';
import { atWar, activeWars, isGreat, kill } from './war';
import { leaderOf } from './politics';
import { T } from './tuning';
import { yearOf } from './calendar';

/** 毎週：関係は基準値（体制・組織・条約・領土問題）と歴史的な関係に向かってゆっくり戻る。緊張も同様 */
export function diplomacyWeek(w: World) {
  const cs = alive(w);
  const n = cs.length;
  for (let x = 0; x < n; x++) {
    const i = cs[x].id;
    for (let y = x + 1; y < n; y++) {
      const j = cs[y].id;
      const base = baseRelation(w, i, j) + hb(w, i, j);
      const cur = rel(w, i, j);
      const atW = isEnemy(w, i, j);
      const target = atW ? Math.min(base, -60) : base;
      setRel(w, i, j, cur + (target - cur) * T.relDrift);
      // 緊張：関係の悪さ・領土問題・軍備の差・戦争で決まる
      const disp = disputeOf(w, i, j);
      const tt = atW ? 90 : clamp(Math.max(0, -cur) * 0.4 + disp * 0.35 + armsRace(w, cs[x], cs[y]), 0, 85);
      const ct = ten(w, i, j);
      setTen(w, i, j, ct + (tt - ct) * 0.05);
    }
  }
  // 歴史的な関係は数十年でゆっくり薄れる
  if (w.day % 70 === 0) for (let k = 0; k < w.hb.length; k++) if (w.hb[k]) w.hb[k] *= 0.995;
}
const enemyCache = { w: null as World | null, d: -1, set: new Set<number>() };
function isEnemy(w: World, a: number, b: number) {
  if (enemyCache.d !== w.day || enemyCache.w !== w) {
    enemyCache.d = w.day; enemyCache.w = w; enemyCache.set.clear();
    for (const x of activeWars(w)) for (const i of x.a) for (const j of x.b) { enemyCache.set.add(i * CAP + j); enemyCache.set.add(j * CAP + i); }
  }
  return enemyCache.set.has(a * CAP + b);
}
export function disputeOf(w: World, a: number, b: number) {
  let s = 0; for (const d of w.disputes) if ((d.a === a && d.b === b) || (d.a === b && d.b === a)) s = Math.max(s, d.s);
  return s;
}
function armsRace(_w: World, A: Country, B: Country) {
  const near = A.region === B.region;
  if (!near) return 0;
  return clamp((A.milex + B.milex - 4) * 1.5, 0, 12);
}

/** 世界緊張度（0〜100）：戦争・大国間の対立・核危機・軍拡・制裁から */
export function updateTension(w: World) {
  const cs = alive(w).filter((c) => c.kind === 'state');
  const greats = [...cs].sort((a, b) => b.pw.t - a.pw.t).slice(0, 8);
  let gpTen = 0, k = 0;
  for (let i = 0; i < greats.length; i++) for (let j = i + 1; j < greats.length; j++) { gpTen += ten(w, greats[i].id, greats[j].id); k++; }
  gpTen = k ? gpTen / k : 0;
  let warScore = 0;
  for (const x of activeWars(w)) {
    const g = [...x.a, ...x.b].reduce((t, i) => t + Math.sqrt(w.c[i].gdp), 0);
    warScore += (x.type === 'world' ? 30 : x.type === 'multinational' ? 12 : x.type === 'civil' ? 2 : 6) + g * 0.05 + (x.talks.st === 'ceasefire' ? -3 : 0);
  }
  const milex = cs.reduce((t, c) => t + c.milex * c.gdp, 0) / Math.max(1, cs.reduce((t, c) => t + c.gdp, 0));
  const sanc = w.sanc.filter((s) => s.end < 0).length;
  const nuke = activeWars(w).some((x) => x.nuke >= 1) ? 20 : 0;
  const crises = w.crises.length * 3;
  const parts = { 大国間の緊張: gpTen * 0.55, 戦争: Math.min(45, warScore * 0.8), 軍拡: clamp((milex - 2) * 6, 0, 12), 制裁: Math.min(8, sanc * 0.25), 核危機: nuke, 外交危機: Math.min(12, crises), 核の冬: w.g.nukeWinter * 10 };
  const v = clamp(Object.values(parts).reduce((a, b) => a + b, 0), 0, 100);
  w.g.tension = clamp(w.g.tension + (v - w.g.tension) * 0.25, 0, 100);
  w.g.tensionParts = Object.fromEntries(Object.entries(parts).map(([a, b]) => [a, Math.round(b * 10) / 10]));
}
export function tensionLabel(v: number) { return v <= 20 ? '安定' : v <= 40 ? '外交的緊張' : v <= 60 ? '地域的危機' : v <= 80 ? '国際的危機' : '世界規模の危機'; }

/** 毎月：国際組織の結束・解散・新しい同盟、二国間条約、国家統合 */
export function orgsMonth(w: World) {
  const r = rng(w, 'dip');
  for (const o of w.orgs) {
    if (o.dissolved >= 0 || o.id === 'un' || o.id === 'npt') continue;
    o.members = o.members.filter((m) => w.c[m].alive);
    // 結束：加盟国どうしの平均的な関係
    let s = 0, k = 0;
    for (let i = 0; i < o.members.length; i++) for (let j = i + 1; j < Math.min(o.members.length, i + 12); j++) { s += rel(w, o.members[i], o.members[j]); k++; }
    const avg = k ? s / k : 0;
    o.cohesion = clamp(o.cohesion + ((avg + 30) * 0.9 - o.cohesion) * 0.05, 0, 100);
    if (o.members.length < 2 || (o.cohesion < 8 && r.chance(0.08))) {
      o.dissolved = w.day;
      for (const m of o.members) { const c = w.c[m]; c.orgs = c.orgs.filter((x) => x !== o.id); }
      news(w, 4, '外交', `${o.name}（${o.full}）が解散`, o.members);
      continue;
    }
    // 分裂：結束が低い組織から、関係の悪い加盟国のグループが離脱
    if (o.cohesion < 25 && o.members.length >= 6 && r.chance(0.03)) {
      const lead = o.lead >= 0 && o.members.includes(o.lead) ? o.lead : o.members[0];
      const out = o.members.filter((m) => m !== lead && rel(w, m, lead) < -5);
      if (out.length >= 2) {
        for (const m of out) leave(w, o, w.c[m], '組織の分裂');
        const no = newOrg(w, out, `${o.name}から離脱した国々の連合`, o.kind === 'alliance' ? 'alliance' : 'security', o.defense);
        news(w, 4, '外交', `${o.name}が分裂：${out.length}か国が離脱し「${no.name}」を結成`, out);
      }
    }
  }
}
export function leave(w: World, o: Org, c: Country, why: string) {
  o.members = o.members.filter((m) => m !== c.id);
  c.orgs = c.orgs.filter((x) => x !== o.id);
  news(w, o.defense || c.gdp > 1000 ? 4 : 2, '外交', `${c.name}が${o.name}から脱退（${why}）`, [c.id]);
  reason(c, w.day, '外交', `${o.name}から脱退：${why}`);
  for (const m of o.members) addRel(w, c.id, m, -10);
}
export function join(w: World, o: Org, c: Country, why: string) {
  if (o.members.includes(c.id)) return;
  o.members.push(c.id); c.orgs.push(o.id);
  news(w, o.defense ? 4 : 2, '外交', `${c.name}が${o.name}に加盟（${why}）`, [c.id]);
  reason(c, w.day, '外交', `${o.name}に加盟：${why}`);
  for (const m of o.members) if (m !== c.id) addRel(w, c.id, m, 8);
}
const ALLIANCE_NAMES = ['大陸防衛条約機構', '共同安全保障機構', '地域防衛同盟', '新相互防衛条約', '海洋安全保障連合', '集団防衛協定機構', '平和と安定のための同盟', '南方防衛協定'];
export function newOrg(w: World, members: number[], label: string, kind: string, defense: boolean): Org {
  const r = rng(w, 'dip');
  const used = new Set(w.orgs.map((o) => o.name));
  const base = ALLIANCE_NAMES.find((n) => !used.has(n)) ?? `${yearOf(w.day)}年同盟`;
  const o: Org = { id: `o${w.orgs.length}_${w.day}`, name: base, full: `${base}（${label}・ゲーム内で結成）`, kind, defense, desc: `${label}。ゲーム内で結成された架空の組織`, members: [...members], founded: yearOf(w.day), dissolved: -1, cohesion: 65 + r.range(0, 15), real: false, lead: [...members].sort((a, b) => w.c[b].pw.t - w.c[a].pw.t)[0] };
  w.orgs.push(o);
  for (const m of members) w.c[m].orgs.push(o.id);
  w.stats.alliances++;
  return o;
}

/** 国家統合：関係が非常に良く、同じ地域・宗教で、安定した小国どうしがまれに合併する */
export function unificationCheck(w: World) {
  const r = rng(w, 'dip');
  if (!r.chance(0.003)) return; // 国家統合はきわめてまれ（数十年に一度程度）
  const cs = alive(w).filter((c) => c.kind === 'state' && !atWar(w, c.id));
  for (const a of cs) for (const b of cs) {
    if (a.id >= b.id || a.region !== b.region || a.relig !== b.relig) continue;
    if (rel(w, a.id, b.id) < 92 || a.stab < 60 || b.stab < 60 || a.regime !== b.regime) continue;
    if (!w.prov.some((p, i) => p.owner === a.id && provAdjOwner(w, i, b.id))) continue;
    const big = a.gdp >= b.gdp ? a : b, small = big === a ? b : a;
    if (small.gdp > big.gdp * 0.2 || small.pop > 12 || small.nukes > 0 || r.chance(0.7)) continue;
    for (const p of w.prov) if (p.owner === small.id) p.owner = big.id;
    big.pop += small.pop; big.gdp += small.gdp; big.km2 += small.km2;
    for (const [k, v] of Object.entries(small.inv)) big.inv[k] = (big.inv[k] ?? 0) + v;
    big.act += small.act;
    news(w, 5, '政治', `国家統合：${small.name}が${big.name}と統合（住民投票による合意・ゲーム内の架空の出来事）`, [big.id, small.id]);
    kill(w, small, `${big.name}との国家統合`);
    return;
  }
}
import { PROV_ADJ } from './static';
function provAdjOwner(w: World, p: number, owner: number) { return PROV_ADJ[p].some((q) => w.prov[q].owner === owner); }

/** 軍縮・核不拡散：緊張が低い時期の核保有国どうしの軍縮、核開発の進行と国際的な非難 */
export function nuclearMonth(w: World, c: Country) {
  const r = rng(w, 'nuke');
  if (c.nukes > 0) {
    // 軍縮交渉（相手の核保有国との緊張が低いと）
    const rivals = alive(w).filter((o) => o.nukes > 0 && o.id !== c.id);
    for (const o of rivals) {
      if (c.id > o.id || ten(w, c.id, o.id) > 30 || w.g.tension > 45) continue;
      if (r.chance(0.004)) {
        const cut = 0.1;
        c.nukes = Math.round(c.nukes * (1 - cut)); o.nukes = Math.round(o.nukes * (1 - cut));
        addRel(w, c.id, o.id, 10); addTen(w, c.id, o.id, -10);
        news(w, 4, '核', `${c.name}と${o.name}が核軍縮で合意（核弾頭を約1割削減）`, [c.id, o.id]);
        reason(c, w.day, '外交', `${o.name}との核軍縮に合意（緊張の緩和）`);
      }
    }
    // 核の増強（緊張が高いと）
    if (w.g.tension > 65 && c.gdp > 500 && r.chance(0.02)) { c.nukes = Math.round(c.nukes * 1.04 + 2); }
    return;
  }
  // 核開発：強い脅威・高い技術・強硬な指導者。NPT 加盟国は脱退が必要
  const L = leaderOf(w, c);
  if (c.nukeProg < 0) {
    if (c.mtech < 55 || c.gdp < 150) return;
    const threat = alive(w).filter((o) => o.nukes > 0 && rel(w, c.id, o.id) < -55).length;
    const hawk = L?.tr ? L.tr.hawk / 100 : 0.4;
    const p = 0.0015 * threat * hawk * (c.orgs.includes('npt') ? 0.3 : 1) * (w.g.tension / 50);
    if (r.chance(p)) {
      c.nukeProg = 0;
      const npt = w.orgs.find((o) => o.id === 'npt');
      if (npt && npt.members.includes(c.id)) leave(w, npt, c, '安全保障上の脅威を理由に');
      news(w, 5, '核', `${c.name}が核兵器の開発に着手したとみられる。国際社会が非難`, [c.id]);
      reason(c, w.day, '軍事', '核保有国の脅威に対抗するため、核開発を決定');
      for (const o of alive(w)) if (o.id !== c.id && o.orgs.includes('npt')) addRel(w, o.id, c.id, -15);
    }
  } else {
    c.nukeProg = clamp(c.nukeProg + 0.012 * (c.mtech / 70) - (w.sanc.some((s) => s.end < 0 && s.t === c.id) ? 0.004 : 0), 0, 1);
    if (c.nukeProg >= 1) {
      c.nukes = 10; c.nukeProg = -1;
      news(w, 5, '核', `${c.name}が核兵器の保有を宣言（新しい核保有国の誕生）`, [c.id]);
      w.g.tension = clamp(w.g.tension + 8, 0, 100);
    } else if (r.chance(0.01 * (c.orgs.length > 2 ? 1 : 0.5)) && rel(w, c.id, 0) > -100) {
      // 外交による放棄（制裁の解除と引き換え）
      if (w.g.tension < 40 && (L?.tr?.dip ?? 50) > 55) {
        c.nukeProg = -1;
        news(w, 4, '核', `${c.name}が核開発の凍結で合意（制裁の緩和と引き換えに）`, [c.id]);
        for (const s of w.sanc) if (s.end < 0 && s.t === c.id) s.end = w.day;
      }
    }
  }
}
export { isGreat };
