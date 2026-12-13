// ゲーム内の時間：1日単位。0日目＝2027年1月1日（グレゴリオ暦）。
export const START_YEAR = 2027;
const BASE = Date.UTC(START_YEAR, 0, 1);
const DAY = 86400000;
export function dateOf(day: number) { const d = new Date(BASE + day * DAY); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; }
export function fmtDate(day: number) { const x = dateOf(day); return `${x.y}年${x.m}月${x.d}日`; }
export function fmtYm(day: number) { const x = dateOf(day); return `${x.y}年${x.m}月`; }
export function dayOf(y: number, m = 1, d = 1) { return Math.round((Date.UTC(y, m - 1, d) - BASE) / DAY); }
export const isMonthStart = (day: number) => dateOf(day).d === 1;
export const isYearStart = (day: number) => { const x = dateOf(day); return x.m === 1 && x.d === 1; };
export function yearOf(day: number) { return dateOf(day).y; }
/** 年月の通し番号（2027年1月 = 0） */
export function monthIndex(day: number) { const x = dateOf(day); return (x.y - START_YEAR) * 12 + x.m - 1; }
