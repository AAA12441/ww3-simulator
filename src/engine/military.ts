// 軍事力・兵器・軍需産業。兵器の性能はゲーム用に抽象化した値（世代・補正・分類の基準値）。
import type { World, Country, WeaponDyn } from './types';
import { CATS, CAT_KEYS, WEAPON_DATA } from './static';
import { T } from './tuning';
import { clamp, rng, rel, news, reason, gdppc } from './util';

export function weaponMap(w: World): Map<string, WeaponDyn> {
  let m = WMAP.get(w);
  if (!m || m.size !== w.weapons.length) { m = new Map(w.weapons.map((x) => [x.id, x])); WMAP.set(w, m); }
  return m;
}
const WMAP = new WeakMap<World, Map<string, WeaponDyn>>();
export const unitPower = (x: WeaponDyn) => CATS[x.cat][2] * (T.genMult[x.gen] ?? 1) * x.q;
export const domainOf = (cat: string) => CATS[cat][1];

/** 陸・海・空の戦力と総合軍事力（抽象指標） */
export function computePower(w: World, c: Country) {
  const wm = weaponMap(w);
  let l = 0, s = 0, a = 0;
  for (const [id, n] of Object.entries(c.inv)) {
    const x = wm.get(id); if (!x || n <= 0) continue;
    const v = n * unitPower(x);
    const d = CATS[x.cat][1];
    if (d === 'land') l += v; else if (d === 'sea') s += v; else a += v;
  }
  l += c.act * 18 + c.resv * 2 * (c.mobil > 0 ? 1 : 0.15);
  const k = (0.55 + c.mtech / 110) * (0.4 + c.ready / 160) * (0.7 + c.morale / 330);
  c.pw = { l: l * k, s: s * k, a: a * k, t: (l + a * 0.9 + s * 0.6) * k + c.missile * 40 + c.cyber * 20 + c.sat * 30 };
}

export function catCount(w: World, c: Country, cat: string) {
  const wm = weaponMap(w); let n = 0;
  for (const [id, v] of Object.entries(c.inv)) if (wm.get(id)?.cat === cat) n += v;
  return n;
}

/** 初期の装備を、分類ごとの数から型式に割り当てる（図鑑の保有国の割合で分け、残りは旧式・汎用） */
export function distributeInventory(w: World, c: Country, counts: Record<string, number>) {
  for (const cat of CAT_KEYS) {
    const n = Math.round(counts[cat] ?? 0); if (n <= 0) continue;
    const items = WEAPON_DATA.items.filter((x) => x.cat === cat && (x.users[c.iso] ?? 0) > 0);
    let tot = items.reduce((t, x) => t + x.users[c.iso], 0);
    const scale = tot > 1 ? 1 / tot : 1;
    let used = 0;
    for (const x of items) { const k = Math.round(n * x.users[c.iso] * scale); if (k > 0) { c.inv[x.id] = (c.inv[x.id] ?? 0) + k; used += k; } }
    if (n - used > 0) {
      const gen = WEAPON_DATA.items.find((x) => x.cat === cat && x.generic)!;
      c.inv[gen.id] = (c.inv[gen.id] ?? 0) + (n - used);
    }
    tot = 0;
  }
}

/** その国が自国で作れる型式（開発国が自国、または汎用）で、技術が足りるもの */
function producible(w: World, c: Country, cat: string): WeaponDyn[] {
  return w.weapons.filter((x) => x.cat === cat && (x.origin === c.iso || (x.fict && x.by === c.id)) && x.gen <= 2 + c.mtech / 18);
}
/** 輸入できる型式：開発国との関係が良く、制裁がないもの */
function importable(w: World, c: Country, cat: string): { x: WeaponDyn; from: number }[] {
  const out: { x: WeaponDyn; from: number }[] = [];
  for (const x of w.weapons) {
    if (x.cat !== cat || !x.origin && !x.fict) continue;
    const from = x.fict ? x.by : w.c.findIndex((k) => k.iso === x.origin && k.alive);
    if (from < 0 || from === c.id || !w.c[from]?.alive) continue;
    if (rel(w, c.id, from) < 25) continue;
    if (w.sanc.some((s) => s.end < 0 && ((s.by === from && s.t === c.id) || (s.by === c.id && s.t === from)))) continue;
    if (x.gen >= 6 && rel(w, c.id, from) < 60) continue; // 最新世代は親密な国にだけ
    out.push({ x, from });
  }
  return out;
}

