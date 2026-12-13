// 新しい世界を作る：現実の公開データ（src/data）から初期状態を組み立てる。
import { measure } from './unify';
import type { World, Country, Regime, Party, Org } from './types';
import { STRATS } from './types';
import { ROWS, INST, PARTIES, LEADERS, MIL, MIL_COLS, GEO, PROV, flagEmoji } from './static';
import { ORG_SEEDS, PACT_SEEDS, REL_SEEDS, DISPUTE_SEEDS, NPT_NON, UN_NON, religionOf, diversityOf, popGrowthOf } from '../data/world_seed';
import WEAPONS from '../data/weapons.json';
import { CAP, clamp, gdppc, rng, setRel, setTen, rel } from './util';
import { distributeInventory, computePower } from './military';
import { makeLeader, realLeader } from './politics';
import { dayOf } from './calendar';
import { recordSeries, recordYear, snapshotYear } from './history';
import { declareWar, startCivilWar } from './war';
import { updateTension } from './diplomacy';

/** 2：地域を実在の行政区画（約3,000）に変更（旧セーブは save.ts の migrate が位置の近い地域に移す） */
export const SAVE_VERSION = 2;
const NON_ACTORS = new Set(['HK', 'MO']); // 香港・マカオは中国の一部として扱う（地図では中国の色）
const RATING: Record<string, number> = { AAA: 100, 'AA+': 95, AA: 92, 'AA-': 89, 'A+': 85, A: 82, 'A-': 79, 'BBB+': 75, BBB: 72, 'BBB-': 69, 'BB+': 64, BB: 60, 'BB-': 56, 'B+': 52, B: 48, 'B-': 44, 'CCC+': 38, CCC: 34, 'CCC-': 30, SD: 15, NR: 40 };
const MFG = ['auto', 'mach', 'semi', 'elec', 'steel', 'chem', 'ship', 'aero', 'defense', 'ev'];
const CONFLICT_ZONES = ['SY', 'YE', 'SD', 'MM', 'AF', 'SS', 'SO', 'LY', 'HT', 'ML', 'BF', 'NE', 'CD', 'CF', 'UA', 'PS', 'LB'];
const SATS: Record<string, number> = { US: 250, CN: 150, RU: 100, FR: 15, GB: 10, IN: 20, JP: 12, IL: 10, IT: 8, DE: 8, KR: 6, ES: 4, TR: 4, AE: 3, KP: 2, IR: 2 };

export interface NewWorldOpts { seed: number; name?: string }

function regimeOf(iso: string, rich: boolean): Regime {
  const r = INST.get(iso);
  if (!r) return 'hybrid';
  const f = r.feat;
  if (f.includes('O')) return 'oneparty';
  if (f.includes('J')) return 'military';
  if (f.includes('H')) return 'theocracy';
  if (f.includes('A')) return 'monarchy';
  if (f.includes('D')) return 'hybrid';
  if (r.partySys === 'l' || r.partySys === 'b') return 'hybrid';
  if (r.partySys === 'r') return 'flawed';
  if (f.includes('T')) return 'hybrid';
  return rich ? 'democracy' : 'flawed';
}
export const DEM_SCORE: Record<Regime, number> = { democracy: 9, flawed: 6, hybrid: 0, oneparty: -8, monarchy: -7, military: -6, theocracy: -6 };
const ym = (s: string) => { const m = /^(\d{4})-(\d{2})$/.exec(s ?? ''); return m ? dayOf(+m[1], +m[2], 15) : NaN; };

