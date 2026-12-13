// シミュレーションを動かす Web Worker。画面とは独立に、決まった速さで1日ずつ進める。
import { newWorld } from '../engine/init';
import { step } from '../engine/sim';
import { serialize, deserialize } from '../engine/save';
import * as V from '../engine/view';
import { fmtDate } from '../engine/calendar';
import type { World } from '../engine/types';
import type { ToWorker, FromWorker } from './protocol';

let w: World | null = null;
let speed = 0; // 1秒あたりの日数（0＝停止）
let until = -1; // この日まで進めて止まる
let acc = 0;
let last = performance.now();
let lastFrame = 0;
let newsSent = 0;
let sel = -1;
let stopOnMajor = false;
let popupMin = 5;
let dirty = true;
let perf = 0; // 1日あたりの計算時間（ms）

const post = (m: FromWorker, tr?: Transferable[]) => (self as unknown as Worker).postMessage(m, tr ?? []);

function sendFrame() {
  if (!w) return;
  const f = V.frame(w, newsSent);
  newsSent = w.newsSeq;
  post({ t: 'frame', f, rel: sel >= 0 && w.c[sel] ? V.relRow(w, sel) : null, speed, until, perf });
  lastFrame = performance.now();
  dirty = false;
}

function popups() {
  if (!w || !w.popups.length) return false;
  const list = w.popups.filter((n) => n.s >= popupMin).map((n) => ({ ...n, ds: fmtDate(n.d) }));
  w.popups = [];
  if (!list.length) return false;
  const pause = stopOnMajor;
  if (pause) { speed = 0; acc = 0; }
  post({ t: 'popup', list, paused: pause });
  return pause;
}

function tick() {
  const now = performance.now();
  const dt = Math.min(500, now - last); last = now;
  if (w && speed > 0) {
    acc += (speed * dt) / 1000;
    acc = Math.min(acc, Math.max(2, speed * 0.6)); // 計算が追いつかないときは遅れを捨てる（端末に合わせて実際の速さが下がる）
    const t0 = performance.now();
    let n = 0;
    while (acc >= 1 && performance.now() - t0 < 120) {
      step(w); acc -= 1; n++; dirty = true;
      if (until >= 0 && w.day >= until) { speed = 0; until = -1; acc = 0; break; }
      if (popups()) break;
    }
    if (n) perf = perf * 0.8 + ((performance.now() - t0) / n) * 0.2;
  }
  if (w && (dirty || speed > 0) && performance.now() - lastFrame > (speed >= 50 ? 250 : 200)) sendFrame();
}
setInterval(tick, 50);

function query(kind: string, args: unknown[]): unknown {
  if (!w) return null;
  const a = args as number[];
  switch (kind) {
    case 'country': return V.countryDetail(w, a[0]);
    case 'war': return V.warDetail(w, a[0]);
    case 'wars': return V.warList(w);
    case 'weapons': return V.weaponList(w);
    case 'arms': return V.armsTrade(w);
    case 'milrank': return V.militaryRank(w);
    case 'diplomacy': return V.diplomacyView(w);
    case 'pair': return V.relationPair(w, a[0], a[1]);
    case 'economy': return V.economyView(w);
    case 'news': return V.newsView(w, a[0] ?? 1, (args[1] as string) ?? '', (a[2] as number) ?? 300);
    case 'rank': return V.rankings(w, args[0] as string);
    case 'history': return V.historyView(w);
    case 'uni': return V.uniView(w);
    case 'snapshot': return V.snapshot(w, a[0]);
    case 'compare': return V.compare(w, args[0] as number[]);
    case 'worldline': return V.worldline(w);
  }
  return null;
}

self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data;
  try {
    switch (m.t) {
      case 'new': w = newWorld({ seed: m.seed, name: m.name }); speed = 0; until = -1; acc = 0; newsSent = 0; w.popups = []; dirty = true; sendFrame(); break;
      case 'load': w = deserialize(m.bytes); speed = 0; until = -1; acc = 0; newsSent = Math.max(0, w.newsSeq - 60); w.popups = []; dirty = true; sendFrame(); break;
      case 'save': {
        if (!w) break;
        const bytes = serialize(w);
        post({ t: 'saved', id: m.id, bytes, meta: { seed: w.seed, name: w.name, day: w.day, date: fmtDate(w.day) }, line: V.worldline(w) }, [bytes.buffer]);
        break;
      }
      case 'speed': speed = Math.max(0, m.v); if (!speed) acc = 0; last = performance.now(); dirty = true; break;
      case 'until': if (w && m.day > w.day) { until = m.day; if (!speed) speed = 100; } dirty = true; break;
      case 'opts': stopOnMajor = m.stopOnMajor; popupMin = m.popupMin; break;
      case 'sel': sel = m.id; dirty = true; break;
      case 'step': if (w) { for (let i = 0; i < m.days; i++) { step(w); if (popups()) break; } dirty = true; sendFrame(); } break;
      case 'q': post({ t: 'r', id: m.id, data: query(m.kind, m.args) }); break;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (m.t === 'q') post({ t: 'r', id: m.id, data: null, err: msg });
    else post({ t: 'error', msg });
  }
};
post({ t: 'ready' });
