// Видео у позиции и у пачки в приложении (v85.3+): node app_video_tests.js
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs');
const html = fs.readFileSync('/home/claude/inventory/index.html');
const srv = http.createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/html' }); s.end(html); }).listen(0);
const EXEC = 'https://script.google.com/macros/s/AKfycbyph9mWX7eqImQWwJWdaQVyFCZQ4VkPS5wUO7kCfTFTE6NIlmXsRqgdxL01Mu49hI2a4g/exec';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const J = o => ({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-range', 'access-control-allow-methods': 'PUT', 'access-control-expose-headers': 'Range' };
const MB = 1048576;
const FID = 'vid0000000001';
const VURL = n => 'https://drive.google.com/file/d/vidfile' + n + '/view';
const ROWS = [
  { pack: '001', num: 1, text: 'моя', qty: 1, photos: [], audioLinks: [], videoLinks: [VURL(1)], createdBy: 'ivan@test.app' },
  { pack: '001', num: 2, text: 'чужая', qty: 1, photos: [], audioLinks: [], videoLinks: [], createdBy: 'anna@test.app' },
  { pack: '001', num: null, comment: '', photos: [], audioLinks: [], videoLinks: [VURL(9)] },
];
(async () => {
  const browser = await chromium.launch();
  async function mk(o) {
    o = o || {};
    const ctx = await browser.newContext({ viewport: { width: 420, height: 800 } });
    const role = o.role || 'Оператор';
    const PROJ = [{ code: 'тест', name: 'First Project', role }];
    await ctx.addInitScript(a => { try { if (!localStorage.getItem('__seeded')) { localStorage.setItem('opis_auth_v1', JSON.stringify(a)); localStorage.setItem('opis_project_v1', 'тест'); localStorage.setItem('__seeded', '1'); } } catch (e) {} },
      { session: 'S.ONE', exp: Math.floor(Date.now() / 1000) + 86400 * 14, email: 'ivan@test.app', projects: PROJ });
    await ctx.addInitScript(() => { window.google = { accounts: { id: { initialize: () => {}, renderButton: () => {}, disableAutoSelect: () => {} } } }; });
    const page = await ctx.newPage();
    const log = { posts: [], puts: [], got: 0 };
    const up = { received: 0, failNext: 0, sessions: 0 };
    log.up = up;
    await page.route('https://accounts.google.com/**', r => r.abort());
    // «Диск»: принимает куски по Content-Range, отвечает 308 + Range, в конце 200 с ID файла
    await page.route('https://upload.fake/**', async route => {
      const req = route.request();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
      const cr = req.headers()['content-range'] || '';
      log.puts.push(cr);
      if (up.gone && /^bytes \*\//.test(cr)) { up.gone = false; up.received = 0; return route.fulfill({ status: 404, headers: CORS, body: '' }); }
      if (up.failNext > 0 && /^bytes \d+-/.test(cr)) { up.failNext--; return route.abort('failed'); }
      const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(cr);
      if (m) {
        if (Number(m[1]) !== up.received) return route.fulfill({ status: 400, headers: CORS, body: 'bad offset ' + m[1] + ' vs ' + up.received });
        up.received = Number(m[2]) + 1;
        if (up.received >= Number(m[3])) return route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify({ id: FID }) });
        return route.fulfill({ status: 308, headers: Object.assign({ Range: 'bytes=0-' + (up.received - 1) }, CORS), body: '' });
      }
      const t = /^bytes \*\/(\d+)$/.exec(cr);
      if (t && up.received >= Number(t[1])) return route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify({ id: FID }) });
      return route.fulfill({ status: 308, headers: Object.assign(up.received ? { Range: 'bytes=0-' + (up.received - 1) } : {}, CORS), body: '' });
    });
    await page.route(EXEC + '*', async route => {
      const req = route.request();
      if (req.method() === 'GET') { log.got++; return route.fulfill(J({ positions: o.rows || ROWS })); }
      let b; try { b = JSON.parse(req.postData()); } catch (e) { b = {}; }
      if (b.type === 'auth_check') { (log.auth = log.auth || []).push(b); return route.fulfill(J({ ok: true, email: 'ivan@test.app', projects: PROJ })); }
      log.posts.push(b);
      if (b.type === 'video_upload_start') { up.sessions++; return route.fulfill(J(o.start ? o.start(b, up) : { ok: true, uploadUrl: 'https://upload.fake/s' + up.sessions, chunkSize: 8 * MB })); }
      if (b.type === 'video_upload_done') return route.fulfill(J({ ok: true, url: VURL(100 + log.posts.length), name: 'x.mov', size: up.received }));
      return route.fulfill(J({ ok: true, photoUrls: [], audioUrls: [], videoUrls: b.videoLinks }));
    });
    await page.goto('http://localhost:' + srv.address().port + '/?p=001');
    await page.waitForTimeout(800);
    return { page, log, ctx, up };
  }
  const file = (size, name) => ({ name: name || 'IMG_8307.mov', mimeType: 'video/quicktime', buffer: Buffer.alloc(size, 1) });
  const vis = (p, sel) => p.evaluate(s => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none'; }, sel);
  const wait = async (page, fn, ms) => { const t = Date.now(); while (Date.now() - t < (ms || 15000)) { if (await page.evaluate(fn)) return true; await page.waitForTimeout(150); } return false; };

  console.log('V1 видео пачки: куски на Диск, подтверждение, ссылка в списке');
  { const { page, log, up, ctx } = await mk({});
    ok(await page.evaluate(() => APP_VERSION) === 'v85.3', 'версия v85.1');
    ok(await vis(page, '#addPackLibBtn') && !(await page.$('#packVideoAddBtn')), 'есть «Медиатека» пачки, отдельной кнопки «видео пачки» нет');
    await page.setInputFiles('#packLibInput', file(20 * MB));
    ok(await wait(page, () => document.querySelectorAll('#packVideoList a').length === 2), 'в списке пачки две ссылки (старая + новая)');
    const st = log.posts.find(p => p.type === 'video_upload_start');
    ok(st && st.kind === 'overall' && st.pack === '001' && st.size === 20 * MB && /^http/.test(st.origin) && st.filename === 'IMG_8307.mov', 'start: ' + JSON.stringify(st));
    ok(JSON.stringify(log.puts) === JSON.stringify(['bytes 0-8388607/20971520', 'bytes 8388608-16777215/20971520', 'bytes 16777216-20971519/20971520']), 'куски: ' + JSON.stringify(log.puts));
    const dn = log.posts.find(p => p.type === 'video_upload_done');
    ok(dn && dn.fileId === FID && dn.kind === 'overall' && dn.pack === '001', 'done: ' + JSON.stringify(dn));
    ok(await page.evaluate(() => videoUploads.length) === 0, 'загрузок в работе не осталось');
    await ctx.close(); }

  console.log('V2 обрыв связи на куске: докачка с места, без повтора начала');
  { const { page, log, up, ctx } = await mk({});
    // первый кусок проходит, на втором связь рвётся один раз
    const p1 = page.setInputFiles('#packLibInput', file(20 * MB));
    await wait(page, () => videoUploads.length && videoUploads[0].done >= 8388608, 10000);
    up.failNext = 1;
    await p1;
    ok(await wait(page, () => document.querySelectorAll('#packVideoList a').length === 2, 30000), 'загрузка всё равно закончилась');
    ok(up.received === 20 * MB, 'Диск принял ровно 20 МБ: ' + up.received);
    ok(log.puts.some(c => /^bytes \*\//.test(c)), 'после обрыва приложение спросило у Диска, сколько принято: ' + JSON.stringify(log.puts));
    ok(log.posts.filter(p => p.type === 'video_upload_done').length === 1, 'подтверждение одно');
    ok(log.posts.filter(p => p.type === 'video_upload_start').length === 1, 'сеанс открыт один раз (с нуля не начинали)');
    await ctx.close(); }

  console.log('V3 видео позиции: прикрепляется к карточке и уходит с сохранением позиции');
  { const { page, log, ctx } = await mk({});
    await page.evaluate(() => openSheetNew());
    const num = await page.evaluate(() => parseInt(document.getElementById('sheetNum').textContent));
    ok(await vis(page, '#sheetPhotoLibBtn') && !(await page.$('#sheetVideoAddBtn')), 'в карточке «Медиатека» есть, отдельной кнопки «видео» нет');
    await page.evaluate(() => { document.getElementById('posText').value = 'деталь с видео'; });
    await page.setInputFiles('#posLibInput', file(10 * MB));
    ok(await wait(page, () => sheetVideos.length === 1), 'видео прикреплено к карточке');
    const st = log.posts.find(p => p.type === 'video_upload_start');
    ok(st && st.kind === 'position' && st.posNum === num, 'start с номером позиции ' + num + ': ' + JSON.stringify(st));
    ok(log.posts.every(p => p.type !== 'position'), 'позиция ещё не отправлялась');
    await page.evaluate(() => saveSheet()); await page.waitForTimeout(700);
    const pp = log.posts.find(p => p.type === 'position');
    ok(pp && Array.isArray(pp.videoLinks) && pp.videoLinks.length === 1 && /drive\.google\.com/.test(pp.videoLinks[0]), 'позиция ушла с videoLinks: ' + JSON.stringify(pp && pp.videoLinks));
    await ctx.close(); }

  console.log('V4 открытая существующая позиция: видео видно, удаляется до сохранения, сохраняется списком');
  { const { page, log, ctx } = await mk({});
    await page.evaluate(() => openSheetEdit(positions.find(p => p.num === 1).id));
    ok(await page.evaluate(() => document.querySelectorAll('#sheetVideoList a').length) === 1, 'у позиции 1 одно видео в списке');
    await page.evaluate(() => removeSheetVideo(0)); await page.evaluate(() => runConfirmedAction());
    ok(await page.evaluate(() => sheetVideos.length) === 0, 'видео убрано из карточки');
    await page.evaluate(() => saveSheet()); await page.waitForTimeout(700);
    const pp = log.posts.find(p => p.type === 'position');
    ok(pp && Array.isArray(pp.videoLinks) && pp.videoLinks.length === 0, 'на сервер ушёл пустой videoLinks: ' + JSON.stringify(pp && pp.videoLinks));
    await ctx.close(); }

  console.log('V5 позиция без изменений видео, но с правкой текста: список видео не теряется');
  { const { page, log, ctx } = await mk({});
    await page.evaluate(() => openSheetEdit(positions.find(p => p.num === 1).id));
    await page.evaluate(() => { document.getElementById('posText').value = 'моя правка'; });
    await page.evaluate(() => saveSheet()); await page.waitForTimeout(700);
    const pp = log.posts.find(p => p.type === 'position');
    ok(pp && pp.videoLinks && pp.videoLinks.length === 1 && pp.videoLinks[0] === VURL(1), 'videoLinks сохранён: ' + JSON.stringify(pp && pp.videoLinks));
    // объект без поля videoLinks — поле в запрос не попадает
    await page.evaluate(() => sendPositionToServer('001', { num: 77, qty: 1, text: 'x', photos: [], audioClips: [] }));
    const p2 = log.posts.filter(p => p.type === 'position').pop();
    ok(p2.posNum === 77 && !('videoLinks' in p2), 'нет videoLinks у объекта → нет поля в запросе');
    await ctx.close(); }

  console.log('V6 Просмотр: видео видно и открывается, добавить и удалить нельзя');
  { const { page, ctx } = await mk({ role: 'Просмотр' });
    ok(!(await vis(page, '#addPackLibBtn')), 'у Просмотра «Медиатеки» пачки нет');
    ok(await page.evaluate(() => document.querySelectorAll('#packVideoList a').length) === 1, 'видео пачки в списке есть');
    ok(!(await vis(page, '#packVideoList .thumb-del')), 'удалять нельзя (× скрыт)');
    await page.evaluate(() => openSheetEdit(positions.find(p => p.num === 1).id));
    ok(!(await vis(page, '#sheetPhotoLibBtn')) && !(await vis(page, '#sheetVideoList .thumb-del')), 'в карточке нет ни «Медиатеки», ни ×');
    ok(await page.evaluate(() => document.querySelectorAll('#sheetVideoList a').length) === 1, 'ссылка на видео есть');
    await page.evaluate(() => startLibraryVideos([new File([new Uint8Array(10)], 'a.mov', { type: 'video/quicktime' })], 'overall'));
    ok(await page.evaluate(() => videoUploads.length) === 0, 'у Просмотра видео из Медиатеки не стартует');
    await ctx.close(); }

  console.log('V7 чужая позиция у Оператора: только чтение, видео не добавить');
  { const { page, ctx } = await mk({});
    await page.evaluate(() => openSheetEdit(positions.find(p => p.num === 2).id));
    ok(!(await vis(page, '#sheetPhotoLibBtn')), '«Медиатеки» в чужой позиции нет');
    await ctx.close(); }

  console.log('V8 удаление видео пачки: запрос на сервер');
  { const { page, log, ctx } = await mk({});
    await page.evaluate(() => askRemovePackVideo(packVideosArr[0])); await page.evaluate(() => runConfirmedAction());
    await page.waitForTimeout(500);
    const rm = log.posts.find(p => p.type === 'pack_video_remove');
    ok(rm && rm.pack === '001' && rm.url === VURL(9), 'pack_video_remove: ' + JSON.stringify(rm));
    ok(await page.evaluate(() => packVideosArr.length) === 0, 'из списка убрано');
    await ctx.close(); }

  console.log('V9 не вышло начать загрузку: показано, можно «Докачать»');
  { let tries = 0;
    const { page, log, ctx } = await mk({ start: (b, up) => (++tries === 1 ? { ok: false, error: 'Диск не открыл сеанс загрузки (код 500)' } : { ok: true, uploadUrl: 'https://upload.fake/s' + tries, chunkSize: 8 * MB }) });
    await page.setInputFiles('#packLibInput', file(10 * MB));
    ok(await wait(page, () => document.querySelectorAll('#packVideoList .vup.fail').length === 1), 'показана ошибка в списке');
    ok(/500/.test(await page.textContent('#packVideoList .vup.fail')), 'текст ошибки виден');
    await page.click('#packVideoList .vbtn');
    ok(await wait(page, () => document.querySelectorAll('#packVideoList a').length === 2, 15000), 'после «Докачать» загрузилось');
    await ctx.close(); }

  console.log('V10 без входа загрузка не стартует');
  { const { page, log, ctx } = await mk({});
    await page.evaluate(() => { auth = null; });
    await page.evaluate(() => { onVideoPicked({ target: { files: [new File([new Uint8Array(1000)], 'a.mov', { type: 'video/quicktime' })], value: '' } }, 'overall'); });
    await page.waitForTimeout(600);
    ok(!log.posts.some(p => p.type === 'video_upload_start'), 'запрос на загрузку не ушёл');
    ok(await page.evaluate(() => videoUploads.every(u => u.state === 'fail')), 'загрузка без входа не идёт, показана как неудачная');
    await ctx.close(); }

  console.log('V11 одна «Медиатека»: фото и видео в одном выборе расходятся по своим путям');
  { const { page, log, ctx } = await mk({});
    const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    const photosBefore = await page.evaluate(() => packPhotosArr.length);
    await page.setInputFiles('#packLibInput', [{ name: 'IMG_1.png', mimeType: 'image/png', buffer: PNG }, file(10 * MB, 'IMG_2.mov')]);
    ok(await wait(page, () => document.querySelectorAll('#packVideoList a').length === 2, 20000), 'видео загрузилось и появилось в списке');
    const st = log.posts.filter(p => p.type === 'video_upload_start');
    ok(st.length === 1 && st[0].filename === 'IMG_2.mov' && st[0].kind === 'overall', 'на загрузку ушло только видео: ' + JSON.stringify(st.map(x => x.filename)));
    ok(await page.evaluate(n => packPhotosArr.length === n + 1, photosBefore), 'фото добавилось как фото');
    await ctx.close(); }

  console.log('V12 видео из «Медиатеки» карточки: тот же путь, что и раньше');
  { const { page, log, ctx } = await mk({});
    await page.evaluate(() => openSheetNew());
    const num = await page.evaluate(() => parseInt(document.getElementById('sheetNum').textContent));
    await page.setInputFiles('#posLibInput', [file(5 * MB, 'IMG_3.mov')]);
    ok(await wait(page, () => sheetVideos.length === 1), 'видео прикреплено к карточке');
    const st = log.posts.find(p => p.type === 'video_upload_start');
    ok(st && st.kind === 'position' && st.posNum === num, 'start с номером позиции: ' + JSON.stringify(st));
    ok(await page.evaluate(() => sheetPhotos.length) === 0, 'как фото не добавилось');
    await ctx.close(); }

  console.log('V13 лимиты отдельные: 5 фото и 1 видео за выбор; второе видео можно выбрать повторно');
  { const { page, log, ctx } = await mk({});
    const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    const ph = i => ({ name: 'IMG_P' + i + '.png', mimeType: 'image/png', buffer: PNG });
    await page.evaluate(() => { window.__toasts = []; const _t = showToast; showToast = m => { window.__toasts.push(String(m)); return _t(m); }; });
    const before = await page.evaluate(() => packPhotosArr.length);
    await page.setInputFiles('#packLibInput', [ph(1), ph(2), ph(3), ph(4), ph(5), ph(6), file(20 * MB, 'IMG_V1.mov'), file(20 * MB, 'IMG_V2.mov')]);
    await page.waitForTimeout(700);
    ok(await page.evaluate(n => packPhotosArr.length === n + 5, before), 'фото: взято ровно 5 из 6');
    const st = log.posts.filter(p => p.type === 'video_upload_start');
    ok(st.length === 1 && st[0].filename === 'IMG_V1.mov', 'видео: стартовало только первое: ' + JSON.stringify(st.map(x => x.filename)));
    const toast = (await page.evaluate(() => window.__toasts)).join(' | ');
    ok(/фото: первые 5 из 6/.test(toast) && /видео: 1 из 2/.test(toast), 'сообщение про оба лимита');
    // второе видео отдельным выбором, пока первое ещё грузится
    await page.setInputFiles('#packLibInput', [file(10 * MB, 'IMG_V3.mov')]);
    await page.waitForTimeout(300);
    ok(log.posts.filter(p => p.type === 'video_upload_start').length === 2, 'второй выбор запустил вторую загрузку');
    await ctx.close(); }

  console.log('V14 «Выбрать файлы»: PDF и прочее не принимается ни как фото, ни как видео');
  { const { page, log, ctx } = await mk({});
    const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    await page.evaluate(() => { window.__toasts = []; const _t = showToast; showToast = m => { window.__toasts.push(String(m)); return _t(m); }; });
    const before = await page.evaluate(() => packPhotosArr.length);
    await page.setInputFiles('#packLibInput', [{ name: 'doc.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') }]);
    await page.waitForTimeout(500);
    ok(await page.evaluate(n => packPhotosArr.length === n, before), 'PDF не стал фото пачки');
    ok(log.posts.every(p => p.type !== 'pack_photo' && p.type !== 'video_upload_start'), 'на сервер ничего не ушло');
    ok((await page.evaluate(() => window.__toasts)).some(t => /не фото и не видео/.test(t)), 'сказано, что это не фото и не видео');
    await page.setInputFiles('#packLibInput', [{ name: 'doc.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') }, { name: 'IMG_9.png', mimeType: 'image/png', buffer: PNG }]);
    await page.waitForTimeout(700);
    ok(await page.evaluate(n => packPhotosArr.length === n + 1, before), 'вместе с PDF фото всё равно добавилось (одно)');
    await page.evaluate(() => openSheetNew());
    await page.setInputFiles('#posLibInput', [{ name: 'a.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('x') }]);
    await page.waitForTimeout(400);
    ok(await page.evaluate(() => sheetPhotos.length) === 0, 'в карточке позиции файл не принят');
    await ctx.close(); }

  console.log('R1 страницу закрыли посреди загрузки: после запуска докачивается с того же места, без нового сеанса');
  { const { page, log, up, ctx } = await mk({});
    await page.setInputFiles('#packLibInput', file(30 * MB, 'IMG_R1.mov'));
    ok(await wait(page, () => videoUploads.length && videoUploads[0].done >= 8388608, 15000), 'загрузка пошла');
    ok((await page.evaluate(() => dbVideoMetaAll())).length === 1, 'копия и запись о загрузке лежат в памяти телефона');
    await page.reload();
    ok(await wait(page, () => document.querySelectorAll('#packVideoList a').length === 2, 40000), 'после перезапуска загрузка закончилась');
    ok(up.received === 30 * MB, 'Диск принял ровно 30 МБ: ' + up.received);
    ok(log.posts.filter(p => p.type === 'video_upload_start').length === 1, 'новый сеанс не открывали');
    ok(log.posts.filter(p => p.type === 'video_upload_done').length === 1, 'подтверждение одно');
    ok(log.puts.some(c => /^bytes \*\//.test(c)), 'приложение спросило у Диска, сколько принято');
    ok((await page.evaluate(() => dbVideoMetaAll())).length === 0, 'после подтверждения копия с телефона удалена');
    await ctx.close(); }

  console.log('R2 видео позиции после перезапуска: цепляется к сохранённой позиции и отправляется');
  { const { page, log, up, ctx } = await mk({});
    await page.evaluate(() => openSheetEdit(positions.find(p => p.num === 1).id));
    await page.setInputFiles('#posLibInput', file(20 * MB, 'IMG_R2.mov'));
    ok(await wait(page, () => videoUploads.length && videoUploads[0].done >= 8388608, 15000), 'загрузка пошла');
    await page.evaluate(() => { saveViewState(null); });
    await page.reload();
    ok(await wait(page, () => (positions.find(p => p.num === 1) || {}).videoLinks && positions.find(p => p.num === 1).videoLinks.length === 2, 40000), 'у позиции 1 стало два видео');
    await page.waitForTimeout(500);
    const pp = log.posts.filter(p => p.type === 'position').pop();
    ok(pp && pp.posNum === 1 && pp.videoLinks.length === 2, 'позиция отправлена с двумя ссылками: ' + JSON.stringify(pp && pp.videoLinks));
    ok(up.received === 20 * MB, 'Диск принял 20 МБ');
    await ctx.close(); }

  console.log('R3 адрес загрузки на Диске истёк: начинаем заново, ролик не пропадает');
  { const { page, log, up, ctx } = await mk({});
    await page.setInputFiles('#packLibInput', file(20 * MB, 'IMG_R3.mov'));
    ok(await wait(page, () => videoUploads.length && videoUploads[0].done >= 8388608, 15000), 'загрузка пошла');
    up.gone = true;
    await page.reload();
    ok(await wait(page, () => document.querySelectorAll('#packVideoList a').length === 2, 40000), 'после перезапуска всё равно загрузилось');
    ok(log.posts.filter(p => p.type === 'video_upload_start').length === 2, 'открыт новый сеанс');
    ok(up.received === 20 * MB, 'Диск принял 20 МБ целиком: ' + up.received);
    await ctx.close(); }

  console.log('R4 на телефоне не хватает места для копии: видим сообщение, загрузка идёт без копии');
  { const { page, log, ctx } = await mk({});
    await page.evaluate(() => { window.__toasts = []; const _t = showToast; showToast = m => { window.__toasts.push(String(m)); return _t(m); }; dbVideoSave = async () => false; });
    await page.setInputFiles('#packLibInput', file(10 * MB, 'IMG_R4.mov'));
    ok(await wait(page, () => document.querySelectorAll('#packVideoList a').length === 2, 20000), 'видео всё равно загрузилось');
    ok((await page.evaluate(() => window.__toasts)).some(t => /не хватило места/.test(t)), 'сказано про нехватку места');
    ok((await page.evaluate(() => dbVideoMetaAll())).length === 0, 'записи о копии нет');
    await ctx.close(); }

  console.log('R5 чужая запись и остановка: чужой ролик не трогаем, остановленный удаляем');
  { const { page, ctx } = await mk({});
    await page.evaluate(async () => {
      const db = await openVideoDB();
      await new Promise(r => { const tx = db.transaction(['meta', 'blob'], 'readwrite');
        tx.objectStore('meta').put({ key: 'other1', email: 'other@test.app', project: 'тест', kind: 'overall', pack: '001', name: 'x.mov', mime: 'video/quicktime', total: 4, url: '', fileId: '', ts: Date.now() });
        tx.objectStore('blob').put({ key: 'other1', blob: new Blob([new Uint8Array(4)]) });
        tx.oncomplete = r; });
      await resumeSavedVideos();
    });
    ok(await page.evaluate(() => videoUploads.length) === 0, 'чужое видео не запущено');
    ok((await page.evaluate(() => dbVideoMetaAll())).some(r => r.key === 'other1'), 'запись чужого видео осталась');
    // остановка своей загрузки удаляет копию
    await page.setInputFiles('#packLibInput', file(20 * MB, 'IMG_R5.mov'));
    ok(await wait(page, () => videoUploads.length && !videoUploads[0].saving, 10000), 'своя загрузка началась');
    await page.evaluate(() => cancelVideoUpload(videoUploads[0]));
    await page.waitForTimeout(500);
    const left = await page.evaluate(() => dbVideoMetaAll());
    ok(left.length === 1 && left[0].key === 'other1', 'остановленная запись удалена, чужая на месте');
    await ctx.close(); }

  console.log('J1 «открыл проект»: при запуске уходит один запрос с opened и проектом');
  { const { page, log, ctx } = await mk({});
    await page.waitForTimeout(500);
    const opened = (log.auth || []).filter(b => b.opened === true);
    ok(opened.length === 1 && opened[0].project === 'тест' && opened[0].session === 'S.ONE', 'один запрос opened: ' + JSON.stringify(opened));
    await page.evaluate(() => { lastAuthCheck = 0; return authCheck(true); });
    ok((log.auth || []).filter(b => b.opened === true).length === 1, 'обычная проверка пропуска opened не шлёт');
    await ctx.close(); }

  await browser.close(); srv.close();
  console.log(fails ? '\nПРОВАЛЕНО: ' + fails : '\nВСЕ ТЕСТЫ ПРОШЛИ');
  process.exit(fails ? 1 : 0);
})();
