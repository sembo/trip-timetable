// 旅の予定アプリ用の同期API。スプレッドシートに紐づけて使う（セットアップは apps-script/README.md）。
// アプリが全予定を POST し、ここでシートの内容とマージして、マージ結果を返す。

const SHEET_NAME = '予定';
const COLS = ['id', 'date', 'start', 'end', 'title', 'place', 'url', 'note', 'updatedAt', 'deleted', 'endDate', 'allDay'];
const HEADERS = ['id', '日付', '開始', '終了', '内容', '場所', 'URL', 'メモ', '更新日時', '削除', '終日の最終日', '終日'];

function doGet() {
  return json({ ok: true, message: 'itinerary api' });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const body = JSON.parse(e.postData.contents);
    const token = PropertiesService.getScriptProperties().getProperty('TOKEN');
    if (!token || body.token !== token) return json({ ok: false, error: 'unauthorized' });

    const sheet = getSheet();
    const merged = merge(readItems(sheet), Array.isArray(body.items) ? body.items : []);
    writeItems(sheet, merged);
    return json({ ok: true, items: merged });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

// シートを手で編集したら、その行の更新日時を進める（アプリ側に新しい内容として伝わる）。
function onEdit(e) {
  const range = e.range;
  const sheet = range.getSheet();
  if (sheet.getName() !== SHEET_NAME || range.getLastRow() < 2) return;
  const stamp = COLS.indexOf('updatedAt') + 1;
  if (range.getColumn() <= stamp && stamp <= range.getLastColumn()) return;
  const first = Math.max(range.getRow(), 2);
  const rows = range.getLastRow() - first + 1;
  const now = new Date().toISOString();
  sheet.getRange(first, stamp, rows, 1).setValues(Array.from({ length: rows }, () => [now]));
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function getSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// セルが日付/時刻として解釈されていても、アプリが使う文字列に直す。
function text(value, col, tz) {
  if (value instanceof Date) {
    if (col === 'date' || col === 'endDate') return Utilities.formatDate(value, tz, 'yyyy-MM-dd');
    if (col === 'start' || col === 'end') return Utilities.formatDate(value, tz, 'HH:mm');
    return value.toISOString();
  }
  let s = String(value === null || value === undefined ? '' : value).trim();
  if ((col === 'start' || col === 'end') && /^\d{1,2}:\d{2}/.test(s)) {
    s = s.replace(/^(\d):/, '0$1:').slice(0, 5);
  }
  return s;
}

function readItems(sheet) {
  const last = sheet.getLastRow();
  if (last < 2) return [];
  const tz = sheet.getParent().getSpreadsheetTimeZone();
  const now = new Date().toISOString();
  const items = [];
  sheet.getRange(2, 1, last - 1, COLS.length).getValues().forEach((row) => {
    if (row.every((c) => c === '' || c === null)) return;
    const item = {};
    COLS.forEach((col, i) => (item[col] = text(row[i], col, tz)));
    item.deleted = item.deleted.toUpperCase() === 'TRUE';
    item.allDay = item.allDay.toUpperCase() === 'TRUE';
    // 手で追加された行には id と更新日時を補う
    if (!item.id) item.id = Utilities.getUuid();
    if (!item.updatedAt) item.updatedAt = now;
    items.push(item);
  });
  return items;
}

// id ごとに updatedAt の新しい方を残す。同時刻ならシート側を残す。
function merge(existing, incoming) {
  const byId = {};
  existing.forEach((i) => (byId[i.id] = i));
  incoming.forEach((i) => {
    if (!i || !i.id) return;
    const cur = byId[i.id];
    if (!cur || String(cur.updatedAt) < String(i.updatedAt)) byId[i.id] = i;
  });
  return Object.keys(byId).map((id) => byId[id]);
}

function writeItems(sheet, items) {
  items.sort((a, b) => (a.date + (a.start || (a.allDay ? '00:00' : a.end || '99:99'))).localeCompare(b.date + (b.start || (b.allDay ? '00:00' : b.end || '99:99'))));
  const width = COLS.length;
  sheet.getRange(1, 1, 1, width).setValues([HEADERS]).setFontWeight('bold'); // 列を足した古いシートの見出しも更新する
  const old = Math.max(sheet.getLastRow() - 1, 0);
  const range = sheet.getRange(2, 1, Math.max(items.length, old, 1), width);
  range.clearContent();
  if (!items.length) return;
  const target = sheet.getRange(2, 1, items.length, width);
  target.setNumberFormat('@'); // 日付・時刻を自動変換させない
  target.setValues(items.map((i) => COLS.map((c) => (c === 'deleted' || c === 'allDay' ? (i[c] ? 'TRUE' : '') : String(i[c] === undefined ? '' : i[c])))));
}
