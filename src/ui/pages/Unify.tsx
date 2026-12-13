// 世界統一：すべての国の最終目標。進み具合（最大の国家が治める人口の割合）、段階、上位の国家と統一の道筋、統合の記録
import { useQuery } from '../useQuery';
import { CName, Section, Stat, Empty, LineChart, Bar } from '../components/ui';
import { frame } from '../store';
import { n0 } from '../fmt';

type UV = {
  stage: number; stageName: string; share: number; pshare: number; lead: number; leadName: string; done: number; doneS: string;
  merges: number; conquests: number; states: number; provs: number;
  stages: { i: number; n: string; d: string; at: number; reached: boolean }[];
  doctrines: { k: string; n: string; d: string; count: number }[];
  top: { id: number; name: string; nm0: string; share: number; prov: number; fed: number; doc: string; dw: Record<string, number> }[];
  series: { y: number; share: number; n: number }[];
  log: { ds: string; t: string }[];
};

/** 段階のはしご：0〜100% の帯に段階の境目と現在の位置 */
export function UniLadder({ share, stages, compact }: { share: number; stages: { n: string; at: number; reached?: boolean }[]; compact?: boolean }) {
  const marks = stages.filter((s) => s.at > 0 && s.at < 1);
  return (
    <div class={`uni-ladder${compact ? ' compact' : ''}`} role="img" aria-label={`最大の国家が世界の人口の${Math.round(share * 100)}%を治める`}>
      <div class="ul-track"><div class="ul-fill" style={{ width: `${Math.min(100, share * 100)}%` }} />{marks.map((m) => <i key={m.at} style={{ left: `${m.at * 100}%` }} />)}</div>
      {!compact && <div class="ul-labels">{marks.map((m) => <span key={m.at} style={{ left: `${m.at * 100}%` }} class={m.reached ? 'on' : ''}>{m.n}</span>)}</div>}
    </div>
  );
}

export function UnifyPage() {
  const u = useQuery<UV>('uni', [], 2000);
  const f = frame.value;
  if (!u || !f) return <div class="page"><h1>世界統一</h1><p class="muted">読み込み中…</p></div>;
  return (
    <div class="page unify">
      <h1>世界統一</h1>
      <p class="lead-in">すべての国は最終的に世界の統一をめざします。道筋は国の戦略で決まり、武力・連邦・地域統合・現状維持のどれを取るかで動き方が変わります。統一は強制されず、警戒や独立運動で遠のくこともあります。</p>
      <div class={`uni-hero${u.done >= 0 ? ' done' : ''}`}>
        <div class="uh-num"><b>{Math.round(u.share * 100)}</b><span>%</span></div>
        <div class="uh-txt">
          <div class="uh-stage">{u.stageName}</div>
          <div>{u.done >= 0 ? <>{u.doneS}、<CName id={u.lead} />が世界で唯一の国家になりました。</> : <>最大の国家 <CName id={u.lead} /> が世界の人口の{Math.round(u.share * 100)}%、地域の{Math.round(u.pshare * 100)}%を治めています。</>}</div>
        </div>
      </div>
      <UniLadder share={u.share} stages={u.stages} />
      <div class="stats">
        <Stat label="国家の数" value={n0(u.states)} sub={`開始時は約190`} />
        <Stat label="合意・圧力・加盟による統合" value={n0(u.merges)} />
        <Stat label="戦争による併合" value={n0(u.conquests)} />
        <Stat label="地域（行政区画）" value={n0(u.provs)} />
      </div>
      <Section title="統一に近い国家">
        <div class="tablewrap">
          <table class="tbl uni-top">
            <thead><tr><th>国家</th><th>世界の人口</th><th class="r">地域</th><th class="r">統合した国</th><th>統一の道筋</th></tr></thead>
            <tbody>{u.top.map((c) => (
              <tr key={c.id}>
                <td><CName id={c.id} />{c.nm0 && <div class="muted small">旧 {c.nm0}</div>}</td>
                <td class="bar-cell"><Bar v={c.share * 100} max={Math.max(1, u.top[0].share * 100)} /><span>{(c.share * 100).toFixed(1)}%</span></td>
                <td class="r">{c.prov}</td><td class="r">{c.fed}</td><td>{c.doc}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </Section>
      <Section title="最大の国家が治める人口の割合（年ごと）">
        <LineChart series={[{ name: '最大の国家', v: u.series.map((s) => s.share * 100) }]} x={u.series.map((s) => s.y)} fmt={(v) => `${Math.round(v)}%`} yMin={0} />
        <LineChart series={[{ name: '国家の数', v: u.series.map((s) => s.n), color: '#4f8fae' }]} x={u.series.map((s) => s.y)} height={110} yMin={0} />
      </Section>
      <Section title="統一の道筋（国の戦略から決まる）">
        <div class="docs">{u.doctrines.map((d) => <div key={d.k} class="doc"><b>{d.n}</b><span class="muted">{d.count}か国</span><p>{d.d}</p></div>)}</div>
      </Section>
      <Section title="段階">
        <ol class="uni-stages">{u.stages.map((s) => <li key={s.i} class={s.reached ? 'on' : ''}><b>{s.n}</b><span>{s.d}</span></li>)}</ol>
      </Section>
      <Section title="統合の記録">
        {u.log.length ? <ol class="uni-log">{u.log.map((l, i) => <li key={i}><span class="muted">{l.ds}</span> {l.t}</li>)}</ol> : <Empty>まだ統合は起きていません。時間を進めてください。</Empty>}
      </Section>
    </div>
  );
}
