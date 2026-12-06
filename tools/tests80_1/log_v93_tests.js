// Проверки полного журнала (скрипт v93+): node log_v93_tests.js <скрипт.gs>
const { makeEnv } = require('./fake.js');
const path = process.argv[2];
let pass = 0, fail = 0;
function check(name, cond, extra) { if (cond) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra ? '  → ' + extra : '')); } }
const on = src => src.replace('const AUTH_REQUIRED = false;', 'const AUTH_REQUIRED = true;');
const flush = env => { delete env.cache['acl:v2']; delete env.cache['prj:v1']; };
const rows = sh => sh ? sh.rows.slice(1).filter(r => r[0] !== undefined) : [];
const A = n => 'data:audio/webm;base64,' + Buffer.from('audio-' + n).toString('base64');
function setup() {
  const env = makeEnv(path, { transform: on });
  const t = e => env.mkToken(e);
  const T = { owner: t('owner@test.app'), alice: t('alice@test.app'), eve: t('eve@test.app') };
  const login = e => env.post({ type: 'auth_login', idToken: T[e] });
  const S = {};
  login('owner');
  env.addProject('D33', 'Optimus Horsens', 'D33_Optimus Horsens');
  env.adminAccess().rows.push(['alice@test.app', 'Оператор', 'тест', ''], ['alice@test.app', 'Оператор', 'D33', '']);
  flush(env);
  ['owner', 'alice', 'eve'].forEach(e => { S[e] = login(e).session; });
  return { env, T, S, login };
}
const log = (env, proj) => rows(env.projectSheet(proj, 'лог'));
const call = (env, S, who, proj, o) => env.post(Object.assign({ project: proj, session: S[who] }, o));

console.log('L1 видео: начало и подтверждение попадают в журнал проекта');
{ const { env, S } = setup();
  const st = call(env, S, 'alice', 'D33', { type: 'video_upload_start', pack: '030', kind: 'overall', filename: 'IMG_8307.mov', size: 106600000, mime: 'video/quicktime', origin: 'https://secondrtestapp-tech.github.io' });
  const meta = JSON.parse(env.state.uploadStarts.slice(-1)[0].opts.payload);
  const file = env.allFolders[meta.parents[0]].createFile({ name: meta.name }); file.desc = 'by:alice@test.app';
  env.allFiles['vid0000000001'] = file;
  const dn = call(env, S, 'alice', 'D33', { type: 'video_upload_done', pack: '030', kind: 'overall', fileId: 'vid0000000001' });
  const L = log(env, 'D33');
  const get = (ev) => L.filter(r => r[2] === ev);
  check('сеанс открыт', st.ok && dn.ok);
  check('video_upload_start: получен — с видом, размером и файлом', get('video_upload_start: получен').some(r => /видео пачки, 102 МБ, файл IMG_8307.mov/.test(r[4]) && r[3] === 'пачка 030' && r[5] === 'alice@test.app'), JSON.stringify(get('video_upload_start: получен')));
  check('video_upload_start: готово', get('video_upload_start: готово').some(r => /ok/.test(r[4]) && /сеанс открыт/.test(r[4])), JSON.stringify(get('video_upload_start: готово')));
  check('video_upload_done: получен и готово с настоящим именем', get('video_upload_done: получен').length === 1 && get('video_upload_done: готово').some(r => /pack030_overall_video01\.mov/.test(r[4])), JSON.stringify(get('video_upload_done: готово')));
  check('в журнале «тест» этих строк нет', log(env, 'тест').every(r => !/video_upload/.test(r[2]))); }

