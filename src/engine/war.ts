// 戦争・戦況・終戦・戦後処理・内戦・独立・新国家の誕生・核危機（抽象的な人道・経済危機として扱う）。
// 戦闘は国と抽象的な地域（州）の単位で、集約した戦力で計算する（兵士や部隊を個別に動かさない）。
import type { World, Country, War, WarType, Front } from './types';
import { WAR_TYPE_NAME } from './types';
import { PROV, PROV_ADJ, TERRAIN, GEO, PROV_SPEED, PROV_W } from './static';
import { T } from './tuning';
import { clamp, rng, news, reason, addRel, addTen, rel, alive, distKm, CAP, gdppc } from './util';
import { applyEquipLoss, computePower, sendAid } from './military';
import { fmtDate, yearOf } from './calendar';
import { setRegime, changeLeader, makeLeader, leaderOf } from './politics';
import { doctrineWeights, mergeInto } from './unify';

export const activeWars = (w: World) => w.wars.filter((x) => x.end < 0);
export const warsOf = (w: World, id: number) => w.wars.filter((x) => x.end < 0 && (x.a.includes(id) || x.b.includes(id)));
export const atWar = (w: World, id: number) => w.wars.some((x) => x.end < 0 && (x.a.includes(id) || x.b.includes(id)));
export const sideOf = (x: War, id: number): 'a' | 'b' | '' => (x.a.includes(id) ? 'a' : x.b.includes(id) ? 'b' : '');
export const ctrl = (w: World, p: number) => (w.prov[p].occ >= 0 ? w.prov[p].occ : w.prov[p].owner);
export const enemies = (w: World, a: number, b: number) => w.wars.some((x) => x.end < 0 && ((x.a.includes(a) && x.b.includes(b)) || (x.a.includes(b) && x.b.includes(a))));

function warName(w: World, type: WarType, A: Country, B: Country): string {
  let n: string;
  if (type === 'civil') n = `${A.name}内戦`;
  else if (type === 'independence') n = `${B.name}独立戦争`;
  else if (type === 'border') n = `${A.name}・${B.name}国境紛争`;
  else n = `${A.name}・${B.name}戦争`;
  if (w.wars.some((x) => x.name === n)) n += `（${yearOf(w.day)}年）`;
  return n;
}

export function declareWar(w: World, a: number, b: number, type: WarType, cause: string, aimKind: string, aimProvs: number[]): War {
  const A = w.c[a], B = w.c[b];
  const x: War = {
    id: w.nextIds.war++, name: warName(w, type, A, B), type, start: w.day, end: -1, cause, a: [a], b: [b], sup: [], joined: [{ c: a, side: 'a', d: w.day, role: '開戦国' }, { c: b, side: 'b', d: w.day, role: '被攻撃国' }],
    aim: { kind: aimKind, provs: aimProvs }, fronts: [], stat: [], loss: { a: { mil: 0, eq: {} }, b: { mil: 0, eq: {} } }, civ: 0, refugees: 0, econ: 0,
    talks: { st: 'none', since: w.day, med: -1 }, result: null, log: [], ww: false, nuke: 0, rebel: -1, lastMove: w.day,
  };
  w.wars.push(x);
  w.stats.wars++;
  x.log.push({ d: w.day, t: `${A.name}が${B.name}に対して軍事行動を開始（${cause}）` });
  const big = A.pw.t + B.pw.t > 4e5 || A.gdp + B.gdp > 2000;
  news(w, type === 'border' && !big ? 3 : big ? 5 : 4, '戦争', `${x.name}が勃発：${A.name}が${B.name}に宣戦（${cause}）`, [a, b], x.id);
  reason(A, w.day, '戦争', `${B.name}への開戦を決断：${cause}`);
  reason(B, w.day, '戦争', `${A.name}の攻撃を受け、防衛戦争に入った`);
  addRel(w, a, b, -40); addTen(w, a, b, 40);
  for (const c of [A, B]) { c.policy = 'war'; c.mobil = Math.max(c.mobil, 0.5); }
  B.appr = clamp(B.appr + 8, 0, 100); // 攻撃を受けた国の結束
  // 国際社会の反応：侵略に対する関係の悪化
  for (const o of alive(w)) {
    if (o.id === a || o.id === b) continue;
    const ally = rel(w, o.id, a) > 50;
    if (!ally) addRel(w, o.id, a, type === 'border' ? -3 : -8 * (o.strat[6] * 3 + 0.5));
  }
  return x;
}

export function joinWar(w: World, x: War, id: number, side: 'a' | 'b', role: string) {
  if (x.a.includes(id) || x.b.includes(id)) return;
  x[side].push(id);
  x.sup = x.sup.filter((s) => s.c !== id);
  x.joined.push({ c: id, side, d: w.day, role });
  const c = w.c[id];
  c.policy = 'war'; c.mobil = Math.max(c.mobil, 0.3);
  const other = side === 'a' ? x.b : x.a;
  for (const e of other) { addRel(w, id, e, -35); addTen(w, id, e, 35); }
  x.log.push({ d: w.day, t: `${c.name}が参戦（${role}）` });
  news(w, c.pw.t > 2e5 || c.gdp > 1000 ? 5 : 3, '戦争', `${c.name}が${x.name}に参戦（${side === 'a' ? w.c[x.a[0]].name : w.c[x.b[0]].name}側・${role}）`, [id, ...x.a.slice(0, 1), ...x.b.slice(0, 1)], x.id);
  classify(w, x);
}
export function support(w: World, x: War, id: number, side: 'a' | 'b') {
  if (x.sup.some((s) => s.c === id) || x.a.includes(id) || x.b.includes(id)) return;
  x.sup.push({ c: id, side, since: w.day });
  const lead = w.c[side === 'a' ? x.a[0] : x.b[0]];
  x.log.push({ d: w.day, t: `${w.c[id].name}が${lead.name}への軍事援助を開始` });
  news(w, w.c[id].gdp > 1000 ? 3 : 2, '戦争', `${w.c[id].name}が${x.name}で${lead.name}への軍事援助を表明`, [id, lead.id], x.id);
  classify(w, x);
}

