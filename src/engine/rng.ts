// 乱数：シードから決まる（同じシード・同じ初期条件なら同じ歴史になる）。状態は1つの整数で、セーブに入る。
export class Rng {
  s: number;
  constructor(seed: number) { this.s = seed >>> 0 || 0x9e3779b9; }
  /** 0以上1未満 */
  next(): number {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number) { return a + (b - a) * this.next(); }
  int(n: number) { return Math.floor(this.next() * n); }
  chance(p: number) { return this.next() < p; }
  /** 標準正規分布 */
  norm(): number {
    const u = Math.max(1e-12, this.next()), v = this.next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  pick<T>(xs: T[]): T { return xs[Math.floor(this.next() * xs.length)]; }
  /** 重み付きの選択（重みが全部0なら -1） */
  weighted(ws: number[]): number {
    let t = 0; for (const w of ws) t += Math.max(0, w);
    if (t <= 0) return -1;
    let r = this.next() * t;
    for (let i = 0; i < ws.length; i++) { r -= Math.max(0, ws[i]); if (r < 0) return i; }
    return ws.length - 1;
  }
}
export function hashSeed(...xs: (number | string)[]): number {
  let h = 2166136261 >>> 0;
  for (const x of xs) {
    const s = String(x);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    h ^= 0x5f; h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}
