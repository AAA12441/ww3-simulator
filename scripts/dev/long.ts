import { newWorld } from '../../src/engine/init';
import { run } from '../../src/engine/sim';
const seed = Number(process.argv[2] ?? 1), years = Number(process.argv[3] ?? 100);
const w = newWorld({ seed });
const t0 = performance.now();
for (let y = 1; y <= years; y++) {
  run(w, 365);
  const st = w.c.filter((c) => c.alive && c.kind === 'state');
  const bad = w.c.filter((c) => c.alive && [c.pop, c.gdp, c.act, c.pw.t, c.infl].some((v) => !Number.isFinite(v) || v < -1e-9 && v !== c.infl));
  const neg = w.c.filter((c) => c.alive && Object.values(c.inv).some((v) => v < 0 || !Number.isFinite(v)));
  if (y % 5 === 0 || bad.length || neg.length) {
    const act = w.wars.filter((x) => x.end < 0);
    const maxInf = st.reduce((m, c) => Math.max(m, c.infl), 0);
    const hi = st.filter((c) => c.infl > 50).length;
    const nw = w.wars.filter((x) => x.start > w.day - 365 * 5).length;
    console.log(y, 'new5y', nw, 'states', st.length, 'wars', act.length, act.map((x) => x.type[0]).join(''), 'ten', w.g.tension.toFixed(0), 'wg', w.g.wg.toFixed(1), 'oil', w.g.oil.toFixed(0), 'pw', (st.reduce((t, c) => t + c.pw.t, 0) / 1e6).toFixed(2), 'pop', (st.reduce((t, c) => t + c.pop, 0) / 1e3).toFixed(2), 'gdp', (st.reduce((t, c) => t + c.gdp, 0) / 1e3).toFixed(0), 'maxInf', maxInf.toFixed(0), 'inf>50', hi, 'orgs', w.orgs.filter((o) => o.dissolved < 0).length, 'sanc', w.sanc.filter((s) => s.end < 0).length, 'disp', w.disputes.length, 'pacts', w.pacts.filter((p) => p.end < 0).length, 'bad', bad.length, neg.length, 'ms', ((performance.now() - t0) / 1000).toFixed(0) + 's');
  }
}
console.log(JSON.stringify(w.stats));
const types: Record<string, number> = {}; for (const x of w.wars) types[x.type] = (types[x.type] ?? 0) + 1; console.log(types);
console.log('json size', (JSON.stringify(w).length / 1e6).toFixed(1), 'MB');
