// 数字の表示
export const n0 = (v: number) => Math.round(v).toLocaleString('ja-JP');
export const n1 = (v: number) => (Math.round(v * 10) / 10).toLocaleString('ja-JP', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** 小数点以下は最大1桁（表示をそろえる） */
export const pct = (v: number, d = 1) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(Math.min(1, d))}%`;
export const signed = (v: number, d = 1) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v).toFixed(Math.min(1, d))}`;
/** 十億ドル → 読みやすい単位 */
export function usd(bn: number) {
  if (bn >= 1000) return `${(bn / 1000).toFixed(1)}兆ドル`;
  if (bn >= 0.1) return `${n0(bn * 10)}億ドル`;
  return `${(bn * 1000).toFixed(0)}百万ドル`;
}
/** 百万人 → 表示 */
export function people(m: number) {
  if (m >= 100) return `${(m / 100).toFixed(1)}億人`;
  if (m >= 1) return `${(m * 100).toFixed(0)}万人`;
  return `${Math.round(m * 1e6).toLocaleString('ja-JP')}人`;
}
export const persons = (n: number) => (n >= 1e4 ? `${(n / 1e4).toFixed(n >= 1e5 ? 0 : 1)}万人` : `${n0(n)}人`);
export const pw = (v: number) => (v >= 1e4 ? `${(v / 1e3).toFixed(0)}k` : n0(v));
