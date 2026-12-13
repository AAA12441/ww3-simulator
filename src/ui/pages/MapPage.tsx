// 世界地図の画面：表示モード、国の検索、選んだ国の要約、最新のニュース
import { useState } from 'preact/hooks';
import { WorldMap, focusMap } from '../map/WorldMap';
import { MODES } from '../map/colors';
import { frame, selected, select, go, newsLog } from '../store';
import { Flag, SEV_NAME } from '../components/ui';
import { REGIME_NAME, type Regime } from '../../engine/types';
import { usd, people, pw, pct } from '../fmt';

export function CountrySearch({ onPick, placeholder = '国を検索' }: { onPick: (id: number) => void; placeholder?: string }) {
  const [q, setQ] = useState('');
  const cs = frame.value?.countries ?? [];
  const hits = q.trim() ? cs.filter((c) => c.alive && (c.name.includes(q.trim()) || c.iso.toLowerCase() === q.trim().toLowerCase())).slice(0, 8) : [];
  return (
    <div class="search">
      <input type="search" value={q} placeholder={placeholder} aria-label={placeholder} onInput={(e) => setQ((e.target as HTMLInputElement).value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && hits[0]) { onPick(hits[0].id); setQ(''); } }} />
      {hits.length > 0 && (
        <ul class="search-hits" role="listbox">
          {hits.map((c) => <li key={c.id}><button onClick={() => { onPick(c.id); setQ(''); }}><Flag c={c} size={15} />{c.name}</button></li>)}
        </ul>
      )}
    </div>
  );
}

export function MapPage() {
  const [mode, setMode] = useState(localStorage.getItem('ww3sim:mode') || 'territory');
  const f = frame.value; if (!f) return null;
  const sel = selected.value;
  const c = sel >= 0 ? f.countries[sel] : null;
  const setM = (k: string) => { setMode(k); localStorage.setItem('ww3sim:mode', k); };
  const pick = (id: number) => { select(id); };
  const wars = f.activeWars.filter((x) => c && (x.a.includes(c.id) || x.b.includes(c.id)));
  const latest = newsLog.value.filter((n) => n.s >= 3).slice(-6).reverse();
  return (
    <div class="mappage">
      <div class="map-tools">
        <div class="modes" role="radiogroup" aria-label="地図の表示">
          {MODES.map((m) => <button key={m.k} role="radio" aria-checked={mode === m.k} class={mode === m.k ? 'on' : ''} onClick={() => setM(m.k)}>{m.name}</button>)}
        </div>
        <CountrySearch onPick={(id) => { pick(id); focusMap(id); }} />
      </div>
      <div class="map-legend">{MODES.find((m) => m.k === mode)?.legend}{mode === 'diplomacy' && sel < 0 ? '（地図で国を選んでください）' : ''}</div>
      <WorldMap mode={mode} onPick={pick} />
      {c ? (
        <aside class="map-panel" aria-label={`${c.name}の要約`}>
          <div class="mp-h">
            <Flag c={c} size={26} />
            <div><h2>{c.name}</h2><div class="muted">{c.leader ? `指導者：${c.leader}` : ''}</div></div>
            <button class="x" aria-label="閉じる" onClick={() => select(-1)}>×</button>
          </div>
          {!c.alive ? <p class="muted">この国は消滅しました。</p> : (
            <>
              <dl class="kv">
                <dt>政治体制</dt><dd>{REGIME_NAME[c.regime as Regime]}</dd>
                <dt>国家戦略</dt><dd>{c.strat}</dd>
                {c.doc && <><dt>統一の道筋</dt><dd>{c.doc}{c.fed > 0 ? `（${c.fed}か国を統合）` : ''}</dd></>}
                <dt>GDP</dt><dd>{usd(c.gdp)}（{pct(c.g)}）</dd>
                <dt>人口</dt><dd>{people(c.pop)}</dd>
                <dt>軍事力</dt><dd>{pw(c.pw)}{c.nukes > 0 ? `・核 ${c.nukes}` : ''}</dd>
                <dt>安定・支持</dt><dd>{c.stab}・{c.appr}%</dd>
                {c.weary > 0 && <><dt>戦争疲弊</dt><dd>{c.weary}</dd></>}
                {c.occ > 0 && <><dt>占領された国土</dt><dd>{Math.round(c.occ * 100)}%</dd></>}
              </dl>
              {wars.length > 0 && <div class="mp-wars">{wars.map((x) => <a key={x.id} href={`#/w/${x.id}`} class="chip red">{x.name}</a>)}</div>}
            </>
          )}
          <div class="mp-f"><button class="primary" onClick={() => go(`/c/${c.id}`)}>国の詳細</button><button onClick={() => { setM('diplomacy'); }}>この国との関係を表示</button></div>
        </aside>
      ) : (
        <aside class="map-feed" aria-label="最近の重要な出来事">
          <h2>最近の重要な出来事</h2>
          {latest.length ? latest.map((n, i) => <p key={i}><span class={`sev s${n.s}`}>{SEV_NAME[n.s]}</span><span class="muted">{n.ds}</span> {n.t}</p>) : <p class="muted">時間を進めると、ここに出来事が表示されます。上の速さのボタンで進めてください。</p>}
          {f.activeWars.length > 0 && <><h2>進行中の戦争</h2>{f.activeWars.slice(0, 6).map((x) => <p key={x.id}><a href={`#/w/${x.id}`}>{x.name}</a> <span class="muted">{x.talks}</span></p>)}</>}
          <p class="muted small">地図の国を押すと要約が出ます。</p>
        </aside>
      )}
    </div>
  );
}