export function newWorld(o: NewWorldOpts): World {
  const w: World = {
    v: SAVE_VERSION, seed: o.seed >>> 0, day: 0, name: o.name ?? `世界線 #${o.seed}`, rs: {}, c: [], prov: [], rel: new Array(CAP * CAP).fill(0), ten: new Array(CAP * CAP).fill(0), hb: new Array(CAP * CAP).fill(0), cap: CAP,
    disputes: [], orgs: [], pacts: [], sanc: [], wars: [], crises: [], leaders: [], weapons: [], news: [], newsSeq: 0, major: [], popups: [], armsTrade: [], truces: [],
    g: { oil: 78, food: 100, trade: 100, wg: 3.1, winfl: 4.5, recession: false, sentiment: 0, tension: 30, tensionParts: {}, ww: 0, nukeUsed: 0, nukeWinter: 0, ci: 1, wgdp0: 0 },
    ser: { m: [], g: {}, cm: {}, cmd: [], cy: {}, yd: [] }, snaps: [], hist: [], nextIds: { war: 1, pact: 1, leader: 1, crisis: 1, iso: 1 },
    stats: { wars: 0, ww: 0, coups: 0, revos: 0, civil: 0, newStates: 0, gone: 0, elections: 0, nukeCrises: 0, alliances: 0 },
    uni: { lead: -1, share: 0, pshare: 0, stage: 0, best: 0, done: -1, merges: 0, conquests: 0, log: [] },
  };
  const r = rng(w, 'init');
  w.weapons = WEAPONS.items.map((x) => ({ id: x.id, name: x.name, ja: x.ja, cat: x.cat, origin: x.origin, gen: x.gen, year: x.year, q: x.q, cost: x.cost, fict: false, by: -1 }));
  const idx = new Map<string, number>();
  for (const row of ROWS) {
    if (NON_ACTORS.has(row.iso)) continue;
    const id = w.c.length;
    idx.set(row.iso, id);
    const geo = GEO.countries[row.iso];
    const pc = (row.gdp * 1000) / Math.max(0.01, row.pop);
    const rich = pc > 18000;
    const regime = regimeOf(row.iso, rich);
    const nMfg = row.inds.filter((x) => MFG.includes(x)).length;
    const tech = clamp(10 + 22 * Math.log10(Math.max(300, pc) / 500) + (row.inds.includes('semi') ? 6 : 0) + (row.inds.includes('ai') ? 6 : 0) + (row.inds.includes('aero') ? 3 : 0), 5, 96);
    const res = row.res;
    const has = (k: string) => res.includes(k);
    const density = row.pop / Math.max(1000, geo.km2) * 1e6;
    const energy = clamp(0.35 + (has('crude') ? 0.6 : 0) + (has('natgas') ? 0.4 : 0) + (has('coal') ? 0.3 : 0) + (has('uranium') ? 0.15 : 0) + (row.region === 'me' && has('crude') ? 0.7 : 0), 0.1, 2.2);
    const food = clamp(0.7 + ['wheat', 'rice', 'corn', 'soy'].filter(has).length * 0.25 + (has('fish') ? 0.1 : 0) - Math.min(0.5, density / 1500) + (row.region === 'me' ? -0.3 : 0), 0.2, 2.2);
    const oil = has('crude') ? clamp((row.exp / 60) * (row.region === 'me' ? 1.4 : 0.8) + (row.region === 'me' ? 0.3 : 0), 0.1, 1) : 0;
    const potential = pc < 3000 ? 4.5 : pc < 12000 ? 3.4 : pc < 30000 ? 2.4 : 1.6;
    const inst = INST.get(row.iso);
    const c: Country = {
      id, iso: row.iso, name: row.name, capital: row.capital, region: row.region, flag: flagEmoji(row.iso), fc: [], alive: true, born: 0, died: -1, parent: -1, kind: 'state',
      capProv: geo.first + geo.cap, q: row.q, coast: geo.coast, km2: geo.km2,
      pop: row.pop, popG: popGrowthOf(row.iso, row.region), gdp: row.gdp, g: row.g, gTrend: clamp(0.5 * row.g + 0.5 * potential, -1, 7), cycle: row.g - potential, infl: clamp(row.infl, -2, 300),
      unemp: row.unemp, unemp0: clamp(row.unemp, 2, 25), debt: row.debt, rev: clamp(14 + tech * 0.25, 10, 45), deficit: 0, fx: 1, rating: RATING[row.rating] ?? 40, open: clamp(row.exp, 5, 200),
      ind: clamp(Math.log10(Math.max(1, row.gdp)) * 14 + nMfg * 5, 3, 100), tech, energy, food, res: [...res], oil, dmg: CONFLICT_ZONES.includes(row.iso) ? 0.15 : 0, refOut: 0, refIn: 0, policy: 'normal', crisis: 0, repar: 0,
      regime, dem: DEM_SCORE[regime] + r.range(-1, 1), stab: 0, appr: 0, milInf: 0, div: diversityOf(row.iso, row.region), relig: religionOf(row.iso), inst: inst ? inst.feat.join(',') : '',
      parties: [], gov: [], leader: -1, hosTitle: inst?.hos ?? '国家元首', hogTitle: inst?.hog === '=' ? (inst?.hos ?? '') : inst?.hog ?? '政府首脳', nextElec: -1, term: 4, elected: false,
      strat: new Array(STRATS.length).fill(1 / STRATS.length),
      act: 0, resv: 0, milex: 1.5, mtech: 0, mind: 0, ready: 70, morale: 65, inv: {}, nukes: 0, nukeProg: -1, weary: 0, mobil: 0, rnd: [], pw: { l: 0, s: 0, a: 0, t: 0 },
      sat: SATS[row.iso] ?? 0, cyber: 0, ew: 0, missile: 0, orgs: [], reasons: [], cas: 0, civCas: 0, cas0: 0, mx0: 0, act0: 0,
    };
    // 政治
    const ratingS = c.rating;
    c.stab = clamp(58 + (ratingS - 60) * 0.45 - c.div * 18 + (regime === 'oneparty' || regime === 'monarchy' ? 8 : 0), 15, 92);
    if (CONFLICT_ZONES.includes(row.iso)) c.stab = clamp(c.stab - 30, 8, 40);
    c.appr = clamp(45 + r.range(-10, 10) + (regime === 'oneparty' ? 15 : 0), 20, 80);
    c.milInf = { democracy: 6, flawed: 20, hybrid: 40, oneparty: 22, monarchy: 30, military: 85, theocracy: 35 }[regime] + (row.region === 'af' || row.region === 'la' ? 10 : 0);
    // 軍事
    const m = MIL.get(row.iso);
    let counts: Record<string, number>;
    if (m) {
      c.act = m.act; c.resv = m.res; c.milex = clamp((m.milex / Math.max(1, row.gdp)) * 100, 0.3, 40); c.nukes = m.nukes; counts = m.eq;
    } else {
      const share = ({ me: 3.5, eu: 1.5, af: 1.4, la: 1.0, ea: 1.5, sea: 1.4, sa: 2.2, ca: 1.3, na: 1.3, oc: 1.2 } as Record<string, number>)[row.region] ?? 1.3;
      c.milex = share;
      const mx = (row.gdp * share) / 100;
      c.act = Math.max(0.3, row.pop * 2.2 * (row.region === 'af' ? 0.8 : 1));
      c.resv = c.act * 0.6;
      const k = c.act / 10;
      const coastal = geo.coast > 0.05;
      counts = { tank: k * 25, ifv: k * 12, apc: k * 60, spg: k * 4, towed: k * 25, mlrs: k * 5, ad: k * 3, ftr: mx * 9, bmb: 0, trn: mx * 4 + 1, tnk: 0, aew: 0, heli: mx * 4, uav: mx * 1,
        cv: 0, dd: 0, cg: 0, ff: coastal ? mx * 0.5 : 0, fs: coastal ? mx * 1.5 + 1 : 0, ss: coastal && mx > 2 ? mx * 0.3 : 0, amph: 0, aux: coastal && mx > 1 ? 1 : 0 };
      c.q = row.q === 'A' ? 'B' : row.q; // 軍事は推定
    }
    void MIL_COLS;
    distributeInventory(w, c, counts);
    c.mtech = clamp(tech * 0.85 + Math.log10(1 + (row.gdp * c.milex) / 100) * 7, 5, 98);
    const originCount = WEAPONS.items.filter((x) => x.origin === row.iso).length;
    c.mind = clamp(c.ind * 0.5 + originCount * 3.5, 2, 100);
    c.cyber = clamp(c.mtech * 0.85, 0, 100); c.ew = clamp(c.mtech * 0.8, 0, 100);
    c.missile = clamp((c.nukes > 0 ? 50 : 0) + (['IR', 'KP', 'TR', 'KR', 'TW', 'SA', 'IL', 'IN', 'PK'].includes(row.iso) ? 35 : 0) + c.mtech * 0.2, 0, 100);
    c.ready = clamp(55 + c.mtech * 0.3 + r.range(-5, 5), 30, 92);
    if (['UA', 'RU', 'IL', 'KR', 'KP', 'TW', 'IN', 'PK'].includes(row.iso)) c.ready = clamp(c.ready + 8, 0, 95);
    if (['UA', 'RU', 'IL'].includes(row.iso)) { c.weary = row.iso === 'UA' ? 55 : 35; }
    c.mx0 = c.milex; c.act0 = c.act;
    w.c.push(c);
  }
  // 地域（州）の所有者
  w.prov = PROV.map((p) => ({ owner: idx.get(p.iso) ?? idx.get('CN')!, occ: -1, dmg: 0 }));
  // 政党・指導者・選挙
  for (const c of w.c) initPolitics(w, c);
  // 国際組織
  for (const s of ORG_SEEDS) {
    let members: number[];
    if (s.id === 'un') members = w.c.filter((c) => !UN_NON.includes(c.iso)).map((c) => c.id);
    else if (s.id === 'npt') members = w.c.filter((c) => !NPT_NON.includes(c.iso) && !UN_NON.includes(c.iso)).map((c) => c.id);
    else members = s.members.map((iso) => idx.get(iso)).filter((x): x is number => x !== undefined);
    const o: Org = { id: s.id, name: s.name, full: s.full, kind: s.kind, defense: s.defense, desc: s.desc, members, founded: s.founded, dissolved: -1, cohesion: s.kind === 'alliance' ? 75 : 60, real: true, lead: -1 };
    if (s.id === 'nato') o.lead = idx.get('US')!;
    if (s.id === 'csto') o.lead = idx.get('RU')!;
    if (s.id === 'sco' || s.id === 'brics') o.lead = idx.get('CN')!;
    w.orgs.push(o);
    for (const m of members) w.c[m].orgs.push(o.id);
  }
  for (const [a, b, kind, y] of PACT_SEEDS) {
    const ia = idx.get(a), ib = idx.get(b); if (ia === undefined || ib === undefined) continue;
    w.pacts.push({ id: w.nextIds.pact++, a: ia, b: ib, kind, since: dayOf(y), end: -1 });
  }
  for (const [a, b, s] of DISPUTE_SEEDS) { const ia = idx.get(a), ib = idx.get(b); if (ia !== undefined && ib !== undefined) w.disputes.push({ a: ia, b: ib, s, why: '領土・国境の問題（開始時点）' }); }
  // 開始時点の制裁（主要なものの概要）
  const sanc: [string, string, number][] = [['US', 'RU', 3], ['GB', 'RU', 3], ['FR', 'RU', 2], ['DE', 'RU', 2], ['JP', 'RU', 2], ['CA', 'RU', 2], ['AU', 'RU', 2], ['US', 'IR', 3], ['US', 'KP', 3], ['JP', 'KP', 3], ['KR', 'KP', 3], ['US', 'CU', 2], ['US', 'VE', 2], ['US', 'SY', 3], ['US', 'BY', 2], ['GB', 'IR', 2], ['US', 'MM', 1]];
  for (const [a, b, s] of sanc) { const ia = idx.get(a), ib = idx.get(b); if (ia !== undefined && ib !== undefined) w.sanc.push({ by: ia, t: ib, since: -365, sev: s, end: -1, why: '開始時点で続いている制裁（概要）' }); }
  // 関係
  const seeded = new Map<string, number>();
  for (const [a, b, v] of REL_SEEDS) { const ia = idx.get(a), ib = idx.get(b); if (ia !== undefined && ib !== undefined) seeded.set(`${Math.min(ia, ib)},${Math.max(ia, ib)}`, v); }
  for (let i = 0; i < w.c.length; i++) for (let j = i + 1; j < w.c.length; j++) {
    const base = baseRelation(w, i, j);
    const s = seeded.get(`${i},${j}`);
    const v = s ?? base + r.range(-6, 6);
    setRel(w, i, j, v);
    const hbv = s !== undefined ? s - base : 0;
    w.hb[i * CAP + j] = hbv; w.hb[j * CAP + i] = hbv;
    const d = w.disputes.find((x) => (x.a === i && x.b === j) || (x.a === j && x.b === i));
    setTen(w, i, j, clamp((d ? d.s * 0.5 : 0) + Math.max(0, -v) * 0.35, 0, 90));
  }
  for (const c of w.c) { initStrategy(w, c); computePower(w, c); }
  startConflicts(w, idx);
  updateTension(w);
  measure(w, w.c.filter((c) => c.alive && c.kind === 'state'));
  recordSeries(w);
  recordYear(w);
  snapshotYear(w);
  return w;
}

