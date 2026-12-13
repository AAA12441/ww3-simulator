// Worker への問い合わせ。表示している間は一定の間隔で取り直す（ゲーム内の日付が変わったときだけ）
import { useEffect, useState, useRef } from 'preact/hooks';
import { query, frame, scrolling } from './store';
import type { QueryKind } from '../worker/protocol';

export function useQuery<T>(kind: QueryKind, args: unknown[], everyMs = 1000): T | null {
  const [data, setData] = useState<T | null>(null);
  const key = JSON.stringify(args);
  const lastDay = useRef(-1); const lastT = useRef(0); const busy = useRef(false);
  const day = frame.value?.day ?? 0;
  const run = () => { busy.current = true; query<T>(kind, ...args).then((d) => { setData(d); busy.current = false; }); lastDay.current = day; lastT.current = Date.now(); };
  useEffect(() => { setData(null); run(); }, [kind, key]);
  const sc = scrolling.value; // スクロール中は取り直さない（止まったら追いつく）
  useEffect(() => { if (!sc && day !== lastDay.current && !busy.current && Date.now() - lastT.current > everyMs) run(); }, [day, sc]);
  return data;
}
