// 画面のための読み取り（世界の状態は変えない）。Web Worker の中で呼ばれ、結果だけを画面に送る。
import type { World, Country, War } from './types';
import { REGIME_NAME, STRATS, STRAT_NAME, WAR_TYPE_NAME } from './types';
import { activeWars, warsOf, provLabel, isGreat, neighborsOf } from './war';
import { leaderOf } from './politics';
import { tensionLabel, disputeOf } from './diplomacy';
import { fmtDate, yearOf } from './calendar';
import { rel, ten, alive, gdppc, rleDecode } from './util';
import { CATS, CAT_KEYS, REGION_NAME, RES_NAME, DOMAIN_NAME, PROV, TERRAIN, MIL, ROW_BY_ISO } from './static';
import { catCount, unitPower, weaponMap } from './military';
import { threats, warDesire } from './ai';
import { occupiedShare } from './econ';
import { RELIGION_NAME } from '../data/world_seed';
import { DOCTRINES, UNI_STAGES, doctrineOf, doctrineWeights } from './unify';

const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;

/** 地図の色分けと一覧に使う、国ごとの要約 */
export interface CRow {
  id: number; iso: string; name: string; flag: string; fc: string[]; alive: boolean; kind: string; parent: number; region: string;
  gdp: number; pop: number; g: number; pc: number; pw: number; pl: number; ps: number; pa: number; milex: number; stab: number; appr: number;
  regime: string; dem: number; weary: number; dmg: number; war: number; ten: number; bloc: string; oil: number; res: number; infl: number; debt: number;
  nukes: number; tech: number; leader: string; occ: number; cas: number; strat: string; q: string; died: number; doc: string; fed: number; nm0: string;
}
export function countryRows(w: World): CRow[] {
  const blocOf = (c: Country) => {
    const d = w.orgs.filter((o) => o.dissolved < 0 && o.defense && o.members.includes(c.id)).sort((a, b) => b.members.length - a.members.length)[0];
    return d ? d.id : '';
  };
  const atW = new Set<number>(); const rebelW = new Set<number>();
  for (const x of activeWars(w)) for (const id of [...x.a, ...x.b]) { atW.add(id); if (x.rebel >= 0) rebelW.add(id); }
  return w.c.map((c) => {
    let tt = 0; let n = 0;
    if (c.alive) {
      const vals: number[] = [];
      for (const o of w.c) if (o.alive && o.id !== c.id) vals.push(ten(w, c.id, o.id));
      vals.sort((a, b) => b - a); for (let i = 0; i < Math.min(3, vals.length); i++) { tt += vals[i]; n++; }
    }
    const L = leaderOf(w, c);
    const si = c.strat.indexOf(Math.max(...c.strat));
    return {
      id: c.id, iso: c.iso, name: c.name, flag: c.flag, fc: c.fc, alive: c.alive, kind: c.kind, parent: c.parent, region: c.region,
      gdp: r1(c.gdp), pop: r2(c.pop), g: r1(c.g), pc: Math.round(gdppc(c)), pw: Math.round(c.pw.t), pl: Math.round(c.pw.l), ps: Math.round(c.pw.s), pa: Math.round(c.pw.a),
      milex: r2(c.milex), stab: Math.round(c.stab), appr: Math.round(c.appr), regime: c.regime, dem: r1(c.dem), weary: Math.round(c.weary), dmg: r2(c.dmg),
      war: atW.has(c.id) ? (rebelW.has(c.id) ? 2 : 1) : 0, ten: n ? Math.round(tt / n) : 0, bloc: blocOf(c), oil: r2(c.oil), res: c.res.length, infl: r1(c.infl), debt: Math.round(c.debt),
      nukes: Math.round(c.nukes), tech: Math.round(c.tech), leader: L?.name ?? '', occ: c.alive ? r2(occupiedShare(w, c.id)) : 0, cas: Math.round(c.cas + c.civCas), strat: STRAT_NAME[STRATS[si]], q: c.q, died: c.died,
      doc: c.alive && c.kind === 'state' ? DOCTRINES[doctrineOf(w, c)].n : '', fed: c.fed ?? 0, nm0: c.nm0 ?? '',
    };
  });
}

