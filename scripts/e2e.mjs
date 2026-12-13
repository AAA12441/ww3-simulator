// ブラウザの総合テスト（Playwright）。PC と iPhone 相当の画面で、起動・進行・全画面・保存と読み込みを確かめる。
// 使い方：npm run build && npx vite preview --port 4173 & node scripts/e2e.mjs http://localhost:4173/
import { chromium, devices } from 'playwright';

const URL = process.argv[2] ?? 'http://localhost:4173/';
const PAGES = ['map', 'unify', 'countries', 'c/0', 'c/0/military', 'c/0/ai', 'wars', 'military', 'diplomacy', 'economy', 'news', 'history', 'settings'];
const fail = [];
const b = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
for (const [name, opt] of [['PC', { viewport: { width: 1366, height: 820 } }], ['iPhone', devices['iPhone 13']]]) {
  const ctx = await b.newContext(opt);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => fail.push(`${name}: ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)/.test(m.text())) fail.push(`${name} console: ${m.text()}`); });
  await p.goto(URL);
  await p.waitForSelector('.td-main', { timeout: 30000 });
  const d0 = await p.textContent('.td-main');
  await p.click('button[aria-label="100倍速"]');
  await p.waitForTimeout(5000);
  await p.click('button[aria-label="一時停止"]');
  const d1 = await p.textContent('.td-main');
  if (d0 === d1) fail.push(`${name}: 時間が進まない（${d0}）`);
  for (const r of PAGES) {
    await p.goto(URL + '#/' + r);
    await p.waitForTimeout(700);
    const h = await p.evaluate(() => document.querySelector('.content')?.textContent?.length ?? 0);
    if (h < 20) fail.push(`${name}: ${r} の画面が空`);
    const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (over > 2) fail.push(`${name}: ${r} が横にはみ出す（${over}px）`);
  }
  // 地図の表示モードをすべて切り替える
  await p.goto(URL + '#/map'); await p.waitForTimeout(500);
  const modes = await p.$$('.modes button');
  for (const m of modes) { await m.click(); await p.waitForTimeout(120); }
  // 保存と読み込み
  await p.goto(URL + '#/settings'); await p.waitForTimeout(500);
  const dateBefore = await p.textContent('.td-main');
  await p.click('text=枠1 >> xpath=.. >> button:has-text("保存")');
  await p.waitForTimeout(1500);
  await p.click('button[aria-label="10倍速"]'); await p.waitForTimeout(2500); await p.click('button[aria-label="一時停止"]');
  await p.click('text=枠1 >> xpath=.. >> button:has-text("読み込む")');
  await p.waitForTimeout(1500);
  const dateAfter = await p.textContent('.td-main');
  if (dateBefore !== dateAfter) fail.push(`${name}: 読み込み後の日付が違う（${dateBefore} → ${dateAfter}）`);
  console.log(`${name}: ${d0} → ${d1}、保存 ${dateBefore} → 読込 ${dateAfter}`);
  await ctx.close();
}
await b.close();
if (fail.length) { console.error('失敗:\n' + fail.join('\n')); process.exit(1); }
console.log('ブラウザの総合テスト：すべて成功');
