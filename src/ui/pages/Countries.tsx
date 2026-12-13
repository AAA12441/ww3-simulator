// 国家一覧（並べ替え・検索・比較）と国の詳細
import { useState } from 'preact/hooks';
import { frame, go, select } from '../store';
import { useQuery } from '../useQuery';
import { Flag, CName, CList, Bar, Tabs, Stat, Section, Empty, LineChart, PAL } from '../components/ui';
import { REGIME_NAME, type Regime } from '../../engine/types';
import type { CountryDetail, CRow } from '../../engine/view';
import { usd, people, pw, pct, n0, n1, persons } from '../fmt';
import { WarTable } from './Wars';
import { fmtYm } from '../../engine/calendar';

const REGION: Record<string, string> = { ea: '東アジア', sea: '東南アジア', sa: '南アジア', ca: '中央アジア', na: '北米', la: '中南米', eu: 'ヨーロッパ', me: '中東・コーカサス', af: 'アフリカ', oc: 'オセアニア' };
const COLS: { k: keyof CRow; name: string; f: (c: CRow) => string }[] = [
  { k: 'gdp', name: 'GDP', f: (c) => usd(c.gdp) },
  { k: 'g', name: '成長率', f: (c) => pct(c.g) },
  { k: 'pop', name: '人口', f: (c) => people(c.pop) },
  { k: 'pw', name: '軍事力', f: (c) => pw(c.pw) },
  { k: 'milex', name: '軍事費比', f: (c) => pct(c.milex) },
  { k: 'stab', name: '安定', f: (c) => String(c.stab) },
  { k: 'appr', name: '支持率', f: (c) => `${c.appr}%` },
  { k: 'weary', name: '疲弊', f: (c) => String(c.weary) },
];