export interface WarRow {
  id: number; name: string; type: string; typeName: string; start: number; startS: string; end: number; endS: string; a: number[]; b: number[];
  sup: number[]; fronts: { p: number; att: string; prog: number; by: number }[]; ww: boolean; nuke: number; talks: string; result: string; mil: number; civ: number; refugees: number; days: number;
}
export function warRow(w: World, x: War): WarRow {
  return {
    id: x.id, name: x.name, type: x.type, typeName: WAR_TYPE_NAME[x.type], start: x.start, startS: fmtDate(x.start), end: x.end, endS: x.end >= 0 ? fmtDate(x.end) : '',
    a: x.a, b: x.b, sup: x.sup.map((s) => s.c), fronts: x.fronts.map((f) => ({ p: f.p, att: f.att, prog: r2(f.prog), by: f.by })), ww: x.ww, nuke: x.nuke,
    talks: x.talks.st === 'ceasefire' ? '停戦中' : x.talks.st === 'talks' ? '停戦交渉中' : '戦闘中', result: x.result?.text ?? '',
    mil: Math.round(x.loss.a.mil + x.loss.b.mil), civ: Math.round(x.civ), refugees: Math.round(x.refugees), days: (x.end >= 0 ? x.end : w.day) - x.start,
  };
}

/** 毎フレーム送る世界の要約 */
export function frame(w: World, newsSince: number) {
  const st = alive(w).filter((c) => c.kind === 'state');
  const news = w.news.filter((n) => n.d >= 0).slice(-Math.min(w.news.length, Math.max(0, w.newsSeq - newsSince)));
  return {
    day: w.day, date: fmtDate(w.day), year: yearOf(w.day), seed: w.seed, name: w.name,
    g: { ...w.g, tLabel: tensionLabel(w.g.tension) },
    states: st.length, wars: activeWars(w).length, worldWar: activeWars(w).some((x) => x.ww),
    stats: w.stats, newsSeq: w.newsSeq,
    news: news.slice(-60).map((n) => ({ ...n, ds: fmtDate(n.d) })),
    owners: w.prov.map((p) => p.owner), occ: w.prov.map((p) => p.occ), pdmg: w.prov.map((p) => r2(p.dmg)),
    countries: countryRows(w),
    activeWars: activeWars(w).map((x) => warRow(w, x)),
    crises: w.crises.map((c) => ({ a: c.a, b: c.b, due: c.due, why: c.why })),
    orgs: w.orgs.filter((o) => o.dissolved < 0).map((o) => ({ id: o.id, name: o.name, defense: o.defense, members: o.members, real: o.real })),
    uni: uniBrief(w),
  };
}
/** 世界統一の要約（上部の表示・地図） */
export function uniBrief(w: World) {
  const U = w.uni; const L = w.c[U.lead];
  return { stage: U.stage, stageName: UNI_STAGES[U.stage].n, share: r2(U.share), pshare: r2(U.pshare), lead: U.lead, leadName: L?.name ?? '', done: U.done, doneS: U.done >= 0 ? fmtDate(U.done) : '' };
}
/** 世界統一の画面：段階・上位の国家・統合の記録・最大の国家の人口の割合の推移 */
export function uniView(w: World) {
  const U = w.uni;
  const st = alive(w).filter((c) => c.kind === 'state');
  const wp = alive(w).reduce((t, c) => t + c.pop, 0) || 1;
  const nprov = new Map<number, number>(); for (const p of w.prov) nprov.set(p.owner, (nprov.get(p.owner) ?? 0) + 1);
  const top = st.slice().sort((a, b) => b.pop - a.pop).slice(0, 12).map((c) => {
    const d = doctrineWeights(w, c); const k = doctrineOf(w, c);
    return { id: c.id, name: c.name, nm0: c.nm0 ?? '', share: r2(c.pop / wp), prov: nprov.get(c.id) ?? 0, fed: c.fed ?? 0, doc: DOCTRINES[k].n, dw: { conquest: r2(d.conquest), federation: r2(d.federation), regional: r2(d.regional), passive: r2(d.passive) } };
  });
  const docCount: Record<string, number> = {};
  for (const c of st) { const n = DOCTRINES[doctrineOf(w, c)].n; docCount[n] = (docCount[n] ?? 0) + 1; }
  const series = w.snaps.map((s) => { let tot = 0, mx = 0, n = 0; for (const c of s.c) if (c.alive) { tot += c.pop; mx = Math.max(mx, c.pop); n++; } return { y: s.y, share: r2(tot ? mx / tot : 0), n: s.states ?? n }; });
  return {
    ...uniBrief(w), merges: U.merges, conquests: U.conquests, states: st.length, provs: w.prov.length,
    stages: UNI_STAGES.map((x, i) => ({ i, n: x.n, d: x.d, at: x.at, reached: i <= U.best })),
    doctrines: Object.entries(DOCTRINES).map(([k, v]) => ({ k, n: v.n, d: v.d, count: docCount[v.n] ?? 0 })),
    top, series, log: U.log.slice().reverse().slice(0, 200).map((l) => ({ ds: fmtDate(l.d), t: l.t })),
  };
}
export type Frame = ReturnType<typeof frame>;

