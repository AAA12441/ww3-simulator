// 世界統一：すべての国の最終的な目標。
// 国ごとの戦略（STRATS の重み）から「統一の道筋」が決まる。
//   ・武力（覇権・拡張）：戦争と併合、弱い隣国への圧力による編入
//   ・連邦（多国間協調・経済）：関係の良い国との合意による統合（連邦化）
//   ・地域統合：同じ地域の国から統合し、地域の連邦を作ってから世界へ
//   ・現状維持（防衛・中立・孤立）：自分からは動かないが、大きな流れに合流する
// 統合は毎月まれに起きる。時間がたつほど、また最大の国家が大きいほど進みやすい（雪だるま式）。
// 一方で、急に大きくなる国には周りが警戒する（関係の悪化・緊張）。世界戦争や統一を強制はしない。
// ゲーム開始後の統合・改名はすべてゲーム内の架空の出来事。
import type { World, Country } from './types';
import { STRATS } from './types';
import { rel, addRel, alive, news, reason, rng, clamp } from './util';
import { neighborsOf, atWar, kill, invalidateNeighbors } from './war';
import { leaderOf } from './politics';
import { REGION_NAME } from './static';
import { yearOf } from './calendar';

const S = (c: Country, k: string) => c.strat[STRATS.indexOf(k as never)] ?? 0;

export const DOCTRINES = {
  conquest: { n: '武力による統一', d: '戦争と併合で版図を広げる。弱い隣国には圧力をかけて編入を迫る' },
  federation: { n: '連邦による統一', d: '関係の良い国と合意で統合し、連邦を広げる' },
  regional: { n: '地域統合から世界へ', d: 'まず同じ地域の国と統合し、地域の連邦を足場に世界をめざす' },
  passive: { n: '現状維持（流れに合流）', d: '自分からは動かないが、大きな連邦や国家の誘いには応じやすい' },
} as const;
export type Doctrine = keyof typeof DOCTRINES;

/** 統一の道筋の強さ（合計はおよそ1）。指導者の性格（架空の指導者だけ）で少し変わる */
export function doctrineWeights(w: World, c: Country) {
  const L = leaderOf(w, c);
  const hawk = L?.tr ? (L.tr.hawk - 50) / 250 : 0, dip = L?.tr ? (L.tr.dip - 50) / 250 : 0;
  const conquest = Math.max(0, S(c, 'hegemon') + S(c, 'expand') + hawk);
  const federation = Math.max(0, S(c, 'multilat') + S(c, 'econ') + dip);
  const regional = S(c, 'regional');
  const passive = S(c, 'defense') + S(c, 'neutral') + S(c, 'isolation');
  return { conquest, federation, regional, passive };
}
export function doctrineOf(w: World, c: Country): Doctrine {
  const d = doctrineWeights(w, c);
  let best: Doctrine = 'passive', bv = -1;
  for (const k of Object.keys(d) as Doctrine[]) if (d[k] > bv) { bv = d[k]; best = k; }
  return best;
}

export const UNI_STAGES = [
  { at: 0, n: '多極の世界', d: '最大の国家でも世界の人口の2割に届かない' },
  { at: 0.2, n: '大国の台頭', d: '世界の人口の2割以上を治める国家が現れた' },
  { at: 0.35, n: '覇権の時代', d: '1つの国家が世界の人口の3分の1以上を治める' },
  { at: 0.5, n: '世界の過半を統合', d: '1つの国家が世界の人口の過半を治める' },
  { at: 0.75, n: '統一目前', d: '世界の人口の4分の3以上が1つの国家に' },
  { at: 1, n: '世界統一', d: '世界に国家が1つだけになった' },
];

/** 時間とともに統合が進みやすくなる（開始時 1、50年で約2.4、100年で約5、200年で約12、300年で約21） */
const timeDrive = (w: World) => 1 + Math.pow(Math.max(0, yearOf(w.day) - 2027) / 40, 1.5);

function regimeCompat(a: Country, b: Country) {
  const demA = a.regime === 'democracy' || a.regime === 'flawed', demB = b.regime === 'democracy' || b.regime === 'flawed';
  if (a.regime === b.regime) return 1;
  return demA === demB ? 0.7 : 0.25;
}

const FED_NAMES: Record<string, string> = { ea: '東アジア連邦', sea: '東南アジア連邦', sa: '南アジア連邦', ca: '中央アジア連邦', na: '北米連邦', la: 'ラテンアメリカ連邦', eu: 'ヨーロッパ連邦', me: '中東連邦', af: 'アフリカ連邦', oc: '太平洋連邦' };

