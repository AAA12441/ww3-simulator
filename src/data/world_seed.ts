// 国際組織・同盟・二国間条約・対立関係・社会構成の初期データ（WW3 Simulator 独自）
// ・加盟国は開発時点（2026年12月）の公開情報にもとづく概要。細かな加盟の留保・オブザーバーは省く。
// ・対立・友好・領土問題の表は、公開の報道・百科事典で広く知られている関係を、ゲーム用に強さ（-100〜100）へ単純化した設定値。
//   特定の国・政府の立場を支持・評価するものではない。ゲーム開始後はすべて架空の未来としてシミュレーションで変化する。

export type OrgKind = 'global' | 'alliance' | 'econ' | 'forum' | 'security' | 'treaty';
export interface OrgSeed {
  id: string; name: string; full: string; kind: OrgKind;
  /** 相互防衛義務（加盟国が攻撃されたら参戦を検討する） */
  defense: boolean; desc: string; members: string[]; founded: number;
}
const EU = 'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE'.split(' ');
const NATO = 'AL BE BG CA HR CZ DK EE FI FR DE GR HU IS IT LV LT LU ME NL MK NO PL PT RO SK SI ES SE TR GB US'.split(' ');
const ASEAN = 'BN KH ID LA MY MM PH SG TH VN TL'.split(' ');
const AU = 'DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG ZM ZW'.split(' ');
const ARAB = 'DZ BH KM DJ EG IQ JO KW LB LY MR MA OM PS QA SA SO SD SY TN AE YE'.split(' ');

export const ORG_SEEDS: OrgSeed[] = [
  { id: 'un', name: '国連', full: '国際連合', kind: 'global', defense: false, founded: 1945, desc: '世界の平和と安全のための国際機関。仲介・制裁の決議・平和維持を行う', members: [] },
  { id: 'npt', name: 'NPT', full: '核兵器不拡散条約', kind: 'treaty', defense: false, founded: 1970, desc: '核兵器の拡散を防ぐ条約。非核保有国は核兵器を持たないことを約束する', members: [] },
  { id: 'nato', name: 'NATO', full: '北大西洋条約機構', kind: 'alliance', defense: true, founded: 1949, desc: '北米と欧州の集団防衛同盟（第5条：加盟国への攻撃は全加盟国への攻撃とみなす）', members: NATO },
  { id: 'csto', name: 'CSTO', full: '集団安全保障条約機構', kind: 'alliance', defense: true, founded: 2002, desc: 'ロシアと旧ソ連の一部の国の集団安全保障の枠組み', members: 'RU BY KZ KG TJ AM'.split(' ') },
  { id: 'eu', name: 'EU', full: '欧州連合', kind: 'econ', defense: false, founded: 1993, desc: '単一市場と共通の通商政策を持つ。相互援助条項があるが、ゲームでは弱い防衛協力として扱う', members: EU },
  { id: 'asean', name: 'ASEAN', full: '東南アジア諸国連合', kind: 'econ', defense: false, founded: 1967, desc: '東南アジアの地域協力。内政不干渉を原則とする', members: ASEAN },
  { id: 'brics', name: 'BRICS', full: 'BRICS', kind: 'forum', defense: false, founded: 2009, desc: '新興国の協力の枠組み', members: 'BR RU IN CN ZA EG ET IR AE ID'.split(' ') },
  { id: 'sco', name: '上海協力機構', full: '上海協力機構（SCO）', kind: 'security', defense: false, founded: 2001, desc: '中国・ロシア・中央アジア・南アジアの安全保障と経済の協力機構', members: 'CN RU KZ KG TJ UZ IN PK IR BY'.split(' ') },
  { id: 'g7', name: 'G7', full: '主要7か国', kind: 'forum', defense: false, founded: 1975, desc: '先進7か国の首脳会議', members: 'US JP DE GB FR IT CA'.split(' ') },
  { id: 'g20', name: 'G20', full: '20か国・地域', kind: 'forum', defense: false, founded: 1999, desc: '主要な先進国と新興国の会議', members: 'AR AU BR CA CN FR DE IN ID IT JP KR MX RU SA ZA TR GB US'.split(' ') },
  { id: 'aukus', name: 'AUKUS', full: '米英豪安全保障協力', kind: 'security', defense: false, founded: 2021, desc: '米国・英国・オーストラリアの防衛技術協力', members: 'AU GB US'.split(' ') },
  { id: 'quad', name: 'クアッド', full: '日米豪印戦略対話', kind: 'security', defense: false, founded: 2007, desc: 'インド太平洋の4か国の対話の枠組み', members: 'US JP AU IN'.split(' ') },
  { id: 'au', name: 'AU', full: 'アフリカ連合', kind: 'econ', defense: false, founded: 2002, desc: 'アフリカの地域機構。紛争の仲介と平和維持を行う', members: AU },
  { id: 'arab', name: 'アラブ連盟', full: 'アラブ連盟', kind: 'forum', defense: false, founded: 1945, desc: 'アラブ諸国の地域機構', members: ARAB },
  { id: 'gcc', name: 'GCC', full: '湾岸協力会議', kind: 'security', defense: false, founded: 1981, desc: 'ペルシャ湾岸の6か国の協力機構', members: 'SA AE KW QA BH OM'.split(' ') },
  { id: 'opec', name: 'OPEC', full: '石油輸出国機構', kind: 'econ', defense: false, founded: 1960, desc: '産油国の機構。生産量を調整する', members: 'DZ CG GQ GA IR IQ KW LY NG SA AE VE'.split(' ') },
  { id: 'mercosur', name: 'メルコスール', full: '南米南部共同市場', kind: 'econ', defense: false, founded: 1991, desc: '南米の関税同盟', members: 'AR BR PY UY BO'.split(' ') },
  { id: 'cis', name: 'CIS', full: '独立国家共同体', kind: 'forum', defense: false, founded: 1991, desc: '旧ソ連の国々の協力の枠組み', members: 'RU BY KZ KG TJ UZ AM AZ'.split(' ') },
];
/** 核兵器の保有国（NPT の外の国を含む）と NPT の非加盟国 */
export const NPT_NON = ['IN', 'PK', 'IL', 'KP', 'SS'];
/** 国連の非加盟（オブザーバーなど）。台湾・コソボ・パレスチナ・バチカン */
export const UN_NON = ['TW', 'XK', 'PS', 'VA', 'HK', 'MO'];

