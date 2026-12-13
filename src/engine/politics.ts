// 政治：支持率・安定度・選挙・政権交代・指導者交代・クーデター・革命・内戦・民主化／独裁化・政党の結成／分裂／合併・政治改革。
// 実在の人物（開始時点の指導者）には能力値・性格を付けず、死亡させない。ゲーム内の出来事はすべて架空。
import type { World, Country, Leader, Regime, Party } from './types';
import { REGIME_NAME, STRATS } from './types';
import { makeName, femaleShare } from '../data/meridian/names';
import { clamp, rng, news, reason, gdppc, addRel, alive } from './util';
import { T } from './tuning';
import { yearOf, fmtDate } from './calendar';
import { DEM_SCORE } from './init';
import { startCivilWar, atWar } from './war';

export function realLeader(w: World, c: Country, name: string, title: string): number {
  const L: Leader = { id: w.nextIds.leader++, c: c.id, name, sex: 'm', born: 0, real: true, title, party: c.gov[0] ?? '', from: 0, to: -1, how: '開始時点の在任者（実在の人物）', end: '', tr: null };
  w.leaders.push(L);
  return L.id;
}
export function makeLeader(w: World, c: Country, how: string, kind: 0 | 1 | 2 = 0, partyId?: string): number {
  // kind 0 ふつう / 1 軍人 / 2 革命・反政府勢力
  const r = rng(w, 'pol');
  const sex: 'm' | 'f' = r.chance(kind === 1 ? 0.03 : femaleShare(c.iso)) ? 'f' : 'm';
  let name = '';
  for (let i = 0; i < 12; i++) {
    name = makeName(/^[A-Z]{2}$/.test(c.iso) ? c.iso : w.c[c.parent]?.iso ?? 'US', sex, r.next(), r.next(), r.next());
    if (!w.leaders.some((l) => l.name === name)) break;
  }
  const party = c.parties.find((p) => p.id === (partyId ?? c.gov[0]));
  const tr = {
    hawk: clamp(45 + (party?.d ?? 0) * 14 + (party?.n ?? 0) * 6 + r.norm() * 15 + (kind === 1 ? 22 : kind === 2 ? 12 : 0), 2, 98),
    dip: clamp(55 + r.norm() * 17 - (kind === 1 ? 10 : 0), 2, 98),
    econ: clamp((party?.e ?? 0) / 2 + r.norm() * 0.2, -1, 1),
    risk: clamp(45 + r.norm() * 16 + (kind ? 12 : 0), 2, 98),
    comp: clamp(52 + r.norm() * 16, 5, 98),
    nat: clamp(48 + (party?.n ?? 0) * 16 + r.norm() * 14, 2, 98),
    neg: clamp(52 + r.norm() * 16, 2, 98),
  };
  const title = kind === 1 ? '国家評議会議長（軍）' : c.regime === 'democracy' || c.regime === 'flawed' ? (c.inst.includes('P') && !c.inst.includes('R') ? c.hogTitle || '首相' : c.hosTitle || '大統領') : c.hosTitle || '国家指導者';
  const L: Leader = { id: w.nextIds.leader++, c: c.id, name, sex, born: yearOf(w.day) - 42 - r.int(28), real: false, title, party: party?.id ?? '', from: w.day, to: -1, how, end: '', tr };
  w.leaders.push(L);
  return L.id;
}
export const leaderOf = (w: World, c: Country) => w.leaders.find((l) => l.id === c.leader) ?? null;

