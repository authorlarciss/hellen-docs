# HANDOFF — где остановились

Дата среза: **2026-12-08**. Читать после `AGENTS.md`.

## Что уже есть

| Проект | Состояние | Коммит |
|---|---|---|
| `hellen-docs` | устав, правила агентов, этот файл | — (первый) |
| `hellen-omicron` | генератор проектов, зелёный | `b63ee38` |
| `hellen-alphabet` | четыре типа, реестры и резолвер адресов, зелёный | `7384365` |
| `hellen-axis` | контракт 9: модель, порты, Core, memory/json/sqlite | `5365d4d` |
| `hellen-ledger` | открытый kind, append-only лог, lease, миграции, role_rev | `43d4ef5` |
| `hellen-bridge` | проекция летописи в модель, role/role_rev, read-only IProvider | `28c0dab` |
| `hellen-agora` | реестр плагинов, HTTP API v1, readonly | `2a927c1` |
| `hellen-runtime` | product sidecar: agent + Agora + UI, дефолтная сессия; PyInstaller | `599fd80` |
| `hellen-desk` | Electron shell: окно, трей, AppImage | `58d8bab` |
| `hellen-ui` | S1: архив, чат, approval, SSE, линия/ветки, range summary, авто-сессия | `a9a0c1c` |
| `hellen-agent` | роли/политики, approvals, usage, выжимки/режимы, tip/edit/regenerate, range summaries, responder, auth, SSE | `0dd07eb` |

`hellen-omicron` умеет:

```bash
hellen new <путь> --domain=<домен> --role=<роль>
hellen check <путь>
hellen modules <путь>
hellen --version
```

Проверено: все семь ролей (`alpha beta gamma delta epsilon iota psi`)
генерируются и проходят `hellen check`; сам инструмент проходит его же.

**Исправление контракта 9:** скаляры убраны, текст — `AxisKind.TEXT`
(`TextValue`, `sortable`/`searchable`). `ScalarDefinition`, `Entity.scalars`,
`scalar_eq` и `scalar_search` удалены (ADR-0003 в `hellen-axis`). Bridge и
Agora обновлены.

**Роли как данные (начало):** контракт осей — `ROLES.md`; `Session.role`
(адрес/ID) и `role_rev` уже в ledger, bridge проецирует `role` text-фасетом
и `role_rev` measurable. Редактор ролей и enforcement политики — в
`hellen-agent`/UI.

**Продукт:** `hellen-runtime` — sidecar, поднимающий agent + Agora + UI на
loopback (`port=0`); создаёт `role-assistant` и первую сессию, отдаёт JSON
shell. PyInstaller-бинарник 14M, `/health` проверен. `hellen-desk` —
Electron-оболочка с треем; AppImage `Hellen-0.1.0.AppImage` (125M) содержит
sidecar, иконку и UI 0.1.2; sidecar из AppImage отдаёт 1 сессию.
Pre-release: `v0.1.0-mvp`, sha256 `a1950d3e…`; GUI на десктопе ещё не
подтверждён. GUI в
текущей сессии не запускался: `app.whenReady` не срабатывает в headless-
окружении (минимальный Electron тоже); это ограничение среды. Установщика/
подписи/автообновления/первого мастера пока нет.

**UI S1:** `hellen-ui` — браузерный shell, архив с фильтрами `kind`/`text`,
карточка с фасетами, `readonly`; панель агентов за контрактом `Panel`, чат
отключён до `hellen-agent`. Same-origin прокси `/api/v1`, без CORS; E2E с
реальной Агорой проверен.

**Рантайм (первый срез):** `hellen-agent` — `kind=role`/`kind=policy`/
`kind=approval` в модели, `Session.role` + `role_rev`, policy deny/бюджет,
approval-цикл (409 → approve → create → consumed), сессия с lease и два
турна, `frame_id`, echo-responder, CLI. HTTP API отдаёт сессии (list/create),
историю, send, роли и approvals; `AgentPanel` создаёт сессию, пишет, читает
и одобряет через `/runtime`. HTTP закрыт Bearer-токеном (или loopback),
есть rate-limit; UI-прокси хранит токен, браузер его не видит. Responder —
echo или внешняя команда (`--responder-command`), prompt/`frame_id` считаются
по роли/истории/турну. Responder — echo, внешняя команда или
OpenAI-совместимый HTTP. Чат стримится через SSE (`user`/`delta`/`done`),
HttpResponder читает SSE модели; command пока один кусок. usage пишется в
`kind=usage`, бюджет токенов проверяется по сумме; prompt включает активные
пины и эффекты, а agent-выжимка турна заменяет его сырой текст (`[summary]`).
Per-turn слой, окно «сырые+выжимки», static/dynamic, `LineState`/`tip`,
`edit`/`regenerate` и range summaries (выбор диапазона в линии, snapshot,
`[range summary]`) работают. Автоматического суммаризатора,
UI-переключателя sibling/выбора диапазона, threshold-уведомления и ACP
пока нет.

