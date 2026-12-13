// 外交・同盟：世界緊張度の内訳、国際組織、緊張の高い組み合わせ、制裁、領土問題
import { useState } from 'preact/hooks';
import { useQuery } from '../useQuery';
import { CName, CList, Section, Tabs, Empty, Bar, TensionMeter } from '../components/ui';
import { frame } from '../store';
import { LineChart } from '../components/ui';
import { fmtYm } from '../../engine/calendar';

type DV = {
  orgs: { id: string; name: string; full: string; kind: string; defense: boolean; desc: string; members: number[]; founded: number; dissolved: number; cohesion: number; real: boolean; lead: number }[];
  pacts: { a: number; b: number; kind: string; since: number }[]; tradeN: number;
  sanc: { by: number; t: number; sev: number; why: string; since: string }[]; disputes: { a: number; b: number; s: number; why: string }[];
  crises: { a: number; b: number; why: string; due: string; level: number }[]; hot: { a: number; b: number; t: number; r: number }[];
  truces: { a: number; b: number; until: string }[]; tension: { v: number; label: string; parts: Record<string, number> };
};
const KIND: Record<string, string> = { defense: '防衛条約', security: '安全保障協力', nonaggr: '不可侵条約' };

export function DiplomacyPage() {
  const d = useQuery<DV>('diplomacy', [], 2000);
  const hist = useQuery<{ ser: Record<string, number[]> & { d: number[] } }>('economy', [], 5000);
  const [tab, setTab] = useState('tension');
  if (!d) return <div class="page"><p class="muted">読み込み中…</p></div>;
  const parts = Object.entries(d.tension.parts).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const live = d.orgs.filter((o) => o.dissolved < 0), gone = d.orgs.filter((o) => o.dissolved >= 0);
  // 同じ国が制裁を受ける件数でまとめる
  const sancBy = new Map<number, number[]>(); for (const s of d.sanc) sancBy.set(s.t, [...(sancBy.get(s.t) ?? []), s.by]);
  return (
    <div class="page">
      <h1>外交・同盟</h1>
      <Tabs tabs={[['tension', '世界緊張度'], ['orgs', `同盟・国際組織（${live.length}）`], ['hot', '対立と危機'], ['sanc', `制裁（${sancBy.size}か国）`], ['pacts', '条約']]} cur={tab} set={setTab} />
      {tab === 'tension' && (
        <>
          <TensionMeter v={d.tension.v} label={d.tension.label} wide />
          <p class="lead">世界緊張度は、大国どうしの緊張・戦争・軍拡・制裁・核危機・外交危機から毎週計算します。高くても世界大戦が自動で起きるわけではなく、各国の判断の積み重ねで決まります。</p>
          <Section title="内訳">{parts.map(([k, v]) => <div key={k} class="trait"><span>{k}</span><Bar v={v} max={50} tone="warm" /><b>{v.toFixed(1)}</b></div>)}</Section>
          {hist && <Section title="推移（毎月）"><LineChart x={hist.ser.d} series={[{ name: '世界緊張度', v: hist.ser.tension ?? [] }]} xfmt={fmtYm} yMin={0} /></Section>}
        </>
      )}
      {tab === 'orgs' && (
        <>
          {live.map((o) => (
            <div key={o.id} class="org">
              <div class="org-h"><strong>{o.name}</strong><span class="muted small">{o.full}</span>{o.defense && <span class="tag blue">防衛義務あり</span>}{!o.real && <span class="tag gold">ゲーム内で結成</span>}<span class="muted small">{o.founded}年〜・{o.members.length}か国</span></div>
              <p class="small muted">{o.desc}</p>
              {o.kind !== 'global' && <div class="trait"><span>結束</span><Bar v={o.cohesion} /><b>{o.cohesion}</b></div>}
              {o.kind !== 'global' && o.id !== 'npt' && <CList ids={o.members} max={16} />}
            </div>
          ))}
          {gone.length > 0 && <Section title="解散した組織">{gone.map((o) => <p key={o.id}>{o.name}（{o.founded}〜{o.dissolved}年）</p>)}</Section>}
        </>
      )}
      {tab === 'hot' && (
        <>
          <Section title="外交危機">{d.crises.length ? d.crises.map((c, i) => <p key={i}><CName id={c.a} /> <span class="vs">と</span> <CName id={c.b} />：{c.why}（期限 {c.due}）</p>) : <Empty>現在、外交危機はありません</Empty>}</Section>
          <Section title="緊張の高い組み合わせ">
            {d.hot.length ? d.hot.map((h, i) => <div key={i} class="relrow"><span class="pair"><CName id={h.a} /> <span class="vs">と</span> <CName id={h.b} /></span><Bar v={h.t} tone="warm" /><b>{h.t}</b><span class="small muted">関係 {h.r}</span></div>) : <Empty>目立った緊張はありません</Empty>}
          </Section>
          <Section title="領土問題">{d.disputes.map((x, i) => <p key={i}><CName id={x.a} /> <span class="vs">と</span> <CName id={x.b} />：{x.why}（強さ {x.s}）</p>)}</Section>
          {d.truces.length > 0 && <Section title="休戦の期間（再び戦わない約束）">{d.truces.slice(0, 30).map((t, i) => <p key={i} class="small"><CName id={t.a} /> <span class="vs">と</span> <CName id={t.b} />：{t.until}まで</p>)}</Section>}
        </>
      )}
      {tab === 'sanc' && (sancBy.size ? [...sancBy.entries()].sort((a, b) => b[1].length - a[1].length).map(([t, by]) => <div key={t} class="org"><div class="org-h"><CName id={t} /><span class="muted small">{by.length}か国が制裁</span></div><CList ids={by} max={14} /></div>) : <Empty>現在、経済制裁はありません</Empty>)}
      {tab === 'pacts' && (
        <>
          <p class="muted">二国間の防衛・安全保障の条約 {d.pacts.length}件、貿易協定 {d.tradeN}件</p>
          <div class="tablewrap"><table class="tbl"><tbody>{d.pacts.map((p, i) => <tr key={i}><td><CName id={p.a} /></td><td><CName id={p.b} /></td><td>{KIND[p.kind] ?? p.kind}</td><td class="small">{p.since}年から</td></tr>)}</tbody></table></div>
        </>
      )}
      {frame.value && <p class="src">同盟・条約の初期状態は2026年12月時点の公開情報の概要です。ゲーム開始後の加盟・脱退・新しい同盟はすべて架空です。</p>}
    </div>
  );
}