/** 月ごとの軍事の処理：予算・維持費・調達・退役・研究開発 */
export function militaryMonth(w: World, c: Country) {
  const r = rng(w, 'mil');
  const wm = weaponMap(w);
  const budget = (c.gdp * c.milex) / 100 / 12; // 月の予算（十億ドル）
  const wage = T.personnelCost * clamp(gdppc(c) / 80000, 0.05, 1.5);
  const personnel = (c.act * wage) / 12;
  let upkeep = 0;
  for (const [id, n] of Object.entries(c.inv)) { const x = wm.get(id); if (x) upkeep += (n * x.cost * w.g.ci * T.upkeepRate) / 1000 / 12; }
  const rndShare = c.mtech > 55 ? 0.12 : c.mtech > 35 ? 0.06 : 0.02;
  const rnd = budget * rndShare;
  const procure = budget - personnel - upkeep - rnd;
  // 維持費が足りないと即応性が下がり、古い装備から退役させる
  if (procure < 0) {
    c.ready = clamp(c.ready - 1.2, 15, 100);
    retire(w, c, 0.02, '維持費の不足');
  } else c.ready = clamp(c.ready + 0.4, 0, 92);
  // 旧式装備の退役（年 T.retireRate、世代が低いほど多く）
  retire(w, c, T.retireRate / 12, '');
  // 老朽化：すべての装備が少しずつ使えなくなる
  for (const id of Object.keys(c.inv)) { c.inv[id] *= 1 - T.wearRate / 12; if (c.inv[id] < 0.5) delete c.inv[id]; }
  // 調達
  if (procure > 0) buy(w, c, procure);
  // 兵員：予算と脅威に合わせて少しずつ
  const lo = c.act0 * 0.3, hi = c.mobil > 0 ? Math.max(c.pop * 25, c.act0 * 2.5) : Math.max(c.pop * 6, c.act0);
  const target = clamp((budget * 12 * 0.25) / Math.max(wage, 0.004), Math.min(lo, hi), hi);
  c.act += (target - c.act) * (c.mobil > 0 ? 0.03 : 0.01);
  c.act = Math.max(0.5, c.act);
  // 研究開発
  c.mtech = clamp(c.mtech + (rnd * 12) / Math.max(5, c.gdp * 0.01) * 0.03 + (c.tech - c.mtech) * 0.004, 1, 100);
  research(w, c, rnd);
  // 軍需産業の規模：調達額と工業力
  c.mind = clamp(c.mind + ((procure > 0 ? Math.log10(1 + procure * 12) * 6 : 0) + c.ind * 0.3 - c.mind) * 0.02 - (sanctioned(w, c.id) ? 0.3 : 0), 0, 100);
  // ミサイル・宇宙・サイバー・電子戦（能力の指標）
  c.cyber = clamp(c.cyber + (c.mtech * 0.9 - c.cyber) * 0.01, 0, 100);
  c.ew = clamp(c.ew + (c.mtech * 0.85 - c.ew) * 0.01, 0, 100);
  if (c.mtech > 60 && c.gdp > 300 && r.chance(0.04)) c.sat += 1;
  if (c.sat > 0 && r.chance(0.02)) c.sat -= 1;
  c.missile = clamp(c.missile + (c.mtech > 40 ? 0.1 : 0) * (c.milex / 2) - c.missile * 0.002, 0, 100);
  computePower(w, c);
}
export function sanctioned(w: World, id: number) { return w.sanc.some((s) => s.end < 0 && s.t === id && s.sev >= 2); }

function retire(w: World, c: Country, rate: number, why: string) {
  const wm = weaponMap(w);
  const bestGen: Record<string, number> = {};
  for (const id of Object.keys(c.inv)) { const x = wm.get(id); if (x) bestGen[x.cat] = Math.max(bestGen[x.cat] ?? 0, x.gen); }
  for (const [id, n] of Object.entries(c.inv)) {
    const x = wm.get(id); if (!x || n <= 0) continue;
    const old = bestGen[x.cat] - x.gen;
    const k = why ? rate * (1 + old) : old >= 2 ? rate * (old - 1) : 0;
    if (k <= 0) continue;
    const d = n * k;
    c.inv[id] = Math.max(0, n - d);
    if (c.inv[id] < 0.5) delete c.inv[id];
  }
}

