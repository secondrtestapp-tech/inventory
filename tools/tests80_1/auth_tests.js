// Проверки доступов (скрипт v83+): node auth_tests.js <скрипт.gs>
const { makeEnv } = require('./fake.js');
const path = process.argv[2];
let pass = 0, fail = 0;
function check(name, cond, extra) { if (cond) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra ? '  → ' + extra : '')); } }
const D = n => 'data:image/jpeg;base64,' + Buffer.from('photo-' + n).toString('base64');
const pos = (tok, pack, num, extra) => Object.assign({ type: 'position', pack, posNum: num, qty: 1, text: 'деталь', comment: '', photos: [D(num)], photoIds: ['id' + num], audioClips: [], idToken: tok }, extra || {});
const on = src => src.replace('const AUTH_REQUIRED = false;', 'const AUTH_REQUIRED = true;');
const posRows = env => env.getSheet('positions').rows.slice(1).filter(r => r[1] !== undefined);
const logRows = env => env.getSheet('лог').rows.slice(1);
const addAccess = (env, email, role, projects) => { env.adminAccess().rows.push([email, role, projects, '']); (delete env.cache['acl:v2'], delete env.cache['prj:v1']); };

console.log('A1 переключатель выключен: без входа всё работает как раньше');
{ const env = makeEnv(path); const r = env.post(pos(undefined, '008', 1));
  check('позиция сохранилась без входа', r.ok && posRows(env).length === 1, JSON.stringify(r));
  check('таблица доступа и проектов создалась сама (с v86 в ней лежит список проектов)', env.state.adminCreated === 1);
  const g = env.get({}); check('чтение без входа работает', Array.isArray(g.positions)); }

console.log('A2 переключатель выключен, но вход есть: почта пишется в лог, таблица доступа создаётся');
{ const env = makeEnv(path); const t = env.mkToken('ivan@gmail.com');
  const r = env.post(pos(t, '008', 1));
  check('сохранено', r.ok, JSON.stringify(r));
  check('таблица доступа создана', env.state.adminCreated === 1 && env.adminAccess() !== null);
  const rows = env.adminAccess().rows;
  check('в доступе есть заголовок и владелец-редактор', rows.length === 2 && rows[1][0] === 'owner@test.app' && rows[1][1] === 'Редактор' && rows[1][2] === '*', JSON.stringify(rows));
  check('в логе строка «вход» с почтой в колонке «кто»', logRows(env).some(r => r[2] === 'вход' && r[5] === 'ivan@gmail.com'), JSON.stringify(logRows(env)));
  check('в логе строки позиции с почтой', logRows(env).filter(r => /position/.test(r[2])).every(r => r[5] === 'ivan@gmail.com'));
  env.post(pos(t, '008', 2));
  check('таблица доступа второй раз не создаётся', env.state.adminCreated === 1);
  check('токен проверен у Google один раз, дальше из кэша', env.state.tokenCalls === 1, env.state.tokenCalls + ' раз'); }

console.log('A3 включено: без входа отказ');
{ const env = makeEnv(path, { transform: on });
  const r = env.post(pos(undefined, '008', 1));
  check('отказ code=auth', !r.ok && r.code === 'auth', JSON.stringify(r));
  check('строка не создана', posRows(env).length === 0);
  check('отказ записан в лог', logRows(env).some(x => /отказ: auth/.test(x[2])), JSON.stringify(logRows(env)));
  const g = env.get({}); check('чтение без входа тоже отказ', !g.ok && g.code === 'auth' && Array.isArray(g.positions) && g.positions.length === 0, JSON.stringify(g)); }

console.log('A4 включено: владелец (Редактор на все проекты) работает');
{ const env = makeEnv(path, { transform: on }); const t = env.mkToken('owner@test.app');
  const r = env.post(pos(t, '008', 1)); check('позиция сохранена', r.ok && posRows(env).length === 1, JSON.stringify(r));
  const g = env.get({ idToken: t }); check('чтение с входом', Array.isArray(g.positions) && g.positions.length === 1);
  const d = env.post({ type: 'delete_position', pack: '008', posNum: 1, idToken: t }); check('удаление разрешено', d.ok, JSON.stringify(d)); }

