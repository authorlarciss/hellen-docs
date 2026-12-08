# Продуктовый рантайм

`hellen-runtime` — **не ядро** и не плагин. Это композиционный слой
продукта: он собирает agent, Агору и UI в один локальный процесс/сайдкар,
которым управляет настольное приложение.

## Форма

- Один sidecar-процесс на пользователя.
- Внутри — HTTP-серверы agent, Агоры и UI на `127.0.0.1`, порт `0`
  (ОС выбирает свободный).
- Один URL отдаётся shell-приложению; порты и токен пользователь не видит.
- Sidecar печатает в stdout JSON `{"url": "...", "token": "..."}` и ждёт
  сигнала завершения.
- Shell убивает sidecar при выходе; sidecar закрывает серверы.

## Данные

По умолчанию — XDG:

- данные: `$XDG_DATA_HOME/hellen` (`~/.local/share/hellen`);
- конфиг: `$XDG_CONFIG_HOME/hellen`;
- логи: `$XDG_STATE_HOME/hellen/log`;
- ledger: `.../ledger`;
- модель: `.../model`.

Проектный `.hellen` — только для dev/CLI, не для продукта.

## Первый запуск

1. Создать каталоги.
2. Если ролей нет — создать `role-assistant` (echo/модель из конфига).
3. Поднять серверы.
4. Отдать URL shell.
5. UI-мастер спрашивает модель/персону; ключ — в keychain.

## Совместимость

- `hellen-runtime` пинит точные версии ключевых модулей (BOM).
- Плагины tools загружает agent; provider/storage — Агора.
- Несовместимый `requires_contract` — fail-closed.
- Рантайм не заменяет ledger/axis/agent; он их собирает.

## Упаковка

- `uv run --extra build pyinstaller ...` — один бинарник (`scripts/build-sidecar.sh`).
- Shell (Electron MVP) кладёт его в `resources/runtime/`.
- AppImage: `npm run dist`; sidecar уже внутри, system Python не нужен.
- Установщик per-user; обновление приложения обновляет и sidecar, и
  pinned-модули.
- Проверка: sidecar из AppImage → `/health` 200.
