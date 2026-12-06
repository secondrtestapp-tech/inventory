/**
 * Apps Script backend для приложения "Опись пачки" — v94-test (v81 + вход через Google + доступы + авторство + пропуск + проекты + видео у позиции и пачки + полный журнал + папки проектов рядом с таблицей доступа), тестовая версия
 *
 * НОВОЕ в v94-test (в боевую версию не идёт):
 *  - Папка нового проекта создаётся не в корне «Мой диск», а в той же папке, где лежит таблица доступа
 *    (на тесте это «Inventory App Test», на бою будет «Inventory App Production»). Если папку таблицы определить нельзя — как раньше, в корне.
 *  - Уже созданные проекты не трогаются (ID папки записан в листе «проекты»); существующую папку можно перенести мышкой.
 *
 * НОВОЕ в v93-test (журнал пишет всё; в боевую версию не идёт):
 *  - В лист «лог» теперь пишутся и загрузка видео (video_upload_start / video_upload_done), и удаление видео пачки,
 *    и комментарий пачки, и звуковая заметка пачки. Раньше эти запросы в журнал не попадали (только отказы).
 *  - Строка «вход» называет проекты: «проекты: тест, тест_2» (раньше только число).
 *  - Новое событие «открыл проект» (auth_check с полем opened): пишется в лог именно того проекта, который открыл человек.
 *  - Не пишутся: фоновое чтение (каждые 12 с), распознавание голоса (transcribe: данные не меняет), log_error.
 *
 * НОВОЕ в v86-test (шаг 4 пакета: несколько проектов; в боевую версию не идёт):
 *  - Одно приложение, много проектов. Каждый запрос несёт код проекта (POST: поле project, GET: ?project=).
 *  - Лист «проекты» в таблице «Опись — доступ и проекты (тест)»: код | название | папка (название папки на Диске) |
 *    ID папки | ID таблицы. Новый проект = новая строка (код и название вписывает владелец). При первом обращении
 *    уполномоченного человека скрипт сам создаёт папку проекта в корне Диска (если папка с таким названием в корне
 *    уже есть — берёт её) и таблицу данных «Опись — <название>» внутри неё и записывает их ID в строку. Код после
 *    создания не менять. Проект «тест» — прежний (старая таблица и папки по названию).
 *  - Лист «доступ»: почта | роль | проект | заметка. Одна строка = одна почта + одна роль + один проект.
 *    Роль и проект выбираются из выпадающих списков (список проектов берётся с листа «проекты» сам).
 *    «*» (все проекты) действует только для владельца скрипта.
 *  - auth_login / auth_check возвращают список проектов, доступных этой почте, и роль в каждом.
 *  - Ошибка code:'project' — проект не выбран или такого нет.
 *
 * НОВОЕ в v85-test (шаг 3 пакета: приложение со входом; в боевую версию не идёт):
 *  - Запрос auth_login: приложение отдаёт токен Google, скрипт проверяет его, смотрит роль и выдаёт собственный
 *    подписанный «пропуск» (session) на 14 дней. Дальше приложение шлёт пропуск вместо токена Google (тот живёт
 *    час). Подпись HMAC-SHA256, секрет SESSION_SECRET создаётся сам и лежит в свойствах скрипта.
 *  - Пропуск принимается в POST (поле session) и в GET (?session=). Токен Google тоже работает, как раньше.
 *  - auth_check продлевает пропуск (скользящие 14 дней), если осталось меньше 7 дней.
 *  - Убрали человека из таблицы доступа — пропуск сразу перестаёт давать права (роль смотрится на каждый запрос).
 *  - Отозвать все пропуски разом: поменять свойство SESSION_VER в свойствах скрипта.
 *
 * НОВОЕ в v84-test (шаг 2 пакета «проекты + доступы + авторство»; в боевую версию не идёт):
 *  - Лист positions: в конец добавлены колонки «создал» (I) и «изменил» (J) — почта из проверенного входа.
 *    Существующие колонки не двигаются. «Создал» пишется один раз при создании позиции, «изменил» — при каждой правке,
 *    переносе и удалении (в deleted_positions).
 *  - Оператор правит, удаляет и переносит ТОЛЬКО свои позиции; у позиций без автора (старые) — только Редактор.
 *    Редактор — любые. Те же ограничения для удаления фото пачки: автор файла хранится в описании файла на Диске
 *    (sid:...;by:почта). Фото, звук и комментарий пачки Оператор добавляет свободно. Пока AUTH_REQUIRED=false —
 *    ограничения не действуют (как и раньше), но автор пишется, если вход есть.
 *  - Отказ: {ok:false, code:'forbidden', error:'можно ... только свои'}, пишется в лог (колонка «кто»).
 *  - Чтение (GET) отдаёт у позиции createdBy и modifiedBy.
 *
 * НОВОЕ в v83-test (шаг 1 пакета «проекты + доступы + авторство»; в боевую версию не идёт):
 *  - Список доступа в отдельной таблице «Опись — доступ и проекты (тест)» (создаётся сама при первом
 *    обращении, ID хранится в свойствах скрипта ADMIN_SHEET_ID). Лист «доступ»: почта | роль | проекты | заметка.
 *    Роли: Просмотр, Оператор, Редактор. В «проекты» — коды проектов через запятую или * (все).
 *    Владелец скрипта вносится как Редактор на все проекты. Список запоминается на 60 секунд.
 *  - Каждый запрос проверяется: подтверждение входа Google (idToken) → почта → роль → разрешено ли действие.
 *    GET принимает idToken параметром адреса. Переключатель AUTH_REQUIRED (по умолчанию false):
 *    выключен — запросы без входа проходят как раньше (старое приложение работает), а если вход есть,
 *    почта пишется в лог; включён — без входа и без записи в списке отказ (code: auth / forbidden).
 *  - В лист «лог» добавлена колонка «кто» (почта). Пишутся: вход (когда подтверждение новое, не из кэша),
 *    отказы (не вошёл, нет доступа, не хватает прав), все изменения (как раньше), фоновое чтение не пишется.
 *  - Запрос auth_check возвращает почту, роль и признак «нет доступа».
 *  - Права «только свои» для Оператора и колонки автора будут следующим шагом (v84).
 *
 * (правило версий: номер скрипта = номер фронтенда НА МОМЕНТ последнего реального
 *  изменения скрипта. Фронтенд обновляется чаще и уходит вперёд сам по себе —
 *  когда меняется только он, номер скрипта не трогаем и не подтягиваем.)
 *
 * НОВОЕ в v81 (пункт 80.1 журнала — дубли при слабой связи): повторная отправка одной и той же
 * позиции или фото больше не плодит строки и файлы.
 *  - Один запрос на позицию за раз: пока идёт сохранение позиции, второй запрос про ту же позицию
 *    ждёт (до 60 с), потом проходит и видит уже готовый результат. Блокировки короткие и только
 *    там, где правятся строки таблицы, поэтому разные позиции по-прежнему сохраняются параллельно.
 *  - Строку создаёт один запрос: поиск строки + добавление защищены общей блокировкой. Заодно
 *    это закрывает другую скрытую ошибку: запись фото в ЧУЖУЮ строку, если рядом одновременно
 *    добавлялась или удалялась другая позиция (номер строки раньше брался заранее и мог съехать).
 *  - У свежего фото и аудио новое поле «ID» (приложение v81 присылает photoIds / sid в клипах;
 *    старое приложение не присылает, тогда всё работает как раньше, но с блокировками). Файл с таким
 *    ID, уже лежащий у этой позиции, повторно не заливается, берётся существующий. ID хранится в
 *    описании файла на Диске (sid:...).
 *  - Удаление, перенос, удаление фото пачки и комментарий пачки идут под общей блокировкой, чтобы
 *    не промахнуться строкой.
 *  Если сервер занят слишком долго, он отвечает ошибкой «занято», приложение попробует позже.
 *
 * Было в v80: журнал работы сервера прямо в таблице, лист "лог" (токены и GitHub не
 * нужны). На каждый запрос про позицию/фото пачки/удаление/перенос пишутся две строки:
 * «получен» (что пришло: сколько фото, из них свежих) и «готово» (сколько секунд, ok или
 * ошибка, создана новая строка или обновлена старая, сколько фото сохранено). Номер
 * запроса в колонке «запрос» связывает пару. Если у «получен» нет «готово» — запрос
 * оборвался (например, Google остановил его по времени). Две «получен» подряд по одной
 * позиции без «готово» между ними — запросы шли одновременно. Все строки ошибок, которые
 * раньше уходили в GitHub, теперь тоже пишутся в этот лист. Логика сохранения не менялась.
 *
 * НОВОЕ в v79 (по сравнению с v67): весь проект живёт в одной папке на Диске.
 * Блок настроек ниже (SHEET_ID, ROOT_FOLDER_ID, ...) — единственное, что отличается
 * между проектами. Если ROOT_FOLDER_ID заполнен — фото пачек, «Удалённые фото» и
 * архив лежат внутри этой папки; если пусто — работает по-старому (папки ищутся по
 * названию, как в тестовой версии).
 *
 * Было в v67: комментарий (у позиции и у пачки), звуковые заметки (несколько
 * клипов, копятся, распознаются на сервере в отдельный лист "заметки_текст" для
 * поиска — сама заметка в приложении остаётся просто звуком), и перенос позиции между
 * пачками (новый номер в пачке-получателе, фото/аудио физически переезжают и
 * переименовываются, журнал переносов в листе "moved_positions").
 *
 * ВАЖНО, обновление той же v67: одноразовая функция migrateCommentColumnInsertion() —
 * чинит повреждение данных, возникшее из-за вставки колонки "комментарий" в
 * середину структуры (см. подробный комментарий у самой функции). Нужно
 * запустить один раз вручную из редактора Apps Script, выбрав её в выпадающем
 * списке функций рядом с кнопкой "Выполнить".
 *
 * ДВА листа:
 *   "positions"   — время | пачка | позиция | количество | текст | фото | аудио
 *   "pack_photos" — время | пачка | фото
 *
 * Колонка "фото" (и "аудио") — ОДНА, а не пять отдельных. Внутри одной ячейки может
 * быть сколько угодно кликабельных ссылок подряд (имя файла — сама ссылка), это делает
 * RichTextValue с несколькими независимыми link-run на разные участки текста в одной
 * строке. Искусственного потолка "не больше 5 фото" больше нет.
 * Ширина этих колонок держится фиксированной (setColumnWidth) и не растягивается —
 * вместо этого включён перенос текста (WrapStrategy.WRAP), так что при большом числе
 * фото растёт высота строки, а не ширина таблицы вбок.
 *
 * Для позиции список фото при каждом сохранении перезаписывается целиком (как раньше).
 * Для общих фото пачки — каждое новое фото ДОБАВЛЯЕТСЯ к уже существующим ссылкам
 * в той же ячейке (читаем текущие ссылки, дописываем новую, сохраняем весь список).
 *
 * Номер пачки — трёхзначный текст (030, а не 30), пишется через принудительную
 * установку текстового формата непосредственно перед записью значения в конкретную
 * ячейку — иначе Таблица сама съедает ведущие нули.
 */

// ==================== НАСТРОЙКИ ПРОЕКТА (меняются только здесь) ====================
const LEGACY_SHEET_ID = '1-6puhd5eem-11dWfMulEeI8Ws0Ho-TbwIs6AMR-TP6g';        // тестовая таблица проекта «тест»
// v86: таблица и папка теперь свои у каждого проекта и подставляются в начале каждого запроса (см. setProjectVars).
let SHEET_ID = LEGACY_SHEET_ID;
let ROOT_FOLDER_ID = '';              // пусто — папки ищутся по названию (проект «тест», как в v67); у новых проектов — ID папки проекта
const ROOT_FOLDER_NAME = 'Опись — фото и аудио';  // используется только если ROOT_FOLDER_ID пуст
const DELETED_FOLDER_NAME = 'Удалённые фото';
const ENV_LABEL = '';                // тест: без метки (как в v67)
// =====================================================================================

const POS_SHEET_NAME = 'positions';
const POS_HEADER = ['время', 'пачка', 'позиция', 'количество', 'текст', 'комментарий', 'фото', 'аудио', 'создал', 'изменил', 'видео'];
const POS_COMMENT_COL = 6; // столбец F
const POS_PHOTO_COL = 7;   // столбец G
const POS_AUDIO_COL = 8;   // столбец H
const POS_CREATED_COL = 9;  // столбец I — кто создал (v84)
const POS_MODIFIED_COL = 10; // столбец J — кто изменил последним (v84)
const POS_VIDEO_COL = 11;    // столбец K — видео позиции (v92, дописана справа, старые данные не двигаются)

const PACK_PHOTOS_SHEET_NAME = 'pack_photos';
const DELETED_POS_SHEET_NAME = 'deleted_positions';
const MOVED_POS_SHEET_NAME = 'moved_positions';
const NOTES_TEXT_SHEET_NAME = 'заметки_текст';
const LOG_SHEET_NAME = 'лог';
const LOG_HEADER = ['время', 'запрос', 'событие', 'где', 'подробности', 'кто'];
const PACK_PHOTOS_HEADER = ['время', 'пачка', 'комментарий', 'фото', 'аудио', 'видео'];
const PACK_COMMENT_COL = 3; // столбец C
const PACK_PHOTO_COL = 4;   // столбец D
const PACK_AUDIO_COL = 5;   // столбец E
const PACK_VIDEO_COL = 6;   // столбец F — видео пачки целиком (v92)

function pad(n) {
  return String(n).padStart(2, '0');
}