console.log('A5 включено: чужая почта, которой нет в списке');
{ const env = makeEnv(path, { transform: on }); const owner = env.mkToken('owner@test.app'); env.post(pos(owner, '008', 1));
  const t = env.mkToken('stranger@gmail.com');
  const r = env.post(pos(t, '008', 2)); check('отказ code=forbidden', !r.ok && r.code === 'forbidden', JSON.stringify(r));
  check('строка не добавилась', posRows(env).length === 1);
  const g = env.get({ idToken: t }); check('чтение тоже отказ', !g.ok && g.code === 'forbidden');
  const a = env.post({ type: 'auth_check', idToken: t }); check('auth_check отвечает «нет доступа», а не ошибкой', a.ok && a.noAccess === true && a.email === 'stranger@gmail.com', JSON.stringify(a));
  check('отказ записан в лог с почтой', logRows(env).some(x => /отказ: forbidden/.test(x[2]) && x[5] === 'stranger@gmail.com')); }

console.log('A6 роли: Просмотр, Оператор, чужой проект');
{ const env = makeEnv(path, { transform: on }); const owner = env.mkToken('owner@test.app'); env.post(pos(owner, '008', 1));
  addAccess(env, 'viewer@gmail.com', 'Просмотр', 'тест');
  addAccess(env, 'oper@gmail.com', 'Оператор', 'Тест, д34');
  addAccess(env, 'other@gmail.com', 'Оператор', 'д34');
  const v = env.mkToken('viewer@gmail.com'), o = env.mkToken('oper@gmail.com'), x = env.mkToken('other@gmail.com');
  check('Просмотр читает', Array.isArray(env.get({ idToken: v }).positions));
  const vp = env.post(pos(v, '008', 2)); check('Просмотр не может сохранять', !vp.ok && vp.code === 'forbidden' && /недостаточно прав/.test(vp.error), JSON.stringify(vp));
  const vd = env.post({ type: 'delete_position', pack: '008', posNum: 1, idToken: v }); check('Просмотр не может удалять', !vd.ok && vd.code === 'forbidden');
  const vt = env.post({ type: 'transcribe', audio: 'data:audio/webm;base64,QUJD', idToken: v }); check('Просмотру голос запрещён', !vt.ok && vt.code === 'forbidden');
  const va = env.post({ type: 'auth_check', idToken: v }); check('auth_check: роль Просмотр', va.ok && va.role === 'Просмотр' && !va.noAccess, JSON.stringify(va));
  const op = env.post(pos(o, '008', 3)); check('Оператор сохраняет (регистр проекта не важен)', op.ok && posRows(env).length === 2, JSON.stringify(op));
  const ot = env.post({ type: 'transcribe', audio: 'data:audio/webm;base64,QUJD', idToken: o }); check('Оператору голос разрешён', ot.ok, JSON.stringify(ot));
  const xp = env.post(pos(x, '008', 4)); check('Оператору только другого проекта отказ', !xp.ok && xp.code === 'forbidden' && /нет доступа/.test(xp.error), JSON.stringify(xp));
  check('в логе есть отказы Просмотра', logRows(env).filter(r => /отказ: forbidden/.test(r[2]) && r[5] === 'viewer@gmail.com').length >= 3);
  const unk = env.post({ type: 'что-то', idToken: o }); check('неизвестный тип оператору: отказ по правам', !unk.ok); }

console.log('A7 плохие токены');
{ const env = makeEnv(path, { transform: on });
  const r1 = env.post(pos('мусор', '008', 1)); check('мусорный токен: отказ auth', !r1.ok && r1.code === 'auth', JSON.stringify(r1));
  const bad = env.mkToken('owner@test.app', { aud: 'чужой-клиент.apps.googleusercontent.com' });
  const r2 = env.post(pos(bad, '008', 1)); check('токен другого приложения: отказ auth', !r2.ok && r2.code === 'auth' && /не для этого приложения/.test(r2.error), JSON.stringify(r2));
  const bad2 = env.mkToken('owner@test.app', { email_verified: 'false' });
  const r3 = env.post(pos(bad2, '008', 1)); check('непроверенная почта: отказ', !r3.ok && r3.code === 'auth');
  const bad3 = env.mkToken('owner@test.app', { exp: '5' });
  const r4 = env.post(pos(bad3, '008', 1)); check('просроченный токен: отказ', !r4.ok && r4.code === 'auth' && /просроч/.test(r4.error), JSON.stringify(r4));
  const bad4 = env.mkToken('owner@test.app', { iss: 'evil.com' });
  const r5 = env.post(pos(bad4, '008', 1)); check('чужой издатель: отказ', !r5.ok && r5.code === 'auth');
  check('ни одной строки не создано', posRows(env).length === 0);
  const a = env.post({ type: 'auth_check', idToken: 'мусор' }); check('auth_check с мусором: ok=false', !a.ok); }

