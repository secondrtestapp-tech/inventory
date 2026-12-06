// Проверки видео у позиции и у пачки (скрипт v92+): node video_v92_tests.js <скрипт.gs>
const { makeEnv } = require('./fake.js');
const path = process.argv[2];
let pass = 0, fail = 0;
function check(name, cond, extra) { if (cond) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra ? '  → ' + extra : '')); } }
const on = src => src.replace('const AUTH_REQUIRED = false;', 'const AUTH_REQUIRED = true;');
const flush = env => { delete env.cache['acl:v2']; delete env.cache['prj:v1']; };
const D = n => 'data:image/jpeg;base64,' + Buffer.from('photo-' + n).toString('base64');
function setup() {
  const env = makeEnv(path, { transform: on });
  const T = { owner: env.mkToken('owner@test.app'), viewer: env.mkToken('v@test.app'), alice: env.mkToken('a@test.app'), bob: env.mkToken('b@test.app') };
  const S = {};
  env.post({ type: 'auth_login', idToken: T.owner });
  env.adminAccess().rows.push(['v@test.app', 'Просмотр', 'тест', ''], ['a@test.app', 'Оператор', 'тест', ''], ['b@test.app', 'Оператор', 'тест', '']);
  flush(env);
  Object.keys(T).forEach(e => { S[e] = env.post({ type: 'auth_login', idToken: T[e] }).session; });
  return { env, S };
}
const call = (env, S, who, o) => env.post(Object.assign({ project: 'тест', session: S[who] }, o));
const packFolder = (env, n) => Object.values(env.allFolders).find(f => f.name === 'пачка' + n);
const delFolder = env => Object.values(env.allFolders).find(f => f.name === 'Удалённые фото');
const posRow = (env, n) => env.getSheet('positions').rows.slice(1).find(r => Number(r[2]) === n);
const packRow = (env, pack) => env.getSheet('pack_photos').rows.slice(1).find(r => String(r[1]) === String(pack));
// «загрузка» видео: сеанс открыт → Диск создал файл с временным именем → подтверждение
function upload(env, S, who, o, fname) {
  const st = call(env, S, who, Object.assign({ type: 'video_upload_start', filename: fname || 'IMG_8307.mov', size: 106600000, mime: 'video/quicktime', origin: 'https://secondrtestapp-tech.github.io' }, o));
  if (!st.ok) return { st };
  const meta = JSON.parse(env.state.uploadStarts.slice(-1)[0].opts.payload);
  const folder = env.allFolders[meta.parents[0]];
  const file = folder.createFile({ name: meta.name });
  file.desc = 'by:' + (who === 'alice' ? 'a@test.app' : who === 'bob' ? 'b@test.app' : who);
  const fid = 'vid' + String(file.id).padStart(10, '0'); env.allFiles[fid] = file;
  const dn = call(env, S, who, Object.assign({ type: 'video_upload_done', fileId: fid }, o));
  return { st, meta, file, dn };
}