## Что генерируется

Пакет в корне, карта греческая: `tau/` (тесты), `lambda/` (документы и ADR),
`eta/` (инструменты), `omega/` (релиз, включая `check-wheel.sh`).
Каркас полный: все десять модулей есть всегда, роль задаёт только
`primary_role`. Модули независимы, связи через `psi/contracts`.

## Чего ещё нет

- `hellen-desk`: первый мастер, keychain, автообновление, трей, подпись;
  sidecar/AppImage уже есть.
- `hellen-ui`: редактор ролей/политик, `views`/`mirrors`, правка (через
  runtime).
- `hellen-agent`: автоматический суммаризатор; ACP responder; точный
  pre-count токенов; scopes/TLS; `hellen-tg`.
- `hellen-ui`: drag-выбор диапазона, кнопки edit/regenerate, точный
  token-порог; текущая линия, sibling-ветки, range summary и порог уже есть.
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
- Публикация: MIT/LICENSE, `release.yml` (OIDC; stable → PyPI, rc →
  TestPyPI) и `PYPI_SETUP.md` готовы. **Все 8 пакетов `0.1.0`
  опубликованы на PyPI**; `hellen-ui` обновлён до `0.1.3`. Pre-release
  продукта `v0.1.1-mvp` с AppImage 125M, sha256 `dfc94ff3…`; install
  всех модулей и `hellen --help` проверены. `alphabet` дополнительно на
  TestPyPI (`v0.1.0-rc1`), его можно оставить.

## Ближайшие шаги

1. **UI:** drag-выбор диапазона, кнопки edit/regenerate, точный
   token-порог; список approvals/редактор ролей.
2. **Рантайм:** автосуммаризатор (per-pair), ACP, pre-count токенов,
   scopes/TLS.
3. **Публикация:** `0.1.0` + `hellen-ui 0.1.1`; дальше — patch/minor по
   мере изменений.
4. **Ядро:** axis sync/deletion; ledger range summaries/index; bridge index.
2. **UI:** список approvals/редактор ролей и политик; `views`/`mirrors`;
   `hellen-desk`.
3. **Долги:** `hellen-axis` sync/deletion; `hellen-ledger`
   context/`frame_id`, выжимки диапазона, привязки, `verify`-индекс;
   `hellen-bridge` attachment/range/index.

## Решения Пользователя (зафиксировано)

1. **`views` / `mirrors` — A.** `view` — именованная выборка (данные),
   `mirror` — сгенерированное дерево симлинков/жункшенов/копий, только
   чтение. Симлинк-дерево больше не называется представлением.
2. **Роли — консолидированный центр.** `kind=role` и `kind=policy` — объекты
   модели; ledger хранит адрес роли (`hellen://axis/entity/...`) и
   `role_rev`/снимок в манифесте сессии; bridge проецирует `role` как
   text-адрес и `role_rev`; разрешение адреса — клиент/шлюз с провайдером
   модели; политику применяет gateway/runtime. Файлы — импорт/экспорт, не
   источник истины. Контракт осей — `ROLES.md`.
3. **UI — браузер первый, деск позже.** `hellen-ui` совмещает архив и панель
   агентов; панель сначала встроенная, но за контрактом `Panel`; затем
   `hellen-desk` на том же frontend. `hellen-tg` — только агенты/approvals,
   без управления архивами.

## Холодный старт следующего чата

Скопировать агенту одной строкой:

> Прочитай по порядку `~/Projects/Hellenic/hellen-docs/AGENTS.md`,
> `HANDOFF.md`, `BACKGROUND.md` (§6 — что ещё не перенесено). Проверь, что
> репозитории чистые. Продолжай с `hellen-ui`: переключатель sibling/линии,
> выбор непрерывного диапазона для range summary, уведомление о пороге
> контекста; затем список approvals и редактор ролей. Range summaries на
> рантайме уже работают. Перед «готово» — `hellen check .` и probe-проекты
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
- **Скаляры — легаси** — текст живёт как `AxisKind.TEXT`/`TextValue`, а не
  `Entity.scalars`; `scalar_eq`/`scalar_search` не возвращать.
- **Роль — не файл в `~/.dsh`** — `kind=role`/`kind=policy` в модели, ledger
  хранит адрес+снимок; enforcement — gateway, не модель.
- **UI** — браузер первый, деск позже; панель агентов встроенная, но за
  `Panel`; Hermes только агенты, без архивов.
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
