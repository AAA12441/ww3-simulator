import { newWorld } from '../src/engine/init';
import { run } from '../src/engine/sim';
const w = newWorld({ seed: 3 });
run(w, 365 * 20);
const t = performance.now(); run(w, 365 * 3); console.log('ms/day', ((performance.now() - t) / 1095).toFixed(2));
