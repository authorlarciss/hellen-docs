# HANDOFF — где остановились

Дата среза: **2026-12-08**. Читать после `AGENTS.md`.

## Что уже есть

| Проект | Состояние | Коммит |
|---|---|---|
| `hellen-docs` | устав, правила агентов, этот файл | — (первый) |
| `hellen-omicron` | генератор проектов, зелёный | `f3af06c` |
| `hellen-alphabet` | четыре типа, реестры и резолвер адресов, зелёный | `c62a3c0` |
| `hellen-axis` | контракт 9: модель, порты, Core, memory/json/sqlite | `b9c166a` |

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

- `hellen-ledger` — летопись (следующий шаг).
- `hellen-bridge`, клиенты.
- `hellen-axis`: `plan_sync`/`apply_plan`/`merge_entity`, явная
  `tombstone_entity` с проверкой входящих ссылок, `collect_dangling`;
  `IProvider` объявлен, но реализации в этом репозитории нет.
- Генератор белых списков import-linter: контракт нового модуля пока
  требует ручной правки `pyproject.toml` (см. «Грабли»).
- Сборка колеса внутри `hellen check` (пока отдельно: `make wheel`;
  скрипт колеса исправлен и проверен на probe-проекте).

## Ближайшие шаги

1. `hellen new ../hellen-ledger --domain=ledger --role=beta`: открытый
   `kind`, честный forward-compat (сырая строка сохраняется), URI
   `hellen://ledger/…`, версия схемы и миграции, проекция
   `to_entities()` v1.
2. `hellen-axis`: sync/deletion — `plan_sync`/`apply_plan`/`merge_entity`
   (ADR-0016/0018), `tombstone_entity` с проверкой входящих ссылок
   (ADR-0025), `collect_dangling`. Это долг модели, закрыть до стыка.
3. `hellen-bridge` + `readonly` (шаг 4 устава).

## Открытые вопросы (нужна воля Пользователя)

1. `views/` в легаси-Агоре: доделать как представления или переименовать
   в `mirrors`? (речь о легаси, но решение влияет на новый продукт)
2. Политика ролей: объекты модели, файлы летописи или конфиг шлюза?
3. Локальный клиент: отдельное окно или панель в UI — что первым?

## Холодный старт следующего чата

Скопировать агенту одной строкой:

> Прочитай по порядку `~/Projects/Hellenic/hellen-docs/AGENTS.md`,
> `HANDOFF.md`, `BACKGROUND.md` (§6 — что ещё не перенесено). Проверь, что
> репозитории чистые. Продолжай с шага 3 устава: `hellen new ../hellen-ledger
> --domain=ledger --role=beta`, затем открытый `kind`, forward-compat, URI,
> миграции и `to_entities()` v1. Перед «готово» — `hellen check .` и
> генерация probe-проекта для `--role=alpha` и `--role=gamma`.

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
cd ~/Projects/Hellenic/hellen-omicron && .venv/bin/hellen check .
cd ~/Projects/Hellenic/hellen-alphabet && PATH="$HOME/Projects/Hellenic/hellen-omicron/.venv/bin:$PATH" hellen check .
cd ~/Projects/Hellenic/hellen-axis && PATH="$PWD/.venv/bin:$HOME/Projects/Hellenic/hellen-omicron/.venv/bin:$PATH" hellen check .
```

Если `.venv` нет: `uv sync --extra dev` (в каждом проекте).

## Что из легаси ещё не перенесено

Полный список — `BACKGROUND.md §6` (18 пунктов). Ближайшие по важности:
владелец фасета и слияние, ревизии/`ETag`/undo, `frame_id`, привязки
(`attach`/`detach`), идемпотентность записи, `context_mode` и ротация,
`BINDING_LOST`. В `hellen-axis` уже есть ревизии и владельцы фасетов; sync
и deletion ещё не перенесены.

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
  `mypy_path` в `hellen-axis` указывает на `../hellen-alphabet`.