// ==================== Блокировки и повторные отправки (v81) ====================
// Общая блокировка скрипта — коротко, только вокруг правки строк таблицы. waitMs — сколько ждать;
// не дождались — бросается исключение, doPostInner отвечает ошибкой, приложение повторит позже.
function withScriptLock(fn, waitMs) {
  const lock = LockService.getScriptLock();
  lock.waitLock(waitMs || 30000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

// «Занято» для одной позиции (или одних фото пачки): пока один запрос с этим ключом идёт,
// второй с тем же ключом ждёт. Ключ живёт в кэше скрипта до 5 минут (на случай аварии).
// Проверка-и-установка делается под короткой общей блокировкой, чтобы два запроса не взяли ключ
// одновременно. Возвращает true, если ключ взят, false — не дождались.
function acquireClaim(key, reqId, waitMs) {
  const cache = CacheService.getScriptCache();
  const t0 = Date.now();
  while (true) {
    const got = withScriptLock(function () {
      const cur = cache.get(key);
      if (!cur) { cache.put(key, reqId, 300); return true; }
      return cur === reqId;
    }, 10000);
    if (got) return true;
    if (Date.now() - t0 >= waitMs) return false;
    Utilities.sleep(1000);
  }
}

function releaseClaim(key, reqId) {
  try {
    const cache = CacheService.getScriptCache();
    if (cache.get(key) === reqId) cache.remove(key);
  } catch (e) { /* ключ и так истечёт сам */ }
}

function fileIdFromUrl(url) {
  const m = String(url).match(/\/d\/([a-zA-Z0-9_-]+)/) || String(url).match(/[?&]id=([a-zA-Z0-9_-]+)/);
  return m ? m[1] : null;
}

// По списку уже лежащих у позиции файлов (ссылки) строит словарь «ID свежего файла -> {filename, url}».
// ID записан в описание файла при загрузке (sid:...). Читается лениво и только когда в запросе есть
// свежие файлы с ID, то есть при обычном сохранении без повтора лишних обращений к Диску нет.
function mapLinksBySid(links) {
  const map = {};
  (links || []).forEach(function (link) {
    try {
      const id = fileIdFromUrl(link.url);
      if (!id) return;
      const file = DriveApp.getFileById(id);
      const m = String(file.getDescription() || '').match(/^sid:([^;\s]+)/);
      if (m) map[m[1]] = { filename: file.getName(), url: link.url };
    } catch (e) { /* файл недоступен — просто не считаем найденным */ }
  });
  return map;
}

function respond(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// Корневая папка проекта: по ID (боевой режим) или, если ID не задан, по названию.
function getRootFolder() {
  if (ROOT_FOLDER_ID) return DriveApp.getFolderById(ROOT_FOLDER_ID);
  const rootIt = DriveApp.getFoldersByName(ROOT_FOLDER_NAME);
  return rootIt.hasNext() ? rootIt.next() : DriveApp.createFolder(ROOT_FOLDER_NAME);
}

function getOrCreateFolder(packNum) {
  const root = getRootFolder();
  const subName = 'пачка' + pad(packNum);
  const subIt = root.getFoldersByName(subName);
  return subIt.hasNext() ? subIt.next() : root.createFolder(subName);
}

// Одна общая папка верхнего уровня для всех удалённых фото — без подпапок, одной
// кучей, как и просили. Имя файла при переносе не меняется — оно и есть его
// постоянный идентификатор.
function getDeletedPhotosFolder() {
  if (ROOT_FOLDER_ID) { // боевой режим: «Удалённые фото» — подпапка внутри папки проекта
    const root = getRootFolder();
    const itIn = root.getFoldersByName(DELETED_FOLDER_NAME);
    return itIn.hasNext() ? itIn.next() : root.createFolder(DELETED_FOLDER_NAME);
  }
  const it = DriveApp.getFoldersByName(DELETED_FOLDER_NAME);
  return it.hasNext() ? it.next() : DriveApp.createFolder(DELETED_FOLDER_NAME);
}

// Переносит файл (по ссылке на него) в папку удалённых фото — не копирует, а именно
// переносит: добавляет в папку назначения и убирает из всех прежних папок.
function moveFileToDeletedFolder(url) {
  try {
    const m = url.match(/\/d\/([a-zA-Z0-9_-]+)/) || url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (!m) return;
    const file = DriveApp.getFileById(m[1]);
    const deletedFolder = getDeletedPhotosFolder();
    deletedFolder.addFile(file);
    const parents = file.getParents();
    while (parents.hasNext()) {
      const parent = parents.next();
      if (parent.getId() !== deletedFolder.getId()) parent.removeFile(file);
    }
  } catch (e) { /* файл уже не найден или недоступен — не мешаем основной операции */ }
}

// v88/v89: имена файлов теперь английские (pack030_position02_photo01.jpg, pack030_overall_audio01.webm).
// Файлы, загруженные раньше, остаются с русскими именами (пачка030_позиция02_фото01.jpg) и не переименовываются;
// эта функция даёт русский вариант префикса, чтобы их узнавать и не повторять их номера.
function legacyPrefix(prefix) {
  return String(prefix).replace(/^pack/, 'пачка').replace('_position', '_позиция').replace('_overall_', '_общее_')
    .replace(/_photo$/, '_фото').replace(/_audio$/, '_аудио');
}

// v92: расширение видеофайла — по имени, а если его нет или оно странное — по типу файла
function videoExt(filename, mime) {
  const m = String(filename || '').toLowerCase().match(/\.([a-z0-9]{2,4})$/);
  if (m && ['mov', 'mp4', 'm4v', 'webm', '3gp', 'mkv', 'avi'].indexOf(m[1]) !== -1) return m[1];
  const t = String(mime || '').toLowerCase();
  if (t.indexOf('mp4') !== -1) return 'mp4';
  if (t.indexOf('webm') !== -1) return 'webm';
  return 'mov';
}

// Ищет наибольший уже использованный номер фото с данным префиксом имени файла
// (например "пачка030_позиция02_фото") — смотрит и в рабочей папке, и в папке
// удалённых, чтобы номер не переиспользовался повторно даже после удаления фото.
// Возвращает следующий свободный номер (максимум найденного + 1, или 1, если пусто).
function getNextPhotoNumber(prefix, folder) {
  let maxNum = 0;
  const esc = function (x) { return x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };
  const re = new RegExp('^' + esc(prefix) + '(\\d+)');
  const reOld = new RegExp('^' + esc(legacyPrefix(prefix)) + '(\\d+)'); // v88: старые файлы с русскими именами тоже занимают номера
  function scan(f) {
    const it = f.getFiles();
    while (it.hasNext()) {
      const name = it.next().getName();
      const match = name.match(re) || name.match(reOld);
      if (match) {
        const n = parseInt(match[1], 10);
        if (n > maxNum) maxNum = n;
      }
    }
  }
  scan(folder);
  scan(getDeletedPhotosFolder());
  return maxNum + 1;
}

// По ссылке на уже загруженный файл достаёт его настоящее имя прямо с Диска —
// используется, когда при пересохранении позиции файл повторно не загружается,
// а его ссылка просто переносится как есть (см. обработку типа 'position' в doPost).
function getDriveFilenameFromUrl(url) {
  try {
    const m = url.match(/\/d\/([a-zA-Z0-9_-]+)/) || url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (!m) return null;
    return DriveApp.getFileById(m[1]).getName();
  } catch (e) {
    return null;
  }
}

// Переименовывает файл на Диске по ссылке на него — используется, когда у уже
// существующего фото настоящее имя не соответствует принятому виду (например,
// осталось от более ранней версии приложения), чтобы имя файла на Диске тоже
// стало правильным, а не только отображаемый в Таблице текст.
function renameFileByUrl(url, newName) {
  try {
    const m = url.match(/\/d\/([a-zA-Z0-9_-]+)/) || url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (!m) return false;
    DriveApp.getFileById(m[1]).setName(newName);
    return true;
  } catch (e) {
    return false;
  }
}

function saveFile(base64, filename, folder, sid) {
  const match = base64.match(/^data:(.*);base64,(.*)$/);
  if (!match) throw new Error('Некорректный base64');
  const contentType = match[1];
  const data = match[2];
  const blob = Utilities.newBlob(Utilities.base64Decode(data), contentType, filename);
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  const descr = (sid ? 'sid:' + sid : '') + (_who ? (sid ? ';' : '') + 'by:' + _who : '');
  if (descr) file.setDescription(descr);
  return file.getUrl();
}

// Строит содержимое ячейки с несколькими кликабельными ссылками подряд,
// разделёнными ", " — каждое имя файла ссылается на свой Drive-файл.
// Записывает распознанный текст звуковой заметки в отдельный лист "заметки_текст" —
// сама заметка в приложении остаётся просто звуком, это чисто для последующего поиска
// по смыслу. Рядом — кликабельная ссылка на сам звук и ссылка "перейти к позиции"
// (переход по номеру строки на момент записи — если позиция позже не удалялась и
// строки выше неё в Таблице не двигались, приведёт точно на нужное место; это
// удобство "в большинстве случаев", не железная гарантия при поздних удалениях).
function logVoiceNote(pack, posNum, filename, url, text, targetRow, posSheet) {
  try {
    const ss = SpreadsheetApp.openById(SHEET_ID);
    const notesSheet = getOrCreateSheet(ss, NOTES_TEXT_SHEET_NAME,
      ['время', 'пачка', 'позиция', 'аудио', 'распознанный текст', 'ссылка на позицию'], [5]);
    const gid = posSheet.getSheetId();
    const jumpUrl = 'https://docs.google.com/spreadsheets/d/' + SHEET_ID + '/edit#gid=' + gid + '&range=A' + targetRow;

    notesSheet.appendRow([new Date(), pack, posNum, '', text, '']);
    const row = notesSheet.getLastRow();
    writePackCell(notesSheet, row, pack);
    notesSheet.getRange(row, 4).setRichTextValue(SpreadsheetApp.newRichTextValue().setText(filename).setLinkUrl(url).build());
    notesSheet.getRange(row, 6).setRichTextValue(SpreadsheetApp.newRichTextValue().setText('перейти к позиции').setLinkUrl(jumpUrl).build());
  } catch (e) {
    appendErrorLogToGithub('[' + new Date().toISOString() + '] пачка=' + pack + ' поз=' + posNum +
      ' не удалось записать заметку в лист "' + NOTES_TEXT_SHEET_NAME + '": ' + e.toString());
  }
}

function buildMultiLinkCell(items) {
  if (!items.length) return null;
  const text = items.map(it => it.filename).join(', ');
  const builder = SpreadsheetApp.newRichTextValue().setText(text);
  let pos = 0;
  items.forEach(it => {
    const start = pos;
    const end = pos + it.filename.length;
    builder.setLinkUrl(start, end, it.url);
    pos = end + 2; // пропустить ", "
  });
  return builder.build();
}

// Достаёт уже существующие ссылки из ячейки (имя файла + url), чтобы дописать новые
function readCellLinks(sheet, row, col) {
  const rt = sheet.getRange(row, col).getRichTextValue();
  if (!rt) return [];
  return rt.getRuns()
    .map(run => ({ filename: run.getText(), url: run.getLinkUrl() }))
    .filter(it => it.url);
}

// Достаёт просто список ссылок (без имён) из уже прочитанного объекта RichTextValue —
// используется в doGet, где значения читаются пачкой (getRichTextValues), а не по одной ячейке
function linksFromRichText(rt) {
  if (!rt) return [];
  return rt.getRuns().map(r => r.getLinkUrl()).filter(u => !!u);
}

// Пишет номер пачки в столбец B так, чтобы Таблица гарантированно не съела ведущие нули.
function writePackCell(sheet, row, packValue) {
  const cell = sheet.getRange(row, 2);
  cell.setNumberFormat('@');
  cell.setValue(String(packValue));
}

function getOrCreateSheet(ss, name, header, wrapCols) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  if (sheet.getLastRow() === 0) sheet.appendRow(header);
  // v84: у уже существующего листа дописываем недостающие заголовки СПРАВА (колонки не двигаем)
  const hc = sheet.getLastColumn();
  if (hc < header.length) sheet.getRange(1, hc + 1, 1, header.length - hc).setValues([header.slice(hc)]);
  sheet.getRange('B:B').setNumberFormat('@');
  (wrapCols || []).forEach(col => {
    sheet.setColumnWidth(col, 220);
    sheet.getRange(1, col, sheet.getMaxRows(), 1).setWrap(true);
  });
  return sheet;
}

/**
 * ОДНОРАЗОВАЯ миграция: приводит уже существующие в обоих листах номера пачек
 * к трёхзначному текстовому виду (30 -> "030", 999 -> "999").
 * Запустить один раз вручную из редактора Apps Script.
 */
function migratePackNumbersToPadded() {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  [POS_SHEET_NAME, PACK_PHOTOS_SHEET_NAME].forEach(name => {
    const sheet = ss.getSheetByName(name);
    if (!sheet || sheet.getLastRow() < 2) return;
    sheet.getRange('B:B').setNumberFormat('@');
    const lastRow = sheet.getLastRow();
    const range = sheet.getRange(2, 2, lastRow - 1, 1);
    const values = range.getValues();
    const fixed = values.map(row => {
      const n = parseInt(row[0], 10);
      return [isNaN(n) ? row[0] : String(n).padStart(3, '0')];
    });
    range.setValues(fixed);
  });
}

/**
 * ОДНОРАЗОВАЯ миграция: когда в код добавили колонку "комментарий" (вставили в
 * середину, между "текст" и "фото"), сама Таблица со старыми данными об этом не
 * узнала — старые ссылки на фото/аудио остались физически в прежних колонках,
 * а код с тех пор трактует их как что-то другое. Эта функция:
 *  1) переписывает строку заголовков обоих листов на актуальный вид (она не
 *     обновляется сама на уже существующих листах — так устроена getOrCreateSheet);
 *  2) для каждой уже существующей строки проверяет: если в колонке "комментарий"
 *     оказались ссылки (у настоящего, руками написанного комментария ссылок
 *     никогда не бывает) — это старые фото не на своём месте, переносит их в
 *     колонку "фото", а то, что было в колонке "фото" (старое аудио), переносит
 *     в колонку "аудио", саму колонку "комментарий" очищает;
 *  3) отдельно проверяет случай, когда фото в строке вообще не было, но в
 *     колонке "фото" осталось старое аудио (по имени файла, оно содержит
 *     "_аудио") — переносит его в колонку "аудио".
 * Запустить один раз вручную из редактора Apps Script.
 */
function migrateCommentColumnInsertion() {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const log = [];

  function migrateSheet(sheetName, header, commentCol, photoCol, audioCol) {
    const sheet = ss.getSheetByName(sheetName);
    if (!sheet) { log.push(sheetName + ': лист не найден, пропущен'); return; }

    // Заголовок — обновляем всегда, это просто текст в первой строке, безопасно
    sheet.getRange(1, 1, 1, header.length).setValues([header]);

    const lastRow = sheet.getLastRow();
    if (lastRow < 2) { log.push(sheetName + ': данных нет, только заголовок обновлён'); return; }

    let migrated = 0;
    for (let row = 2; row <= lastRow; row++) {
      const commentLinks = readCellLinks(sheet, row, commentCol);
      const photoLinks = readCellLinks(sheet, row, photoCol);

      const commentHasLinks = commentLinks.length > 0; // настоящий текстовый комментарий ссылок не содержит никогда
      const photoLooksLikeOldAudio = !commentHasLinks && photoLinks.length > 0 &&
        photoLinks.every(l => l.filename.indexOf('_аудио') !== -1 || l.filename.indexOf('_audio') !== -1);

      if (commentHasLinks) {
        // Старые фото были в comment-колонке, старое аудио — в photo-колонке
        sheet.getRange(row, photoCol).setRichTextValue(buildMultiLinkCell(commentLinks));
        if (photoLinks.length) {
          sheet.getRange(row, audioCol).setRichTextValue(buildMultiLinkCell(photoLinks));
        }
        sheet.getRange(row, commentCol).clearContent();
        migrated++;
      } else if (photoLooksLikeOldAudio) {
        // Фото не было вообще, но в photo-колонке осталось старое аудио
        sheet.getRange(row, audioCol).setRichTextValue(buildMultiLinkCell(photoLinks));
        sheet.getRange(row, photoCol).clearContent();
        migrated++;
      }
    }
    log.push(sheetName + ': проверено строк ' + (lastRow - 1) + ', перенесено ' + migrated);
  }

  migrateSheet(POS_SHEET_NAME, POS_HEADER, POS_COMMENT_COL, POS_PHOTO_COL, POS_AUDIO_COL);
  migrateSheet(PACK_PHOTOS_SHEET_NAME, PACK_PHOTOS_HEADER, PACK_COMMENT_COL, PACK_PHOTO_COL, PACK_AUDIO_COL);

  Logger.log(log.join('\n'));
}

function findPositionRow(sheet, packNum, posNum) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;
  const range = sheet.getRange(2, 2, lastRow - 1, 2).getValues();
  for (let i = 0; i < range.length; i++) {
    if (String(range[i][0]) !== String(packNum)) continue;
    if (Number(range[i][1]) === Number(posNum)) return i + 2;
  }
  return null;
}

// Следующий свободный номер позиции в конкретной пачке — нужен при переносе позиции
// из одной пачки в другую (в пачке-получателе прежний номер мог быть уже занят).
function getNextPositionNumberInPack(sheet, packNum) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 1;
  const range = sheet.getRange(2, 2, lastRow - 1, 2).getValues();
  let maxNum = 0;
  range.forEach(r => {
    if (String(r[0]) === String(packNum)) {
      const n = Number(r[1]);
      if (!isNaN(n) && n > maxNum) maxNum = n;
    }
  });
  return maxNum + 1;
}

