// 予定は1件 = 1レコード（スプレッドシートの1行に対応）。
// 日付と時刻は現地時間の文字列のまま持ち、タイムゾーンの換算はしない。
//   { id, date: 'YYYY-MM-DD', start: 'HH:MM' | '', end: 'HH:MM' | '',
//     title, place, url, note, updatedAt, deleted }
(function (root) {
  'use strict';

  const KEY = 'itinerary.items';
  const FIELDS = ['date', 'start', 'end', 'title', 'place', 'url', 'note'];
  const URL_RE = /https?:\/\/\S+/;

  const toMinutes = (s) => (s ? Number(s.split(':')[0]) * 60 + Number(s.split(':')[1]) : null);

  function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function dateKey(y, m, d) {
    return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  }

  function make(values, id) {
    const item = { id: id || newId() };
    for (const f of FIELDS) item[f] = String(values[f] || '').trim();
    // 場所の欄に地図のURLを貼った場合は、URLの欄に移す
    const found = item.place.match(URL_RE);
    if (found && !item.url) {
      item.url = found[0];
      item.place = item.place.replace(found[0], '').trim();
    }
    item.updatedAt = new Date().toISOString();
    item.deleted = false;
    return item;
  }

  // 同期用: id ごとに updatedAt の新しい方を残す。同時刻なら remote（シート側）を優先する。
  function mergeItems(local, remote) {
    const byId = new Map(local.map((i) => [i.id, i]));
    for (const r of remote) {
      const l = byId.get(r.id);
      if (!l || l.updatedAt <= r.updatedAt) byId.set(r.id, r);
    }
    return [...byId.values()];
  }

  const dates = (items) => [...new Set(items.filter((i) => !i.deleted).map((i) => i.date))].sort();

  // その日の予定を時刻順に。時刻のない予定は最後。
  function forDate(items, date) {
    return items
      .filter((i) => !i.deleted && i.date === date)
      .map((i) => {
        const until = !i.start && Boolean(i.end); // 終了時刻だけ = 「〜18:00」
        return {
          item: i,
          until,
          start: toMinutes(until ? i.end : i.start),
          end: until ? null : toMinutes(i.end),
        };
      })
      .sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity));
  }

  // 今日の表示用: 進行中の予定と、次の予定を返す（rows の添字）。
  function status(rows, now) {
    const current = new Set();
    let next = -1;
    rows.forEach((r, i) => {
      if (r.start === null) return;
      if (r.start > now) {
        if (next === -1) next = i;
        return;
      }
      if (r.until) return;
      let end = r.end;
      if (end === null) {
        // 終了時刻がなければ次の予定の開始まで（最長2時間）
        const later = rows.find((o) => o.start !== null && o.start > r.start);
        end = Math.min(later ? later.start : Infinity, r.start + 120);
      } else if (end <= r.start) {
        end += 24 * 60;
      }
      if (now < end) current.add(i);
    });
    return { current, next };
  }

  const load = () => JSON.parse(localStorage.getItem(KEY) || '[]');
  const save = (items) => localStorage.setItem(KEY, JSON.stringify(items));

  const api = { make, mergeItems, dates, forDate, status, dateKey, load, save };
  if (typeof module !== 'undefined') module.exports = api;
  else root.Store = api;
})(this);
