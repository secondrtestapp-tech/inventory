// Проверки авторства и «только свои» (скрипт v84+): node author_tests.js <скрипт.gs>
const { makeEnv } = require('./fake.js');
const path = process.argv[2];
let pass = 0, fail = 0;
function check(name, cond, extra) { if (cond) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra ? '  → ' + extra : '')); } }
const D = n => 'data:image/jpeg;base64,' + Buffer.from('photo-' + n).toString('base64');
const pos = (tok, pack, num, extra) => Object.assign({ type: 'position', pack, posNum: num, qty: 1, text: 'деталь' + num, comment: '', photos: [D(num)], photoIds: ['id' + num], audioClips: [], idToken: tok }, extra || {});
const on = src => src.replace('const AUTH_REQUIRED = false;', 'const AUTH_REQUIRED = true;');
const rowOf = (env, num) => env.getSheet('positions').rows.slice(1).find(r => Number(r[2]) === num);
const setup = (transform) => {
  const env = makeEnv(path, { transform });
  const owner = env.mkToken('owner@test.app');
  env.post(pos(owner, '008', 99)); // создаёт таблицу доступа
  const acc = env.adminAccess().rows;
  acc.push(['alice@test.app', 'Оператор', 'тест', ''], ['bob@test.app', 'Оператор', 'тест', ''], ['view@test.app', 'Просмотр', 'тест', '']);
  (delete env.cache['acl:v2'], delete env.cache['prj:v1']);
  return { env, owner, alice: env.mkToken('alice@test.app'), bob: env.mkToken('bob@test.app'), view: env.mkToken('view@test.app') };
};
const filesCount = env => Object.keys(env.allFiles).length;

console.log('B1 автор пишется при создании и правке');
{ const { env, owner, alice, bob } = setup(on);
  env.post(pos(alice, '008', 1)); env.post(pos(bob, '008', 2));
  const r1 = rowOf(env, 1), r2 = rowOf(env, 2);
  check('создал/изменил = автор', r1[8] === 'alice@test.app' && r1[9] === 'alice@test.app' && r2[8] === 'bob@test.app' && r2[9] === 'bob@test.app', JSON.stringify([r1, r2]));
  env.post(pos(alice, '008', 1, { text: 'правка' }));
  check('своя правка проходит, изменил = автор', rowOf(env, 1)[4] === 'правка' && rowOf(env, 1)[9] === 'alice@test.app');
  env.post(pos(owner, '008', 1, { text: 'редактор правит чужое' }));
  check('Редактор правит чужое: создал прежний, изменил — Редактор', rowOf(env, 1)[8] === 'alice@test.app' && rowOf(env, 1)[9] === 'owner@test.app' && rowOf(env, 1)[4] === 'редактор правит чужое'); }

console.log('B2 Оператор не может менять чужое');
{ const { env, owner, alice, bob } = setup(on);
  env.post(pos(alice, '008', 1)); const before = JSON.stringify(rowOf(env, 1)); const nf = filesCount(env);
  const r = env.post(pos(bob, '008', 1, { text: 'взлом', photos: [D('x')], photoIds: ['idx'] }));
  check('правка чужой позиции: отказ forbidden', !r.ok && r.code === 'forbidden', JSON.stringify(r));
  check('строка не изменилась, файлы не загружались', JSON.stringify(rowOf(env, 1)) === before && filesCount(env) === nf);
  const d = env.post({ type: 'delete_position', pack: '008', posNum: 1, idToken: bob });
  check('удаление чужой: отказ, строка на месте', !d.ok && d.code === 'forbidden' && !!rowOf(env, 1));
  const m = env.post({ type: 'move_position', pack: '008', posNum: 1, targetPack: '009', idToken: bob });
  check('перенос чужой: отказ, пачка прежняя', !m.ok && m.code === 'forbidden' && String(rowOf(env, 1)[1]) === '008');
  check('отказы записаны в лог с почтой', env.getSheet('лог').rows.some(r => String(r[4] || '').indexOf('можно') !== -1 && r[5] === 'bob@test.app')); }

