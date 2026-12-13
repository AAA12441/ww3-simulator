// ニュース：重要度・分類で絞り込み
import { useState } from 'preact/hooks';
import { useQuery } from '../useQuery';
import { Empty, SEV_NAME } from '../components/ui';
import type { News } from '../../engine/types';

const CATS = ['', '戦争', '外交', '政治', '経済', '軍事', '核'];
export function NewsPage() {
  const [sev, setSev] = useState(2);
  const [cat, setCat] = useState('');
  const list = useQuery<(News & { ds: string })[]>('news', [sev, cat, 400], 1000);
  return (
    <div class="page">
      <h1>ニュース</h1>
      <div class="filters">
        <div class="seg" role="radiogroup" aria-label="重要度">
          {[1, 2, 3, 4, 5].map((s) => <button key={s} role="radio" aria-checked={sev === s} class={sev === s ? 'on' : ''} onClick={() => setSev(s)}>{SEV_NAME[s]}{s < 5 ? '以上' : ''}</button>)}
        </div>
        <select value={cat} onChange={(e) => setCat((e.target as HTMLSelectElement).value)} aria-label="分類">{CATS.map((c) => <option key={c} value={c}>{c || 'すべての分類'}</option>)}</select>
      </div>
      {!list ? <p class="muted">読み込み中…</p> : list.length ? (
        <ul class="newsfeed">
          {list.map((n) => (
            <li key={`${n.d}:${n.t}`} class={`s${n.s}`}>
              <div class="nf-h"><span class={`sev s${n.s}`}>{SEV_NAME[n.s]}</span><span class="muted">{n.ds}</span><span class="tag">{n.c}</span></div>
              <p>{n.t}{n.w >= 0 && <> <a href={`#/w/${n.w}`}>戦争の詳細</a></>}</p>
            </li>
          ))}
        </ul>
      ) : <Empty>条件に合うニュースはまだありません。時間を進めてください</Empty>}
      <p class="src">ゲーム開始（2027年1月1日）以降のニュースはすべてシミュレーションによる架空の出来事です。</p>
    </div>
  );
}