/** 関係の基準値：政治体制の近さ・同じ組織・同じ地域・条約・領土問題（歴史的な関係は hb に別に持つ） */
export interface RelCtx { w: World; d: number; orgW: Map<string, number>; pair: Map<number, number>; sets: Set<string>[] }
let CTX: RelCtx | null = null;
export function relCtx(w: World): RelCtx {
  if (CTX && CTX.w === w && CTX.d === w.day && CTX.sets.length === w.c.length) return CTX;
  const orgW = new Map<string, number>();
  for (const o of w.orgs) if (o.dissolved < 0 && o.id !== 'un' && o.id !== 'npt') orgW.set(o.id, o.kind === 'alliance' ? 32 : o.kind === 'security' || o.kind === 'econ' ? 12 : 5);
  const pair = new Map<number, number>();
  const add = (a: number, b: number, v: number) => { const k = Math.min(a, b) * CAP + Math.max(a, b); pair.set(k, (pair.get(k) ?? 0) + v); };
  for (const p of w.pacts) if (p.end < 0) add(p.a, p.b, p.kind === 'defense' ? 28 : p.kind === 'security' ? 16 : p.kind === 'trade' ? 8 : 4);
  for (const d of w.disputes) add(d.a, d.b, -d.s * 0.45);
  for (const s of w.sanc) if (s.end < 0) add(s.by, s.t, -10 * s.sev);
  CTX = { w, d: w.day, orgW, pair, sets: w.c.map((c) => new Set(c.orgs)) };
  return CTX;
}
export function baseRelation(w: World, i: number, j: number): number {
  const ctx = relCtx(w);
  const A = w.c[i], B = w.c[j];
  let v = 8 - Math.abs(A.dem - B.dem) * 1.6;
  if (A.region === B.region) v += 4;
  const sb = ctx.sets[j];
  for (const o of A.orgs) { const ow = ctx.orgW.get(o); if (ow && sb.has(o)) v += ow; }
  v += ctx.pair.get(Math.min(i, j) * CAP + Math.max(i, j)) ?? 0;
  if (A.relig === B.relig && A.relig !== 'x') v += 3;
  return clamp(v, -100, 100);
}
export function invalidateRelCtx() { CTX = null; }