/** 戦争の種類の見直し（参戦国の数・地域・大国の関与） */
function classify(w: World, x: War) {
  if (x.type === 'civil' || x.type === 'independence') {
    const gpA = x.sup.filter((s) => s.side === 'a' && isGreat(w, s.c)).length, gpB = x.sup.filter((s) => s.side === 'b' && isGreat(w, s.c)).length;
    if (gpA && gpB && !x.name.includes('代理')) { x.type = 'proxy'; x.log.push({ d: w.day, t: '大国が双方を支援し、代理戦争の様相に' }); news(w, 4, '戦争', `${x.name}が大国の代理戦争の様相に`, [...x.a, ...x.b], x.id); }
    return;
  }
  const all = [...x.a, ...x.b];
  const regions = new Set(all.map((i) => w.c[i].region));
  const gpA = x.a.filter((i) => isGreat(w, i)).length, gpB = x.b.filter((i) => isGreat(w, i)).length;
  let t: WarType = x.type;
  if (gpA >= 2 && gpB >= 2 && (regions.size >= 3 || all.length >= 10)) t = 'world';
  else if (all.length >= 5 && regions.size >= 2) t = 'multinational';
  else if (all.length >= 3) t = regions.size === 1 ? 'regional' : 'multinational';
  else if (x.type === 'border' && w.day - x.start > 240) t = 'interstate';
  if (t !== x.type) {
    const old = x.type;
    x.type = t;
    if (t === 'world' && !x.ww) {
      x.ww = true; w.stats.ww++; w.g.ww++;
      const nth = ['第三次', '第四次', '第五次', '第六次'][w.g.ww - 1] ?? `第${w.g.ww + 2}次`;
      x.log.push({ d: w.day, t: `戦争が世界規模に拡大し、${nth}世界大戦となった` });
      x.name = `${nth}世界大戦（${x.name}）`;
      news(w, 5, '戦争', `${nth}世界大戦：${x.name}が複数の大国を巻き込む世界規模の戦争に拡大`, all, x.id);
    } else {
      x.log.push({ d: w.day, t: `${WAR_TYPE_NAME[old]}から${WAR_TYPE_NAME[t]}に拡大` });
      news(w, 4, '戦争', `${x.name}が${WAR_TYPE_NAME[t]}に拡大（参戦 ${all.length}か国）`, all, x.id);
    }
  }
}
let greatCache: { w: World | null; d: number; set: Set<number> } = { w: null, d: -1, set: new Set() };
export function isGreat(w: World, id: number) {
  if (greatCache.d !== w.day || greatCache.w !== w) {
    const s = alive(w).filter((c) => c.kind === 'state').sort((a, b) => b.pw.t - a.pw.t).slice(0, 8).map((c) => c.id);
    greatCache = { w, d: w.day, set: new Set(s) };
  }
  return greatCache.set.has(id);
}

/** 内戦・独立戦争を始める：反政府勢力を「国」に準じた勢力として作る */
export function startCivilWar(w: World, c: Country, kind: 'civil' | 'independence') {
  const r = rng(w, 'war');
  if (w.c.length >= CAP - 2) return;
  const own = w.prov.map((p, i) => (p.owner === c.id && p.occ < 0 ? i : -1)).filter((i) => i >= 0 && i !== c.capProv);
  // 首都から遠い地域から1〜半分を反政府勢力が押さえる
  const cap = PROV[c.capProv];
  own.sort((a, b) => dist2(PROV[b], cap) - dist2(PROV[a], cap));
  const n = own.length ? Math.max(1, Math.min(own.length, Math.round(own.length * r.range(0.15, 0.45)))) : 0;
  const taken = own.slice(0, n);
  const reb = makeEntity(w, c, taken, kind === 'independence' ? 'independence' : 'rebel');
  const type: WarType = kind === 'independence' ? 'independence' : 'civil';
  const x = declareWar(w, reb.id, c.id, type, kind === 'independence' ? '分離独立を求める武装蜂起' : '政府の正統性をめぐる武装蜂起', kind === 'independence' ? 'independence' : 'regime', taken);
  x.rebel = reb.id;
  x.name = kind === 'independence' ? `${reb.name.replace(/（.*$/, '')}独立戦争` : `${c.name}内戦`;
  if (w.wars.filter((y) => y.name === x.name).length > 1) x.name += `（${yearOf(w.day)}年）`;
  w.stats.civil++;
  c.stab = clamp(c.stab - 10, 0, 100);
}
function dist2(a: { x: number; y: number }, b: { x: number; y: number }) { return (a.x - b.x) ** 2 + (a.y - b.y) ** 2; }

/** 反政府勢力・新国家を作る（親の国から地域を移す） */
function makeEntity(w: World, parent: Country, provs: number[], kind: 'rebel' | 'independence' | 'state'): Country {
  const r = rng(w, 'war');
  const id = w.c.length;
  const share = provShare(w, parent.id, provs);
  const dir = dirName(parent, provs);
  const n = w.nextIds.iso++;
  const name = kind === 'rebel' ? `${parent.name}反政府勢力` : kind === 'independence' ? `${stateName(parent, dir, r.pick(['共和国', '人民共和国', '自由国', '連邦共和国']))}（独立派）` : stateName(parent, dir, r.pick(['共和国', '民主共和国', '連邦']));
  const e: Country = JSON.parse(JSON.stringify(parent));
  Object.assign(e, {
    id, iso: `X${String(n).padStart(2, '0')}`, name, flag: '', fc: [hsl(r.next()), hsl(r.next()), hsl(r.next())], alive: true, born: w.day, died: -1, parent: parent.id,
    kind: kind === 'state' ? 'state' : 'rebel', capProv: provs[0] ?? parent.capProv, q: 'G', capital: provs.length ? `${dir}の拠点都市（架空）` : '（拠点なし）',
    pop: parent.pop * share, gdp: parent.gdp * share * 0.7, inv: {}, nukes: 0, nukeProg: -1, rnd: [], orgs: [], reasons: [], cas: 0, civCas: 0, refOut: 0, refIn: 0, repar: 0, crisis: 0,
    weary: 0, mobil: 1, policy: 'war', regime: kind === 'state' ? 'flawed' : 'military', dem: kind === 'state' ? 5 : -5, parties: [], gov: [], elected: kind === 'state', nextElec: kind === 'state' ? w.day + 730 : -1,
    stab: 45, appr: 55, sat: 0, km2: parent.km2 * share,
  });
  // 反政府勢力の戦力：親の装備の一部（離反）
  const frac = kind === 'rebel' ? r.range(0.15, 0.35) : r.range(0.1, 0.25);
  for (const [k, v] of Object.entries(parent.inv)) { const d = v * frac; e.inv[k] = d; parent.inv[k] = v - d; }
  e.act = parent.act * frac; parent.act *= 1 - frac; e.resv = parent.resv * frac;
  parent.pop -= e.pop; parent.gdp -= e.gdp / 0.7 * 0.7;
  parent.km2 -= e.km2;
  for (const p of provs) w.prov[p].owner = id;
  w.c.push(e);
  // 関係：親とは敵対、それ以外は親との関係を少し引き継ぐ
  for (const o of w.c) {
    if (o.id === id) continue;
    w.rel[id * w.cap + o.id] = w.rel[o.id * w.cap + id] = o.id === parent.id ? -90 : clamp(-rel(w, o.id, parent.id) * 0.3 + r.range(-10, 10), -60, 60);
    w.ten[id * w.cap + o.id] = w.ten[o.id * w.cap + id] = o.id === parent.id ? 90 : 10;
  }
  e.leader = makeLeader(w, e, kind === 'state' ? '新国家の初代指導者' : '武装勢力の指導者', kind === 'state' ? 0 : 2);
  computePower(w, e); computePower(w, parent);
  if (kind !== 'rebel') { w.stats.newStates += kind === 'state' ? 1 : 0; }
  return e;
}
function hsl(v: number) { return `hsl(${Math.round(v * 360)} 45% 45%)`; }
/** 新しい国の架空の名前（親の国名＋方角＋体制の名前。例：「スーダン北部共和国」） */
function stateName(parent: Country, dir: string, suffix: string) {
  const base = parent.name.replace(/（.*$/, '').replace(/(反政府勢力|反軍政勢力)$/, '').replace(/(民主共和国|人民共和国|連邦共和国|共和国|王国|連邦|国)$/, '');
  return `${base}${dir ? dir + '部' : ''}${suffix}`;
}
function dirName(c: Country, provs: number[]) {
  if (!provs.length) return '';
  const cx = provs.reduce((t, p) => t + PROV[p].x, 0) / provs.length, cy = provs.reduce((t, p) => t + PROV[p].y, 0) / provs.length;
  const g = GEO.countries[c.iso] ?? GEO.countries[w0iso(c)];
  const dx = cx - (g?.cx ?? cx), dy = cy - (g?.cy ?? cy);
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? '東' : '西';
  return dy > 0 ? '南' : '北';
}
function w0iso(c: Country) { return c.iso; }
export function provShare(w: World, owner: number, provs: number[]) {
  const all = w.prov.map((p, i) => (p.owner === owner ? i : -1)).filter((i) => i >= 0);
  const tot = all.reduce((t, i) => t + PROV_W[i], 0) || 1;
  return provs.reduce((t, i) => t + PROV_W[i], 0) / tot;
}