/** 指導者の交代（前任者の記録を閉じる） */
export function changeLeader(w: World, c: Country, how: string, endWhy: string, kind: 0 | 1 | 2 = 0, partyId?: string, sev = 2) {
  const old = leaderOf(w, c);
  if (old) { old.to = w.day; old.end = endWhy; }
  c.leader = makeLeader(w, c, how, kind, partyId);
  const L = leaderOf(w, c)!;
  const big = c.pw.t > 1.5e5 || c.gdp > 800;
  news(w, big ? Math.max(sev, 3) : sev, '政治', `${c.name}で指導者が交代：${L.title} ${L.name}（${how}）`, [c.id]);
  reason(c, w.day, '政治', `新しい指導者 ${L.name}：外交姿勢 ${L.tr!.hawk > 60 ? '強硬' : L.tr!.hawk < 40 ? '協調' : '中間'}・経済 ${L.tr!.econ > 0.2 ? '市場重視' : L.tr!.econ < -0.2 ? '政府主導' : '中道'}`);
  shiftStrategyForLeader(c, L);
}
function shiftStrategyForLeader(c: Country, L: Leader) {
  if (!L.tr) return;
  const t = L.tr;
  const add: Record<string, number> = {
    hegemon: (t.hawk - 50) / 400 + (t.nat - 50) / 600, expand: (t.hawk - 55) / 300 + (t.risk - 50) / 500, defense: (t.hawk - 40) / 800, econ: (t.comp - 50) / 600 + (50 - t.hawk) / 600,
    neutral: (50 - t.hawk) / 500, isolation: (t.nat - 60) / 400, multilat: (t.dip - 50) / 400 + (50 - t.nat) / 500, regional: (t.nat - 45) / 600,
  };
  c.strat = STRATS.map((k, i) => Math.max(0.01, c.strat[i] + (add[k] ?? 0)));
  normStrat(c);
}
export function normStrat(c: Country) { const t = c.strat.reduce((a, b) => a + b, 0); c.strat = c.strat.map((x) => x / t); }

export function setRegime(w: World, c: Country, regime: Regime, why: string) {
  if (c.regime === regime) return;
  const old = c.regime;
  c.regime = regime;
  c.dem = clamp(DEM_SCORE[regime] + (c.dem - DEM_SCORE[old]) * 0.3, -10, 10);
  c.elected = regime === 'democracy' || regime === 'flawed' || regime === 'hybrid';
  if (c.elected && c.nextElec < w.day) c.nextElec = w.day + 365 * (regime === 'hybrid' ? 2 : 1);
  if (!c.elected) c.nextElec = -1;
  c.milInf = regime === 'military' ? 85 : regime === 'democracy' ? Math.min(c.milInf, 15) : c.milInf;
  if (regime === 'oneparty' || regime === 'military' || regime === 'monarchy' || regime === 'theocracy') {
    if (regime === 'oneparty') c.parties = [{ id: 'RUL', name: '支配政党', short: '支配政党', color: '#B23A3A', share: 1, e: -0.3, s: 0.5, n: 1, d: 1, born: yearOf(w.day), real: false }];
    if (regime === 'military') c.parties = [];
    c.gov = c.parties.length ? [c.parties[0].id] : [];
  } else if (c.parties.length < 2) {
    c.parties = genericParties(w, c);
    c.gov = [c.parties[0].id];
  }
  const sev = c.gdp > 500 || c.pw.t > 2e5 ? 4 : 3;
  news(w, sev, '政治', `${c.name}：${REGIME_NAME[old]}から${REGIME_NAME[regime]}へ（${why}）`, [c.id]);
}
function genericParties(w: World, c: Country): Party[] {
  const y = yearOf(w.day);
  return [
    { id: `P${w.day}a`, name: '国民改革党', short: '改革', color: '#3B6E8A', share: 0.4, e: 0.3, s: 0, n: 0.2, d: 0.2, born: y, real: false },
    { id: `P${w.day}b`, name: '民主連合', short: '民主', color: '#A0453A', share: 0.35, e: -0.5, s: -0.4, n: -0.3, d: -0.3, born: y, real: false },
    { id: `P${w.day}c`, name: '祖国党', short: '祖国', color: '#6B5B3B', share: 0.25, e: 0.4, s: 0.8, n: 1.2, d: 1, born: y, real: false },
  ];
}

const PARTY_NAMES = ['新時代党', '市民同盟', '国民戦線', '未来党', '労働党', '自由連合', '緑の党', '中道党', '共和連合', '祖国防衛党', '進歩党', '国民統一党', '刷新同盟', '地方党', '平和党'];
const PARTY_COLORS = ['#4A7A6A', '#8A5A9A', '#B07A30', '#5A7AB0', '#A04A5A', '#6A8A3A', '#3A8A9A', '#9A6A4A'];

