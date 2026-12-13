// 世界経済：世界の成長・物価・原油・食料・貿易の推移、主要国の表
import { useQuery } from '../useQuery';
import { CName, Section, Stat, LineChart } from '../components/ui';
import { usd, pct, n0 } from '../fmt';
import { fmtYm } from '../../engine/calendar';

type EV = { g: Record<string, number>; ser: Record<string, number[]> & { d: number[] }; top: { id: number; gdp: number; g: number; infl: number; unemp: number; debt: number; pc: number; crisis: boolean; policy: string; rating: number }[]; crisis: number[]; recession: number; states: number };
const POL: Record<string, string> = { normal: '通常', stimulus: '景気刺激', austerity: '緊縮', war: '戦時経済' };

export function EconomyPage() {
  const d = useQuery<EV>('economy', [], 2000);
  if (!d) return <div class="page"><p class="muted">読み込み中…</p></div>;
  const s = d.ser;
  return (
    <div class="page">
      <h1>世界経済</h1>
      <div class="stats">
        <Stat label="世界の成長率" value={pct(d.g.wg)} sub={d.g.recession ? '世界的な景気後退' : undefined} />
        <Stat label="世界の物価上昇率" value={pct(d.g.winfl)} />
        <Stat label="原油価格（指数）" value={n0(d.g.oil)} sub="開始時 ≈ 78" />
        <Stat label="食料価格（指数）" value={n0(d.g.food)} sub="開始時 = 100" />
        <Stat label="世界の貿易量（指数）" value={n0(d.g.trade)} sub="開始時 = 100" />
        <Stat label="マイナス成長の国" value={`${d.recession}か国`} sub={`経済危機 ${d.crisis.length}か国`} />
      </div>
      <Section title="推移（毎月）">
        <LineChart x={s.d} series={[{ name: '世界の成長率', v: s.wg ?? [] }, { name: '世界の物価上昇率', v: s.winfl ?? [] }]} fmt={(v) => `${v.toFixed(1)}%`} xfmt={fmtYm} />
        <LineChart x={s.d} series={[{ name: '原油', v: s.oil ?? [] }, { name: '食料', v: s.food ?? [] }, { name: '貿易', v: s.trade ?? [] }]} xfmt={fmtYm} />
        <LineChart x={s.d} series={[{ name: '世界のGDP（十億ドル）', v: s.wgdp ?? [] }]} fmt={n0} xfmt={fmtYm} />
      </Section>
      <Section title="主要国の経済（GDPの大きい順）">
        <div class="tablewrap"><table class="tbl"><thead><tr><th>国</th><th class="num">GDP</th><th class="num">成長率</th><th class="num">インフレ率</th><th class="num">失業率</th><th class="num">債務</th><th class="num">1人あたり</th><th>財政</th></tr></thead>
          <tbody>{d.top.map((r) => <tr key={r.id}><td><CName id={r.id} />{r.crisis && <span class="tag red">経済危機</span>}</td><td class="num">{usd(r.gdp)}</td><td class="num">{pct(r.g)}</td><td class="num">{pct(r.infl)}</td><td class="num">{pct(r.unemp)}</td><td class="num">{r.debt}%</td><td class="num">{n0(r.pc)}ドル</td><td class="small">{POL[r.policy] ?? r.policy}</td></tr>)}</tbody></table></div>
      </Section>
      <p class="src">初期値：世界銀行の世界開発指標（CC BY 4.0）など、Meridian の国データ（基準年2023）。金額は名目の米ドル。ゲーム開始後の値はシミュレーションによる架空のものです。</p>
    </div>
  );
}
