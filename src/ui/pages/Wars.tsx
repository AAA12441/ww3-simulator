// 戦争の一覧と詳細（経過・戦況・損害・年表）
import { useState } from 'preact/hooks';
import { frame } from '../store';
import { useQuery } from '../useQuery';
import { CName, CList, Section, Stat, Empty, LineChart, Tabs, Bar } from '../components/ui';
import type { WarRow, WarDetail } from '../../engine/view';
import { persons, pw, n0 } from '../fmt';
import { fmtYm } from '../../engine/calendar';

export function WarTable({ rows }: { rows: WarRow[] }) {
  return (
    <div class="tablewrap">
      <table class="tbl wars">
        <thead><tr><th>戦争</th><th>種類</th><th>陣営</th><th>期間</th><th class="num">死者（推定）</th><th>状況</th></tr></thead>
        <tbody>
          {rows.map((x) => (
            <tr key={x.id} class={x.end < 0 ? 'live' : ''}>
              <td><a href={`#/w/${x.id}`}>{x.name}</a>{x.ww && <span class="tag red">世界大戦</span>}{x.nuke > 0 && <span class="tag red">核使用</span>}</td>
              <td class="small">{x.typeName}</td>
              <td class="small"><CList ids={x.a} max={3} /> <span class="vs">対</span> <CList ids={x.b} max={3} /></td>
              <td class="small">{x.startS}〜{x.endS || '継続中'}</td>
              <td class="num">{persons(x.mil + x.civ)}</td>
              <td class="small">{x.end < 0 ? x.talks : x.result.split('：')[0]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function WarsPage() {
  const all = useQuery<WarRow[]>('wars', [], 2000);
  const f = frame.value;
  const [tab, setTab] = useState('live');
  if (!all || !f) return <div class="page"><p class="muted">読み込み中…</p></div>;
  const live = all.filter((x) => x.end < 0), done = all.filter((x) => x.end >= 0);
  const dead = all.reduce((t, x) => t + x.mil + x.civ, 0);
  return (
    <div class="page">
      <h1>戦争</h1>
      <div class="stats">
        <Stat label="進行中" value={live.length} sub={`うち停戦中 ${live.filter((x) => x.talks === '停戦中').length}`} />
        <Stat label="ゲーム開始以降の戦争" value={f.stats.wars} sub={`内戦 ${f.stats.civil}・世界大戦 ${f.stats.ww}`} />
        <Stat label="外交危機（開戦の恐れ）" value={f.crises.length} />
        <Stat label="死者の合計（推定）" value={persons(dead)} />
      </div>
      <Section title="外交危機（期限までに解決しないと開戦の恐れ）">
        <div class="crisis-list">{f.crises.length ? f.crises.map((c, i) => <p key={`${c.a}-${c.b}`}><CName id={c.a} /> <span class="vs">と</span> <CName id={c.b} />：{c.why}</p>) : <p class="muted">いまは外交危機はありません</p>}</div>
      </Section>
      <Tabs tabs={[['live', `進行中（${live.length}）`], ['done', `終結（${done.length}）`]]} cur={tab} set={setTab} />
      {(tab === 'live' ? live : done).length ? <WarTable rows={tab === 'live' ? live : done} /> : <Empty>{tab === 'live' ? '進行中の戦争はありません' : '終結した戦争はまだありません'}</Empty>}
      <p class="src">犠牲者・損失はゲーム内の抽象的な推定値です。開始時点で続いている紛争（ロシア・ウクライナ、スーダン、ミャンマー）は2026年12月の報道の概要から設定し、その後の展開はすべて架空です。</p>
    </div>
  );
}

export function WarPage({ id }: { id: number }) {
  const d = useQuery<WarDetail>('war', [id], 1200);
  const [tab, setTab] = useState('status');
  if (!d) return <div class="page"><p class="muted">読み込み中…</p></div>;
  const ratio = d.A.pw / Math.max(1, d.A.pw + d.B.pw);
  return (
    <div class="page">
      <h1>{d.name}</h1>
      <p class="muted">{d.typeName}・{d.startS}〜{d.endS || '継続中'}（{n0(d.days)}日）{d.ww ? '・世界大戦' : ''}</p>
      {d.result && <p class="result">{d.result}</p>}
      <div class="sides">
        <div class="side-a"><h3>攻撃側</h3><CList ids={d.a} /><div class="muted small">軍事力 {pw(d.A.pw)}・疲弊 {d.A.weary}</div></div>
        <div class="side-vs"><div class="balance"><i style={{ width: `${ratio * 100}%` }} /></div><div class="small muted">戦力の比</div></div>
        <div class="side-b"><h3>防衛側</h3><CList ids={d.b} /><div class="muted small">軍事力 {pw(d.B.pw)}・疲弊 {d.B.weary}</div></div>
      </div>
      <Tabs tabs={[['status', '戦況'], ['loss', '損害'], ['log', '年表']]} cur={tab} set={setTab} />
      {tab === 'status' && (
        <>
          <dl class="kv">
            <dt>原因</dt><dd>{d.cause}</dd>
            <dt>目的</dt><dd>{d.aim === 'territory' ? '領土の獲得' : d.aim === 'regime' ? '体制の転換' : d.aim === 'independence' ? '独立' : d.aim === 'govt' ? '政権の奪取' : '懲罰・示威'}{d.aimProvs.length ? `（${d.aimProvs.join('、')}）` : ''}</dd>
            <dt>状況</dt><dd>{d.talks}{d.med ? `（仲介：${d.med}）` : ''}</dd>
            {d.supD.length > 0 && <><dt>支援国</dt><dd>{d.supD.map((s, i) => <span key={i}><CName id={s.c} />（{s.side === 'a' ? '攻撃側' : '防衛側'}を支援）</span>)}</dd></>}
            {d.occA.length > 0 && <><dt>攻撃側の占領地</dt><dd>{d.occA.join('、')}</dd></>}
            {d.occB.length > 0 && <><dt>防衛側の占領地</dt><dd>{d.occB.join('、')}</dd></>}
          </dl>
          <Section title="前線">{d.frontsD.length ? d.frontsD.map((f, i) => <div key={i} class="trait"><span>{f.label}（{f.terr}）{f.att === 'a' ? '攻撃側が前進中' : '防衛側が反撃中'}</span><Bar v={f.prog} tone="warm" /><b>{f.prog}%</b></div>) : <Empty>現在、動いている前線はありません</Empty>}</Section>
          {d.stat.length > 1 && <Section title="戦力と疲弊の推移（毎月）">
            <LineChart x={d.stat.map((s) => s.d)} series={[{ name: '攻撃側の軍事力', v: d.stat.map((s) => s.ap) }, { name: '防衛側の軍事力', v: d.stat.map((s) => s.bp) }]} fmt={n0} xfmt={fmtYm} />
            <LineChart x={d.stat.map((s) => s.d)} series={[{ name: '攻撃側の疲弊', v: d.stat.map((s) => s.aw) }, { name: '防衛側の疲弊', v: d.stat.map((s) => s.bw) }]} xfmt={fmtYm} yMin={0} />
          </Section>}
        </>
      )}
      {tab === 'loss' && (
        <>
          <div class="stats">
            <Stat label="攻撃側の兵士の死者" value={persons(d.A.loss)} /><Stat label="防衛側の兵士の死者" value={persons(d.B.loss)} />
            <Stat label="民間人の死者" value={persons(d.civ)} /><Stat label="難民" value={persons(d.refugees)} /><Stat label="経済の損失（推定）" value={`${n0(d.econ)}十億ドル`} />
          </div>
          <div class="two">
            <Section title="攻撃側の装備の損失">{d.A.eq.length ? d.A.eq.map((e, i) => <p key={i} class="catn"><span>{e.cat}</span><b>{n0(e.n)}</b></p>) : <Empty>記録なし</Empty>}</Section>
            <Section title="防衛側の装備の損失">{d.B.eq.length ? d.B.eq.map((e, i) => <p key={i} class="catn"><span>{e.cat}</span><b>{n0(e.n)}</b></p>) : <Empty>記録なし</Empty>}</Section>
          </div>
        </>
      )}
      {tab === 'log' && <ol class="timeline">{d.log.map((l, i) => <li key={i}><span class="muted">{l.d}</span><p>{l.t}</p></li>)}</ol>}
    </div>
  );
}