/** 毎月の政治 */
export function politicsMonth(w: World, c: Country) {
  const r = rng(w, 'pol');
  const L = leaderOf(w, c);
  const comp = L?.tr ? (L.tr.comp - 50) / 10 : 0;
  const war = atWar(w, c.id);
  const rally = war ? Math.max(0, 8 - c.weary * 0.12) : 0;
  const target = 50 + clamp((c.g - 2) * 3.2, -18, 12) - clamp((c.infl - 4) * 0.7, -4, 18) - clamp((c.unemp - c.unemp0) * 2, -6, 14) + rally - c.weary * 0.32 - c.dmg * 25 + comp
    - (c.crisis > 0 ? 8 : 0) + (c.regime === 'oneparty' || c.regime === 'monarchy' ? 10 : 0) + r.norm() * 4;
  c.appr = clamp(c.appr + (target - c.appr) * 0.14, 2, 98);
  const legit = { democracy: 12, flawed: 6, hybrid: 0, oneparty: 6, monarchy: 8, military: -8, theocracy: 2 }[c.regime];
  const stTarget = 52 + (c.appr - 50) * 0.45 + legit - c.div * 16 - c.weary * 0.28 - c.dmg * 35 - (c.crisis > 0 ? 10 : 0) + (c.rating - 60) * 0.18 + clamp(c.g, -5, 5);
  c.stab = clamp(c.stab + (stTarget - c.stab) * 0.08 + r.norm() * 0.8, 1, 99);
  // 体制の変化（ゆっくり）：豊かで安定した国は民主化しやすく、危機と強硬な指導者は独裁化を招く
  const demT = (gdppc(c) > 15000 ? 1.5 : 0) + (c.stab - 50) / 25 - (L?.tr ? (L.tr.nat - 50) / 20 : 0) - (war ? 1 : 0);
  c.dem = clamp(c.dem + demT * 0.004 + r.norm() * 0.01, -10, 10);
  if ((c.regime === 'democracy' || c.regime === 'flawed') && c.dem < 2) setRegime(w, c, 'hybrid', '権威主義化（選挙・報道の自由の後退）');
  else if (c.regime === 'democracy' && c.dem < 7) { c.regime = 'flawed'; }
  else if (c.regime === 'flawed' && c.dem > 8.5) { c.regime = 'democracy'; }
  else if (c.regime === 'hybrid' && c.dem > 5 && c.stab > 40) setRegime(w, c, 'flawed', '民主化（自由な選挙の実施）');
  else if (c.regime === 'hybrid' && c.dem < -6) setRegime(w, c, r.chance(0.5) ? 'oneparty' : 'military', '独裁化（野党の禁止）');
  // 国家戦略の揺れ：経済危機→経済・孤立、戦争の損害→防衛、勝利→拡張
  driftStrategy(w, c);

  const civilActive = w.wars.some((x) => x.end < 0 && x.type === 'civil' && x.b.includes(c.id) === false && x.a.includes(c.id));
  // クーデター
  const coupP = T.coupBase * ((100 - c.stab) / 45) ** 2 * (c.milInf / 30) * (c.regime === 'democracy' ? 0.08 : c.regime === 'flawed' ? 0.4 : 1) * (c.crisis > 0 ? 2 : 1) * (war ? 1.5 : 1);
  if (r.chance(coupP)) { coup(w, c); return; }
  // 革命
  const revP = T.revoBase * (c.stab < 30 ? 3 : 0.2) * (c.appr < 30 ? 3 : 0.3) * (c.dem < 3 ? 1 : 0.15);
  if (r.chance(revP)) { revolution(w, c); return; }
  // 内戦
  const civP = T.civilBase * (c.stab < 25 ? 6 : c.stab < 40 ? 1 : 0.05) * (0.3 + c.div) * (c.regime === 'democracy' ? 0.15 : 1);
  if (!civilActive && r.chance(civP) && c.kind === 'state') { startCivilWar(w, c, c.div > 0.55 && r.chance(0.5) ? 'independence' : 'civil'); return; }
  // 指導者の交代（選挙のない国）
  if (!c.elected || c.regime === 'hybrid') {
    const age = L && !L.real ? yearOf(w.day) - L.born : 60;
    if (r.chance(T.successionMonthly * (age > 75 ? 3 : 1) * (c.regime === 'hybrid' ? 0.5 : 1))) {
      changeLeader(w, c, c.regime === 'monarchy' ? '王位の継承' : '指導部による後継の指名', L?.real ? '退任（ゲーム内の架空の出来事）' : '高齢による退任', 0);
    }
  }
  // 政党の出来事（民主主義の国）
  if (c.regime === 'democracy' || c.regime === 'flawed') partyEvents(w, c);
  if (r.chance(0.0015) && c.stab < 60 && c.elected) {
    c.stab = clamp(c.stab + 5, 0, 100); c.dem = clamp(c.dem + 0.4, -10, 10);
    news(w, 2, '政治', `${c.name}で政治改革：選挙制度・行政の改革を実施`, [c.id]);
  }
}

