// 画面の状態：Web Worker とのやり取り、設定、保存、ポップアップ、画面の切り替え。
import { signal, computed } from '@preact/signals';
import type { Frame } from '../engine/view';
import type { News } from '../engine/types';
import type { ToWorker, FromWorker, QueryKind } from '../worker/protocol';
import { putSave, getSave, listSaves, putLine, type SaveRec } from './idb';

export const frame = signal<Frame | null>(null);
export const relRow = signal<number[] | null>(null);
export const speed = signal(0);
export const untilDay = signal(-1);
export const perf = signal(0);
export const ready = signal(false);
export const toast = signal<string>('');
export const popups = signal<(News & { ds: string })[]>([]);
export const selected = signal(-1); // 地図で選んだ国
export const route = signal(location.hash.slice(1) || '/map');
export const newsLog = signal<(News & { ds: string })[]>([]); // 受け取ったニュース（直近）
// 画面をスクロール・スワイプしている間は一覧の差し替えを止める（中身が動いて画面がぐらつかないように）
export const scrolling = signal(false);
let scrollT = 0;
export function markScroll() {
  if (!scrolling.value) scrolling.value = true;
  clearTimeout(scrollT); scrollT = setTimeout(() => { if (!touching) scrolling.value = false; }, 600) as unknown as number;
}
let touching = false;
export function setTouching(on: boolean) { touching = on; markScroll(); }

export interface Settings { stopOnMajor: boolean; popupMin: number; popupsOn: boolean; autosave: boolean; labels: boolean }
const SKEY = 'ww3sim:settings';
export const settings = signal<Settings>({ stopOnMajor: false, popupMin: 5, popupsOn: true, autosave: true, labels: true, ...JSON.parse(localStorage.getItem(SKEY) || '{}') });
export function setSettings(p: Partial<Settings>) {
  settings.value = { ...settings.value, ...p };
  localStorage.setItem(SKEY, JSON.stringify(settings.value));
  send({ t: 'opts', stopOnMajor: settings.value.stopOnMajor, popupMin: settings.value.popupsOn ? settings.value.popupMin : 99 });
}

export const countries = computed(() => frame.value?.countries ?? []);
export const cById = (id: number) => frame.value?.countries[id];

window.addEventListener('hashchange', () => { route.value = location.hash.slice(1) || '/map'; });
export function go(path: string) { if (location.hash.slice(1) !== path) location.hash = path; else route.value = path; }

const worker = new Worker(new URL('../worker/sim.worker.ts', import.meta.url), { type: 'module' });
export function send(m: ToWorker, tr?: Transferable[]) { worker.postMessage(m, tr ?? []); }

let qid = 1;
const pending = new Map<number, (v: unknown) => void>();
const savePending = new Map<number, (v: Extract<FromWorker, { t: 'saved' }>) => void>();
export function query<T>(kind: QueryKind, ...args: unknown[]): Promise<T> {
  const id = qid++;
  return new Promise((res) => { pending.set(id, res as (v: unknown) => void); send({ t: 'q', id, kind, args }); });
}

worker.onmessage = (e: MessageEvent<FromWorker>) => {
  const m = e.data;
  switch (m.t) {
    case 'ready': break;
    case 'frame':
      frame.value = m.f; relRow.value = m.rel; speed.value = m.speed; untilDay.value = m.until; perf.value = m.perf; ready.value = true;
      if (m.f.news.length) newsLog.value = [...newsLog.value, ...m.f.news].slice(-200);
      break;
    case 'popup':
      popups.value = [...popups.value, ...m.list].slice(-8);
      if (m.paused) toast.value = '重要な出来事のため一時停止しました';
      break;
    case 'saved': savePending.get(m.id)?.(m); savePending.delete(m.id); break;
    case 'r': pending.get(m.id)?.(m.data); pending.delete(m.id); break;
    case 'error': toast.value = `エラー：${m.msg}`; break;
  }
};
worker.onerror = (e) => { toast.value = `計算の処理でエラーが起きました：${e.message}`; };

export function setSpeed(v: number) { send({ t: 'speed', v }); speed.value = v; }
export function runUntil(day: number) { send({ t: 'until', day }); }
export function select(id: number) { selected.value = id; send({ t: 'sel', id }); }

export function newGame(seed: number, name?: string) {
  newsLog.value = []; popups.value = []; selected.value = -1;
  send({ t: 'new', seed, name });
  localStorage.setItem('ww3sim:lastSeed', String(seed));
}
export function randomSeed() { return (Math.random() * 2 ** 31) >>> 0; }

let sid = 1;
function requestSave(): Promise<Extract<FromWorker, { t: 'saved' }>> {
  const id = sid++;
  return new Promise((res) => { savePending.set(id, res); send({ t: 'save', id }); });
}
export async function saveTo(slot: string, label?: string) {
  const m = await requestSave();
  const rec: SaveRec = { slot, name: label ?? m.meta.name, seed: m.meta.seed, day: m.meta.day, date: m.meta.date, savedAt: Date.now(), bytes: m.bytes, size: m.bytes.length };
  await putSave(rec);
  await putLine(`${m.meta.seed}:${m.meta.name}`, m.line);
  return rec;
}
export async function loadFrom(slot: string) {
  const r = await getSave(slot);
  if (!r) throw new Error('この枠にはセーブがありません');
  newsLog.value = []; popups.value = [];
  send({ t: 'load', bytes: r.bytes });
}
export async function exportSave(): Promise<Blob> {
  const m = await requestSave();
  return new Blob([m.bytes as BlobPart], { type: 'application/gzip' });
}
export function importBytes(bytes: Uint8Array) { newsLog.value = []; popups.value = []; send({ t: 'load', bytes }, [bytes.buffer]); }
export { listSaves };

// 自動保存：進行中は2分ごと、ページを閉じる前にも
let lastAuto = Date.now();
setInterval(() => {
  if (!settings.value.autosave || !frame.value || speed.value === 0 && Date.now() - lastAuto < 600000) return;
  if (Date.now() - lastAuto > 120000) { lastAuto = Date.now(); saveTo('auto', '自動保存').catch(() => {}); }
}, 10000);
document.addEventListener('visibilitychange', () => { if (document.hidden && settings.value.autosave && frame.value) { saveTo('auto', '自動保存').catch(() => {}); } });

export async function boot() {
  setSettings({});
  try {
    const auto = await getSave('auto');
    if (auto) { send({ t: 'load', bytes: auto.bytes }); toast.value = `前回の続き（${auto.date}）を読み込みました`; return; }
  } catch { /* IndexedDB が使えない環境では新しい世界から */ }
  newGame(Number(localStorage.getItem('ww3sim:lastSeed')) || 2027);
}
