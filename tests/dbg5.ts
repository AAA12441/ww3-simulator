import { newWorld } from '../src/engine/init';
import { run } from '../src/engine/sim';
const w = newWorld({ seed: Number(process.argv[2] ?? 2) });
run(w, Number(process.argv[3] ?? 3650));
const pat = new RegExp(process.argv[4] ?? 'スペイン|フィンランド|スロバキア');
for (const h of w.hist) if (pat.test(h.t)) console.log(h.d, h.cat, h.t);