function driftStrategy(w: World, c: Country) {
  const i = (k: string) => STRATS.indexOf(k as never);
  const war = atWar(w, c.id);
  if (c.crisis > 0 || c.g < -1) { c.strat[i('econ')] += 0.004; c.strat[i('isolation')] += 0.002; }
  if (war && c.weary > 40) { c.strat[i('defense')] += 0.004; c.strat[i('expand')] *= 0.99; }
  if (w.g.tension > 60) c.strat[i('defense')] += 0.003;
  if (!war && w.g.tension < 35) { c.strat[i('econ')] += 0.002; c.strat[i('multilat')] += 0.001; }
  // 長い時間で元に戻る（極端に偏らない）
  c.strat = c.strat.map((x) => x * 0.996 + 0.0005);
  normStrat(c);
}

function partyEvents(w: World, c: Country) {
  const r = rng(w, 'pol');
  if (!c.parties.length) { c.parties = genericParties(w, c); c.gov = [c.parties[0].id]; }
  if (r.chance(0.003) && c.parties.length < 9) {
    const name = PARTY_NAMES.find((n) => !c.parties.some((p) => p.name === n)) ?? '新党';
    const donor = c.parties.reduce((b, p) => (p.share > b.share ? p : b));
    const take = donor.share * r.range(0.1, 0.25);
    donor.share -= take;
    const p: Party = { id: `N${w.day}`, name, short: name.slice(0, 3), color: PARTY_COLORS[r.int(PARTY_COLORS.length)], share: take, e: r.range(-1.5, 1.5), s: r.range(-1, 1.5), n: r.range(-1, 1.8), d: r.range(-1, 1.5), born: yearOf(w.day), real: false };
    c.parties.push(p);
    news(w, 2, '政治', `${c.name}で新党「${name}」が結成（${donor.name}からの離党者を中心に）`, [c.id]);
  } else if (r.chance(0.0015) && c.parties.length >= 3) {
    const s = [...c.parties].sort((a, b) => a.share - b.share);
    const a = s[0], b = s[1];
    b.share += a.share; c.parties = c.parties.filter((p) => p !== a);
    c.gov = c.gov.filter((g) => g !== a.id);
    if (!c.gov.length) c.gov = [b.id];
    news(w, 2, '政治', `${c.name}で政党の合併：「${a.name}」が「${b.name}」に合流`, [c.id]);
  } else if (r.chance(0.0015)) {
    const big = c.parties.reduce((b, p) => (p.share > b.share ? p : b));
    if (big.share > 0.3) {
      const take = big.share * 0.3; big.share -= take;
      const p: Party = { ...big, id: `S${w.day}`, name: `${big.name.replace(/（推定）/, '')}（分派）`, short: '分派', share: take, n: big.n + r.range(-0.8, 0.8), e: big.e + r.range(-0.6, 0.6), born: yearOf(w.day), real: false, color: PARTY_COLORS[r.int(PARTY_COLORS.length)] };
      c.parties.push(p);
      news(w, 2, '政治', `${c.name}の「${big.name}」が分裂`, [c.id]);
    }
  }
}