/** 選んだ国から見た各国との関係（外交モードの地図） */
export function relRow(w: World, id: number) {
  return w.c.map((o) => (o.alive && o.id !== id ? Math.round(rel(w, id, o.id)) : 0));
}

const YEAR = (d: number) => yearOf(d);
export function countryDetail(w: World, id: number) {
  const c = w.c[id]; if (!c) return null;
  const L = leaderOf(w, c);
  const leaders = w.leaders.filter((l) => l.c === id).slice(-30).reverse().map((l) => ({ name: l.name, title: l.title, real: l.real, party: l.party, from: fmtDate(l.from), to: l.to >= 0 ? fmtDate(l.to) : '', how: l.how, end: l.end, tr: l.tr, sex: l.sex, age: l.born ? YEAR(w.day) - l.born : 0 }));
  const wm = weaponMap(w);
  const inv = Object.entries(c.inv).map(([wid, n]) => { const x = wm.get(wid)!; return x ? { id: wid, name: x.ja || x.name, cat: x.cat, catName: CATS[x.cat][0], gen: x.gen, n: Math.round(n), fict: x.fict, origin: x.origin } : null; })
    .filter((x): x is NonNullable<typeof x> => !!x && x.n > 0).sort((a, b) => CAT_KEYS.indexOf(a.cat) - CAT_KEYS.indexOf(b.cat) || b.n - a.n);
  const cats = CAT_KEYS.map((k) => ({ k, name: CATS[k][0], dom: DOMAIN_NAME[CATS[k][1]], n: Math.round(catCount(w, c, k)) })).filter((x) => x.n > 0);
  const th = c.alive ? threats(w, c).slice(0, 5).map((t) => ({ id: t.id, v: r2(t.v) })) : [];
  const relList = alive(w).filter((o) => o.id !== id).map((o) => ({ id: o.id, v: Math.round(rel(w, id, o.id)), t: Math.round(ten(w, id, o.id)), d: disputeOf(w, id, o.id) }));
  relList.sort((a, b) => b.v - a.v);
  const wd = c.alive ? neighborsOf(w, id).concat(th.map((t) => t.id)).filter((v, i, a) => a.indexOf(v) === i && w.c[v].alive && w.c[v].kind === 'state').map((o) => { const d = warDesire(w, c, w.c[o]); return { id: o, v: r2(d.v), why: d.why }; }).sort((a, b) => b.v - a.v).slice(0, 5) : [];
  const ser = w.ser.cm[id] ?? {}; const sy = w.ser.cy[id] ?? {};
  const row = ROW_BY_ISO.get(c.iso); const mil = MIL.get(c.iso);
  const provs = w.prov.map((p, i) => ({ i, p })).filter(({ p }) => p.owner === id || p.occ === id).map(({ i, p }) => ({ i, label: provLabel(w, i), owner: p.owner, occ: p.occ, dmg: r2(p.dmg), terr: TERRAIN[PROV[i].terr].n, s: r2(PROV[i].s) }));
  return {
    id, iso: c.iso, name: c.name, flag: c.flag, fc: c.fc, capital: c.capital, region: REGION_NAME[c.region] ?? c.region, alive: c.alive, kind: c.kind, born: c.born, died: c.died, diedS: c.died >= 0 ? fmtDate(c.died) : '', parent: c.parent, q: c.q,
    km2: Math.round(c.km2), pop: r2(c.pop), popG: r2(c.popG), gdp: r1(c.gdp), pc: Math.round(gdppc(c)), g: r1(c.g), infl: r1(c.infl), unemp: r1(c.unemp), debt: Math.round(c.debt), deficit: r1(c.deficit), rating: Math.round(c.rating),
    fx: r2(c.fx), open: Math.round(c.open), ind: Math.round(c.ind), tech: Math.round(c.tech), energy: r2(c.energy), food: r2(c.food), res: c.res.map((r) => RES_NAME[r] ?? r), oil: r2(c.oil), dmg: r2(c.dmg), policy: c.policy, crisis: c.crisis > 0,
    refOut: r2(c.refOut), refIn: r2(c.refIn), repar: r2(c.repar),
    regime: c.regime, regimeName: REGIME_NAME[c.regime], dem: r1(c.dem), stab: Math.round(c.stab), appr: Math.round(c.appr), milInf: Math.round(c.milInf), div: r2(c.div), relig: RELIGION_NAME[c.relig] ?? c.relig, inst: c.inst,
    parties: c.parties.map((p) => ({ name: p.name, short: p.short, color: p.color, share: r1(p.share * 100), real: p.real, gov: c.gov.includes(p.id) })).sort((a, b) => b.share - a.share),
    leader: L ? { name: L.name, title: L.title, real: L.real, party: L.party, from: L.from <= 0 ? '' : fmtDate(L.from), tr: L.tr, sex: L.sex, age: L.born ? YEAR(w.day) - L.born : 0 } : null,
    leaders, nextElec: c.elected && c.nextElec >= 0 ? fmtDate(c.nextElec) : '', elected: c.elected,
    strat: STRATS.map((s, i) => ({ k: s, name: STRAT_NAME[s], v: r2(c.strat[i]) })).sort((a, b) => b.v - a.v),
    doc: c.alive && c.kind === 'state' ? { ...DOCTRINES[doctrineOf(w, c)], w: doctrineWeights(w, c) } : null, fed: c.fed ?? 0, nm0: c.nm0 ?? '',
    act: Math.round(c.act), resv: Math.round(c.resv), milex: r2(c.milex), mbud: r1(c.gdp * c.milex / 100), mtech: Math.round(c.mtech), mind: Math.round(c.mind), ready: Math.round(c.ready), morale: Math.round(c.morale),
    nukes: Math.round(c.nukes), nukeProg: Math.round(c.nukeProg), weary: Math.round(c.weary), mobil: r2(c.mobil), pw: { l: Math.round(c.pw.l), s: Math.round(c.pw.s), a: Math.round(c.pw.a), t: Math.round(c.pw.t) },
    sat: c.sat, cyber: Math.round(c.cyber), ew: Math.round(c.ew), missile: Math.round(c.missile), cats, inv,
    rnd: c.rnd.map((p) => ({ name: p.name, cat: CATS[p.cat]?.[0] ?? p.cat, gen: p.gen, prog: Math.round(p.prog * 100) })),
    orgs: c.orgs.map((o) => { const x = w.orgs.find((y) => y.id === o); return x ? { id: o, name: x.name, defense: x.defense } : null; }).filter(Boolean),
    pacts: w.pacts.filter((p) => p.end < 0 && (p.a === id || p.b === id)).map((p) => ({ with: p.a === id ? p.b : p.a, kind: p.kind, since: YEAR(p.since) })),
    sancOn: w.sanc.filter((s) => s.end < 0 && s.t === id).map((s) => ({ by: s.by, sev: s.sev, why: s.why })), sancBy: w.sanc.filter((s) => s.end < 0 && s.by === id).map((s) => ({ t: s.t, sev: s.sev, why: s.why })),
    threats: th, warDesire: wd, friends: relList.slice(0, 8), rivals: relList.slice(-8).reverse(),
    disputes: w.disputes.filter((d) => d.a === id || d.b === id).map((d) => ({ with: d.a === id ? d.b : d.a, s: Math.round(d.s), why: d.why })),
    wars: w.wars.filter((x) => x.a.includes(id) || x.b.includes(id) || x.sup.some((s) => s.c === id)).slice(-20).reverse().map((x) => warRow(w, x)),
    cas: Math.round(c.cas), civCas: Math.round(c.civCas), reasons: c.reasons.slice().reverse().map((r) => ({ d: fmtDate(r.d), cat: r.cat, t: r.t })),
    great: isGreat(w, id), provs,
    ser: { d: w.ser.cmd.map((d) => d), ...ser }, yser: { y: w.ser.yd, ...sy },
    news: w.news.filter((n) => n.k.includes(id)).slice(-40).reverse().map((n) => ({ ...n, ds: fmtDate(n.d) })),
    src: { econ: row ? `世界銀行など（Meridian の国データ、基準年2023、品質 ${row.q}）` : 'ゲーム内で成立した国', mil: mil ? `軍事データの品質 ${mil.q}（IISS・SIPRI などの公開資料の概数）` : '公開資料が乏しいため経済規模から推定' },
  };
}
export type CountryDetail = NonNullable<ReturnType<typeof countryDetail>>;

