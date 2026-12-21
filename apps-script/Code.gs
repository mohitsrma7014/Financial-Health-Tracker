/**
 * FinPulse – Google Sheets backend (Google Apps Script)
 *
 * Setup:
 * 1. Create a new Google Sheet.
 * 2. Extensions → Apps Script → paste this whole file into Code.gs.
 * 3. Change API_KEY below to your own secret text.
 * 4. Deploy → New deployment → type "Web app"
 *      Execute as: Me      Who has access: Anyone
 * 5. Copy the Web app URL (ends with /exec) into the app's Settings page.
 *
 * Tabs (Incomes, Expenses, Loans, Savings, OneTime, Revisions, Payments, Deleted) and their columns
 * are created automatically the first time you save data.
 */

const API_KEY = 'change-me';   // <-- CHANGE THIS, and use the same key in the app
// Tabs the app may use. Any simple name (letters/digits) is accepted, so new app features
// that add a tab work without editing this script again. Other tabs in your sheet are never touched
// unless the app asks for them by name.
const DEFAULT_SHEETS = ['Incomes', 'Expenses', 'Loans', 'Savings', 'OneTime', 'Goals', 'Events', 'Receivables', 'Revisions', 'Payments', 'Deleted'];
const NAME_RE = /^[A-Za-z][A-Za-z0-9]{0,30}$/;
const SCRIPT_VERSION = 2;

function doGet(e) {
  return handle_(e && e.parameter ? e.parameter : {});
}

function doPost(e) {
  let body = {};
  try { body = JSON.parse(e.postData.contents); } catch (err) {}
  return handle_(body);
}

function handle_(p) {
  try {
    if (API_KEY && p.key !== API_KEY) throw new Error('Invalid API key');
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const action = p.action || 'getAll';

    if (action === 'ping') return json_({ ok: true, sheet: ss.getName(), version: SCRIPT_VERSION });

    if (action === 'getAll') {
      const data = {};
      const names = p.sheets ? String(p.sheets).split(',') : DEFAULT_SHEETS;
      names.forEach(function (n) { checkSheet_(n); data[n] = readSheet_(ss, n); });
      return json_({ ok: true, data: data });
    }

    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      if (action === 'upsert') {
        checkSheet_(p.sheet);
        if (!p.row || !p.row.id) throw new Error('Row with id is required');
        upsert_(ss, p.sheet, p.row);
        return json_({ ok: true });
      }
      if (action === 'delete') {
        checkSheet_(p.sheet);
        deleteRow_(ss, p.sheet, p.id);
        return json_({ ok: true });
      }
      if (action === 'replaceAll') {
        Object.keys(p.data || {}).forEach(function (n) { checkSheet_(n); replaceSheet_(ss, n, p.data[n] || []); });
        return json_({ ok: true });
      }
    } finally {
      lock.releaseLock();
    }
    throw new Error('Unknown action: ' + action);
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

/* ---------- helpers ---------- */

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function checkSheet_(name) {
  if (!NAME_RE.test(String(name))) throw new Error('Sheet not allowed: ' + name);
}

function getSheet_(ss, name) {
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(['id']);
    sh.setFrozenRows(1);
    sh.getRange('1:1').setFontWeight('bold');
  }
  return sh;
}

function headers_(sh) {
  const lc = sh.getLastColumn();
  if (lc === 0) { sh.appendRow(['id']); return ['id']; }
  return sh.getRange(1, 1, 1, lc).getValues()[0].map(String);
}

function ensureHeaders_(sh, keys) {
  let h = headers_(sh);
  const missing = keys.filter(function (k) { return h.indexOf(k) === -1; });
  if (missing.length) {
    sh.getRange(1, h.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
    h = h.concat(missing);
  }
  return h;
}

function readSheet_(ss, name) {
  const sh = ss.getSheetByName(name);
  if (!sh || sh.getLastRow() < 2) return [];
  const values = sh.getDataRange().getValues();
  const h = values[0].map(String);
  const idIdx = h.indexOf('id');
  const tz = ss.getSpreadsheetTimeZone();
  return values.slice(1)
    .filter(function (r) { return idIdx > -1 && r[idIdx] !== ''; })
    .map(function (r) {
      const o = {};
      h.forEach(function (k, i) {
        if (!k) return;
        let v = r[i];
        if (v instanceof Date) v = Utilities.formatDate(v, tz, 'yyyy-MM-dd');
        o[k] = v;
      });
      return o;
    });
}

function findRow_(sh, h, id) {
  const idCol = h.indexOf('id') + 1;
  const last = sh.getLastRow();
  if (last < 2 || idCol < 1) return -1;
  const ids = sh.getRange(2, idCol, last - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0]) === String(id)) return i + 2;
  }
  return -1;
}

function upsert_(ss, name, row) {
  const sh = getSheet_(ss, name);
  const h = ensureHeaders_(sh, Object.keys(row));
  const target = findRow_(sh, h, row.id);
  let existing = [];
  if (target > 0) existing = sh.getRange(target, 1, 1, h.length).getValues()[0];
  const line = h.map(function (k, i) {
    return row[k] !== undefined && row[k] !== null ? row[k] : (existing[i] !== undefined ? existing[i] : '');
  });
  if (target > 0) sh.getRange(target, 1, 1, h.length).setValues([line]);
  else sh.appendRow(line);
}

function deleteRow_(ss, name, id) {
  const sh = ss.getSheetByName(name);
  if (!sh) return;
  const target = findRow_(sh, headers_(sh), id);
  if (target > 0) sh.deleteRow(target);
}

function replaceSheet_(ss, name, rows) {
  const sh = getSheet_(ss, name);
  sh.clearContents();
  const keys = ['id'];
  rows.forEach(function (r) { Object.keys(r).forEach(function (k) { if (keys.indexOf(k) === -1) keys.push(k); }); });
  sh.getRange(1, 1, 1, keys.length).setValues([keys]).setFontWeight('bold');
  if (rows.length) {
    const out = rows.map(function (r) { return keys.map(function (k) { return r[k] !== undefined && r[k] !== null ? r[k] : ''; }); });
    sh.getRange(2, 1, out.length, keys.length).setValues(out);
  }
}