/** 選挙（日付になったら呼ばれる） */
export function election(w: World, c: Country) {
  const r = rng(w, 'pol');
  w.stats.elections++;
  const hybrid = c.regime === 'hybrid';
  if (!c.parties.length) { c.parties = genericParties(w, c); c.gov = [c.parties[0].id]; }
  const govShare0 = c.parties.filter((p) => c.gov.includes(p.id)).reduce((t, p) => t + p.share, 0) || 0.5;
  let vote = clamp(0.5 + (c.appr - 50) / 100 * 0.9 + r.norm() * 0.06 + (hybrid ? 0.22 : 0), 0.05, 0.95);
  const k = vote / Math.max(0.05, govShare0);
  const opp = c.parties.filter((p) => !c.gov.includes(p.id));
  const oppShare0 = opp.reduce((t, p) => t + p.share, 0) || 0.5;
  for (const p of c.parties) {
    p.share = c.gov.includes(p.id) ? p.share * k : (p.share / oppShare0) * (1 - vote);
    p.share = Math.max(0.005, p.share * (1 + r.norm() * 0.08));
  }
  const tot = c.parties.reduce((t, p) => t + p.share, 0); for (const p of c.parties) p.share /= tot;
  vote = c.parties.filter((p) => c.gov.includes(p.id)).reduce((t, p) => t + p.share, 0);
  c.nextElec = w.day + Math.round(c.term * 365);
  const L = leaderOf(w, c);
  const big = c.gdp > 700 || c.pw.t > 2e5;
  if (vote < 0.5 && opp.length) {
    // 政権交代：最大の野党を中心に（過半数に届かなければ次の党と連立）
    const sorted = [...opp].sort((a, b) => b.share - a.share);
    const gov = [sorted[0].id]; let s = sorted[0].share;
    for (let i = 1; s < 0.5 && i < sorted.length; i++) { gov.push(sorted[i].id); s += sorted[i].share; }
    c.gov = gov;
    changeLeader(w, c, `${fmtDate(w.day)}の選挙で${sorted[0].name}が勝利`, '選挙で敗北', 0, sorted[0].id, big ? 4 : 2);
    news(w, big ? 4 : 2, '政治', `${c.name}で政権交代：${sorted[0].name}が選挙に勝利（得票の推定 ${(sorted[0].share * 100).toFixed(0)}%）`, [c.id]);
    c.appr = clamp(c.appr + 12, 0, 80);
    for (const o of alive(w)) if (o.id !== c.id) addRel(w, c.id, o.id, (r.next() - 0.5) * 6);
  } else {
    const termOut = !L || L.real || (w.day - L.from) > c.term * 365 * 1.9;
    if (termOut) changeLeader(w, c, `${fmtDate(w.day)}の選挙後、与党の新しい指導者`, L?.real ? '退任（ゲーム内の架空の出来事。任期・世代交代）' : '任期満了', 0, c.gov[0], 2);
    news(w, big ? 3 : 1, '政治', `${c.name}で選挙：与党が${hybrid ? '大差で' : ''}勝利（与党の得票の推定 ${(vote * 100).toFixed(0)}%）`, [c.id]);
  }
}

function coup(w: World, c: Country) {
  const r = rng(w, 'pol');
  w.stats.coups++;
  const ok = r.chance(0.55 + (100 - c.stab) / 300);
  if (!ok) {
    c.stab = clamp(c.stab - 5, 0, 100); c.milInf = clamp(c.milInf - 10, 0, 100);
    news(w, 3, '政治', `${c.name}で軍の一部がクーデターを企てたが失敗`, [c.id]);
    if (r.chance(0.15)) startCivilWar(w, c, 'civil');
    return;
  }
  setRegime(w, c, 'military', '軍事クーデター');
  changeLeader(w, c, '軍事クーデター', 'クーデターで失脚', 1, undefined, 4);
  c.stab = clamp(c.stab - 8, 0, 100); c.appr = 40;
  for (const o of alive(w)) if (o.regime === 'democracy') addRel(w, c.id, o.id, -12);
  reason(c, w.day, '政治', '軍事クーデターで政権が交代した');
}
function revolution(w: World, c: Country) {
  const r = rng(w, 'pol');
  w.stats.revos++;
  const toDem = r.chance(c.dem > -3 ? 0.6 : 0.35);
  setRegime(w, c, toDem ? 'flawed' : r.chance(0.5) ? 'oneparty' : 'theocracy', toDem ? '民主化を求める革命' : '革命（新しい権威主義の体制）');
  changeLeader(w, c, '革命による新政権', '革命で失脚', 2, undefined, 4);
  c.stab = clamp(c.stab + 10, 0, 60); c.appr = 60; c.dmg = clamp(c.dmg + 0.03, 0, 1);
}
