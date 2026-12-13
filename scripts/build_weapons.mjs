// 兵器図鑑の元データ（scripts/weapons_src.txt）を src/data/weapons.json に変換する。
// 使い方：node scripts/build_weapons.mjs
import fs from 'node:fs';
const CATS = {
  tank: ['主力戦車', 'land', 10], ifv: ['歩兵戦闘車', 'land', 5], apc: ['装甲車', 'land', 2], spg: ['自走砲', 'land', 6], towed: ['牽引砲', 'land', 3],
  mlrs: ['多連装ロケット砲', 'land', 7], ad: ['防空装備', 'land', 25],
  ftr: ['戦闘機', 'air', 40], bmb: ['爆撃機', 'air', 120], trn: ['輸送機', 'air', 5], tnk: ['空中給油機', 'air', 8], aew: ['早期警戒機', 'air', 60],
  heli: ['攻撃ヘリコプター', 'air', 20], uav: ['無人航空機', 'air', 8],
  cv: ['航空母艦', 'sea', 2500], dd: ['駆逐艦', 'sea', 600], cg: ['巡洋艦', 'sea', 800], ff: ['フリゲート', 'sea', 300], fs: ['コルベット', 'sea', 100],
  ss: ['潜水艦', 'sea', 500], amph: ['揚陸艦', 'sea', 300], aux: ['補給艦', 'sea', 50],
};
const GCOST = { tank: 2.5, ifv: 1.2, apc: 0.5, spg: 2, towed: 0.3, mlrs: 1, ad: 10, ftr: 25, bmb: 100, trn: 30, tnk: 80, aew: 150, heli: 10, uav: 3, cv: 2000, dd: 600, cg: 800, ff: 300, fs: 60, ss: 300, amph: 200, aux: 120 };
const out = { note: '兵器図鑑（WW3 Simulator）。名称・分類・世代・配備開始年は公開情報。性能値・単価・保有の割合はゲーム用に抽象化した推定値で、実際の運用・性能を表すものではない。', cats: CATS, items: [] };
const seen = new Set();
for (const line of fs.readFileSync(new URL('./weapons_src.txt', import.meta.url), 'utf8').split('\n')) {
  if (!line.trim() || line.startsWith('#')) continue;
  const [id, name, ja, cat, origin, gen, year, q, cost, users] = line.split('|');
  if (!CATS[cat]) throw new Error('分類が不明：' + line);
  if (seen.has(id)) throw new Error('id の重複：' + id);
  seen.add(id);
  const u = {};
  let generic = false;
  for (const p of (users ?? '').split(',').map((s) => s.trim()).filter(Boolean)) {
    if (p === '*') { generic = true; continue; }
    const [iso, v] = p.split(':');
    u[iso] = Math.max(u[iso] ?? 0, +v);
  }
  out.items.push({ id, name, ja, cat, origin, gen: +gen, year: +year, q: +q, cost: +cost, users: u, generic });
}
for (const cat of Object.keys(CATS)) {
  if (out.items.some((w) => w.cat === cat && w.generic)) continue;
  out.items.push({ id: 'gen_' + cat, name: `${CATS[cat][0]}（各国の旧式・汎用）`, ja: `${CATS[cat][0]}（旧式。個別の型式を特定しない推定）`, cat, origin: '', gen: 2, year: 1970, q: 0.75, cost: GCOST[cat], users: {}, generic: true });
}
fs.writeFileSync(new URL('../src/data/weapons.json', import.meta.url), JSON.stringify(out, null, 0).replace(/\},\{"id"/g, '},\n{"id"'));
console.log('items', out.items.length);