function findPackPhotoRow(sheet, packNum) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;
  const range = sheet.getRange(2, 2, lastRow - 1, 1).getValues();
  for (let i = 0; i < range.length; i++) {
    if (String(range[i][0]) === String(packNum)) return i + 2;
  }
  return null;
}

// ==================== Распознавание голоса (OpenAI) ====================

const OPENAI_TRANSCRIBE_MODEL = 'gpt-4o-transcribe';

// Принимает base64 аудио в формате data URL (data:audio/webm;base64,....),
// отправляет в OpenAI /v1/audio/transcriptions, возвращает распознанный текст.
function transcribeAudio(dataUrl) {
  const apiKey = PropertiesService.getScriptProperties().getProperty('OPENAI_API_KEY');
  if (!apiKey) throw new Error('OPENAI_API_KEY не задан в свойствах скрипта (Настройки проекта → Свойства скрипта)');

  const match = dataUrl.match(/^data:(.*);base64,(.*)$/);
  if (!match) throw new Error('Некорректный base64 у аудио');
  const mimeType = match[1];
  const data = match[2];
  const ext = (mimeType.split('/')[1] || 'webm').split(';')[0];
  const audioBlob = Utilities.newBlob(Utilities.base64Decode(data), mimeType, 'voice.' + ext);

  const options = {
    method: 'post',
    headers: { Authorization: 'Bearer ' + apiKey },
    payload: {
      file: audioBlob,
      model: OPENAI_TRANSCRIBE_MODEL,
      language: 'ru'
    },
    muteHttpExceptions: true
  };

  const response = UrlFetchApp.fetch('https://api.openai.com/v1/audio/transcriptions', options);
  const code = response.getResponseCode();
  const text = response.getContentText();
  if (code !== 200) throw new Error('OpenAI вернул ошибку ' + code + ': ' + text);

  const json = JSON.parse(text);
  return json.text || '';
}

// ==================== Журнал в таблице (лист "лог") ====================
// Никогда не должен мешать работе: любая ошибка внутри глотается.
let _logSheetCache = null;
let _logExtra = ''; // сюда обработчик позиции кладёт «создана новая строка 12» и т.п. — попадает в строку «готово»

function logEvent(reqId, event, where, details) {
  try {
    if (!_logSheetCache) {
      const ss = SpreadsheetApp.openById(SHEET_ID);
      let sh = ss.getSheetByName(LOG_SHEET_NAME);
      if (sh && sh.getLastColumn() < 6) sh.getRange(1, 6).setValue('кто'); // v83: колонка «кто» в уже существующем логе
      if (!sh) {
        sh = ss.insertSheet(LOG_SHEET_NAME);
        sh.getRange('A:F').setNumberFormat('@'); // чтобы "008" и миллисекунды не превращались в числа и даты
        sh.appendRow(LOG_HEADER);
        sh.setFrozenRows(1);
        sh.setColumnWidth(1, 150);
        sh.setColumnWidth(5, 500);
      }
      _logSheetCache = sh;
    }
    const tz = _logSheetCache.getParent().getSpreadsheetTimeZone();
    const ts = Utilities.formatDate(new Date(), tz, 'dd.MM.yyyy HH:mm:ss.SSS');
    _logSheetCache.appendRow([ts, reqId || '', event || '', where || '', details || '', _who || '']);
  } catch (err) { /* лог не должен ломать работу приложения */ }
}

// Что из запроса стоит записать в журнал. null — этот тип не логируем (например, распознавание голоса).
function describeRequest(e) {
  const d = JSON.parse(e.postData.contents);
  const logged = ['position', 'pack_photo', 'pack_photo_remove', 'delete_position', 'move_position',
    'video_upload_start', 'video_upload_done', 'pack_video_remove', 'pack_comment', 'pack_audio_note'];
  if (logged.indexOf(d.type) === -1) return null;
  const where = (d.pack !== undefined && d.pack !== null && d.pack !== '' ? 'пачка ' + d.pack : '') + (d.posNum !== undefined && d.posNum !== null ? ' поз ' + d.posNum : '');
  let details = '';
  if (d.type === 'position') {
    const photos = d.photos || [];
    const fresh = photos.filter(x => typeof x === 'string' && x.indexOf('data:') === 0).length;
    details = 'фото ' + photos.length + ' (свежих ' + fresh + ', с ID ' + (d.photoIds || []).filter(Boolean).length + '), аудио ' + (d.audioClips || []).length + ', кол-во ' + d.qty;
  } else if (d.type === 'pack_photo') {
    details = 'размер ' + Math.round(String(d.photo || '').length / 1024) + ' КБ (base64)' + (d.photoId ? ', с ID' : ', без ID');
  } else if (d.type === 'video_upload_start') {
    details = (d.kind === 'overall' ? 'видео пачки' : 'видео позиции') + ', ' + Math.round(Number(d.size || 0) / 1048576) + ' МБ, файл ' + String(d.filename || '').slice(0, 60);
  } else if (d.type === 'video_upload_done') {
    details = (d.kind === 'overall' ? 'видео пачки' : 'видео позиции') + ', ID ' + String(d.fileId || '').slice(0, 8);
  } else if (d.type === 'pack_video_remove') {
    details = 'убрано видео пачки';
  } else if (d.type === 'pack_comment') {
    details = 'комментарий пачки, ' + String(d.comment || '').length + ' симв.';
  } else if (d.type === 'pack_audio_note') {
    details = 'звуковая заметка пачки, ' + Math.round(String(d.audio || '').length / 1024) + ' КБ (base64)';
  }
  return { type: d.type, where: where, details: details };
}

// ---------- v82-test: вход через Google (прототип) ----------
const AUTH_CLIENT_ID = '405482906699-mi9cp7c36qgi5vemsrgg4886goisapls.apps.googleusercontent.com';

// Проверяет подтверждение входа (ID-токен), выданное Google приложению. Возвращает почту.
// Результат проверки запоминается в кэше до конца жизни токена, чтобы следующие запросы
// с тем же токеном не ходили к Google (это быстрее: проверка у Google занимает доли секунды).
function verifyIdToken(idToken) {
  if (!idToken || typeof idToken !== 'string') return { ok: false, error: 'нет токена' };
  const cache = CacheService.getScriptCache();
  const key = 'idt:' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, idToken)).substring(0, 40);
  const hit = cache.get(key);
  if (hit) {
    const c = JSON.parse(hit);
    if (c.exp * 1000 > Date.now()) return { ok: true, email: c.email, exp: c.exp, cached: true };
  }
  const res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken),
    { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) return { ok: false, error: 'Google не принял токен (код ' + res.getResponseCode() + ')' };
  const t = JSON.parse(res.getContentText());
  if (t.aud !== AUTH_CLIENT_ID) return { ok: false, error: 'токен выдан не для этого приложения' };
  if (t.iss !== 'accounts.google.com' && t.iss !== 'https://accounts.google.com') return { ok: false, error: 'неверный издатель токена' };
  if (String(t.email_verified) !== 'true' || !t.email) return { ok: false, error: 'почта не подтверждена' };
  const exp = Number(t.exp);
  if (!exp || exp * 1000 < Date.now()) return { ok: false, error: 'токен просрочен' };
  const ttl = Math.min(Math.floor(exp - Date.now() / 1000), 21600);
  if (ttl > 0) cache.put(key, JSON.stringify({ email: t.email, exp: exp }), ttl);
  return { ok: true, email: t.email, exp: exp, cached: false };
}

// ---------- v85-test: собственный пропуск ----------
const SESSION_DAYS = 14;        // сколько живёт пропуск
const SESSION_RENEW_DAYS = 7;   // если осталось меньше — auth_check выдаёт новый
function sessionSecret() {
  const props = PropertiesService.getScriptProperties();
  let sec = props.getProperty('SESSION_SECRET');
  if (!sec) {
    sec = Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid();
    props.setProperty('SESSION_SECRET', sec);
  }
  return sec;
}
function sessionVer() {
  return PropertiesService.getScriptProperties().getProperty('SESSION_VER') || '1';
}
function sessionSign(body) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(body, sessionSecret()));
}
// Выдаёт пропуск: «тело.подпись», тело — base64 от JSON {e: почта, x: конец (сек), v: версия}.
function makeSession(email) {
  const x = Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400;
  const body = Utilities.base64EncodeWebSafe(JSON.stringify({ e: String(email).toLowerCase(), x: x, v: sessionVer() }));
  return { token: body + '.' + sessionSign(body), exp: x };
}
// Проверяет пропуск. Возвращает { ok, email, exp } или { ok:false, error }.
function verifySession(tok) {
  if (!tok || typeof tok !== 'string' || tok.indexOf('.') < 1) return { ok: false, error: 'нет пропуска' };
  const parts = tok.split('.');
  if (parts.length !== 2) return { ok: false, error: 'пропуск повреждён' };
  const want = sessionSign(parts[0]);
  const got = parts[1];
  let diff = want.length ^ got.length;                       // сравнение без раннего выхода
  for (let i = 0; i < want.length && i < got.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i);
  if (diff !== 0) return { ok: false, error: 'пропуск не настоящий' };
  let p;
  try { p = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString()); } catch (e) { return { ok: false, error: 'пропуск повреждён' }; }
  if (!p || !p.e || !p.x) return { ok: false, error: 'пропуск повреждён' };
  if (String(p.v) !== sessionVer()) return { ok: false, error: 'пропуск отозван' };
  if (p.x * 1000 < Date.now()) return { ok: false, error: 'пропуск просрочен' };
  return { ok: true, email: p.e, exp: p.x };
}

// ---------- v84-test: «только свои» ----------
// Можно ли этому человеку менять запись, созданную createdBy. Пока вход не обязателен — можно всё.
function canChangeOwn(createdBy) {
  if (!AUTH_REQUIRED) return true;
  if (_auth && _auth.rank >= 3) return true;           // Редактор
  const c = String(createdBy || '').trim().toLowerCase();
  return !!c && c === String(_who || '').toLowerCase();  // Оператор — только свои; без автора — нельзя
}
function forbiddenOwn(what) {
  _logExtra = 'отказ: ' + what + ' можно только свои';
  return respond({ ok: false, code: 'forbidden', error: 'можно ' + what + ' только свои' });
}
// Автор файла из описания на Диске (by:почта); пусто, если не записан.
function fileAuthorByUrl(url) {
  try {
    const id = fileIdFromUrl(url);
    if (!id) return '';
    const m = String(DriveApp.getFileById(id).getDescription() || '').match(/(?:^|;)by:([^;\s]+)/);
    return m ? m[1] : '';
  } catch (e) { return ''; }
}

