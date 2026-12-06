// Проверки прототипа загрузки видео (скрипт v91+): node video_tests.js <скрипт.gs>
const { makeEnv } = require('./fake.js');
const path = process.argv[2];
let pass = 0, fail = 0;
function check(name, cond, extra) { if (cond) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra ? '  → ' + extra : '')); } }
const on = src => src.replace('const AUTH_REQUIRED = false;', 'const AUTH_REQUIRED = true;');
const flush = env => { delete env.cache['acl:v2']; delete env.cache['prj:v1']; };
function setup() {
  const env = makeEnv(path, { transform: on });
  const T = { owner: env.mkToken('owner@test.app'), viewer: env.mkToken('v@test.app'), oper: env.mkToken('o@test.app'), eve: env.mkToken('eve@test.app') };
  const S = {};
  env.post({ type: 'auth_login', idToken: T.owner });
  env.adminAccess().rows.push(['v@test.app', 'Просмотр', 'тест', ''], ['o@test.app', 'Оператор', 'тест', '']);
  flush(env);
  ['owner', 'viewer', 'oper', 'eve'].forEach(e => { S[e] = env.post({ type: 'auth_login', idToken: T[e] }).session; });
  return { env, S };
}
const start = (env, S, who, o) => env.post(Object.assign({ type: 'video_upload_start', project: 'тест', session: S[who], filename: 'IMG 8307.mov', size: 106600000, mime: 'video/quicktime', origin: 'https://secondrtestapp-tech.github.io' }, o || {}));

console.log('V1 права: Просмотр и чужие не могут, Оператор может');
{ const { env, S } = setup();
  const a = start(env, S, 'viewer'), b = start(env, S, 'eve'), c = start(env, S, 'oper');
  check('Просмотру отказ', !a.ok && a.code === 'forbidden', JSON.stringify(a));
  check('без доступа отказ', !b.ok, JSON.stringify(b));
  check('Оператору выдан адрес загрузки и размер куска', c.ok && /^https:\/\/upload\.fake\//.test(c.uploadUrl) && c.chunkSize === 8 * 1024 * 1024, JSON.stringify(c)); }

console.log('V2 запрос к Диску: заголовки, имя, папка');
{ const { env, S } = setup();
  const c = start(env, S, 'oper');
  const u = env.state.uploadStarts.slice(-1)[0];
  check('токен скрипта в Authorization', u.opts.headers.Authorization === 'Bearer oauth-fake');
  check('размер и тип переданы Диску', u.opts.headers['X-Upload-Content-Length'] === '106600000' && u.opts.headers['X-Upload-Content-Type'] === 'video/quicktime');
  check('Origin приложения передан (иначе Диск не пустит браузер)', u.opts.headers.Origin === 'https://secondrtestapp-tech.github.io');
  const meta = JSON.parse(u.opts.payload);
  check('имя безопасное, английское', /^video_test_[0-9_]*IMG_8307\.mov$/.test(meta.name) || /^video_test_.*IMG_8307\.mov$/.test(meta.name), meta.name);
  check('файл ложится в папку «_video_test»', Object.values(env.allFolders).some(f => f.name === '_video_test' && f.id === meta.parents[0])); }

console.log('V3 плохие данные');
{ const { env, S } = setup();
  check('нулевой размер отклонён', !start(env, S, 'oper', { size: 0 }).ok);
  check('огромный размер отклонён', !start(env, S, 'oper', { size: 9e12 }).ok);
  const x = start(env, S, 'oper', { origin: 'http://evil.example/<x>' });
  check('чужой/кривой Origin не передаётся', x.ok && env.state.uploadStarts.slice(-1)[0].opts.headers.Origin === undefined);
  env.state.uploadCode = 403;
  const y = start(env, S, 'oper');
  check('отказ Диска → понятная ошибка', !y.ok && /403/.test(y.error), JSON.stringify(y)); }

console.log('V4 подтверждение загрузки: проверки входных данных и прав (полный путь проверяется вживую)');
{ const { env, S } = setup();
  const d = env.post({ type: 'video_upload_done', project: 'тест', session: S.oper, fileId: '!!bad' });
  check('кривой ID отклонён', !d.ok); 
  const v = env.post({ type: 'video_upload_done', project: 'тест', session: S.viewer, fileId: 'file123456789' });
  check('Просмотру отказ', !v.ok && v.code === 'forbidden'); }

console.log('\nИтого: ' + pass + ' прошло, ' + fail + ' не прошло');
process.exit(fail ? 1 : 0);
