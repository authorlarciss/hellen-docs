# HANDOFF — где остановились

Дата среза: **2026-12-08**. Читать после `AGENTS.md`.

## Что уже есть

| Проект | Состояние | Коммит |
|---|---|---|
| `hellen-docs` | устав, правила агентов, этот файл | — (первый) |
| `hellen-omicron` | генератор проектов, зелёный | `f3af06c` |
| `hellen-alphabet` | четыре типа, реестры и резолвер адресов, зелёный | `5114f72` |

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

- `hellen-axis` — модель и контракт 9 (следующий шаг).
- `hellen-ledger`, `hellen-bridge`, клиенты.
- Сборка колеса внутри `hellen check` (пока отдельно: `make wheel`;
  скрипт колеса исправлен и проверен на probe-проекте).

## Ближайшие шаги

1. `hellen new ../hellen-axis --domain=axis --role=beta`, затем контракт 9:
   провенанс объекта из алфавита, `kind` как категориальная ось, схема как
   данные с версией и миграциями, полный `Core` (`fetch_many`,
   `bulk_upsert`, `references_to`, `similar_to`), порт `IProvider`,
   контрактные наборы `run_*_contract`.
2. `hellen-ledger`: открытый `kind`, честный forward-compat, URI, миграции,
   проекция `to_entities()` v1.
3. Стык `hellen-bridge` + `readonly` (шаг 4 устава).

## Открытые вопросы (нужна воля Пользователя)

1. `views/` в легаси-Агоре: доделать как представления или переименовать
   в `mirrors`? (речь о легаси, но решение влияет на новый продукт)
2. Политика ролей: объекты модели, файлы летописи или конфиг шлюза?
3. Локальный клиент: отдельное окно или панель в UI — что первым?

## Холодный старт следующего чата

Скопировать агенту одной строкой:

> Прочитай по порядку `~/Projects/Hellenic/hellen-docs/AGENTS.md`,
> `HANDOFF.md`, `BACKGROUND.md` (§6 — что ещё не перенесено). Проверь, что
> репозитории чистые. Продолжай с шага 2 устава: `hellen new ../hellen-axis
> --domain=axis --role=beta`, затем контракт 9 (провенанс объекта из
> алфавита, `kind`-ось, схема как данные, полный `Core`) и контрактные
> наборы. Перед «готово» — `hellen check .` и генерация probe-проекта для
> `--role=alpha` и `--role=gamma`.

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
cd ~/Projects/Hellenic/hellen-omicron && .venv/bin/hellen check .
cd ~/Projects/Hellenic/hellen-alphabet && PATH="$HOME/Projects/Hellenic/hellen-omicron/.venv/bin:$PATH" hellen check .
```

Если `.venv` нет: `uv sync --extra dev` (в каждом проекте).

## Что из легаси ещё не перенесено

Полный список — `BACKGROUND.md §6` (18 пунктов). Ближайшие по важности:
владелец фасета и слияние, ревизии/`ETag`/undo, `frame_id`, привязки
(`attach`/`detach`), идемпотентность записи, `context_mode` и ротация,
`BINDING_LOST`.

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