console.log('W1 видео пачки целиком');
{ const { env, S } = setup();
  const a = upload(env, S, 'alice', { pack: '030', kind: 'overall' });
  check('сеанс открыт', a.st.ok && /^https:\/\/upload\.fake\//.test(a.st.uploadUrl), JSON.stringify(a.st));
  check('файл создаётся в папке пачки, временное имя', a.meta.parents[0] === (packFolder(env, '030') || {}).id && /^video_tmp_.*\.mov$/.test(a.meta.name), a.meta.name);
  check('автор записан в описание файла', JSON.parse(env.state.uploadStarts.slice(-1)[0].opts.payload).description === 'by:a@test.app');
  check('после подтверждения имя pack030_overall_video01.mov', a.dn.ok && a.dn.name === 'pack030_overall_video01.mov' && a.file.name === 'pack030_overall_video01.mov', JSON.stringify(a.dn));
  check('открыт по ссылке', !!a.file.shared);
  const r = packRow(env, '030');
  check('ссылка записана в колонку «видео» пачки', r && Array.isArray(r[5]) && r[5].length === 1 && r[5][0].url === a.dn.url, JSON.stringify(r));
  const b = upload(env, S, 'alice', { pack: '030', kind: 'overall' }, 'second.mp4');
  check('второе видео — номер 02 и расширение mp4', b.dn.name === 'pack030_overall_video02.mp4', b.dn.name);
  check('в ячейке два видео', packRow(env, '030')[5].length === 2);
  const g = env.get({ session: S.viewer });
  const pr = g.positions.find(x => x.num === null && String(x.pack) === '030');
  check('чтение отдаёт videoLinks пачки (и Просмотру)', pr && pr.videoLinks.length === 2, JSON.stringify(g.positions)); }

console.log('W2 права');
{ const { env, S } = setup();
  const v = call(env, S, 'viewer', { type: 'video_upload_start', pack: '030', kind: 'overall', filename: 'x.mov', size: 1000, mime: 'video/quicktime', origin: 'https://secondrtestapp-tech.github.io' });
  check('Просмотру нельзя начать', !v.ok && v.code === 'forbidden', JSON.stringify(v));
  const d = call(env, S, 'viewer', { type: 'video_upload_done', pack: '030', kind: 'overall', fileId: 'vid0000000001' });
  check('Просмотру нельзя подтвердить', !d.ok && d.code === 'forbidden');
  const rm = call(env, S, 'viewer', { type: 'pack_video_remove', pack: '030', url: 'https://drive.google.com/file/d/x/view' });
  check('Просмотру нельзя удалить видео пачки', !rm.ok && rm.code === 'forbidden'); }

console.log('W3 подтверждение: защита от чужих файлов и плохих данных');
{ const { env, S } = setup();
  const folder = env.ROOTF.createFolder ? null : null;
  // файл с обычным именем (не временным) переименовать нельзя
  const st = call(env, S, 'alice', { type: 'video_upload_start', pack: '030', kind: 'overall', filename: 'x.mov', size: 1000, mime: 'video/quicktime', origin: 'https://secondrtestapp-tech.github.io' });
  const pf = packFolder(env, '030');
  const other = pf.createFile({ name: 'pack030_position01_photo01.jpg' }); env.allFiles['other00000001'] = other;
  const d = call(env, S, 'alice', { type: 'video_upload_done', pack: '030', kind: 'overall', fileId: 'other00000001' });
  check('чужое имя не переименовывается', !d.ok && other.name === 'pack030_position01_photo01.jpg', JSON.stringify(d));
  check('кривой ID отклонён', !call(env, S, 'alice', { type: 'video_upload_done', pack: '030', kind: 'overall', fileId: '!!' }).ok);
  check('позиция без номера отклонена', !call(env, S, 'alice', { type: 'video_upload_start', pack: '030', kind: 'position', filename: 'x.mov', size: 1000 }).ok);
  check('нулевой размер отклонён', !call(env, S, 'alice', { type: 'video_upload_start', pack: '030', kind: 'overall', filename: 'x.mov', size: 0 }).ok);
  env.state.uploadCode = 403;
  const e = call(env, S, 'alice', { type: 'video_upload_start', pack: '030', kind: 'overall', filename: 'x.mov', size: 1000 });
  check('отказ Диска → понятная ошибка', !e.ok && /403/.test(e.error)); }

console.log('W4 видео позиции: загрузка, сохранение со ссылкой, чтение');
{ const { env, S } = setup();
  const a = upload(env, S, 'alice', { pack: '030', posNum: 2, kind: 'position' });
  check('имя pack030_position02_video01.mov', a.dn.ok && a.dn.name === 'pack030_position02_video01.mov', JSON.stringify(a.dn));
  check('до сохранения позиции в таблицу ничего не пишется', !posRow(env, 2));
  const save = (extra) => call(env, S, 'alice', Object.assign({ type: 'position', pack: '030', posNum: 2, qty: 1, text: 'деталь', comment: '', photos: [D(1)], photoIds: ['p1'], audioClips: [] }, extra || {}));
  const s1 = save({ videoLinks: [a.dn.url] });
  check('сохранение ok, ответ с videoUrls', s1.ok && s1.videoUrls && s1.videoUrls[0] === a.dn.url, JSON.stringify(s1));
  check('ссылка в колонке «видео» (K)', posRow(env, 2)[10].length === 1 && posRow(env, 2)[10][0].filename === 'pack030_position02_video01.mov');
  const s2 = save(); // версия приложения без поля videoLinks
  check('запрос без videoLinks колонку не трогает', s2.ok && posRow(env, 2)[10].length === 1);
  const g = env.get({ session: S.viewer }).positions.find(x => Number(x.num) === 2);
  check('чтение отдаёт videoLinks', g && g.videoLinks.length === 1);
  // посторонний файл в списке не принимается
  const pf = packFolder(env, '030'); const foreign = pf.createFile({ name: 'pack030_position05_video01.mov' });
  const s3 = save({ videoLinks: [a.dn.url, foreign.getUrl(), 'https://evil.example/x', 5] });
  check('чужую ссылку, не-Диск и мусор отбрасывает', s3.ok && s3.videoUrls.length === 1 && s3.videoUrls[0] === a.dn.url, JSON.stringify(s3.videoUrls));
  // второе видео, затем удаление первого
  const b = upload(env, S, 'alice', { pack: '030', posNum: 2, kind: 'position' });
  check('второе видео позиции — номер 02', b.dn.name === 'pack030_position02_video02.mov');
  const s4 = save({ videoLinks: [b.dn.url] });
  check('убранное из списка видео уходит в «Удалённые фото»', s4.ok && delFolder(env) && delFolder(env).files.includes(a.file) && !packFolder(env, '030').files.includes(a.file), JSON.stringify(s4));
  const c = upload(env, S, 'alice', { pack: '030', posNum: 2, kind: 'position' });
  check('номер удалённого не используется повторно (теперь 03)', c.dn.name === 'pack030_position02_video03.mov', c.dn.name);
  const s5 = save({ videoLinks: [] });
  check('пустой список очищает колонку', s5.ok && !(posRow(env, 2)[10] && posRow(env, 2)[10].length)); }

console.log('W5 только свои: видео пачки удаляет автор или Редактор');
{ const { env, S } = setup();
  const a = upload(env, S, 'alice', { pack: '030', kind: 'overall' });
  const b = upload(env, S, 'bob', { pack: '030', kind: 'overall' });
  const x = call(env, S, 'bob', { type: 'pack_video_remove', pack: '030', url: a.dn.url });
  check('Оператор не удаляет чужое видео', !x.ok && x.code === 'forbidden', JSON.stringify(x));
  check('видео осталось', packRow(env, '030')[5].length === 2);
  const y = call(env, S, 'alice', { type: 'pack_video_remove', pack: '030', url: a.dn.url });
  check('свою удаляет', y.ok && packRow(env, '030')[5].length === 1 && delFolder(env).files.includes(a.file), JSON.stringify(y));
  const z = call(env, S, 'owner', { type: 'pack_video_remove', pack: '030', url: b.dn.url });
  check('Редактор удаляет любое', z.ok && !(packRow(env, '030')[5] && packRow(env, '030')[5].length)); }

console.log('W6 удаление и перенос позиции вместе с видео');
{ const { env, S } = setup();
  const a = upload(env, S, 'alice', { pack: '030', posNum: 1, kind: 'position' });
  call(env, S, 'alice', { type: 'position', pack: '030', posNum: 1, qty: 1, text: 'один', comment: '', photos: [], photoIds: [], audioClips: [], videoLinks: [a.dn.url] });
  const mv = call(env, S, 'alice', { type: 'move_position', pack: '030', posNum: 1, targetPack: '031' });
  check('перенос ok', mv.ok, JSON.stringify(mv));
  check('видео переименовано под новую пачку и позицию', a.file.name === 'pack031_position' + String(mv.newNum).padStart(2, '0') + '_video01.mov', a.file.name);
  check('видео лежит в папке новой пачки', packFolder(env, '031') && packFolder(env, '031').files.includes(a.file) && !packFolder(env, '030').files.includes(a.file));
  check('ссылка в строке осталась', posRow(env, mv.newNum)[10].length === 1 && posRow(env, mv.newNum)[10][0].filename === a.file.name);
  const del = call(env, S, 'alice', { type: 'delete_position', pack: '031', posNum: mv.newNum });
  check('удаление ok, видео ушло в «Удалённые фото»', del.ok && delFolder(env).files.includes(a.file));
  const arch = env.getSheet('deleted_positions').rows.slice(1)[0];
  check('в архиве удалённых сохранена ссылка на видео', arch && Array.isArray(arch[10]) && arch[10].length === 1); }

console.log('W7 прототипный запрос без номера пачки работает как раньше');
{ const { env, S } = setup();
  const r = call(env, S, 'alice', { type: 'video_upload_start', filename: 'IMG 1.mov', size: 1000, mime: 'video/quicktime' });
  const meta = JSON.parse(env.state.uploadStarts.slice(-1)[0].opts.payload);
  check('идёт в _video_test', r.ok && /^video_test_/.test(meta.name) && r.filename === meta.name, JSON.stringify(r)); }

console.log('\nИтого: ' + pass + ' прошло, ' + fail + ' не прошло');
process.exit(fail ? 1 : 0);
