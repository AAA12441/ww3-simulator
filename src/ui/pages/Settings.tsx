// 設定：新しい世界、セーブとロード、書き出し・読み込み、表示と進行の設定、遊び方、データの出典とライセンス
import { useState, useEffect } from 'preact/hooks';
import { frame, settings, setSettings, newGame, randomSeed, saveTo, loadFrom, listSaves, exportSave, importBytes, toast, setSpeed, go } from '../store';
import { delSave } from '../idb';
import { Section } from '../components/ui';

const SLOTS = ['1', '2', '3', '4', '5'];
type Meta = Awaited<ReturnType<typeof listSaves>>[number];

export function SettingsPage() {
  const f = frame.value;
  const [seed, setSeed] = useState(String(f?.seed ?? 2027));
  const [name, setName] = useState('');
  const [saves, setSaves] = useState<Meta[]>([]);
  const [busy, setBusy] = useState('');
  const refresh = () => listSaves().then(setSaves).catch(() => setSaves([]));
  useEffect(() => { refresh(); }, []);
  const s = settings.value;
  const by = (slot: string) => saves.find((x) => x.slot === slot);
  const doSave = async (slot: string) => { setBusy(slot); try { await saveTo(slot); toast.value = `枠${slot}に保存しました`; } catch (e) { toast.value = `保存できませんでした：${(e as Error).message}`; } setBusy(''); refresh(); };
  const doLoad = async (slot: string) => { try { setSpeed(0); await loadFrom(slot); toast.value = '読み込みました'; go('/map'); } catch (e) { toast.value = (e as Error).message; } };
  const doExport = async () => {
    const b = await exportSave(); const a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = `ww3sim_${f?.seed}_${f?.day}.ww3`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const doImport = (e: Event) => {
    const file = (e.target as HTMLInputElement).files?.[0]; if (!file) return;
    file.arrayBuffer().then((buf) => { setSpeed(0); importBytes(new Uint8Array(buf)); toast.value = 'ファイルを読み込みました'; go('/map'); });
  };
  return (
    <div class="page settings">
      <h1>設定</h1>
      <Section title="新しい世界を始める">
        <p class="muted">同じシード（乱数の種）なら、同じ歴史が再現されます。違うシードでは別の世界線になります。</p>
        <div class="filters">
          <label>シード <input type="number" value={seed} onInput={(e) => setSeed((e.target as HTMLInputElement).value)} /></label>
          <button onClick={() => setSeed(String(randomSeed()))}>ランダム</button>
          <label>名前 <input type="text" value={name} placeholder={`世界線 #${seed}`} onInput={(e) => setName((e.target as HTMLInputElement).value)} /></label>
          <button class="primary" onClick={() => { if (confirm('今の世界を終えて新しい世界を始めます。保存していない進行は失われます。よろしいですか？')) { newGame(Number(seed) >>> 0, name || undefined); go('/map'); } }}>新しい世界を始める</button>
        </div>
      </Section>
      <Section title="セーブとロード（この端末のブラウザに保存）">
        <table class="tbl"><tbody>
          {['auto', ...SLOTS].map((slot) => { const m = by(slot); return (
            <tr key={slot}>
              <td>{slot === 'auto' ? '自動保存' : `枠${slot}`}</td>
              <td class="small">{m ? <>{m.name}・{m.date}<div class="muted">{new Date(m.savedAt).toLocaleString('ja-JP')}・{(m.size / 1e6).toFixed(2)}MB</div></> : <span class="muted">空き</span>}</td>
              <td class="act">
                {slot !== 'auto' && <button disabled={busy === slot} onClick={() => doSave(slot)}>{busy === slot ? '保存中…' : '保存'}</button>}
                {m && <button onClick={() => doLoad(slot)}>読み込む</button>}
                {m && slot !== 'auto' && <button class="link" onClick={() => { if (confirm(`枠${slot}のセーブを削除しますか？`)) delSave(slot).then(refresh); }}>削除</button>}
              </td>
            </tr>
          ); })}
        </tbody></table>
        <div class="filters">
          <button onClick={doExport}>ファイルに書き出す</button>
          <label class="btn">ファイルから読み込む<input type="file" accept=".ww3,application/gzip" onChange={doImport} hidden /></label>
        </div>
        <p class="muted small">セーブは圧縮して保存します。書き出したファイルは別の端末でも読み込めます。</p>
      </Section>
      <Section title="進行と表示">
        <label class="check"><input type="checkbox" checked={s.stopOnMajor} onChange={() => setSettings({ stopOnMajor: !s.stopOnMajor })} />重大な出来事（世界大戦・核の使用・大国の開戦など）で自動的に一時停止する</label>
        <label class="check"><input type="checkbox" checked={s.popupsOn} onChange={() => setSettings({ popupsOn: !s.popupsOn })} />重要な出来事をポップアップで知らせる</label>
        <label class="check">ポップアップの対象：
          <select value={s.popupMin} onChange={(e) => setSettings({ popupMin: Number((e.target as HTMLSelectElement).value) })}><option value={5}>最重要だけ</option><option value={4}>重大以上</option></select>
        </label>
        <label class="check"><input type="checkbox" checked={s.autosave} onChange={() => setSettings({ autosave: !s.autosave })} />自動保存（進行中は2分ごと、画面を閉じるとき）</label>
        <label class="check"><input type="checkbox" checked={s.labels} onChange={() => setSettings({ labels: !s.labels })} />地図に国名を表示する</label>
      </Section>
      <Section title="遊び方">
        <ol class="howto">
          <li>このゲームは観戦専用です。プレイヤーは国を操作しません。各国のAIが外交・軍事・経済・政治を自分で判断します。</li>
          <li>上部の速さのボタン（1〜100倍）で時間を進めます。1倍は1秒に1日です。「日付まで」で指定した日まで一気に進められます。</li>
          <li>世界地図の上のボタンで表示を切り替えます（領土・戦争・同盟・外交・軍事力・GDP・人口・資源・政治体制・緊張・成長率・戦争被害）。国を押すと要約、詳細では「判断の理由」でAIの考えが見られます。</li>
          <li>重要な出来事はポップアップで知らせます。選択を求めることはありません。</li>
          <li>セーブして別のシードで始めると、「歴史・統計」の「世界線の比較」で歴史の分かれ方を比べられます。</li>
        </ol>
      </Section>
      <Section title="データの出典とライセンス">
        <ul class="sources">
          <li>国・経済の初期値：世界銀行 世界開発指標（CC BY 4.0）、IMF などの公開統計を Meridian（同じ作者のゲーム）で整理したもの。基準年2023。推定値には品質の印を付けています。</li>
          <li>政治制度・政党・指導者：2026年12月時点の公開情報の概要（Meridian から流用）。実在の人物には能力・性格を付けず、ゲーム内で死亡させません。選挙などで交代した後の人物は架空です。</li>
          <li>軍事：兵力・装備数は IISS『ミリタリー・バランス』等の公開資料の概数、軍事費は SIPRI 軍事支出データベース、核弾頭数は FAS（米国科学者連盟）の推計。いずれも概数で、ゲーム用に抽象化しています。</li>
          <li>地図：Natural Earth（パブリックドメイン）を world-atlas（ISC ライセンス）経由で使用。国境は表示上の目安で、領土に関する立場を示すものではありません。</li>
          <li>ゲーム開始（2027年1月1日）以降の出来事・ニュース・指導者・同盟・兵器の開発はすべて架空です。核兵器は人道的・経済的な破局として抽象的に扱い、具体的な使用方法などは扱いません。</li>
        </ul>
        <p class="muted small">ソースコードと詳しい仕様：<a href="https://github.com/AAA12441/ww3-simulator" target="_blank" rel="noopener">GitHub</a></p>
      </Section>
    </div>
  );
}
