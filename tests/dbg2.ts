import { newWorld } from '../src/engine/init';
import { run } from '../src/engine/sim';
import { warsOf } from '../src/engine/war';
const w = newWorld({ seed: 1 });
const cn = w.c.find((c) => c.iso === (process.argv[2] ?? 'CN'))!;
for (let m = 0; m < 48; m++) {
  run(w, 30);
  const inv = Object.entries(cn.inv).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => k + ':' + v.toFixed(0)).join(' ');
  console.log(m, 'g', cn.g.toFixed(1), 'inf', cn.infl.toFixed(1), 'rat', cn.rating.toFixed(0), 'crisis', cn.crisis, 'rep', cn.repar.toFixed(2), 'dmg', cn.dmg.toFixed(2), 'wars', warsOf(w, cn.id).map((x) => x.name).join('/'), 'mx', cn.milex.toFixed(1), 'act', cn.act.toFixed(0), 'pw', (cn.pw.t / 1e3).toFixed(0), 'l/s/a', (cn.pw.l / 1e3).toFixed(0), (cn.pw.s / 1e3).toFixed(0), (cn.pw.a / 1e3).toFixed(0), 'mob', cn.mobil, inv, 'sanc', w.sanc.filter((s) => s.end < 0 && s.t === cn.id).length);
}
