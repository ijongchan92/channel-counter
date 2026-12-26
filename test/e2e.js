// 가짜 YouTube 응답으로 실제 브라우저에서 앱을 돌려 본다.
import http from 'node:http';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = new URL('..', import.meta.url);
const shots = process.env.SHOTS;
const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webmanifest: 'application/manifest+json' };
const server = http.createServer(async (q, r) => {
  const p = new URL(q.url, 'http://x').pathname.slice(1) || 'index.html';
  try { const b = await readFile(new URL(p, root)); r.setHeader('content-type', MIME[p.split('.').pop()] ?? 'text/plain'); r.end(b); } catch { r.writeHead(404).end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  let views = 1234567, subs = 12300, calls = 0, fail = null;
  const ID = 'UC' + 'a'.repeat(22);
  await ctx.route('https://www.googleapis.com/**', (route) => {
    const u = new URL(route.request().url());
    const kind = u.pathname.split('/').pop();
    const json = (b, status = 200) => route.fulfill({ status, json: b, headers: { 'access-control-allow-origin': '*' } });
    if (kind === 'channels') calls++;
    if (fail === 'net') return route.abort();
    if (u.searchParams.get('key') !== 'GOOD') return json({ error: { errors: [{ reason: 'badRequest' }], details: [{ reason: 'API_KEY_INVALID' }] } }, 400);
    if (kind === 'search') return json({ items: [{ id: { channelId: ID }, snippet: { title: '예시 채널' } }, { id: { channelId: 'UCother' }, snippet: { title: '비슷한 채널' } }] });
    if (kind === 'channels') return json({ items: [{ id: ID, snippet: { title: '예시 채널' }, statistics: { viewCount: String(views), subscriberCount: String(subs) }, contentDetails: { relatedPlaylists: { uploads: 'UU' } } }] });
    if (kind === 'playlistItems') return json({ items: [{ contentDetails: { videoId: 'a' } }, { contentDetails: { videoId: 'b' } }] });
    return json({ items: [{ id: 'a', snippet: { title: '<img src=x onerror=alert(1)> 제목이 아주 길어서 두 줄이 되는 영상', publishedAt: '2026-01-02' }, statistics: { viewCount: '8210' } }, { id: 'b', snippet: { title: '두 번째 영상', publishedAt: '2026-01-01' }, statistics: { viewCount: '3977' } }] });
  });
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  await page.clock.install({ time: new Date('2026-12-26T10:00:00+09:00') });
  const text = (id) => page.locator('#' + id).innerText();
  const until = (id, want) => page.waitForFunction(([i, w]) => document.getElementById(i).textContent.includes(w), [id, want], { timeout: 5000 });
  const step = (s) => console.log('ok -', s);

  await page.goto(url + '#ch=' + encodeURIComponent('예시 채널'));
  assert.equal(await page.inputValue('#channel'), '예시 채널');
  if (shots) await page.screenshot({ path: shots + '/setup.png' });
  await page.fill('#key', 'BAD'); await page.click('#submit');
  await until('setup-error', '키가 올바르지'); step('잘못된 키 안내');
  await page.fill('#key', 'GOOD'); await page.click('#submit');
  await page.click('#candidates button >> nth=0');
  await until('views', '1,234,567');
  assert.equal(await text('subs'), '12,300'); assert.equal(await text('views-delta'), '오늘 +0');
  assert.equal(await page.locator('#videos img').count(), 0);
  step('이름으로 찾아 연결, 수치 표시');

  views += 1204; subs += 100;
  await page.clock.runFor(59_000); assert.equal(await text('views'), '1,234,567');
  await page.clock.runFor(2_000); await until('views', '1,235,771');
  assert.equal(await text('views-delta'), '오늘 +1,204'); assert.equal(await text('subs-delta'), '오늘 +100');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  if (shots) { await page.screenshot({ path: shots + '/light.png' }); await page.emulateMedia({ colorScheme: 'dark' }); await page.screenshot({ path: shots + '/dark.png' }); }
  step('60초 자동 갱신과 오늘 증가량');

  const hide = (v) => page.evaluate((h) => { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, v);
  await hide(true); let n = calls; await page.clock.runFor(300_000); assert.equal(calls, n);
  views += 1; await hide(false); await until('views', '1,235,772'); step('가려지면 멈추고 돌아오면 즉시 갱신');

  await page.waitForFunction(() => document.getElementById('refresh').getAttribute('aria-busy') === 'false');
  views += 1;
  await page.evaluate(() => { const t = (y) => new Touch({ identifier: 1, target: document.body, clientX: 9, clientY: y });
    dispatchEvent(new TouchEvent('touchstart', { touches: [t(100)] })); dispatchEvent(new TouchEvent('touchend', { changedTouches: [t(250)] })); });
  await until('views', '1,235,773'); step('당겨서 새로고침');

  await page.waitForFunction(() => document.getElementById('refresh').getAttribute('aria-busy') === 'false');
  fail = 'net'; await page.click('#refresh'); await until('error', '인터넷');
  assert.equal(await text('views'), '1,235,773');
  await page.evaluate(() => navigator.serviceWorker.ready);
  server.closeAllConnections(); await new Promise((r) => server.close(r));
  await page.reload(); await until('views', '1,235,773'); await until('error', '인터넷');
  step('인터넷이 끊긴 채 다시 열어도 마지막 숫자 유지');
  fail = null; await page.click('#refresh'); await page.waitForFunction(() => document.getElementById('error').hidden); step('복구되면 오류 사라짐');

  await page.clock.setFixedTime(new Date('2026-12-27T00:01:00+09:00'));
  views += 5; await page.click('#refresh'); await until('views-delta', '오늘 +0'); step('날짜가 바뀌면 증가량 초기화');

  await page.click('#open-settings'); assert.match(await page.getAttribute('#widget-link', 'href'), /^intent:\/\/connect#Intent;/); if (shots) await page.screenshot({ path: shots + '/settings.png', fullPage: true }); await page.click('#cancel'); await until('views', '1,235,778'); step('설정 취소');
  const cached = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => r.url)))).flat());
  assert.ok(cached.length && !cached.some((u) => u.includes('googleapis'))); step('키와 수치가 캐시에 없음');
  assert.deepEqual(problems, []);
} finally { await browser.close(); server.close(); }
