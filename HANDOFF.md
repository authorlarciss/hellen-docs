# HANDOFF — где остановились

Дата среза: **2026-12-08**. Читать после `AGENTS.md`.

## Что уже есть

| Проект | Состояние | Коммит |
|---|---|---|
| `hellen-docs` | устав, правила агентов, этот файл | — (первый) |
| `hellen-omicron` | генератор проектов, зелёный | `2a22dae` |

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
Каркас полный: `mu`, `alpha`, `sigma`, `zeta`, `psi` есть всегда, остальные
модули — по роли. Модули независимы, связи через `psi/contracts`.

## Чего ещё нет

- `hellen-alphabet` — четыре типа и резолвер адресов (следующий шаг).
- `hellen-axis`, `hellen-ledger`, `hellen-bridge`, клиенты.
- Мета-тест «документация не врёт» (сверка ARCHITECTURE с деревом).
- Сборка колеса в `hellen check` (пока отдельно: `make wheel`).

## Ближайшие шаги

1. `hellen new ../hellen-alphabet --domain=alphabet --role=alpha`, затем
   наполнить: `Address`, `Provenance`, `Kind` + реестр, `Capability`,
   резолвер `hellen://<authority>/<type>/<id>`, контрактные тесты.
2. Мета-тест документации в `hellen-omicron` (шаблон должен проверять себя).
3. Только после этого — модель (`hellen-axis`, контракт 9).

## Открытые вопросы (нужна воля Пользователя)

1. `views/` в легаси-Агоре: доделать как представления или переименовать
   в `mirrors`? (речь о легаси, но решение влияет на новый продукт)
2. Политика ролей: объекты модели, файлы летописи или конфиг шлюза?
3. Локальный клиент: отдельное окно или панель в UI — что первым?

## Холодный старт следующего чата

Скопировать агенту одной строкой:

> Прочитай по порядку `~/Projects/Hellenic/hellen-docs/AGENTS.md`,
> `HANDOFF.md`, `BACKGROUND.md` (§6 — что ещё не перенесено). Проверь, что
> репозитории чистые. Продолжай с шага 2: `hellen new ../hellen-alphabet
> --domain=alphabet --role=alpha`, затем наполни модули (Address, Provenance,
> Kind + реестр, Capability, резолвер `hellen://<authority>/<type>/<id>`) и
> контрактные тесты. Перед «готово» — `hellen check .` и проверка генерации
> probe-проекта.

Что агент должен знать до первого действия:

- `/tmp` пересоздаётся между вызовами bash — артефакты держать в одном вызове.
- Если `.venv` нет: `uv sync --extra dev`.
- Легаси в `~/Projects/Greek/` не трогать.

## Как начать с нуля

```bash
cd ~/Projects/Hellenic/hellen-docs && git log --oneline -3
cd ~/Projects/Hellenic/hellen-omicron && git log --oneline -3
cd ~/Projects/Hellenic/hellen-omicron && .venv/bin/hellen check .
```

Если `.venv` нет: `uv sync --extra dev`.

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