/** small を big に統合する（地域・人口・経済・軍を移す）。how：federation 合意による統合、pressure 圧力による編入、accession 世界国家への加盟 */
export function mergeInto(w: World, big: Country, small: Country, how: 'federation' | 'pressure' | 'accession' | 'conquest') {
  for (const p of w.prov) {
    if (p.owner === small.id) p.owner = big.id;
    if (p.occ === small.id) p.occ = -1;
  }
  if (how === 'conquest') { big.pop += small.pop * 0.9; big.gdp += small.gdp * 0.6; }
  else { big.pop += small.pop; big.gdp += small.gdp; }
  big.km2 += small.km2;
  big.debt = (big.debt * big.gdp + small.debt * small.gdp) / Math.max(1, big.gdp + small.gdp);
  for (const [k, v] of Object.entries(small.inv)) big.inv[k] = (big.inv[k] ?? 0) + v * (how === 'conquest' ? 0.3 : 1);
  big.act += small.act * (how === 'conquest' ? 0.2 : 0.8); big.resv += small.resv * (how === 'conquest' ? 0 : 0.8);
  big.nukes += how === 'conquest' ? 0 : small.nukes;
  big.res = [...new Set([...big.res, ...small.res])]; // 新しい配列にする（初期データの配列を書き換えない）
  big.fed = (big.fed ?? 0) + 1 + (small.fed ?? 0);
  // 統合された国の味方は、統合した国にも好意的になる
  for (const o of alive(w)) if (o.id !== big.id && o.id !== small.id) { const d = (rel(w, o.id, small.id) - rel(w, o.id, big.id)) * 0.25; if (d > 0) addRel(w, o.id, big.id, d); }
  const label = how === 'federation' ? '合意による国家統合' : how === 'pressure' ? '圧力による編入' : how === 'accession' ? '世界国家への加盟' : '戦争による併合';
  if (how === 'conquest') w.uni.conquests++; else w.uni.merges++;
  w.uni.log.push({ d: w.day, t: `${small.name} → ${big.name}（${label}）` });
  if (w.uni.log.length > 400) w.uni.log.splice(0, w.uni.log.length - 400);
  if (how !== 'conquest') {
    const text = how === 'federation' ? `国家統合：${small.name}が${big.name}と統合（住民投票による合意・ゲーム内の架空の出来事）`
      : how === 'pressure' ? `${small.name}が${big.name}の圧力を受け入れて編入（ゲーム内の架空の出来事）`
        : `${small.name}が${big.name}に加盟し、統合された（ゲーム内の架空の出来事）`;
    news(w, 5, '統一', text, [big.id, small.id]);
    reason(big, w.day, '統一', `${small.name}を統合（${label}）`);
    kill(w, small, label);
  }
  invalidateNeighbors();
  // 連邦の名前：合意で3か国以上を統合した国は、地域の連邦を名乗る（同じ名前が使われていれば別の名前）
  if (how !== 'conquest' && (big.fed ?? 0) >= 3 && !big.nm0 && doctrineOf(w, big) !== 'conquest') {
    const used = new Set(w.c.filter((c) => c.alive).map((c) => c.name));
    let nm = FED_NAMES[big.region] ?? '連邦';
    if (used.has(nm)) nm = `新${nm}`;
    if (!used.has(nm)) {
      big.nm0 = big.name; const old = big.name; big.name = nm;
      news(w, 5, '統一', `${old}を中心に統合した国家が「${nm}」を名乗る（ゲーム内の架空の出来事）`, [big.id]);
    }
  }
}

