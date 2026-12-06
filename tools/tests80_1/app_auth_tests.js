// Вход и роли в приложении (v82+): node app_auth_tests.js
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs');
const html = fs.readFileSync('/home/claude/inventory/index.html');
const srv = http.createServer((q, s) => { s.writeHead(200, { 'content-type': 'text/html' }); s.end(html); }).listen(0);
const EXEC = 'https://script.google.com/macros/s/AKfycbyph9mWX7eqImQWwJWdaQVyFCZQ4VkPS5wUO7kCfTFTE6NIlmXsRqgdxL01Mu49hI2a4g/exec';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const J = o => ({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
const ROWS = [
  { pack: '001', num: 1, text: 'моя', qty: 1, photos: [], audioLinks: [], createdBy: 'ivan@test.app' },
  { pack: '001', num: 2, text: 'чужая', qty: 1, photos: [], audioLinks: [], createdBy: 'anna@test.app' },
  { pack: '001', num: 3, text: 'старая', qty: 1, photos: [], audioLinks: [], createdBy: '' },
];
(async () => {
  const browser = await chromium.launch();
  async function mk(o) {
    o = o || {};
    const ctx = await browser.newContext({ viewport: { width: 420, height: 800 } });
    const role = (o.auth && o.auth.role) || 'Редактор';
    const PROJ = o.projects || [{ code: 'тест', name: 'First Project', role }];
    if (o.auth) await ctx.addInitScript(a => { try { if (!localStorage.getItem('__seeded')) { localStorage.setItem('opis_auth_v1', JSON.stringify(a.auth)); if (a.choice) localStorage.setItem('opis_project_v1', a.choice); localStorage.setItem('__seeded', '1'); } } catch (e) {} },
      { auth: Object.assign({ session: 'S.ONE', exp: Math.floor(Date.now() / 1000) + 86400 * 14, email: 'ivan@test.app', projects: PROJ }, o.auth, { role: undefined }), choice: o.choice === undefined ? PROJ[0].code : o.choice });
    // поддельный Google: запоминает callback, рисует кнопку
    await ctx.addInitScript(() => { window.google = { accounts: { id: { initialize: c => { window.__gcb = c.callback; }, renderButton: el => { el.innerHTML = '<button id="fakeG">G</button>'; }, disableAutoSelect: () => {} } } }; });
    const page = await ctx.newPage();
    const log = { posts: [], gets: [], auth: [] };
    await page.route('https://accounts.google.com/**', r => r.abort());
    await page.route(EXEC + '*', async route => {
      const req = route.request();
      if (req.method() === 'GET') { log.gets.push(req.url()); return route.fulfill(J(o.get ? o.get(req.url(), log) : { positions: ROWS })); }
      let b; try { b = JSON.parse(req.postData()); } catch (e) { b = {}; }
      if (b.type === 'auth_login' || b.type === 'auth_check') { log.auth.push(b); if (o.authAbort) return route.abort(); return route.fulfill(J(o.authReply ? o.authReply(b, log) : (b.type === 'auth_check' ? { ok: true, email: 'ivan@test.app', projects: PROJ } : { ok: true, email: 'ivan@test.app', projects: PROJ, session: 'S.NEW', sessionExp: Math.floor(Date.now() / 1000) + 86400 * 14 }))); }
      log.posts.push(b);
      return route.fulfill(J(o.post ? o.post(b, log) : { ok: true, photoUrls: [], audioUrls: [] }));
    });
    await page.goto('http://localhost:' + srv.address().port + (o.url || '/?p=001'));
    await page.waitForTimeout(700);
    return { page, log, ctx };
  }
  const overlayOpen = p => p.evaluate(() => document.getElementById('authOverlay').classList.contains('open'));
  const vis = (p, sel) => p.evaluate(s => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'; }, sel);

  console.log('L1 без входа: экран входа, на сервер ничего не уходит');
  { const { page, log, ctx } = await mk({});
    ok(await overlayOpen(page), 'экран входа показан');
    ok(/Вход/.test(await page.textContent('#authTitle')), 'заголовок «Вход»');
    ok(log.gets.length === 0 && log.posts.length === 0 && log.auth.length === 0, 'запросов нет');
    const r = await page.evaluate(() => sendToServer({ type: 'position', pack: '001', posNum: 9, qty: 1, text: 'x', comment: '', photos: [], audioClips: [] }));
    ok(!r.ok && r.code === 'auth' && log.posts.length === 0, 'отправка без входа отказывает локально');
    await page.evaluate(() => retryPendingSaves()); await page.waitForTimeout(200);
    ok(log.posts.length === 0, 'очередь без входа не уходит');
    ok(await vis(page, '#authGbtn'), 'кнопка Google есть');
    await ctx.close(); }

  console.log('L2 вход: токен Google → пропуск, дальше всё с пропуском');
  { const { page, log, ctx } = await mk({});
    await page.waitForSelector('#fakeG');
    await page.evaluate(() => window.__gcb({ credential: 'GTOKEN' }));
    await page.waitForTimeout(900);
    ok(log.auth.filter(b => b.type === 'auth_login').length === 1 && log.auth[0].type === 'auth_login' && log.auth[0].idToken === 'GTOKEN', 'ушёл auth_login с токеном Google');
    ok(log.auth.filter(b => b.opened === true).length === 1 && log.auth.filter(b => b.opened === true)[0].project === 'тест', 'после входа ушла одна запись «открыл проект»');
    ok(!(await overlayOpen(page)), 'экран входа закрылся');
    const st = await page.evaluate(() => JSON.parse(localStorage.getItem('opis_auth_v1')));
    ok(st && st.session === 'S.NEW' && st.email === 'ivan@test.app' && st.projects[0].role === 'Редактор', 'пропуск сохранён: ' + JSON.stringify(st));
    ok(log.gets.length > 0 && log.gets.every(u => /session=S\.NEW/.test(u) && !/idToken/.test(u)), 'чтение идёт с пропуском');
    ok(/ivan/.test(await page.textContent('#userChip')) && /Редактор/.test(await page.textContent('#userChip')), 'метка почты и роли');
    await page.evaluate(() => sendToServer({ type: 'position', pack: '001', posNum: 9, qty: 1, text: 'x', comment: '', photos: [], audioClips: [] }));
    ok(log.posts.length === 1 && log.posts[0].session === 'S.NEW' && !log.posts[0].idToken, 'запись идёт с пропуском, без токена Google');
    await ctx.close(); }

  console.log('L3 почты нет в списке: «Нет доступа», пропуск не сохраняется');
  { const { page, log, ctx } = await mk({ authReply: b => ({ ok: true, email: 'x@y.com', projects: [], noAccess: true }) });
    await page.waitForSelector('#fakeG');
    await page.evaluate(() => window.__gcb({ credential: 'T' })); await page.waitForTimeout(600);
    ok(await overlayOpen(page) && /Нет доступа/.test(await page.textContent('#authTitle')), 'экран «Нет доступа»');
    ok(/x@y\.com/.test(await page.textContent('#authText')), 'показана почта');
    ok(await page.evaluate(() => localStorage.getItem('opis_auth_v1')) === null, 'пропуск не сохранён');
    ok(log.gets.length === 0, 'данные не читались');
    await ctx.close(); }

  console.log('L4 сервер не узнал пропуск: вход заново, очередь не теряется');
  { let reject = true;
    const { page, log, ctx } = await mk({ auth: {}, post: (b) => reject ? { ok: false, code: 'auth', error: 'пропуск просрочен' } : { ok: true, photoUrls: [], audioUrls: [] } });
    const r = await page.evaluate(() => sendToServer({ type: 'position', pack: '001', posNum: 9, qty: 1, text: 'x', comment: '', photos: [], photoIds: [], audioClips: [] }));
    ok(!r.ok && r.code === 'auth', 'ответ code=auth');
    ok(await overlayOpen(page), 'показан экран входа');
    ok(await page.evaluate(() => localStorage.getItem('opis_auth_v1')) === null, 'старый пропуск стёрт');
    await page.evaluate(() => queuePending({ type: 'position', pack: '001', posNum: 9, qty: 1, text: 'x', comment: '', photos: [], photoIds: [], audioClips: [] }));
    ok(await page.evaluate(() => pendingCount) === 1, 'запись в очереди');
    reject = false; const before = log.posts.length;
    await page.waitForSelector('#fakeG');
    await page.evaluate(() => window.__gcb({ credential: 'T2' })); await page.waitForTimeout(1200);
    ok(!(await overlayOpen(page)), 'после входа экран закрылся');
    ok(log.posts.length > before && log.posts[log.posts.length - 1].session === 'S.NEW', 'очередь ушла с новым пропуском');
    ok(await page.evaluate(() => pendingCount) === 0, 'очередь пуста');
    await ctx.close(); }

  console.log('L5 нет прав (forbidden): не в очередь, понятное сообщение, список перечитан');
  { const { page, log, ctx } = await mk({ auth: { role: 'Оператор' }, post: () => ({ ok: false, code: 'forbidden', error: 'можно удалять только свои' }) });
    await page.evaluate(() => { positions = [{ id: 77, num: 2, text: 'чужая', qty: 1, photos: [], createdBy: 'anna@test.app', fromServer: true }]; });
    const gets0 = log.gets.length;
    const r = await page.evaluate(async () => { const p = { type: 'delete_position', pack: '001', posNum: 2 }; const x = await sendToServer(p); return x; });
    ok(!r.ok && r.fatal && r.code === 'forbidden', 'fatal-ответ');
    await page.evaluate(() => { pendingDeleteId = 77; pendingDeleteFromSheet = false; confirmDelete(); }); await page.waitForTimeout(1200);
    ok(await page.evaluate(() => pendingCount) === 0, 'в очередь не поставлено');
    ok(/Нельзя: можно удалять только свои/.test(await page.textContent('#toast')), 'сообщение: ' + (await page.textContent('#toast')));
    ok(log.gets.length > gets0, 'список перечитан с сервера');
    ok(await page.evaluate(() => positions.some(p => p.num === 2)), 'позиция вернулась на экран');
    // из очереди тоже убирается
    await page.evaluate(() => queuePending({ type: 'delete_position', pack: '001', posNum: 2 }));
    await page.evaluate(() => retryPendingSaves()); await page.waitForTimeout(600);
    ok(await page.evaluate(() => pendingCount) === 0, 'запрещённое из очереди удалено, а не крутится вечно');
    await ctx.close(); }

  console.log('L6 «нет доступа к проекту» посреди работы → экран «Нет доступа»');
  { const { page, ctx } = await mk({ auth: {}, post: () => ({ ok: false, code: 'forbidden', error: 'нет доступа к проекту' }), authReply: (b, log) => (log.auth.length > 1 ? { ok: true, email: 'ivan@test.app', projects: [], noAccess: true } : { ok: true, email: 'ivan@test.app', projects: [{ code: 'тест', name: 'First Project', role: 'Редактор' }] }) });
    await page.evaluate(() => sendToServer({ type: 'position', pack: '001', posNum: 9, qty: 1, text: 'x', comment: '', photos: [], audioClips: [] }));
    await page.waitForTimeout(700);
    ok(await overlayOpen(page) && /Нет доступа/.test(await page.textContent('#authTitle')), 'показан экран');
    await ctx.close(); }

  console.log('L7 Просмотр: только чтение');
  { const { page, ctx } = await mk({ auth: { role: 'Просмотр' } });
    ok(await page.evaluate(() => document.body.classList.contains('role-view')), 'класс role-view');
    ok(!(await vis(page, '.fab button')), 'кнопка «+» скрыта');
    ok(!(await vis(page, '#addPackPhotoBtn')), 'фото пачки скрыто');
    await page.evaluate(() => openSheetNew());
    ok(!(await page.evaluate(() => document.getElementById('sheet').classList.contains('open'))), 'новую позицию открыть нельзя');
    await page.evaluate(() => openSheetEdit(positions[0].id));
    ok(await page.evaluate(() => document.getElementById('sheet').classList.contains('ro')), 'карточка только для чтения');
    ok(!(await vis(page, '#saveBtn')) && !(await vis(page, '#deleteBtn')) && !(await vis(page, '#micBtn')), 'сохранить/удалить/микрофон скрыты');
    ok(await page.evaluate(() => positions.every(p => !canEditPos(p))), 'canEditPos всегда false');
    const n = await page.evaluate(() => document.querySelectorAll('.pos-trash').length);
    ok(!(await vis(page, '.pos-trash')), 'корзины скрыты (их ' + n + ')');
    await ctx.close(); }

  console.log('L7b Просмотр не может открыть новую (несуществующую) пачку');
  { const { page, ctx } = await mk({ auth: { role: 'Просмотр' } });
    await page.evaluate(() => { askNewPack(); document.getElementById('newPackNumInput').value = '777'; confirmNewPack(); });
    await page.waitForTimeout(600);
    ok(await page.evaluate(() => currentPackNum) !== '777', 'пачка 777 не открылась: ' + await page.evaluate(() => currentPackNum));
    ok(/нет/.test(await page.textContent('#toast')), 'показано сообщение: ' + (await page.textContent('#toast')));
    await page.evaluate(() => { askNewPack(); document.getElementById('newPackNumInput').value = '001'; confirmNewPack(); });
    await page.waitForTimeout(800);
    ok(await page.evaluate(() => currentPackNum) === '001', 'существующую пачку 001 открыть можно');
    await ctx.close(); }
  { const { page, ctx } = await mk({ auth: { role: 'Оператор' } });
    await page.evaluate(() => { askNewPack(); document.getElementById('newPackNumInput').value = '777'; confirmNewPack(); });
    await page.waitForTimeout(600);
    ok(await page.evaluate(() => currentPackNum) === '777', 'Оператор новую пачку 777 открывает'); await ctx.close(); }

  console.log('L8 Оператор: свои — можно, чужие и без автора — только чтение');
  { const { page, ctx } = await mk({ auth: { role: 'Оператор' } });
    ok(await vis(page, '.fab button'), 'кнопка «+» есть');
    const flags = await page.evaluate(() => positions.sort((a, b) => a.num - b.num).map(p => canEditPos(p)));
    ok(JSON.stringify(flags) === '[true,false,false]', 'своя / чужая / без автора: ' + JSON.stringify(flags));
    const trash = await page.evaluate(() => [...document.querySelectorAll('.position-card')].map(c => getComputedStyle(c.querySelector('.pos-trash')).display !== 'none'));
    ok(trash.filter(Boolean).length === 1, 'корзина видна только у одной карточки: ' + JSON.stringify(trash));
    await page.evaluate(() => openSheetEdit(positions.find(p => p.num === 2).id));
    ok(await page.evaluate(() => document.getElementById('sheet').classList.contains('ro')), 'чужая позиция — только чтение');
    await page.evaluate(() => closeSheet());
    await page.evaluate(() => openSheetEdit(positions.find(p => p.num === 1).id));
    ok(!(await page.evaluate(() => document.getElementById('sheet').classList.contains('ro'))), 'своя позиция — правится');
    ok(await page.evaluate(() => isOwnPos({ id: 5, num: 9, text: 'новая', photos: [] })), 'только что созданная здесь — своя');
    await ctx.close(); }

  console.log('L9 Редактор: всё доступно');
  { const { page, ctx } = await mk({ auth: { role: 'Редактор' } });
    ok(await page.evaluate(() => positions.every(p => canEditPos(p))), 'canEditPos для всех true');
    ok(await vis(page, '.fab button'), 'кнопка «+»');
    await ctx.close(); }

  console.log('L10 выход');
  { const { page, ctx } = await mk({ auth: {} });
    await page.evaluate(() => queuePending({ type: 'position', pack: '001', posNum: 9, qty: 1, text: 'x', comment: '', photos: [], photoIds: [], audioClips: [] }));
    await page.evaluate(() => logout());
    ok(await page.evaluate(() => !!localStorage.getItem('opis_auth_v1')), 'с неотправленным в очереди выйти нельзя');
    await page.evaluate(async () => { for (const it of await dbGetAllPending()) await dbDeletePending(it.id); await updatePendingBadge(); });
    await Promise.all([page.waitForNavigation().catch(() => {}), page.evaluate(() => logout())]);
    await page.waitForTimeout(900);
    ok(await page.evaluate(() => localStorage.getItem('opis_auth_v1')) === null && await overlayOpen(page), 'после выхода пропуск стёрт, страница перезагружена, показан вход');
    await ctx.close(); }

  console.log('L11 при запуске с пропуском идёт тихая проверка и продление');
  { const { page, log, ctx } = await mk({ auth: { role: 'Просмотр' }, authReply: b => ({ ok: true, email: 'ivan@test.app', projects: [{ code: 'тест', name: 'First Project', role: 'Оператор' }], session: 'S.RENEWED', sessionExp: Math.floor(Date.now() / 1000) + 86400 * 14 }) });
    ok(log.auth.length >= 1 && log.auth[0].type === 'auth_check' && log.auth[0].session === 'S.ONE', 'ушёл auth_check с пропуском');
    const st = await page.evaluate(() => JSON.parse(localStorage.getItem('opis_auth_v1')));
    ok(st.session === 'S.RENEWED' && st.projects[0].role === 'Оператор', 'пропуск продлён, роль обновилась: ' + JSON.stringify(st));
    ok(!(await page.evaluate(() => document.body.classList.contains('role-view'))), 'интерфейс перестроился под новую роль');
    await ctx.close(); }

  console.log('L12 нет связи при запуске: приложение открывается по сохранённому пропуску');
  { const { page, ctx } = await mk({ auth: {}, authAbort: true });
    ok(!(await overlayOpen(page)), 'экран входа не мешает');
    await ctx.close(); }

  const TWO = [{ code: 'тест', name: 'First Project', role: 'Оператор' }, { code: 'D33', name: 'Optimus Horsens', role: 'Просмотр' }];
  const urlProject = u => decodeURIComponent((u.match(/[?&]project=([^&]*)/) || [])[1] || '');

  console.log('M1 вход с несколькими проектами: выбор проекта, до выбора данные не читаются');
  { const { page, log, ctx } = await mk({ projects: TWO });
    await page.waitForSelector('#fakeG');
    await page.evaluate(() => window.__gcb({ credential: 'T' })); await page.waitForTimeout(800);
    ok(await overlayOpen(page) && /Проект/.test(await page.textContent('#authTitle')), 'показан выбор проекта');
    const items = await page.evaluate(() => [...document.querySelectorAll('#authList .auth-proj')].map(b => b.textContent));
    ok(items.length === 2 && /First Project/.test(items[0]) && /Оператор/.test(items[0]) && /Optimus Horsens/.test(items[1]) && /Просмотр/.test(items[1]), 'проекты с ролями: ' + JSON.stringify(items));
    ok(log.gets.length === 0, 'пока проект не выбран, данные не читаются');
    await page.click('#authList .auth-proj:nth-child(2)'); await page.waitForTimeout(900);
    ok(!(await overlayOpen(page)), 'выбор закрылся');
    ok(log.gets.length > 0 && log.gets.every(u => urlProject(u) === 'D33'), 'чтение идёт в выбранный проект D33: ' + JSON.stringify(log.gets.map(urlProject)));
    ok(await page.evaluate(() => localStorage.getItem('opis_project_v1')) === 'D33', 'выбор запомнен');
    ok(/D33/.test(await page.textContent('.topbar #projectBar')), 'код проекта справа в шапке');
    ok(await page.evaluate(() => document.body.classList.contains('role-view')), 'роль берётся из выбранного проекта (Просмотр)');
    await ctx.close(); }

  console.log('M2 один проект — выбор пропускается');
  { const { page, log, ctx } = await mk({});
    await page.waitForSelector('#fakeG');
    await page.evaluate(() => window.__gcb({ credential: 'T' })); await page.waitForTimeout(800);
    ok(!(await overlayOpen(page)) && log.gets.length > 0 && urlProject(log.gets[0]) === 'тест', 'сразу открыт единственный проект'); await ctx.close(); }

  console.log('M3 смена проекта из шапки; запросы несут проект');
  { const { page, log, ctx } = await mk({ auth: { role: 'Оператор' }, projects: TWO, choice: 'тест' });
    ok(/тест/.test(await page.textContent('.topbar #projectBar')) && /▾/.test(await page.textContent('#projectBar')), 'код проекта со стрелкой смены');
    await page.evaluate(() => sendToServer({ type: 'position', pack: '001', posNum: 9, qty: 1, text: 'x', comment: '', photos: [], audioClips: [] }));
    ok(log.posts.length === 1 && log.posts[0].project === 'тест', 'запись несёт проект: ' + log.posts[0].project);
    await page.click('#projectBar'); await page.waitForTimeout(200);
    const btns = await page.evaluate(() => [...document.querySelectorAll('#authBtns button')].map(b => b.textContent));
    ok(btns.includes('Сменить проект') && btns.includes('Выйти'), 'в окне есть «Сменить проект»: ' + btns);
    await page.evaluate(() => [...document.querySelectorAll('#authBtns button')].find(b => b.textContent === 'Сменить проект').click());
    await page.waitForTimeout(200);
    await Promise.all([page.waitForNavigation().catch(() => {}), page.click('#authList .auth-proj:nth-child(2)')]);
    await page.waitForTimeout(900);
    ok(await page.evaluate(() => localStorage.getItem('opis_project_v1')) === 'D33', 'после смены проект D33');
    ok(urlProject(log.gets[log.gets.length - 1]) === 'D33', 'данные D33 запрошены');
    ok(await page.evaluate(() => document.body.classList.contains('role-view')), 'в D33 роль Просмотр — интерфейс перестроился');
    await ctx.close(); }

  console.log('M4 запись в очереди уходит в свой проект, даже если выбран другой');
  { const { page, log, ctx } = await mk({ auth: {}, projects: TWO, choice: 'D33' });
    await page.evaluate(() => dbAddPending({ type: 'position', project: 'тест', pack: '001', posNum: 5, qty: 1, text: 'старая', comment: '', photos: [], photoIds: [], audioClips: [] }));
    await page.evaluate(() => retryPendingSaves()); await page.waitForTimeout(700);
    ok(log.posts.some(b => b.posNum === 5 && b.project === 'тест'), 'ушла с проектом «тест»: ' + JSON.stringify(log.posts.map(b => b.project)));
    await ctx.close(); }

  console.log('M5 сервер: проект не выбран/неизвестен → выбор проекта заново');
  { let first = true;
    const { page, ctx } = await mk({ auth: {}, projects: TWO, choice: 'тест', get: () => { if (first) { first = false; return { ok: false, code: 'project', error: 'не выбран проект', positions: [] }; } return { positions: ROWS }; } });
    await page.waitForTimeout(900);
    ok(await overlayOpen(page) && /Проект/.test(await page.textContent('#authTitle')), 'показан выбор проекта'); await ctx.close(); }

  console.log('M6 QR-ссылка с проектом (&j=) открывает нужный проект без вопросов');
  { const { page, log, ctx } = await mk({ auth: {}, projects: TWO, choice: 'тест', url: '/?p=001&j=D33' });
    ok(await page.evaluate(() => localStorage.getItem('opis_project_v1')) === 'D33' && !(await overlayOpen(page)), 'открыт D33');
    ok(log.gets.length > 0 && urlProject(log.gets[0]) === 'D33', 'данные D33');
    await ctx.close(); }

  console.log('M7 у человека убрали доступ к выбранному проекту');
  { const { page, ctx } = await mk({ auth: {}, projects: TWO, choice: 'D33', authReply: () => ({ ok: true, email: 'ivan@test.app', projects: [TWO[0]] }) });
    await page.waitForTimeout(1200);
    ok(await page.evaluate(() => localStorage.getItem('opis_project_v1')) === 'тест', 'переключило на оставшийся проект'); await ctx.close(); }

  console.log('M8 старый пропуск v82 без списка проектов: список подтягивается при запуске');
  { const { page, log, ctx } = await mk({ auth: { projects: [] }, choice: '', projects: TWO, authReply: () => ({ ok: true, email: 'ivan@test.app', projects: TWO }) });
    await page.waitForTimeout(900);
    ok(log.auth.length >= 1, 'ушёл auth_check');
    ok(await overlayOpen(page) && /Проект/.test(await page.textContent('#authTitle')), 'показан выбор из двух проектов'); await ctx.close(); }

  console.log('M9 у вошедшего нет ни одного проекта');
  { const { page, ctx } = await mk({ authReply: () => ({ ok: true, email: 'ivan@test.app', projects: [], noAccess: true }) });
    await page.waitForSelector('#fakeG');
    await page.evaluate(() => window.__gcb({ credential: 'T' })); await page.waitForTimeout(600);
    ok(/Нет доступа/.test(await page.textContent('#authTitle')), 'экран «Нет доступа»'); await ctx.close(); }

  await browser.close(); srv.close();
  console.log(fails ? ('\nПРОВАЛЕНО: ' + fails) : '\nВСЕ ТЕСТЫ ПРОШЛИ'); process.exit(fails ? 1 : 0);
})();
