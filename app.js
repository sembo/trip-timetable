(function () {
  'use strict';

  const WEEK = '日月火水木金土';
  const $ = (id) => document.getElementById(id);

  let items = Store.load();
  let dates = [];
  let editingId = null;
  let selected = null; // 表示中の日付キー
  let followToday = true;

  function todayKey() {
    const n = new Date();
    return Store.dateKey(n.getFullYear(), n.getMonth() + 1, n.getDate());
  }

  // 旅行中は今日、旅行前は初日、旅行後は最終日を開く。
  function defaultKey() {
    const t = todayKey();
    if (!dates.length) return t;
    if (t < dates[0]) return dates[0];
    if (t > dates[dates.length - 1]) return dates[dates.length - 1];
    return t;
  }

  function el(tag, cls, content) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (content !== undefined) e.textContent = content;
    return e;
  }

  function link(href, label) {
    const a = el('a', '', label);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener';
    return a;
  }

  const isWeb = (u) => /^https?:\/\//.test(u);
  const isMap = (u) => /maps\.app\.goo\.gl|google\.[a-z.]+\/maps|maps\.apple\.com/.test(u);

  // 場所はURLがあればそこへ、なければGoogleマップの検索へ。
  function details(item) {
    const out = [];
    const url = isWeb(item.url) ? item.url : '';
    if (item.place) {
      const div = el('div', 'detail');
      const search = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(item.place);
      div.append(link(url && isMap(url) ? url : search, item.place));
      out.push(div);
    }
    if (url && !(item.place && isMap(url))) {
      const div = el('div', 'detail');
      div.append(link(url, isMap(url) ? '地図を開く ↗' : url.replace(/^https?:\/\//, '')));
      out.push(div);
    }
    if (item.note) {
      const div = el('div', 'detail note');
      item.note.split(/(https?:\/\/\S+)/).forEach((part) => {
        if (part) div.append(isWeb(part) ? link(part, part.replace(/^https?:\/\//, '')) : part);
      });
      out.push(div);
    }
    return out;
  }

  const clock = (m) => Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0');

  function render() {
    dates = Store.dates(items);
    if (followToday || !selected) selected = defaultKey();

    const [y, m, d] = selected.split('-').map(Number);
    $('date').textContent = m + '/' + d + '（' + WEEK[new Date(y, m - 1, d).getDay()] + '）';
    const isToday = selected === todayKey();
    $('date').classList.toggle('is-today', isToday);

    const nav = $('days');
    nav.replaceChildren(...dates.map((key) => {
      const [, month, day] = key.split('-').map(Number);
      const b = el('button', '', month + '/' + day);
      if (key === selected) b.setAttribute('aria-current', 'date');
      if (key === todayKey()) b.classList.add('is-today');
      b.onclick = () => show(key);
      return b;
    }));
    const active = nav.querySelector('[aria-current]');
    if (active) nav.scrollLeft = active.offsetLeft - (nav.clientWidth - active.clientWidth) / 2;

    const rows = Store.forDate(items, selected);
    const n = new Date();
    const now = n.getHours() * 60 + n.getMinutes();
    const st = isToday ? Store.status(rows, now) : { current: new Set(), next: -1 };

    $('timeline').replaceChildren(...rows.map((it, i) => {
      const li = el('li');
      const time = el('div', 'time');
      if (it.start !== null) {
        time.append(el('span', '', (it.until ? '〜' : '') + clock(it.start)));
        if (it.end !== null) time.append(el('span', 'end', '〜' + clock(it.end)));
      }
      const body = el('div', 'body');
      body.append(el('div', 'title', it.item.title), ...details(it.item));
      li.tabIndex = 0;
      li.onclick = (e) => { if (!e.target.closest('a')) openForm(it.item); };
      li.onkeydown = (e) => { if (e.key === 'Enter' && e.target === li) openForm(it.item); };
      if (st.current.has(i)) {
        li.classList.add('now');
        body.prepend(el('span', 'badge', 'いま'));
      } else if (i === st.next) {
        li.classList.add('next');
        const wait = it.start - now;
        const h = Math.floor(wait / 60);
        body.prepend(el('span', 'badge', '次 · あと' + (h ? h + '時間' : '') + (wait % 60) + '分'));
      } else if (isToday && it.start !== null && it.start <= now) {
        li.classList.add('past');
      }
      li.append(time, body);
      return li;
    }));

    $('empty').hidden = rows.length > 0;
    $('empty').textContent = dates.length ? 'この日の予定はありません' : '「＋ 追加」から予定を登録してください';
  }

  function show(key) {
    selected = key;
    followToday = key === todayKey();
    render();
    window.scrollTo(0, 0);
  }

  // 前後の日へ。予定のない今日も飛ばさない。
  function step(dir) {
    const keys = [...new Set([...dates, selected])].sort();
    const k = keys[keys.indexOf(selected) + dir];
    if (k) show(k);
  }

  // 保存に失敗したら画面の状態を変えずに知らせる。
  function commit(next) {
    try {
      Store.save(next);
    } catch (e) {
      alert('保存できませんでした。端末の空き容量やプライベートブラウズを確認してください。');
      return false;
    }
    items = next;
    scheduleSync();
    return true;
  }

  const form = $('form');

  function openForm(item) {
    editingId = item ? item.id : null;
    form.reset();
    const values = item || { date: selected };
    for (const name of ['date', 'start', 'end', 'title', 'place', 'url', 'note']) {
      form.elements[name].value = values[name] || '';
    }
    $('form-title').textContent = item ? '予定を編集' : '予定を追加';
    $('delete').hidden = !item;
    $('form-dialog').showModal();
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const item = Store.make(Object.fromEntries(new FormData(form)), editingId);
    const missing = !item.date ? form.elements.date : !item.title ? form.elements.title : null;
    if (missing) {
      missing.setCustomValidity('必須項目です');
      missing.reportValidity();
      missing.oninput = () => missing.setCustomValidity('');
      return;
    }
    const next = editingId ? items.map((i) => (i.id === editingId ? item : i)) : items.concat(item);
    if (!commit(next)) return;
    $('form-dialog').close();
    show(item.date);
  });

  // 削除は印を付けるだけにする（後で同期するときに削除を伝えられる）
  $('delete').onclick = () => {
    if (!confirm('この予定を削除しますか？')) return;
    const next = items.map((i) => (i.id === editingId ? { ...i, deleted: true, updatedAt: new Date().toISOString() } : i));
    if (!commit(next)) return;
    $('form-dialog').close();
    render();
  };

  $('cancel').onclick = () => $('form-dialog').close();
  $('clear-time').onclick = () => {
    form.elements.start.value = '';
    form.elements.end.value = '';
  };
  $('add').onclick = () => openForm(null);

  // ---- Googleスプレッドシートとの同期 ----
  const SYNC_KEY = 'itinerary.sync';
  const syncForm = $('sync-form');
  let syncing = false;
  let again = false;
  let timer = null;
  let status = '';

  const syncConfig = () => JSON.parse(localStorage.getItem(SYNC_KEY) || 'null');

  function setStatus(text, failed) {
    status = text;
    $('sync-status').textContent = text;
    $('sync').classList.toggle('failed', Boolean(failed));
  }

  async function runSync() {
    const cfg = syncConfig();
    if (!cfg) return false;
    if (syncing) {
      again = true;
      return false;
    }
    syncing = true;
    let ok = false;
    try {
      // Content-Type を text/plain にして、CORSの事前確認を避ける
      const res = await fetch(cfg.url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ token: cfg.token, items }),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error === 'unauthorized' ? 'TOKENが違います' : data.error);
      // 通信中に編集された分を失わないよう、今の items とマージする
      const merged = Store.mergeItems(items, data.items);
      Store.save(merged);
      items = merged;
      setStatus('同期しました（' + new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }) + '）');
      render();
      ok = true;
    } catch (e) {
      setStatus('同期できませんでした: ' + (e.message === 'Failed to fetch' ? '通信できません' : e.message), true);
    } finally {
      syncing = false;
    }
    if (again) {
      again = false;
      runSync();
    }
    return ok;
  }

  function scheduleSync() {
    clearTimeout(timer);
    timer = setTimeout(runSync, 800);
  }

  $('sync').onclick = () => {
    const cfg = syncConfig();
    syncForm.elements.url.value = cfg ? cfg.url : '';
    syncForm.elements.token.value = cfg ? cfg.token : '';
    $('sync-status').textContent = status || (cfg ? '' : '設定すると、予定がスプレッドシートに保存されます。手順は apps-script/README.md にあります。');
    $('sync-dialog').showModal();
  };
  $('sync-close').onclick = () => $('sync-dialog').close();
  syncForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    localStorage.setItem(SYNC_KEY, JSON.stringify({
      url: syncForm.elements.url.value.trim(),
      token: syncForm.elements.token.value.trim(),
    }));
    $('sync-status').textContent = '同期中…';
    if (await runSync()) $('sync-dialog').close();
  });
  window.addEventListener('online', scheduleSync);

  $('prev').onclick = () => step(-1);
  $('next').onclick = () => step(1);
  $('today').onclick = () => show(todayKey());

  let touch = null;
  $('timeline').addEventListener('touchstart', (e) => {
    touch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, { passive: true });
  $('timeline').addEventListener('touchend', (e) => {
    if (!touch) return;
    const dx = e.changedTouches[0].clientX - touch.x;
    const dy = e.changedTouches[0].clientY - touch.y;
    if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) step(dx < 0 ? 1 : -1);
    touch = null;
  });

  // 時間の経過・日付の変更・タイムゾーンの変更を反映する
  setInterval(render, 30000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      render();
      scheduleSync();
    }
  });

  render();
  scheduleSync();

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
})();
