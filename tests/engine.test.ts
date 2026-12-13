// エンジンの自動テスト：同じシードの再現、保存と読み込みで状態が続くこと、値が壊れないこと、短期・長期の性質
import { describe, it, expect } from 'vitest';
import { newWorld } from '../src/engine/init';
import { run } from '../src/engine/sim';
import { serialize, deserialize, fingerprint } from '../src/engine/save';
import { activeWars } from '../src/engine/war';
import type { World } from '../src/engine/types';

function invariants(w: World) {
  const bad: string[] = [];
  for (const c of w.c) {
    if (!c.alive) continue;
    for (const [k, v] of Object.entries({ pop: c.pop, gdp: c.gdp, act: c.act, pw: c.pw.t, stab: c.stab, appr: c.appr, weary: c.weary, infl: c.infl, debt: c.debt, milex: c.milex }))
      if (!Number.isFinite(v)) bad.push(`${c.name}.${k}=${v}`);
    if (c.pop <= 0 || c.gdp <= 0 || c.act < 0 || c.nukes < 0) bad.push(`${c.name} 負の値`);
    for (const [id, n] of Object.entries(c.inv)) if (!(n >= 0)) bad.push(`${c.name}.inv.${id}=${n}`);
    if (c.stab < 0 || c.stab > 100 || c.appr < 0 || c.appr > 100) bad.push(`${c.name} 範囲外`);
  }
  for (const p of w.prov) if (!w.c[p.owner]?.alive) bad.push(`地域の持ち主が消滅 ${p.owner}`);
  for (const v of w.rel) if (!Number.isFinite(v)) { bad.push('関係の値が壊れた'); break; }
  if (!Number.isFinite(w.g.tension) || w.g.tension < 0 || w.g.tension > 100) bad.push('世界緊張度');
  return bad;
}

describe('初期状態', () => {
  const w = newWorld({ seed: 1 });
  it('199の国・地域（香港・マカオは中国の一部）と地域の持ち主', () => {
    expect(w.c.filter((c) => c.alive).length).toBeGreaterThanOrEqual(195);
    expect(w.prov.length).toBeGreaterThan(500);
    expect(invariants(w)).toEqual([]);
  });
  it('開始時点の紛争（ロシア・ウクライナ、スーダン、ミャンマー）', () => {
    const names = activeWars(w).map((x) => x.name).join(',');
    expect(names).toContain('ロシア・ウクライナ');
    expect(names).toContain('スーダン');
    expect(names).toContain('ミャンマー');
  });
  it('実在の指導者には性格の数値がない', () => {
    for (const L of w.leaders.filter((l) => l.real)) expect(L.tr).toBeNull();
  });
});

describe('再現性と保存', () => {
  it('同じシードなら同じ歴史になる', () => {
    const a = newWorld({ seed: 42 }); run(a, 400);
    const b = newWorld({ seed: 42 }); run(b, 400);
    expect(fingerprint(a)).toBe(fingerprint(b));
  });
  it('違うシードなら違う歴史になる', () => {
    const a = newWorld({ seed: 1 }); run(a, 300);
    const b = newWorld({ seed: 2 }); run(b, 300);
    expect(fingerprint(a)).not.toBe(fingerprint(b));
  });
  it('保存して読み込んでも、そのまま同じ道筋で続く', () => {
    const a = newWorld({ seed: 7 }); run(a, 500);
    const b = deserialize(serialize(a));
    expect(fingerprint(b)).toBe(fingerprint(a));
    run(a, 300); run(b, 300);
    expect(fingerprint(b)).toBe(fingerprint(a));
  });
  it('壊れたデータは分かりやすい理由で断る', () => {
    expect(() => deserialize(new Uint8Array([1, 2, 3]))).toThrow(/セーブデータ/);
  });
});

describe('10年の試運転', () => {
  const w = newWorld({ seed: 3 });
  const tension: number[] = [];
  for (let y = 0; y < 10; y++) { run(w, 365); tension.push(w.g.tension); }
  it('値が壊れない（NaN・負の人口や兵器がない）', () => { expect(invariants(w)).toEqual([]); });
  it('戦争が起き、終わる（乱発しない）', () => {
    expect(w.stats.wars).toBeGreaterThan(0);
    expect(w.stats.wars).toBeLessThan(40);
    expect(w.wars.filter((x) => x.end >= 0).length).toBeGreaterThan(0);
    expect(activeWars(w).length).toBeLessThan(12);
  });
  it('国が不自然に消えない', () => { expect(w.stats.gone).toBeLessThanOrEqual(4); });
  it('物価・軍事力が発散しない', () => {
    const st = w.c.filter((c) => c.alive && c.kind === 'state');
    expect(st.filter((c) => c.infl > 100).length).toBeLessThanOrEqual(3);
    const pw = st.reduce((t, c) => t + c.pw.t, 0);
    expect(pw).toBeLessThan(15e6);
  });
  it('選挙と政権交代が起きる', () => { expect(w.stats.elections).toBeGreaterThan(100); });
  it('世界緊張度は 0〜100 の中で動く', () => { expect(Math.max(...tension) - Math.min(...tension)).toBeGreaterThan(1); });
});