// ===== 毎日の戦況 =====
interface SideStr { land: number; air: number; sea: number; act: number; ids: number[] }
function sideStrength(w: World, ids: number[], lead: number, x: War): SideStr {
  let land = 0, air = 0, sea = 0, act = 0;
  for (const id of ids) {
    const c = w.c[id];
    const n = warsOf(w, id).length || 1;
    const near = id === lead || distKm(w, id, lead) < 2500 ? 1 : 0.45; // 遠い同盟国は派遣できる戦力が限られる（補給の抽象指標）
    const supply = clamp(0.55 + Math.log10(1 + c.gdp) * 0.12 + c.ind / 400, 0.4, 1.25);
    const k = (near * supply * (1 - c.weary / 260) * (0.75 + c.morale / 260)) / n;
    land += c.pw.l * k; air += c.pw.a * k; sea += c.pw.s * k; act += c.act * k;
  }
  // 支援国の援助（装備・資金）は戦力を少し上げる
  for (const s of x.sup) if ((s.side === 'a') === (lead === x.a[0])) land *= 1.04;
  return { land, air, sea, act, ids };
}

export function warDay(w: World, x: War) {
  if (x.end >= 0 || !x.a.length || !x.b.length) return;
  const r = rng(w, 'war');
  const A = sideStrength(w, x.a, x.a[0], x), B = sideStrength(w, x.b, x.b[0], x);
  if (w.day % 7 === x.id % 7 || !x.fronts.length) refreshFronts(w, x, A, B);
  const nA = x.fronts.filter((f) => f.att === 'a').length, nB = x.fronts.filter((f) => f.att === 'b').length;
  const nF = x.fronts.length;
  for (const f of [...x.fronts]) {
    const att = f.att === 'a' ? A : B, def = f.att === 'a' ? B : A;
    const na = Math.max(1, f.att === 'a' ? nA : nB), nd = Math.max(1, nF);
    const airA = att.air * 0.35 * (1 - Math.min(0.6, def.land > 0 ? 0 : 0)), airD = def.air * 0.35;
    let sa = (att.land + airA) / na, sd = (def.land + airD) / nd * 1.4;
    const terr = TERRAIN[PROV[f.p].terr].d;
    sd *= T.defenseBonus * terr;
    if (f.by < 0) sa *= 0.3; // 上陸作戦は不利
    if (x.rebel >= 0 && f.att === 'b') sd *= 1.5; // 反政府勢力のゲリラ戦（政府軍の掃討は時間がかかる）
    // 不確実性：その日の運・指揮・天候など（対数正規）
    const luck = Math.exp(r.norm() * 0.3);
    const ratio = (sa * luck) / Math.max(1, sd);
    f.prog += T.frontSpeed * PROV_SPEED[f.p] * Math.tanh(Math.log(Math.max(1e-3, ratio)) * 0.6) + r.norm() * 0.004;
    if (f.prog >= 1) {
      const owner = w.prov[f.p].owner;
      const sideIds = f.att === 'a' ? x.a : x.b;
      const taker = f.by >= 0 && sideIds.includes(f.by) ? f.by : sideIds[0];
      // 自国の地域の解放なら占領を解く
      if (sideIds.includes(owner)) { w.prov[f.p].occ = -1; x.log.push({ d: w.day, t: `${w.c[owner].name}が${provLabel(w, f.p)}を奪還` }); }
      else { w.prov[f.p].occ = taker; x.log.push({ d: w.day, t: `${w.c[taker].name}が${provLabel(w, f.p)}を制圧` }); }
      if (f.p === w.c[owner].capProv && !sideIds.includes(owner)) news(w, 5, '戦争', `${x.name}：${w.c[owner].name}の首都 ${w.c[owner].capital} が陥落`, [owner, taker], x.id);
      else if (r.chance(0.5)) news(w, 3, '戦争', `${x.name}：${w.c[f.att === 'a' ? x.a[0] : x.b[0]].name}が${provLabel(w, f.p)}を${sideIds.includes(owner) ? '奪還' : '制圧'}`, [owner, taker], x.id);
      x.lastMove = w.day;
      x.fronts = x.fronts.filter((y) => y !== f);
    } else if (f.prog <= -0.6) { x.fronts = x.fronts.filter((y) => y !== f); }
  }
  // 損害（兵員・装備・民間人・難民・インフラ）
  const intensity = nF ? Math.sqrt(nF) : 0.18; // 戦線がなければ空爆・ミサイル・海上の戦闘のみ
  const strA = A.land + A.air * 0.5 + 1, strB = B.land + B.air * 0.5 + 1;
  const base = T.casualtyRate * Math.min(A.act, B.act) * 1000 * intensity;
  const casA = base * ((2 * strB) / (strA + strB)) * Math.exp(r.norm() * 0.2), casB = base * ((2 * strA) / (strA + strB)) * Math.exp(r.norm() * 0.2);
  applyCas(w, x, x.a, casA, 'a', strB / (strA + strB), intensity);
  applyCas(w, x, x.b, casB, 'b', strA / (strA + strB), intensity);
  // 民間人・難民：戦線の地域の人口に比例
  for (const f of x.fronts) {
    const owner = w.prov[f.p].owner; const c = w.c[owner];
    const ppop = c.pop * provShare(w, owner, [f.p]) * 1e6;
    const urban = PROV[f.p].terr === 4 ? 3 : 1;
    const civ = ppop * 2.5e-6 * urban;
    const ref = Math.min(ppop * 0.0012, c.pop * 1e6 * 0.002);
    x.civ += civ; c.civCas += civ; c.pop = Math.max(0.001, c.pop - (civ + ref) / 1e6);
    x.refugees += ref; c.refOut += ref / 1e6;
    w.prov[f.p].dmg = clamp(w.prov[f.p].dmg + 0.002, 0, 1);
    c.dmg = clamp(c.dmg + 0.00012 * urban, 0, 0.9);
    const host = neighborsOf(w, owner).find((n) => !atWar(w, n));
    if (host !== undefined) w.c[host].refIn += ref / 1e6;
  }
  if (!nF) {
    // 空爆・ミサイル：インフラの損害（戦力の差に応じて）
    const ka = (A.air + A.sea * 0.3) / (A.air + A.sea * 0.3 + B.air + B.sea * 0.3 + 1);
    for (const id of x.b) w.c[id].dmg = clamp(w.c[id].dmg + 0.00015 * ka, 0, 0.9);
    for (const id of x.a) w.c[id].dmg = clamp(w.c[id].dmg + 0.00015 * (1 - ka), 0, 0.9);
  }
  for (const id of [...x.a, ...x.b]) x.econ += w.c[id].gdp * 0.00012 * (1 + w.c[id].dmg * 3);
}
function applyCas(w: World, x: War, ids: number[], cas: number, side: 'a' | 'b', enemyShare: number, intensity: number) {
  const tot = ids.reduce((t, id) => t + w.c[id].act, 0) || 1;
  for (const id of ids) {
    const c = w.c[id];
    const k = c.act / tot;
    const d = cas * k;
    c.act = Math.max(0.1, c.act - d / 1000);
    c.pop = Math.max(0.001, c.pop - d / 1e6);
    c.cas += d;
    x.loss[side].mil += d;
    applyEquipLoss(w, c, 'land', 0.0006 * intensity * enemyShare * k * 2, x.loss[side].eq);
    applyEquipLoss(w, c, 'air', 0.00015 * Math.max(0.5, intensity) * enemyShare * k * 2, x.loss[side].eq);
    if (c.coast > 0.05) applyEquipLoss(w, c, 'sea', 0.00006 * enemyShare * k * 2, x.loss[side].eq);
  }
}
const nbCache = { w: null as World | null, d: -1, m: new Map<number, number[]>() };
/** 隣国（同じ日の中では結果を使い回す。日が変わるか領土が変わると計算し直す） */
export function neighborsOf(w: World, id: number): number[] {
  if (nbCache.w !== w || nbCache.d !== w.day) { nbCache.w = w; nbCache.d = w.day; nbCache.m.clear(); }
  const hit = nbCache.m.get(id); if (hit) return hit;
  const res = neighborsCalc(w, id); nbCache.m.set(id, res); return res;
}
export function invalidateNeighbors() { nbCache.d = -1; }
function neighborsCalc(w: World, id: number): number[] {
  const set = new Set<number>();
  for (let p = 0; p < w.prov.length; p++) {
    if (w.prov[p].owner !== id) continue;
    for (const q of PROV_ADJ[p]) { const o = w.prov[q].owner; if (o !== id && w.c[o]?.alive) set.add(o); }
  }
  return [...set];
}
export function provLabel(w: World, p: number) {
  const s = PROV[p]; const owner = w.c[w.prov[p].owner];
  const g = GEO.countries[s.iso];
  if (!g || g.p.length === 1) return owner.name;
  if (s.n) return s.n; // 実在の行政区画の名前（日本なら都道府県）
  if (p === owner.capProv) return `${owner.name}の首都圏`;
  const dx = s.x - g.cx, dy = s.y - g.cy;
  const dir = Math.abs(dx) > Math.abs(dy) * 1.5 ? (dx > 0 ? '東部' : '西部') : Math.abs(dy) > Math.abs(dx) * 1.5 ? (dy > 0 ? '南部' : '北部') : `${dy > 0 ? '南' : '北'}${dx > 0 ? '東' : '西'}部`;
  return `${w.c[PROV_OWNER0(w, p)]?.name ?? owner.name}${dir}`;
}
function PROV_OWNER0(w: World, p: number) { const iso = PROV[p].iso; return w.c.findIndex((c) => c.iso === iso); }

