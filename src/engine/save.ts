// セーブ：世界の状態を JSON にして gzip で圧縮する。数値は丸めない（読み込んだ後も同じ乱数・同じ道筋で続く）。
// 形式を変えたら SAVE_VERSION を上げ、migrate に「足りない項目を足す」処理を書く。
import { gzipSync, gunzipSync, strToU8, strFromU8 } from 'fflate';
import type { World } from './types';
import { SAVE_VERSION } from './init';
import { resetRng } from './util';
import { invalidateRelCtx } from './init';
import { invalidateNeighbors } from './war';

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
export function migrate(w: World, _from: number): World {
  w.g.ci ??= 1;
  w.g.wgdp0 ??= 0;
  w.truces ??= [];
  w.armsTrade ??= [];
  w.popups ??= [];
  w.v = SAVE_VERSION;
  return w;
}

/** 状態の要約（保存・読み込みで中身が変わっていないかの確認に使う） */
export function fingerprint(w: World): string {
  const s = JSON.stringify(w);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16) + ':' + s.length;
}