/** 二国間の防衛条約・協定（a, b, 種類, 締結年）。defense は相互防衛 */
export const PACT_SEEDS: [string, string, 'defense' | 'security' | 'trade', number][] = [
  ['US', 'JP', 'defense', 1960], ['US', 'KR', 'defense', 1953], ['US', 'PH', 'defense', 1951], ['US', 'AU', 'defense', 1951], ['AU', 'NZ', 'defense', 1951],
  ['US', 'TW', 'security', 1979], ['US', 'IL', 'security', 1981], ['US', 'SA', 'security', 1945], ['US', 'QA', 'security', 2002], ['US', 'BH', 'security', 2023],
  ['CN', 'KP', 'defense', 1961], ['RU', 'KP', 'defense', 2024], ['RU', 'BY', 'defense', 1999], ['RU', 'IR', 'security', 2025], ['RU', 'SY', 'security', 2015],
  ['SA', 'PK', 'defense', 2025], ['TR', 'AZ', 'defense', 2021], ['FR', 'GR', 'defense', 2021], ['GB', 'OM', 'security', 2019], ['IN', 'BT', 'security', 2007],
  ['CN', 'PK', 'security', 1951], ['EG', 'SA', 'security', 2015], ['US', 'GB', 'security', 1941], ['JP', 'AU', 'security', 2022], ['JP', 'GB', 'security', 2023],
  ['US', 'CA', 'trade', 2020], ['US', 'MX', 'trade', 2020], ['JP', 'IN', 'security', 2008], ['CN', 'RU', 'security', 2001], ['AM', 'IN', 'security', 2023],
];

