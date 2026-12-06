// Проверки английских имён файлов (скрипт v88+): node names_tests.js <скрипт.gs>
const { makeEnv } = require('./fake.js');
const path = process.argv[2];
let pass = 0, fail = 0;
function check(name, cond, extra) { if (cond) { pass++; console.log('  ok   ' + name); } else { fail++; console.log('  FAIL ' + name + (extra ? '  → ' + extra : '')); } }
const D = n => 'data:image/jpeg;base64,' + Buffer.from('photo-' + n).toString('base64');
const A = n => 'data:audio/webm;base64,' + Buffer.from('audio-' + n).toString('base64');
const fname = f => typeof f.getName === 'function' ? f.getName() : f.name;
const names = env => { const out = []; const walk = fo => { (fo.files || []).forEach(f => out.push(fname(f))); (fo.subs || []).forEach(walk); }; env.rootFolders.forEach(walk); return out.sort(); };

console.log('N1 новые файлы получают английские имена');
{ const env = makeEnv(path);
  env.post({ type: 'position', pack: '030', posNum: 2, qty: 1, text: 'x', comment: '', photos: [D(1), D(2)], photoIds: ['a', 'b'], audioClips: [{ url: A(1), role: 'comment', sid: 'c' }] });
  env.post({ type: 'pack_photo', pack: '030', photo: D(3), idx: 1, photoId: 'p1' });
  env.post({ type: 'pack_audio_note', pack: '030', audio: A(2) });
  const n = names(env);
  console.log('   ', JSON.stringify(n));
  check('фото позиции', n.includes('pack030_position02_photo01.jpg') && n.includes('pack030_position02_photo02.jpg'));
  check('аудио позиции', n.some(x => /^pack030_position02_audio01\.webm$/.test(x)));
  check('общее фото пачки', n.includes('pack030_general_photo01.jpg'));
  check('общее аудио пачки', n.some(x => /^pack030_general_audio01\.webm$/.test(x)));
  check('русских слов в именах нет', !n.some(x => /[а-яё]/i.test(x))); }

console.log('N2 старые русские файлы не переименовываются и занимают свои номера');
{ const env = makeEnv(path);
  const root = env.rootFolders[0] || null;
  // кладём «старое» фото в папку пачки через обычное сохранение русским именем
  env.post({ type: 'position', pack: '031', posNum: 1, qty: 1, text: 'x', comment: '', photos: [D(1)], photoIds: ['a'], audioClips: [] });
  const sub = (() => { let f = null; const walk = fo => { (fo.subs || []).forEach(s => { if (s.name === 'пачка031') f = s; walk(s); }); }; env.rootFolders.forEach(walk); return f; })();
  const old = sub.files[0];
  if (typeof old.setName === 'function') old.setName('пачка031_позиция01_фото01.jpg'); else old.name = 'пачка031_позиция01_фото01.jpg';
  const link = old.getUrl ? old.getUrl() : old.url;
  env.post({ type: 'position', pack: '031', posNum: 1, qty: 1, text: 'y', comment: '', photos: [link, D(2)], photoIds: ['a', 'b'], audioClips: [] });
  const n = names(env).filter(x => /031/.test(x));
  console.log('   ', JSON.stringify(n));
  check('старое имя осталось', n.includes('пачка031_позиция01_фото01.jpg'));
  check('новое фото не повторяет номер старого', n.includes('pack031_position01_photo02.jpg'), JSON.stringify(n)); }

console.log('\nИтого: ' + pass + ' прошло, ' + fail + ' не прошло');
process.exit(fail ? 1 : 0);
