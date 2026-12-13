// 歴史・統計：年表、世界の推移、ランキング、年ごとの世界、世界線の比較
import { useState, useEffect } from 'preact/hooks';
import { useQuery } from '../useQuery';
import { CName, Section, Stat, Tabs, Empty, LineChart, PAL, Bar } from '../components/ui';
import { WorldMap } from '../map/WorldMap';
import { frame, query } from '../store';
import { listLines, delLine } from '../idb';
import { n0, persons } from '../fmt';
import { fmtYm } from '../../engine/calendar';
import type { CRow, Worldline } from '../../engine/view';

type HV = { hist: { d: number; ds: string; t: string; cat: string; k: number[] }[]; years: number[]; ser: Record<string, number[]> & { d: number[] }; stats: Record<string, number>; wars: { id: number; name: string; type: string; s: number; e: number; dead: number }[]; gone: { id: number; name: string; died: string }[]; born: { id: number; name: string; born: string; parent: number }[] };
const RANKS: [string, string][] = [['gdp', 'GDP'], ['pc', '1人あたりGDP'], ['g', '成長率'], ['pop', '人口'], ['pw', '軍事力'], ['pl', '陸軍力'], ['ps', '海軍力'], ['pa', '空軍力'], ['mbud', '軍事費'], ['milex', '軍事費比'], ['stab', '安定'], ['appr', '支持率'], ['tech', '技術力'], ['weary', '戦争疲弊'], ['debt', '債務'], ['infl', 'インフレ'], ['nukes', '核弾頭'], ['km2', '領土'], ['cas', '戦争の犠牲者']];
const STAT_NAME: Record<string, string> = { wars: '戦争', ww: '世界大戦', coups: 'クーデター', revos: '革命', civil: '内戦', newStates: '新しい国家', gone: '消滅した国家', elections: '選挙', nukeCrises: '核危機', alliances: '新しい同盟' };

