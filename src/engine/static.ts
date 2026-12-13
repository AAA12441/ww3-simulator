// 変化しない資料の読み込み（国の表・政治制度・政党・軍事・地図・兵器図鑑）。
import { WORLD_ROWS } from '../data/meridian/world_rows';
import { INST_ROWS } from '../data/meridian/inst_rows';
import { PARTY_ROWS, LEADER_ROWS } from '../data/meridian/party_rows';
import { MIL_ROWS } from '../data/military_rows';
import GEO_META from '../data/gen/geo_meta.json';
import WEAPONS from '../data/weapons.json';

export interface CountryRow {
  iso: string; name: string; capital: string; region: string; kind: string; lat: number; lon: number; ccy: string; ccyName: string;
  pop: number; gdp: number; g: number; infl: number; unemp: number; rate: number; debt: number; exp: number; rating: string;
  inds: string[]; res: string[]; q: string;
}
export const ROWS: CountryRow[] = WORLD_ROWS.trim().split('\n').map((l) => {
  const f = l.split('|');
  return {
    iso: f[0], name: f[1], capital: f[2], region: f[3], kind: f[4], lat: +f[5], lon: +f[6], ccy: f[7], ccyName: f[8],
    pop: +f[11], gdp: +f[12], g: +f[13], infl: +f[14], unemp: +f[15], rate: +f[16], debt: +f[17], exp: +f[18], rating: f[20],
    inds: f[21] === '-' ? [] : f[21].split(','), res: f[22] === '-' ? [] : f[22].split(','), q: f[24],
  };
});
export const ROW_BY_ISO = new Map(ROWS.map((r) => [r.iso, r]));

export interface InstRow { iso: string; feat: string[]; hos: string; hog: string; lower: string; pres: string; lastLower: string; nextLower: string; lastPres: string; partySys: string; q: string }
export const INST = new Map<string, InstRow>();
for (const l of INST_ROWS.trim().split('\n')) {
  if (!/^[A-Z]{2}\|/.test(l)) continue;
  const f = l.split('|');
  INST.set(f[0], { iso: f[0], feat: f[1].split(','), hos: f[2], hog: f[3], lower: f[4], pres: f[6], lastLower: f[7], nextLower: f[8], lastPres: f[9], partySys: f[11], q: f[12] });
}
export interface PartyRow { iso: string; id: string; ja: string; short: string; color: string; seats: number; founded: number; pos: number[]; stance: string; kind: string }
export const PARTIES = new Map<string, PartyRow[]>();
for (const l of PARTY_ROWS.trim().split('\n')) {
  const f = l.split('|');
  if (f.length < 12) continue;
  const r: PartyRow = { iso: f[0], id: f[1], ja: f[3], short: f[4], color: f[5], seats: +f[6] || 0, founded: +f[8] || 0, pos: f[9].split(',').map(Number), stance: f[10], kind: f[11] };
  (PARTIES.get(r.iso) ?? PARTIES.set(r.iso, []).get(r.iso)!).push(r);
}
export const LEADERS = new Map<string, { hos: string; hog: string; note: string }>();
for (const l of LEADER_ROWS.trim().split('\n')) { const f = l.split('|'); LEADERS.set(f[0], { hos: f[1], hog: f[2], note: f[3] ?? '' }); }

export const MIL_COLS = ['tank', 'ifv', 'apc', 'spg', 'towed', 'mlrs', 'ad', 'ftr', 'bmb', 'trn', 'tnk', 'aew', 'heli', 'uav', 'cv', 'dd', 'cg', 'ff', 'fs', 'ss', 'amph', 'aux'];
export interface MilRow { iso: string; act: number; res: number; milex: number; nukes: number; eq: Record<string, number>; q: string }
export const MIL = new Map<string, MilRow>();
for (const l of MIL_ROWS.trim().split('\n')) {
  const f = l.split('|');
  const eq: Record<string, number> = {};
  MIL_COLS.forEach((k, i) => { eq[k] = +f[5 + i] || 0; });
  MIL.set(f[0], { iso: f[0], act: +f[1], res: +f[2], milex: +f[3], nukes: +f[4], eq, q: f[5 + MIL_COLS.length] });
}

