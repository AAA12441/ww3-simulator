import { newWorld } from '/home/user/ww3-simulator/src/engine/init';
import { run } from '/home/user/ww3-simulator/src/engine/sim';
const w = newWorld({ seed: 1 });
for (let y = 0; y < 10; y++) {
  run(w, 365);
  const de = w.c.find((c) => c.iso === 'DE')!, cn = w.c.find((c) => c.iso === 'CN')!, us = w.c.find((c) => c.iso === 'US')!;
  const f = (c: any) => `${c.iso} g${c.g.toFixed(1)} tr${c.gTrend.toFixed(1)} cy${c.cycle.toFixed(1)} inf${c.infl.toFixed(1)} def${c.deficit.toFixed(1)} debt${c.debt.toFixed(0)} rat${c.rating.toFixed(0)} st${c.stab.toFixed(0)} ap${c.appr.toFixed(0)} mx${c.milex.toFixed(1)} pw${(c.pw.t/1e3).toFixed(0)} pol ${c.policy}`;
  console.log(y + 1, 'wg', w.g.wg.toFixed(2), 'oil', w.g.oil.toFixed(0), 'food', w.g.food.toFixed(0), 'trade', w.g.trade.toFixed(0), 'ten', w.g.tension.toFixed(0), 'sent', w.g.sentiment.toFixed(1));
  console.log('  ', f(de)); console.log('  ', f(cn)); console.log('  ', f(us));
  const st = w.c.filter((c) => c.alive && c.kind === 'state');
  console.log('   avg stab', (st.reduce((t, c) => t + c.stab, 0) / st.length).toFixed(1), 'avg appr', (st.reduce((t, c) => t + c.appr, 0) / st.length).toFixed(1), 'avg milex', (st.reduce((t, c) => t + c.milex, 0) / st.length).toFixed(2), 'sum pw', (st.reduce((t, c) => t + c.pw.t, 0) / 1e6).toFixed(1));
}
