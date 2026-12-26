import { findChannels, loadStats, nextBaseline, localDate, widgetCode, widgetLink } from './core.js';

const INTERVAL = 60_000;
const $ = (id) => document.getElementById(id);
const store = {
  get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};
const fetchFn = (...a) => fetch(...a);
const fmt = (n) => (n === null ? '비공개' : n.toLocaleString('ko-KR'));

let config = store.get('config'); // { key, id, title }
let timer, running = null;
let error = '';

const el = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
const showError = (node, text) => { node.textContent = text; node.hidden = !text; };

function number(id, now, base) {
  $(id).textContent = fmt(now);
  $(id).classList.toggle('long', fmt(now).length > 10);
  const d = now === null || base === null || base === undefined ? null : now - base;
  $(id + '-delta').textContent = d === null ? '' : `오늘 ${d < 0 ? '-' : '+'}${Math.abs(d).toLocaleString('ko-KR')}`;
  $(id + '-delta').classList.toggle('up', d > 0);
}

function render() {
  const last = store.get('last'); // { at, stats, base }
  $('title').textContent = last?.stats.title ?? config.title;
  showError($('error'), error);
  $('refresh').setAttribute('aria-busy', String(!!running));
  if (!last) {
    $('when').textContent = running ? '불러오는 중' : '아직 받은 수치가 없습니다';
    for (const id of ['views', 'subs']) { $(id).textContent = '–'; $(id + '-delta').textContent = ''; }
    $('videos').replaceChildren();
    return;
  }
  const at = new Date(last.at);
  const day = localDate(at) === localDate(new Date()) ? '' : `${at.getMonth() + 1}월 ${at.getDate()}일 `;
  $('when').textContent = `${day}${at.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })} 확인`;
  number('views', last.stats.views, last.base.views);
  number('subs', last.stats.subs, last.base.subs);
  const rows = (last.stats.videos ?? []).map((v) => {
    const li = document.createElement('li');
    li.append(el('span', v.title), el('span', v.views === null ? '비공개' : `${fmt(v.views)}회`));
    return li;
  });
  if (!rows.length) {
    const li = el('li', last.stats.videos ? '공개된 영상이 없습니다.' : '영상 목록을 받지 못했습니다.');
    li.className = 'empty';
    rows.push(li);
  }
  $('videos').replaceChildren(...rows);
}

async function refresh() {
  clearTimeout(timer);
  if (!config || running || $('stats').hidden) return;
  const mine = (running = config);
  render();
  try {
    const stats = await loadStats(mine.id, mine.key, fetchFn);
    if (config !== mine) return;
    const last = store.get('last');
    stats.videos ??= last?.stats.videos ?? null;
    const now = new Date();
    store.set('last', { at: now.getTime(), stats, base: nextBaseline(last?.base, localDate(now), stats) });
    error = '';
  } catch (e) {
    if (config === mine) error = e.message;
  } finally {
    if (running === mine) {
      running = null;
      if (!$('stats').hidden) render();
      schedule();
    }
  }
}

function schedule() {
  clearTimeout(timer);
  if (!document.hidden && !$('stats').hidden) timer = setTimeout(refresh, INTERVAL);
}

function showStats() {
  $('setup').hidden = true;
  $('stats').hidden = false;
  render();
  refresh();
}

function showSetup() {
  clearTimeout(timer);
  $('stats').hidden = true;
  $('setup').hidden = false;
  $('pick').hidden = true;
  $('cancel').hidden = !config;
  showError($('setup-error'), '');
  const hinted = new URLSearchParams(location.hash.slice(1)).get('ch');
  $('channel').value = config?.title ?? hinted ?? '';
  $('key').value = config?.key ?? '';
  $('widget').hidden = !config;
  $('widget-copy').textContent = '연결 코드 복사';
  if (config) $('widget-link').href = widgetLink(config);
}

function connect(channel, key) {
  if (config?.id !== channel.id) localStorage.removeItem('last');
  config = { key, ...channel };
  store.set('config', config);
  running = null;
  error = '';
  showStats();
}

$('form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const key = $('key').value.trim();
  const text = $('channel').value.trim();
  // 같은 채널에서 키만 바꿀 때는 다시 검색하지 않는다.
  if (config && text === config.title) return connect({ id: config.id, title: config.title }, key);
  $('submit').disabled = true;
  $('pick').hidden = true;
  showError($('setup-error'), '');
  try {
    const found = await findChannels(text, key, fetchFn);
    if ($('setup').hidden) return;
    if (!found.length) {
      showError($('setup-error'), '채널을 찾지 못했습니다. 유튜브 채널 화면의 @핸들이나 주소를 넣어 보세요.');
      return;
    }
    $('candidates').replaceChildren(...found.map((c) => {
      const li = document.createElement('li');
      const b = el('button', c.title);
      b.type = 'button';
      b.onclick = () => connect(c, key);
      li.append(b);
      return li;
    }));
    $('pick').hidden = false;
    $('pick').scrollIntoView({ block: 'nearest' });
  } catch (e) {
    showError($('setup-error'), e.message);
  } finally {
    $('submit').disabled = false;
  }
});
$('widget-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(widgetCode(config));
    $('widget-copy').textContent = '복사했습니다';
  } catch {
    $('widget-copy').textContent = '복사하지 못했습니다. 다시 눌러 주세요.';
  }
});
$('cancel').addEventListener('click', showStats);
$('open-settings').addEventListener('click', showSetup);
$('refresh').addEventListener('click', refresh);

document.addEventListener('visibilitychange', () => (document.hidden ? clearTimeout(timer) : refresh()));
window.addEventListener('online', refresh);

// 맨 위에서 아래로 당기면 새로고침
let startY = null;
addEventListener('touchstart', (e) => { startY = scrollY <= 0 ? e.touches[0].clientY : null; }, { passive: true });
addEventListener('touchend', (e) => {
  if (startY !== null && scrollY <= 0 && e.changedTouches[0].clientY - startY > 80) refresh();
  startY = null;
}, { passive: true });

if (config?.id && config?.key) showStats(); else { config = null; showSetup(); }
navigator.serviceWorker?.register('sw.js').catch(() => {});