console.log('B3 Оператор с позицией без автора (старые данные)');
{ const { env, owner, alice } = setup(on);
  env.getSheet('positions').rows.push([new Date(), '008', 7, 1, 'старая', '', '', '']);
  check('править нельзя', !env.post(pos(alice, '008', 7)).ok);
  check('удалять нельзя', !env.post({ type: 'delete_position', pack: '008', posNum: 7, idToken: alice }).ok);
  check('Редактор может', env.post(pos(owner, '008', 7)).ok && env.post({ type: 'delete_position', pack: '008', posNum: 7, idToken: owner }).ok); }

console.log('B4 удаление и перенос своего / Редактором');
{ const { env, owner, alice, bob } = setup(on);
  env.post(pos(alice, '008', 1)); env.post(pos(bob, '008', 2)); env.post(pos(alice, '008', 3));
  check('своё удаляется', env.post({ type: 'delete_position', pack: '008', posNum: 1, idToken: alice }).ok && !rowOf(env, 1));
  const arch = env.getSheet('deleted_positions').rows;
  check('в архиве удалённых: создал и кто удалил', arch[1][8] === 'alice@test.app' && arch[1][9] === 'alice@test.app', JSON.stringify(arch[1]));
  const m = env.post({ type: 'move_position', pack: '008', posNum: 3, targetPack: '009', idToken: alice });
  const moved = env.getSheet('positions').rows.slice(1).find(r => String(r[1]) === '009');
  check('своё переносится, изменил = автор, создал прежний', m.ok && !!moved && moved[8] === 'alice@test.app' && moved[9] === 'alice@test.app', JSON.stringify(m));
  const m2 = env.post({ type: 'move_position', pack: '009', posNum: m.newNum, targetPack: '010', idToken: owner });
  const moved2 = env.getSheet('positions').rows.slice(1).find(r => String(r[1]) === '010');
  check('Редактор переносит чужое: создал прежний, изменил — Редактор', m2.ok && !!moved2 && moved2[8] === 'alice@test.app' && moved2[9] === 'owner@test.app', JSON.stringify(m2));
  check('Редактор удаляет чужое, в архиве видно создателя и удалившего', env.post({ type: 'delete_position', pack: '008', posNum: 2, idToken: owner }).ok &&
    env.getSheet('deleted_positions').rows[2][8] === 'bob@test.app' && env.getSheet('deleted_positions').rows[2][9] === 'owner@test.app'); }

console.log('B5 фото пачки: автор в описании файла, «только свои»');
{ const { env, owner, alice, bob } = setup(on);
  const a = env.post({ type: 'pack_photo', pack: '008', photo: D('pa'), photoId: 'pa', idToken: alice });
  const fileA = Object.values(env.allFiles).find(f => f.getUrl() === a.url);
  check('в описании sid и автор', /^sid:pa;by:alice@test\.app$/.test(fileA.desc), fileA.desc);
  const b = env.post({ type: 'pack_photo', pack: '008', photo: D('pb'), photoId: 'pb', idToken: bob });
  check('чужое фото удалить нельзя', !env.post({ type: 'pack_photo_remove', pack: '008', url: a.url, idToken: bob }).ok);
  check('своё можно', env.post({ type: 'pack_photo_remove', pack: '008', url: b.url, idToken: bob }).ok);
  check('Редактор удаляет чужое', env.post({ type: 'pack_photo_remove', pack: '008', url: a.url, idToken: owner }).ok);
  const c = env.post({ type: 'pack_photo', pack: '009', photo: D('pc'), photoId: 'pc', idToken: owner });
  const fileC = Object.values(env.allFiles).find(f => f.getUrl() === c.url); fileC.desc = 'sid:pc'; // файл без автора
  check('фото без автора: Оператор не удаляет', !env.post({ type: 'pack_photo_remove', pack: '009', url: c.url, idToken: alice }).ok);
  check('повтор того же фото по sid по-прежнему находится (с by в описании)', (() => { const r1 = env.post({ type: 'pack_photo', pack: '010', photo: D('pd'), photoId: 'pd', idToken: alice }); const r2 = env.post({ type: 'pack_photo', pack: '010', photo: D('pd'), photoId: 'pd', idToken: alice }); return r1.ok && r2.ok && r1.url === r2.url; })()); }

