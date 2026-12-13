// 地図の描画の重さ（iPhone 相当の画面・CPU を4倍遅くして測る）：node scripts/dev/mapperf.mjs http://localhost:4173/
import { chromium, devices } from 'playwright';
const URL = process.argv[2] ?? 'http://localhost:4173/';
const b = await chromium.launch();
const ctx = await b.newContext(devices['iPhone 13']);
const p = await ctx.newPage();
const cdp = await ctx.newCDPSession(p);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
const t0 = Date.now();
await p.goto(URL + '#/map');
await p.waitForSelector('.m-shapes path', { timeout: 60000 });
const boot = Date.now() - t0;
for (let i = 0; i < 4; i++) { await p.click('button[aria-label="拡大"]'); await p.waitForTimeout(200); }
await p.evaluate(() => { window.__lt = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(e.duration); }).observe({ type: 'longtask', buffered: false }); });
await p.click('button[aria-label="100倍速"]');
await p.waitForTimeout(10000);
await p.click('button[aria-label="一時停止"]');
const lt = await p.evaluate(() => window.__lt);
const nodes = await p.evaluate(() => document.querySelectorAll('svg.map *').length);
lt.sort((a, b) => a - b);
console.log(JSON.stringify({ bootMs: boot, longTasks: lt.length, longTaskTotalMs: Math.round(lt.reduce((a, b) => a + b, 0)), p50: Math.round(lt[Math.floor(lt.length / 2)] ?? 0), max: Math.round(lt[lt.length - 1] ?? 0), svgNodes: nodes }));
await b.close();