/** 毎月：統合の判断と、統一の進み具合の記録 */
export function unifyMonth(w: World) {
  const r = rng(w, 'uni');
  const states = alive(w).filter((c) => c.kind === 'state');
  measure(w, states);
  if (states.length <= 1) return;
  const years = Math.max(0, yearOf(w.day) - 2027);
  // 最初の数十年は主権を手放す決断が重い（統合はゆっくり始まる）
  const td = timeDrive(w) * Math.min(1, 0.3 + years / 70);
  const lead = w.c[w.uni.lead];
  const share = w.uni.share;
  const W = new Map(states.map((c) => [c.id, doctrineWeights(w, c)]));
  const busy = new Set<number>();
  for (const a of states) {
    if (busy.has(a.id) || !a.alive || a.stab < 40 || atWar(w, a.id)) continue;
    const wa = W.get(a.id)!;
    const isLead = lead && a.id === lead.id;
    const nb = new Set(neighborsOf(w, a.id));
    // 世界の過半を治める国家は、遠くの国にも加盟を呼びかける
    const cands = isLead && share >= 0.4 ? states.filter((b) => b.id !== a.id) : states.filter((b) => nb.has(b.id) || (b.region === a.region && b.coast > 0.2 && a.coast > 0.2));
    for (const b of cands) {
      if (busy.has(b.id) || b.id === a.id || !b.alive || b.gdp > a.gdp || atWar(w, b.id)) continue;
      const wb = W.get(b.id)!;
      const rr = rel(w, a.id, b.id);
      const same = a.region === b.region;
      const ratio = b.gdp / Math.max(1, a.gdp);
      const nukeF = b.nukes > 0 && a.nukes === 0 ? 0.2 : 1;
      // 1) 合意による統合（連邦・地域統合）
      if (rr >= 45 && b.stab >= 35) {
        const drive = wa.federation + wb.federation * 0.8 + (same ? (wa.regional + wb.regional) * 0.9 : 0) + wb.passive * 0.35;
        const shared = a.orgs.some((o) => b.orgs.includes(o)) ? 1.6 : 1;
        const compat = ((rr - 40) / 60) * regimeCompat(a, b) * shared * (same ? 1.4 : 0.6) * (a.relig === b.relig ? 1.15 : 1);
        const sizeF = ratio < 0.6 ? 1 : 0.35;
        const endgame = isLead ? 1 + Math.max(0, share - 0.35) * 8 : 1;
        const gravity = 1 + Math.min(2, (a.fed ?? 0) / 8); // 大きな連邦ほど周りを引き寄せる
        const p = 0.0011 * td * drive * compat * sizeF * nukeF * endgame * gravity;
        if (r.chance(p)) { mergeInto(w, a, b, isLead && share >= 0.4 ? 'accession' : 'federation'); busy.add(a.id); break; }
      }
      // 2) 圧力による編入（武力による統一をめざす国が、はるかに弱い隣国に）
      if (wa.conquest > 0.3 && nb.has(b.id) && rr >= 0 && ratio < 0.08 && b.pw.t * 6 < a.pw.t && b.nukes === 0) {
        const p = 0.00025 * td * wa.conquest * (wb.passive + 0.3) * (rr / 100 + 0.3);
        if (r.chance(p)) {
          mergeInto(w, a, b, 'pressure'); busy.add(a.id);
          for (const o of neighborsOf(w, a.id)) if (o !== a.id) addRel(w, o, a.id, -6);
          w.g.tension = clamp(w.g.tension + 2, 0, 100);
          break;
        }
      }
      // 3) 終盤：世界の4割以上を治める国家への加盟（関係が悪くなければ）
      // 統一目前になると、関係が多少悪くても、また政情の不安定な国ほど加盟を受け入れやすい
      if (isLead && share >= 0.4 && rr >= 10 - 120 * Math.max(0, share - 0.5)) {
        const weak = b.stab < 40 ? 1 + (40 - b.stab) / 20 : 1;
        const p = 0.004 * (share - 0.35) * td * (wb.passive + wb.federation + 0.2) * nukeF * weak;
        if (r.chance(p)) { mergeInto(w, a, b, 'accession'); busy.add(a.id); break; }
      }
    }
  }
  // 世界の過半を治める国家には、残った国も少しずつ歩み寄る（経済・文化の引力）
  if (lead && share >= 0.5) for (const o of states) if (o.id !== lead.id && o.alive) addRel(w, o.id, lead.id, 0.6 * (share - 0.4));
  // 急に大きくなる国への警戒：武力で広げる大国には周りの関係が少しずつ悪化する
  if (lead && share > 0.25 && doctrineOf(w, lead) === 'conquest') {
    for (const o of neighborsOf(w, lead.id)) addRel(w, o, lead.id, -0.4 * (share - 0.2) * 5);
  }
  measure(w, alive(w).filter((c) => c.kind === 'state'));
}

/** 最大の国家と、その人口・地域の割合。段階が上がったら記録する。統一（国家が1つだけ）と、その崩壊も記録する */
export function measure(w: World, states: Country[]) {
  const U = w.uni;
  let wp = 0; for (const c of alive(w)) wp += c.pop;
  let lead: Country | null = null;
  for (const c of states) if (!lead || c.pop > lead.pop) lead = c;
  if (!lead) return;
  U.lead = lead.id;
  U.share = states.length <= 1 ? 1 : clamp(lead.pop / Math.max(1, wp), 0, 1);
  let n = 0; for (const p of w.prov) if (p.owner === lead.id) n++;
  U.pshare = n / Math.max(1, w.prov.length);
  let st = 0; for (let i = 1; i < UNI_STAGES.length - 1; i++) if (U.share >= UNI_STAGES[i].at) st = i;
  if (states.length <= 1) st = 5;
  if (st === 5 && U.done < 0) {
    U.done = w.day;
    U.log.push({ d: w.day, t: `世界統一：${lead.name}` });
    news(w, 5, '統一', `世界統一：${lead.name}が世界で唯一の国家となった（ゲーム内の架空の出来事）`, [lead.id]);
  } else if (st < 5 && U.done >= 0) {
    U.done = -1;
    U.log.push({ d: w.day, t: '統一の崩壊：新しい国家が独立' });
    news(w, 5, '統一', '統一の崩壊：統一された世界から新しい国家が独立した（ゲーム内の架空の出来事）', [lead.id]);
  }
  if (st > U.best && st >= 2 && st < 5) {
    news(w, 5, '統一', `世界統一の段階が「${UNI_STAGES[st].n}」に：${lead.name}が世界の人口の${Math.round(U.share * 100)}%を治める`, [lead.id]);
    U.log.push({ d: w.day, t: `${UNI_STAGES[st].n}（${lead.name}）` });
  }
  U.stage = st; U.best = Math.max(U.best, st);
}

export { REGION_NAME };
