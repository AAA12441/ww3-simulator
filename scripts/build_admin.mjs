// 実在の行政区画（日本なら都道府県）の形を用意する（開発時に1回。結果は .cache/ に置き、build_geo.mjs が読む）。
// 出典：Natural Earth 1:10m Admin-1 States, Provinces と Populated Places（パブリックドメイン）
// 使い方：node scripts/build_admin.mjs && node scripts/build_geo.mjs
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const NE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/';
const CACHE = new URL('../.cache/', import.meta.url);
fs.mkdirSync(CACHE, { recursive: true });

async function get(name) {
  const f = new URL(name, CACHE);
  if (!fs.existsSync(f)) {
    console.log('download', name);
    const r = await fetch(NE + name);
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  }
  return JSON.parse(fs.readFileSync(f, 'utf8'));
}

// ゲームの国の一覧
const rowsSrc = fs.readFileSync(new URL('../src/data/meridian/world_rows.ts', import.meta.url), 'utf8');
const OURS = new Set(rowsSrc.split('\n').filter((l) => /^[A-Z]{2}\|/.test(l)).map((l) => l.slice(0, 2)));

// 国名の対応が無い区画（係争地など）をどの国に含めるか
const A3 = { SOL: 'SO', CYN: 'CY', KAS: 'IN', KAB: 'KZ' };

// 第1級の区画が細かすぎる国は、統計上の地方（Natural Earth の region）にまとめる。日本語名はここに書く
const REGION_JA = {
  FR: { 'Guyane française': 'フランス領ギアナ', 'Hauts-de-France': 'オー＝ド＝フランス', 'Grand Est': 'グラン・テスト', "Provence-Alpes-Côte-d'Azur": 'プロヴァンス＝アルプ＝コート・ダジュール', 'Auvergne-Rhône-Alpes': 'オーヴェルニュ＝ローヌ＝アルプ', 'Nouvelle-Aquitaine': 'ヌーヴェル＝アキテーヌ', Occitanie: 'オクシタニー', 'Bourgogne-Franche-Comté': 'ブルゴーニュ＝フランシュ＝コンテ', 'Pays de la Loire': 'ペイ・ド・ラ・ロワール', Bretagne: 'ブルターニュ', Normandie: 'ノルマンディー', Martinique: 'マルティニーク', Guadeloupe: 'グアドループ', 'Réunion': 'レユニオン', Mayotte: 'マヨット', Corse: 'コルシカ', 'Centre-Val de Loire': 'サントル＝ヴァル・ド・ロワール', 'Île-de-France': 'イル＝ド＝フランス' },
  IT: { "Valle d'Aosta": 'ヴァッレ・ダオスタ州', Piemonte: 'ピエモンテ州', Lombardia: 'ロンバルディア州', 'Trentino-Alto Adige': 'トレンティーノ＝アルト・アディジェ州', Liguria: 'リグーリア州', 'Emilia-Romagna': 'エミリア＝ロマーニャ州', Marche: 'マルケ州', Veneto: 'ヴェネト州', 'Friuli-Venezia Giulia': 'フリウリ＝ヴェネツィア・ジュリア州', Abruzzo: 'アブルッツォ州', Molise: 'モリーゼ州', Apulia: 'プーリア州', Basilicata: 'バジリカータ州', Calabria: 'カラブリア州', Campania: 'カンパニア州', Lazio: 'ラツィオ州', Toscana: 'トスカーナ州', Sicily: 'シチリア州', Sardegna: 'サルデーニャ州', Umbria: 'ウンブリア州' },
  GB: { 'Northern Ireland': '北アイルランド', 'West Wales and the Valleys': '西ウェールズ', 'North West': '北西イングランド', 'West Midlands': 'ウェスト・ミッドランズ', 'South West': '南西イングランド', Eastern: 'スコットランド東部', 'North East': '北東イングランド', 'South Western': 'スコットランド南西部', 'Yorkshire and the Humber': 'ヨークシャー・アンド・ハンバー', 'East Midlands': 'イースト・ミッドランズ', East: '東イングランド', 'South East': '南東イングランド', 'East Wales': '東ウェールズ', 'Highlands and Islands': 'ハイランド・アンド・アイランズ', 'North Eastern': 'スコットランド北東部', 'Greater London': 'グレーター・ロンドン' },
  PH: { 'Autonomous Region in Muslim Mindanao (ARMM)': 'バンサモロ', 'Davao (Region XI)': 'ダバオ地方', 'Zamboanga Peninsula (Region IX)': 'サンボアンガ半島', 'MIMAROPA (Region IV-B)': 'ミマロパ', 'Dinagat Islands (Region XIII)': 'カラガ', 'Northern Mindanao (Region X)': '北ミンダナオ', 'SOCCSKSARGEN (Region XII)': 'ソクサージェン', 'Eastern Visayas (Region VIII)': '東ビサヤ', 'Central Luzon (Region III)': '中部ルソン', 'CALABARZON (Region IV-A)': 'カラバルソン', 'Bicol (Region V)': 'ビコル', 'National Capital Region': 'マニラ首都圏', 'Ilocos (Region I)': 'イロコス', 'Cagayan Valley (Region II)': 'カガヤン・バレー', 'Central Visayas (Region VII)': '中部ビサヤ', 'Western Visayas (Region VI)': '西ビサヤ', 'Cordillera Administrative Region (CAR)': 'コルディリェラ' },
  UG: { Western: '西部地方', Central: '中部地方', Eastern: '東部地方', Northern: '北部地方' },
  SI: { 'Obalno-kraška': '沿岸カルスト', Pomurska: 'ポムリェ', Gorenjska: 'ゴレンスカ', 'Goriška': 'ゴリシュカ', Podravska: 'ポドラウスカ', 'Koroška': 'コロシュカ', Savinjska: 'サヴィニスカ', Spodnjeposavska: 'ポサウイェ', 'Jugovzhodna Slovenija': '南東スロベニア', 'Notranjsko-kraška': '内カルニオラ・カルスト', Osrednjeslovenska: '中央スロベニア', Zasavska: 'ザサウイェ' },
  LV: { Vidzeme: 'ヴィドゼメ', Riga: 'リガ', Latgale: 'ラトガレ', Zemgale: 'ゼムガレ', Kurzeme: 'クルゼメ' },
  AZ: { 'Ganja-Gazakh Economic Region': 'ギャンジャ・ガザフ', 'Kalbajar-Lachin Economic Region': 'ケルバジャル・ラチン', 'Naxçıvan Autonomous Republic': 'ナヒチェヴァン自治共和国', 'Shaki-Zaqatala Economic Region': 'シェキ・ザガタラ', 'Guba-Khachmaz Economic Region': 'グバ・ハチマズ', 'Aran Economic Region': 'アラン', 'Lankaran Economic Region': 'レンコラン', 'Yukhari Garabakh Economic Region': '上カラバフ', 'Absheron Economic Region': 'アブシェロン', 'Daghlig Shirvan Economic Region': '山岳シルヴァン' },
  IE: { Border: 'ボーダー地方', Dublin: 'ダブリン', 'Mid-East': 'ミッドイースト', 'South-East': 'サウスイースト', 'South-West': 'サウスウェスト', 'Mid-West': 'ミッドウェスト', West: 'ウェスト', Midlands: 'ミッドランズ' },
  XK: { 'Đakovica': 'ジャコヴァ', Prizren: 'プリズレン', Gnjilane: 'ジラン', 'Uroševac': 'フェリザイ', 'Kosovska Mitrovica': 'ミトロヴィツァ', Pristina: 'プリシュティナ', 'Peć': 'ペーヤ' },
};

