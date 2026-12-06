// Имитация Google Apps Script для проверки логики сохранения (без настоящей таблицы и Диска)
const vm = require('vm'), fs = require('fs');

function makeEnv(scriptPath) {
  const state = { clock: 1_000_000, locksHeld: 0, lockTaken: 0, lockMax: 0, transcribeCalls: 0, uid: 0, fileSeq: 0 };
  const hooks = {}; // onAppendRow, onCreateFile — одноразовые вызовы «в середине» запроса
  const cache = {};

  class FSheet {
    constructor(name, header) { this.name = name; this.rows = [header.slice()]; }
    getLastRow() { return this.rows.length; }
    appendRow(r) {
      if (hooks.onAppendRow && this.name === hooks.onAppendSheet) { const h = hooks.onAppendRow; hooks.onAppendRow = null; h(); }
      this.rows.push(r.slice());
    }
    getRange(r, c, nr, nc) {
      const self = this;
      if (typeof r === 'string') return { setNumberFormat() {} };
      nr = nr || 1; nc = nc || 1;
      return {
        getValues() { const out = []; for (let i = 0; i < nr; i++) { const row = self.rows[r - 1 + i] || []; out.push(Array.from({ length: nc }, (_, j) => row[c - 1 + j] === undefined ? '' : row[c - 1 + j])); } return out; },
        setValues(v) { for (let i = 0; i < nr; i++) { self.rows[r - 1 + i] = self.rows[r - 1 + i] || []; for (let j = 0; j < nc; j++) self.rows[r - 1 + i][c - 1 + j] = v[i][j]; } },
        setValue(v) { self.rows[r - 1][c - 1] = v; },
        setRichTextValue(v) { self.rows[r - 1][c - 1] = v; },
        clearContent() { self.rows[r - 1][c - 1] = ''; },
        setNumberFormat() {},
      };
    }
    deleteRow(n) { this.rows.splice(n - 1, 1); }
    setFrozenRows() {} setColumnWidth() {}
    getParent() { return { getSpreadsheetTimeZone: () => 'UTC' }; }
  }
  const sheets = {};
  const getSheet = (name, header) => (sheets[name] = sheets[name] || new FSheet(name, header || ['x']));

  class FFolder {
    constructor(name) { this.name = name; this.files = []; this.id = 'fld' + (++state.uid); this.subs = []; }
    getId() { return this.id; }
    getFoldersByName(n) { const m = this.subs.filter(f => f.name === n); let i = 0; return { hasNext: () => i < m.length, next: () => m[i++] }; }
    createFolder(n) { const f = new FFolder(n); this.subs.push(f); return f; }
    getFiles() { const a = this.files.slice(); let i = 0; return { hasNext: () => i < a.length, next: () => a[i++] }; }
    createFile(blob) {
      if (hooks.onCreateFile) { const h = hooks.onCreateFile; hooks.onCreateFile = null; h(); }
      const id = 'file' + (++state.fileSeq);
      const file = { id, name: blob.name, desc: '', parents: [this], setSharing() {}, setDescription(d) { this.desc = d; }, getDescription() { return this.desc; },
        getName() { return this.name; }, setName(n) { this.name = n; }, getUrl() { return 'https://drive.google.com/file/d/' + id + '/view'; },
        getParents() { const a = this.parents.slice(); let i = 0; return { hasNext: () => i < a.length, next: () => a[i++] }; } };
      this.files.push(file); allFiles[id] = file; return file;
    }
    addFile(file) { if (!this.files.includes(file)) this.files.push(file); if (!file.parents.includes(this)) file.parents.push(this); }
    removeFile(file) { this.files = this.files.filter(f => f !== file); file.parents = file.parents.filter(p => p !== this); }
  }
  const allFiles = {};
  const rootFolders = [];

  const FakeDate = class extends Date { static now() { return state.clock; } };

  const ctx = {
    console, Date: FakeDate, JSON, Math, String, Number, Array, Object, RegExp, parseInt, isNaN, Error,
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ txt: t, setMimeType() { return this; }, getContent() { return this.txt; } }) },
    SpreadsheetApp: { openById: () => ({ getSheetByName: n => sheets[n] || null, insertSheet: n => getSheet(n, ['x']) }) },
    Utilities: {
      getUuid: () => 'uuid-' + (++state.uid).toString(16).padStart(8, '0'),
      formatDate: () => '01.01.2026 00:00:00.000',
      sleep: ms => { state.clock += ms; },
      base64Decode: s => Buffer.from(String(s).replace(/[^A-Za-z0-9+/=]/g, ''), 'base64'),
      newBlob: (bytes, type, name) => ({ bytes, type, name }),
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k === 'OPENAI_API_KEY' ? 'k' : null) }) },
    UrlFetchApp: { fetch: () => { state.transcribeCalls++; return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ text: 'распознано' }) }; } },
    LockService: { getScriptLock: () => ({
      waitLock() { if (state.locksHeld) throw new Error('Lock timeout'); state.locksHeld = 1; state.lockTaken++; },
      releaseLock() { state.locksHeld = 0; } }) },
    CacheService: { getScriptCache: () => ({ get: k => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
    DriveApp: {
      Access: { ANYONE_WITH_LINK: 1 }, Permission: { VIEW: 1 },
      getFoldersByName(n) { const m = rootFolders.filter(f => f.name === n); let i = 0; return { hasNext: () => i < m.length, next: () => m[i++] }; },
      createFolder(n) { const f = new FFolder(n); rootFolders.push(f); return f; },
      getFileById(id) { if (!allFiles[id]) throw new Error('нет файла ' + id); return allFiles[id]; },
    },
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(scriptPath, 'utf8'), ctx);
  // слой таблицы: вместо настоящих RichText-ячеек храним массивы ссылок
  vm.runInContext(`
    getOrCreateSheet = function(ss, name, header, wrapCols){ return __getSheet(name, header); };
    readCellLinks = function(sheet, row, col){ const v = (sheet.rows[row-1]||[])[col-1]; return Array.isArray(v) ? v.map(x=>({filename:x.filename,url:x.url})) : []; };
    buildMultiLinkCell = function(items){ return items.map(x=>({filename:x.filename,url:x.url})); };
    writePackCell = function(sheet,row,pack){ sheet.rows[row-1][1] = String(pack); };
    logVoiceNote = function(){ __voiceLogs.n++; };
  `, Object.assign(ctx, { __getSheet: getSheet, __voiceLogs: (state.voice = { n: 0 }) }));
  const post = o => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(o) } }).getContent());
  return { ctx, state, hooks, sheets, getSheet, post, cache, allFiles, rootFolders };
}
module.exports = { makeEnv };
