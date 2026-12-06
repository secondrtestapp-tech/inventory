// Папки проектов рядом с таблицей доступа (скрипт v94): node folder_v94_tests.js <скрипт.gs>
const { makeEnv } = require('./fake.js');
const path = process.argv[2];
let pass = 0, fail = 0;
function check(name, cond, extra) { if (cond) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra ? '  → ' + extra : '')); } }
const on = src => src.replace('const AUTH_REQUIRED = false;', 'const AUTH_REQUIRED = true;');
const D = n => 'data:image/jpeg;base64,' + Buffer.from('photo-' + n).toString('base64');
const pos = (project, pack, num) => ({ type: 'position', project, pack, posNum: num, qty: 1, text: 'деталь' + num, comment: '', photos: [D(project + num)], photoIds: [project + 'id' + num], audioClips: [] });
const flush = env => { delete env.cache['acl:v2']; delete env.cache['prj:v1']; };
function setup(inFolder) {
  const env = makeEnv(path, { transform: on });
  const o = env.mkToken('owner@test.app');
  const l = env.post({ type: 'auth_login', idToken: o, project: undefined });
  let box = null;
  if (inFolder) { // кладём таблицу доступа в папку «Inventory App Test»
    box = env.ctx.DriveApp.createFolder('Inventory App Test');
    const f = env.bookFiles[env.props.ADMIN_SHEET_ID]; f.parents = [box];
  }
  env.addProject('P1', 'Проект один', 'проект_1');
  flush(env);
  const S = env.post({ type: 'auth_login', idToken: o }).session;
  return { env, box, S };
}

console.log('F1 таблица доступа в папке → папка проекта создаётся внутри неё');
{ const { env, box, S } = setup(true);
  const r = env.post({ session: S, ...pos('P1', '001', 1) });
  check('запись прошла', r.ok, JSON.stringify(r));
  const fid = env.projectRow('P1')[3];
  const folder = env.allFolders[fid];
  check('папка проекта есть', !!folder && folder.name === 'проект_1');
  check('её родитель — Inventory App Test, не корень', folder.parent === box, folder.parent && folder.parent.name);
  check('в корне Диска папки проекта нет', !env.rootFolders.some(f => f.name === 'проект_1'));
  const tbl = env.bookFiles[env.projectRow('P1')[4]];
  check('таблица проекта лежит в папке проекта', tbl.parents[0] === folder); }

console.log('F2 повторное обращение не плодит папки; существующая внутри берётся');
{ const { env, box, S } = setup(true);
  const pre = box.createFolder('проект_1');
  env.post({ session: S, ...pos('P1', '001', 1) });
  env.post({ session: S, ...pos('P1', '001', 2) });
  check('взята существующая внутри', env.projectRow('P1')[3] === pre.getId());
  check('дубликатов нет', box.subs.filter(f => f.name === 'проект_1').length === 1); }

console.log('F3 таблица доступа в корне (как раньше) → папка в корне');
{ const { env, S } = setup(false);
  const r = env.post({ session: S, ...pos('P1', '001', 1) });
  check('запись прошла', r.ok);
  const folder = env.allFolders[env.projectRow('P1')[3]];
  check('папка в корне Диска', env.rootFolders.includes(folder)); }

console.log('F4 папку таблицы определить не удалось → корень, без падения');
{ const { env, S } = setup(false);
  env.bookFiles[env.props.ADMIN_SHEET_ID].getParents = () => { throw new Error('нет доступа'); };
  const r = env.post({ session: S, ...pos('P1', '001', 1) });
  check('запись прошла', r.ok, JSON.stringify(r));
  check('папка создана в корне', env.rootFolders.some(f => f.name === 'проект_1')); }

console.log('\nИтого: ' + pass + ' прошло, ' + fail + ' не прошло');
process.exit(fail ? 1 : 0);
