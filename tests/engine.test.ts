// エンジンの自動テスト：同じシードの再現、保存と読み込みで状態が続くこと、値が壊れないこと、短期・長期の性質
import { describe, it, expect } from 'vitest';
import { newWorld } from '../src/engine/init';
import { run } from '../src/engine/sim';
import { serialize, deserialize, fingerprint } from '../src/engine/save';
import { activeWars } from '../src/engine/war';
import type { World } from '../src/engine/types';
import { PROV, PROV_ADJ } from '../src/engine/static';
import { rleEncode, rleDecode } from '../src/engine/util';
import { gzipSync, strToU8 } from 'fflate';
import PROV_V1 from '../src/data/gen/prov_v1.json';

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
    expect(w.prov.length).toBeGreaterThan(2500);
    expect(invariants(w)).toEqual([]);
  });
  it('開始時点の紛争（ロシア・ウクライナ、スーダン、ミャンマー）', () => {
    const names = activeWars(w).map((x) => x.name).join(',');
    expect(names).toContain('ロシア・ウクライナ');
    expect(names).toContain('スーダン');
    expect(names).toContain('ミャンマー');
  });
  it('地域は実在の行政区画（日本は47都道府県、名前つき）', () => {
    const jp = w.c.find((c) => c.iso === 'JP')!;
    const own = PROV.filter((p) => p.iso === 'JP');
    expect(own.length).toBe(47);
    expect(own.map((p) => p.n)).toContain('東京都');
    expect(PROV[jp.capProv].n).toBe('東京都');
    const s = own.reduce((t, p) => t + p.s, 0);
    expect(Math.abs(s - 1)).toBeLessThan(0.01);
    // 隣接：本州の県は隣の県とつながる
    const tokyo = PROV.findIndex((p) => p.n === '東京都'), kanagawa = PROV.findIndex((p) => p.n === '神奈川県');
    expect(PROV_ADJ[tokyo]).toContain(kanagawa);
  });
  it('開始時点のロシアの支配地域は占領として表す（帰属はウクライナ）', () => {
    const ua = w.c.find((c) => c.iso === 'UA')!, ru = w.c.find((c) => c.iso === 'RU')!;
    const crimea = PROV.findIndex((p) => p.n === 'クリミア自治共和国');
    expect(w.prov[crimea].owner).toBe(ua.id);
    expect(w.prov[crimea].occ).toBe(ru.id);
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
  it('別の世界を動かした後でも、同じシードなら同じ歴史になる（初期データを書き換えない）', () => {
    const a = newWorld({ seed: 7 }); run(a, 1825); const fa = fingerprint(a);
    const other = newWorld({ seed: 8 }); run(other, 365 * 25); // 統合・併合・独立が起きる
    const b = newWorld({ seed: 7 }); run(b, 1825);
    expect(fingerprint(b)).toBe(fa);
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
  it('国が不自然に消えない（統合・併合で消えた国を除く）', () => { expect(w.stats.gone - w.uni.merges - w.uni.conquests).toBeLessThanOrEqual(4); });
  it('世界統一への動きは最初はゆっくり（10年で統合は少数）', () => {
    expect(w.uni.merges).toBeLessThanOrEqual(15);
    expect(w.uni.done).toBe(-1);
    expect(w.uni.share).toBeGreaterThan(0.1);
  });
  it('物価・軍事力が発散しない', () => {
    const st = w.c.filter((c) => c.alive && c.kind === 'state');
    expect(st.filter((c) => c.infl > 100).length).toBeLessThanOrEqual(3);
    const pw = st.reduce((t, c) => t + c.pw.t, 0);
    expect(pw).toBeLessThan(15e6);
  });
  it('選挙と政権交代が起きる', () => { expect(w.stats.elections).toBeGreaterThan(100); });
  it('世界緊張度は 0〜100 の中で動く', () => { expect(Math.max(...tension) - Math.min(...tension)).toBeGreaterThan(1); });
});

describe('旧版（地域517）のセーブの移行', () => {
  it('位置の近い地域に持ち主を移し、首都・年ごとの記録も直す', () => {
    const w = newWorld({ seed: 5 });
    run(w, 30);
    const V1 = PROV_V1 as unknown as { p: [string, number, number][]; cap: Record<string, number> };
    const id = new Map(w.c.map((c) => [c.iso, c.id]));
    // 版1の形に戻す：地域517、首都は旧番号、年ごとの記録は配列
    const old = JSON.parse(JSON.stringify(w));
    old.prov = V1.p.map(([iso]) => ({ owner: id.get(iso) ?? id.get('CN'), occ: -1, dmg: 0 }));
    for (const c of old.c) if (V1.cap[c.iso] != null) c.capProv = V1.cap[c.iso];
    for (const x of old.wars) { x.fronts = []; x.aim.provs = []; }
    for (const s of old.snaps) { s.owners = old.prov.map((p: { owner: number }) => p.owner); delete s.ow; }
    delete old.uni;
    const bytes = gzipSync(strToU8(JSON.stringify({ magic: 'WW3S', v: 1, w: old })));
    const m = deserialize(bytes);
    expect(m.prov.length).toBe(PROV.length);
    const jp = m.c.find((c) => c.iso === 'JP')!;
    expect(PROV[jp.capProv].n).toBe('東京都');
    expect(m.prov.filter((p, i) => PROV[i].iso === 'JP' && p.owner !== jp.id).length).toBe(0);
    expect(rleDecode(m.snaps[0].ow).length).toBe(PROV.length);
    expect(m.uni.lead).toBeGreaterThanOrEqual(0);
    run(m, 30);
    expect(invariants(m)).toEqual([]);
  });
  it('持ち主の並びの圧縮は元に戻せる', () => {
    const a = [1, 1, 1, 2, -3, -3, 5];
    expect(rleDecode(rleEncode(a))).toEqual(a);
  });
});
