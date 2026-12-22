(function () {
  'use strict';

  const WEEK = '日月火水木金土';
  const $ = (id) => document.getElementById(id);

  let items = Store.load();
  let dates = [];
  let editingId = null;
  let active = null; // いま画面の上にある日（上の日付バーで強調する）

  function todayKey() {
    const n = new Date();
    return Store.dateKey(n.getFullYear(), n.getMonth() + 1, n.getDate());
  }

  function el(tag, cls, content) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (content !== undefined) e.textContent = content;
    return e;
  }

  function link(href, label) {
    const a = el('a', '', label);
    // iPhoneのホーム画面から開いたアプリでは、普通のリンクはアプリ内ブラウザになるので、
    // x-safari-https: でSafariに直接渡す（iOS 17以降）。
    if (navigator.standalone && href.startsWith('https://')) {
      a.href = 'x-safari-' + href;
    } else {
      a.href = href;
      a.target = '_blank';
    }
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
    if (url) {
      // URLは全体ではなく、サーバー名だけを角丸のボタンで見せる
      let host = url;
      try { host = new URL(url).hostname.replace(/^www\./, ''); } catch (e) { /* そのまま表示 */ }
      const a = link(url, host);
      a.className = 'urlbtn';
      out.push(a);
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

  const dayLabel = (key) => {
    const [y, m, d] = key.split('-').map(Number);
    return m + '/' + d + '（' + WEEK[new Date(y, m - 1, d).getDay()] + '）';
  };

  function row(it, i, st, now, isToday) {
    const li = el('li');
    const time = el('div', 'time');
    if (it.start !== null) {
      time.append(el('span', '', (it.until ? '〜' : '') + clock(it.start)));
      if (it.end !== null) time.append(el('span', 'end', '〜' + clock(it.end)));
    } else {
      time.append(el('span', 'tbd', '未定'));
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
  }

  // 今の時刻を、予定と同じ時刻の列に揃えて、細い線とともに表示する。
  function nowLine(now) {
    const li = el('li', 'nowline');
    li.setAttribute('aria-label', '現在時刻');
    li.append(el('div', 'time', clock(now)), el('div', 'rule'));
    return li;
  }

  // 終日の予定は、日付見出しの下に角丸の帯で表示する。
  function allDayBar(list) {
    const bar = el('div', 'allday');
    for (const item of list) {
      const pill = el('button', 'pill');
      pill.type = 'button';
      pill.append(el('span', '', item.title));
      if (item.endDate) {
        const short = (k) => Number(k.slice(5, 7)) + '/' + Number(k.slice(8));
        pill.append(el('span', 'range', short(item.date) + '–' + short(item.endDate)));
      }
      pill.onclick = () => openForm(item);
      bar.append(pill);
    }
    return bar;
  }

  function render() {
    const real = Store.dates(items);
    const today = todayKey();
    // 旅の途中で予定のない今日も、現在時刻を出すために表示する
    dates = real.length && today > real[0] && today < real[real.length - 1] && !real.includes(today)
      ? [...real, today].sort()
      : real;

    const n = new Date();
    const now = n.getHours() * 60 + n.getMinutes();

    $('days').replaceChildren(...dates.map((key) => {
      const b = el('button', '', dayLabel(key));
      b.dataset.key = key;
      if (key === today) b.classList.add('is-today');
      b.onclick = () => scrollToDay(key, true);
      return b;
    }));

    const gapMark = () => {
      const g = el('div', 'gap');
      g.append(el('span', '', '・・・'));
      g.setAttribute('aria-label', '日付が飛んでいます');
      return g;
    };
    const nextDay = (key) => {
      const [y, m, d] = key.split('-').map(Number);
      const t = new Date(y, m - 1, d + 1);
      return Store.dateKey(t.getFullYear(), t.getMonth() + 1, t.getDate());
    };
    $('timeline').replaceChildren(...dates.flatMap((key, index) => {
      const section = el('section');
      section.id = 'day-' + key;
      const title = el('h2', key === today ? 'is-today' : '', dayLabel(key));
      // 日付をタップすると、その日の予定を追加する
      title.tabIndex = 0;
      title.setAttribute('role', 'button');
      title.setAttribute('aria-label', dayLabel(key) + ' に予定を追加');
      title.onclick = () => openForm(null, key);
      title.onkeydown = (e) => { if (e.key === 'Enter') openForm(null, key); };
      const list = el('ol');
      const wide = Store.allDayFor(items, key);
      const rows = Store.forDate(items, key);
      const isToday = key === today;
      const st = isToday ? Store.status(rows, now) : { current: new Set(), next: -1 };
      const cells = rows.map((it, i) => row(it, i, st, now, isToday));
      // 予定が進行中のあいだは現在時刻の線を出さず、その予定の座布団がゆっくり明滅する
      if (isToday && st.current.size === 0) {
        const at = rows.findIndex((r) => r.start === null || r.start > now);
        cells.splice(at === -1 ? cells.length : at, 0, nowLine(now));
      }
      list.append(...cells);
      section.append(title);
      if (wide.length) section.append(allDayBar(wide));
      section.append(list);
      if (!rows.length && !wide.length) section.append(el('p', 'none', '予定なし'));
      // 日付が飛んでいるときは「・・・」で示す
      if (index > 0 && nextDay(dates[index - 1]) !== key) return [gapMark(), section];
      return [section];
    }));

    $('empty').hidden = dates.length > 0;
    $('empty').textContent = '下の ＋ ボタンから予定を登録してください';
    document.querySelector('header').hidden = !dates.length;
    document.documentElement.style.setProperty('--hh', document.querySelector('header').offsetHeight + 'px');
    active = null;
    updateActive();
  }

  // 画面の上端にある日を、日付バーで強調する。
  function updateActive() {
    // 画面の上から3割あたりに来ている日を「いまの日」とする
    const head = document.querySelector('header').offsetHeight;
    const top = head + (window.innerHeight - head) * 0.3;
    let key = dates[0] || null;
    for (const d of dates) {
      if ($('day-' + d).getBoundingClientRect().top <= top) key = d;
    }
    if (key === active) return;
    active = key;
    for (const b of $('days').children) {
      if (b.dataset.key === key) {
        b.setAttribute('aria-current', 'date');
        const nav = $('days');
        nav.scrollTo({ left: b.offsetLeft - (nav.clientWidth - b.clientWidth) / 2, behavior: 'smooth' });
      } else {
        b.removeAttribute('aria-current');
      }
    }
  }

  function scrollToDay(key, smooth) {
    const section = $('day-' + key);
    if (section) section.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' });
  }

  // 今日が画面の一番上に来るようにスクロールする。旅行前は初日、旅行後は最終日へ。
  function goToToday(smooth) {
    if (!dates.length) return;
    const t = todayKey();
    const key = dates.includes(t) ? t : t < dates[0] ? dates[0] : t > dates[dates.length - 1] ? dates[dates.length - 1] : dates.find((d) => d >= t);
    scrollToDay(key, smooth);
  }

  function show(key) {
    render();
    scrollToDay(key, true);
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

  // 時刻は端末の設定に関わらず24時間式で入力する（時と分のプルダウン、分は5分刻み）。
  const pad2 = (n) => String(n).padStart(2, '0');
  function option(value, label) {
    const o = el('option', '', label);
    o.value = value;
    return o;
  }
  function buildTimeSelects() {
    document.querySelectorAll('.tsel').forEach((box) => {
      const hidden = form.elements[box.dataset.for];
      const hour = el('select');
      const min = el('select');
      hour.setAttribute('aria-label', '時');
      min.setAttribute('aria-label', '分');
      hour.append(option('', '--'), ...Array.from({ length: 24 }, (_, h) => option(pad2(h), pad2(h))));
      min.append(option('', '--'), ...Array.from({ length: 12 }, (_, i) => option(pad2(i * 5), pad2(i * 5))));
      const update = () => {
        if (!hour.value) hidden.value = '';
        else hidden.value = hour.value + ':' + (min.value || '00');
        if (hour.value && !min.value) min.value = '00';
      };
      hour.onchange = update;
      min.onchange = update;
      box.append(hour, el('span', 'colon', ':'), min);
      box._set = (value) => {
        const [h, m] = value ? value.split(':') : ['', ''];
        hour.value = h || '';
        // 5分刻みにない時刻（シートで直接入力した場合など）も消さずに選択肢へ足す
        if (m && ![...min.options].some((o) => o.value === m)) min.append(option(m, m));
        min.value = m || '';
      };
    });
  }
  function syncTimes() {
    document.querySelectorAll('.tsel').forEach((box) => box._set(form.elements[box.dataset.for].value));
  }
  buildTimeSelects();

  // 場所の候補: 過去に入力した場所を、新しい順に重複なしで出す。
  const placeUrls = new Map();
  function fillPlaceChoices() {
    placeUrls.clear();
    const sorted = [...items].filter((i) => i.place).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
    for (const i of sorted) if (!placeUrls.has(i.place) || (!placeUrls.get(i.place) && i.url)) placeUrls.set(i.place, i.url || '');
    $('places').replaceChildren(...[...placeUrls.keys()].map((p) => option(p, '')));
  }
  // 過去の場所を選んだら、そのときの地図URLも入れる（URL欄が空のとき）
  form.elements.place.addEventListener('input', () => {
    const url = placeUrls.get(form.elements.place.value);
    if (url && !form.elements.url.value) form.elements.url.value = url;
  });

  function openForm(item, date) {
    fillPlaceChoices();
    editingId = item ? item.id : null;
    form.reset();
    const values = item || { date: date || active || todayKey() };
    for (const name of ['date', 'endDate', 'start', 'end', 'title', 'place', 'url', 'note']) {
      form.elements[name].value = values[name] || '';
    }
    syncTimes();
    form.elements.allDay.checked = Boolean(values.allDay);
    syncAllDay();
    $('form-title').textContent = item ? '予定を編集' : '予定を追加';
    $('delete').hidden = !item;
    $('form-dialog').showModal();
  }

  // 「終日」のときは、時刻の代わりに開始日と終了日を入力する。
  function syncAllDay() {
    const on = form.elements.allDay.checked;
    $('end-date').hidden = !on;
    $('time-fields').hidden = on;
    $('clear-time').hidden = on;
    $('date-label').textContent = on ? '開始日' : '日付';
    if (on && !form.elements.endDate.value) form.elements.endDate.value = form.elements.date.value;
  }
  form.elements.allDay.addEventListener('change', syncAllDay);
  form.elements.date.addEventListener('change', () => {
    const end = form.elements.endDate;
    if (form.elements.allDay.checked && end.value < form.elements.date.value) end.value = form.elements.date.value;
  });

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
    syncTimes();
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
    $('sync').classList.add('busy');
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
      // 新しいApps Scriptなら、シートから読んだ行には必ず allDay がある。全件にないときだけ古い版とみなす。
      const stale = data.items.length > 0 && data.items.every((i) => !('allDay' in i));
      setStatus(
        '同期しました（' + new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', hour12: false }) + '）' +
          (stale ? '。ただしApps Scriptが古い版のため、終日の予定はシートに保存されません。最新の Code.gs を貼り付けて、新バージョンとして再デプロイしてください。この端末の接続先は「…' + cfg.url.replace(/\/exec.*$/, '').slice(-8) + '」で終わるURLです。別の端末で動いているURLと同じか確認してください。' : ''),
        stale
      );
      render();
      ok = true;
    } catch (e) {
      setStatus('同期できませんでした: ' + (e.message === 'Failed to fetch' ? '通信できません' : e.message), true);
    } finally {
      syncing = false;
      $('sync').classList.remove('busy');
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

  $('today').onclick = () => goToToday(true);
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { ticking = false; updateActive(); });
  }, { passive: true });

  // 時間の経過・日付の変更・タイムゾーンの変更を反映する
  setInterval(render, 30000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      render();
      scheduleSync();
    }
  });

  render();
  // ブラウザが前回のスクロール位置に戻すのを止めて、開いたら今日を一番上に出す
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  goToToday(false);
  window.addEventListener('load', () => requestAnimationFrame(() => goToToday(false)), { once: true });
  scheduleSync();

  // オフライン用のキャッシュは公開版（https）だけで使う。手元での確認では、古いファイルが残らないようにする。
  if ('serviceWorker' in navigator) {
    if (location.protocol === 'https:') {
      // 新しい版のキャッシュ処理に切り替わったら読み込み直して、古いコードのまま動かないようにする。
      // 入力中は待って、画面を閉じたときに読み込み直す。
      let hadController = Boolean(navigator.serviceWorker.controller);
      let stale = false;
      const reloadIfStale = () => {
        if (!stale || document.querySelector('dialog[open]')) return;
        stale = false;
        location.reload();
      };
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (hadController) stale = true;
        hadController = true; // 初回の登録では読み込み直さない
        reloadIfStale();
      });
      document.querySelectorAll('dialog').forEach((d) => d.addEventListener('close', reloadIfStale));
      navigator.serviceWorker.register('sw.js').then((reg) => {
        // ホーム画面のアプリは裏から戻っても読み込み直さないので、戻るたびに新しい版を確認する
        document.addEventListener('visibilitychange', () => {
          if (document.hidden) return;
          reloadIfStale();
          reg.update().catch(() => {}); // オフラインのときは何もしない
        });
      });
    }
    else navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister()));
  }
})();
