// Проверки проектов (скрипт v86+): node project_tests.js <скрипт.gs>
const { makeEnv } = require('./fake.js');
const path = process.argv[2];
let pass = 0, fail = 0;
function check(name, cond, extra) { if (cond) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra ? '  → ' + extra : '')); } }
const D = n => 'data:image/jpeg;base64,' + Buffer.from('photo-' + n).toString('base64');
const on = src => src.replace('const AUTH_REQUIRED = false;', 'const AUTH_REQUIRED = true;');
const pos = (project, pack, num, extra) => Object.assign({ type: 'position', project, pack, posNum: num, qty: 1, text: 'деталь' + num, comment: '', photos: [D(project + num)], photoIds: [project + 'id' + num], audioClips: [] }, extra || {});
const flush = env => { delete env.cache['acl:v2']; delete env.cache['prj:v1']; };
const rows = sh => sh ? sh.rows.slice(1).filter(r => r[1] !== undefined) : [];
// окружение: владелец, Алиса (Оператор в «тест», Просмотр в D33), Боб (Редактор в D33)
function setup() {
  const env = makeEnv(path, { transform: on });
  const t = e => env.mkToken(e);
  const T = { owner: t('owner@test.app'), alice: t('alice@test.app'), bob: t('bob@test.app'), eve: t('eve@test.app') };
  const login = (e) => env.post({ type: 'auth_login', idToken: T[e], project: undefined });
  const S = {}; // пропуска
  login('owner');
  env.addProject('D33', 'Optimus Horsens', 'D33_Optimus Horsens');
  env.adminAccess().rows.push(['alice@test.app', 'Оператор', 'тест', ''], ['alice@test.app', 'Просмотр', 'D33', ''], ['bob@test.app', 'Редактор', 'D33', '']);
  flush(env);
  ['owner', 'alice', 'bob', 'eve'].forEach(e => { const l = login(e); S[e] = l.session; });
  return { env, T, S, login };
}
const P = (S, who, o) => Object.assign({ session: S[who] }, o);

console.log('P1 список проектов в ответе входа');
{ const { env, T } = setup();
  const l = (who, project) => env.post({ type: 'auth_login', idToken: T[who], project });
  const a = l('alice'), b = l('bob'), o = l('owner'), e = l('eve');
  const m = x => JSON.stringify(x.projects.map(p => [p.code, p.role]));
  check('Алиса: тест=Оператор, D33=Просмотр', m(a) === '[["тест","Оператор"],["D33","Просмотр"]]', m(a));
  check('Боб: только D33=Редактор', m(b) === '[["D33","Редактор"]]', m(b));
  check('владелец: все проекты, Редактор', m(o) === '[["тест","Редактор"],["D33","Редактор"]]', m(o));
  check('Ева: нет проектов → noAccess, пропуск не выдан', e.ok && e.noAccess && e.projects.length === 0 && !e.session, JSON.stringify(e));
  check('название проекта приходит', o.projects[1].name === 'Optimus Horsens');
  const r = env.post({ type: 'auth_check', idToken: T.alice, project: 'd33' });
  check('role для запрошенного проекта (регистр не важен)', r.role === 'Просмотр', JSON.stringify(r)); }

console.log('P2 первое обращение создаёт папку и таблицу проекта, один раз');
{ const { env, T, S } = setup();
  check('до обращения у проекта нет ID', !env.projectRow('D33')[3] && !env.projectRow('D33')[4]);
  const before = env.state.adminCreated;
  const r = env.post(P(S, 'bob', pos('D33', '001', 1)));
  check('запись прошла', r.ok, JSON.stringify(r));
  const row = env.projectRow('D33');
  check('ID папки и таблицы записаны в лист «проекты»', !!row[3] && !!row[4] && row[2] === 'D33_Optimus Horsens', JSON.stringify(row));
  const folder = env.allFolders[row[3]];
  check('папка проекта в корне Диска с нужным названием', folder && folder.name === 'D33_Optimus Horsens' && folder.parent === env.ROOTF);
  check('таблица данных лежит в папке проекта', env.bookFiles[row[4]].parents[0] === folder);
  check('создана ровно одна таблица', env.state.adminCreated === before + 1, String(env.state.adminCreated - before));
  env.post(P(S, 'bob', pos('D33', '001', 2)));
  check('второе обращение ничего нового не создаёт', env.state.adminCreated === before + 1 && env.rootFolders.filter(f => f.name === 'D33_Optimus Horsens').length === 1);
  check('фото лежит в подпапке пачки внутри папки проекта', folder.subs.some(f => f.name === 'пачка001' && f.files.length === 2), JSON.stringify(folder.subs.map(f => [f.name, f.files.length]))); }