/** 戦線の選び直し：攻める側は敵が押さえる隣接地域、上陸は海軍の優勢が必要 */
function refreshFronts(w: World, x: War, A: SideStr, B: SideStr) {
  const r = rng(w, 'war');
  for (const side of ['a', 'b'] as const) {
    const S = side === 'a' ? A : B, E = side === 'a' ? B : A;
    const mine = new Set(side === 'a' ? x.a : x.b), theirs = new Set(side === 'a' ? x.b : x.a);
    const cur = x.fronts.filter((f) => f.att === side);
    const ratio = (S.land + S.air * 0.4 + 1) / (E.land + E.air * 0.4 + 1);
    const want = ratio > 1.6 ? 3 : ratio > 1.1 ? 2 : ratio > 0.75 ? 1 : 0;
    if (cur.length >= want) continue;
    const cand: { p: number; score: number; by: number }[] = [];
    for (let p = 0; p < w.prov.length; p++) {
      const cp = ctrl(w, p);
      if (!theirs.has(cp) || x.fronts.some((f) => f.p === p)) continue;
      let by = -1;
      for (const q of PROV_ADJ[p]) if (mine.has(ctrl(w, q))) { by = ctrl(w, q); break; }
      if (by < 0) continue;
      const liberation = mine.has(w.prov[p].owner) ? 3 : 0;
      const aim = x.aim.provs.includes(p) && side === 'a' ? 2 : 0;
      const capital = p === w.c[w.prov[p].owner].capProv ? 1 : 0;
      cand.push({ p, by, score: 1 + liberation + aim + capital + r.next() });
    }
    // 上陸作戦：陸の接点がなく、海軍が優勢で揚陸能力がある
    if (!cand.length && S.sea > E.sea * 1.5 && [...mine].some((id) => (w.c[id].inv.wasp ?? 0) + (w.c[id].inv.type075 ?? 0) + (w.c[id].inv.mistral ?? 0) + (w.c[id].inv.ivan ?? 0) + (w.c[id].inv.dokdo ?? 0) + (w.c[id].inv.lst ?? 0) > 0 || w.c[id].pw.s > 3e4)) {
      for (let p = 0; p < w.prov.length; p++) {
        if (!theirs.has(ctrl(w, p)) || !PROV[p].coast) continue;
        if (x.aim.provs.length && side === 'a' && !x.aim.provs.includes(p) && r.chance(0.7)) continue;
        cand.push({ p, by: -1, score: r.next() + (x.aim.provs.includes(p) ? 2 : 0) });
      }
    }
    cand.sort((a, b) => b.score - a.score);
    for (const c of cand.slice(0, want - cur.length)) x.fronts.push({ p: c.p, att: side, prog: 0, by: c.by });
  }
}