// ---------- v83-test: доступы ----------
const AUTH_REQUIRED = true;        // v90: ВКЛЮЧЕНО (только тест). true — без входа и без записи в списке доступа запросы отклоняются
const LEGACY_PROJECT = 'тест';     // прежний проект: старая таблица (LEGACY_SHEET_ID), папки по названию
const PROJECTS_SHEET_NAME = 'проекты';
const PROJECTS_HEADER = ['код', 'название', 'папка (название на Диске)', 'ID папки', 'ID таблицы', '', 'список для выбора (не трогать)'];
const ADMIN_LAYOUT_VER = '2';
let _project = null; // проект текущего запроса: { code, lc, name, folderId, sheetId, ... }
const ADMIN_SHEET_TITLE = 'Опись — доступ и проекты (тест)';
const ACCESS_SHEET_NAME = 'доступ';
const ACCESS_HEADER = ['почта', 'роль', 'проект', 'заметка'];
const ROLE_RANK = { 'просмотр': 1, 'оператор': 2, 'редактор': 3 };
const ROLE_NAME = { 1: 'Просмотр', 2: 'Оператор', 3: 'Редактор' };
// Минимальная роль для каждого типа запроса: 1 — любой допущенный, 2 — оператор и выше, 3 — только редактор.
// Неизвестный тип требует редактора. auth_check только сообщает роль, права не требует.
const MIN_ROLE = { read: 1, auth_check: 0, auth_login: 0, log_error: 1, position: 2, pack_photo: 2, pack_comment: 2,
  pack_audio_note: 2, transcribe: 2, delete_position: 2, move_position: 2, pack_photo_remove: 2,
  video_upload_start: 2, video_upload_done: 2, pack_video_remove: 2 };
let _who = '';     // почта того, кто сделал текущий запрос (попадает в колонку «кто» лога)
let _auth = null;  // результат проверки текущего запроса
let _accessErr = ''; // последняя ошибка при чтении списка доступа (пишется в лог)
let _authMs = 0;   // сколько заняла проверка входа в этом запросе

// Таблица доступа лежит отдельно от таблицы проекта. Создаётся сама, при первом обращении.
const OWNER_EMAIL = 'secondr.test.app@gmail.com'; // запасная почта владельца, если скрипт не смог узнать свою
function ownerEmail() {
  try { const e = String(Session.getEffectiveUser().getEmail() || '').toLowerCase(); if (e) return e; } catch (err) {}
  return OWNER_EMAIL;
}

function getAdminSpreadsheet() {
  const props = PropertiesService.getScriptProperties();
  const open = function () {
    const id = props.getProperty('ADMIN_SHEET_ID');
    if (!id) return null;
    try { return SpreadsheetApp.openById(id); } catch (e) { return null; }
  };
  let ss = open();
  if (ss) return ss;
  return withScriptLock(function () {
    ss = open();
    if (ss) return ss;
    // v83.1: сначала ищем уже созданную таблицу доступа (самую раннюю), чтобы не плодить копии
    let best = null;
    const it = DriveApp.getFilesByName(ADMIN_SHEET_TITLE);
    while (it.hasNext()) { const f = it.next(); if (!best || f.getDateCreated() < best.getDateCreated()) best = f; }
    if (best) { props.setProperty('ADMIN_SHEET_ID', best.getId()); ss = open(); if (ss) return ss; }
    ss = SpreadsheetApp.create(ADMIN_SHEET_TITLE);
    props.setProperty('ADMIN_SHEET_ID', ss.getId()); // сразу запоминаем: если дальше что-то упадёт, новая таблица не создастся
    const sh = ss.getSheets()[0];
    sh.setName(ACCESS_SHEET_NAME);
    sh.appendRow(ACCESS_HEADER);
    sh.setFrozenRows(1);
    sh.appendRow([ownerEmail(), 'Редактор', '*', 'владелец (создано автоматически)']);
    return ss;
  }, 30000);
}

// Приводит таблицу доступа к виду v86: заголовок «проект», лист «проекты», выпадающие списки. Один раз на таблицу.
function ensureAdminLayout(ss) {
  const props = PropertiesService.getScriptProperties();
  const mark = ADMIN_LAYOUT_VER + ':' + ss.getId();
  if (props.getProperty('ADMIN_LAYOUT') === mark) return;
  withScriptLock(function () {
    if (props.getProperty('ADMIN_LAYOUT') === mark) return;
    const acc = ss.getSheetByName(ACCESS_SHEET_NAME);
    if (acc) acc.getRange(1, 1, 1, ACCESS_HEADER.length).setValues([ACCESS_HEADER]);
    let pr = ss.getSheetByName(PROJECTS_SHEET_NAME);
    if (!pr) {
      pr = ss.insertSheet(PROJECTS_SHEET_NAME);
      pr.appendRow(PROJECTS_HEADER);
      pr.setFrozenRows(1);
      pr.appendRow([LEGACY_PROJECT, 'First Project (тест)', '', '', LEGACY_SHEET_ID]);
    }
    try {
      // v87: без функций и запятых — одинаково читается и в русской, и в английской таблице (в v86 FILTER с запятыми в ru_RU давал #ERROR!)
      pr.getRange('G2').setFormula('={"*";A2:A}');
      if (acc) {
        acc.getRange('B2:B1000').setDataValidation(SpreadsheetApp.newDataValidation()
          .requireValueInList(['Просмотр', 'Оператор', 'Редактор'], true).setAllowInvalid(false).build());
        acc.getRange('C2:C1000').setDataValidation(SpreadsheetApp.newDataValidation()
          .requireValueInRange(pr.getRange('G2:G1000'), true).setAllowInvalid(false).build());
      }
    } catch (e) { _accessErr = 'выпадающие списки не созданы: ' + e; }
    props.setProperty('ADMIN_LAYOUT', mark);
  }, 30000);
}

function loadAccessList() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('acl:v2');
  if (hit) return JSON.parse(hit);
  const adminSs = getAdminSpreadsheet();
  ensureAdminLayout(adminSs);
  const sh = adminSs.getSheetByName(ACCESS_SHEET_NAME);
  const list = [];
  if (sh && sh.getLastRow() >= 2) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().forEach(function (r) {
      const email = String(r[0] || '').trim().toLowerCase();
      const rank = ROLE_RANK[String(r[1] || '').trim().toLowerCase()] || 0;
      if (!email || !rank) return;
      const projects = String(r[2] || '').split(/[,;]+/).map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
      list.push({ email: email, rank: rank, projects: projects });
    });
  }
  if (!list.length && sh) {
    // v83.1: в списке нет ни одного человека — возвращаем владельца, чтобы не остаться без доступа
    const o = ownerEmail();
    withScriptLock(function () {
      if (sh.getLastRow() < 2) sh.appendRow([o, 'Редактор', '*', 'владелец (восстановлено автоматически)']);
    }, 10000);
    list.push({ email: o, rank: 3, projects: ['*'] });
  }
  cache.put('acl:v2', JSON.stringify(list), 60);
  return list;
}

// Высшая роль этого человека в проекте с кодом code: 0 — нет доступа, 1 Просмотр, 2 Оператор, 3 Редактор.
// «*» (все проекты) учитывается только у владельца скрипта.
function accessRankFor(email, code) {
  const e = String(email || '').toLowerCase();
  const c = String(code || '').trim().toLowerCase();
  const isOwner = e === String(ownerEmail()).toLowerCase();
  let best = 0;
  loadAccessList().forEach(function (r) {
    if (r.email !== e) return;
    if ((isOwner && r.projects.indexOf('*') !== -1) || (c && r.projects.indexOf(c) !== -1)) best = Math.max(best, r.rank);
  });
  return best;
}

// ---------- v86-test: проекты ----------
function loadProjects() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get('prj:v1');
  if (hit) return JSON.parse(hit);
  const adminSs = getAdminSpreadsheet();
  ensureAdminLayout(adminSs);
  const sh = adminSs.getSheetByName(PROJECTS_SHEET_NAME);
  const list = [];
  const seen = {};
  if (sh && sh.getLastRow() >= 2) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues().forEach(function (r, i) {
      const code = String(r[0] || '').trim();
      if (!code || seen[code.toLowerCase()]) return;
      seen[code.toLowerCase()] = true;
      list.push({ code: code, lc: code.toLowerCase(), name: String(r[1] || '').trim() || code, folderName: String(r[2] || '').trim(),
        folderId: String(r[3] || '').trim(), sheetId: String(r[4] || '').trim(), row: i + 2 });
    });
  }
  cache.put('prj:v1', JSON.stringify(list), 60);
  return list;
}

function findRootFolderByName(name) {
  const rootId = DriveApp.getRootFolder().getId();
  const it = DriveApp.getFoldersByName(name);
  while (it.hasNext()) {
    const f = it.next();
    const ps = f.getParents();
    while (ps.hasNext()) if (ps.next().getId() === rootId) return f;
  }
  return null;
}