console.log('P3 данные проектов не смешиваются');
{ const { env, S } = setup();
  env.post(P(S, 'owner', pos('тест', '001', 1)));
  env.post(P(S, 'bob', pos('D33', '001', 1, { text: 'D33-деталь' })));
  env.post(P(S, 'bob', pos('D33', '001', 2)));
  const gt = env.get({ session: S.alice, project: 'тест' }), gd = env.get({ session: S.bob, project: 'D33' });
  check('«тест»: одна позиция', gt.positions.length === 1 && gt.positions[0].text === 'деталь1', JSON.stringify(gt.positions.map(p => p.text)));
  check('D33: две позиции, своя', gd.positions.length === 2 && gd.positions.some(p => p.text === 'D33-деталь'));
  check('в таблице «тест» одна строка, в таблице D33 две', rows(env.projectSheet('тест', 'positions')).length === 1 && rows(env.projectSheet('D33', 'positions')).length === 2);
  env.post(P(S, 'bob', { type: 'delete_position', project: 'D33', pack: '001', posNum: 1 }));
  check('удаление в D33 не трогает «тест»', rows(env.projectSheet('D33', 'positions')).length === 1 && rows(env.projectSheet('тест', 'positions')).length === 1);
  check('журнал D33 — в таблице D33', rows(env.projectSheet('D33', 'лог')).some(r => /delete_position/.test(r[2])));
  check('«тест» и D33 с одной и той же пачкой/позицией — нет взаимных блокировок', env.post(P(S, 'owner', pos('тест', '001', 2))).ok && env.post(P(S, 'bob', pos('D33', '001', 2, { text: 'снова' }))).ok); }

console.log('P4 права по проекту');
{ const { env, S } = setup();
  let r = env.post(P(S, 'alice', pos('тест', '002', 1)));      check('Алиса пишет в «тест» (Оператор)', r.ok, JSON.stringify(r));
  r = env.post(P(S, 'alice', pos('D33', '002', 1)));           check('Алиса не пишет в D33 (Просмотр)', !r.ok && r.code === 'forbidden' && /недостаточно прав/.test(r.error), JSON.stringify(r));
  const g = env.get({ session: S.alice, project: 'D33' });     check('Алиса читает D33', g.ok !== false && Array.isArray(g.positions));
  r = env.post(P(S, 'bob', pos('тест', '002', 2)));            check('Боб не пишет в «тест» (нет доступа)', !r.ok && r.code === 'forbidden' && /нет доступа/.test(r.error), JSON.stringify(r));
  const gb = env.get({ session: S.bob, project: 'тест' });     check('Боб не читает «тест»', !gb.ok && gb.code === 'forbidden');
  r = env.post(P(S, 'eve', pos('тест', '002', 3)));            check('Ева нигде не пишет', !r.ok);
  r = env.post(P(S, 'owner', pos('D33', '002', 4)));           check('владелец пишет везде', r.ok, JSON.stringify(r));
  check('автор в D33 — по почте', rows(env.projectSheet('D33', 'positions')).some(x => x[8] === 'owner@test.app')); }

console.log('P5 «*» только у владельца');
{ const { env, T } = setup();
  env.adminAccess().rows.push(['eve@test.app', 'Редактор', '*', '']); flush(env);
  const l = env.post({ type: 'auth_login', idToken: T.eve });
  check('чужая «*» не даёт ничего', l.noAccess && l.projects.length === 0, JSON.stringify(l.projects));
  const o = env.post({ type: 'auth_login', idToken: T.owner });
  check('у владельца «*» работает', o.projects.length === 2); }

console.log('P6 проект не указан или неизвестен');
{ const { env, S } = setup();
  const n0 = env.state.adminCreated, f0 = env.rootFolders.length;
  let r = env.post({ session: S.owner, type: 'position', pack: '001', posNum: 1, qty: 1, text: 'x', photos: [], photoIds: [], audioClips: [], project: undefined });
  check('без проекта: code=project', !r.ok && r.code === 'project', JSON.stringify(r));
  r = env.post(P(S, 'owner', pos('НЕТ_ТАКОГО', '001', 1)));
  check('неизвестный проект: code=project', !r.ok && r.code === 'project', JSON.stringify(r));
  const g = env.get({ session: S.owner, project: 'нет' }); check('GET неизвестный проект: code=project', !g.ok && g.code === 'project');
  check('ничего не создано', env.state.adminCreated === n0 && env.rootFolders.length === f0); }