export function warDetail(w: World, id: number) {
  const x = w.wars.find((y) => y.id === id); if (!x) return null;
  const side = (ids: number[], k: 'a' | 'b') => ({
    ids, pw: Math.round(ids.reduce((t, i) => t + w.c[i].pw.t, 0)), loss: Math.round(x.loss[k].mil),
    eq: Object.entries(x.loss[k].eq).map(([cat, n]) => ({ cat: CATS[cat]?.[0] ?? cat, n: Math.round(n) })).filter((e) => e.n > 0).sort((a, b) => b.n - a.n),
    weary: Math.round(ids.reduce((t, i) => t + w.c[i].weary, 0) / Math.max(1, ids.length)),
  });
  const occA = w.prov.map((p, i) => (x.b.includes(p.owner) && x.a.includes(p.occ) ? i : -1)).filter((i) => i >= 0);
  const occB = w.prov.map((p, i) => (x.a.includes(p.owner) && x.b.includes(p.occ) ? i : -1)).filter((i) => i >= 0);
  return {
    ...warRow(w, x), cause: x.cause, aim: x.aim.kind, aimProvs: x.aim.provs.map((p) => provLabel(w, p)),
    A: side(x.a, 'a'), B: side(x.b, 'b'), joined: x.joined.map((j) => ({ c: j.c, side: j.side, d: fmtDate(j.d), role: j.role })),
    supD: x.sup.map((s) => ({ c: s.c, side: s.side, since: fmtDate(s.since) })),
    stat: x.stat.map((s) => ({ d: s.d, ap: Math.round(s.ap), bp: Math.round(s.bp), ao: s.ao, bo: s.bo, aw: Math.round(s.aw), bw: Math.round(s.bw) })),
    log: x.log.map((l) => ({ d: fmtDate(l.d), t: l.t })), occA: occA.map((p) => provLabel(w, p)), occB: occB.map((p) => provLabel(w, p)),
    frontsD: x.fronts.map((f) => ({ label: provLabel(w, f.p), att: f.att, prog: Math.round(f.prog * 100), terr: TERRAIN[PROV[f.p].terr].n })),
    med: x.talks.med >= 0 ? w.c[x.talks.med].name : '', econ: r1(x.econ),
  };
}
export type WarDetail = NonNullable<ReturnType<typeof warDetail>>;

