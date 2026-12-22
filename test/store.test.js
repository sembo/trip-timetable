const test = require('node:test');
const assert = require('node:assert');
const { make, mergeItems, dates, allDayFor, forDate, status } = require('../store.js');

const add = (start, title, extra = {}) => ({ ...make({ date: '2026-11-22', start, title }), ...extra });

test('時刻順に並び、時刻なしは最後、削除分は出ない', () => {
  const gone = add('08:00', '削除', { deleted: true });
  const items = [add('', '買い物'), add('19:00', '夕食'), gone, add('09:00', '朝')];
  assert.deepStrictEqual(forDate(items, '2026-11-22').map((r) => r.item.title), ['朝', '夕食', '買い物']);
  assert.deepStrictEqual(dates(items), ['2026-11-22']);
});

test('場所の欄のURLはURL欄へ', () => {
  const item = make({ date: '2026-11-22', title: 'x', place: '銀座 https://maps.app.goo.gl/abc' });
  assert.deepStrictEqual([item.place, item.url], ['銀座', 'https://maps.app.goo.gl/abc']);
});

test('終了時刻だけの予定は「〜」の締め切りになる', () => {
  const [row] = forDate([make({ date: '2026-11-22', end: '18:00', title: '完了予定' })], '2026-11-22');
  assert.deepStrictEqual([row.until, row.start, row.end], [true, 1080, null]);
});

test('同期: 新しい方を残し、同時刻ならリモートを優先、削除も伝わる', () => {
  const base = { id: 'a', title: 'x', updatedAt: '2026-01-01T00:00:00.000Z', deleted: false };
  const local = [{ ...base, title: 'local-new', updatedAt: '2026-01-03T00:00:00.000Z' }, { ...base, id: 'b', title: 'tie' }, { ...base, id: 'c' }];
  const remote = [{ ...base, title: 'remote-old', updatedAt: '2026-01-02T00:00:00.000Z' }, { ...base, id: 'b', title: 'remote-tie' }, { ...base, id: 'c', deleted: true, updatedAt: '2026-01-05T00:00:00.000Z' }, { ...base, id: 'd' }];
  const merged = Object.fromEntries(mergeItems(local, remote).map((i) => [i.id, i]));
  assert.strictEqual(merged.a.title, 'local-new');
  assert.strictEqual(merged.b.title, 'remote-tie');
  assert.strictEqual(merged.c.deleted, true);
  assert.ok(merged.d);
});

test('進行中と次の予定', () => {
  const items = [add('13:00', 'a', { end: '17:30' }), add('19:00', 'b')];
  const rows = forDate(items, '2026-11-22');
  const st = status(rows, 14 * 60);
  assert.deepStrictEqual([[...st.current], st.next], [[0], 1]);
});

test('終日の予定: 期間の全日に出て、時刻の一覧には入らない', () => {
  const trip = make({ date: '2026-12-30', endDate: '2026-01-02'.replace('2026', '2027'), allDay: true, title: '旅行', start: '09:00' });
  const one = make({ date: '2026-12-31', allDay: true, endDate: '2026-12-31', title: '大晦日' });
  assert.deepStrictEqual([trip.start, trip.endDate, one.endDate], ['', '2027-01-02', '']);
  const items = [trip, one, add('10:00', '会議')];
  assert.deepStrictEqual(dates(items), ['2026-11-22', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  assert.deepStrictEqual(allDayFor(items, '2026-12-31').map((i) => i.title), ['旅行', '大晦日']);
  assert.deepStrictEqual(allDayFor(items, '2027-01-03'), []);
  assert.strictEqual(forDate(items, '2026-12-30').length, 0);
});

test('古いApps Script（終日を知らない）の応答で、終日の設定が消えない', () => {
  const local = [{ id: 'a', title: 'x', allDay: true, endDate: '2026-12-23', updatedAt: '2026-01-01T00:00:00.000Z', deleted: false }];
  const remote = [{ id: 'a', title: 'x', updatedAt: '2026-01-01T00:00:00.000Z', deleted: false }];
  const [item] = mergeItems(local, remote);
  assert.deepStrictEqual([item.allDay, item.endDate], [true, '2026-12-23']);
});

test('終了時刻のない予定は、次の予定が始まるまで進行中', () => {
  const rows = forDate([add('09:00', 'a'), add('19:00', 'b')], '2026-11-22');
  assert.deepStrictEqual([...status(rows, 18 * 60).current], [0]);
  assert.deepStrictEqual([...status(rows, 19 * 60).current], [1]);
});