console.log('P7 без доступа проект не создаётся');
{ const { env, S } = setup();
  const n0 = env.state.adminCreated, f0 = env.rootFolders.length;
  const r = env.post(P(S, 'alice', pos('D33', '001', 1))); // Просмотр: запись нельзя, а ресурсы ещё не созданы
  check('отказ по правам', !r.ok && r.code === 'forbidden');
  const e = env.post(P(S, 'eve', pos('D33', '001', 1)));
  check('Еве отказ', !e.ok);
  check('папка и таблица D33 не созданы чужими', env.state.adminCreated === n0 && env.rootFolders.length === f0 && !env.projectRow('D33')[4], JSON.stringify(env.projectRow('D33')));
  const g = env.get({ session: S.alice, project: 'D33' });
  check('а читать Алиса может — и это создаёт проект (у неё есть доступ)', g.ok !== false && !!env.projectRow('D33')[4]); }

console.log('P8 уже существующая папка в корне Диска берётся, а не дублируется');
{ const { env, S } = setup();
  const pre = env.ROOTF; const existing = env.ctx.DriveApp.createFolder('D33_Optimus Horsens'); existing.createFolder('пачка009');
  const r = env.post(P(S, 'bob', pos('D33', '001', 1)));
  check('запись прошла', r.ok);
  check('взята существующая папка', env.projectRow('D33')[3] === existing.getId() && env.rootFolders.filter(f => f.name === 'D33_Optimus Horsens').length === 1); }

console.log('P9 выпадающие списки и вид таблицы доступа');
{ const { env } = setup();
  const acc = env.adminAccess();
  check('заголовок «проект»', JSON.stringify(acc.rows[0]) === JSON.stringify(['почта', 'роль', 'проект', 'заметка']), JSON.stringify(acc.rows[0]));
  check('роль — выпадающий список', acc.validations && JSON.stringify(acc.validations['B2:B1000'].list) === JSON.stringify(['Просмотр', 'Оператор', 'Редактор']));
  check('проект — список из листа «проекты»', acc.validations['C2:C1000'].range === 'G2:G1000');
  check('источник списка — формула со «*» и кодами проектов', /\{"\*";A2:A\}/.test(env.adminProjects().formulas.G2) && /"\*"/.test(env.adminProjects().formulas.G2)); }

console.log('P10 перенос со старой таблицы (колонка «проекты» → «проект»)');
{ const env = makeEnv(path, { transform: on }); const o = env.mkToken('owner@test.app');
  env.post({ type: 'auth_login', idToken: o });
  env.adminAccess().rows[0] = ['почта', 'роль', 'проекты', 'заметка'];
  delete env.props.ADMIN_LAYOUT; flush(env);
  env.post({ type: 'auth_login', idToken: o });
  check('заголовок переименован', env.adminAccess().rows[0][2] === 'проект'); 
  check('лист «проекты» не пересоздан и не продублирован', env.adminProjects().rows.length === 2); }

console.log('P11 выключенный вход: проект «тест» по умолчанию, остальные по коду');
{ const env = makeEnv(path); // AUTH_REQUIRED=false
  const r = env.post({ type: 'position', pack: '001', posNum: 1, qty: 1, text: 'a', photos: [], photoIds: [], audioClips: [], project: undefined });
  check('без указания проекта работает «тест»', r.ok && rows(env.projectSheet('тест', 'positions')).length === 1, JSON.stringify(r));
  env.addProject('D33', 'Optimus', 'D33_Optimus');
  const r2 = env.post({ type: 'position', project: 'D33', pack: '001', posNum: 1, qty: 1, text: 'b', photos: [], photoIds: [], audioClips: [] });
  check('указанный проект работает отдельно', r2.ok && rows(env.projectSheet('D33', 'positions')).length === 1 && rows(env.projectSheet('тест', 'positions')).length === 1); }

console.log('P12 пропуск остаётся действительным при смене проекта (в нём только почта)');
{ const { env, S } = setup();
  check('один пропуск — два проекта', env.post(P(S, 'alice', pos('тест', '003', 1))).ok && env.get({ session: S.alice, project: 'D33' }).positions !== undefined); }

console.log('\nИтого: ' + pass + ' прошло, ' + fail + ' не прошло');
process.exit(fail ? 1 : 0);