/** 開始時点で続いている紛争（2026年12月の報道にもとづく概要）。ここから先はゲーム内の架空の展開 */
function startConflicts(w: World, idx: Map<string, number>) {
  const ru = idx.get('RU'), ua = idx.get('UA');
  if (ru !== undefined && ua !== undefined) {
    // 開始時点でロシアが実際に支配している地域（概略。州の一部だけの支配も州全体として扱う）
    const OCC = ['クリミア自治共和国', 'セヴァストポリ市', 'ルハーンシク州', 'ドネツィク州'];
    const uaP = w.prov.map((p, i) => (p.owner === ua ? i : -1)).filter((i) => i >= 0);
    const occd = uaP.filter((i) => OCC.includes(PROV[i].n));
    const front = uaP.filter((i) => ['ザポリージャ州', 'ヘルソン州', 'ハルキウ州'].includes(PROV[i].n));
    const fallback = uaP.slice().sort((a, b) => PROV[b].x - PROV[a].x);
    const x = declareWar(w, ru, ua, 'interstate', '2022年2月から続く戦争（開始時点の状況）', 'territory', front.length ? front : fallback.slice(0, 2));
    x.name = 'ロシア・ウクライナ戦争';
    x.start = dayOf(2022, 2, 24);
    for (const i of occd.length ? occd : fallback.slice(0, 1)) w.prov[i].occ = ru;
    x.log = [{ d: x.start, t: '2022年2月、ロシアがウクライナへの全面侵攻を開始（現実の出来事）' }, { d: 0, t: 'ゲーム開始：ここから先の展開はすべてゲーム内の架空の出来事' }];
    w.c[ua].weary = 55; w.c[ru].weary = 35; w.c[ua].mobil = 1; w.c[ru].mobil = 0.6;
  }
  for (const iso of ['SD', 'MM']) {
    const id = idx.get(iso); if (id === undefined) continue;
    startCivilWar(w, w.c[id], 'civil');
    const x = w.wars[w.wars.length - 1];
    x.start = dayOf(iso === 'SD' ? 2023 : 2021, iso === 'SD' ? 4 : 2, iso === 'SD' ? 15 : 1);
    x.log = [{ d: x.start, t: iso === 'SD' ? '2023年4月に始まった内戦（現実の出来事の概要）' : '2021年2月の政変以降の内戦（現実の出来事の概要）' }, { d: 0, t: 'ゲーム開始：ここから先の展開はすべてゲーム内の架空の出来事' }];
    w.c[x.rebel].name = iso === 'SD' ? 'スーダン反政府勢力（ゲーム上の総称）' : 'ミャンマー反軍政勢力（ゲーム上の総称）';
    x.name = `${w.c[id].name}内戦`;
  }
  w.news = []; w.major = []; w.popups = []; w.newsSeq = 0;
  w.hist = [{ d: 0, t: 'ゲーム開始（2027年1月1日）。開始時点で続いている紛争：ロシア・ウクライナ戦争、スーダン内戦、ミャンマー内戦。ここから先はすべて架空の未来', k: [], cat: '世界' }];
  w.stats = { wars: 0, ww: 0, coups: 0, revos: 0, civil: 0, newStates: 0, gone: 0, elections: 0, nukeCrises: 0, alliances: 0 };
}

