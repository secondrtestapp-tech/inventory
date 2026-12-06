// Проверки пропуска (скрипт v85+): node session_tests.js <скрипт.gs>
const { makeEnv } = require('./fake.js');
const path = process.argv[2];
let pass = 0, fail = 0;
function check(name, cond, extra) { if (cond) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra ? '  → ' + extra : '')); } }
const D = n => 'data:image/jpeg;base64,' + Buffer.from('photo-' + n).toString('base64');
const pos = (a, pack, num) => Object.assign({ type: 'position', pack, posNum: num, qty: 1, text: 'деталь', comment: '', photos: [D(num)], photoIds: ['id' + num], audioClips: [] }, a);
const on = src => src.replace('const AUTH_REQUIRED = false;', 'const AUTH_REQUIRED = true;');
const addAccess = (env, email, role) => { env.adminAccess().rows.push([email, role, 'тест', '']); (delete env.cache['acl:v2'], delete env.cache['prj:v1']); };
const DAY = 86400 * 1000;

console.log('S1 вход: auth_login выдаёт пропуск, дальше работаем только с ним');
{ const env = makeEnv(path, { transform: on }); const t = env.mkToken('owner@test.app');
  const l = env.post({ type: 'auth_login', idToken: t });
  check('вход принят, пропуск выдан', l.ok && l.session && l.email === 'owner@test.app' && l.role === 'Редактор', JSON.stringify(l));
  check('срок ≈ 14 дней', Math.abs(l.sessionExp - (env.state.clock / 1000 + 14 * 86400)) < 5, String(l.sessionExp));
  const calls = env.state.tokenCalls;
  const r = env.post(pos({ session: l.session }, '008', 1));
  check('позиция сохранена по пропуску', r.ok, JSON.stringify(r));
  check('Google при этом не спрашивали', env.state.tokenCalls === calls);
  const g = env.get({ session: l.session });
  check('чтение по пропуску', g.ok !== false && Array.isArray(g.positions) && g.positions.length === 1, JSON.stringify(g).slice(0, 200)); }

console.log('S2 подделка и мусор');
{ const env = makeEnv(path, { transform: on }); const t = env.mkToken('owner@test.app');
  const l = env.post({ type: 'auth_login', idToken: t });
  const [b, sig] = l.session.split('.');
  const forged = Buffer.from(JSON.stringify({ e: 'evil@x.com', x: Math.floor(env.state.clock / 1000) + 99999, v: '1' })).toString('base64url') + '.' + sig;
  addAccess(env, 'evil@x.com', 'Редактор');
  let r = env.post(pos({ session: forged }, '008', 1));
  check('чужое тело с настоящей подписью не принимается', !r.ok && r.code === 'auth', JSON.stringify(r));
  r = env.post(pos({ session: b + '.' + sig.slice(0, -2) + 'AA' }, '008', 1));
  check('испорченная подпись', !r.ok && r.code === 'auth');
  r = env.post(pos({ session: 'мусор' }, '008', 1)); check('мусор', !r.ok && r.code === 'auth');
  r = env.post(pos({ session: b }, '008', 1)); check('без подписи', !r.ok && r.code === 'auth');
  r = env.post(pos({ session: '.' }, '008', 1)); check('одна точка', !r.ok && r.code === 'auth');
  check('в таблице ничего не появилось', env.getSheet('positions').rows.slice(1).filter(x => x[1] !== undefined).length === 0);
  const g = env.get({ session: forged }); check('GET с подделкой отказ', !g.ok && g.code === 'auth'); }