/** 地域（州）：位置・人口の割合・海岸・名前（実在の行政区画の日本語名。資料の無い小国は空）・面積 km² */
export interface GeoProv { x: number; y: number; s: number; c: number; n: string; a: number }
export interface GeoCountry { km2: number; cx: number; cy: number; bbox: number[]; cap: number; p: GeoProv[]; first: number; nb: string[]; coast: number }
export const GEO = GEO_META as unknown as { countries: Record<string, GeoCountry>; provAdj: [number, number][] };
/** 地域（州）の静的な情報（地図の上の位置・元の国・人口の割合・海岸） */
export interface ProvStatic { id: number; iso: string; i: number; x: number; y: number; s: number; n: string; a: number; coast: boolean; terr: number }
export const PROV: ProvStatic[] = [];
for (const [iso, g] of Object.entries(GEO.countries)) g.p.forEach((p, i) => { PROV[g.first + i] = { id: g.first + i, iso, i, x: p.x, y: p.y, s: p.s, n: p.n, a: p.a, coast: !!p.c, terr: 0 }; });
// 地形：位置から決まる大まかな補正（山地・森林・平地・砂漠・都市）。現実の地形図ではなく、ゲーム用の一般的な補正
for (const p of PROV) {
  const lat = 84 - p.y * 0.36;
  const h = ((Math.sin(p.x * 12.9898 + p.y * 78.233) * 43758.5453) % 1 + 1) % 1;
  if (p.i === GEO.countries[p.iso].cap) p.terr = 4;
  else if (Math.abs(lat) < 33 && Math.abs(lat) > 15 && h < 0.45) p.terr = 3;
  else if (h < 0.3) p.terr = 2;
  else if (h < 0.55) p.terr = 1;
  else p.terr = 0;
}
/** 地域の人口の重み（開始時点の人口・百万人）：国をまたいで地域を比べるときに使う（PROV.s は元の国の中での割合） */
export const PROV_W = PROV.map((p) => p.s * Math.max(0.01, ROW_BY_ISO.get(p.iso)?.pop ?? 0.01));
/** 戦線の進む速さの補正：小さな地域ほど早く制圧が終わる（旧版の平均的な地域の広さ 26万km² を基準。日本の県は約4倍、ロシアの州は約1倍） */
export const PROV_SPEED = PROV.map((p) => Math.min(4, Math.max(0.8, Math.pow(260000 / Math.max(1000, p.a || 260000), 0.6))));
export const TERRAIN = [{ n: '平地', d: 1.0 }, { n: '森林', d: 1.15 }, { n: '山地', d: 1.5 }, { n: '砂漠', d: 1.05 }, { n: '都市・首都', d: 1.35 }];
export const PROV_ADJ: number[][] = PROV.map(() => []);
for (const [a, b] of GEO.provAdj) { if (!PROV_ADJ[a].includes(b)) PROV_ADJ[a].push(b); if (!PROV_ADJ[b].includes(a)) PROV_ADJ[b].push(a); }

export interface WeaponRow { id: string; name: string; ja: string; cat: string; origin: string; gen: number; year: number; q: number; cost: number; users: Record<string, number>; generic: boolean }
export const WEAPON_DATA = WEAPONS as unknown as { note: string; cats: Record<string, [string, string, number]>; items: WeaponRow[] };
export const CATS = WEAPON_DATA.cats;
export const CAT_KEYS = Object.keys(CATS);
export const DOMAIN_NAME: Record<string, string> = { land: '陸', air: '空', sea: '海' };

/** ISO から国旗の絵文字 */
export function flagEmoji(iso: string): string {
  if (!/^[A-Z]{2}$/.test(iso)) return '';
  return String.fromCodePoint(...[...iso].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));
}
export const REGION_NAME: Record<string, string> = { ea: '東アジア', sea: '東南アジア', sa: '南アジア', ca: '中央アジア', na: '北米', la: '中南米', eu: 'ヨーロッパ', me: '中東・コーカサス', af: 'アフリカ', oc: 'オセアニア' };
export const RES_NAME: Record<string, string> = {
  crude: '原油', natgas: '天然ガス', coal: '石炭', ironore: '鉄鉱石', copper: '銅', gold: '金', silver: '銀', nickel: 'ニッケル', lithium: 'リチウム', uranium: 'ウラン',
  rareearth: 'レアアース', wheat: '小麦', rice: '米', corn: 'トウモロコシ', soy: '大豆', coffee: 'コーヒー', fish: '水産資源', potash: 'カリウム',
};