export function warList(w: World) {
  return w.wars.slice().reverse().map((x) => warRow(w, x));
}

/** 兵器図鑑：型式ごとの保有国と総数 */
export function weaponList(w: World) {
  const tot = new Map<string, { n: number; users: { id: number; n: number }[] }>();
  for (const c of w.c) if (c.alive) for (const [id, n] of Object.entries(c.inv)) {
    if (n < 0.5) continue;
    const e = tot.get(id) ?? { n: 0, users: [] }; e.n += n; e.users.push({ id: c.id, n: Math.round(n) }); tot.set(id, e);
  }
  return w.weapons.map((x) => {
    const e = tot.get(x.id);
    return {
      id: x.id, name: x.name, ja: x.ja, cat: x.cat, catName: CATS[x.cat][0], dom: DOMAIN_NAME[CATS[x.cat][1]], origin: x.origin, gen: x.gen, year: x.year, q: x.q, cost: x.cost, fict: x.fict,
      by: x.by >= 0 ? w.c[x.by]?.name ?? '' : '', power: r1(unitPower(x)), n: Math.round(e?.n ?? 0), users: (e?.users ?? []).sort((a, b) => b.n - a.n).slice(0, 12), generic: x.id.startsWith('gen_'),
    };
  });
}
export function armsTrade(w: World) {
  const wm = weaponMap(w);
  return w.armsTrade.slice(-80).reverse().map((t) => ({ d: fmtDate(t.d), from: t.from, to: t.to, name: wm.get(t.id)?.ja || wm.get(t.id)?.name || t.id, n: Math.round(t.n), v: r1(t.v) }));
}
export function militaryRank(w: World) {
  return alive(w).filter((c) => c.kind === 'state').sort((a, b) => b.pw.t - a.pw.t).slice(0, 40).map((c) => ({
    id: c.id, pw: Math.round(c.pw.t), l: Math.round(c.pw.l), s: Math.round(c.pw.s), a: Math.round(c.pw.a), act: Math.round(c.act), milex: r2(c.milex), bud: r1(c.gdp * c.milex / 100), mtech: Math.round(c.mtech), nukes: Math.round(c.nukes), mind: Math.round(c.mind),
  }));
}

