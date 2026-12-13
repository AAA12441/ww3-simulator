// 経済：GDP・成長率・インフレ・失業・財政・債務・為替・信用・人口・資源価格・貿易。戦争・制裁・政治と連動する。
// Meridian の世界経済（wx/macro.ts）の考え方（潜在成長・景気の循環・物価・財政・信用）を、全世界の国を軽く動かせる形に単純化した。
import type { World, Country } from './types';
import { T } from './tuning';
import { clamp, soft, rng, news, gdppc, reason, alive } from './util';
import { atWar, warsOf } from './war';
import { sanctioned } from './military';
import { yearOf } from './calendar';

/** 世界の指標（毎月、国の計算の前） */
export function globalMonth(w: World) {
  const r = rng(w, 'econ');
  const g = w.g;
  const cs = alive(w).filter((c) => c.kind === 'state');
  const wgdp = cs.reduce((t, c) => t + c.gdp, 0);
  if (!g.wgdp0) g.wgdp0 = wgdp;
  g.ci = clamp(wgdp / g.wgdp0, 0.5, 50);
  // 原油：産油国が戦争・制裁の当事国だと供給が減る。需要は世界の成長
  let disrupt = 0, foodDisrupt = 0;
  for (const war of w.wars) {
    if (war.end >= 0) continue;
    for (const id of [...war.a, ...war.b]) {
      const c = w.c[id];
      disrupt += c.oil * Math.min(1, c.gdp / 400) * (war.type === 'civil' ? 0.4 : 1);
      if (c.res.includes('wheat') || c.res.includes('corn') || c.res.includes('rice')) foodDisrupt += Math.min(1, c.gdp / 1500) * 0.5;
    }
  }
  // 制裁を受けている産油国（同じ国への複数の制裁は重ねず、制裁する国の経済規模で強さを決める）
  const sancW = new Map<number, number>();
  for (const s of w.sanc) if (s.end < 0 && s.sev >= 2) sancW.set(s.t, (sancW.get(s.t) ?? 0) + w.c[s.by].gdp);
  const wgdpAll = cs.reduce((t, c) => t + c.gdp, 0) || 1;
  for (const [t, v] of sancW) { const c = w.c[t]; if (c?.alive) disrupt += c.oil * 0.25 * Math.min(1, v / wgdpAll * 2) * Math.min(1, c.gdp / 400); }
  const oilT = 75 * (1 + soft(disrupt * 0.45, 2.5)) * (1 + (g.wg - 3) * 0.06) * (1 + g.tension / 400) * (1 + g.nukeWinter * 0.3);
  g.oil = clamp(g.oil + (oilT - g.oil) * 0.18 + r.norm() * 2.2, 20, 400);
  const foodT = 100 * (1 + soft(foodDisrupt * 0.3, 1.5)) * (1 + (g.oil - 75) / 600) * (1 + g.nukeWinter * 0.8);
  g.food = clamp(g.food + (foodT - g.food) * 0.15 + r.norm() * 1.5, 50, 400);
  // 貿易量：緊張・戦争・制裁で減る
  const sancN = w.sanc.filter((s) => s.end < 0).reduce((t, s) => t + s.sev, 0);
  const tradeT = 100 * (1 - Math.max(0, g.tension - 30) / 250) * (1 - Math.min(0.2, sancN / 1000)) * (1 - g.nukeWinter * 0.4) * (1 - Math.min(0.25, disrupt * 0.03));
  g.trade = clamp(g.trade + (tradeT - g.trade) * 0.12, 20, 200);
  // 世界の成長（GDPの加重平均）
  let tg = 0, tw = 0, ti = 0;
  for (const c of cs) { tg += c.g * c.gdp; ti += c.infl * c.gdp; tw += c.gdp; }
  g.wg = tw ? tg / tw : 0; g.winfl = tw ? ti / tw : 0;
  const rec = g.wg < 1.0;
  if (rec && !g.recession) news(w, 4, '経済', `世界経済が景気後退に（世界の成長率 ${g.wg.toFixed(1)}%）`, []);
  if (!rec && g.recession && g.wg > 2) news(w, 3, '経済', `世界経済が景気後退から回復（世界の成長率 ${g.wg.toFixed(1)}%）`, []);
  g.recession = rec ? true : g.wg > 2 ? false : g.recession;
  g.sentiment = clamp(g.sentiment * 0.7 + (-(g.tension - 35) * 0.25 + (g.oil > 110 ? -(g.oil - 110) * 0.1 : 0)) * 0.3 + r.norm() * 1.5, -30, 30);
  g.nukeWinter = Math.max(0, g.nukeWinter * 0.97 - 0.002);
}