function initPolitics(w: World, c: Country) {
  const r = rng(w, 'init');
  const inst = INST.get(c.iso);
  const rows = PARTIES.get(c.iso);
  const parties: Party[] = [];
  if (rows && rows.length) {
    const tot = rows.reduce((t, p) => t + p.seats, 0) || 1;
    for (const p of rows) {
      if (p.seats <= 0) continue;
      parties.push({ id: p.id, name: p.ja, short: p.short, color: p.color, share: p.seats / tot, e: p.pos[0] ?? 0, s: p.pos[1] ?? 0, n: p.pos[2] ?? 0, d: p.pos[4] ?? 0, born: p.founded, real: true });
    }
    c.gov = rows.filter((p) => p.stance === 'g' || p.stance === 'c').map((p) => p.id);
    if (!c.gov.length && parties.length) c.gov = [parties.reduce((b, p) => (p.share > b.share ? p : b)).id];
  } else {
    // 政党の資料がない国：体制に合わせた「勢力（推定）」
    const g = (id: string, name: string, share: number, e: number, n: number, d: number, color: string): Party => ({ id, name, short: name.slice(0, 4), color, share, e, s: 0, n, d, born: 0, real: false });
    if (c.regime === 'oneparty') parties.push(g('RUL', '支配政党', 1, -0.5, 0.8, 0.8, '#B23A3A'));
    else if (c.regime === 'hybrid') parties.push(g('RUL', '与党勢力（推定）', 0.66, 0.2, 0.8, 0.8, '#8A6D3B'), g('OPP', '野党勢力（推定）', 0.34, 0, -0.3, -0.2, '#3B6E8A'));
    else if (c.regime === 'democracy' || c.regime === 'flawed') parties.push(g('CR', '中道右派勢力（推定）', 0.42, 0.8, 0.5, 0.6, '#3B5E8A'), g('CL', '中道左派勢力（推定）', 0.4, -0.7, -0.4, -0.3, '#A0453A'), g('OT', 'その他の勢力（推定）', 0.18, 0, 0.6, 0.2, '#7A7A7A'));
    c.gov = parties.length ? [parties[0].id] : [];
  }
  c.parties = parties;
  // 選挙の予定
  const electoral = c.regime === 'democracy' || c.regime === 'flawed' || c.regime === 'hybrid';
  c.elected = electoral;
  if (electoral && inst) {
    const presidential = inst.feat.includes('R') || inst.feat.includes('S');
    const presTerm = +(inst.pres.split(':')[0]) || 0;
    const lowTerm = +(inst.lower.split(':')[3]) || 4;
    c.term = presidential && presTerm ? presTerm : lowTerm;
    let next = presidential && presTerm ? ym(inst.lastPres) + presTerm * 365 : ym(inst.nextLower);
    if (!Number.isFinite(next)) next = r.int(c.term * 365);
    while (next < 30) next += c.term * 365;
    c.nextElec = Math.round(next);
  } else if (electoral) { c.term = 4; c.nextElec = 60 + r.int(4 * 365); }
  // 指導者：開始時点の実在の人物（能力値なし）。資料がない国は架空の人物で始める
  const L = LEADERS.get(c.iso);
  const execIsHog = inst ? inst.feat.includes('P') && !inst.feat.includes('R') && inst.hog !== '=' : false;
  const realName = L ? (execIsHog ? L.hog : L.hos) : '';
  if (realName && !/^天皇|^国王|チャールズ3世/.test(realName)) c.leader = realLeader(w, c, realName, execIsHog ? c.hogTitle : c.hosTitle);
  else if (L && L.hog && L.hog !== L.hos) c.leader = realLeader(w, c, L.hog, c.hogTitle);
  else c.leader = makeLeader(w, c, '開始時点（架空の人物）', 0);
}