export function diplomacyView(w: World) {
  const orgs = w.orgs.map((o) => ({ id: o.id, name: o.name, full: o.full, kind: o.kind, defense: o.defense, desc: o.desc, members: o.members.filter((m) => w.c[m]?.alive), founded: o.founded, dissolved: o.dissolved, cohesion: Math.round(o.cohesion), real: o.real, lead: o.lead }));
  const pacts = w.pacts.filter((p) => p.end < 0 && p.kind !== 'trade').map((p) => ({ a: p.a, b: p.b, kind: p.kind, since: YEAR(p.since) }));
  const tradeN = w.pacts.filter((p) => p.end < 0 && p.kind === 'trade').length;
  const sanc = w.sanc.filter((s) => s.end < 0).map((s) => ({ by: s.by, t: s.t, sev: s.sev, why: s.why, since: fmtDate(s.since) }));
  const disputes = w.disputes.map((d) => ({ a: d.a, b: d.b, s: Math.round(d.s), why: d.why })).sort((a, b) => b.s - a.s);
  const crises = w.crises.map((c) => ({ a: c.a, b: c.b, why: c.why, due: fmtDate(c.due), level: r2(c.level) }));
  // 最も緊張の高い組み合わせ
  const cs = alive(w).filter((c) => c.kind === 'state');
  const pairs: { a: number; b: number; t: number; r: number }[] = [];
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) { const t = ten(w, cs[i].id, cs[j].id); if (t > 25) pairs.push({ a: cs[i].id, b: cs[j].id, t: Math.round(t), r: Math.round(rel(w, cs[i].id, cs[j].id)) }); }
  pairs.sort((a, b) => b.t - a.t);
  const truces = w.truces.map((t) => ({ a: t.a, b: t.b, until: fmtDate(t.until) }));
  return { orgs, pacts, tradeN, sanc, disputes, crises, hot: pairs.slice(0, 25), truces, tension: { v: Math.round(w.g.tension), label: tensionLabel(w.g.tension), parts: w.g.tensionParts } };
}
export function relationPair(w: World, a: number, b: number) {
  return { rel: Math.round(rel(w, a, b)), ten: Math.round(ten(w, a, b)), disp: disputeOf(w, a, b) };
}