// ===== 毎月の戦争 =====
export function warMonth(w: World, x: War) {
  if (x.end >= 0 || !x.a.length || !x.b.length) return; // 同じ日にほかの処理で終わった戦争
  const r = rng(w, 'war');
  const A = w.c[x.a[0]], B = w.c[x.b[0]];
  const occOf = (ids: number[]) => { let n = 0, t = 0; for (let p = 0; p < w.prov.length; p++) if (ids.includes(w.prov[p].owner)) { t++; if (w.prov[p].occ >= 0) n++; } return t ? n / t : 0; };
  const ao = occOf(x.a), bo = occOf(x.b);
  x.stat.push({ d: w.day, ap: x.a.reduce((t, i) => t + w.c[i].pw.t, 0), bp: x.b.reduce((t, i) => t + w.c[i].pw.t, 0), ao, bo, aw: A.weary, bw: B.weary });
  if (x.stat.length > 600) x.stat.splice(0, x.stat.length - 600);
  // 戦争疲弊
  const years = (w.day - x.start) / 365;
  for (const id of [...x.a, ...x.b]) {
    const c = w.c[id];
    const monthCas = Math.max(0, c.cas - c.cas0);
    c.cas0 = c.cas;
    const own = occupiedOwn(w, id);
    c.weary = clamp(c.weary + 0.45 + (monthCas / Math.max(1, c.pop * 1e6)) * 5000 + own * 6 + (c.g < 0 ? 0.4 : 0) + c.dmg * 2 + (years > T.maxWarYears ? 2.5 : 0) - (c.regime === 'oneparty' || c.regime === 'military' ? 0.2 : 0), 0, 100);
    c.morale = clamp(c.morale + (x.lastMove > w.day - 30 ? 0 : -0.3) - c.weary * 0.01 + 0.3, 10, 100);
    if (c.weary > 60 && c.mobil < 1 && !c.reasons.some((y) => y.d > w.day - 300 && y.t.includes('総動員'))) { /* 疲弊が大きいと動員は限界 */ }
    else if (c.weary < 50 && (own > 0.05 || years > 0.5)) { c.mobil = 1; if (!c.reasons.some((y) => y.d > w.day - 365 && y.t.includes('動員'))) reason(c, w.day, '軍事', '戦況の悪化を受けて予備役の動員を拡大'); }
  }
  // 支援国の援助
  for (const s of x.sup) {
    const d = w.c[s.c], to = w.c[s.side === 'a' ? x.a[0] : x.b[0]];
    if (!d.alive || !to.alive) continue;
    const v = sendAid(w, d, to, 0.002 * (rel(w, d.id, to.id) / 60));
    to.morale = clamp(to.morale + 0.3, 0, 100);
    if (v > 0) x.econ += v;
  }
  // 参戦・支援の判断（同盟の義務・関係・利益）
  considerJoin(w, x);
  // 核危機
  nuclearCheck(w, x, ao, bo);
  // 終戦の判断
  endCheck(w, x, ao, bo, r.next());
  for (const id of [...x.a, ...x.b]) computePower(w, w.c[id]);
}
/** 占領されている割合（地域の人口の重みで。首都圏など人口の多い地域ほど重い） */
function occupiedOwn(w: World, id: number) { let n = 0, t = 0; for (let p = 0; p < w.prov.length; p++) if (w.prov[p].owner === id) { const s = PROV_W[p] + 0.002; t += s; if (w.prov[p].occ >= 0) n += s; } return t ? n / t : 0; }

/** 同盟国・友好国が参戦・支援するかを決める */
function considerJoin(w: World, x: War) {
  const r = rng(w, 'war');
  if (x.type === 'civil' || x.type === 'independence' || x.type === 'proxy') {
    // 内戦：大国は支援（代理戦争）を検討
    for (const c of alive(w)) {
      if (c.kind !== 'state' || x.a.includes(c.id) || x.b.includes(c.id) || x.sup.some((s) => s.c === c.id) || !isGreat(w, c.id)) continue;
      const ra = rel(w, c.id, x.a[0]), rb = rel(w, c.id, x.b[0]);
      if (Math.max(ra, rb) > 45 && Math.abs(ra - rb) > 50 && r.chance(0.04 * (c.strat[0] + c.strat[7]) * 4)) support(w, x, c.id, ra > rb ? 'a' : 'b');
    }
    return;
  }
  for (const side of ['a', 'b'] as const) {
    const lead = side === 'a' ? x.a[0] : x.b[0];
    const enemyLead = side === 'a' ? x.b[0] : x.a[0];
    for (const c of alive(w)) {
      if (c.kind !== 'state' || x.a.includes(c.id) || x.b.includes(c.id)) continue;
      // 相互防衛の義務（攻撃を受けた側の同盟国）
      const pact = side === 'b' && hasDefense(w, c.id, lead);
      const ra = rel(w, c.id, lead), re = rel(w, c.id, enemyLead);
      if (ra < 30 && !pact) continue;
      if (re > 30) continue;
      const L = leaderOf(w, c);
      const hawk = L?.tr ? L.tr.hawk / 100 : 0.5;
      const risk = enemyNuclear(w, side === 'a' ? x.b : x.a) && c.nukes === 0 && !pact ? 0.4 : 1;
      const distF = distKm(w, c.id, lead) < 3000 ? 1 : 0.5;
      const weary = 1 - c.weary / 100;
      let p = (pact ? 0.35 * orgCohesion(w, c.id, lead) : 0) + Math.max(0, ra - 50) / 400 + Math.max(0, -re - 40) / 300;
      p *= (0.5 + hawk) * risk * distF * weary * (c.strat[4] > 0.3 ? 0.2 : 1) * (c.strat[5] > 0.3 ? 0.2 : 1);
      if (atWar(w, c.id)) p *= 0.3;
      if (r.chance(clamp(p, 0, 0.6))) {
        joinWar(w, x, c.id, side, pact ? '同盟の相互防衛義務' : '友好国への支援のための参戦');
        reason(c, w.day, '戦争', pact ? `同盟国 ${w.c[lead].name} への攻撃に対し、相互防衛義務に基づいて参戦` : `友好国 ${w.c[lead].name} を支援するため参戦（${w.c[enemyLead].name}との対立）`);
      } else if (ra > 45 && !x.sup.some((s) => s.c === c.id) && c.gdp > 100 && r.chance(0.12 * (1 + c.strat[6]))) {
        support(w, x, c.id, side);
        reason(c, w.day, '外交', `${w.c[lead].name} への軍事援助を決定（直接の参戦は避ける）`);
      }
    }
  }
}
const linkCache = { w: null as World | null, key: '', m: new Map<number, Map<number, number>>() };
/** 防衛義務（2）・安全保障協力（1）の相手。条約・同盟が変わると作り直す */
export function links(w: World, id: number): Map<number, number> {
  let mem = 0; for (const o of w.orgs) if (o.dissolved < 0 && o.defense) mem += o.members.length * 7 + o.members[0];
  const key = `${w.day}|${w.pacts.length}|${w.pacts.filter((p) => p.end >= 0).length}|${mem}|${w.orgs.length}`;
  if (linkCache.w !== w || linkCache.key !== key) {
    linkCache.w = w; linkCache.key = key; linkCache.m.clear();
    const put = (a: number, b: number, v: number) => {
      let m = linkCache.m.get(a); if (!m) { m = new Map(); linkCache.m.set(a, m); }
      if ((m.get(b) ?? 0) < v) m.set(b, v);
    };
    for (const p of w.pacts) if (p.end < 0 && (p.kind === 'defense' || p.kind === 'security')) { const v = p.kind === 'defense' ? 2 : 1; put(p.a, p.b, v); put(p.b, p.a, v); }
    for (const o of w.orgs) if (o.dissolved < 0 && o.defense) for (const a of o.members) for (const b of o.members) if (a !== b) put(a, b, 2);
  }
  return linkCache.m.get(id) ?? EMPTY;
}
const EMPTY = new Map<number, number>();
export function hasDefense(w: World, a: number, b: number) { return links(w, b).get(a) === 2; }
function orgCohesion(w: World, a: number, b: number) {
  const o = w.orgs.find((o) => o.dissolved < 0 && o.defense && o.members.includes(a) && o.members.includes(b));
  return o ? 0.5 + o.cohesion / 100 : 1.2;
}
function enemyNuclear(w: World, ids: number[]) { return ids.some((i) => w.c[i].nukes > 0); }