console.log('B6 Оператор свободно добавляет фото, комментарий пачки');
{ const { env, alice, bob } = setup(on);
  check('фото пачки', env.post({ type: 'pack_photo', pack: '008', photo: D('q'), photoId: 'q', idToken: alice }).ok);
  check('комментарий пачки (чужой пачки тоже)', env.post({ type: 'pack_comment', pack: '008', comment: 'x', idToken: alice }).ok && env.post({ type: 'pack_comment', pack: '008', comment: 'y', idToken: bob }).ok); }

console.log('B7 заголовок и чтение');
{ // настоящая getOrCreateSheet (в подделке её заменяет упрощённая): вытаскиваем из исходника и гоняем на макете листа
  const srcText = require('fs').readFileSync(path, 'utf8');
  const fnText = srcText.slice(srcText.indexOf('function getOrCreateSheet'), srcText.indexOf('/**', srcText.indexOf('function getOrCreateSheet')));
  const header = JSON.parse(JSON.stringify(eval('(' + srcText.match(/const POS_HEADER = (\[[^\]]*\]);/)[1] + ')')));
  const mk = rows => ({ rows, getLastRow: () => rows.length, getLastColumn: () => rows.reduce((m, r) => Math.max(m, r.length), 0),
    appendRow: r => rows.push(r), getRange(r, c, nr, nc) { if (typeof r === 'string') return { setNumberFormat() {} };
      return { setValues: v => { for (let j = 0; j < nc; j++) rows[r - 1][c - 1 + j] = v[0][j]; }, setWrap() {}, setNumberFormat() {} }; },
    setColumnWidth() {}, getMaxRows: () => 100 });
  const old = mk([header.slice(0, 8), [1, 2, 3, 4, 5, 6, 7, 8]]);
  const ss = { getSheetByName: () => old, insertSheet: () => old };
  const getOrCreateSheet = eval('(' + fnText.trim() + ')');
  getOrCreateSheet(ss, 'positions', header, [6, 7, 8]);
  check('старый лист из 8 колонок: заголовки «создал/изменил» дописаны справа', old.rows[0].length === 11 && old.rows[0][8] === 'создал' && old.rows[0][9] === 'изменил' && old.rows[0][10] === 'видео', JSON.stringify(old.rows[0]));
  check('колонки фото/аудио и данные не сдвинулись', old.rows[0][6] === 'фото' && old.rows[0][7] === 'аудио' && JSON.stringify(old.rows[1]) === JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8]));
  const fresh = mk([header.slice()]); getOrCreateSheet({ getSheetByName: () => fresh }, 'positions', header, []);
  check('уже полный заголовок не трогается', fresh.rows.length === 1 && fresh.rows[0].length === 11); }
{ const { env, alice } = setup(on);
  env.post(pos(alice, '008', 1));
  const g = env.get({ idToken: alice });
  const p = g.positions.find(x => Number(x.num) === 1);
  check('GET отдаёт createdBy/modifiedBy', p && p.createdBy === 'alice@test.app' && p.modifiedBy === 'alice@test.app', JSON.stringify(p && [p.createdBy, p.modifiedBy])); }

console.log('B8 вход не обязателен: автор пишется, ограничений нет');
{ const { env, alice, bob } = setup(null);
  env.post(pos(alice, '008', 1));
  check('автор записан', rowOf(env, 1)[8] === 'alice@test.app');
  check('чужое править можно (ограничения выключены)', env.post(pos(bob, '008', 1, { text: 'Боб правит' })).ok && rowOf(env, 1)[4] === 'Боб правит' && rowOf(env, 1)[9] === 'bob@test.app');
  const anon = env.post(pos('', '008', 5)); check('без входа работает, автор пустой', anon.ok && rowOf(env, 5)[8] === ''); }

console.log('\nИтого: ' + pass + ' прошло, ' + fail + ' не прошло');
process.exit(fail ? 1 : 0);