// v94: где создавать папки проектов — там же, где лежит таблица доступа (если не получилось — корень Диска)
function projectsParentFolder() {
  try {
    const it = DriveApp.getFileById(getAdminSpreadsheet().getId()).getParents();
    if (it.hasNext()) return it.next();
  } catch (e) { _accessErr = 'папка таблицы доступа не определена, проекты создаются в корне: ' + e; }
  return DriveApp.getRootFolder();
}
function findOrCreateProjectFolder(name) {
  const parent = projectsParentFolder();
  if (parent.getId() === DriveApp.getRootFolder().getId()) return findRootFolderByName(name) || DriveApp.createFolder(name);
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

// Создаёт, если ещё нет, папку проекта (рядом с таблицей доступа) и таблицу данных; ID сразу записывает в лист «проекты».
function ensureProjectResources(p) {
  const isLegacy = p.lc === LEGACY_PROJECT.toLowerCase();
  if (p.sheetId && (p.folderId || isLegacy)) return p;
  return withScriptLock(function () {
    const cache = CacheService.getScriptCache();
    cache.remove('prj:v1');
    const fresh = loadProjects().filter(function (x) { return x.lc === p.lc; })[0] || p;
    const sh = getAdminSpreadsheet().getSheetByName(PROJECTS_SHEET_NAME);
    let folderId = fresh.folderId, sheetId = fresh.sheetId;
    const fname = fresh.folderName || fresh.name;
    if (!folderId && !isLegacy) {
      const folder = findOrCreateProjectFolder(fname);
      folderId = folder.getId();
      sh.getRange(fresh.row, 3).setValue(fname);
      sh.getRange(fresh.row, 4).setValue(folderId);
    }
    if (!sheetId) {
      if (isLegacy) {
        sheetId = LEGACY_SHEET_ID;
        sh.getRange(fresh.row, 5).setValue(sheetId);
      } else {
        const ss = SpreadsheetApp.create('Опись — ' + fresh.name);
        sheetId = ss.getId();
        sh.getRange(fresh.row, 5).setValue(sheetId);
        try { DriveApp.getFileById(sheetId).moveTo(DriveApp.getFolderById(folderId)); } catch (e) { _accessErr = 'таблица проекта не перенесена в папку: ' + e; }
      }
    }
    cache.remove('prj:v1');
    return Object.assign({}, fresh, { folderId: folderId, sheetId: sheetId, folderName: fname });
  }, 30000);
}

// Подставляет таблицу и папку проекта в настройки текущего запроса.
function setProjectVars(p) {
  _project = p || null;
  SHEET_ID = (p && p.sheetId) || '';
  ROOT_FOLDER_ID = (p && p.folderId) || '';
  _logSheetCache = null; // лист журнала у каждого проекта свой
}
function resetProjectVars() { _project = null; SHEET_ID = LEGACY_SHEET_ID; ROOT_FOLDER_ID = ''; _logSheetCache = null; }
function _pk() { return _project ? _project.lc + ':' : ''; } // префикс ключей «занято», чтобы пачка 001 разных проектов не мешала друг другу

// Проекты, доступные этой почте, с ролью в каждом.
function projectsFor(email) {
  const out = [];
  loadProjects().forEach(function (p) {
    const rank = accessRankFor(email, p.lc);
    if (rank) out.push({ code: p.code, name: p.name, rank: rank, role: ROLE_NAME[rank] });
  });
  return out;
}

// Проверяет, кто делает запрос и можно ли ему это действие.
// Возвращает { ok:true, email, rank, role, ... } или { ok:false, code:'auth'|'forbidden', error, email }.
function authorize(type, idToken, session, projectCode) {
  let email = '', loginNew = false, problem = '', sessExp = 0;
  if (session) {
    const sv = verifySession(session);
    if (sv.ok) { email = String(sv.email).toLowerCase(); sessExp = sv.exp; } else { problem = sv.error; }
  }
  if (!email && idToken) {
    const v = verifyIdToken(idToken);
    if (v.ok) { email = String(v.email).toLowerCase(); loginNew = !v.cached; problem = ''; } else { problem = v.error; }
  }
  const pc = String(projectCode || '').trim().toLowerCase();
  if (type === 'auth_check' || type === 'auth_login') {
    if (!email) return { ok: false, code: 'auth', error: problem || 'нет токена' };
    let projects = [];
    try { projects = projectsFor(email); } catch (err) { _accessErr = String(err); }
    return { ok: true, email: email, projects: projects, noAccess: !projects.length, loginNew: loginNew,
      required: AUTH_REQUIRED, sessExp: sessExp, viaSession: !!sessExp };
  }
  if (!AUTH_REQUIRED) {
    if (!pc) return { ok: false, code: 'project', error: 'не выбран проект или такого проекта нет', email: email };
    return { ok: true, email: email, rank: 3, role: 'Редактор', anonymous: !email, loginNew: loginNew };
  }
  if (!email) return { ok: false, code: 'auth', error: (idToken || session) ? ('вход не подтверждён: ' + problem) : 'нужен вход через Google' };
  if (!pc) return { ok: false, code: 'project', error: 'не выбран проект или такого проекта нет', email: email };
  let rank = 0;
  try { rank = accessRankFor(email, pc); } catch (err) { _accessErr = String(err); rank = 0; }
  const need = MIN_ROLE[type] === undefined ? 3 : MIN_ROLE[type];
  if (!rank) return { ok: false, code: 'forbidden', error: 'нет доступа к проекту', email: email };
  if (rank < need) return { ok: false, code: 'forbidden', error: 'недостаточно прав (' + ROLE_NAME[rank] + ')', email: email };
  return { ok: true, email: email, rank: rank, role: ROLE_NAME[rank], loginNew: loginNew };
}

// Общий вход для doPost и doGet: возвращает результат проверки; при отказе пишет его в лог.
function checkRequestAccess(reqId, type, idToken, where, session, project, opened) {
  const t0 = Date.now();
  let a;
  _accessErr = '';
  try {
    let proj = null;
    const isAuthType = type === 'auth_check' || type === 'auth_login';
    if (!isAuthType) {
      const want = String(project || '').trim().toLowerCase() || (!AUTH_REQUIRED ? LEGACY_PROJECT.toLowerCase() : '');
      proj = want ? (loadProjects().filter(function (x) { return x.lc === want; })[0] || null) : null;
      setProjectVars(proj && proj.sheetId ? proj : null); // чтобы отказ попал в журнал именно этого проекта (если у него уже есть таблица)
    }
    a = authorize(type, idToken, session, proj ? proj.lc : '');
    if (a.ok && !isAuthType) setProjectVars(ensureProjectResources(proj));
  } catch (err) {
    if (!AUTH_REQUIRED) resetProjectVars();
    a = AUTH_REQUIRED ? { ok: false, code: 'auth', error: 'ошибка проверки входа: ' + err }
                      : { ok: true, email: '', rank: 3, role: 'Редактор', anonymous: true };
  }
  _authMs = Date.now() - t0;
  _who = a.email || '';
  _auth = a;
  if (_accessErr) logEvent(reqId, 'ошибка доступа', where || '', _accessErr);
  if (!a.ok) {
    logEvent(reqId, 'отказ: ' + a.code, where || '', a.error + ' (запрос ' + type + ')');
  } else if (a.loginNew && a.email) {
    logEvent(reqId, 'вход', '', a.projects ? (a.noAccess ? 'проектов: 0 (нет доступа)' : ('проекты: ' + a.projects.map(function (p) { return p.code; }).join(', '))) : ('роль ' + (a.role || 'нет доступа')));
  }
  // v93: человек открыл проект — строка в журнал этого проекта (приложение шлёт auth_check с opened при запуске и выборе проекта)
  if (a.ok && type === 'auth_check' && opened && !a.noAccess && a.email) {
    try {
      const want = String(project || '').trim().toLowerCase();
      const pr = want ? (a.projects || []).filter(function (x) { return String(x.code).toLowerCase() === want; })[0] : null;
      const pp = pr ? (loadProjects().filter(function (x) { return x.lc === want; })[0] || null) : null;
      if (pp) {
        setProjectVars(ensureProjectResources(pp));
        logEvent(reqId, 'открыл проект', '', 'роль ' + pr.role);
        resetProjectVars();
      }
    } catch (err) { resetProjectVars(); }
  }
  return a;
}

function doPost(e) {
  const t0 = Date.now();
  const reqId = Utilities.getUuid().substring(0, 6);
  _logExtra = '';
  _who = '';
  resetProjectVars();
  let info = null;
  try { info = describeRequest(e); } catch (err) { info = null; }
  let reqData = {};
  try { reqData = JSON.parse(e.postData.contents) || {}; } catch (err) { reqData = {}; }
  const access = checkRequestAccess(reqId, reqData.type, reqData.idToken,
    reqData.pack !== undefined ? ('пачка ' + reqData.pack + (reqData.posNum !== undefined ? ' поз ' + reqData.posNum : '')) : '',
    reqData.session, reqData.project, reqData.opened);
  if (!access.ok) return respond({ ok: false, error: access.error, code: access.code });
  if (info) logEvent(reqId, info.type + ': получен', info.where, info.details);
  const out = doPostInner(e);
  if (info) {
    let result = '';
    try {
      const r = JSON.parse(out.getContent());
      result = r.ok ? 'ok' : 'ОШИБКА: ' + r.error;
    } catch (err) { result = '(ответ не прочитан)'; }
    logEvent(reqId, info.type + ': готово', info.where,
      'сек ' + ((Date.now() - t0) / 1000).toFixed(1) + ', ' + result + (_logExtra ? ', ' + _logExtra : ''));
  }
  return out;
}

// Типы запросов, которые целиком идут под общей блокировкой: быстрые, правят строки таблицы
// (удаление строки сдвигает все номера ниже, поэтому параллельно с другими правками нельзя).
const LOCKED_TYPES = ['delete_position', 'move_position', 'pack_photo_remove', 'pack_comment'];

function doPostInner(e) {
  let heldLock = null;
  try {
    const data = JSON.parse(e.postData.contents);
    if (LOCKED_TYPES.indexOf(data.type) !== -1) {
      heldLock = LockService.getScriptLock();
      heldLock.waitLock(30000);
    }
    // Вход через Google: сообщает почту, роль и признак «нет доступа». Не трогает таблицу и папки.
    if (data.type === 'auth_check' || data.type === 'auth_login') {
      const out = { ok: true, email: _auth.email, noAccess: !!_auth.noAccess, required: AUTH_REQUIRED,
        projects: (_auth.projects || []).map(function (p) { return { code: p.code, name: p.name, role: p.role }; }),
        cached: !_auth.loginNew, serverMs: _authMs };
      const want = String(data.project || '').trim().toLowerCase();
      const cur = want ? out.projects.filter(function (x) { return String(x.code).toLowerCase() === want; })[0] : null;
      out.role = cur ? cur.role : ''; // роль в запрошенном проекте (если проект указан)
      // Пропуск выдаём только тем, у кого есть доступ (или вход не обязателен). auth_login всегда выдаёт новый,
      // auth_check — только если старый скоро кончится (скользящие 14 дней).
      const mayHave = !_auth.noAccess || !AUTH_REQUIRED;
      if (mayHave) {
        const left = _auth.sessExp ? _auth.sessExp - Math.floor(Date.now() / 1000) : 0;
        if (data.type === 'auth_login' || !_auth.viaSession || left < SESSION_RENEW_DAYS * 86400) {
          const s = makeSession(_auth.email);
          out.session = s.token; out.sessionExp = s.exp;
        } else { out.sessionExp = _auth.sessExp; }
      }
      return respond(out);
    }

    // v91 (ПРОТОТИП, запрос без номера пачки — остаётся для страницы test-video-upload.html): загрузка большого видео прямо на Диск кусками.
    // Скрипт только открывает «сеанс докачки» Диска от имени владельца и отдаёт его адрес приложению; сами куски
    // приложение шлёт прямо на Диск, мимо скрипта (потолок запроса к скрипту около 50 МБ). Файлы прототипа
    // лежат в папке «_video_test» внутри корневой папки проекта и в таблицу не попадают.
    if (data.type === 'video_upload_start' && !data.pack) {
      const size = Number(data.size);
      if (!(size > 0) || size > 8 * 1024 * 1024 * 1024) return respond({ ok: false, error: 'неверный размер файла' });
      const origin = /^https:\/\/[a-z0-9.-]+$/i.test(String(data.origin || '')) ? String(data.origin) : '';
      const mime = /^video\/[a-z0-9.+-]+$/i.test(String(data.mime || '')) ? String(data.mime) : 'video/quicktime';
      const root = getRootFolder();
      const subIt = root.getFoldersByName('_video_test');
      const vfolder = subIt.hasNext() ? subIt.next() : root.createFolder('_video_test');
      const safe = String(data.filename || 'video').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80);
      const filename = 'video_test_' + Utilities.formatDate(new Date(), 'UTC', 'yyyyMMdd_HHmmss') + '_' + safe;
      const headers = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(size) };
      if (origin) headers.Origin = origin; // без этого Диск не разрешит браузеру слать куски (CORS)
      const r = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true', {
        method: 'post', contentType: 'application/json; charset=UTF-8', headers: headers, muteHttpExceptions: true,
        payload: JSON.stringify({ name: filename, mimeType: mime, parents: [vfolder.getId()], description: 'by:' + (_who || '') })
      });
      const loc = (r.getAllHeaders() || {}).Location || (r.getAllHeaders() || {}).location || '';
      if (r.getResponseCode() !== 200 || !loc) {
        _logExtra = 'видео: сеанс не открыт, код ' + r.getResponseCode();
        return respond({ ok: false, error: 'Диск не открыл сеанс загрузки (код ' + r.getResponseCode() + ')', detail: String(r.getContentText()).slice(0, 300) });
      }
      _logExtra = 'видео: сеанс открыт, ' + Math.round(size / 1048576) + ' МБ';
      return respond({ ok: true, uploadUrl: String(loc), filename: filename, chunkSize: 8 * 1024 * 1024 });
    }
    if (data.type === 'video_upload_done' && !data.pack) {
      const id = String(data.fileId || '');
      if (!/^[A-Za-z0-9_-]{10,}$/.test(id)) return respond({ ok: false, error: 'неверный ID файла' });
      const f = DriveApp.getFileById(id);
      f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      _logExtra = 'видео: загружено ' + f.getName() + ', ' + Math.round(f.getSize() / 1048576) + ' МБ';
      return respond({ ok: true, url: f.getUrl(), name: f.getName(), size: f.getSize() });
    }

    const ss = SpreadsheetApp.openById(SHEET_ID);
    const folder = getOrCreateFolder(data.pack);


    // v92: видео у позиции и у пачки. Файл грузится кусками прямо на Диск (см. выше), но уже в папку пачки.
    // При открытии сеанса файл получает временное имя; настоящее имя (pack030_position02_video01.mov или
    // pack030_overall_video01.mov) он получает при подтверждении, когда номер можно выдать без гонки.
    // Ссылка на видео ПОЗИЦИИ записывается вместе с сохранением позиции (поле videoLinks), ссылка на видео
    // ПАЧКИ — сразу при подтверждении (как звуковая заметка пачки).
    if (data.type === 'video_upload_start') {
      const size = Number(data.size);
      if (!(size > 0) || size > 8 * 1024 * 1024 * 1024) return respond({ ok: false, error: 'неверный размер файла' });
      const kind = data.kind === 'overall' ? 'overall' : 'position';
      if (kind === 'position' && !(Number(data.posNum) > 0)) return respond({ ok: false, error: 'не указан номер позиции' });
      const origin = /^https:\/\/[a-z0-9.-]+$/i.test(String(data.origin || '')) ? String(data.origin) : '';
      const mime = /^video\/[a-z0-9.+-]+$/i.test(String(data.mime || '')) ? String(data.mime) : 'video/quicktime';
      const tmpName = 'video_tmp_' + Utilities.formatDate(new Date(), 'UTC', 'yyyyMMdd_HHmmss') + '_' + Utilities.getUuid().slice(0, 6) + '.' + videoExt(data.filename, mime);
      const headers = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Upload-Content-Type': mime, 'X-Upload-Content-Length': String(size) };
      if (origin) headers.Origin = origin; // без этого Диск не разрешит браузеру слать куски (CORS)
      const r = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true', {
        method: 'post', contentType: 'application/json; charset=UTF-8', headers: headers, muteHttpExceptions: true,
        payload: JSON.stringify({ name: tmpName, mimeType: mime, parents: [folder.getId()], description: 'by:' + (_who || '') })
      });
      const loc = (r.getAllHeaders() || {}).Location || (r.getAllHeaders() || {}).location || '';
      if (r.getResponseCode() !== 200 || !loc) {
        _logExtra = 'видео: сеанс не открыт, код ' + r.getResponseCode();
        return respond({ ok: false, error: 'Диск не открыл сеанс загрузки (код ' + r.getResponseCode() + ')', detail: String(r.getContentText()).slice(0, 300) });
      }
      _logExtra = 'видео (' + kind + '): сеанс открыт, ' + Math.round(size / 1048576) + ' МБ';
      return respond({ ok: true, uploadUrl: String(loc), chunkSize: 8 * 1024 * 1024 });
    }

    if (data.type === 'video_upload_done') {
      const id = String(data.fileId || '');
      if (!/^[A-Za-z0-9_-]{10,}$/.test(id)) return respond({ ok: false, error: 'неверный ID файла' });
      const kind = data.kind === 'overall' ? 'overall' : 'position';
      if (kind === 'position' && !(Number(data.posNum) > 0)) return respond({ ok: false, error: 'не указан номер позиции' });
      const f = DriveApp.getFileById(id);
      // переименовываем только свежезагруженный файл с временным именем, чужие файлы по ID трогать нельзя
      if (String(f.getName()).indexOf('video_tmp_') !== 0) return respond({ ok: false, error: 'это не загруженное только что видео' });
      const prefix = kind === 'overall' ? 'pack' + pad(data.pack) + '_overall_video' : 'pack' + pad(data.pack) + '_position' + pad(data.posNum) + '_video';
      const ext = videoExt(f.getName(), f.getMimeType());
      let name = '', url = '';
      withScriptLock(function () {
        const n = getNextPhotoNumber(prefix, folder);
        name = prefix + pad(n) + '.' + ext;
        f.setName(name);
        f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
        url = f.getUrl();
        if (kind === 'overall') {
          const sheet = getOrCreateSheet(ss, PACK_PHOTOS_SHEET_NAME, PACK_PHOTOS_HEADER, [PACK_COMMENT_COL, PACK_PHOTO_COL, PACK_AUDIO_COL, PACK_VIDEO_COL]);
          let row = findPackPhotoRow(sheet, data.pack);
          if (row) {
            sheet.getRange(row, 1).setValue(new Date());
          } else {
            sheet.appendRow([new Date(), data.pack, '', '', '', '']);
            row = sheet.getLastRow();
          }
          writePackCell(sheet, row, data.pack);
          const existing = readCellLinks(sheet, row, PACK_VIDEO_COL);
          existing.push({ filename: name, url: url });
          sheet.getRange(row, PACK_VIDEO_COL).setRichTextValue(buildMultiLinkCell(existing));
        }
      }, 30000);
      _logExtra = 'видео (' + kind + '): ' + name + ', ' + Math.round(f.getSize() / 1048576) + ' МБ';
      return respond({ ok: true, url: url, name: name, size: f.getSize() });
    }

    if (data.type === 'pack_video_remove') {
      if (!canChangeOwn(fileAuthorByUrl(data.url))) return forbiddenOwn('удалять');
      const sheet = getOrCreateSheet(ss, PACK_PHOTOS_SHEET_NAME, PACK_PHOTOS_HEADER, [PACK_COMMENT_COL, PACK_PHOTO_COL, PACK_AUDIO_COL, PACK_VIDEO_COL]);
      withScriptLock(function () {
        const row = findPackPhotoRow(sheet, data.pack);
        if (!row) return;
        const filtered = readCellLinks(sheet, row, PACK_VIDEO_COL).filter(it => it.url !== data.url);
        if (filtered.length) sheet.getRange(row, PACK_VIDEO_COL).setRichTextValue(buildMultiLinkCell(filtered));
        else sheet.getRange(row, PACK_VIDEO_COL).clearContent();
      }, 30000);
      moveFileToDeletedFolder(data.url);
      return respond({ ok: true });
    }

    if (data.type === 'position') {
      const sheet = getOrCreateSheet(ss, POS_SHEET_NAME, POS_HEADER, [POS_COMMENT_COL, POS_PHOTO_COL, POS_AUDIO_COL, POS_VIDEO_COL]);

      // v81: одна позиция — один запрос за раз. Второй (например, повтор из очереди приложения)
      // ждёт, пока первый закончит, и видит уже готовую строку и загруженные фото.
      const myId = Utilities.getUuid();
      const claimKey = 'pos:' + _pk() + pad(data.pack) + ':' + Number(data.posNum);
      const waitStart = Date.now();
      if (!acquireClaim(claimKey, myId, 60000)) {
        _logExtra = 'занято: эту позицию сохраняет другой запрос, ждал ' + Math.round((Date.now() - waitStart) / 1000) + ' с';
        return respond({ ok: false, error: 'занято: эту позицию сейчас сохраняет другой запрос, повтор позже' });
      }
      try {
        const waited = Math.round((Date.now() - waitStart) / 1000);
        _logExtra = waited >= 1 ? ('ждал очереди ' + waited + ' с, ') : '';

        // Строку создаём/обновляем СРАЗУ (без фото/аудио) — дальше и обработка фото
        // (сравнение со старым списком), и звуковые заметки (нужна ссылка "перейти
        // к этой строке") опираются на то, что строка уже точно существует. Поиск + добавление
        // идут под короткой общей блокировкой: иначе два запроса не находят строку и обе
        // создают свою, а после appendRow номер последней строки может оказаться чужим.
        let targetRow = null;
        let oldLinks = [];
        let oldAudioLinks = [];
        let oldVideoLinks = [];
        let deniedOwn = false;
        withScriptLock(function () {
          targetRow = findPositionRow(sheet, data.pack, data.posNum);
          if (targetRow && !canChangeOwn(sheet.getRange(targetRow, POS_CREATED_COL).getValue())) { deniedOwn = true; return; }
          oldLinks = targetRow ? readCellLinks(sheet, targetRow, POS_PHOTO_COL) : [];
          oldAudioLinks = targetRow ? readCellLinks(sheet, targetRow, POS_AUDIO_COL) : [];
          oldVideoLinks = targetRow ? readCellLinks(sheet, targetRow, POS_VIDEO_COL) : [];

          const rowValues = [new Date(), data.pack, data.posNum, data.qty, data.text || '', data.comment || ''];
          if (targetRow) {
            sheet.getRange(targetRow, 1, 1, rowValues.length).setValues([rowValues]);
            sheet.getRange(targetRow, POS_MODIFIED_COL).setValue(_who || '');
            _logExtra += 'обновлена строка ' + targetRow;
          } else {
            sheet.appendRow(rowValues.concat(['', '', _who || '', _who || '', '']));
            targetRow = sheet.getLastRow();
            _logExtra += 'создана новая строка ' + targetRow;
          }
          writePackCell(sheet, targetRow, data.pack);
        }, 30000);
        if (deniedOwn) return forbiddenOwn('править');

        const photos = data.photos || [];
        const photoIds = Array.isArray(data.photoIds) ? data.photoIds : [];
        const photoPrefix = 'pack' + pad(data.pack) + '_position' + pad(data.posNum) + '_photo';
        let nextPhotoNum = null; // считаем лениво — только если реально появится новое фото
        let existingPhotoBySid = null; // лениво: читаем описания файлов, только если есть свежие фото с ID
        let reusedPhotos = 0;

        // Разделяем: свежие фото (data:...;base64,...) реально загружаем на Диск, а уже
        // существующие (это просто ссылки на ранее загруженные файлы, не сырые данные)
        // оставляем как есть — раньше их всё равно пытались "загрузить" через saveFile(),
        // это падало с ошибкой "Некорректный base64" и валило всё сохранение целиком —
        // ни текст, ни количество, ничего не сохранялось из-за одной этой ошибки.
        // Номер нового фото — не по месту в списке (оно съезжает после удалений), а
        // следующий никогда не использованный, чтобы имя файла работало как постоянный
        // идентификатор, а не переприсваивалось заново после каждого удаления.
        // v81: если у свежего фото есть ID и файл с таким ID уже лежит у этой позиции (первая
        // попытка успела загрузить, но ответ до приложения не дошёл) — берём его, не заливаем второй раз.
        const photoItems = photos.map((item, i) => {
          const isFresh = typeof item === 'string' && item.indexOf('data:') === 0;
          if (isFresh) {
            const sid = photoIds[i] ? String(photoIds[i]) : '';
            if (sid) {
              if (existingPhotoBySid === null) existingPhotoBySid = mapLinksBySid(oldLinks);
              const hit = existingPhotoBySid[sid];
              if (hit) { reusedPhotos++; return { filename: hit.filename, url: hit.url }; }
            }
            if (nextPhotoNum === null) nextPhotoNum = getNextPhotoNumber(photoPrefix, folder);
            const filename = photoPrefix + pad(nextPhotoNum) + '.jpg';
            nextPhotoNum++;
            return { filename: filename, url: saveFile(item, filename, folder, sid) };
          }
          // Уже существующее фото — если его настоящее имя на Диске не соответствует
          // принятому виду (осталось от более ранней версии приложения), переименовываем
          // сам файл, а не просто показываем как есть.
          const currentName = getDriveFilenameFromUrl(item);
          if (currentName === null) {
            appendErrorLogToGithub('[' + new Date().toISOString() + '] пачка=' + data.pack + ' поз=' + data.posNum +
              ' не удалось прочитать имя файла по ссылке: ' + item);
            return { filename: 'photo.jpg', url: item };
          }
          if (currentName.indexOf(photoPrefix) !== 0 && currentName.indexOf(legacyPrefix(photoPrefix)) !== 0) {
            if (nextPhotoNum === null) nextPhotoNum = getNextPhotoNumber(photoPrefix, folder);
            const newName = photoPrefix + pad(nextPhotoNum) + '.jpg';
            nextPhotoNum++;
            const renamed = renameFileByUrl(item, newName);
            if (!renamed) {
              appendErrorLogToGithub('[' + new Date().toISOString() + '] пачка=' + data.pack + ' поз=' + data.posNum +
                ' не удалось переименовать файл (осталось старое имя ' + currentName + '): ' + item);
              return { filename: currentName, url: item };
            }
            return { filename: newName, url: item };
          }
          return { filename: currentName, url: item };
        });
        const photoUrls = photoItems.map(it => it.url);

        // Фото, которые были раньше, а в новом списке их уже нет — перенести в архив
        // удалённых, а не просто бросить осиротевшими в рабочей папке пачки.
        const newUrlSet = {};
        photoUrls.forEach(u => { newUrlSet[u] = true; });
        oldLinks.forEach(old => { if (!newUrlSet[old.url]) moveFileToDeletedFolder(old.url); });

        // Аудио — теперь список клипов, не одна запись. У каждого клипа есть роль:
        // 'dictation' (диктовка названия или комментария голосом — просто способ ввода
        // текста, звук сохраняется как есть) или 'note' (звуковая заметка — в приложении
        // остаётся просто звуком, но дополнительно распознаётся и логируется отдельно,
        // в лист "заметки_текст", чтобы потом можно было найти по смыслу).
        // v81: у свежего клипа может быть sid (ID); уже загруженный с таким ID не заливается и
        // не распознаётся второй раз (распознавание стоит денег).
        const audioPrefix = 'pack' + pad(data.pack) + '_position' + pad(data.posNum) + '_audio';
        let nextAudioNum = null;
        let existingAudioBySid = null;
        let reusedAudio = 0;
        const audioClips = data.audioClips || [];
        const audioItems = audioClips.map((clip) => {
          const item = clip.url;
          const isFresh = typeof item === 'string' && item.indexOf('data:') === 0;
          if (!isFresh) {
            const currentName = getDriveFilenameFromUrl(item);
            return { filename: currentName || 'audio.webm', url: item };
          }
          const sid = clip.sid ? String(clip.sid) : '';
          if (sid) {
            if (existingAudioBySid === null) existingAudioBySid = mapLinksBySid(oldAudioLinks);
            const hit = existingAudioBySid[sid];
            if (hit) { reusedAudio++; return { filename: hit.filename, url: hit.url }; }
          }
          if (nextAudioNum === null) nextAudioNum = getNextPhotoNumber(audioPrefix, folder);
          const audioMatch = item.match(/^data:audio\/([a-zA-Z0-9]+)/);
          const ext = audioMatch ? audioMatch[1] : 'webm';
          const filename = audioPrefix + pad(nextAudioNum) + '.' + ext;
          nextAudioNum++;
          const url = saveFile(item, filename, folder, sid);
          if (clip.role === 'note') {
            let text = '';
            try {
              text = transcribeAudio(item);
            } catch (err) {
              appendErrorLogToGithub('[' + new Date().toISOString() + '] пачка=' + data.pack + ' поз=' + data.posNum +
                ' не удалось распознать звуковую заметку: ' + err.toString());
            }
            logVoiceNote(data.pack, data.posNum, filename, url, text, targetRow, sheet);
          }
          return { filename: filename, url: url };
        });
        const audioUrls = audioItems.map(it => it.url);

        const newAudioUrlSet = {};
        audioUrls.forEach(u => { newAudioUrlSet[u] = true; });
        oldAudioLinks.forEach(old => { if (!newAudioUrlSet[old.url]) moveFileToDeletedFolder(old.url); });


        // v92: видео позиции. Само видео уже лежит на Диске (грузилось отдельно), здесь только список ссылок.
        // Нет поля videoLinks (старая версия приложения) — колонку не трогаем. Новые ссылки принимаем только
        // на файлы с именем этой позиции (video-префикс), убранные из списка уходят в «Удалённые фото».
        let videoItems = null;
        if (Array.isArray(data.videoLinks)) {
          const videoPrefix = 'pack' + pad(data.pack) + '_position' + pad(data.posNum) + '_video';
          const oldVideoSet = {};
          oldVideoLinks.forEach(o => { oldVideoSet[o.url] = o.filename; });
          videoItems = [];
          data.videoLinks.forEach(u => {
            if (typeof u !== 'string' || u.indexOf('https://drive.google.com/') !== 0) return;
            if (oldVideoSet[u] !== undefined) { videoItems.push({ filename: oldVideoSet[u], url: u }); return; }
            const nm = getDriveFilenameFromUrl(u);
            if (nm && nm.indexOf(videoPrefix) === 0) videoItems.push({ filename: nm, url: u });
          });
          const keepSet = {};
          videoItems.forEach(it => { keepSet[it.url] = true; });
          oldVideoLinks.forEach(old => { if (!keepSet[old.url]) moveFileToDeletedFolder(old.url); });
        }

        // фото и аудио позиции — перезаписываем целиком текущим набором (как и раньше).
        // v81: номер строки находим заново под блокировкой: пока шла загрузка файлов, другой
        // запрос мог удалить строку выше, и старый номер указывал бы уже на чужую позицию.
        withScriptLock(function () {
          const row = findPositionRow(sheet, data.pack, data.posNum);
          if (!row) { _logExtra += ', строка исчезла во время сохранения (позицию удалили?), ячейки не записаны'; return; }
          if (photoItems.length) {
            sheet.getRange(row, POS_PHOTO_COL).setRichTextValue(buildMultiLinkCell(photoItems));
          } else {
            sheet.getRange(row, POS_PHOTO_COL).clearContent();
          }
          if (audioItems.length) {
            sheet.getRange(row, POS_AUDIO_COL).setRichTextValue(buildMultiLinkCell(audioItems));
          } else {
            sheet.getRange(row, POS_AUDIO_COL).clearContent();
          }
          if (videoItems !== null) {
            if (videoItems.length) sheet.getRange(row, POS_VIDEO_COL).setRichTextValue(buildMultiLinkCell(videoItems));
            else sheet.getRange(row, POS_VIDEO_COL).clearContent();
          }
        }, 30000);
        _logExtra += ', фото сохранено ' + photoUrls.length;
        if (reusedPhotos) _logExtra += ' (повторно не заливал: ' + reusedPhotos + ')';
        if (reusedAudio) _logExtra += ', аудио повторно не заливал: ' + reusedAudio;
        return respond({ ok: true, photoUrls: photoUrls, audioUrls: audioUrls, videoUrls: videoItems ? videoItems.map(it => it.url) : undefined });
      } finally {
        releaseClaim(claimKey, myId);
      }
    }

    if (data.type === 'pack_photo') {
      const sheet = getOrCreateSheet(ss, PACK_PHOTOS_SHEET_NAME, PACK_PHOTOS_HEADER, [PACK_COMMENT_COL, PACK_PHOTO_COL, PACK_AUDIO_COL, PACK_VIDEO_COL]);
      // v81: фото одной пачки принимаются по одному (иначе номера фото считаются одновременно и
      // получаются одинаковыми), и повтор того же фото (data.photoId) не заливается второй раз.
      const myId = Utilities.getUuid();
      const claimKey = 'packph:' + _pk() + pad(data.pack);
      const waitStart = Date.now();
      if (!acquireClaim(claimKey, myId, 60000)) {
        _logExtra = 'занято: фото этой пачки принимает другой запрос, ждал ' + Math.round((Date.now() - waitStart) / 1000) + ' с';
        return respond({ ok: false, error: 'занято: фото этой пачки сейчас принимает другой запрос, повтор позже' });
      }
      try {
        const sid = data.photoId ? String(data.photoId) : '';
        if (sid) {
          const existingRow = findPackPhotoRow(sheet, data.pack);
          if (existingRow) {
            const hit = mapLinksBySid(readCellLinks(sheet, existingRow, PACK_PHOTO_COL))[sid];
            if (hit) {
              _logExtra = 'такое фото уже было (по ID), повторно не заливал';
              return respond({ ok: true, url: hit.url });
            }
          }
        }
        const packPhotoPrefix = 'pack' + pad(data.pack) + '_overall_photo';
        const nextNum = getNextPhotoNumber(packPhotoPrefix, folder);
        const filename = packPhotoPrefix + pad(nextNum) + '.jpg';
        const url = saveFile(data.photo, filename, folder, sid);

        withScriptLock(function () {
          let targetRow = findPackPhotoRow(sheet, data.pack);
          if (targetRow) {
            sheet.getRange(targetRow, 1).setValue(new Date());
          } else {
            sheet.appendRow([new Date(), data.pack, '', '', '']);
            targetRow = sheet.getLastRow();
          }
          writePackCell(sheet, targetRow, data.pack);

          // общие фото пачки — дописываем к уже существующим ссылкам в той же ячейке
          const existing = readCellLinks(sheet, targetRow, PACK_PHOTO_COL);
          existing.push({ filename: filename, url: url });
          sheet.getRange(targetRow, PACK_PHOTO_COL).setRichTextValue(buildMultiLinkCell(existing));
        }, 30000);

        return respond({ ok: true, url: url });
      } finally {
        releaseClaim(claimKey, myId);
      }
    }

    // Комментарий к пачке целиком — простое текстовое поле, без версии/истории,
    // каждое сохранение просто перезаписывает предыдущий текст.
    if (data.type === 'pack_comment') {
      const sheet = getOrCreateSheet(ss, PACK_PHOTOS_SHEET_NAME, PACK_PHOTOS_HEADER, [PACK_COMMENT_COL, PACK_PHOTO_COL, PACK_AUDIO_COL, PACK_VIDEO_COL]);
      let targetRow = findPackPhotoRow(sheet, data.pack);
      if (targetRow) {
        sheet.getRange(targetRow, 1).setValue(new Date());
      } else {
        sheet.appendRow([new Date(), data.pack, '', '', '']);
        targetRow = sheet.getLastRow();
      }
      writePackCell(sheet, targetRow, data.pack);
      sheet.getRange(targetRow, PACK_COMMENT_COL).setValue(data.comment || '');
      return respond({ ok: true });
    }

    // Звуковая заметка пачки — та же логика, что и у заметок позиции: остаётся
    // просто звуком в приложении, но распознаётся и логируется в "заметки_текст"
    // для последующего поиска. У пачки нет отдельного номера позиции — в лог
    // и в ссылку "перейти" идёт просто сама пачка.
    if (data.type === 'pack_audio_note') {
      const sheet = getOrCreateSheet(ss, PACK_PHOTOS_SHEET_NAME, PACK_PHOTOS_HEADER, [PACK_COMMENT_COL, PACK_PHOTO_COL, PACK_AUDIO_COL, PACK_VIDEO_COL]);
      const packAudioPrefix = 'pack' + pad(data.pack) + '_overall_audio';
      const nextNum = getNextPhotoNumber(packAudioPrefix, folder);
      const audioMatch = data.audio ? data.audio.match(/^data:audio\/([a-zA-Z0-9]+)/) : null;
      const ext = audioMatch ? audioMatch[1] : 'webm';
      const filename = packAudioPrefix + pad(nextNum) + '.' + ext;
      const url = saveFile(data.audio, filename, folder);

      let targetRow = null;
      withScriptLock(function () {
        targetRow = findPackPhotoRow(sheet, data.pack);
        if (targetRow) {
          sheet.getRange(targetRow, 1).setValue(new Date());
        } else {
          sheet.appendRow([new Date(), data.pack, '', '', '']);
          targetRow = sheet.getLastRow();
        }
        writePackCell(sheet, targetRow, data.pack);

        const existing = readCellLinks(sheet, targetRow, PACK_AUDIO_COL);
        existing.push({ filename: filename, url: url });
        sheet.getRange(targetRow, PACK_AUDIO_COL).setRichTextValue(buildMultiLinkCell(existing));
      }, 30000);

      let text = '';
      try {
        text = transcribeAudio(data.audio);
      } catch (err) {
        appendErrorLogToGithub('[' + new Date().toISOString() + '] пачка=' + data.pack +
          ' не удалось распознать звуковую заметку пачки: ' + err.toString());
      }
      logVoiceNote(data.pack, '', filename, url, text, targetRow, sheet);

      return respond({ ok: true, url: url });
    }

    // Удаление одного фото пачки — раньше такого пути на сервер не было вообще:
    // крестик у фото пачки только прятал его локально в браузере, а в самой Таблице
    // ссылка оставалась и после следующей синхронизации тихо возвращалась обратно.
    // Раньше удаление позиции нигде не доходило до сервера вообще — кнопка "Удалить
    // позицию" убирала строку только локально в браузере, а в Таблице она оставалась
    // и возвращалась обратно при следующей синхронизации. Теперь строка не стирается
    // безвозвратно, а переезжает целиком в архивный лист "deleted_positions" — с тем
    // же видом, что была в обычном списке. Фото и аудио физически переезжают в ту же
    // папку "Удалённые фото", ссылки на них при переносе не меняются и продолжают работать.
    if (data.type === 'delete_position') {
      const sheet = getOrCreateSheet(ss, POS_SHEET_NAME, POS_HEADER, [POS_COMMENT_COL, POS_PHOTO_COL, POS_AUDIO_COL, POS_VIDEO_COL]);
      const targetRow = findPositionRow(sheet, data.pack, data.posNum);
      if (targetRow) {
        const createdBy = sheet.getRange(targetRow, POS_CREATED_COL).getValue();
        if (!canChangeOwn(createdBy)) return forbiddenOwn('удалять');
        const rowValues = sheet.getRange(targetRow, 1, 1, 6).getValues()[0]; // время/пачка/позиция/количество/текст/комментарий
        const photoLinks = readCellLinks(sheet, targetRow, POS_PHOTO_COL);
        const audioLinks = readCellLinks(sheet, targetRow, POS_AUDIO_COL);
        const videoLinks = readCellLinks(sheet, targetRow, POS_VIDEO_COL);

        photoLinks.forEach(it => moveFileToDeletedFolder(it.url));
        audioLinks.forEach(it => moveFileToDeletedFolder(it.url));
        videoLinks.forEach(it => moveFileToDeletedFolder(it.url));

        const archiveSheet = getOrCreateSheet(ss, DELETED_POS_SHEET_NAME, POS_HEADER, [POS_COMMENT_COL, POS_PHOTO_COL, POS_AUDIO_COL, POS_VIDEO_COL]);
        archiveSheet.appendRow([rowValues[0], rowValues[1], rowValues[2], rowValues[3], rowValues[4], rowValues[5], '', '', createdBy || '', _who || '', '']);
        const archiveRow = archiveSheet.getLastRow();
        writePackCell(archiveSheet, archiveRow, data.pack);
        if (photoLinks.length) {
          archiveSheet.getRange(archiveRow, POS_PHOTO_COL).setRichTextValue(buildMultiLinkCell(photoLinks));
        }
        if (audioLinks.length) {
          archiveSheet.getRange(archiveRow, POS_AUDIO_COL).setRichTextValue(buildMultiLinkCell(audioLinks));
        }
        if (videoLinks.length) {
          archiveSheet.getRange(archiveRow, POS_VIDEO_COL).setRichTextValue(buildMultiLinkCell(videoLinks));
        }

        sheet.deleteRow(targetRow);
      }
      return respond({ ok: true });
    }

    // Перенос позиции между пачками. Номер в пачке-получателе неизбежно новый (старый
    // мог быть там уже занят). Фото и аудио физически переезжают в папку пачки-
    // получателя И переименовываются под новую пачку/номер — единственное осознанное
    // исключение из правила "имя файла не меняется": тут меняется сама принадлежность
    // вещи, значит и имя обязано отражать это честно.
    if (data.type === 'move_position') {
      const sheet = getOrCreateSheet(ss, POS_SHEET_NAME, POS_HEADER, [POS_COMMENT_COL, POS_PHOTO_COL, POS_AUDIO_COL, POS_VIDEO_COL]);
      const sourceRow = findPositionRow(sheet, data.pack, data.posNum);
      if (!sourceRow) return respond({ ok: false, error: 'позиция не найдена' });
      if (!canChangeOwn(sheet.getRange(sourceRow, POS_CREATED_COL).getValue())) return forbiddenOwn('переносить');

      const targetPack = data.targetPack;
      const newNum = getNextPositionNumberInPack(sheet, targetPack);
      const targetFolder = getOrCreateFolder(targetPack);

      const rowValues = sheet.getRange(sourceRow, 1, 1, 6).getValues()[0]; // время/пачка/позиция/количество/текст/комментарий
      const positionText = rowValues[4];
      const oldPhotoLinks = readCellLinks(sheet, sourceRow, POS_PHOTO_COL);
      const oldAudioLinks = readCellLinks(sheet, sourceRow, POS_AUDIO_COL);
      const oldVideoLinks = readCellLinks(sheet, sourceRow, POS_VIDEO_COL);

      function moveAndRename(url, newName) {
        const m = url.match(/\/d\/([a-zA-Z0-9_-]+)/) || url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
        if (!m) return;
        try {
          const file = DriveApp.getFileById(m[1]);
          file.setName(newName);
          targetFolder.addFile(file);
          const parents = file.getParents();
          while (parents.hasNext()) {
            const p = parents.next();
            if (p.getId() !== targetFolder.getId()) p.removeFile(file);
          }
        } catch (e) {
          appendErrorLogToGithub('[' + new Date().toISOString() + '] перенос: не удалось перенести файл ' + url + ' в пачку ' + targetPack + ': ' + e.toString());
        }
      }

      const newPhotoPrefix = 'pack' + pad(targetPack) + '_position' + pad(newNum) + '_photo';
      const newPhotoItems = oldPhotoLinks.map((link, idx) => {
        const newName = newPhotoPrefix + pad(idx + 1) + '.jpg';
        moveAndRename(link.url, newName);
        return { filename: newName, url: link.url };
      });

      const newAudioPrefix = 'pack' + pad(targetPack) + '_position' + pad(newNum) + '_audio';
      const newAudioItems = oldAudioLinks.map((link, idx) => {
        const ext = (link.filename.split('.').pop() || 'webm');
        const newName = newAudioPrefix + pad(idx + 1) + '.' + ext;
        moveAndRename(link.url, newName);
        return { filename: newName, url: link.url };
      });

      const newVideoPrefix = 'pack' + pad(targetPack) + '_position' + pad(newNum) + '_video';
      const newVideoItems = oldVideoLinks.map((link, idx) => {
        const ext = (link.filename.split('.').pop() || 'mov');
        const newName = newVideoPrefix + pad(idx + 1) + '.' + ext;
        moveAndRename(link.url, newName);
        return { filename: newName, url: link.url };
      });

      writePackCell(sheet, sourceRow, targetPack);
      sheet.getRange(sourceRow, 3).setValue(newNum);
      sheet.getRange(sourceRow, POS_MODIFIED_COL).setValue(_who || '');
      if (newPhotoItems.length) {
        sheet.getRange(sourceRow, POS_PHOTO_COL).setRichTextValue(buildMultiLinkCell(newPhotoItems));
      }
      if (newAudioItems.length) {
        sheet.getRange(sourceRow, POS_AUDIO_COL).setRichTextValue(buildMultiLinkCell(newAudioItems));
      }
      if (newVideoItems.length) {
        sheet.getRange(sourceRow, POS_VIDEO_COL).setRichTextValue(buildMultiLinkCell(newVideoItems));
      }

      // журнал переноса — событие само по себе, позиция при этом остаётся живой
      try {
        const movedSheet = getOrCreateSheet(ss, MOVED_POS_SHEET_NAME,
          ['время', 'из пачки', 'из позиции', 'в пачку', 'в позицию', 'текст', 'старые имена фото', 'новые имена фото'], [6, 7, 8]);
        const oldNames = oldPhotoLinks.map(l => l.filename).join(', ');
        movedSheet.appendRow([new Date(), data.pack, data.posNum, targetPack, newNum, positionText, oldNames, '']);
        const logRow = movedSheet.getLastRow();
        if (newPhotoItems.length) {
          movedSheet.getRange(logRow, 8).setRichTextValue(buildMultiLinkCell(newPhotoItems));
        }
      } catch (e) {
        appendErrorLogToGithub('[' + new Date().toISOString() + '] перенос пачка=' + data.pack + ' поз=' + data.posNum +
          ' -> пачка=' + targetPack + ': не удалось записать журнал переноса: ' + e.toString());
      }

      return respond({ ok: true, newPack: targetPack, newNum: newNum });
    }

    if (data.type === 'pack_photo_remove') {
      if (!canChangeOwn(fileAuthorByUrl(data.url))) return forbiddenOwn('удалять');
      const sheet = getOrCreateSheet(ss, PACK_PHOTOS_SHEET_NAME, PACK_PHOTOS_HEADER, [PACK_COMMENT_COL, PACK_PHOTO_COL, PACK_AUDIO_COL, PACK_VIDEO_COL]);
      const targetRow = findPackPhotoRow(sheet, data.pack);
      if (targetRow) {
        const existing = readCellLinks(sheet, targetRow, PACK_PHOTO_COL);
        const filtered = existing.filter(it => it.url !== data.url);
        if (filtered.length) {
          sheet.getRange(targetRow, PACK_PHOTO_COL).setRichTextValue(buildMultiLinkCell(filtered));
        } else {
          sheet.getRange(targetRow, PACK_PHOTO_COL).clearContent();
        }
      }
      moveFileToDeletedFolder(data.url);
      return respond({ ok: true });
    }

    if (data.type === 'transcribe') {
      const text = transcribeAudio(data.audio);
      return respond({ ok: true, text: text });
    }

    if (data.type === 'log_error') {
      const line = '[' + new Date().toISOString() + '] пачка=' + data.pack + ' поз=' + (data.posNum || '-') +
        ' ' + (data.context || '') + ': ' + (data.error || '');
      appendErrorLogToGithub(line);
      return respond({ ok: true });
    }

    return respond({ ok: false, error: 'неизвестный тип запроса' });
  } catch (err) {
    return respond({ ok: false, error: err.toString() });
  } finally {
    if (heldLock) { try { heldLock.releaseLock(); } catch (e2) { /* уже отпущена */ } }
  }
}