console.log('A8 почта без учёта регистра, пробелы в списке');
{ const env = makeEnv(path, { transform: on }); const owner = env.mkToken('owner@test.app'); env.post(pos(owner, '008', 1));
  addAccess(env, '  Oper@Gmail.com ', ' оператор ', ' тест ');
  const o = env.mkToken('oper@gmail.com'); const r = env.post(pos(o, '008', 2)); check('вход по почте из списка в другом регистре', r.ok, JSON.stringify(r)); }

console.log('A9 строка в списке с пустым проектом или неизвестной ролью не даёт доступ');
{ const env = makeEnv(path, { transform: on }); const owner = env.mkToken('owner@test.app'); env.post(pos(owner, '008', 1));
  addAccess(env, 'a@gmail.com', 'Оператор', ''); addAccess(env, 'b@gmail.com', 'Директор', '*');
  const a = env.mkToken('a@gmail.com'), b = env.mkToken('b@gmail.com');
  check('пустой проект — нет доступа', !env.post(pos(a, '008', 2)).ok);
  check('неизвестная роль — нет доступа', !env.post(pos(b, '008', 2)).ok); }

console.log('A10 старые проверки: сохранение с входом не ломает фото и повторы');
{ const env = makeEnv(path, { transform: on }); const t = env.mkToken('owner@test.app');
  const r1 = env.post(pos(t, '008', 1)); const r2 = env.post(pos(t, '008', 1));
  check('повтор тот же результат, строка одна, файл один', r1.ok && r2.ok && JSON.stringify(r1.photoUrls) === JSON.stringify(r2.photoUrls) && posRows(env).length === 1); }

console.log('A11 владелец: скрипт не может узнать свою почту (ошибка / пусто)');
for (const mode of ['ownerThrows', 'ownerEmpty']) {
  const o = {}; o[mode] = true; o.transform = on;
  const env = makeEnv(path, o); const t = env.mkToken('secondr.test.app@gmail.com');
  const r1 = env.post(pos(t, '008', 1)); const r2 = env.post(pos(t, '008', 2)); env.get({ idToken: t });
  check(mode + ': таблица создана один раз, а не на каждый запрос', env.state.adminCreated === 1, 'создано ' + env.state.adminCreated);
  check(mode + ': владелец вписан запасной почтой, вход принят', r1.ok && r2.ok && env.adminAccess().rows.length === 2 && env.adminAccess().rows[1][0] === 'secondr.test.app@gmail.com', JSON.stringify(env.adminAccess().rows)); }

console.log('A12 самовосстановление: потеряно свойство ADMIN_SHEET_ID — берём самую раннюю таблицу, новых не плодим');
{ const env = makeEnv(path, { transform: on }); const t = env.mkToken('owner@test.app');
  env.post(pos(t, '008', 1));
  const first = env.props.ADMIN_SHEET_ID;
  env.ctx.SpreadsheetApp.create('Опись — доступ и проекты (тест)'); env.ctx.SpreadsheetApp.create('Опись — доступ и проекты (тест)');
  delete env.props.ADMIN_SHEET_ID; (delete env.cache['acl:v2'], delete env.cache['prj:v1']);
  const r = env.post(pos(t, '008', 2));
  check('взята самая ранняя, свойство восстановлено', env.props.ADMIN_SHEET_ID === first && r.ok, env.props.ADMIN_SHEET_ID + ' vs ' + first);
  check('новая таблица не создавалась (всего 3 — две созданы тестом)', env.state.adminCreated === 3, 'создано ' + env.state.adminCreated); }

console.log('A13 пустой список доступа: владелец возвращается, остальные без доступа');
{ const env = makeEnv(path, { transform: on, ownerEmpty: true }); const t = env.mkToken('secondr.test.app@gmail.com'); const x = env.mkToken('x@test.app');
  env.post(pos(t, '008', 1));
  env.adminAccess().rows.splice(1); (delete env.cache['acl:v2'], delete env.cache['prj:v1']);
  check('пустой список → владелец снова вписан и принят', env.post(pos(t, '008', 2)).ok && env.adminAccess().rows.length === 2);
  check('чужой без доступа', !env.post(pos(x, '008', 3)).ok); }

console.log('\nИтого: ' + pass + ' прошло, ' + fail + ' не прошло');
process.exit(fail ? 1 : 0);