export function HistoryPage() {
  const [tab, setTab] = useState('timeline');
  const h = useQuery<HV>('history', [], 3000);
  return (
    <div class="page">
      <h1>歴史・統計</h1>
      <Tabs tabs={[['timeline', '年表'], ['stats', '世界の推移'], ['rank', 'ランキング'], ['year', '年ごとの世界'], ['wars', '戦争の記録'], ['lines', '世界線の比較']]} cur={tab} set={setTab} />
      {!h ? <p class="muted">読み込み中…</p> : tab === 'timeline' ? <Timeline h={h} /> : tab === 'stats' ? <Stats h={h} /> : tab === 'rank' ? <Rank /> : tab === 'year' ? <Year years={h.years} /> : tab === 'wars' ? <WarRec h={h} /> : <Lines />}
    </div>
  );
}
function Timeline({ h }: { h: HV }) {
  const [cat, setCat] = useState('');
  const cats = [...new Set(h.hist.map((x) => x.cat))];
  const rows = h.hist.filter((x) => !cat || x.cat === cat);
  let lastY = '';
  return (
    <>
      <div class="filters"><select value={cat} onChange={(e) => setCat((e.target as HTMLSelectElement).value)} aria-label="分類"><option value="">すべての分類</option>{cats.map((c) => <option key={c}>{c}</option>)}</select><span class="muted">重要度「重要」以上の出来事</span></div>
      {rows.length ? <ol class="timeline">{rows.map((x, i) => { const y = x.ds.slice(0, 5); const head = y !== lastY; lastY = y; return <li key={i}>{head && <h3>{y}</h3>}<span class="muted">{x.ds}</span> <span class="tag">{x.cat}</span><p>{x.t}</p></li>; })}</ol> : <Empty>まだ記録がありません</Empty>}
    </>
  );
}
function Stats({ h }: { h: HV }) {
  const s = h.ser;
  return (
    <>
      <div class="stats">{Object.entries(STAT_NAME).map(([k, n]) => <Stat key={k} label={n} value={n0(h.stats[k] ?? 0)} />)}</div>
      <Section title="世界の推移（毎月）">
        <LineChart x={s.d} series={[{ name: '世界緊張度', v: s.tension ?? [] }]} xfmt={fmtYm} yMin={0} />
        <LineChart x={s.d} series={[{ name: '国家間の戦争', v: s.wars ?? [] }, { name: '内戦・独立戦争', v: s.civil ?? [] }]} xfmt={fmtYm} yMin={0} />
        <LineChart x={s.d} series={[{ name: '国家の数', v: s.states ?? [] }]} xfmt={fmtYm} />
        <LineChart x={s.d} series={[{ name: '世界の成長率', v: s.wg ?? [] }]} fmt={(v) => `${v.toFixed(1)}%`} xfmt={fmtYm} />
      </Section>
    </>
  );
}
function Rank() {
  const [k, setK] = useState('gdp');
  const r = useQuery<{ label: string; unit: string; list: { id: number; v: number; rank: number }[]; years: number[]; series: { id: number; v: number[] }[] }>('rank', [k], 3000);
  const f = frame.value;
  return (
    <>
      <div class="chips scroll">{RANKS.map(([key, n]) => <button key={key} class={`chip${k === key ? ' on' : ''}`} onClick={() => setK(key)}>{n}</button>)}</div>
      {!r ? <p class="muted">読み込み中…</p> : (
        <>
          {r.series.length > 0 && r.years.length > 1 && <Section title={`上位10か国の推移（毎年・${r.unit}）`}><LineChart x={r.years} series={r.series.map((s, i) => ({ name: f?.countries[s.id]?.name ?? '', v: s.v, color: PAL[i] }))} fmt={(v) => (Math.abs(v) >= 100 ? n0(v) : v.toFixed(1))} /></Section>}
          <div class="tablewrap"><table class="tbl"><thead><tr><th class="num">順位</th><th>国</th><th>{r.label}（{r.unit}）</th></tr></thead>
            <tbody>{r.list.map((x) => <tr key={x.id}><td class="num">{x.rank}</td><td><CName id={x.id} /></td><td><div class="barcell"><Bar v={Math.max(0, x.v)} max={Math.max(1e-9, r.list[0].v)} /><b>{Math.abs(x.v) >= 100 ? n0(x.v) : x.v}</b></div></td></tr>)}</tbody></table></div>
        </>
      )}
    </>
  );
}
type Snap = { y: number; owners: number[]; c: { id: number; gdp: number; pop: number; pw: number; reg: string; ld: string; alive: boolean; stab: number; weary: number }[]; wars: string[]; orgs: { id: string; m: number }[]; tension: number; states: number };
function Year({ years }: { years: number[] }) {
  const [y, setY] = useState(years[years.length - 1] ?? 0);
  const s = useQuery<Snap>('snapshot', [y], 60000);
  const f = frame.value;
  if (!years.length) return <Empty>毎年1月1日に世界の状態を記録します。1年以上進めると見られます</Empty>;
  const rows: CRow[] | undefined = s && f ? f.countries.map((c) => { const o = s.c.find((x) => x.id === c.id); return o ? { ...c, alive: o.alive, gdp: o.gdp, pop: o.pop, pw: o.pw } : { ...c, alive: false }; }) : undefined;
  const top = s ? [...s.c].filter((c) => c.alive).sort((a, b) => b.pw - a.pw).slice(0, 8) : [];
  return (
    <>
      <div class="filters"><input type="range" min={years[0]} max={years[years.length - 1]} value={y} onInput={(e) => setY(Number((e.target as HTMLInputElement).value))} aria-label="年" /><strong class="yr">{y}年1月1日</strong></div>
      {s && rows && (
        <>
          <WorldMap mode="territory" owners={s.owners} rows={rows} compact />
          <div class="stats"><Stat label="国家の数" value={s.states} /><Stat label="世界緊張度" value={s.tension} /><Stat label="進行中の戦争" value={s.wars.length} /></div>
          <div class="two">
            <Section title="軍事力の上位">{top.map((c) => <p key={c.id} class="catn"><CName id={c.id} /><b>{n0(c.pw)}</b></p>)}</Section>
            <Section title="この年に続いていた戦争">{s.wars.length ? s.wars.map((n, i) => <p key={i}>{n}</p>) : <Empty>なし</Empty>}</Section>
          </div>
        </>
      )}
    </>
  );
}
function WarRec({ h }: { h: HV }) {
  return (
    <>
      <div class="tablewrap"><table class="tbl"><thead><tr><th>戦争</th><th>種類</th><th>期間</th><th class="num">死者（推定）</th></tr></thead>
        <tbody>{h.wars.slice().reverse().map((x) => <tr key={x.id}><td><a href={`#/w/${x.id}`}>{x.name}</a></td><td class="small">{x.type}</td><td class="small">{x.s}〜{x.e >= 0 ? x.e : '継続中'}</td><td class="num">{persons(x.dead)}</td></tr>)}</tbody></table></div>
      <div class="two">
        <Section title="新しく生まれた国家">{h.born.length ? h.born.map((c) => <p key={c.id}><CName id={c.id} />（{c.born}、<CName id={c.parent} />から）</p>) : <Empty>なし</Empty>}</Section>
        <Section title="消滅した国家">{h.gone.length ? h.gone.map((c) => <p key={c.id}><CName id={c.id} />（{c.died}）</p>) : <Empty>なし</Empty>}</Section>
      </div>
    </>
  );
}
function Lines() {
  const [lines, setLines] = useState<{ key: string; v: Worldline }[] | null>(null);
  const [cur, setCur] = useState<Worldline | null>(null);
  const [k, setK] = useState('tension');
  const load = () => { listLines().then(setLines).catch(() => setLines([])); query<Worldline>('worldline').then(setCur); };
  useEffect(load, []);
  if (!lines || !cur) return <p class="muted">読み込み中…</p>;
  const all = [{ key: 'now', v: cur }, ...lines.filter((l) => l.key !== `${cur.seed}:${cur.name}`)];
  const SK: [string, string][] = [['tension', '世界緊張度'], ['wars', '戦争の数'], ['states', '国家の数'], ['wgdp', '世界のGDP'], ['wg', '世界の成長率']];
  const len = Math.max(...all.map((l) => (l.v.ser as Record<string, number[]>)[k]?.length ?? 0));
  return (
    <>
      <p class="lead">同じ開始状態でも、シード（乱数の種）が違えば歴史は分かれます。保存した世界線の要約をここで比べられます（セーブすると記録されます）。</p>
      <Tabs tabs={SK} cur={k} set={setK} />
      <LineChart x={Array.from({ length: len }, (_, i) => 2027 + Math.floor((i * 3) / 12))} series={all.map((l, i) => ({ name: l.key === 'now' ? `現在（シード${l.v.seed}）` : `${l.v.name}`, v: (l.v.ser as Record<string, number[]>)[k] ?? [], color: PAL[i % PAL.length] }))} fmt={(v) => (Math.abs(v) >= 100 ? n0(v) : v.toFixed(1))} />
      <div class="tablewrap"><table class="tbl"><thead><tr><th>世界線</th><th>到達日</th><th class="num">戦争</th><th class="num">世界大戦</th><th class="num">消滅</th><th class="num">新国家</th><th>最強の国</th><th /></tr></thead>
        <tbody>{all.map((l) => <tr key={l.key}><td>{l.key === 'now' ? '現在の世界' : l.v.name}<div class="small muted">シード {l.v.seed}</div></td><td class="small">{l.v.date}</td><td class="num">{l.v.stats.wars}</td><td class="num">{l.v.stats.ww}</td><td class="num">{l.v.stats.gone}</td><td class="num">{l.v.stats.newStates}</td><td class="small">{l.v.top.slice(0, 3).join('、')}</td><td>{l.key !== 'now' && <button class="link" onClick={() => delLine(l.key).then(load)}>削除</button>}</td></tr>)}</tbody></table></div>
    </>
  );
}