/** 調達：分類ごとの不足を、自国生産か輸入で補う */
function buy(w: World, c: Country, money: number) {
  const r = rng(w, 'mil');
  // 分類の配分（地理と戦争で変える）
  const coastal = c.coast > 0.05;
  const weights: Record<string, number> = { tank: 3, ifv: 2, apc: 1.5, spg: 1.5, towed: 0.5, mlrs: 1.5, ad: 2.5, ftr: 4, bmb: c.gdp > 3000 ? 1 : 0, trn: 0.6, tnk: c.gdp > 1000 ? 0.4 : 0, aew: c.gdp > 500 ? 0.5 : 0, heli: 1, uav: 2,
    cv: coastal && c.gdp > 1500 ? 1.5 : 0, dd: coastal && c.gdp > 300 ? 2 : 0, cg: 0, ff: coastal ? 1.5 : 0, fs: coastal ? 1 : 0, ss: coastal && c.gdp > 100 ? 1.5 : 0, amph: coastal && c.gdp > 300 ? 0.6 : 0, aux: coastal ? 0.3 : 0 };
  if (c.mobil > 0) { weights.tank *= 2; weights.ifv *= 2; weights.spg *= 2; weights.mlrs *= 2; weights.uav *= 3; weights.ad *= 1.5; }
  const cats = Object.keys(weights).filter((k) => weights[k] > 0);
  const tw = cats.reduce((t, k) => t + weights[k], 0);
  for (const cat of cats) buyCat(w, c, cat, (money * weights[cat]) / tw);
  void r;
}
function buyCat(w: World, c: Country, cat: string, money: number) {
  const own = producible(w, c, cat);
  let pick: WeaponDyn | null = null, from = -1;
  if (own.length) pick = own.reduce((b, x) => (x.gen * x.q > b.gen * b.q ? x : b));
  if (!pick || pick.gen < 4) {
    const im = importable(w, c, cat);
    if (im.length) {
      const best = im.reduce((b, x) => (x.x.gen * x.x.q - x.x.cost / 3000 > b.x.gen * b.x.q - b.x.cost / 3000 ? x : b));
      if (!pick || best.x.gen > pick.gen) { pick = best.x; from = best.from; }
    }
  }
  if (!pick) { pick = w.weapons.find((x) => x.cat === cat && x.id.startsWith('gen_')) ?? w.weapons.find((x) => x.cat === cat && x.cost <= 1) ?? null; }
  if (!pick) return;
  // 生産能力（工業力・軍需産業）で上限
  const cap = from >= 0 ? 1 : 0.3 + c.mind / 80 + c.ind / 200;
  const n = ((money * 1000) / Math.max(0.3, pick.cost * w.g.ci * T.lifecycle)) * Math.min(1, cap);
  if (n < 0.01) return;
  c.inv[pick.id] = (c.inv[pick.id] ?? 0) + n;
  if (from >= 0) {
    const s = w.c[from];
    s.gdp += money * 0.15; // 輸出の収入（小さな効果）
    w.armsTrade.push({ d: w.day, from, to: c.id, id: pick.id, n, v: money });
    if (w.armsTrade.length > 600) w.armsTrade.splice(0, 200);
  }
}

