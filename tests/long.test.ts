// 長期試験（既定は100年。世界統一まで見るときは Y=500）（時間がかかるので LONG=1 のときだけ）。結果は docs/sim/long.json
import { describe, it, expect } from 'vitest';
import { writeFileSync, mkdirSync } from 'node:fs';
import { newWorld } from '../src/engine/init';
import { run } from '../src/engine/sim';
import { activeWars } from '../src/engine/war';

const LONG = process.env.LONG === '1';
const YEARS = Number(process.env.Y ?? 100);
const SEEDS = (process.env.SEEDS ?? '1,2,3').split(',').map(Number);

describe.skipIf(!LONG)('長期の試験', () => {
  it(`${YEARS}年 × シード ${SEEDS.join(',')}`, () => {
    const out: unknown[] = [];
    for (const seed of SEEDS) {
      const w = newWorld({ seed });
      const t0 = performance.now();
      const rows: Record<string, number>[] = [];
      let maxPw = 0, maxInfl = 0, maxWars = 0, unifiedAt = 0;
      for (let y = 1; y <= YEARS; y++) {
        run(w, 365);
        const st = w.c.filter((c) => c.alive && c.kind === 'state');
        const pw = st.reduce((t, c) => t + c.pw.t, 0);
        maxPw = Math.max(maxPw, pw); maxWars = Math.max(maxWars, activeWars(w).length);
        maxInfl = Math.max(maxInfl, ...st.map((c) => c.infl));
        for (const c of st) { expect(Number.isFinite(c.gdp) && c.pop > 0 && c.gdp > 0).toBe(true); }
        if (y % 10 === 0) rows.push({ y, states: st.length, wars: activeWars(w).length, tension: Math.round(w.g.tension), wg: +w.g.wg.toFixed(2), pop: +(st.reduce((t, c) => t + c.pop, 0) / 1000).toFixed(2), pw: Math.round(pw / 1000), oil: Math.round(w.g.oil), uni: Math.round(w.uni.share * 100), stage: w.uni.stage });
        if (w.uni.done >= 0 && !unifiedAt) unifiedAt = 2026 + y;
      }
      const ms = (performance.now() - t0) / (YEARS * 365);
      out.push({ seed, msPerDay: +ms.toFixed(2), stats: w.stats, uni: { unifiedAt, share: +w.uni.share.toFixed(2), stage: w.uni.stage, merges: w.uni.merges, conquests: w.uni.conquests, lead: w.c[w.uni.lead]?.name }, maxActiveWars: maxWars, maxInfl: Math.round(maxInfl), maxPowerK: Math.round(maxPw / 1000), rows });
      // 統合・併合で消えた国を除き、不自然な消滅が少ないこと
      expect(w.stats.gone - w.uni.merges - w.uni.conquests).toBeLessThan(15);
      expect(maxInfl).toBeLessThanOrEqual(400);
      expect(maxWars).toBeLessThan(25);
    }
    mkdirSync('docs/sim', { recursive: true });
    writeFileSync('docs/sim/long.json', JSON.stringify({ years: YEARS, date: new Date().toISOString().slice(0, 10), results: out }, null, 1));
  }, 4 * 3600 * 1000);
});