// 区画の帰属：国際的に広く認められた帰属に合わせる（実際の支配はゲームの初期状態で「占領」として表す）
const ISO_BY_CODE = { 'RUS-283': 'UA', 'RUS-5482': 'UA' };
// 日本語名の修正（現在の表記・重複の解消）
const NAME_FIX = { 'UKR-321': 'キーウ州', 'UKR-4826': 'キーウ市', 'UKR-322': 'オデーサ州', 'RUS-2399': 'アルタイ地方', 'IND-2444': 'オディシャ州', 'KAZ-4830': 'アスタナ', 'RUS-283': 'クリミア自治共和国', 'RUS-5482': 'セヴァストポリ市' };

const a1 = await get('ne_10m_admin_1_states_provinces.geojson');
const pp = await get('ne_10m_populated_places_simple.geojson');
const feats = [];
for (const f of a1.features) {
  const p = f.properties;
  const iso = ISO_BY_CODE[p.adm1_code] ?? A3[p.adm0_a3] ?? p.iso_a2;
  if (!OURS.has(iso) || !f.geometry) continue;
  const grp = REGION_JA[iso];
  let key, name; const en = p.name || p.name_en || '';
  if (grp && p.region && grp[p.region]) { key = `${iso}:${p.region}`; name = grp[p.region]; }
  else { key = `${iso}:${p.adm1_code}`; name = NAME_FIX[p.adm1_code] ?? (p.name_ja || p.name || p.name_en || ''); }
  feats.push({ type: 'Feature', properties: { key, iso, name, en: grp && p.region && grp[p.region] ? '' : en }, geometry: f.geometry });
}
const prep = new URL('admin1_prep.geojson', CACHE);
fs.writeFileSync(prep, JSON.stringify({ type: 'FeatureCollection', features: feats }));
console.log('features', feats.length);

// 同じ区画をまとめ、形を簡略化して TopoJSON（境界の共有）にする
const out = new URL('admin1.topo.json', CACHE).pathname;
execFileSync('npx', ['mapshaper', prep.pathname, '-dissolve', 'key', 'copy-fields=iso,name,en', '-simplify', 'interval=10000', 'keep-shapes', '-filter-slivers', 'min-area=20km2', '-o', out, 'format=topojson', 'no-quantization', 'precision=0.001'], { stdio: 'inherit' });

const places = pp.features.map((f) => [+f.properties.longitude, +f.properties.latitude, +f.properties.pop_max || 0]).filter((x) => x[2] > 0);
// 首都の位置（Natural Earth の adm0cap。複数あるときは capalt=0、なければ人口の多い方）
const caps = {};
for (const f of pp.features) {
  const q = f.properties; if (q.adm0cap !== 1) continue;
  const iso = A3[q.adm0_a3] ?? q.iso_a2; const cur = caps[iso];
  const score = (q.capalt ? 0 : 1e10) + (+q.pop_max || 0);
  if (!cur || score > cur[2]) caps[iso] = [+q.longitude, +q.latitude, score];
}
fs.writeFileSync(new URL('places.json', CACHE), JSON.stringify({ places, caps }));
console.log('places', places.length);