export function CountriesPage() {
  const f = frame.value; if (!f) return null;
  const [q, setQ] = useState('');
  const [region, setRegion] = useState('');
  const [sort, setSort] = useState<keyof CRow>('gdp');
  const [desc, setDesc] = useState(true);
  const [showGone, setShowGone] = useState(false);
  const [cmp, setCmp] = useState<number[]>([]);
  let rows = f.countries.filter((c) => (showGone ? c.kind === 'state' && !c.alive : c.alive) && (!q || c.name.includes(q)) && (!region || c.region === region));
  rows = rows.sort((a, b) => { const x = a[sort] as number, y = b[sort] as number; return desc ? y - x : x - y; });
  const toggle = (id: number) => setCmp(cmp.includes(id) ? cmp.filter((x) => x !== id) : cmp.length >= 4 ? cmp : [...cmp, id]);
  return (
    <div class="page">
      <h1>国家一覧</h1>
      <div class="filters">
        <input type="search" placeholder="国名で絞り込み" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} aria-label="国名で絞り込み" />
        <select value={region} onChange={(e) => setRegion((e.target as HTMLSelectElement).value)} aria-label="地域">
          <option value="">すべての地域</option>
          {Object.entries(REGION).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
        </select>
        <label class="check"><input type="checkbox" checked={showGone} onChange={() => setShowGone(!showGone)} />消滅した国</label>
        <span class="muted">{rows.length}か国・地域</span>
      </div>
      {cmp.length > 0 && <div class="cmpbar">比較：{cmp.map((id) => <button key={id} class="chip" onClick={() => toggle(id)}>{f.countries[id].name} ×</button>)}{cmp.length >= 2 && <a class="btn primary" href={`#/c/${cmp[0]}/compare/${cmp.join(',')}`}>並べて比べる</a>}</div>}
      <div class="tablewrap">
        <table class="tbl">
          <thead><tr><th>比較</th><th>国・地域</th>{COLS.map((c) => <th key={c.k as string} class="num"><button class={sort === c.k ? 'on' : ''} onClick={() => { if (sort === c.k) setDesc(!desc); else { setSort(c.k); setDesc(true); } }}>{c.name}{sort === c.k ? (desc ? '▼' : '▲') : ''}</button></th>)}<th>体制</th><th>状況</th></tr></thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id}>
                <td><input type="checkbox" checked={cmp.includes(c.id)} onChange={() => toggle(c.id)} aria-label={`${c.name}を比較に加える`} /></td>
                <td><CName id={c.id} />{c.kind === 'rebel' && <span class="tag">武装勢力</span>}</td>
                {COLS.map((k) => <td key={k.k as string} class="num">{k.f(c)}</td>)}
                <td class="small">{REGIME_NAME[c.regime as Regime]}</td>
                <td>{c.war === 1 ? <span class="tag red">交戦中</span> : c.war === 2 ? <span class="tag orange">内戦</span> : ''}{c.occ > 0 ? <span class="tag">占領 {Math.round(c.occ * 100)}%</span> : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const TABS: [string, string][] = [['summary', '概要'], ['politics', '政治'], ['economy', '経済'], ['military', '軍事'], ['diplomacy', '外交'], ['wars', '戦争'], ['ai', '判断の理由'], ['history', '推移']];

export function CountryPage({ id, tab }: { id: number; tab: string }) {
  if (tab === 'compare') return <ComparePage ids={(location.hash.split('/')[4] ?? '').split(',').map(Number).filter((x) => !Number.isNaN(x))} />;
  const d = useQuery<CountryDetail>('country', [id], 1500);
  const f = frame.value;
  if (!d) return <div class="page"><p class="muted">読み込み中…</p></div>;
  const setTab = (k: string) => go(`/c/${id}/${k}`);
  return (
    <div class="page">
      <div class="c-head">
        <Flag c={d} size={40} />
        <div>
          <h1>{d.name}</h1>
          <div class="muted">{d.region}・首都 {d.capital}{d.kind === 'rebel' ? '・武装勢力（国家としては未承認）' : ''}{d.parent >= 0 ? `・${f?.countries[d.parent]?.name ?? ''}から分離` : ''}{!d.alive ? `・${d.diedS}に消滅` : ''}</div>
        </div>
        <div class="c-head-act"><button onClick={() => { select(id); go('/map'); }}>地図で見る</button></div>
      </div>
      <Tabs tabs={TABS} cur={TABS.some((t) => t[0] === tab) ? tab : 'summary'} set={setTab} />
      {tab === 'politics' ? <Politics d={d} /> : tab === 'economy' ? <Economy d={d} /> : tab === 'military' ? <Military d={d} /> : tab === 'diplomacy' ? <Diplomacy d={d} /> : tab === 'wars' ? <Wars d={d} /> : tab === 'ai' ? <Ai d={d} /> : tab === 'history' ? <Hist d={d} /> : <Summary d={d} />}
    </div>
  );
}

function Summary({ d }: { d: CountryDetail }) {
  return (
    <>
      <div class="stats">
        <Stat label="GDP" value={usd(d.gdp)} sub={`成長率 ${pct(d.g)}`} />
        <Stat label="1人あたりGDP" value={`${n0(d.pc)}ドル`} />
        <Stat label="人口" value={people(d.pop)} sub={`増加率 ${pct(d.popG, 2)}`} />
        <Stat label="領土" value={`${n0(d.km2 / 1e4)}万km²`} />
        <Stat label="総合軍事力" value={pw(d.pw.t)} sub={d.great ? '大国' : undefined} />
        <Stat label="政治の安定" value={d.stab} sub={`支持率 ${d.appr}%`} />
        <Stat label="戦争疲弊" value={d.weary} />
        <Stat label="核弾頭" value={d.nukes > 0 ? n0(d.nukes) : 'なし'} sub={d.nukeProg >= 0 ? `開発の進み ${d.nukeProg}%` : undefined} />
      </div>
      <Section title="指導者と体制">
        <LeaderCard d={d} />
        <dl class="kv">
          <dt>政治体制</dt><dd>{d.regimeName}</dd>
          <dt>国家戦略</dt><dd>{d.strat.slice(0, 3).map((s) => `${s.name}（${Math.round(s.v * 100)}%）`).join('、')}</dd>
          {d.doc && <><dt>統一の道筋</dt><dd><a href="#/unify">{d.doc.n}</a>：{d.doc.d}{d.fed > 0 ? `。これまでに${d.fed}か国を統合` : ''}{d.nm0 ? `（旧国名 ${d.nm0}）` : ''}</dd></>}
          <dt>宗教（主な）</dt><dd>{d.relig}</dd>
          <dt>資源</dt><dd>{d.res.join('、') || '目立った資源なし'}</dd>
          <dt>食料・エネルギー自給</dt><dd>食料 {Math.round(d.food * 100)}%・エネルギー {Math.round(d.energy * 100)}%</dd>
          <dt>加盟組織</dt><dd>{d.orgs.map((o) => o!.name).join('、') || 'なし'}</dd>
        </dl>
      </Section>
      {d.wars.filter((x) => x.end < 0).length > 0 && <Section title="進行中の戦争"><WarTable rows={d.wars.filter((x) => x.end < 0)} /></Section>}
      <Section title="最近の出来事">{d.news.length ? <ul class="newslist">{d.news.slice(0, 12).map((n, i) => <li key={i}><span class="muted">{n.ds}</span> {n.t}</li>)}</ul> : <Empty>まだ記録がありません</Empty>}</Section>
      <p class="src">出典：{d.src.econ}。{d.src.mil}。ゲーム開始後の値はシミュレーションによる架空のものです。</p>
    </>
  );
}
const TRAIT: [keyof NonNullable<NonNullable<CountryDetail['leader']>['tr']>, string, string][] = [['hawk', '強硬さ', 'タカ派の度合い'], ['dip', '外交手腕', ''], ['econ', '経済への関心', ''], ['risk', 'リスクを取る', ''], ['comp', '有能さ', ''], ['nat', '民族主義', ''], ['neg', '交渉の柔軟さ', '']];
function LeaderCard({ d }: { d: CountryDetail }) {
  const L = d.leader;
  if (!L) return <Empty>指導者の情報がありません</Empty>;
  return (
    <div class="leader">
      <div class="leader-h"><strong>{L.name}</strong><span class="muted">{L.title}{L.party ? `・${L.party}` : ''}・{L.from ? `${L.from}から` : 'ゲーム開始時点の在任者'}</span>{L.real ? <span class="tag">実在の人物（基準日の資料）</span> : <span class="tag gold">ゲーム内の架空の人物</span>}</div>
      {L.real ? <p class="muted small">実在の人物には能力・性格を設定していません。ゲーム中の判断は国家の戦略と状況から決まります。</p> : L.tr && (
        <div class="traits">{TRAIT.map(([k, n]) => <div key={k} class="trait"><span>{n}</span><Bar v={L.tr![k]} tone={k === 'hawk' || k === 'nat' ? 'warm' : ''} /><b>{Math.round(L.tr![k])}</b></div>)}</div>
      )}
    </div>
  );
}
function Politics({ d }: { d: CountryDetail }) {
  return (
    <>
      <Section title="指導者"><LeaderCard d={d} /></Section>
      <div class="stats">
        <Stat label="政治の安定" value={d.stab} /><Stat label="政府の支持率" value={`${d.appr}%`} /><Stat label="民主度の指標" value={n1(d.dem)} sub="−10〜10" />
        <Stat label="軍の影響力" value={d.milInf} /><Stat label="民族・宗教の多様性" value={n1(d.div * 100)} sub="0〜100" /><Stat label="次の選挙" value={d.nextElec || '選挙なし'} />
      </div>
      <Section title="政党と議席の目安">
        {d.parties.length ? <table class="tbl"><thead><tr><th>政党</th><th class="num">支持の目安</th><th>与党</th></tr></thead><tbody>
          {d.parties.map((p, i) => <tr key={i}><td><i class="dot" style={{ background: p.color }} />{p.name}{!p.real && <span class="tag">架空・推定</span>}</td><td class="num">{n1(p.share)}%</td><td>{p.gov ? '与党' : ''}</td></tr>)}
        </tbody></table> : <Empty>政党の情報がありません（政党が認められていない体制など）</Empty>}
      </Section>
      <Section title="歴代の指導者（ゲーム開始以降を含む）">
        <table class="tbl"><thead><tr><th>名前</th><th>役職</th><th>期間</th><th>就任と退任</th></tr></thead><tbody>
          {d.leaders.map((l, i) => <tr key={i}><td>{l.name}{l.real ? <span class="tag">実在</span> : <span class="tag gold">架空</span>}</td><td>{l.title}</td><td class="small">{l.from}〜{l.to || '在任中'}</td><td class="small">{l.how}{l.end ? `／${l.end}` : ''}</td></tr>)}
        </tbody></table>
      </Section>
    </>
  );
}
function Economy({ d }: { d: CountryDetail }) {
  const x = d.ser.d as number[];
  const s = d.ser as unknown as Record<string, number[]>;
  return (
    <>
      <div class="stats">
        <Stat label="GDP" value={usd(d.gdp)} /><Stat label="成長率" value={pct(d.g)} /><Stat label="インフレ率" value={pct(d.infl)} /><Stat label="失業率" value={pct(d.unemp)} />
        <Stat label="政府債務" value={`${d.debt}%`} sub="対GDP" /><Stat label="財政収支" value={pct(-d.deficit)} sub="対GDP" /><Stat label="信用の指標" value={d.rating} sub="0〜100" /><Stat label="貿易の開放度" value={`${d.open}%`} />
        <Stat label="工業力" value={d.ind} /><Stat label="技術力" value={d.tech} /><Stat label="戦争による損害" value={`${Math.round(d.dmg * 100)}%`} /><Stat label="難民（流出・受け入れ）" value={`${people(d.refOut)}・${people(d.refIn)}`} />
      </div>
      {d.crisis && <p class="warn">経済危機の最中です（緊縮財政）。</p>}
      {d.sancOn.length > 0 && <p class="warn">{d.sancOn.length}か国から経済制裁を受けています。</p>}
      <Section title="直近5年の推移（毎月）">
        <LineChart x={x} series={[{ name: '成長率', v: s.g ?? [] }, { name: 'インフレ率', v: s.infl ?? [] }]} fmt={(v) => `${v.toFixed(1)}%`} xfmt={fmtYm} />
        <LineChart x={x} series={[{ name: 'GDP（十億ドル）', v: s.gdp ?? [] }]} fmt={(v) => n0(v)} xfmt={fmtYm} />
      </Section>
    </>
  );
}
function Military({ d }: { d: CountryDetail }) {
  const doms = ['陸', '空', '海'];
  return (
    <>
      <div class="stats">
        <Stat label="総合軍事力" value={pw(d.pw.t)} sub={`陸 ${pw(d.pw.l)}・海 ${pw(d.pw.s)}・空 ${pw(d.pw.a)}`} />
        <Stat label="現役兵力" value={`${n0(d.act)}千人`} sub={`予備 ${n0(d.resv)}千人`} /><Stat label="軍事費" value={usd(d.mbud)} sub={`GDPの ${pct(d.milex)}`} />
        <Stat label="軍事技術" value={d.mtech} /><Stat label="軍需産業" value={d.mind} /><Stat label="即応性・士気" value={`${d.ready}・${d.morale}`} />
        <Stat label="ミサイル・サイバー" value={`${d.missile}・${d.cyber}`} sub={`電子戦 ${d.ew}・衛星 ${d.sat}`} /><Stat label="動員" value={d.mobil > 0 ? `${Math.round(d.mobil * 100)}%` : 'なし'} />
      </div>
      <Section title="装備の数（分類別）">
        {doms.map((dm) => { const cs = d.cats.filter((c) => c.dom === dm); return cs.length ? <div key={dm} class="cats"><h3>{dm}</h3>{cs.map((c) => <span key={c.k} class="catn"><span>{c.name}</span><b>{n0(c.n)}</b></span>)}</div> : null; })}
      </Section>
      <Section title="保有する型式">
        <div class="tablewrap"><table class="tbl"><thead><tr><th>型式</th><th>分類</th><th class="num">世代</th><th class="num">数</th><th>開発</th></tr></thead><tbody>
          {d.inv.map((x) => <tr key={x.id}><td>{x.name}{x.fict && <span class="tag gold">架空の次世代兵器</span>}</td><td>{x.catName}</td><td class="num">{x.gen}</td><td class="num">{n0(x.n)}</td><td class="small">{x.origin}</td></tr>)}
        </tbody></table></div>
      </Section>
      {d.rnd.length > 0 && <Section title="研究開発中（架空の次世代兵器）">{d.rnd.map((p, i) => <div key={i} class="trait"><span>{p.name}（{p.cat}・第{p.gen}世代）</span><Bar v={p.prog} /><b>{p.prog}%</b></div>)}</Section>}
      <p class="src">装備数の初期値は公開資料（IISS『ミリタリー・バランス』等の概数、SIPRI の軍事費）を参考にした推定です。配備場所・作戦などの情報は扱いません。戦闘力は抽象化したゲーム用の数値です。</p>
    </>
  );
}
function Diplomacy({ d }: { d: CountryDetail }) {
  const KIND: Record<string, string> = { defense: '防衛条約', security: '安全保障協力', trade: '貿易協定', nonaggr: '不可侵条約' };
  return (
    <>
      <Section title="加盟する国際組織・同盟">{d.orgs.length ? <div class="chips">{d.orgs.map((o) => <span key={o!.id} class={`chip${o!.defense ? ' blue' : ''}`}>{o!.name}</span>)}</div> : <Empty>加盟している組織はありません</Empty>}</Section>
      <Section title="条約">{d.pacts.length ? <table class="tbl"><tbody>{d.pacts.map((p, i) => <tr key={i}><td><CName id={p.with} /></td><td>{KIND[p.kind]}</td><td class="small">{p.since}年から</td></tr>)}</tbody></table> : <Empty>二国間の条約はありません</Empty>}</Section>
      <div class="two">
        <Section title="関係の良い国">{d.friends.map((r) => <div key={r.id} class="relrow"><CName id={r.id} /><Bar v={r.v + 100} max={200} /><b>{r.v}</b></div>)}</Section>
        <Section title="関係の悪い国">{d.rivals.map((r) => <div key={r.id} class="relrow"><CName id={r.id} /><Bar v={-r.v} max={100} tone="warm" /><b>{r.v}</b></div>)}</Section>
      </div>
      {d.disputes.length > 0 && <Section title="領土問題">{d.disputes.map((x, i) => <p key={i}><CName id={x.with} />：{x.why}（強さ {x.s}）</p>)}</Section>}
      {(d.sancOn.length > 0 || d.sancBy.length > 0) && <Section title="経済制裁">
        {d.sancOn.length > 0 && <p>受けている制裁：<CList ids={d.sancOn.map((s) => s.by)} /></p>}
        {d.sancBy.length > 0 && <p>科している制裁：<CList ids={d.sancBy.map((s) => s.t)} /></p>}
      </Section>}
    </>
  );
}
function Wars({ d }: { d: CountryDetail }) {
  return (
    <>
      <div class="stats"><Stat label="軍の犠牲者（累計）" value={persons(d.cas)} /><Stat label="民間人の犠牲者（累計）" value={persons(d.civCas)} /><Stat label="賠償の負担" value={d.repar > 0 ? `GDPの年 ${d.repar.toFixed(1)}%` : 'なし'} /></div>
      <Section title="関わった戦争">{d.wars.length ? <WarTable rows={d.wars} /> : <Empty>ゲーム開始以降、この国が関わった戦争はありません</Empty>}</Section>
      <Section title="地域（州）">
        <table class="tbl"><thead><tr><th>地域</th><th>状況</th><th>地形</th><th class="num">損害</th></tr></thead><tbody>
          {d.provs.map((p) => <tr key={p.i}><td>{p.label}</td><td>{p.owner !== d.id ? <>占領地（元は<CName id={p.owner} />）</> : p.occ >= 0 ? <>占領されている（<CName id={p.occ} />）</> : '支配下'}</td><td>{p.terr}</td><td class="num">{Math.round(p.dmg * 100)}%</td></tr>)}
        </tbody></table>
      </Section>
    </>
  );
}
function Ai({ d }: { d: CountryDetail }) {
  return (
    <>
      <p class="lead">国家AIは、国の戦略・指導者の性格・経済と軍事の状況・同盟の約束を合わせて毎月判断します。下は直近の判断とその理由です。</p>
      <div class="two">
        <Section title="脅威と見ている国">{d.threats.length ? d.threats.map((t) => <div key={t.id} class="relrow"><CName id={t.id} /><Bar v={t.v * 100} max={150} tone="warm" /><b>{Math.round(t.v * 100)}</b></div>) : <Empty>大きな脅威はありません</Empty>}</Section>
        <Section title="開戦の検討（72を超えると外交危機）">{d.warDesire.length ? d.warDesire.map((t) => <div key={t.id} class="relrow"><CName id={t.id} /><Bar v={Math.max(0, t.v) * 100} max={100} tone={t.v > 0.72 ? 'warm' : ''} /><b>{Math.round(t.v * 100)}</b><span class="small muted">{t.why}</span></div>) : <Empty>対象となる国はありません</Empty>}</Section>
      </div>
      <Section title="判断の記録">{d.reasons.length ? <ul class="newslist">{d.reasons.map((r, i) => <li key={i}><span class="muted">{r.d}</span> <span class="tag">{r.cat}</span> {r.t}</li>)}</ul> : <Empty>まだ判断の記録はありません。時間を進めてください</Empty>}</Section>
    </>
  );
}
function Hist({ d }: { d: CountryDetail }) {
  const y = d.yser as unknown as Record<string, number[]> & { y: number[] };
  if (!y.y?.length) return <Empty>毎年1月1日に記録します。1年以上進めると表示されます</Empty>;
  return (
    <>
      <LineChart x={y.y} series={[{ name: 'GDP（十億ドル）', v: y.gdp ?? [] }]} fmt={n0} />
      <LineChart x={y.y} series={[{ name: '総合軍事力', v: y.pw ?? [] }]} fmt={n0} />
      <LineChart x={y.y} series={[{ name: '安定', v: y.stab ?? [] }, { name: '支持率', v: y.appr ?? [] }, { name: '戦争疲弊', v: y.weary ?? [] }]} yMin={0} />
      <LineChart x={y.y} series={[{ name: '人口（百万人）', v: y.pop ?? [] }]} fmt={n0} />
    </>
  );
}

function ComparePage({ ids }: { ids: number[] }) {
  type CmpRow = { id: number; name: string; flag: string; gdp: number; pc: number; pop: number; g: number; pw: number; milex: number; stab: number; appr: number; regime: string; tech: number; nukes: number; debt: number; weary: number; ser: Record<string, number[]> };
  const rows = useQuery<CmpRow[]>('compare', [ids], 2000);
  const f = frame.value;
  const [k, setK] = useState('gdp');
  if (!rows || !f) return <div class="page"><p class="muted">読み込み中…</p></div>;
  const ITEMS: [string, string, (r: CmpRow) => string][] = [['gdp', 'GDP', (r) => usd(r.gdp)], ['pc', '1人あたりGDP', (r) => `${n0(r.pc)}ドル`], ['pop', '人口', (r) => people(r.pop)], ['g', '成長率', (r) => pct(r.g)], ['pw', '総合軍事力', (r) => pw(r.pw)], ['milex', '軍事費比', (r) => pct(r.milex)], ['stab', '安定', (r) => String(r.stab)], ['appr', '支持率', (r) => `${r.appr}%`], ['tech', '技術力', (r) => String(r.tech)], ['nukes', '核弾頭', (r) => n0(r.nukes)], ['debt', '債務', (r) => `${r.debt}%`], ['regime', '体制', (r) => r.regime]];
  const SK: [string, string][] = [['gdp', 'GDP'], ['pw', '軍事力'], ['pop', '人口'], ['stab', '安定'], ['g', '成長率']];
  return (
    <div class="page">
      <h1>国の比較</h1>
      <div class="tablewrap"><table class="tbl"><thead><tr><th />{rows.map((r) => <th key={r.id}><CName id={r.id} /></th>)}</tr></thead><tbody>
        {ITEMS.map(([key, n, fn]) => <tr key={key}><td>{n}</td>{rows.map((r) => <td key={r.id} class="num">{fn(r)}</td>)}</tr>)}
      </tbody></table></div>
      <Section title="毎年の推移" aside={<Tabs tabs={SK} cur={k} set={setK} />}>
        <LineChart x={(f && rows[0] ? (rows[0].ser.gdp ?? []).map((_, i) => 2028 + i) : [])} series={rows.map((r, i) => ({ name: r.name, v: r.ser[k] ?? [], color: PAL[i] }))} fmt={n0} />
      </Section>
    </div>
  );
}
