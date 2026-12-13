// 端末への保存（IndexedDB）。セーブ枠と世界線の要約。
const DB = 'ww3sim';
let dbp: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('saves'); d.createObjectStore('lines'); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx<T>(store: string, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await open();
  return new Promise((res, rej) => { const t = d.transaction(store, mode); const q = f(t.objectStore(store)); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
}
export interface SaveRec { slot: string; name: string; seed: number; day: number; date: string; savedAt: number; bytes: Uint8Array; size: number }
export const putSave = (r: SaveRec) => tx('saves', 'readwrite', (s) => s.put(r, r.slot));
export const getSave = (slot: string) => tx<SaveRec | undefined>('saves', 'readonly', (s) => s.get(slot));
export const delSave = (slot: string) => tx('saves', 'readwrite', (s) => s.delete(slot));
export async function listSaves(): Promise<Omit<SaveRec, 'bytes'>[]> {
  const all = await tx<SaveRec[]>('saves', 'readonly', (s) => s.getAll());
  return all.map(({ bytes: _b, ...m }) => m).sort((a, b) => b.savedAt - a.savedAt);
}
export const putLine = (key: string, v: unknown) => tx('lines', 'readwrite', (s) => s.put(v, key));
export const delLine = (key: string) => tx('lines', 'readwrite', (s) => s.delete(key));
export async function listLines(): Promise<{ key: string; v: any }[]> {
  const d = await open();
  return new Promise((res, rej) => {
    const out: { key: string; v: any }[] = [];
    const q = d.transaction('lines', 'readonly').objectStore('lines').openCursor();
    q.onsuccess = () => { const c = q.result; if (c) { out.push({ key: String(c.key), v: c.value }); c.continue(); } else res(out); };
    q.onerror = () => rej(q.error);
  });
}
