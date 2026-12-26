import test from 'node:test';
import assert from 'node:assert/strict';
import { parseChannel, findChannels, loadStats, nextBaseline, localDate, widgetCode, widgetLink } from '../core.js';

const ID = 'UC' + 'a'.repeat(22);
const res = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const err = (status, reason, extra) => res({ error: { code: status, errors: [{ reason }], details: extra ? [{ reason: extra }] : [] } }, status);
const channel = (s = {}) => ({ items: [{ id: ID, snippet: { title: '채널' }, contentDetails: { relatedPlaylists: { uploads: 'UU1' } }, statistics: { viewCount: '1234567', subscriberCount: '12300', hiddenSubscriberCount: false, ...s } }] });
const api = (map) => async (url) => { const r = map[new URL(url).pathname.split('/').pop()]; if (!r) throw new Error('unexpected ' + url); return typeof r === 'function' ? r(new URL(url)) : r; };

test('parses ids, handles, urls and names', () => {
  const cases = [
    [ID, 'id', ID], [`https://www.youtube.com/channel/${ID}/videos`, 'id', ID],
    ['@abc', 'handle', '@abc'], ['youtube.com/@abc?si=x', 'handle', '@abc'],
    ['https://m.youtube.com/@' + encodeURIComponent('한글'), 'handle', '@한글'],
    [' 내 채널 ', 'name', '내 채널'], ['https://youtube.com/c/Foo', 'name', 'Foo'],
    ['https://youtube.com/@%E0%A4%A', 'handle', '@%E0%A4%A'],
  ];
  for (const [i, type, value] of cases) assert.deepEqual(parseChannel(i), { type, value }, i);
  assert.equal(parseChannel('  '), null);
});
test('handle lookup uses channels, name lookup uses search', async () => {
  let u;
  const f = api({ channels: (x) => (u = x, res(channel())), search: (x) => (u = x, res({ items: [{ id: { channelId: ID }, snippet: { title: 'A &amp; B' } }] })) });
  assert.deepEqual(await findChannels('@한글', 'K', f), [{ id: ID, title: '채널' }]);
  assert.equal(u.searchParams.get('forHandle'), '@한글');
  assert.deepEqual(await findChannels('이름', 'K', f), [{ id: ID, title: 'A & B' }]);
  assert.equal(u.searchParams.get('type'), 'channel');
});
test('not found gives empty list', async () => {
  assert.deepEqual(await findChannels('@x', 'K', api({ channels: res({}) })), []);
});
test('loads stats with newest video first', async () => {
  const f = api({ channels: res(channel()), playlistItems: res({ items: [{ contentDetails: { videoId: 'a' } }, { contentDetails: { videoId: 'b' } }] }),
    videos: res({ items: [{ id: 'a', snippet: { title: '옛것', publishedAt: '2026-01-01T00:00:00Z' }, statistics: { viewCount: '5' } }, { id: 'b', snippet: { title: '새것', publishedAt: '2026-02-01T00:00:00Z' }, statistics: {} }] }) });
  const s = await loadStats(ID, 'K', f);
  assert.equal(s.views, 1234567); assert.equal(s.subs, 12300);
  assert.deepEqual(s.videos, [{ id: 'b', title: '새것', views: null }, { id: 'a', title: '옛것', views: 5 }]);
});
test('hidden subscribers are null, not zero', async () => {
  const s = await loadStats(ID, 'K', api({ channels: res(channel({ hiddenSubscriberCount: true, subscriberCount: '0' })), playlistItems: err(404, 'playlistNotFound') }));
  assert.equal(s.subs, null); assert.deepEqual(s.videos, []);
});
test('a video list failure keeps the totals', async () => {
  const s = await loadStats(ID, 'K', api({ channels: res(channel()), playlistItems: err(500, 'x') }));
  assert.equal(s.views, 1234567); assert.equal(s.videos, null);
});
test('errors are explained in Korean', async () => {
  const cases = [[err(400, 'badRequest', 'API_KEY_INVALID'), /키가 올바르지/], [err(403, 'quotaExceeded'), /한도/],
    [err(403, 'accessNotConfigured', 'SERVICE_DISABLED'), /사용 설정/], [err(403, 'forbidden', 'API_KEY_HTTP_REFERRER_BLOCKED'), /웹사이트 제한/], [err(500, 'x'), /500/]];
  for (const [r, re] of cases) await assert.rejects(loadStats(ID, 'K', api({ channels: r })), re);
  await assert.rejects(loadStats(ID, 'K', async () => { throw new TypeError('net'); }), /인터넷/);
  await assert.rejects(loadStats(ID, 'K', api({ channels: res({}) })), /채널을 찾을 수 없/);
});
test('baseline holds within a day and resets on the next', () => {
  const b = nextBaseline(null, '2026-12-26', { views: 10, subs: null });
  assert.deepEqual(b, { date: '2026-12-26', views: 10, subs: null });
  assert.deepEqual(nextBaseline(b, '2026-12-26', { views: 20, subs: 3 }), { date: '2026-12-26', views: 10, subs: 3 });
  assert.deepEqual(nextBaseline(b, '2026-12-27', { views: 30, subs: 4 }), { date: '2026-12-27', views: 30, subs: 4 });
  assert.equal(localDate(new Date(2026, 0, 2, 0, 5)), '2026-01-02');
});
test('widget code round-trips Korean and stays link-safe', () => {
  const c = { id: ID, title: '동네 채널 >>>???', key: 'K_-1' };
  const code = widgetCode(c);
  assert.match(code, /^[\w-]+$/);
  assert.deepEqual(JSON.parse(Buffer.from(code, 'base64url').toString()), c);
  assert.ok(widgetLink(c).includes('package=io.github.ijongchan92.channelcounter;S.code=' + code + ';end'));
});
