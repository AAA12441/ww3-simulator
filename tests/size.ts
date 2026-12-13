import { newWorld } from '../src/engine/init';
import { run } from '../src/engine/sim';
const w = newWorld({ seed: 1 });
run(w, Number(process.argv[2] ?? 3650));
for (const [k, v] of Object.entries(w)) console.log(k, (JSON.stringify(v)?.length ?? 0) / 1e3 | 0, 'KB');
console.log('ser', Object.entries(w.ser).map(([k, v]) => k + ':' + (JSON.stringify(v).length / 1e3 | 0)).join(' '));
const c = w.c[0]; for (const [k, v] of Object.entries(c)) { const n = JSON.stringify(v)?.length ?? 0; if (n > 300) console.log(' c.', k, n); }
