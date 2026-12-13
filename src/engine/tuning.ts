// ゲームバランスの調整値（現実のデータではない）。現実の初期データ（src/data）と分けて、ここだけで調整する。
export const T = {
  // 経済
  growthNoise: 0.6, // 月ごとの景気の揺れ（年率%）
  inflTarget: 2.5,
  inflMax: 400, // 年率インフレの上限（ハイパーインフレの暴走を防ぐ）
  debtCrisis: 120, // 政府債務（%GDP）が高いと信用が下がり始める
  warGdpHit: 0.10, // 戦争の当事国の年率成長への最大の打撃（10%）
  sanctionHit: 0.06,
  // 軍事
  genMult: [0, 0.35, 0.5, 0.7, 1, 1.4, 2.0, 2.6, 3.2],
  upkeepRate: 0.1,
  wearRate: 0.05,
  lifecycle: 3, // 調達の実際の費用（単価×係数。訓練・支援設備・弾薬を含む） // 装備の年間維持費（単価に対する割合）
  personnelCost: 0.15, // 兵員1千人あたりの年間人件費（十億ドル。一人あたりGDP 8万ドルの国の値で、所得水準で補正）
  retireRate: 0.04, // 旧式装備の年間退役率
  milexMin: 0.4, milexMax: 7, // 軍事費の対GDP比の範囲（%）
  // 戦争
  warDesireThreshold: 0.72, // 開戦の判断のしきい値（0〜1）
  crisisDays: [30, 120], // 危機（最後通牒）から開戦の判断までの日数
  frontSpeed: 0.0065, // 戦線の進み方
  defenseBonus: 1.45,
  casualtyRate: 0.00055, // 1日の兵員の損害率（交戦中の戦力に対して）
  maxWarYears: 9, // これを超えると停戦の圧力が急に強まる
  ceasefireBase: 0.08,
  // 外交
  relDrift: 0.025, // 関係が基準値に戻る速さ（週）
  // 政治
  coupBase: 0.0008, revoBase: 0.0005, civilBase: 0.0004,
  successionMonthly: 0.004, // 非民主国の指導者交代（月）
  // 核
  nukeUseBase: 0.0004,
};
