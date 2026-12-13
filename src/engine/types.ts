// 世界の状態の型。すべて JSON にできる形（セーブにそのまま入る）。関係の行列だけは数値の配列。
export type Regime = 'democracy' | 'flawed' | 'hybrid' | 'oneparty' | 'monarchy' | 'military' | 'theocracy';
export const REGIME_NAME: Record<Regime, string> = {
  democracy: '民主主義', flawed: '民主主義（不完全）', hybrid: '権威主義的な混合体制', oneparty: '一党支配', monarchy: '絶対君主制', military: '軍事政権', theocracy: '宗教指導者による統治',
};
/** 国家戦略（性格）：覇権主義・拡張主義・防衛重視・経済発展重視・中立主義・孤立主義・国際協調主義・地域大国志向 */
export const STRATS = ['hegemon', 'expand', 'defense', 'econ', 'neutral', 'isolation', 'multilat', 'regional'] as const;
export type Strat = (typeof STRATS)[number];
export const STRAT_NAME: Record<Strat, string> = {
  hegemon: '覇権主義', expand: '拡張主義', defense: '防衛重視', econ: '経済発展重視', neutral: '中立主義', isolation: '孤立主義', multilat: '国際協調主義', regional: '地域大国志向',
};

export interface Party { id: string; name: string; short: string; color: string; share: number; e: number; s: number; n: number; d: number; born: number; real: boolean }
export interface LeaderTraits { hawk: number; dip: number; econ: number; risk: number; comp: number; nat: number; neg: number }
export interface Leader {
  id: number; c: number; name: string; sex: 'm' | 'f'; born: number; real: boolean; title: string; party: string;
  from: number; to: number; how: string; end: string; tr: LeaderTraits | null;
}
export interface Project { cat: string; gen: number; prog: number; cost: number; months: number; spent: number; delay: number; name: string }

