# HANDOFF — где остановились

Дата среза: **2026-12-08**. Читать после `AGENTS.md`.

## Что уже есть

| Проект | Состояние | Коммит |
|---|---|---|
| `hellen-docs` | устав, правила агентов, этот файл | — (первый) |
| `hellen-omicron` | генератор проектов, зелёный | `f3af06c` |
| `hellen-alphabet` | четыре типа, реестры и резолвер адресов, зелёный | `c62a3c0` |
| `hellen-axis` | контракт 9: модель, порты, Core, memory/json/sqlite | `b9792ca` |
| `hellen-ledger` | открытый kind, append-only лог, lease, миграции | `5883e69` |
| `hellen-bridge` | проекция летописи в модель и read-only IProvider | `c15f3e4` |
| `hellen-agora` | реестр плагинов, HTTP API v1, readonly | `57ab660` |

`hellen-omicron` умеет:

```bash
hellen new <путь> --domain=<домен> --role=<роль>
hellen check <путь>
hellen modules <путь>
hellen --version
```

Проверено: все семь ролей (`alpha beta gamma delta epsilon iota psi`)
генерируются и проходят `hellen check`; сам инструмент проходит его же.

## Что генерируется

Пакет в корне, карта греческая: `tau/` (тесты), `lambda/` (документы и ADR),
`eta/` (инструменты), `omega/` (релиз, включая `check-wheel.sh`).
Каркас полный: все десять модулей есть всегда, роль задаёт только
`primary_role`. Модули независимы, связи через `psi/contracts`.

## Чего ещё нет

- `hellen-ui` — визуальный S1: архив/сессия, поиск по `kind`/`text`,
  `readonly`; API v1 уже готов.
- `hellen-agent`, `hellen-tg`, `hellen-desk`, клиенты.
- `hellen-agora`: auth/token/cookie/CSRF, проекты, sync, артефакты,
  журнал/undo, `hellen.storage`-плагины.
- `hellen-bridge`: привязки (`attachment`) и выжимки диапазона
  (`Summary`), инкрементальный индекс; сейчас `get`/`query` сканируют
  логи.
- `hellen-axis`: `plan_sync`/`apply_plan`/`merge_entity`, явная
  `tombstone_entity` с проверкой входящих ссылок, `collect_dangling`.
- `hellen-ledger`: сборка контекста и `frame_id`, склад выжимок диапазона
  и привязки, `verify`-индекс, CLI/MCP.
- Генератор белых списков import-linter: контракт нового модуля пока
  требует ручной правки `pyproject.toml` (см. «Грабли»).
- Сборка колеса внутри `hellen check` (пока отдельно: `make wheel`;
  скрипт колеса исправлен и проверен на probe-проекте).

## Ближайшие шаги

1. `hellen new ../hellen-ui --domain=ui --role=gamma`: статический бандл
   S1 — архив и сессия, поиск по `kind`/`text`, правка запрещена; только
   HTTP-контракт `/api/v1`, без домена в UI.
2. `hellen-axis`: sync/deletion — `plan_sync`/`apply_plan`/`merge_entity`,
   `tombstone_entity` с проверкой входящих ссылок, `collect_dangling`.
3. `hellen-ledger`: сборка контекста/`frame_id`, выжимки диапазона,
   привязки, `verify`-индекс; затем `hellen-agent`/клиенты.

## Открытые вопросы (нужна воля Пользователя)

1. `views/` в легаси-Агоре: доделать как представления или переименовать
   в `mirrors`? (речь о легаси, но решение влияет на новый продукт)
2. Политика ролей: объекты модели, файлы летописи или конфиг шлюза?
3. Локальный клиент: отдельное окно или панель в UI — что первым?

## Холодный старт следующего чата

Скопировать агенту одной строкой:

> Прочитай по порядку `~/Projects/Hellenic/hellen-docs/AGENTS.md`,
> `HANDOFF.md`, `BACKGROUND.md` (§6 — что ещё не перенесено). Проверь, что
> репозитории чистые. Продолжай с шага 5 устава: `hellen new ../hellen-ui
> --domain=ui --role=gamma`, затем статический бандл S1 — архив и сессия,
> поиск по `kind`/`text`, `readonly`; только HTTP-контракт `/api/v1`, без
> домена в UI. Перед «готово» — `hellen check .` и генерация probe-проекта
> для `--role=alpha` и `--role=gamma`.

Что агент должен знать до первого действия:

- `/tmp` пересоздаётся между вызовами bash — артефакты держать в одном вызове.
- Если `.venv` нет: `uv sync --extra dev`.
- Легаси в `~/Projects/Greek/` не трогать.
- `hellen` и инструменты проверки живут в `.venv` `hellen-omicron`; для
  честного прогона добавь его `bin` в `PATH`, иначе шаги станут `skip`.

## Как начать с нуля