/** 核危機：核保有国が追い詰められると緊張が極度に高まる。使用はごくまれで、抽象的な人道・環境・経済の大災害として扱う */
function nuclearCheck(w: World, x: War, ao: number, bo: number) {
  const r = rng(w, 'nuke');
  for (const side of ['a', 'b'] as const) {
    const ids = side === 'a' ? x.a : x.b; const occ = side === 'a' ? ao : bo;
    const nuc = ids.filter((i) => w.c[i].nukes > 0);
    if (!nuc.length) continue;
    const lead = w.c[nuc[0]];
    const capLost = w.prov[lead.capProv].occ >= 0;
    const desperate = occupiedOwn(w, lead.id) > 0.25 || capLost || lead.weary > 80;
    if (!desperate) continue;
    if (x.nuke === 0) {
      x.nuke = 1; w.stats.nukeCrises++;
      w.g.tension = clamp(w.g.tension + 15, 0, 100);
      x.log.push({ d: w.day, t: `核危機：追い詰められた核保有国 ${lead.name} をめぐり、核兵器の使用が懸念される事態に` });
      news(w, 5, '核', `核危機：${x.name}で核保有国 ${lead.name} が劣勢に。世界が緊急の停戦外交へ`, ids, x.id);
      x.talks.st = x.talks.st === 'none' ? 'talks' : x.talks.st; x.talks.since = w.day; x.talks.med = pickMediator(w, x);
      continue;
    }
    // ごくまれな使用（実在の人物が指導者の国では起こさない）
    const L = leaderOf(w, lead);
    if (!L || L.real || !L.tr) continue;
    const enemyNuc = (side === 'a' ? x.b : x.a).some((i) => w.c[i].nukes > 0);
    const p = T.nukeUseBase * (L.tr.risk / 50) ** 2 * (capLost ? 3 : 1) * (enemyNuc ? 0.4 : 1) * (x.nuke >= 2 ? 3 : 1);
    if (r.chance(p)) nuclearUse(w, x, lead, side, enemyNuc && r.chance(0.12 * (L.tr.risk / 50)));
  }
}
function nuclearUse(w: World, x: War, user: Country, side: 'a' | 'b', fullScale: boolean) {
  x.nuke = fullScale ? 3 : 2;
  w.g.nukeUsed++;
  const targets = side === 'a' ? x.b : x.a;
  const g = w.g;
  if (!fullScale) {
    const t = w.c[targets[0]];
    const victims = t.pop * 1e6 * 0.004;
    x.civ += victims; t.civCas += victims; t.pop -= victims / 1e6; t.dmg = clamp(t.dmg + 0.12, 0, 0.95);
    g.nukeWinter += 0.12; g.tension = 100;
    x.log.push({ d: w.day, t: `${user.name}が核兵器を使用。甚大な人道危機（推定の死傷者は集約値で記録）` });
    news(w, 5, '核', `核兵器の使用：${x.name}で${user.name}が限定的に核兵器を使用。世界が非難し、甚大な人道・環境・経済危機に`, [user.id, t.id], x.id);
    for (const o of alive(w)) if (o.id !== user.id) { addRel(w, o.id, user.id, -45); if (o.gdp > 50 && !x[side].includes(o.id)) w.sanc.push({ by: o.id, t: user.id, since: w.day, sev: 3, end: -1, why: '核兵器の使用' }); }
  } else {
    for (const id of [...x.a, ...x.b]) { const c = w.c[id]; const v = c.pop * 1e6 * 0.06; x.civ += v; c.civCas += v; c.pop *= 0.94; c.dmg = clamp(c.dmg + 0.5, 0, 0.95); c.gdp *= 0.6; }
    g.nukeWinter += 1; g.tension = 100;
    for (const c of alive(w)) c.gdp *= 0.9;
    x.log.push({ d: w.day, t: '全面的な核の応酬。文明的な規模の人道・環境危機（核の冬）' });
    news(w, 5, '核', `全面核戦争：${x.name}で核の応酬。世界は前例のない人道・環境・経済の大災害に（核の冬）`, [...x.a, ...x.b], x.id);
  }
  // 核使用の後は戦争の継続がほぼ不可能になる
  x.talks = { st: 'ceasefire', since: w.day, med: pickMediator(w, x) };
  for (const id of [...x.a, ...x.b]) w.c[id].weary = clamp(w.c[id].weary + 40, 0, 100);
}

function pickMediator(w: World, x: War): number {
  const all = [...x.a, ...x.b];
  let best = -1, bs = -1e9;
  for (const c of alive(w)) {
    if (c.kind !== 'state' || all.includes(c.id) || x.sup.some((s) => s.c === c.id)) continue;
    const s = Math.min(...all.slice(0, 4).map((i) => rel(w, c.id, i))) + c.strat[6] * 40 + c.strat[4] * 30 + Math.log10(1 + c.gdp) * 5;
    if (s > bs) { bs = s; best = c.id; }
  }
  return best;
}

function endCheck(w: World, x: War, ao: number, bo: number, roll: number) {
  const r = rng(w, 'war');
  const A = w.c[x.a[0]], B = w.c[x.b[0]];
  const years = (w.day - x.start) / 365;
  const pa = x.a.reduce((t, i) => t + w.c[i].pw.t, 0), pb = x.b.reduce((t, i) => t + w.c[i].pw.t, 0);
  const aOccOwn = occupiedOwn(w, A.id), bOccOwn = occupiedOwn(w, B.id);
  const collapse = (c: Country, occOwn: number, myP: number, otherP: number) =>
    c.weary >= 90 || (w.prov[c.capProv].occ >= 0 && occOwn >= 0.34) || (myP < otherP * 0.12 && occOwn > 0.2) || c.act < 1;
  // 反政府勢力が地域をすべて失った
  if (x.rebel >= 0) {
    const rebProv = w.prov.some((p) => p.owner === x.rebel && p.occ < 0);
    if (!rebProv && w.c[x.rebel].pw.l < B.pw.l * 0.15 && r.chance(0.35)) return finish(w, x, 'b', 'victory');
  }
  if (collapse(B, bOccOwn, pb, pa)) return finish(w, x, 'a', 'surrender');
  if (collapse(A, aOccOwn, pa, pb)) return finish(w, x, 'b', 'surrender');
  // 停戦交渉
  const stalemate = w.day - x.lastMove > 120;
  const pressure = 1 + (w.g.tension > 70 ? 0.5 : 0) + (x.nuke ? 2 : 0) + (years > T.maxWarYears ? 4 : 0) + (x.type === 'border' ? 1.2 : 0);
  if (x.talks.st === 'none') {
    const wa = (A.weary + B.weary) / 100;
    const p = T.ceasefireBase * wa * wa * (stalemate ? 1.8 : 1) * pressure;
    if (roll < p) {
      x.talks = { st: 'talks', since: w.day, med: pickMediator(w, x) };
      const m = x.talks.med >= 0 ? w.c[x.talks.med].name : '国連';
      x.log.push({ d: w.day, t: `停戦交渉が始まる（仲介：${m}）` });
      news(w, 4, '外交', `${x.name}で停戦交渉が開始（仲介：${m}）`, [A.id, B.id], x.id);
    }
  } else if (x.talks.st === 'talks') {
    const med = x.talks.med >= 0 ? leaderOf(w, w.c[x.talks.med]) : null;
    const skill = med?.tr ? med.tr.neg / 60 : 1;
    const minW = Math.min(A.weary, B.weary);
    if (r.chance(clamp(0.18 * ((minW + 25) / 70) * skill * pressure, 0, 0.8))) {
      x.talks = { st: 'ceasefire', since: w.day, med: x.talks.med };
      x.fronts = [];
      x.log.push({ d: w.day, t: '停戦が成立' });
      news(w, 4, '外交', `${x.name}で停戦が成立`, [A.id, B.id], x.id);
    } else if (r.chance(0.08)) {
      x.talks = { st: 'none', since: w.day, med: -1 };
      x.log.push({ d: w.day, t: '停戦交渉が決裂' });
      news(w, 3, '外交', `${x.name}の停戦交渉が決裂`, [A.id, B.id], x.id);
    }
  } else if (x.talks.st === 'ceasefire') {
    x.fronts = [];
    if (w.day - x.talks.since > 60 && r.chance(0.3 + (years > T.maxWarYears ? 0.3 : 0))) return finish(w, x, ao > bo ? 'b' : 'a', 'treaty');
    const hawk = Math.max(leaderOf(w, A)?.tr?.hawk ?? 50, leaderOf(w, B)?.tr?.hawk ?? 50);
    if (r.chance(0.015 * (hawk / 50)) && !x.nuke) {
      x.talks = { st: 'none', since: w.day, med: -1 };
      x.log.push({ d: w.day, t: '停戦が崩壊し、戦闘が再開' });
      news(w, 4, '戦争', `${x.name}：停戦が崩壊し戦闘が再開`, [A.id, B.id], x.id);
    }
  }
}

