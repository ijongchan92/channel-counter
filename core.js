const API = 'https://www.googleapis.com/youtube/v3/';

export class ApiError extends Error {}

function explain(status, error = {}) {
  const reasons = [...(error.errors || []), ...(error.details || [])].map((e) => e.reason);
  const has = (...r) => r.some((x) => reasons.includes(x));
  if (has('API_KEY_INVALID', 'keyInvalid')) return 'API 키가 올바르지 않습니다. 설정에서 다시 확인해 주세요.';
  if (has('quotaExceeded', 'dailyLimitExceeded', 'rateLimitExceeded', 'RATE_LIMIT_EXCEEDED')) return '오늘 사용할 수 있는 조회 한도를 다 썼습니다. 나중에 다시 시도해 주세요.';
  if (has('accessNotConfigured', 'SERVICE_DISABLED')) return 'Google Cloud에서 YouTube Data API v3를 사용 설정해 주세요.';
  if (has('API_KEY_HTTP_REFERRER_BLOCKED')) return 'API 키의 웹사이트 제한에 이 앱 주소가 빠져 있습니다.';
  if (has('API_KEY_SERVICE_BLOCKED')) return 'API 키의 API 제한에 YouTube Data API v3를 추가해 주세요.';
  return `YouTube가 요청을 처리하지 못했습니다. (오류 ${status})`;
}

async function call(path, params, key, fetchFn) {
  const url = API + path + '?' + new URLSearchParams({ ...params, key });
  let res, body;
  try {
    res = await fetchFn(url, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
  } catch {
    throw new ApiError('인터넷에 연결하지 못했습니다.');
  }
  try { body = await res.json(); } catch { body = {}; }
  if (!res.ok) {
    const e = new ApiError(explain(res.status, body.error));
    e.status = res.status;
    throw e;
  }
  return body;
}

const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
const ID = /^UC[\w-]{22}$/;

export function parseChannel(text) {
  const t = text.trim();
  if (!t) return null;
  const m = t.match(/^(?:https?:\/\/)?(?:www\.|m\.)?youtube\.com\/([^?#]+)/i);
  const parts = m ? m[1].split('/').map(decode) : [t];
  if (parts[0].startsWith('@')) return { type: 'handle', value: parts[0] };
  const value = ['channel', 'c', 'user'].includes(parts[0]) && parts[1] ? parts[1] : parts[0];
  return { type: ID.test(value) ? 'id' : 'name', value };
}

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
const unescape = (s) => s.replace(/&(?:amp|lt|gt|quot|#39);/g, (e) => ENTITIES[e]);

export async function findChannels(text, key, fetchFn) {
  const q = parseChannel(text);
  if (!q) return [];
  if (q.type === 'name') {
    const r = await call('search', { part: 'snippet', type: 'channel', maxResults: 5, q: q.value }, key, fetchFn);
    return (r.items || []).map((i) => ({ id: i.id.channelId, title: unescape(i.snippet.title) }));
  }
  const by = q.type === 'id' ? { id: q.value } : { forHandle: q.value };
  const r = await call('channels', { part: 'snippet', ...by }, key, fetchFn);
  return (r.items || []).map((i) => ({ id: i.id, title: i.snippet.title }));
}

const count = (v) => (v === undefined ? null : Number(v));

async function loadVideos(playlistId, key, fetchFn) {
  try {
    const list = await call('playlistItems', { part: 'contentDetails', playlistId, maxResults: 10 }, key, fetchFn);
    const id = (list.items || []).map((i) => i.contentDetails.videoId).join(',');
    if (!id) return [];
    const r = await call('videos', { part: 'snippet,statistics', id }, key, fetchFn);
    return (r.items || [])
      .sort((a, b) => b.snippet.publishedAt.localeCompare(a.snippet.publishedAt))
      .map((v) => ({ id: v.id, title: v.snippet.title, views: count(v.statistics?.viewCount) }));
  } catch (e) {
    return e.status === 404 ? [] : null; // null: 이번에는 못 받음
  }
}

export async function loadStats(id, key, fetchFn) {
  const r = await call('channels', { part: 'snippet,statistics,contentDetails', id }, key, fetchFn);
  const c = r.items?.[0];
  if (!c) throw new ApiError('채널을 찾을 수 없습니다.');
  return {
    title: c.snippet.title,
    views: count(c.statistics.viewCount),
    subs: c.statistics.hiddenSubscriberCount ? null : count(c.statistics.subscriberCount),
    videos: await loadVideos(c.contentDetails.relatedPlaylists.uploads, key, fetchFn),
  };
}

export function localDate(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function nextBaseline(old, date, { views, subs }) {
  if (!old || old.date !== date) return { date, views, subs };
  return { date, views: old.views ?? views, subs: old.subs ?? subs };
}

// 안드로이드 위젯 앱에 넘기는 연결 정보 (base64url JSON)
export function widgetCode({ id, title, key }) {
  const bytes = new TextEncoder().encode(JSON.stringify({ id, title, key }));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}
// package를 지정해 다른 앱이 키를 가로채지 못하게 한다.
export const widgetLink = (config) =>
  `intent://connect#Intent;scheme=channelcounter;package=io.github.ijongchan92.channelcounter;S.code=${widgetCode(config)};end`;