function initStrategy(w: World, c: Country) {
  const s: Record<string, number> = { hegemon: 0.02, expand: 0.05, defense: 0.2, econ: 0.3, neutral: 0.1, isolation: 0.03, multilat: 0.15, regional: 0.1 };
  const gdpRank = [...w.c].sort((a, b) => b.gdp - a.gdp).findIndex((x) => x.id === c.id);
  if (gdpRank < 3) { s.hegemon += 0.35; s.regional += 0.15; }
  else if (gdpRank < 12) s.regional += 0.25;
  if (c.regime === 'democracy') s.multilat += 0.25;
  if (c.regime === 'oneparty' || c.regime === 'military') { s.defense += 0.1; s.expand += 0.05; }
  const disputes = w.disputes.filter((d) => d.a === c.id || d.b === c.id).reduce((t, d) => t + d.s, 0);
  s.expand += Math.min(0.3, disputes / 300);
  if (c.pop < 10 && gdppc(c) > 20000) { s.econ += 0.2; s.neutral += 0.1; }
  const P: Record<string, Record<string, number>> = {
    US: { hegemon: 0.6, multilat: 0.2 }, CN: { hegemon: 0.45, regional: 0.3, econ: 0.25 }, RU: { expand: 0.45, regional: 0.35, hegemon: 0.15 }, IN: { regional: 0.4, econ: 0.3 },
    JP: { defense: 0.4, econ: 0.3, multilat: 0.3 }, DE: { econ: 0.4, multilat: 0.4 }, FR: { multilat: 0.35, regional: 0.25 }, GB: { multilat: 0.3, defense: 0.2 },
    IR: { regional: 0.45, expand: 0.25 }, IL: { defense: 0.6 }, TR: { regional: 0.45 }, SA: { regional: 0.4 }, KP: { isolation: 0.6, defense: 0.4 },
    CH: { neutral: 0.8 }, AT: { neutral: 0.6 }, IE: { neutral: 0.6 }, PK: { defense: 0.4, regional: 0.2 }, KR: { defense: 0.4, econ: 0.3 }, TW: { defense: 0.6 },
    UA: { defense: 0.7 }, PL: { defense: 0.5 }, BR: { regional: 0.3, econ: 0.3, neutral: 0.2 }, EG: { regional: 0.3 }, ID: { neutral: 0.3, econ: 0.3 },
    SG: { econ: 0.5, neutral: 0.3 }, VN: { defense: 0.4, econ: 0.3 }, MM: { isolation: 0.3 }, CU: { isolation: 0.3 }, VE: { isolation: 0.2, expand: 0.1 },
  };
  for (const [k, v] of Object.entries(P[c.iso] ?? {})) s[k] += v;
  const tot = STRATS.reduce((t, k) => t + s[k], 0);
  c.strat = STRATS.map((k) => s[k] / tot);
}
export { rel };
