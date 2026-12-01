#!/usr/bin/env python3
"""Собирает боевую копию приложения prod/index.html из тестовой index.html.

Использование (из корня репозитория):  python3 tools/make_prod.py

Боевая копия — это ровно тот же код, что в index.html, с восемью заменами:
  1. адрес скрипта Google (своя таблица и папка проекта);
  2. имя базы очереди IndexedDB;
  3. ключ запоминания открытой пачки (localStorage);
  4. ключ защиты от зацикливания автообновления (sessionStorage);
  5. название приложения (<title> и apple-mobile-web-app-title);
  6. метка версии в углу: «D33 · vNN»;
  7. стартовая пачка 001 вместо тестовой 030 (в коде и в разметке);
  8. версия боевой копии: версия теста + «.N», где N = PROD_REVISION (правки только
     боевой копии). Без этого уже установленные боевые приложения не заметили бы
     обновления, потому что автообновление сверяет номера версий. Когда выходит новая
     версия теста и её выкатывают на бой, PROD_REVISION сбрасывается в 0 (суффикса нет).
Тестовая и боевая версии лежат на одном адресе сайта (одно «происхождение» в браузере),
поэтому у боевой своё имя хранилищ — иначе очередь неотправленных данных теста могла бы
уйти в боевую таблицу.
"""
import pathlib, sys

PROJECT = 'D33'
PROD_REVISION = 1  # 0 — боевая копия ровно версия теста; 1, 2… — правки только боевой копии
PROD_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbz9Z4hbUEKGlRPYxtkpRlbPwxDhwtZqo5LJ2zL3fn8HSeRZjqsn8HJDxv8LAJRs-osMoA/exec'
TEST_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbyph9mWX7eqImQWwJWdaQVyFCZQ4VkPS5wUO7kCfTFTE6NIlmXsRqgdxL01Mu49hI2a4g/exec'

src = pathlib.Path('index.html').read_text(encoding='utf-8')

def rep(old, new):
    global src
    if src.count(old) != 1:
        sys.exit(f'ОШИБКА: «{old[:60]}» найдено {src.count(old)} раз, а нужно ровно 1')
    src = src.replace(old, new)

rep(f"const APPS_SCRIPT_URL = '{TEST_SCRIPT_URL}';", f"const APPS_SCRIPT_URL = '{PROD_SCRIPT_URL}';")
rep("const DB_NAME = 'opisDB';", f"const DB_NAME = 'opisDB_{PROJECT}';")
rep("const VIEW_STATE_KEY = 'opis_last_view';", f"const VIEW_STATE_KEY = 'opis_last_view_{PROJECT}';")
src = src.replace("'opis_reload_target'", f"'opis_reload_target_{PROJECT}'")
rep('<title>Inventory App</title>', f'<title>{PROJECT} Inventory</title>')
rep('<meta name="apple-mobile-web-app-title" content="Inventory App">',
    f'<meta name="apple-mobile-web-app-title" content="{PROJECT} Inventory">')
rep("document.getElementById('versionBadge').textContent = APP_VERSION;",
    f"document.getElementById('versionBadge').textContent = '{PROJECT} · ' + APP_VERSION;")

rep("let currentPackNum = '030';", "let currentPackNum = '001';")
rep('<div class="num" id="packNum">030</div>', '<div class="num" id="packNum">001</div>')
if PROD_REVISION:
    import re
    m = re.search(r"const APP_VERSION = '(v\d+)';", src)
    if not m: sys.exit('ОШИБКА: не нашёл APP_VERSION')
    rep(m.group(0), f"const APP_VERSION = '{m.group(1)}.{PROD_REVISION}';")

out = pathlib.Path('prod'); out.mkdir(exist_ok=True)
(out / 'index.html').write_text(src, encoding='utf-8')
(out / 'icon-512.png').write_bytes(pathlib.Path('icon-512.png').read_bytes())
print('prod/index.html собран')