/** 終戦と戦後処理 */
export function finish(w: World, x: War, winner: 'a' | 'b' | '', how: 'surrender' | 'treaty' | 'victory' | 'collapse') {
  const r = rng(w, 'war');
  x.end = w.day; x.fronts = [];
  const W = winner ? (winner === 'a' ? x.a : x.b) : [];
  const L = winner ? (winner === 'a' ? x.b : x.a) : [];
  const wl = winner ? w.c[W[0]] : null, ll = winner ? w.c[L[0]] : null;
  const terms: string[] = [];
  let kind = '';
  const occupied = (by: number[], of: number[]) => w.prov.map((p, i) => (of.includes(p.owner) && by.includes(p.occ) ? i : -1)).filter((i) => i >= 0);
  if (x.type === 'civil' || x.type === 'independence' || x.rebel >= 0) {
    const reb = w.c[x.rebel], gov = w.c[x.b[0]];
    const rebWon = winner === 'a';
    if (rebWon && x.type !== 'independence' && how === 'surrender') {
      // 反政府勢力が政権を握る
      kind = '政権交代';
      absorb(w, reb, gov, true);
      terms.push(`反政府勢力が政権を掌握し、${gov.name}の体制が変わった`);
    } else if ((rebWon || (how === 'treaty' && reb && w.prov.some((p) => p.owner === reb.id))) && (x.type === 'independence' || gov.div > 0.5 || how === 'treaty')) {
      kind = '独立';
      becomeState(w, reb);
      terms.push(`${reb.name}が独立を宣言し、新しい国家として成立`);
    } else {
      kind = rebWon ? '和平' : '政府の勝利';
      absorb(w, reb, gov, false);
      terms.push(rebWon ? '和平合意で反政府勢力が政府に合流（権力分担）' : '政府が反政府勢力を制圧し、地域を回復');
    }
    // 外国の占領地は返す
    for (const p of w.prov) if (p.occ >= 0) { if (x.a.includes(p.occ) || x.b.includes(p.occ)) p.occ = -1; }
  } else if (how === 'surrender' && wl && ll) {
    const occ = occupied(W, L);
    const expand = wl.strat[1] + wl.strat[0];
    const conq = doctrineWeights(w, wl).conquest;
    const aimed = x.aim.provs.length ? occ.filter((p) => x.aim.provs.includes(p)) : [];
    const lostAll = occ.length >= w.prov.filter((p) => p.owner === ll.id).length;
    // 併合：全土を失った小さな国を、武力による統一をめざす国が併合する（人口・経済・装備の一部も移る）
    if (lostAll && ll.pop < wl.pop * 0.5 && conq > 0.3 && r.chance(0.2 + 0.5 * Math.min(1, conq))) {
      kind = '併合（国家統合）';
      // 併合するのは勝った側の主導国（同盟国が占領した地域も主導国のものになる）
      for (const p of occ) { w.prov[p].owner = wl.id; w.prov[p].occ = -1; }
      mergeInto(w, wl, ll, 'conquest');
      terms.push(`${ll.name}は全土を失い、${wl.name}に併合された`);
    } else if (x.aim.kind === 'regime' || (expand < 0.35 && r.chance(0.6))) {
      kind = '政権交代';
      changeLeader(w, ll, `${x.name}の敗戦後の新政権（${wl.name}の影響下）`, '敗戦による退陣', 0, undefined, 4);
      if (wl.regime === 'democracy' || wl.regime === 'flawed') { const reg = 'flawed'; setRegime(w, ll, reg, '敗戦後の体制転換'); }
      for (const p of w.prov) if (L.includes(p.owner) && W.includes(p.occ)) p.occ = -1;
      addRel(w, ll.id, wl.id, 60);
      terms.push(`${ll.name}で政権交代。占領地は返還`);
    } else {
      kind = '講和（領土変更）';
      const own = w.prov.filter((p) => p.owner === ll.id).length;
      const take = (aimed.length ? aimed : occ).slice(0, Math.max(0, Math.min(Math.ceil(occ.length * 0.6), Math.floor(own / 2))));
      for (const p of take) { w.prov[p].owner = w.prov[p].occ; w.prov[p].occ = -1; }
      for (const p of w.prov) if (L.includes(p.owner) && W.includes(p.occ)) p.occ = -1;
      if (take.length) { terms.push(`${take.length}地域が${wl.name}へ割譲`); transferStats(w, ll, take); w.disputes.push({ a: ll.id, b: wl.id, s: 60, why: `${x.name}で失った領土の回復要求` }); }
    }
    const rep = clamp(0.5 + ll.weary / 100, 0.5, 3);
    ll.repar += rep; terms.push(`${ll.name}が賠償（GDPの年 ${rep.toFixed(1)}% 規模を数年間）`);
  } else {
    // 和平条約・講和
    const occA = occupied(x.a, x.b), occB = occupied(x.b, x.a);
    const holder = occA.length >= occB.length ? 'a' : 'b';
    const H = w.c[(holder === 'a' ? x.a : x.b)[0]];
    const keep = H.strat[1] + H.strat[0] > 0.3 && x.aim.kind === 'territory' && holder === 'a';
    const ownB = w.prov.filter((p) => p.owner === x.b[0]).length;
    const keepN = Math.min(occA.length, Math.floor(ownB / 2));
    if (keep && keepN > 0) {
      kind = '和平条約（領土変更）';
      occA.splice(keepN);
      for (const p of occA) { w.prov[p].owner = w.prov[p].occ; w.prov[p].occ = -1; }
      for (const p of w.prov) if ([...x.a, ...x.b].includes(p.occ)) p.occ = -1;
      transferStats(w, w.c[x.b[0]], occA);
      terms.push(`停戦ラインで国境を画定（${occA.length}地域が${H.name}へ）`);
      w.disputes.push({ a: x.b[0], b: x.a[0], s: 55, why: `${x.name}で失った領土の回復要求` });
    } else {
      kind = '和平条約（現状維持）';
      for (const p of w.prov) if ([...x.a, ...x.b].includes(p.occ)) p.occ = -1;
      terms.push('戦前の国境に戻す');
    }
    const med = x.talks.med >= 0 ? w.c[x.talks.med].name : '';
    if (med) terms.push(`仲介：${med}`);
    if (x.talks.med >= 0) for (const i of [...x.a, ...x.b]) addRel(w, x.talks.med, i, 8);
  }
  // 戦後：関係の修復は時間をかけて、疲弊・動員の解除
  for (const id of [...x.a, ...x.b]) {
    const c = w.c[id]; if (!c.alive) continue;
    if (!atWar(w, id)) { c.mobil = 0; c.policy = c.dmg > 0.05 ? 'stimulus' : 'normal'; }
    c.morale = clamp(c.morale + (W.includes(id) ? 10 : -10), 0, 100);
    c.appr = clamp(c.appr + (W.includes(id) ? 8 : -12), 0, 100);
    if (L.includes(id)) c.stab = clamp(c.stab - 8, 0, 100);
  }
  for (const a of x.a) for (const b of x.b) { addTen(w, a, b, -25); addRel(w, a, b, 10); w.truces.push({ a, b, until: w.day + 365 * (3 + rng(w, 'war').int(5)) }); }
  const text = `${kind}：${terms.join('。')}`;
  x.result = { kind, text };
  x.log.push({ d: w.day, t: `終戦（${fmtDate(w.day)}）：${text}` });
  const big = x.ww || x.type === 'multinational' || (wl?.gdp ?? 0) + (ll?.gdp ?? 0) > 1500;
  news(w, big ? 5 : 4, '戦争', `${x.name}が終結：${text}`, [...x.a, ...x.b], x.id);
  for (const id of [...x.a, ...x.b]) if (w.c[id].alive) reason(w.c[id], w.day, '戦争', `${x.name}の終結（${kind}）`);
  checkGone(w);
}
function transferStats(w: World, from: Country, provs: number[]) {
  // 割譲された地域の人口・経済を移す（割合は開戦前の地域の重み）
  let rest = 0; for (let i = 0; i < w.prov.length; i++) if (w.prov[i].owner === from.id) rest += PROV_W[i];
  let left = rest + provs.reduce((t, p) => t + PROV_W[p], 0);
  for (const p of provs) {
    const to = w.c[w.prov[p].owner];
    const sh = (PROV_W[p] / Math.max(1e-6, left)) * 0.9; left -= PROV_W[p];
    const dp = from.pop * sh, dg = from.gdp * sh;
    from.pop -= dp; from.gdp -= dg; to.pop += dp * 0.8; to.gdp += dg * 0.5; from.refOut += dp * 0.2;
    if (from.capProv === p) { const rest = w.prov.map((q, i) => (q.owner === from.id ? i : -1)).filter((i) => i >= 0); if (rest.length) from.capProv = rest[0]; }
  }
}
/** 反政府勢力を元の国に戻す（gov 側が勝った、または反政府勢力が政権を握った） */
function absorb(w: World, reb: Country, gov: Country, takeover: boolean) {
  if (!reb || !reb.alive) return;
  for (const p of w.prov) if (p.owner === reb.id) { p.owner = gov.id; p.occ = -1; }
  gov.pop += reb.pop; gov.gdp += reb.gdp;
  for (const [k, v] of Object.entries(reb.inv)) gov.inv[k] = (gov.inv[k] ?? 0) + v * 0.6;
  gov.act += reb.act * 0.5;
  if (takeover) {
    const L = leaderOf(w, reb);
    const old = leaderOf(w, gov); if (old) { old.to = w.day; old.end = '内戦で政権を失う'; }
    if (L) { L.c = gov.id; L.title = '暫定政府首班'; gov.leader = L.id; }
    setRegime(w, gov, rng(w, 'war').chance(0.4) ? 'flawed' : 'military', '内戦での反政府勢力の勝利');
    news(w, 4, '政治', `${gov.name}で反政府勢力が政権を掌握：新しい指導者 ${L?.name ?? ''}`, [gov.id]);
  }
  kill(w, reb, takeover ? '政権を掌握し、政府と一体になった' : '政府に統合された');
}
function becomeState(w: World, reb: Country) {
  if (!reb || !reb.alive) return;
  reb.kind = 'state';
  const par = w.c[reb.parent];
  reb.name = reb.name.includes('（独立派）') ? reb.name.replace('（独立派）', '') : stateName(par, dirName(par, w.prov.map((p, i) => (p.owner === reb.id ? i : -1)).filter((i) => i >= 0)), '自由国');
  if (reb.regime === 'military' && rng(w, 'war').chance(0.5)) { reb.regime = 'flawed'; reb.dem = 5; reb.elected = true; reb.nextElec = w.day + 730; }
  reb.orgs = ['un'];
  w.orgs.find((o) => o.id === 'un')?.members.push(reb.id);
  reb.mobil = 0; reb.policy = 'stimulus'; reb.weary *= 0.5;
  w.stats.newStates++;
  news(w, 5, '政治', `新国家の誕生：${reb.name}が独立（${w.c[reb.parent].name}から分離）`, [reb.id, reb.parent]);
}
export function kill(w: World, c: Country, why: string) {
  c.alive = false; c.died = w.day;
  for (const o of w.orgs) o.members = o.members.filter((m) => m !== c.id);
  for (const p of w.pacts) if (p.end < 0 && (p.a === c.id || p.b === c.id)) p.end = w.day;
  for (const s of w.sanc) if (s.end < 0 && (s.by === c.id || s.t === c.id)) s.end = w.day;
  w.disputes = w.disputes.filter((d) => d.a !== c.id && d.b !== c.id);
  const L = leaderOf(w, c); if (L && L.to < 0 && L.c === c.id) { L.to = w.day; L.end = why; }
  for (const x of w.wars) if (x.end < 0) {
    x.a = x.a.filter((i) => i !== c.id); x.b = x.b.filter((i) => i !== c.id); x.sup = x.sup.filter((s) => s.c !== c.id);
    if (!x.a.length || !x.b.length) { x.end = w.day; x.result = x.result ?? { kind: '終結', text: '交戦国の消滅により終結' }; x.log.push({ d: w.day, t: '交戦国の消滅により終結' }); }
  }
  if (c.kind === 'state') { w.stats.gone++; news(w, 5, '政治', `${c.name}が国家として消滅（${why}）`, [c.id]); }
}
/** 地域を持たない国家は消える（併合） */
export function checkGone(w: World) {
  for (const c of w.c) {
    if (!c.alive || c.kind !== 'state') continue;
    if (!w.prov.some((p) => p.owner === c.id)) {
      const heir = w.c[w.prov.find((p) => true)!.owner];
      void heir;
      kill(w, c, '領土をすべて失い併合された');
    }
  }
}
export { gdppc };
