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

## Редактирование

`map.json`:

- `groups` — цвет/название группы;
- `nodes` — `id`, `label`, `group`, `x`, `y`, `status`, `summary`;
- `edges` — `id`, `from`, `to`, `kind`, `label`, `description`.

Можно перетаскивать узлы мышью и нажать **Copy layout JSON** — координаты
скопируются, вставь их в `map.json`.

Кнопка **labels** включает/выключает подписи связей. Подписи также
появляются при наведении/выборе связи.

## Цвета групп

`product`, `core`, `data`, `external`, `dev` — задаются в `map.json`.

## Проверки

```bash
node --check app.js
curl -sI http://127.0.0.1:8093/map.json
```

## Статусы узлов

- `released` / `mvp` — зелёная точка;
- `planned` — жёлтая;
- `scaffold` / `concept` — голубая;
- `dev` — фиолетовая.

## Важно: runtime не читает хранилище

`runtime` — composition root: он выбирает data dir и передаёт roots агенту
и Agora. Прямых чтений/записей ledger/model у него нет.

- **model store** — axis-хранилище; агент работает с ним через
  `IStorageEngine`, не через Agora.
- **ledger log** — append-only домен ledger; агент/ledger пишут напрямую
  по контракту.
- **Agora** — read-only шлюз и реестр плагинов; читает ledger через bridge.
  Это не write-path и не замена storage API.

## Границы

Это карта **взаимодействий**, не dependency graph импортов. `contract`
означает связь через `psi/contracts`, `http` — loopback API, `spawn` —
процесс, `plugin` — entry point, `data` — общий store, `external` —
внешний сервис/файловая система.