console.log('L2 позиция: номер позиции в «где»; удаление видео, комментарий и звук пачки пишутся');
{ const { env, S } = setup();
  call(env, S, 'alice', 'D33', { type: 'video_upload_start', pack: '030', posNum: 4, kind: 'position', filename: 'a.mov', size: 5242880, mime: 'video/quicktime', origin: 'https://secondrtestapp-tech.github.io' });
  call(env, S, 'alice', 'D33', { type: 'pack_comment', pack: '030', comment: 'проверка' });
  call(env, S, 'alice', 'D33', { type: 'pack_audio_note', pack: '030', audio: A(1) });
  call(env, S, 'alice', 'D33', { type: 'pack_video_remove', pack: '030', url: 'https://drive.google.com/file/d/none/view' });
  const L = log(env, 'D33');
  check('начало видео позиции: «пачка 030 поз 4»', L.some(r => r[2] === 'video_upload_start: получен' && r[3] === 'пачка 030 поз 4' && /видео позиции, 5 МБ/.test(r[4])), JSON.stringify(L.map(r => r.slice(2, 5))));
  check('pack_comment: получен, готово, длина без текста', L.some(r => r[2] === 'pack_comment: получен' && /комментарий пачки, 8 симв\./.test(r[4])) && L.some(r => r[2] === 'pack_comment: готово'));
  check('текст комментария в журнал не попадает', L.every(r => !/проверка/.test(String(r[4]))));
  check('pack_audio_note: получен и готово', L.some(r => r[2] === 'pack_audio_note: получен') && L.some(r => r[2] === 'pack_audio_note: готово'));
  check('pack_video_remove записан', L.some(r => r[2] === 'pack_video_remove: получен')); }

console.log('L3 вход называет проекты');
{ const { env, T } = setup();
  env.getSheet('лог'); // лист «тест» (прежний)
  const l = env.post({ type: 'auth_login', idToken: env.mkToken('alice@test.app') });
  const L = rows(env.getSheet('лог'));
  check('«проекты: тест, D33»', L.some(r => r[2] === 'вход' && r[4] === 'проекты: тест, D33' && r[5] === 'alice@test.app'), JSON.stringify(L.filter(r => r[2] === 'вход').map(r => r[4])));
  const e = env.post({ type: 'auth_login', idToken: env.mkToken('eve@test.app') });
  const L2 = rows(env.getSheet('лог'));
  check('без доступа: «проектов: 0 (нет доступа)»', L2.some(r => r[2] === 'вход' && /проектов: 0/.test(r[4]) && r[5] === 'eve@test.app')); }

console.log('L4 «открыл проект»: только с opened, в журнал именно этого проекта');
{ const { env, S } = setup();
  call(env, S, 'alice', 'D33', { type: 'auth_check' });
  check('обычная проверка пропуска не пишет', log(env, 'D33').every(r => r[2] !== 'открыл проект'));
  call(env, S, 'alice', 'D33', { type: 'auth_check', opened: true });
  const Ld = log(env, 'D33'), Lt = log(env, 'тест');
  check('в журнале D33 строка «открыл проект» с почтой и ролью', Ld.some(r => r[2] === 'открыл проект' && r[4] === 'роль Оператор' && r[5] === 'alice@test.app'), JSON.stringify(Ld.map(r => r.slice(2, 6))));
  check('в журнале «тест» её нет', Lt.every(r => r[2] !== 'открыл проект'));
  call(env, S, 'alice', 'тест', { type: 'auth_check', opened: true });
  check('открыл «тест» — строка в журнале «тест»', log(env, 'тест').some(r => r[2] === 'открыл проект' && r[5] === 'alice@test.app'));
  call(env, S, 'eve', 'D33', { type: 'auth_check', opened: true });
  check('у человека без доступа строки нет', log(env, 'D33').every(r => r[5] !== 'eve@test.app' || r[2] !== 'открыл проект'));
  call(env, S, 'alice', '', { type: 'auth_check', opened: true });
  call(env, S, 'alice', 'нет_такого', { type: 'auth_check', opened: true });
  check('без проекта и с неверным проектом строки нет', log(env, 'D33').filter(r => r[2] === 'открыл проект').length === 1); }

console.log('L5 не пишутся: чтение и распознавание голоса');
{ const { env, S } = setup();
  const before = log(env, 'D33').length;
  env.get({ session: S.alice, project: 'D33' });
  call(env, S, 'alice', 'D33', { type: 'transcribe', audio: A(9) });
  const after = log(env, 'D33');
  check('чтение и transcribe в журнал не попали', after.length === before, JSON.stringify(after.slice(before).map(r => r.slice(2, 5)))); }

console.log('\n' + (fail ? 'ПРОВАЛЕНО: ' + fail : 'ВСЕ ТЕСТЫ ПРОШЛИ') + ' (прошло ' + pass + ')');
process.exit(fail ? 1 : 0);