function doGet(e) {
  try {
    _who = '';
    resetProjectVars();
    const access = checkRequestAccess(Utilities.getUuid().substring(0, 6), 'read', e && e.parameter && e.parameter.idToken, '', e && e.parameter && e.parameter.session, e && e.parameter && e.parameter.project);
    if (!access.ok) return respond({ ok: false, error: access.error, code: access.code, positions: [] });
    const ss = SpreadsheetApp.openById(SHEET_ID);
    const result = [];

    const posSheet = ss.getSheetByName(POS_SHEET_NAME);
    if (posSheet && posSheet.getLastRow() >= 2) {
      const lastRow = posSheet.getLastRow();
      const lastCol = Math.max(posSheet.getLastColumn(), POS_HEADER.length);
      const values = posSheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
      const richTexts = posSheet.getRange(2, 1, lastRow - 1, lastCol).getRichTextValues();
      values.forEach((row, i) => {
        if (row[2] === '' || row[2] === null) return;
        const photos = linksFromRichText(richTexts[i][POS_PHOTO_COL - 1]);
        const audioLinks = linksFromRichText(richTexts[i][POS_AUDIO_COL - 1]);
        const videoLinks = linksFromRichText(richTexts[i][POS_VIDEO_COL - 1]);
        result.push({
          timestamp: row[0], pack: row[1], num: row[2], qty: row[3], text: row[4],
          comment: row[POS_COMMENT_COL - 1] || '',
          createdBy: row[POS_CREATED_COL - 1] || '', modifiedBy: row[POS_MODIFIED_COL - 1] || '',
          photos: photos, audioLinks: audioLinks, videoLinks: videoLinks
        });
      });
    }

    const ppSheet = ss.getSheetByName(PACK_PHOTOS_SHEET_NAME);
    if (ppSheet && ppSheet.getLastRow() >= 2) {
      const lastRow = ppSheet.getLastRow();
      const lastCol = Math.max(ppSheet.getLastColumn(), PACK_PHOTOS_HEADER.length);
      const values = ppSheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
      const richTexts = ppSheet.getRange(2, 1, lastRow - 1, lastCol).getRichTextValues();
      values.forEach((row, i) => {
        const photos = linksFromRichText(richTexts[i][PACK_PHOTO_COL - 1]);
        const audioLinks = linksFromRichText(richTexts[i][PACK_AUDIO_COL - 1]);
        const videoLinks = linksFromRichText(richTexts[i][PACK_VIDEO_COL - 1]);
        result.push({
          timestamp: row[0], pack: row[1], num: null, qty: null, text: null,
          comment: row[PACK_COMMENT_COL - 1] || '',
          photos: photos, audioLinks: audioLinks, videoLinks: videoLinks
        });
      });
    }

    return respond({ positions: result });
  } catch (err) {
    return respond({ ok: false, error: err.toString() });
  }
}

