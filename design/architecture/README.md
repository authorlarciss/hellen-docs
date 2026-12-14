# Архитектурная карта Hellen

Интерактивная карта модулей: узлы, связи, группы, детали. Данные — в
`map.json`, страница — в `index.html`, `styles.css`, `app.js`.

## Запуск

```bash
cd design/architecture
python dev_server.py --port 8093
# http://127.0.0.1:8093/
```

No-cache: правишь `map.json` → F5 → видишь.

## Что на карте

21 узел, 22 связи.

- **Продукт:** `hellen-desk`, `hellen-runtime`, `hellen-ui`, `hellen-tg-*`.
- **Ядро:** `alphabet`, `axis`, `ledger`, `bridge`, `archive engine`,
  `agent runtime`.
- **Плагины:** `archive.type: agent/notes/skills`, `hellen.model`,
  `hellen.tool`.
- **Данные:** axis store, ledger journal, Summary archive.
- **Внешнее:** Workspace.
- **Legacy:** `hellen-agora` (не запускается в runtime).
- **Dev:** `hellen-omicron`.

## Ключевые решения

- `hellen-ledger` — generic append-only event journal, не хранилище сессий.
- Сессии — `archive.type: agent` (Session/Exchange/Step/Pin/Summary).
- `archive engine` — core-хост archive.type плагинов.
- `agent runtime` — цикл агента; использует archive.type:agent, model,
  tools.
- `hellen.model` и `hellen.tool` — отдельные plugin families.
- `runtime` — единый API для desktop/ботов/клиентов; Agora вынесена в legacy.
- `runtime` не имеет прямых рёбер к axis/ledger: roots передаёт archive
  engine/agent; данные читает/пишет archive engine.
- `hellen-ui` — клиентская HTML-поверхность: Агенты/Архив/Редактор;
  хостится desk, работает только с runtime API, без импорта ядра.
  В текущей реализации desktop открывает URL, который отдаёт runtime;
  целевая схема — runtime headless, UI-бандл у desk.
- `hellen-agora` — legacy read-only gateway/registry, не часть runtime.

## Редактирование

`map.json`:

- `groups` — цвет/название группы;
- `nodes` — `id`, `label`, `group`, `x`, `y`, `status`, `summary`;
- `edges` — `id`, `from`, `to`, `kind`, `label`, `description`.

Можно перетаскивать узлы и нажать **Скопировать layout JSON** — координаты
скопируются, вставь их в `map.json`.

Кнопка **подписи** включает/выключает подписи связей.

## Типы связей

- `contract` — core/core или typed API;
- `http` — клиентский/runtime API;
- `plugin` — entry point/plugin discovery;
- `data` — объект/журнал/проекция;
- `spawn` — запуск процесса;
- `external` — внешний мир.

## Проверки

```bash
node --check app.js
curl -sI http://127.0.0.1:8093/map.json
```
