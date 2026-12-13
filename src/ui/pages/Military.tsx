// 軍事力の順位、兵器図鑑、武器の取引
import { useState } from 'preact/hooks';
import { useQuery } from '../useQuery';
import { CName, Section, Tabs, Empty, Bar } from '../components/ui';
import { pw, n0, pct, usd } from '../fmt';
import { CATS } from '../../engine/static';

type MR = { id: number; pw: number; l: number; s: number; a: number; act: number; milex: number; bud: number; mtech: number; nukes: number; mind: number };
type WL = { id: string; name: string; ja: string; cat: string; catName: string; dom: string; origin: string; gen: number; year: number; q: number; cost: number; fict: boolean; by: string; power: number; n: number; users: { id: number; n: number }[]; generic: boolean };

export function MilitaryPage() {
  const [tab, setTab] = useState('rank');
  return (
    <div class="page">
      <h1>軍事・兵器</h1>
      <Tabs tabs={[['rank', '軍事力の順位'], ['weapons', '兵器図鑑'], ['trade', '武器の取引']]} cur={tab} set={setTab} />
      {tab === 'rank' ? <Rank /> : tab === 'weapons' ? <Weapons /> : <Trade />}
      <p class="src">兵器の性能は分類・世代・品質から作った抽象的な戦闘値で、実在の兵器の正確な性能ではありません。配備場所・作戦・弱点などの情報は扱いません。ゲーム中に開発される次世代兵器は架空です。</p>
    </div>
  );
}
function Rank() {
  const rows = useQuery<MR[]>('milrank', [], 2000);
  if (!rows) return <p class="muted">読み込み中…</p>;
  const max = rows[0]?.pw ?? 1;
  return (
    <div class="tablewrap"><table class="tbl">
      <thead><tr><th class="num">順位</th><th>国</th><th>総合軍事力</th><th class="num">陸</th><th class="num">海</th><th class="num">空</th><th class="num">兵力（千人）</th><th class="num">軍事費</th><th class="num">対GDP</th><th class="num">技術</th><th class="num">核</th></tr></thead>
      <tbody>{rows.map((r, i) => <tr key={r.id}><td class="num">{i + 1}</td><td><CName id={r.id} /></td><td><div class="barcell"><Bar v={r.pw} max={max} /><b>{pw(r.pw)}</b></div></td><td class="num">{pw(r.l)}</td><td class="num">{pw(r.s)}</td><td class="num">{pw(r.a)}</td><td class="num">{n0(r.act)}</td><td class="num">{usd(r.bud)}</td><td class="num">{pct(r.milex)}</td><td class="num">{r.mtech}</td><td class="num">{r.nukes ? n0(r.nukes) : ''}</td></tr>)}</tbody>
    </table></div>
  );
}
function Weapons() {
  const list = useQuery<WL[]>('weapons', [], 5000);
  const [cat, setCat] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState('');
  if (!list) return <p class="muted">読み込み中…</p>;
  const rows = list.filter((x) => (!cat || x.cat === cat) && (!q || x.ja.includes(q) || x.name.toLowerCase().includes(q.toLowerCase()))).sort((a, b) => b.n - a.n);
  return (
    <>
      <div class="filters">
        <input type="search" placeholder="名前で絞り込み" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} aria-label="兵器名で絞り込み" />
        <select value={cat} onChange={(e) => setCat((e.target as HTMLSelectElement).value)} aria-label="分類">
          <option value="">すべての分類</option>
          {Object.entries(CATS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}
        </select>
        <span class="muted">{rows.length}型式</span>
      </div>
      <div class="wcards">
        {rows.map((x) => (
          <div key={x.id} class={`wcard${open === x.id ? ' open' : ''}`}>
            <button class="wcard-h" onClick={() => setOpen(open === x.id ? '' : x.id)} aria-expanded={open === x.id}>
              <span class="wcat">{x.catName}</span>
              <strong>{x.ja || x.name}</strong>
              {x.fict && <span class="tag gold">架空</span>}{x.generic && <span class="tag">汎用の分類</span>}
              <span class="muted small">{x.name !== x.ja && !x.generic ? x.name : ''}</span>
              <span class="wn">{x.n ? `${n0(x.n)}` : '保有なし'}</span>
            </button>
            {open === x.id && (
              <div class="wcard-b">
                <dl class="kv">
                  <dt>領域・分類</dt><dd>{x.dom}・{x.catName}</dd><dt>世代</dt><dd>第{x.gen}世代</dd><dt>登場</dt><dd>{x.year}年{x.fict ? `（ゲーム内で${x.by}が開発）` : ''}</dd>
                  <dt>開発国</dt><dd>{x.origin || '—'}</dd><dt>戦闘値（抽象）</dt><dd>{x.power}</dd><dt>1単位の価格の目安</dt><dd>{x.cost >= 1000 ? `${(x.cost / 1000).toFixed(1)}十億ドル` : `${n0(x.cost)}百万ドル`}</dd>
                </dl>
                {x.users.length > 0 ? <div class="users">{x.users.map((u) => <span key={u.id} class="catn"><CName id={u.id} /><b>{n0(u.n)}</b></span>)}</div> : <Empty>現在保有している国はありません</Empty>}
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
function Trade() {
  const rows = useQuery<{ d: string; from: number; to: number; name: string; n: number; v: number }[]>('arms', [], 3000);
  if (!rows) return <p class="muted">読み込み中…</p>;
  return rows.length ? (
    <div class="tablewrap"><table class="tbl"><thead><tr><th>日付</th><th>輸出国</th><th>輸入国</th><th>型式</th><th class="num">数</th><th class="num">金額（十億ドル）</th></tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}><td class="small">{r.d}</td><td><CName id={r.from} /></td><td><CName id={r.to} /></td><td>{r.name}</td><td class="num">{r.n < 1 ? '1未満' : n0(r.n)}</td><td class="num">{r.v.toFixed(1)}</td></tr>)}</tbody></table></div>
  ) : <Empty>まだ武器の取引の記録はありません</Empty>;
}
