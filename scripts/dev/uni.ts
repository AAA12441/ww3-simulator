// 世界統一の長期の動き：npx tsx scripts/dev/uni.ts <seed> <年数>
import { newWorld } from '../../src/engine/init';
import { run } from '../../src/engine/sim';
import { alive } from '../../src/engine/util';
const seed = Number(process.argv[2] ?? 1), Y = Number(process.argv[3] ?? 300);
const w = newWorld({ seed });
const t0 = performance.now();
for (let y = 1; y <= Y; y++) {
  run(w, 365);
  if (y % 10 === 0 || w.uni.done >= 0) {
    const st = alive(w).filter((c) => c.kind === 'state');
    const top = [...st].sort((a, b) => b.pop - a.pop).slice(0, 3).map((c) => `${c.name}${(c.pop / st.reduce((s, x) => s + x.pop, 0) * 100).toFixed(0)}%`).join(' ');
    console.log(`y${y} states ${st.length} stage ${w.uni.stage} share ${(w.uni.share * 100).toFixed(0)}% prov ${(w.uni.pshare * 100).toFixed(0)}% merges ${w.uni.merges} conq ${w.uni.conquests} wars ${w.stats.wars} ww ${w.stats.ww} new ${w.stats.newStates} ten ${w.g.tension.toFixed(0)} | ${top}`);
  }
  if (w.uni.done >= 0) { console.log('UNIFIED year', y); break; }
}
console.log('ms/day', ((performance.now() - t0) / (w.day)).toFixed(2));
console.log(w.uni.log.slice(-15).map((l) => `${Math.floor(l.d / 365) + 2027} ${l.t}`).join('\n'));