/** 対立・友好の初期値（a, b, 関係 -100〜100）。表に無い組み合わせは政治体制・地域・組織・貿易から計算する */
export const REL_SEEDS: [string, string, number][] = [
  ['RU', 'UA', -95], ['IL', 'IR', -90], ['KR', 'KP', -80], ['US', 'KP', -85], ['US', 'IR', -80], ['IN', 'PK', -75], ['CN', 'TW', -60], ['AM', 'AZ', -55],
  ['SA', 'IR', -35], ['US', 'RU', -70], ['US', 'CN', -45], ['JP', 'CN', -35], ['JP', 'KP', -70], ['CN', 'IN', -35], ['GR', 'TR', -20], ['ET', 'ER', -50],
  ['MA', 'DZ', -55], ['SD', 'SS', -40], ['IL', 'LB', -60], ['IL', 'SY', -60], ['IL', 'PS', -70], ['RS', 'XK', -70], ['VE', 'GY', -40], ['VE', 'US', -60],
  ['CU', 'US', -50], ['AF', 'PK', -40], ['CN', 'PH', -35], ['CN', 'VN', -15], ['RU', 'GE', -55], ['RU', 'MD', -40], ['RU', 'PL', -65], ['RU', 'LT', -65],
  ['RU', 'LV', -60], ['RU', 'EE', -60], ['RU', 'FI', -55], ['RU', 'GB', -70], ['RU', 'JP', -45], ['BY', 'PL', -50], ['IR', 'AE', -10], ['EG', 'ET', -30],
  ['SO', 'ET', -20], ['RW', 'CD', -50], ['TH', 'KH', -25], ['KG', 'TJ', -30], ['CO', 'VE', -20], ['TR', 'SY', -40], ['TR', 'CY', -45], ['IQ', 'IR', 10],
  ['US', 'GB', 85], ['US', 'CA', 80], ['US', 'JP', 80], ['US', 'AU', 85], ['US', 'IL', 75], ['US', 'KR', 75], ['US', 'TW', 55], ['US', 'PL', 70],
  ['GB', 'AU', 80], ['GB', 'CA', 80], ['AU', 'NZ', 90], ['FR', 'DE', 85], ['JP', 'AU', 70], ['JP', 'IN', 55], ['RU', 'BY', 85], ['CN', 'RU', 60],
  ['CN', 'PK', 75], ['CN', 'KP', 50], ['RU', 'KP', 55], ['RU', 'IR', 50], ['IR', 'SY', 50], ['SA', 'AE', 60], ['SA', 'EG', 55], ['TR', 'AZ', 85],
  ['IN', 'RU', 45], ['IN', 'US', 40], ['SE', 'FI', 85], ['NO', 'SE', 85], ['DK', 'SE', 80], ['CZ', 'SK', 85], ['AR', 'BR', 50], ['CN', 'KH', 60],
  ['RU', 'SY', 55], ['RU', 'VE', 45], ['RU', 'CU', 40], ['CN', 'IR', 40], ['KR', 'JP', 35], ['PL', 'UA', 55], ['LT', 'PL', 65],
];

/** 領土・国境の問題（a, b, 強さ 0〜100）。ゲームでの開戦理由の1つになる（実際の主張の正否を評価するものではない） */
export const DISPUTE_SEEDS: [string, string, number][] = [
  ['CN', 'TW', 90], ['RU', 'UA', 90], ['IN', 'PK', 80], ['IN', 'CN', 55], ['AM', 'AZ', 50], ['IL', 'PS', 80], ['IL', 'SY', 45], ['IL', 'LB', 40],
  ['KR', 'KP', 70], ['JP', 'RU', 30], ['JP', 'CN', 35], ['JP', 'KR', 15], ['CN', 'PH', 50], ['CN', 'VN', 40], ['CN', 'MY', 20], ['CN', 'BN', 15],
  ['MA', 'DZ', 35], ['ET', 'ER', 40], ['SD', 'SS', 45], ['RS', 'XK', 70], ['VE', 'GY', 55], ['GR', 'TR', 30], ['CY', 'TR', 40], ['RU', 'GE', 55],
  ['RU', 'MD', 40], ['AF', 'PK', 35], ['TH', 'KH', 30], ['KG', 'TJ', 45], ['ET', 'SO', 30], ['ET', 'EG', 25], ['RW', 'CD', 45], ['BO', 'CL', 20],
  ['AR', 'GB', 30], ['SY', 'TR', 35], ['IR', 'AE', 20], ['IQ', 'KW', 10], ['BZ', 'GT', 25], ['NI', 'CO', 15], ['PE', 'CL', 10], ['UG', 'CD', 20],
];