console.log('S3 срок и продление');
{ const env = makeEnv(path, { transform: on }); const t = env.mkToken('owner@test.app');
  const l = env.post({ type: 'auth_login', idToken: t });
  env.state.clock += 3 * DAY;
  let c = env.post({ type: 'auth_check', session: l.session });
  check('через 3 дня ещё жив, новый не выдают', c.ok && !c.session && c.sessionExp === l.sessionExp, JSON.stringify(c));
  env.state.clock += 5 * DAY; // всего 8 дней, осталось 6 < 7
  c = env.post({ type: 'auth_check', session: l.session });
  check('осталось меньше 7 дней → выдан новый', c.ok && c.session && c.sessionExp > l.sessionExp, JSON.stringify(c));
  env.state.clock += 7 * DAY; // 15 дней от начала: старый просрочен, новый (с 8-го дня) жив
  let r = env.post(pos({ session: l.session }, '008', 1));
  check('старый просрочен', !r.ok && r.code === 'auth', JSON.stringify(r));
  r = env.post(pos({ session: c.session }, '008', 1));
  check('новый работает', r.ok, JSON.stringify(r));
  env.state.clock += 15 * DAY;
  r = env.post(pos({ session: c.session }, '008', 2)); check('и новый через 14 дней просрочен', !r.ok && r.code === 'auth'); }

console.log('S4 права смотрятся на каждый запрос; отзыв');
{ const env = makeEnv(path, { transform: on }); const o = env.mkToken('owner@test.app'); env.post({ type: 'auth_login', idToken: o });
  addAccess(env, 'ivan@x.com', 'Оператор');
  const l = env.post({ type: 'auth_login', idToken: env.mkToken('ivan@x.com') });
  check('оператор вошёл', l.ok && l.role === 'Оператор' && l.session);
  check('оператор пишет', env.post(pos({ session: l.session }, '008', 1)).ok);
  (delete env.cache['acl:v2'], delete env.cache['prj:v1']);
  env.adminAccess().rows.splice(2); (delete env.cache['acl:v2'], delete env.cache['prj:v1']);
  let r = env.post(pos({ session: l.session }, '008', 2));
  check('убрали из таблицы → пропуск без прав', !r.ok && r.code === 'forbidden', JSON.stringify(r));
  let g = env.get({ session: l.session }); check('и читать нельзя', !g.ok && g.code === 'forbidden');
  addAccess(env, 'ivan@x.com', 'Просмотр');
  r = env.post(pos({ session: l.session }, '008', 3)); check('Просмотр писать не может', !r.ok && r.code === 'forbidden');
  g = env.get({ session: l.session }); check('Просмотр читает', g.ok !== false && Array.isArray(g.positions));
  const ov = env.post({ type: 'auth_login', idToken: o });
  env.props.SESSION_VER = '2';
  r = env.post(pos({ session: ov.session }, '008', 4)); check('смена SESSION_VER отзывает все пропуска', !r.ok && r.code === 'auth', JSON.stringify(r)); }

console.log('S5 нет доступа: пропуск не выдаётся, но ответ понятный');
{ const env = makeEnv(path, { transform: on }); env.post({ type: 'auth_login', idToken: env.mkToken('owner@test.app') });
  const l = env.post({ type: 'auth_login', idToken: env.mkToken('stranger@x.com') });
  check('ok, noAccess, без пропуска', l.ok && l.noAccess === true && !l.session, JSON.stringify(l));
  const bad = env.post({ type: 'auth_login', idToken: 'левый' });
  check('левый токен — отказ', !bad.ok && bad.code === 'auth', JSON.stringify(bad)); }

console.log('S6 вход не обязателен (AUTH_REQUIRED=false): пропуск выдаётся, без пропуска тоже работает');
{ const env = makeEnv(path); const l = env.post({ type: 'auth_login', idToken: env.mkToken('ivan@x.com') });
  check('пропуск выдан', l.ok && l.session, JSON.stringify(l));
  check('без пропуска работает', env.post(pos({}, '008', 1)).ok);
  const r = env.post(pos({ session: l.session }, '008', 2)); check('с пропуском работает и почта пишется', r.ok && env.getSheet('positions').rows.find(x => x[2] === 2)[8] === 'ivan@x.com'); }

console.log('S7 секрет создаётся один раз');
{ const env = makeEnv(path, { transform: on }); env.post({ type: 'auth_login', idToken: env.mkToken('owner@test.app') });
  const s1 = env.props.SESSION_SECRET; env.post({ type: 'auth_login', idToken: env.mkToken('owner@test.app') });
  check('секрет есть и не меняется', !!s1 && s1.length > 30 && s1 === env.props.SESSION_SECRET); }

console.log('\nИтого: ' + pass + ' прошло, ' + fail + ' не прошло');
process.exit(fail ? 1 : 0);