/** 国ごとの経済（毎月） */
export function econMonth(w: World, c: Country) {
  const r = rng(w, 'econ');
  const g = w.g;
  const pc = gdppc(c);
  const wars = warsOf(w, c.id);
  const war = wars.length > 0;
  const sancSev = w.sanc.filter((s) => s.end < 0 && s.t === c.id).reduce((t, s) => t + s.sev * Math.min(1, w.c[s.by].gdp / 2000), 0);
  // 潜在成長：所得が低いほど高い（収束）、技術・安定で上がる
  const potential = clamp((pc < 3000 ? 4.8 : pc < 12000 ? 3.6 : pc < 30000 ? 2.5 : pc < 60000 ? 1.8 : 1.4) + (c.tech - 50) * 0.01 + (c.stab - 50) * 0.02 + (c.popG - 0.8) * 0.5, -1, 7.5);
  c.gTrend += (potential - c.gTrend) * 0.01;
  // 景気の循環（自己回帰＋揺れ）
  c.cycle = c.cycle * 0.92 + r.norm() * T.growthNoise;
  const open = Math.min(1, c.open / 80);
  const worldEff = (g.trade - 100) * 0.025 * open + g.sentiment * 0.025;
  const oilEff = (c.oil > 0.2 ? (g.oil - 75) * 0.02 * c.oil : -(g.oil - 75) * 0.008 * (1.2 - Math.min(1.2, c.energy))) - (g.food - 100) * 0.006 * (1.3 - Math.min(1.3, c.food));
  let warEff = 0;
  const occ = wars.length ? occupiedShare(w, c.id) : 0;
  for (const x of wars) {
    const mine = x.a.includes(c.id) ? x.a : x.b, theirs = x.a.includes(c.id) ? x.b : x.a;
    const rel = clamp(theirs.reduce((t, i) => t + w.c[i].pw.t, 0) / Math.max(1, mine.reduce((t, i) => t + w.c[i].pw.t, 0)), 0.15, 1.5);
    warEff -= ((x.type === 'civil' || x.type === 'independence' ? 3 : 1.5) + c.mobil * 1.5) * rel;
  }
  warEff -= occ * 18;
  warEff = Math.max(-T.warGdpHit * 100 * 1.6, warEff);
  // 周辺国の戦争の波及（難民・貿易の途絶）
  const nearWar = w.wars.some((x) => x.end < 0 && !x.a.includes(c.id) && !x.b.includes(c.id) && [...x.a, ...x.b].some((id) => w.c[id].region === c.region));
  const sancEff = -Math.min(T.sanctionHit * 100, sancSev * 1.4);
  const policyEff = c.policy === 'stimulus' ? 0.6 : c.policy === 'austerity' ? -0.6 : c.policy === 'war' ? 0.5 : 0;
  const recon = c.dmg > 0.02 && !war ? Math.min(3, c.dmg * 12) : 0; // 戦後復興の投資
  const instab = c.stab < 30 ? -(30 - c.stab) * 0.06 : 0;
  const crisisEff = c.crisis > 0 ? -3.5 : 0;
  const repar = -c.repar * 0.6;
  const target = c.gTrend + c.cycle + worldEff + oilEff + warEff + (nearWar ? -0.4 : 0) + sancEff + policyEff + recon + instab + crisisEff + repar - g.nukeWinter * 8;
  c.g = clamp(c.g + (target - c.g) * 0.35, -30, 25);
  c.gdp = Math.max(0.05, c.gdp * (1 + c.g / 100 / 12));
  // 損害の復旧
  if (!war) c.dmg = Math.max(0, c.dmg - 0.0035 - (c.policy === 'stimulus' ? 0.001 : 0));
  // インフレ：目標へ戻る力・原油と食料・為替・戦時の財政
  const inflT = T.inflTarget + (pc < 5000 ? 2.5 : 0) + (g.oil - 75) * 0.04 * (1.3 - Math.min(1.3, c.energy)) + (g.food - 100) * 0.05 * (1.3 - Math.min(1.3, c.food))
    + (war ? 4 + c.mobil * 4 : 0) + Math.min(15, Math.max(0, c.deficit - 6) * (c.rating < 45 ? 1 : 0.25)) + sancSev * 2 + (c.crisis > 0 ? 6 : 0) - (c.infl > 40 && c.policy === 'austerity' ? 12 : 0) /* 安定化策 */ + Math.max(0, c.g - c.gTrend) * 0.3;
  c.infl = clamp(c.infl + (inflT - c.infl) * (c.infl > 50 ? 0.12 : 0.08) + r.norm() * 0.25, -3, T.inflMax);
  if (c.infl > 50 && !c.reasons.some((x) => x.d > w.day - 200 && x.t.includes('高インフレ'))) reason(c, w.day, '経済', `高インフレ（年率 ${c.infl.toFixed(0)}%）への対応に追われている`);
  // 失業（オークンの法則）
  c.unemp = clamp(c.unemp + ((c.unemp0 - (c.g - c.gTrend) * 0.45 + (war ? -c.mobil * 3 : 0)) - c.unemp) * 0.1, 0.5, 45);
  // 財政：歳出＝基本＋軍事費＋利払い＋戦費＋復興。赤字が債務に積み上がる
  const rate = clamp(2 + (100 - c.rating) * 0.08 + Math.max(0, c.infl) * 0.4, 0.5, 60);
  const interest = (c.debt * rate) / 100 * 0.6;
  const spend = c.rev + 1.5 + (c.milex - 1.5) + interest * 0.3 + (war ? 2 + c.mobil * 4 : 0) + (c.dmg > 0.02 ? c.dmg * 8 : 0) + (c.policy === 'stimulus' ? 2 : c.policy === 'austerity' ? -2.5 : 0);
  const revenue = c.rev * (1 + Math.min(0, c.g) * 0.01);
  c.deficit = clamp(spend - revenue, -10, 40);
  // 債務／GDP：赤字で増え、名目成長で薄まる
  const nominal = c.g + Math.min(c.infl, 60);
  c.debt = clamp(c.debt + c.deficit / 12 - (c.debt * nominal) / 100 / 12, 0, 600);
  // 信用：債務・成長・安定・戦争・インフレ
  const ratingT = clamp(88 - Math.max(0, c.debt - 60) * 0.25 + c.g * 1.5 + (c.stab - 50) * 0.4 - (war ? 12 : 0) - Math.max(0, c.infl - 10) * 0.3 - sancSev * 6 + (pc > 30000 ? 8 : pc < 3000 ? -10 : 0), 5, 100);
  c.rating += (ratingT - c.rating) * 0.04;
  // 為替（1 = 開始時点）：インフレの差・戦争・制裁・危機で下がる
  const fxT = -(c.infl - g.winfl) * 0.003 - (war ? 0.01 : 0) - sancSev * 0.004 - (c.crisis > 0 ? 0.03 : 0) + (c.rating - 60) * 0.0002;
  c.fx = clamp(c.fx * (1 + fxT / 1 + r.norm() * 0.004), 0.001, 5);
  // 債務危機
  if (c.crisis > 0) {
    c.crisis--;
    if (c.crisis === 0) { news(w, 2, '経済', `${c.name}の金融・財政危機が収束`, [c.id]); }
  } else if ((c.debt > T.debtCrisis && c.rating < 38 && c.g < 0) || c.infl > 120 || (c.rating < 25 && r.chance(0.05))) {
    c.crisis = 10 + r.int(14);
    c.policy = 'austerity';
    const imf = c.orgs.includes('un') && !sanctioned(w, c.id);
    news(w, c.gdp > 400 ? 4 : 3, '経済', `${c.name}で経済危機（${c.infl > 120 ? '高インフレ' : '債務危機'}）${imf ? '。国際機関の支援を要請' : ''}`, [c.id]);
    reason(c, w.day, '経済', `経済危機のため緊縮財政に転換（債務 ${c.debt.toFixed(0)}%・格付けの指標 ${c.rating.toFixed(0)}）`);
    if (imf) c.debt = Math.max(0, c.debt - 8);
  }
  // 産業・技術
  c.tech = clamp(c.tech + 0.012 + (c.g > 0 ? 0.004 : -0.004) - (war ? 0.01 : 0) - (sancSev > 1 ? 0.01 : 0) - g.nukeWinter * 0.05, 1, 100);
  c.ind = clamp(c.ind + (c.policy === 'war' ? 0.05 : 0) + (c.g - 2) * 0.004 - c.dmg * 0.05, 1, 100);
  c.open = clamp(c.open * (1 + ((g.trade - 100) / 100) * 0.01) - sancSev * 0.05, 3, 220);
  // 人口：自然増（所得が上がると出生率が下がる人口転換）・戦争・難民
  const pcNow = gdppc(c);
  // 豊かな国の人口減少は、長い年月の間に置き換え水準の近くへ戻る（数百年で人口が減り続けないように）
  const yrs = Math.max(0, yearOf(w.day) - 2027);
  const popFloor = pcNow > 30000 ? -0.4 + Math.min(0.38, yrs * 0.0025) : pcNow > 12000 ? -0.1 + Math.min(0.1, yrs * 0.001) : pcNow > 4000 ? 0.3 : 0.9;
  c.popG += (popFloor - c.popG) * 0.0035;
  const growth = c.popG - (c.g < -5 ? 0.3 : 0) - g.nukeWinter * 2;
  c.pop = Math.max(0.005, c.pop * (1 + growth / 100 / 12));
  // 難民：帰還（戦争が終わると）・再定住
  if (!war && c.refOut > 0) { const back = c.refOut * 0.03; c.refOut -= back; c.pop += back; }
  if (c.refIn > 0) c.refIn *= 0.995;
  // 賠償の支払い
  if (c.repar > 0) c.repar = Math.max(0, c.repar - 0.02);
}
export function occupiedShare(w: World, id: number) {
  let tot = 0, occ = 0;
  for (let i = 0; i < w.prov.length; i++) {
    const p = w.prov[i]; if (p.owner !== id) continue;
    tot++; if (p.occ >= 0) occ++;
  }
  return tot ? occ / tot : 0;
}
export { atWar };