/** 主な宗教（ゲーム用の大分類）：c キリスト教 / s イスラム教スンニ派中心 / i イスラム教シーア派中心 / h ヒンドゥー教 / b 仏教 / n 無宗教・民間信仰 / j ユダヤ教 / x 混在 */
const REL_GROUPS: Record<string, string> = {
  s: 'AF PK BD ID MY BN MV SA AE QA KW OM JO SY PS EG LY TN DZ MA MR SD SO DJ KM ML NE SN GM GN SL TR UZ KZ TM KG TJ YE XK AL',
  i: 'IR IQ AZ BH',
  h: 'IN NP',
  b: 'TH MM KH LA LK BT MN',
  n: 'CN KP VN JP CU',
  j: 'IL',
  x: 'KR TW SG NG LB BA CI TD ER ET GW TZ BF CM MK ME CY SS',
};
export function religionOf(iso: string): string {
  for (const [k, v] of Object.entries(REL_GROUPS)) if (v.split(' ').includes(iso)) return k;
  return 'c';
}
export const RELIGION_NAME: Record<string, string> = { c: 'キリスト教が多数', s: 'イスラム教（スンニ派）が多数', i: 'イスラム教（シーア派）が多数', h: 'ヒンドゥー教が多数', b: '仏教が多数', n: '無宗教・民間信仰が多数', j: 'ユダヤ教が多数', x: '複数の宗教が混在' };
/** 民族の多様性（0〜1。1に近いほど多様）。公開の研究で使われる指標の傾向をゲーム用に丸めた推定値 */
const DIV_OVERRIDE: Record<string, number> = {
  JP: 0.02, KR: 0.01, KP: 0.01, CN: 0.15, TW: 0.27, IN: 0.42, PK: 0.71, AF: 0.77, IR: 0.67, IQ: 0.37, SY: 0.54, LB: 0.13, TR: 0.32, IL: 0.34,
  US: 0.49, CA: 0.71, MX: 0.54, BR: 0.54, RU: 0.25, UA: 0.47, BY: 0.32, PL: 0.12, DE: 0.17, FR: 0.1, GB: 0.12, BE: 0.55, CH: 0.53, ES: 0.42,
  NG: 0.85, CD: 0.87, ET: 0.72, KE: 0.86, ZA: 0.75, SD: 0.72, SS: 0.8, SO: 0.81, MM: 0.52, ID: 0.74, PH: 0.24, TH: 0.63, VN: 0.24, MY: 0.59,
  BA: 0.63, XK: 0.2, RS: 0.4, MK: 0.5, LV: 0.59, EE: 0.51, KZ: 0.62, SA: 0.18, AE: 0.63, EG: 0.18, DZ: 0.34, MA: 0.48, LY: 0.79, YE: 0.0, AU: 0.09, NZ: 0.4,
};
const DIV_REGION: Record<string, number> = { af: 0.68, me: 0.4, eu: 0.2, la: 0.42, ea: 0.15, sea: 0.5, sa: 0.5, ca: 0.5, na: 0.45, oc: 0.45 };
export function diversityOf(iso: string, region: string): number { return DIV_OVERRIDE[iso] ?? DIV_REGION[region] ?? 0.4; }

/** 人口増加率（年%）の推定：国連の人口推計の傾向をゲーム用に地域ごとに丸めた値（国別の上書きつき） */
const POPG_REGION: Record<string, number> = { af: 2.4, me: 1.4, eu: -0.1, la: 0.8, ea: 0.0, sea: 0.9, sa: 1.2, ca: 1.5, na: 0.6, oc: 1.2 };
const POPG_OVERRIDE: Record<string, number> = { JP: -0.5, KR: -0.2, CN: -0.1, TW: -0.2, RU: -0.3, UA: -1.0, IT: -0.3, DE: 0.0, PL: -0.4, US: 0.5, IN: 0.8, PK: 1.9, BD: 1.0, NG: 2.4, AU: 1.1, CA: 1.0, IL: 1.6, SA: 1.5, IR: 0.7, TR: 0.5, BR: 0.5, MX: 0.7, ID: 0.8, VN: 0.7, TH: 0.1, EG: 1.5, ET: 2.5 };
export function popGrowthOf(iso: string, region: string): number { return POPG_OVERRIDE[iso] ?? POPG_REGION[region] ?? 1; }