/** 研究開発：次の世代の装備（長期では架空の次世代兵器）を開発する */
function research(w: World, c: Country, money: number) {
  const r = rng(w, 'mil');
  if (c.mtech < 50 || c.gdp < 150) return;
  for (const p of c.rnd) {
    p.spent += money / Math.max(1, c.rnd.length);
    if (p.delay > 0) { p.delay--; continue; }
    p.prog = clamp(p.spent / p.cost, 0, 1);
    if (r.chance(0.006 * (1.3 - c.mtech / 100) + (sanctioned(w, c.id) ? 0.01 : 0))) {
      p.delay += 6 + r.int(18);
      reason(c, w.day, '軍事', `${p.name}の開発が遅れている（技術的な課題・資金の制約）`);
      if (c.pw.t > 2e5) news(w, 2, '軍事', `${c.name}の兵器開発計画「${p.name}」に遅れ`, [c.id]);
    }
    if (p.prog >= 1) {
      if (r.chance(0.12 * (1.2 - c.mtech / 100))) {
        news(w, 2, '軍事', `${c.name}の兵器開発計画「${p.name}」が失敗・中止`, [c.id]);
        p.cost = -1;
        continue;
      }
      const id = `x${w.weapons.length}_${c.iso}_${p.cat}`;
      const cn = CATS[p.cat][0];
      w.weapons.push({ id, name: p.name, ja: `${cn}（第${p.gen}世代・ゲーム内で開発された架空の兵器）`, cat: p.cat, origin: c.iso, gen: p.gen, year: new Date(Date.UTC(2027, 0, 1 + w.day)).getUTCFullYear(), q: clamp(0.9 + c.mtech / 400 + r.range(-0.05, 0.1), 0.8, 1.35), cost: Math.max(1, p.cost * 1000 / 400), fict: true, by: c.id });
      news(w, c.pw.t > 3e5 ? 3 : 2, '軍事', `${c.name}が新型の${cn}「${p.name}」を実用化（架空の次世代兵器）`, [c.id]);
      reason(c, w.day, '軍事', `次世代${cn}「${p.name}」の開発に成功`);
      p.cost = -1;
    }
  }
  c.rnd = c.rnd.filter((p) => p.cost > 0);
  // 新しい計画：その国の最高世代より1つ上を目指す
  if (c.rnd.length < 2 && r.chance(0.02 * (c.mtech / 60))) {
    const wm = weaponMap(w);
    const cats = ['tank', 'ftr', 'dd', 'ss', 'uav', 'ad', 'ifv', 'bmb', 'mlrs', 'heli'];
    const cat = cats[r.int(cats.length)];
    let best = 0; for (const id of Object.keys(c.inv)) { const x = wm.get(id); if (x && x.cat === cat) best = Math.max(best, x.gen); }
    for (const x of w.weapons) if (x.cat === cat && x.origin === c.iso) best = Math.max(best, x.gen);
    const gen = clamp(best + 1, 4, 8);
    if (gen > 2 + c.mtech / 14) return;
    const cost = CATS[cat][2] * 0.4 * gen * (gen >= 7 ? 3 : 1); // 十億ドル
    const name = fictName(r.next(), r.next(), cat, gen);
    c.rnd.push({ cat, gen, prog: 0, cost, months: 60, spent: 0, delay: 0, name });
    reason(c, w.day, '軍事', `次世代の${CATS[cat][0]}（第${gen}世代）の研究開発を開始`);
  }
}
function fictName(a: number, b: number, cat: string, gen: number) {
  const pre = ['XF', 'XM', 'NX', 'KX', 'ZX', 'VX', 'AX', 'TX', 'HX', 'RX'][Math.floor(a * 10)];
  const word = ['アーク', 'ヴェガ', 'オルカ', 'カイト', 'シグマ', 'ストラタ', 'セイバー', 'タロン', 'ノヴァ', 'ハルバード', 'ファルコ', 'ベクター', 'ミストラル', 'ライラ', 'レイヴン', 'ゼニス'][Math.floor(b * 16)];
  return `${pre}-${gen}${cat === 'ftr' ? '0' : cat === 'tank' ? '1' : '2'}${Math.floor(a * 9)} ${word}`;
}

/** 戦争による装備の損耗（分類ごとに割合で減らす） */
export function applyEquipLoss(w: World, c: Country, domain: string, frac: number, rec: Record<string, number>) {
  const wm = weaponMap(w);
  for (const [id, n] of Object.entries(c.inv)) {
    const x = wm.get(id); if (!x || CATS[x.cat][1] !== domain) continue;
    if (['trn', 'tnk', 'aew', 'aux'].includes(x.cat)) continue;
    const d = n * frac;
    c.inv[id] = n - d;
    rec[x.cat] = (rec[x.cat] ?? 0) + d;
  }
}
/** 軍事援助：装備の一部を送る */
export function sendAid(w: World, from: Country, to: Country, frac: number) {
  const wm = weaponMap(w);
  let v = 0;
  for (const [id, n] of Object.entries(from.inv)) {
    const x = wm.get(id); if (!x || CATS[x.cat][1] !== 'land' || n < 5) continue;
    const d = n * frac;
    from.inv[id] -= d; to.inv[id] = (to.inv[id] ?? 0) + d; v += (d * x.cost) / 1000;
  }
  return v;
}
