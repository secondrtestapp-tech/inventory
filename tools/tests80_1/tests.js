const { makeEnv } = require('./fake.js');
const path = process.argv[2];
const label = process.argv[3] || path;
let pass = 0, fail = 0;
function check(name, cond, extra) { if (cond) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra ? '  → ' + extra : '')); } }
const D = n => 'data:image/jpeg;base64,' + Buffer.from('photo-' + n).toString('base64');
const mkPos = (pack, pos, ids, extra) => Object.assign({ type: 'position', pack, posNum: pos, qty: 1, text: 'деталь', comment: '', photos: ids.map(D), photoIds: ids.map(i => 'id' + i), audioClips: [] }, extra || {});
const posRows = env => env.getSheet('positions').rows.slice(1).filter(r => r[1] !== undefined);
const folderFiles = env => { const out = []; env.rootFolders.forEach(rf => rf.subs.forEach(f => f.files.forEach(x => out.push(x)))); return out; };
const live = env => folderFiles(env).filter(f => f.parents.some(p => p.name !== 'Удалённые фото'));

console.log('=== ' + label + ' ===');

console.log('T1 обычное сохранение новой позиции');
{ const env = makeEnv(path); const r = env.post(mkPos('008', 2, [1, 2, 3]));
  check('ответ ok', r.ok, JSON.stringify(r)); check('одна строка', posRows(env).length === 1); check('3 файла', folderFiles(env).length === 3);
  check('в ячейке 3 ссылки', (posRows(env)[0][6] || []).length === 3); }

console.log('T2 повтор той же отправки (ответ потерялся)');
{ const env = makeEnv(path); const r1 = env.post(mkPos('008', 2, [1, 2, 3])); const r2 = env.post(mkPos('008', 2, [1, 2, 3]));
  check('те же ссылки на фото, файлы не заменены', JSON.stringify(r1.photoUrls) === JSON.stringify(r2.photoUrls), JSON.stringify(r2.photoUrls));
  const delF = env.rootFolders.find(f => f.name === 'Удалённые фото'); check('в «Удалённые фото» ничего не уехало', !delF || delF.files.length === 0, delF ? delF.files.length + ' файлов' : '');
  check('ответ ok', r2.ok); check('строка по-прежнему одна', posRows(env).length === 1, posRows(env).length + ' строк');
  check('файлов по-прежнему 3', folderFiles(env).length === 3, folderFiles(env).length + ' файлов');
  check('в ячейке 3 ссылки', (posRows(env)[0][6] || []).length === 3); }

console.log('T3 два запроса одновременно в момент создания строки');
{ const env = makeEnv(path); let r2;
  env.hooks.onAppendSheet = 'positions'; env.hooks.onAppendRow = () => { r2 = env.post(mkPos('008', 2, [1, 2, 3])); };
  const r1 = env.post(mkPos('008', 2, [1, 2, 3]));
  check('строка одна', posRows(env).length === 1, posRows(env).length + ' строк');
  check('первый запрос ok', r1.ok, JSON.stringify(r1));
  const r3 = env.post(mkPos('008', 2, [1, 2, 3])); // повтор после
  check('повтор после: всё ещё одна строка, файлов 3', posRows(env).length === 1 && folderFiles(env).length === 3, posRows(env).length + ' строк, ' + folderFiles(env).length + ' файлов'); }

console.log('T4 второй запрос по той же позиции приходит во время загрузки фото');
{ const env = makeEnv(path); let r2;
  env.hooks.onCreateFile = () => { r2 = env.post(mkPos('008', 2, [1, 2, 3])); };
  const r1 = env.post(mkPos('008', 2, [1, 2, 3]));
  check('первый запрос ok', r1.ok, JSON.stringify(r1));
  check('второй не прошёл параллельно (занято/ошибка), а не создал дубли', r2 && r2.ok === false, JSON.stringify(r2));
  check('строка одна', posRows(env).length === 1, posRows(env).length + ' строк');
  check('файлов 3', folderFiles(env).length === 3, folderFiles(env).length + ' файлов');
  const r3 = env.post(mkPos('008', 2, [1, 2, 3]));
  check('повтор потом: ok, всё по-прежнему', r3.ok && posRows(env).length === 1 && folderFiles(env).length === 3); }