```bash
cd ~/Projects/Hellenic/hellen-docs && git log --oneline -3
cd ~/Projects/Hellenic/hellen-omicron && git log --oneline -3
cd ~/Projects/Hellenic/hellen-alphabet && git log --oneline -3
cd ~/Projects/Hellenic/hellen-axis && git log --oneline -3
cd ~/Projects/Hellenic/hellen-ledger && git log --oneline -3
cd ~/Projects/Hellenic/hellen-bridge && git log --oneline -3
cd ~/Projects/Hellenic/hellen-agora && git log --oneline -3
cd ~/Projects/Hellenic/hellen-omicron && .venv/bin/hellen check .
cd ~/Projects/Hellenic/hellen-alphabet && PATH="$HOME/Projects/Hellenic/hellen-omicron/.venv/bin:$PATH" hellen check .
cd ~/Projects/Hellenic/hellen-axis && PATH="$PWD/.venv/bin:$HOME/Projects/Hellenic/hellen-omicron/.venv/bin:$PATH" hellen check .
cd ~/Projects/Hellenic/hellen-ledger && PATH="$PWD/.venv/bin:$HOME/Projects/Hellenic/hellen-omicron/.venv/bin:$PATH" hellen check .
cd ~/Projects/Hellenic/hellen-bridge && PATH="$PWD/.venv/bin:$HOME/Projects/Hellenic/hellen-omicron/.venv/bin:$PATH" hellen check .
cd ~/Projects/Hellenic/hellen-agora && PATH="$PWD/.venv/bin:$HOME/Projects/Hellenic/hellen-omicron/.venv/bin:$PATH" hellen check .
```

Если `.venv` нет: `uv sync --extra dev` (в каждом проекте).

## Что из легаси ещё не перенесено

Полный список — `BACKGROUND.md §6` (18 пунктов). Ближайшие по важности:
владелец фасета и слияние, ревизии/`ETag`/undo, `frame_id`, привязки
(`attach`/`detach`), идемпотентность записи, `context_mode` и ротация,
`BINDING_LOST`. В `hellen-axis` уже есть ревизии и владельцы фасетов; sync
и deletion ещё не перенесены. В `hellen-ledger` есть лог, lease, турны,
пины, выжимки турна и verify, но нет сборки контекста, выжимок диапазона,
привязок и индекса. В `hellen-bridge` есть проекция и read-only провайдер,
но нет привязок/выжимок диапазона и инкрементального индекса. В
`hellen-agora` есть реестр, API v1 и readonly, но нет auth, проектов,
sync, артефактов и журнала/undo.

## Грабли, на которые уже наступали

- **«Слои» вместо модулей** — см. `AGENTS.md §1`. Модули независимы.
- **Вычистить `psi`/`sigma` из шаблона** — каркас полный (AGENTS §2).
- **`src/` и `tests/`** — карта греческая (AGENTS §3).
- **Обещать в ADR то, чего нет в коде** — проверять запуском (AGENTS §4).
- **Трогать легаси** — нельзя (AGENTS §5).
- **Ложный зелёный `hellen check`** — без инструментов в `PATH` шаги
  становятся `skip`, а не `fail`.
- **Колесо без `__version__`** — `omega/check-wheel.sh` импортирует
  `<пакет>.__version__`; корень пакета обязан реэкспортировать версию.
- **Контракт нового модуля** — import-linter требует ручной правки:
  `psi.contracts.<module>` в ignore, resolver → `_internal` в ignore,
  `iota` исключается из «Модули независимы». Генератор белых списков — долг.
- **Durable-бэкенды v1** — `JsonStorage`/`SqliteStorage` переписывают
  снимок целиком; семантика наследуется от `MemoryStorage`, а не выводится
  из SQL (ADR-0013).
- **PEP 660 editable и mypy** — mypy не видит editable-пакет алфавита;
  `mypy_path` в `hellen-axis`, `hellen-ledger`, `hellen-bridge` и
  `hellen-agora` указывает на соседние проекты.
- **API-маршруты** — `ENDPOINTS` и `IMPLEMENTED` сверяются тестом; новый
  маршрут без записи в контракт валит проверку.
- **Реестр плагинов** — без `requires_contract` плагин отклоняется
  (fail-closed), причина видна в `/api/v1/providers`.
- **Агора не знает домен** — никаких `/sessions` и `if kind == "session"`;
  только `/entities?kind=...` и generic-карточки. Правка запрещена на
  сервере (`405 readonly`).
- **Летопись и модель** — не импортируют друг друга; `to_entities()` живёт
  только в `hellen-bridge` (ADR-0002). Не «упрощать», положив проекцию в
  ledger.
- **Открытый kind** — неизвестный вид не ошибка; сырой payload и лишние
  поля сохраняются. Закрытый `StrEnum` — ошибка LarStore.
- **Манифесты летописи** — JSON, а не легаси-TOML; `log.jsonl` —
  `O_APPEND`+`fsync`, не перезапись.
- **Проекция в bridge** — `to_entities()` не кладётся в летопись; bridge
  зависит от ledger+axis, обратных импортов нет. Объекты только
  `readonly`; `query` использует `MemoryStorage` как временный вычислитель,
  а не durable-копию.
