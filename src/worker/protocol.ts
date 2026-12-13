// 画面と Web Worker の間のメッセージ
import type { Frame } from '../engine/view';
import type { News } from '../engine/types';

export type QueryKind = 'country' | 'war' | 'wars' | 'weapons' | 'arms' | 'milrank' | 'diplomacy' | 'pair' | 'economy' | 'news' | 'rank' | 'history' | 'snapshot' | 'compare' | 'worldline' | 'uni';

export type ToWorker =
  | { t: 'new'; seed: number; name?: string }
  | { t: 'load'; bytes: Uint8Array }
  | { t: 'save'; id: number }
  | { t: 'speed'; v: number }
  | { t: 'until'; day: number }
  | { t: 'opts'; stopOnMajor: boolean; popupMin: number }
  | { t: 'sel'; id: number }
  | { t: 'step'; days: number }
  | { t: 'q'; id: number; kind: QueryKind; args: unknown[] };

export type FromWorker =
  | { t: 'ready' }
  | { t: 'frame'; f: Frame; rel: number[] | null; speed: number; until: number; perf: number }
  | { t: 'popup'; list: (News & { ds: string })[]; paused: boolean }
  | { t: 'saved'; id: number; bytes: Uint8Array; meta: { seed: number; name: string; day: number; date: string }; line: unknown }
  | { t: 'r'; id: number; data: unknown; err?: string }
  | { t: 'error'; msg: string };