export interface Country {
  id: number; iso: string; name: string; capital: string; region: string; flag: string; fc: string[]; // fc: 国旗の色（新国家）
  alive: boolean; born: number; died: number; parent: number; kind: 'state' | 'rebel'; capProv: number; q: string; coast: number; km2: number;
  /** 統合した国の数（平和的な統合・併合）と、統合前の国名 */ fed?: number; nm0?: string;
  // 経済
  pop: number; popG: number; gdp: number; g: number; gTrend: number; cycle: number; infl: number; unemp: number; unemp0: number;
  debt: number; rev: number; deficit: number; fx: number; rating: number; open: number; ind: number; tech: number; energy: number; food: number;
  res: string[]; oil: number; dmg: number; refOut: number; refIn: number; policy: 'normal' | 'stimulus' | 'austerity' | 'war'; crisis: number; repar: number;
  // 政治
  regime: Regime; dem: number; stab: number; appr: number; milInf: number; div: number; relig: string; inst: string;
  parties: Party[]; gov: string[]; leader: number; hosTitle: string; hogTitle: string; nextElec: number; term: number; elected: boolean;
  strat: number[]; // STRATS の重み（合計1）
  // 軍事
  act: number; resv: number; milex: number; mtech: number; mind: number; ready: number; morale: number;
  inv: Record<string, number>; nukes: number; nukeProg: number; weary: number; mobil: number; rnd: Project[];
  pw: { l: number; s: number; a: number; t: number };
  sat: number; cyber: number; ew: number; missile: number;
  // 外交
  orgs: string[];
  // 記録
  reasons: { d: number; cat: string; t: string }[];
  cas: number; civCas: number; cas0: number; mx0: number; act0: number;
}
export interface Org { id: string; name: string; full: string; kind: string; defense: boolean; desc: string; members: number[]; founded: number; dissolved: number; cohesion: number; real: boolean; lead: number }
export interface Pact { id: number; a: number; b: number; kind: 'defense' | 'security' | 'trade' | 'nonaggr'; since: number; end: number }
export interface Sanction { by: number; t: number; since: number; sev: number; end: number; why: string }
export interface Front { p: number; att: 'a' | 'b'; prog: number; by: number }
export interface WarSideLoss { mil: number; eq: Record<string, number> }
export interface War {
  id: number; name: string; type: WarType; start: number; end: number; cause: string;
  a: number[]; b: number[]; sup: { c: number; side: 'a' | 'b'; since: number }[];
  joined: { c: number; side: 'a' | 'b'; d: number; role: string }[];
  aim: { kind: string; provs: number[] }; fronts: Front[];
  stat: { d: number; ap: number; bp: number; ao: number; bo: number; aw: number; bw: number }[];
  loss: { a: WarSideLoss; b: WarSideLoss }; civ: number; refugees: number; econ: number;
  talks: { st: 'none' | 'talks' | 'ceasefire'; since: number; med: number };
  result: { kind: string; text: string } | null; log: { d: number; t: string }[]; ww: boolean; nuke: number; rebel: number; lastMove: number;
}
export type WarType = 'border' | 'interstate' | 'regional' | 'civil' | 'independence' | 'proxy' | 'multinational' | 'world';
export const WAR_TYPE_NAME: Record<WarType, string> = {
  border: '国境紛争', interstate: '国家間戦争', regional: '地域戦争', civil: '内戦', independence: '独立戦争', proxy: '代理戦争', multinational: '多国間戦争', world: '世界大戦',
};
export interface Crisis { id: number; a: number; b: number; start: number; due: number; why: string; level: number }
export interface News { d: number; s: number; c: string; t: string; k: number[]; w: number }
export interface ProvState { owner: number; occ: number; dmg: number }
export interface WeaponDyn { id: string; name: string; ja: string; cat: string; origin: string; gen: number; year: number; q: number; cost: number; fict: boolean; by: number }
export interface Global {
  oil: number; food: number; trade: number; wg: number; winfl: number; recession: boolean; sentiment: number; tension: number; tensionParts: Record<string, number>;
  ww: number; nukeUsed: number; nukeWinter: number;
  /** 装備の価格指数（世界の名目GDPに連動。軍事力が経済規模を超えて増え続けないように） */ ci: number; wgdp0: number;
}
export interface YearSnap {
  /** ow：地域の持ち主（占領は -2-占領国）を rleEncode した文字列。owners は版1の形式（読み込み時に ow に直す） */
  y: number; ow: string; owners?: number[]; c: { id: number; gdp: number; pop: number; pw: number; reg: string; ld: string; alive: boolean; stab: number; weary: number }[];
  wars: number[]; orgs: { id: string; m: number }[]; tension: number; g: Global; states: number;
}
export interface World {
  v: number; seed: number; day: number; name: string;
  rs: Record<string, number>; // 乱数の状態（サブシステムごと）
  c: Country[]; prov: ProvState[]; rel: number[]; ten: number[]; hb: number[]; cap: number;
  disputes: { a: number; b: number; s: number; why: string }[];
  orgs: Org[]; pacts: Pact[]; sanc: Sanction[]; wars: War[]; crises: Crisis[]; leaders: Leader[]; weapons: WeaponDyn[];
  g: Global; news: News[]; newsSeq: number; major: News[];
  ser: { m: number[]; g: Record<string, number[]>; cm: Record<number, Record<string, number[]>>; cmd: number[]; cy: Record<number, Record<string, number[]>>; yd: number[] };
  snaps: YearSnap[]; hist: { d: number; t: string; k: number[]; cat: string }[];
  nextIds: { war: number; pact: number; leader: number; crisis: number; iso: number };
  stats: { wars: number; ww: number; coups: number; revos: number; civil: number; newStates: number; gone: number; elections: number; nukeCrises: number; alliances: number };
  popups: News[];
  truces: { a: number; b: number; until: number }[];
  armsTrade: { d: number; from: number; to: number; id: string; n: number; v: number }[];
  /** 世界統一の進み具合（unify.ts） */
  uni: UniState;
}
/** 世界統一：lead 最大の国家、share その人口の割合、pshare 地域の割合、stage 段階（0〜5）、best 最高の段階、done 統一した日（-1 は未達成）、merges 平和的な統合の回数、conquests 併合の回数 */
export interface UniState { lead: number; share: number; pshare: number; stage: number; best: number; done: number; merges: number; conquests: number; log: { d: number; t: string }[] }