export function economyView(w: World) {
  const cs = alive(w).filter((c) => c.kind === 'state');
  const top = [...cs].sort((a, b) => b.gdp - a.gdp).slice(0, 30).map((c) => ({ id: c.id, gdp: r1(c.gdp), g: r1(c.g), infl: r1(c.infl), unemp: r1(c.unemp), debt: Math.round(c.debt), pc: Math.round(gdppc(c)), crisis: c.crisis > 0, policy: c.policy, rating: Math.round(c.rating) }));
  const crisis = cs.filter((c) => c.crisis > 0).map((c) => c.id);
  const rec = cs.filter((c) => c.g < 0).length;
  return { g: w.g, ser: { d: w.ser.m, ...w.ser.g }, top, crisis, recession: rec, states: cs.length };
}

export function newsView(w: World, minSev: number, cat: string, limit = 300) {
  return w.news.filter((n) => n.s >= minSev && (!cat || n.c === cat)).slice(-limit).reverse().map((n) => ({ ...n, ds: fmtDate(n.d) }));
}

/** ランキング（今の値と、毎年の記録） */
export const RANK_KEYS: Record<string, [string, string]> = {
  gdp: ['GDP', '十億ドル'], pc: ['1人あたりGDP', 'ドル'], g: ['経済成長率', '%'], pop: ['人口', '百万人'], pw: ['総合軍事力', '指数'], pl: ['陸軍力', '指数'], ps: ['海軍力', '指数'], pa: ['空軍力', '指数'],
  mbud: ['軍事費', '十億ドル'], milex: ['軍事費の対GDP比', '%'], stab: ['政治の安定', '0〜100'], appr: ['支持率', '%'], tech: ['技術力', '0〜100'], weary: ['戦争疲弊', '0〜100'], debt: ['政府債務', '対GDP%'], infl: ['インフレ率', '%'], nukes: ['核弾頭', '発'], km2: ['領土', '万km²'], cas: ['戦争の犠牲者（累計）', '人'],
};
export function rankings(w: World, key: string) {
  const cs = alive(w).filter((c) => c.kind === 'state');
  const val = (c: Country): number => key === 'pc' ? gdppc(c) : key === 'pw' ? c.pw.t : key === 'pl' ? c.pw.l : key === 'ps' ? c.pw.s : key === 'pa' ? c.pw.a : key === 'mbud' ? c.gdp * c.milex / 100 : key === 'km2' ? c.km2 / 1e4 : key === 'cas' ? c.cas + c.civCas : (c as unknown as Record<string, number>)[key] ?? 0;
  const list = cs.map((c) => ({ id: c.id, v: val(c) })).sort((a, b) => b.v - a.v).slice(0, 50).map((x, i) => ({ ...x, v: r2(x.v), rank: i + 1 }));
  // 上位10か国の毎年の推移（記録がある指標だけ）
  const yk = key === 'pc' || key === 'km2' || key === 'cas' || key === 'nukes' ? '' : key;
  const series = yk ? list.slice(0, 10).map((x) => ({ id: x.id, v: w.ser.cy[x.id]?.[yk] ?? [] })) : [];
  return { key, label: RANK_KEYS[key]?.[0] ?? key, unit: RANK_KEYS[key]?.[1] ?? '', list, years: w.ser.yd, series };
}

