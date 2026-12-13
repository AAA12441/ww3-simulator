# データの出典一覧

すべての初期データに、出典・基準年・品質（A：公表値、B：公表値をもとに調整、E：推定）を記録しています。
現実のデータ（`src/data/`）とゲームの調整値（`src/engine/tuning.ts`）は分けています。

| データ | ファイル | 出典 | 基準 | 備考 |
| --- | --- | --- | --- | --- |
| 国・地域の一覧、首都、地域、通貨、人口、GDP、成長率、インフレ、失業、金利、債務、輸出、産業、資源 | `src/data/meridian/world_rows.ts` | 世界銀行 世界開発指標（CC BY 4.0）、IMF 世界経済見通し 等の公開統計（Meridian で整理） | 2023年 | 199行。品質 A/B/E を各行に記録 |
| 政治制度（元首・政府の長・議会・選挙の時期・政党制） | `src/data/meridian/inst_rows.ts` | 各国の公開情報の概要（Meridian） | 2026年12月 | |
| 政党と議席、指導者 | `src/data/meridian/party_rows.ts` | 各国の公開情報の概要（Meridian） | 2026年12月 | 42か国。他国は体制から推定した架空の政党（「推定」と表示） |
| 架空の人名 | `src/data/meridian/names.ts` | Meridian の名前の表 | — | ゲーム中の架空の指導者に使う |
| 国の形 | `src/data/meridian/geo.ts` | Natural Earth（パブリックドメイン）を world-atlas（ISC）で受け取り Meridian で簡略化 | — | 国境は表示上の目安 |
| 地域（行政区画）の形・名前・面積・隣接・海岸 | `src/data/gen/geo_meta.json`（エンジン用）・`geo_shapes.json`（地図の形） | Natural Earth 1:10m Admin-1 States, Provinces（パブリックドメイン）を `scripts/build_admin.mjs` で mapshaper により統合・簡略化し、`scripts/build_geo.mjs` で計算 | Natural Earth 5.x | 実在の第1級行政区画（日本は47都道府県、米国は51、ロシアは83〜85など、計約3,000）。区画が細かすぎる国（英国・フランス・イタリア・フィリピンなど11か国）は統計上の地方にまとめた。面積5,000km²未満の国と区画の資料が細かすぎる国は従来の格子点の分割。日本語名は Natural Earth の name_ja、古い表記は修正（キーウ・オデーサなど）。帰属はクリミア・セヴァストポリをウクライナとし、開始時のロシアの支配は「占領」で表す |
| 地域の人口の割合・首都の位置 | 同上 | Natural Earth 1:10m Populated Places（パブリックドメイン）の都市人口（pop_max）を区画ごとに合計し、面積の項を足した推定 | — | 区画の人口は推定（公表値ではない） |
| 兵力・予備役・軍事費比・核弾頭・装備の分類ごとの数 | `src/data/military_rows.ts` | 兵力・装備：IISS『ミリタリー・バランス』等の公開資料の概数。軍事費：SIPRI 軍事支出データベース・世界銀行（CC BY 4.0）。核弾頭：FAS（米国科学者連盟）の推計 | 2024〜2026年 | 約80か国。表にない国は経済規模から推定（「推定」と表示） |
| 兵器図鑑（197型式） | `src/data/weapons.json`（元：`scripts/weapons_src.txt`） | 名称・分類・世代・配備開始年・開発国は公開情報 | — | 性能値・単価・各国の保有の割合はゲーム用に抽象化した推定 |
| 国際組織・同盟の加盟国、二国間の条約、初期の関係・領土問題・制裁 | `src/data/world_seed.ts` | 公開情報の概要 | 2026年12月 | |
| 開始時点の紛争 | `src/engine/init.ts` `startConflicts` | 報道の概要（ロシア・ウクライナ戦争は2026年12月も継続） | 2026年12月 | その後の展開はすべて架空 |
| 宗教・多様性・人口増加率 | `src/data/world_seed.ts` | 公開統計の概要と推定 | — | ゲーム用の大まかな分類 |
