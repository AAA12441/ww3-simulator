// 画面の骨組み：上部の時間操作、PCのサイドバー／スマートフォンの下部タブ、画面の切り替え、ポップアップ
import { useEffect, useState } from 'preact/hooks';
import { attachAnchor } from './anchor';
import { frame, speed, setSpeed, runUntil, route, go, popups, toast, ready, untilDay, perf, settings, markScroll, setTouching } from './store';
import { TensionMeter, SEV_NAME } from './components/ui';
import { MapPage } from './pages/MapPage';
import { CountriesPage, CountryPage } from './pages/Countries';
import { WarsPage, WarPage } from './pages/Wars';
import { MilitaryPage } from './pages/Military';
import { DiplomacyPage } from './pages/Diplomacy';
import { EconomyPage } from './pages/Economy';
import { NewsPage } from './pages/News';
import { HistoryPage } from './pages/History';
import { SettingsPage } from './pages/Settings';
import { UnifyPage, UniLadder } from './pages/Unify';
import { dayOf } from '../engine/calendar';

export const NAV: { p: string; name: string; ic: string }[] = [
  { p: '/map', name: '世界地図', ic: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14' },
  { p: '/unify', name: '世界統一', ic: 'M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18' },
  { p: '/countries', name: '国家一覧', ic: 'M5 3v18M5 4h11l-2 4 2 4H5' },
  { p: '/wars', name: '戦争', ic: 'M4 20L20 4M14 4h6v6M4 4l6 6M20 20l-6-6' },
  { p: '/military', name: '軍事・兵器', ic: 'M12 3l8 4v5c0 5-4 8-8 9-4-1-8-4-8-9V7z' },
  { p: '/diplomacy', name: '外交・同盟', ic: 'M7 11a3 3 0 100-6 3 3 0 000 6zM17 11a3 3 0 100-6 3 3 0 000 6zM2 20c0-3 2-5 5-5s5 2 5 5M12 20c0-3 2-5 5-5s5 2 5 5' },
  { p: '/economy', name: '世界経済', ic: 'M4 20V10M10 20V4M16 20v-7M22 20H2' },
  { p: '/news', name: 'ニュース', ic: 'M4 5h13v14H6a2 2 0 01-2-2zM17 8h3v9a2 2 0 01-2 2M7 9h7M7 13h7' },
  { p: '/history', name: '歴史・統計', ic: 'M12 7v5l3 2M12 21a9 9 0 100-18 9 9 0 000 18z' },
  { p: '/settings', name: '設定', ic: 'M12 15a3 3 0 100-6 3 3 0 000 6zM4 12h2M18 12h2M12 4v2M12 18v2M6.3 6.3l1.4 1.4M16.3 16.3l1.4 1.4M6.3 17.7l1.4-1.4M16.3 7.7l1.4-1.4' },
];
const Ic = ({ d }: { d: string }) => <svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
const SPEEDS = [1, 5, 10, 50, 100];
const STAGE_MARKS = [0.2, 0.35, 0.5, 0.75].map((at) => ({ n: '', at }));

function TopBar() {
  const f = frame.value;
  const [open, setOpen] = useState(false);
  const [y, setY] = useState(0);
  const [m, setM] = useState(1);
  useEffect(() => { if (f && !y) setY(f.year + 1); }, [f?.year]);
  if (!f) return <header class="top" />;
  const sp = speed.value;
  const go2 = (days: number) => { runUntil(f.day + days); setOpen(false); };
  return (
    <header class="top">
      <div class="top-date">
        <div class="td-main">{f.date}</div>
        <div class="td-sub">{f.name}・シード {f.seed}{untilDay.value >= 0 ? '・指定日まで進行中' : ''}</div>
      </div>
      <div class="top-speed" role="group" aria-label="進行の速さ">
        <button class={sp === 0 ? 'on' : ''} onClick={() => setSpeed(0)} aria-label="一時停止">
          <svg viewBox="0 0 24 24" class="ic"><path d="M8 5v14M16 5v14" /></svg>
        </button>
        {SPEEDS.map((s) => <button key={s} class={sp === s ? 'on' : ''} onClick={() => setSpeed(s)} aria-label={`${s}倍速`}>{s}<small>×</small></button>)}
        <button class={`until${open ? ' on' : ''}`} onClick={() => setOpen(!open)} aria-expanded={open}>日付まで</button>
        {open && (
          <div class="pop" role="dialog" aria-label="指定日まで進める">
            <div class="pop-row">
              <button onClick={() => go2(30)}>1か月</button><button onClick={() => go2(365)}>1年</button><button onClick={() => go2(3652)}>10年</button><button onClick={() => go2(36524)}>100年</button>
            </div>
            <div class="pop-row">
              <input type="number" value={y} min={f.year} max={f.year + 300} onInput={(e) => setY(Number((e.target as HTMLInputElement).value))} aria-label="年" />年
              <input type="number" value={m} min={1} max={12} onInput={(e) => setM(Number((e.target as HTMLInputElement).value))} aria-label="月" />月
              <button class="primary" onClick={() => { const d = dayOf(y, m, 1); if (d > f.day) { runUntil(d); setOpen(false); } }}>まで進める</button>
            </div>
            <p class="hint">重要な出来事で止める設定は「設定」で変えられます。</p>
          </div>
        )}
      </div>
      <TensionMeter v={f.g.tension} label={f.g.tLabel} />
      <a class={`top-uni${f.uni.done >= 0 ? ' done' : ''}`} href="#/unify" title={`世界統一の進み具合：${f.uni.stageName}（最大の国家 ${f.uni.leadName} が世界の人口の${Math.round(f.uni.share * 100)}%）`}>
        <span class="tu-l">統一</span><b>{Math.round(f.uni.share * 100)}%</b><UniLadder share={f.uni.share} stages={STAGE_MARKS} compact />
      </a>
      <div class="top-wars" title="進行中の戦争・紛争">
        <a href="#/wars" class={f.wars ? 'hot' : ''}>戦争 {f.wars}</a>
        {f.worldWar && <span class="ww">世界大戦</span>}
      </div>
      {perf.value > 0 && sp >= 50 && <div class="top-perf" title="1日の計算にかかる時間">{perf.value.toFixed(1)}ms/日</div>}
    </header>
  );
}

function Nav() {
  const r = route.value;
  return (
    <nav class="side" aria-label="画面">
      <div class="brand"><span class="brand-mark" />WW3 Simulator</div>
      {NAV.map((n) => <a key={n.p} href={`#${n.p}`} class={r.startsWith(n.p) || (n.p === '/countries' && r.startsWith('/c/')) || (n.p === '/wars' && r.startsWith('/w/')) ? 'on' : ''}><Ic d={n.ic} />{n.name}</a>)}
      <p class="side-note">観戦専用のシミュレーション。ゲーム開始後の出来事はすべて架空です。</p>
    </nav>
  );
}
function BottomTabs() {
  const r = route.value;
  const [more, setMore] = useState(false);
  const main = [NAV[0], NAV[1], NAV[3], NAV[7]]; // 地図・統一・戦争・ニュース
  return (
    <>
      <nav class="btabs" aria-label="画面">
        {main.map((n) => <a key={n.p} href={`#${n.p}`} class={r.startsWith(n.p) ? 'on' : ''} onClick={() => setMore(false)}><Ic d={n.ic} /><span>{n.name}</span></a>)}
        <button class={more ? 'on' : ''} onClick={() => setMore(!more)} aria-expanded={more}><Ic d="M4 7h16M4 12h16M4 17h16" /><span>メニュー</span></button>
      </nav>
      {more && (
        <div class="sheet-bg" onClick={() => setMore(false)}>
          <div class="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="メニュー">
            {NAV.map((n) => <a key={n.p} href={`#${n.p}`} onClick={() => setMore(false)}><Ic d={n.ic} />{n.name}</a>)}
          </div>
        </div>
      )}
    </>
  );
}

function Popups() {
  const list = popups.value;
  if (!list.length || !settings.value.popupsOn) return null;
  const n = list[0];
  return (
    <div class="popup" role="alert">
      <div class="popup-h"><span class={`sev s${n.s}`}>{SEV_NAME[n.s]}</span><span class="popup-d">{n.ds}</span><span class="popup-c">{n.c}</span></div>
      <p>{n.t}</p>
      <div class="popup-f">
        {n.w >= 0 && <a href={`#/w/${n.w}`} onClick={() => (popups.value = popups.value.slice(1))}>戦争の詳細</a>}
        {list.length > 1 && <span class="muted">ほか{list.length - 1}件</span>}
        <button onClick={() => (popups.value = popups.value.slice(1))}>閉じる</button>
        {list.length > 1 && <button onClick={() => (popups.value = [])}>すべて閉じる</button>}
        {speed.value === 0 && <button class="primary" onClick={() => { popups.value = []; setSpeed(5); }}>再開</button>}
      </div>
    </div>
  );
}
function Toast() {
  const t = toast.value;
  useEffect(() => { if (!t) return; const h = setTimeout(() => (toast.value = ''), 4000); return () => clearTimeout(h); }, [t]);
  return t ? <div class="toast" role="status">{t}</div> : null;
}

function Page() {
  const r = route.value;
  const [, a, b] = r.split('/');
  switch (a) {
    case 'map': return <MapPage />;
    case 'countries': return <CountriesPage />;
    case 'c': return <CountryPage id={Number(b)} tab={r.split('/')[3] ?? 'summary'} />;
    case 'wars': return <WarsPage />;
    case 'w': return <WarPage id={Number(b)} />;
    case 'military': return <MilitaryPage />;
    case 'diplomacy': return <DiplomacyPage />;
    case 'economy': return <EconomyPage />;
    case 'news': return <NewsPage />;
    case 'history': return <HistoryPage />;
    case 'unify': return <UnifyPage />;
    case 'settings': return <SettingsPage />;
  }
  go('/map');
  return null;
}

export function App() {
  if (!ready.value) return <div class="boot"><div class="boot-in"><div class="brand big"><span class="brand-mark" />WW3 Simulator</div><p>世界を準備しています…</p></div></div>;
  const r = route.value;
  return (
    <div class={`app${r === '/map' ? ' is-map' : ''}`}>
      <Nav />
      <div class="main">
        <TopBar />
        {frame.value && frame.value.uni.done >= 0 && <a class="uni-banner" href="#/unify"><b>世界統一</b>{frame.value.uni.doneS}、{frame.value.uni.leadName}が世界で唯一の国家になりました（ゲーム内の架空の出来事）</a>}
        <main class="content" id="content" ref={(e) => { if (e && !(e as any).__anc) { (e as any).__anc = 1; attachAnchor(e); } }} onScroll={markScroll} onTouchStart={() => setTouching(true)} onTouchEnd={() => setTouching(false)} onTouchCancel={() => setTouching(false)} onWheel={markScroll}><Page /></main>
      </div>
      <BottomTabs />
      <Popups />
      <Toast />
    </div>
  );
}
