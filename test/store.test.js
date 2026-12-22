const test = require('node:test');
const assert = require('node:assert');
const { make, mergeItems, dates, forDate, status } = require('../store.js');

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