export function historyView(w: World) {
  return {
    hist: w.hist.slice(-600).reverse().map((h) => ({ ...h, ds: fmtDate(h.d) })),
    years: w.snaps.map((s) => s.y), ser: { d: w.ser.m, ...w.ser.g }, stats: w.stats,
    wars: w.wars.map((x) => ({ id: x.id, name: x.name, type: WAR_TYPE_NAME[x.type], s: YEAR(x.start), e: x.end >= 0 ? YEAR(x.end) : -1, dead: Math.round(x.loss.a.mil + x.loss.b.mil + x.civ) })),
    gone: w.c.filter((c) => !c.alive && c.kind === 'state').map((c) => ({ id: c.id, name: c.name, died: fmtDate(c.died) })),
    born: w.c.filter((c) => c.born > 0 && c.kind === 'state').map((c) => ({ id: c.id, name: c.name, born: fmtDate(c.born), parent: c.parent })),
  };
}
export function snapshot(w: World, y: number) {
  const s = w.snaps.find((x) => x.y === y); if (!s) return null;
  return { y: s.y, owners: rleDecode(s.ow), c: s.c, wars: s.wars.map((id) => w.wars.find((x) => x.id === id)?.name ?? ''), orgs: s.orgs, tension: s.tension, states: s.states, g: s.g };
}

/** 世界線の要約（比較用に端末へ保存する） */
export function worldline(w: World) {
  const g = w.ser.g;
  const pick = (a: number[] | undefined) => (a ?? []).filter((_, i) => i % 3 === 0);
  return {
    seed: w.seed, name: w.name, day: w.day, date: fmtDate(w.day), stats: w.stats,
    ser: { tension: pick(g.tension), wgdp: pick(g.wgdp), wars: pick(g.wars), states: pick(g.states), wg: pick(g.wg) },
    top: alive(w).filter((c) => c.kind === 'state').sort((a, b) => b.pw.t - a.pw.t).slice(0, 5).map((c) => c.name),
    major: w.hist.filter((h) => /世界大戦|核|消滅|独立|併合|統合/.test(h.t)).slice(-12).map((h) => ({ ds: fmtDate(h.d), t: h.t })),
  };
}
export type Worldline = ReturnType<typeof worldline>;

export function compare(w: World, ids: number[]) {
  return ids.filter((id) => w.c[id]).map((id) => {
    const c = w.c[id];
    return { id, name: c.name, flag: c.flag, gdp: r1(c.gdp), pc: Math.round(gdppc(c)), pop: r2(c.pop), g: r1(c.g), pw: Math.round(c.pw.t), milex: r2(c.milex), stab: Math.round(c.stab), appr: Math.round(c.appr), regime: REGIME_NAME[c.regime], tech: Math.round(c.tech), nukes: Math.round(c.nukes), debt: Math.round(c.debt), weary: Math.round(c.weary), ser: w.ser.cy[id] ?? {} };
  });
}
export function regionName(r: string) { return REGION_NAME[r] ?? r; }
export { warsOf };
