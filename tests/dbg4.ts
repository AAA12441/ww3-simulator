import { newWorld } from '../src/engine/init';
import { run } from '../src/engine/sim';
const w = newWorld({ seed: 1 });
const st = () => w.c.filter((c) => c.alive && c.kind === 'state');
const cn = () => w.c.find((c) => c.iso === 'CN')!;
const p = (l: string) => { const c = cn(); console.log(l, (st().reduce((t, c) => t + c.pw.t, 0) / 1e6).toFixed(2), 'CN', c.pw.l.toFixed(0), c.pw.s.toFixed(0), c.pw.a.toFixed(0), c.pw.t.toFixed(0), 'rd', c.ready.toFixed(0), 'mor', c.morale?.toFixed?.(0), 'mt', c.mtech.toFixed(0), 'act', c.act.toFixed(0)); };
p('d0'); run(w, 31); p('d31'); run(w, 31); p('d62'); run(w, 300); p('d362');