console.log('T5 разные позиции параллельно, и удаление строки выше в момент загрузки');
{ const env = makeEnv(path);
  env.post(mkPos('008', 1, [10]));
  let rDel;
  env.hooks.onCreateFile = () => { rDel = env.post({ type: 'delete_position', pack: '008', posNum: 1 }); };
  const r = env.post(mkPos('008', 2, [1, 2]));
  const rows = posRows(env);
  check('позиция 1 удалена', rDel && rDel.ok, JSON.stringify(rDel));
  check('осталась одна строка — позиция 2', rows.length === 1 && Number(rows[0][2]) === 2, JSON.stringify(rows.map(x => x[2])));
  check('фото записаны именно в позицию 2', rows.length === 1 && (rows[0][6] || []).length === 2, JSON.stringify(rows.map(x => (x[6] || []).length))); }

console.log('T6 старое приложение (без ID): работает, как раньше');
{ const env = makeEnv(path); const p = mkPos('008', 2, [1, 2]); delete p.photoIds;
  const r = env.post(p); check('ответ ok', r.ok); check('строка одна, 2 файла', posRows(env).length === 1 && folderFiles(env).length === 2);
  const r2 = env.post(p); check('повтор: ok, строка одна', r2.ok && posRows(env).length === 1); }

console.log('T7 фото пачки: повтор и номера');
{ const env = makeEnv(path); const pk = (n, id) => ({ type: 'pack_photo', pack: '008', photo: D(n), idx: n, photoId: id });
  const a = env.post(pk(1, 'p1')), b = env.post(pk(2, 'p2')), a2 = env.post(pk(1, 'p1'));
  const links = (env.getSheet('pack_photos').rows[1] || [])[3] || [];
  check('3 запроса ok', a.ok && b.ok && a2.ok);
  check('повтор того же фото не добавил второе', links.length === 2, links.length + ' ссылок');
  check('повтор вернул прежнюю ссылку', a2.url === a.url, a.url + ' / ' + a2.url);
  check('файлов 2', folderFiles(env).length === 2, folderFiles(env).length + ''); }

console.log('T8 аудио: повтор не заливает и не распознаёт второй раз');
{ const env = makeEnv(path); const A = 'data:audio/webm;base64,' + Buffer.from('aud').toString('base64');
  const p = mkPos('008', 2, [], { audioClips: [{ url: A, role: 'note', sid: 'a1' }] });
  env.post(p); const t1 = env.state.transcribeCalls; env.post(p);
  check('файлов аудио 1', folderFiles(env).length === 1, folderFiles(env).length + '');
  check('распознавание вызвано один раз', env.state.transcribeCalls === 1 && t1 === 1, env.state.transcribeCalls + ' вызовов'); }

console.log('T9 блокировки и ключи не залипают');
{ const env = makeEnv(path);
  env.post(mkPos('008', 2, [1])); env.post({ type: 'pack_comment', pack: '008', comment: 'x' }); env.post({ type: 'delete_position', pack: '008', posNum: 2 });
  check('общая блокировка отпущена', env.state.locksHeld === 0);
  check('ключи занятости очищены', Object.keys(env.cache).filter(k => !/^(prj|acl):/.test(k)).length === 0, JSON.stringify(Object.keys(env.cache))); }

console.log('T10 не дождались блокировки: ошибка, а не поломка; потом повтор проходит');
{ const env = makeEnv(path); env.state.locksHeld = 1; // кто-то держит блокировку
  const r = env.post(mkPos('008', 2, [1])); check('ответ — ошибка', r.ok === false, JSON.stringify(r));
  env.state.locksHeld = 0;
  check('ключ занятости освобождён', Object.keys(env.cache).filter(k => !/^(prj|acl):/.test(k)).length === 0, JSON.stringify(Object.keys(env.cache)));
  const r2 = env.post(mkPos('008', 2, [1])); check('повтор прошёл', r2.ok && posRows(env).length === 1); }

console.log('\nИтого: ' + pass + ' прошло, ' + fail + ' не прошло — ' + label);
process.exitCode = fail ? 1 : 0;
