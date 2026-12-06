// Имитация Google Apps Script для проверки логики сохранения (без настоящей таблицы и Диска)
const vm = require('vm'), fs = require('fs');

function makeEnv(scriptPath, opts) {
  opts = opts || {};
  const state = { clock: 1_000_000, locksHeld: 0, lockTaken: 0, lockMax: 0, transcribeCalls: 0, uid: 0, fileSeq: 0, tokenCalls: 0, adminCreated: 0 };
  const tokens = {};   // строка токена -> что вернёт tokeninfo (или отсутствует — ответ 400)
  const props = {};    // свойства скрипта
  const adminBooks = {}; // id -> имитация созданной таблицы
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
      if (typeof r === 'string') return { setNumberFormat() {}, setFormula(f) { (self.formulas = self.formulas || {})[r] = f; }, setDataValidation(v) { (self.validations = self.validations || {})[r] = v; }, a1: r };
      nr = nr || 1; nc = nc || 1;
      return {
        getRichTextValues() { return this.getValues(); },
        getValues() { const out = []; for (let i = 0; i < nr; i++) { const row = self.rows[r - 1 + i] || []; out.push(Array.from({ length: nc }, (_, j) => row[c - 1 + j] === undefined ? '' : row[c - 1 + j])); } return out; },
        setValues(v) { for (let i = 0; i < nr; i++) { self.rows[r - 1 + i] = self.rows[r - 1 + i] || []; for (let j = 0; j < nc; j++) self.rows[r - 1 + i][c - 1 + j] = v[i][j]; } },
        getValue() { const row = self.rows[r - 1] || []; return row[c - 1] === undefined ? '' : row[c - 1]; },
        setValue(v) { self.rows[r - 1] = self.rows[r - 1] || []; self.rows[r - 1][c - 1] = v; },
        setRichTextValue(v) { self.rows[r - 1][c - 1] = v; },
        clearContent() { self.rows[r - 1][c - 1] = ''; },
        setNumberFormat() {},
      };
    }
    deleteRow(n) { this.rows.splice(n - 1, 1); }
    getLastColumn() { return this.rows.reduce((m, r) => Math.max(m, r.length), 0); }
    setName(n) { this.name = n; }
    setFrozenRows() {} setColumnWidth() {}
    getParent() { return { getSpreadsheetTimeZone: () => 'UTC' }; }
  }
  const sheets = {};
  const getSheet = (name, header, ss) => {
    if (ss && ss.sheets && ss.id && ss.id.startsWith('admin-')) { let sh = ss.sheets.find(x => x.name === name); if (!sh) { sh = new FSheet(name, header || ['x']); ss.sheets.push(sh); } return sh; }
    return (sheets[name] = sheets[name] || new FSheet(name, header || ['x']));
  };

  class FFolder {
    constructor(name, parent) { this.name = name; this.files = []; this.id = 'fld' + (++state.uid); this.subs = []; this.parent = parent || null; }
    getParents() { const a = this.parent ? [this.parent] : []; let i = 0; return { hasNext: () => i < a.length, next: () => a[i++] }; }
    getId() { return this.id; }
    getFoldersByName(n) { const m = this.subs.filter(f => f.name === n); let i = 0; return { hasNext: () => i < m.length, next: () => m[i++] }; }
    createFolder(n) { const f = new FFolder(n, this); this.subs.push(f); allFolders[f.id] = f; return f; }
    getFiles() { const a = this.files.slice(); let i = 0; return { hasNext: () => i < a.length, next: () => a[i++] }; }
    createFile(blob) {
      if (hooks.onCreateFile) { const h = hooks.onCreateFile; hooks.onCreateFile = null; h(); }
      const id = 'file' + (++state.fileSeq);
      const file = { id, name: blob.name, desc: '', parents: [this], setSharing(a, b) { this.shared = [a, b]; }, getSize() { return 5 * 1048576; }, setDescription(d) { this.desc = d; }, getDescription() { return this.desc; },
        getName() { return this.name; }, setName(n) { this.name = n; }, getMimeType() { return this.mime || 'video/quicktime'; }, getUrl() { return 'https://drive.google.com/file/d/' + id + '/view'; },
        getParents() { const a = this.parents.slice(); let i = 0; return { hasNext: () => i < a.length, next: () => a[i++] }; } };
      this.files.push(file); allFiles[id] = file; return file;
    }
    addFile(file) { if (!this.files.includes(file)) this.files.push(file); if (!file.parents.includes(this)) file.parents.push(this); }
    removeFile(file) { this.files = this.files.filter(f => f !== file); file.parents = file.parents.filter(p => p !== this); }
  }
  const allFiles = {};
  const bookFiles = {};
  const rootFolders = [];
  const allFolders = {};
  const ROOTF = new FFolder('Мой диск'); ROOTF.id = 'root';

  const FakeDate = class extends Date { static now() { return state.clock; } };

  const ctx = {
    console, Date: FakeDate, JSON, Math, String, Number, Array, Object, RegExp, parseInt, isNaN, Error,
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ txt: t, setMimeType() { return this; }, getContent() { return this.txt; } }) },
    SpreadsheetApp: {
      newDataValidation: () => { const v = {}; const b = { requireValueInList: (l) => { v.list = l; return b; }, requireValueInRange: (r) => { v.range = r.a1; return b; }, setAllowInvalid: () => b, build: () => v }; return b; },
      openById: id => {
        if (adminBooks[id]) return adminBooks[id];
        if (String(id).startsWith('admin-')) throw new Error('нет таблицы ' + id);
        return { getId: () => id, getSheetByName: n => sheets[n] || null, insertSheet: n => getSheet(n, ['x']) };
      },
      create: title => {
        state.adminCreated++;
        const id = 'admin-' + state.adminCreated;
        const sh = new FSheet('Лист1', []); sh.rows = [];
        const book = { id, title, created: new Date(1e12 + state.adminCreated * 1000), sheets: [sh], getId: () => id, getSheets: () => book.sheets,
          getSheetByName: n => book.sheets.find(x => x.name === n) || null, insertSheet: n => { const x = new FSheet(n, []); x.rows = []; book.sheets.push(x); return x; } };
        adminBooks[id] = book;
        bookFiles[id] = { id, name: title, parents: [ROOTF], getParents() { const a = this.parents.slice(); let i = 0; return { hasNext: () => i < a.length, next: () => a[i++] }; }, moveTo(folder) { this.parents = [folder]; folder.files.push(this); book.folder = folder; } };
        return book;
      },
    },
    Session: { getEffectiveUser: () => ({ getEmail: () => { if (opts.ownerThrows) throw new Error('Нет разрешения на вызов Session.getEffectiveUser'); return opts.ownerEmpty ? '' : 'owner@test.app'; } }) },
    Utilities: {
      getUuid: () => 'uuid-' + (++state.uid).toString(16).padStart(8, '0'),
      formatDate: () => '01.01.2026 00:00:00.000',
      sleep: ms => { state.clock += ms; },
      base64Decode: s => Buffer.from(String(s).replace(/[^A-Za-z0-9+/=]/g, ''), 'base64'),
      newBlob: (bytes, type, name) => ({ bytes, type, name, getDataAsString: () => Buffer.from(bytes).toString('utf8') }),
      computeHmacSha256Signature: (val, key) => Array.from(require('crypto').createHmac('sha256', String(key)).update(String(val)).digest()),
      base64DecodeWebSafe: s => Array.from(Buffer.from(String(s), 'base64url')),
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (alg, str) => Array.from(require('crypto').createHash('sha256').update(String(str)).digest()),
      base64EncodeWebSafe: bytes => Buffer.from(bytes).toString('base64url'),
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k === 'OPENAI_API_KEY' ? 'k' : (k in props ? props[k] : null)), setProperty: (k, v) => { props[k] = v; } }) },
    ScriptApp: { getOAuthToken: () => 'oauth-fake' },
    UrlFetchApp: { fetch: (url, opts) => {
      if (String(url).indexOf('upload/drive/v3/files') !== -1) {
        (state.uploadStarts = state.uploadStarts || []).push({ url, opts });
        const code = state.uploadCode || 200;
        return { getResponseCode: () => code, getAllHeaders: () => (code === 200 ? { Location: 'https://upload.fake/sess' + (++state.uid) } : {}), getContentText: () => (code === 200 ? '' : '{"error":"x"}') };
      }
      if (String(url).indexOf('oauth2.googleapis.com/tokeninfo') !== -1) {
        state.tokenCalls++;
        const tok = decodeURIComponent(String(url).split('id_token=')[1]);
        const t = tokens[tok];
        if (!t) return { getResponseCode: () => 400, getContentText: () => '{"error":"invalid_token"}' };
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify(t) };
      }
      state.transcribeCalls++; return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ text: 'распознано' }) }; } },
    LockService: { getScriptLock: () => ({
      waitLock() { if (state.locksHeld) throw new Error('Lock timeout'); state.locksHeld = 1; state.lockTaken++; },
      releaseLock() { state.locksHeld = 0; } }) },
    CacheService: { getScriptCache: () => ({ get: k => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = v; }, remove: k => { delete cache[k]; } }) },
    DriveApp: {
      Access: { ANYONE_WITH_LINK: 1 }, Permission: { VIEW: 1 },
      getFoldersByName(n) { const m = rootFolders.filter(f => f.name === n); let i = 0; return { hasNext: () => i < m.length, next: () => m[i++] }; },
      createFolder(n) { const f = new FFolder(n, ROOTF); rootFolders.push(f); allFolders[f.id] = f; return f; },
      getRootFolder() { return ROOTF; },
      getFolderById(id) { if (!allFolders[id]) throw new Error('нет папки ' + id); return allFolders[id]; },
      getFilesByName(n) { const m = Object.values(adminBooks).filter(b => b.title === n).map(b => ({ getId: () => b.id, getDateCreated: () => b.created })); let i = 0; return { hasNext: () => i < m.length, next: () => m[i++] }; },
      getFileById(id) { const f = allFiles[id] || bookFiles[id]; if (!f) throw new Error('нет файла ' + id); return f; },
    },
  };
  vm.createContext(ctx);
  let source = fs.readFileSync(scriptPath, 'utf8');
  if (opts.transform) source = opts.transform(source);
  else source = source.replace('const AUTH_REQUIRED = true;', 'const AUTH_REQUIRED = false;'); // тесты без входа идут с выключенным переключателем
  vm.runInContext(source, ctx);
  // слой таблицы: вместо настоящих RichText-ячеек храним массивы ссылок
  vm.runInContext(`
    getOrCreateSheet = function(ss, name, header, wrapCols){ return __getSheet(name, header, ss); };
    linksFromRichText = function(v){ return Array.isArray(v) ? v.map(x=>x.url) : []; };
    readCellLinks = function(sheet, row, col){ const v = (sheet.rows[row-1]||[])[col-1]; return Array.isArray(v) ? v.map(x=>({filename:x.filename,url:x.url})) : []; };
    buildMultiLinkCell = function(items){ return items.map(x=>({filename:x.filename,url:x.url})); };
    writePackCell = function(sheet,row,pack){ sheet.rows[row-1][1] = String(pack); };
    logVoiceNote = function(){ __voiceLogs.n++; };
  `, Object.assign(ctx, { __getSheet: getSheet, __voiceLogs: (state.voice = { n: 0 }) }));
  const post = o => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(Object.assign({ project: 'тест' }, o)) } }).getContent());
  const get = params => JSON.parse(ctx.doGet({ parameter: Object.assign({ project: 'тест' }, params || {}) }).getContent());
  // выдать токен: возвращает строку токена, которую «примет» tokeninfo
  const mkToken = (email, extra) => { const tok = 'tok-' + email + '-' + (++state.uid); tokens[tok] = Object.assign({ aud: '405482906699-mi9cp7c36qgi5vemsrgg4886goisapls.apps.googleusercontent.com', iss: 'https://accounts.google.com', email, email_verified: 'true', exp: String(Math.floor(state.clock / 1000) + 3600) }, extra || {}); return tok; };
  const adminAccess = () => { const id = props.ADMIN_SHEET_ID; return id ? adminBooks[id].getSheetByName('доступ') : null; };
  const adminProjects = () => { const id = props.ADMIN_SHEET_ID; return id ? adminBooks[id].getSheetByName('проекты') : null; };
  // таблица данных проекта (книга) и её лист; для «тест» — общий набор sheets
  const projectRow = code => { const pr = adminProjects(); return pr ? pr.rows.slice(1).find(r => String(r[0]).toLowerCase() === String(code).toLowerCase()) : null; };
  const projectSheet = (code, name) => { const r = projectRow(code); if (!r || !r[4]) return null; if (r[4] === '1-6puhd5eem-11dWfMulEeI8Ws0Ho-TbwIs6AMR-TP6g') return sheets[name] || null; const b = adminBooks[r[4]]; return b ? (b.getSheetByName(name)) : null; };
  const addProject = (code, name, folderName) => { adminProjects().rows.push([code, name, folderName || '', '', '']); delete cache['prj:v1']; };
  return { ctx, state, hooks, sheets, getSheet, post, get, cache, allFiles, allFolders, rootFolders, tokens, props, mkToken, adminAccess, adminProjects, projectRow, projectSheet, addProject, adminBooks, bookFiles, ROOTF };
}
module.exports = { makeEnv };