// ==================== Печатная форма по пачке ====================
// Добавляет в саму Google Таблицу пункт меню — запускается вручную из интерфейса
// Таблицы, к телефонному приложению отношения не имеет.

// ==================== Лог ошибок в GitHub ====================
// Пишет короткую строку в файл logs/error-log.txt в репозитории на GitHub — чтобы
// Клод мог сам прочитать историю ошибок напрямую, без скриншотов от Сергея.
// Токен GitHub хранится в Script Properties (тот же принцип, что и OPENAI_API_KEY) —
// в клиентском коде страницы его никогда нет и не будет. Если токен не настроен —
// логирование просто тихо ничего не делает, это не должно мешать работе приложения.

const GITHUB_REPO = 'secondrtestapp-tech/inventory';
const GITHUB_LOG_PATH = 'logs/error-log.txt';

function appendErrorLogToGithub(line) {
  logEvent('', 'ошибка', '', line); // в лист "лог" в таблице — работает без токена
  if (ENV_LABEL) line = '[' + ENV_LABEL + '] ' + line;
  const token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
  if (!token) return;

  const apiUrl = 'https://api.github.com/repos/' + GITHUB_REPO + '/contents/' + GITHUB_LOG_PATH;
  const headers = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' };

  let existingContent = '';
  let sha = null;
  try {
    const getResp = UrlFetchApp.fetch(apiUrl, { headers: headers, muteHttpExceptions: true });
    if (getResp.getResponseCode() === 200) {
      const data = JSON.parse(getResp.getContentText());
      sha = data.sha;
      const cleanBase64 = data.content.replace(/\n/g, '');
      existingContent = Utilities.newBlob(Utilities.base64Decode(cleanBase64)).getDataAsString();
    }
  } catch (e) { /* файла ещё нет — создадим новый ниже */ }

  const newContent = existingContent + line + '\n';
  const payload = {
    message: 'log: ' + line.slice(0, 72),
    content: Utilities.base64Encode(Utilities.newBlob(newContent).getBytes())
  };
  if (sha) payload.sha = sha;

  try {
    UrlFetchApp.fetch(apiUrl, {
      method: 'put',
      headers: headers,
      contentType: 'application/json',
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
  } catch (e) { /* не удалось записать лог — не мешаем работе приложения */ }
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Печатная форма')
    .addItem('Собрать по номеру пачки…', 'generatePrintForm')
    .addItem('Архив всех пачек (2 PDF)…', 'generateFullArchive')
    .addToUi();
}

// ОДНОРАЗОВАЯ установка: у самостоятельных ("standalone") скриптов, не привязанных
// к Таблице напрямую, onOpen() не запускается автоматически при её открытии — Google
// требует явно установленный триггер. Запусти эту функцию один раз вручную из редактора
// (выбрать installOnOpenTrigger в выпадающем списке функций сверху → кнопка "Выполнить").
// Дальше меню "Печатная форма" будет появляться само при каждом открытии Таблицы.
function installOnOpenTrigger() {
  const triggers = ScriptApp.getProjectTriggers();
  const exists = triggers.some(t =>
    t.getHandlerFunction() === 'onOpen' && t.getEventType() === ScriptApp.EventType.ON_OPEN
  );
  if (exists) {
    Logger.log('Триггер onOpen уже установлен — повторно ставить не нужно.');
    return;
  }
  ScriptApp.newTrigger('onOpen')
    .forSpreadsheet(SHEET_ID)
    .onOpen()
    .create();
  Logger.log('Готово. Закрой вкладку с Таблицей и открой её заново — меню "Печатная форма" должно появиться.');
}

function generatePrintForm() {
  const ui = SpreadsheetApp.getUi();
  const resp = ui.prompt('Печатная форма', 'Номер пачки (например 030):', ui.ButtonSet.OK_CANCEL);
  if (resp.getSelectedButton() !== ui.Button.OK) return;

  const raw = resp.getResponseText().trim();
  const n = parseInt(raw, 10);
  if (!raw || isNaN(n)) {
    ui.alert('Номер пачки должен быть числом.');
    return;
  }
  const packNum = String(n).padStart(3, '0');

  const ss = SpreadsheetApp.openById(SHEET_ID);
  const sheet = ss.getSheetByName(POS_SHEET_NAME);
  if (!sheet || sheet.getLastRow() < 2) {
    ui.alert('В листе позиций пока нет данных.');
    return;
  }

  const lastRow = sheet.getLastRow();
  const values = sheet.getRange(2, 1, lastRow - 1, POS_HEADER.length).getValues();
  const rows = values
    .filter(r => String(r[1]) === packNum && r[2] !== '' && r[2] !== null)
    .map(r => ({ num: r[2], qty: r[3] || 1, text: r[4] || '' }))
    .sort((a, b) => Number(a.num) - Number(b.num));

  if (!rows.length) {
    ui.alert('По пачке ' + packNum + ' не найдено ни одной позиции.');
    return;
  }

  const doc = DocumentApp.create('Опись пачки ' + packNum);
  const body = doc.getBody();
  body.clear();

  body.appendParagraph('Опись пачки ' + packNum).setHeading(DocumentApp.ParagraphHeading.TITLE);
  body.appendParagraph('Составлено: ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd.MM.yyyy HH:mm'))
      .setFontSize(10).setForegroundColor('#888888');
  body.appendParagraph('');

  const tableData = [['№', 'Кол-во', 'Содержимое']];
  rows.forEach(r => tableData.push([String(r.num), String(r.qty), r.text]));
  const table = body.appendTable(tableData);
  const header = table.getRow(0);
  for (let c = 0; c < 3; c++) {
    header.getCell(c).editAsText().setBold(true);
  }

  doc.saveAndClose();

  // переносим готовый документ в ту же папку на Диске, где лежат фото этой пачки —
  // чтобы всё по пачке 030 лежало рядом, а не в общем корне Диска.
  const docFile = DriveApp.getFileById(doc.getId());
  const folder = getOrCreateFolder(packNum);
  folder.addFile(docFile);
  DriveApp.getRootFolder().removeFile(docFile);

  ui.alert('Готово: "' + docFile.getName() + '" сохранён в папке пачки ' + packNum + '.\n\nСсылка:\n' + docFile.getUrl());
}

// ==================== Архив всей описи (2 PDF) ====================
// Защита от случайной порчи Таблицы: делает неизменяемый снимок на текущий момент —
// один PDF со всеми позициями всех пачек, второй — сводка по пачкам (сколько позиций
// и единиц в каждой). Каждый запуск создаёт НОВЫЕ файлы с меткой времени в названии,
// старые снимки не перезаписывает — так накапливается история на разные даты.

function getOrCreateArchiveFolder() {
  const root = getRootFolder();
  const subName = 'Архив описи (PDF)';
  const subIt = root.getFoldersByName(subName);
  return subIt.hasNext() ? subIt.next() : root.createFolder(subName);
}

// Строит Google-документ с таблицей, экспортирует в PDF, кладёт PDF в папку,
// сам промежуточный документ удаляет — на выходе просят именно PDF, а не документ.
function buildPdfDoc(fileNameBase, title, timestamp, headerRow, dataRows, folder) {
  const doc = DocumentApp.create(fileNameBase);
  const body = doc.getBody();
  body.clear();

  body.appendParagraph(title).setHeading(DocumentApp.ParagraphHeading.TITLE);
  body.appendParagraph('Составлено: ' + timestamp).setFontSize(10).setForegroundColor('#888888');
  body.appendParagraph('');

  const tableData = [headerRow].concat(dataRows);
  const table = body.appendTable(tableData);
  const header = table.getRow(0);
  for (let c = 0; c < headerRow.length; c++) {
    header.getCell(c).editAsText().setBold(true);
  }

  doc.saveAndClose();

  const docFile = DriveApp.getFileById(doc.getId());
  const pdfBlob = docFile.getAs('application/pdf').setName(fileNameBase + '.pdf');
  const pdfFile = folder.createFile(pdfBlob);
  docFile.setTrashed(true); // промежуточный документ больше не нужен, в архиве остаётся только PDF

  return pdfFile.getUrl();
}

function generateFullArchive() {
  const ui = SpreadsheetApp.getUi();
  const ss = SpreadsheetApp.openById(SHEET_ID);
  const posSheet = ss.getSheetByName(POS_SHEET_NAME);
  if (!posSheet || posSheet.getLastRow() < 2) {
    ui.alert('В листе позиций пока нет данных.');
    return;
  }

  const lastRow = posSheet.getLastRow();
  const values = posSheet.getRange(2, 1, lastRow - 1, POS_HEADER.length).getValues();

  const posRows = values
    .filter(r => r[2] !== '' && r[2] !== null) // только настоящие позиции, не строки общих фото пачки
    .map(r => ({ pack: String(r[1]), num: r[2], qty: r[3] || 1, text: r[4] || '' }))
    .sort((a, b) => (a.pack !== b.pack) ? (a.pack < b.pack ? -1 : 1) : (Number(a.num) - Number(b.num)));

  if (!posRows.length) {
    ui.alert('Позиций пока нет — архив создавать не из чего.');
    return;
  }

  const packStats = {};
  posRows.forEach(r => {
    if (!packStats[r.pack]) packStats[r.pack] = { positions: 0, totalQty: 0 };
    packStats[r.pack].positions += 1;
    packStats[r.pack].totalQty += Number(r.qty) || 0;
  });
  const packRows = Object.keys(packStats).sort().map(p => ({
    pack: p, positions: packStats[p].positions, totalQty: packStats[p].totalQty
  }));

  const folder = getOrCreateArchiveFolder();
  const timestamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd.MM.yyyy HH:mm');
  const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd_HHmm');

  const posPdfUrl = buildPdfDoc(
    'Опись позиций — архив ' + stamp,
    'Опись всех позиций',
    timestamp,
    ['Пачка', '№', 'Кол-во', 'Текст'],
    posRows.map(r => [r.pack, String(r.num), String(r.qty), r.text]),
    folder
  );

  const packPdfUrl = buildPdfDoc(
    'Опись пачек — архив ' + stamp,
    'Опись пачек (сводка)',
    timestamp,
    ['Пачка', 'Позиций', 'Всего единиц'],
    packRows.map(r => [r.pack, String(r.positions), String(r.totalQty)]),
    folder
  );

  ui.alert(
    'Готово. Два PDF сохранены в папке "Архив описи (PDF)":\n\n' +
    '1. Все позиции:\n' + posPdfUrl + '\n\n' +
    '2. Сводка по пачкам:\n' + packPdfUrl
  );
}
