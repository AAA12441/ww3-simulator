// セーブ：世界の状態を JSON にして gzip で圧縮する。数値は丸めない（読み込んだ後も同じ乱数・同じ道筋で続く）。
// 形式を変えたら SAVE_VERSION を上げ、migrate に「足りない項目を足す」処理を書く。
import { gzipSync, gunzipSync, strToU8, strFromU8 } from 'fflate';
import type { World } from './types';
import { SAVE_VERSION } from './init';
import { resetRng, rleEncode, tidy } from './util';
import { PROV, GEO } from './static';
import PROV_V1 from '../data/gen/prov_v1.json';
import { invalidateRelCtx } from './init';
import { invalidateNeighbors } from './war';
import { measure } from './unify';

const MAGIC = 'WW3S';

export function serialize(w: World): Uint8Array {
  const json = JSON.stringify({ magic: MAGIC, v: SAVE_VERSION, w });
  return gzipSync(strToU8(json), { level: 6 });
}

export function deserialize(bytes: Uint8Array): World {
  let text: string;
  try { text = strFromU8(gunzipSync(bytes)); } catch { throw new Error('セーブデータを展開できません（壊れているか、形式が違います）'); }
  let o: { magic?: string; v?: number; w?: World };
  try { o = JSON.parse(text); } catch { throw new Error('セーブデータの内容を読めません'); }
  if (o.magic !== MAGIC || !o.w) throw new Error('WW3 Simulator のセーブデータではありません');
  if ((o.v ?? 0) > SAVE_VERSION) throw new Error('新しい版で作られたセーブデータです。ページを更新してください');
  const w = migrate(o.w, o.v ?? 0);
  resetRng(w); invalidateRelCtx(); invalidateNeighbors();
  return w;
}

/** 古いセーブに足りない項目を足す（既存の値は変えない） */
export function migrate(w: World, from: number): World {
  if (from < 2 && w.prov.length !== PROV.length) remapProvinces(w);
  w.g.ci ??= 1;
  w.g.wgdp0 ??= 0;
  w.truces ??= [];
  w.armsTrade ??= [];
  w.popups ??= [];
  w.uni ??= { lead: -1, share: 0, pshare: 0, stage: 0, best: 0, done: -1, merges: 0, conquests: 0, log: [] };
  if (w.uni.lead < 0) measure(w, w.c.filter((c) => c.alive && c.kind === 'state'));
  // 古いセーブの文章に残った長い小数を1桁に
  for (const n of w.news) n.t = tidy(n.t);
  for (const n of w.major) n.t = tidy(n.t);
  for (const h of w.hist) h.t = tidy(h.t);
  for (const c of w.c) for (const r of c.reasons) r.t = tidy(r.t);
  for (const x of w.wars) { for (const l of x.log) l.t = tidy(l.t); x.cause = tidy(x.cause); }
  for (const cr of w.crises) cr.why = tidy(cr.why);
  w.v = SAVE_VERSION;
  return w;
}

/**
 * 版1（地域517）→ 版2（実在の行政区画）：新しい地域ごとに、同じ国の中で位置が最も近い旧地域の状態（持ち主・占領・損害）を写す。
 * 地域の番号を持つもの（首都・戦争の目標・戦線・年ごとの記録）も置き換える。
 */
function remapProvinces(w: World) {
  const V1 = PROV_V1 as unknown as { p: [string, number, number][]; cap: Record<string, number> };
  const near = (iso: string, x: number, y: number, cand: number[], pos: (i: number) => [number, number]) => {
    let b = -1, bd = 1e18;
    for (const i of cand) { const [px, py] = pos(i); const d = (px - x) ** 2 + (py - y) ** 2; if (d < bd) { bd = d; b = i; } }
    return b;
  };
  const oldBy: Record<string, number[]> = {}; V1.p.forEach(([iso], i) => (oldBy[iso] ??= []).push(i));
  const newBy: Record<string, number[]> = {}; PROV.forEach((p) => (newBy[p.iso] ??= []).push(p.id));
  const n2o = PROV.map((p) => near(p.iso, p.x, p.y, oldBy[p.iso] ?? [], (i) => [V1.p[i][1], V1.p[i][2]]));
  const o2n = V1.p.map(([iso, x, y]) => near(iso, x, y, newBy[iso] ?? [], (i) => [PROV[i].x, PROV[i].y]));
  const map1 = (o: number) => (o >= 0 && o < o2n.length && o2n[o] >= 0 ? o2n[o] : 0);
  const old = w.prov;
  w.prov = PROV.map((_, i) => { const o = old[n2o[i]] ?? old[0]; return { owner: o.owner, occ: o.occ, dmg: o.dmg }; });
  for (const c of w.c) {
    const g = GEO.countries[c.iso];
    if (g && V1.cap[c.iso] === c.capProv) c.capProv = g.first + g.cap;
    else c.capProv = map1(c.capProv);
  }
  for (const x of w.wars) {
    x.aim.provs = [...new Set(x.aim.provs.map(map1))];
    const seen = new Set<number>();
    x.fronts = x.fronts.map((f) => ({ ...f, p: map1(f.p) })).filter((f) => (seen.has(f.p) ? false : (seen.add(f.p), true)));
  }
  for (const s of w.snaps) if (s.owners) { s.ow = rleEncode(PROV.map((_, i) => s.owners![n2o[i]] ?? -1)); delete s.owners; }
}

/** 状態の要約（保存・読み込みで中身が変わっていないかの確認に使う） */
export function fingerprint(w: World): string {
  const s = JSON.stringify(w);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16) + ':' + s.length;
}
