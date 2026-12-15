# Packaging и namespace

Статус: решение принято (2026-12-15): `hellen-storage` — отдельный проект; `hellen-agent` → `hellen-harness`.

## Уровни namespace

1. **PyPI distribution** — `hellen-*` (first-party) / `<ecosystem>-*` (third-party).
2. **Python import** — `hellen_*` / `<ecosystem>_*`.
3. **Plugin entry point group** — `hellen.archive.type`, `hellen.model`,
   `hellen.tool`, `hellen.handler`.
4. **Archive namespace** — `hellen.<type>.<kind>`, `hellen.<type>.<axis>`;
   third-party `<ecosystem>.<type>.*`.
5. **Object** — global namespaced id; kind/axis резолвит Agora.

`hellen` — зарезервирован для first-party. Third-party не использует
`hellen-*`/`hellen_*`/`hellen.*` в своих именах; entry point group остаётся
протокольным `hellen.*`.

## Предлагаемая карта пакетов

| PyPI | Import | Роль |
|---|---|---|
| `hellen-alphabet` | `hellen_alphabet` | словарь |
| `hellen-axis` | `hellen_axis` | обработка осей/объектов |
| `hellen-storage` | `hellen_storage` | физическое хранилище (**новый**) |
| `hellen-agora` | `hellen_agora` | archive engine (тот же PyPI, новая major) |
| `hellen-harness` | `hellen_harness` | agent loop/handler, model/tool plugins, orchestration (**rename hellen-agent**) |
| `hellen-runtime` | `hellen_runtime` | composition root/API |
| `hellen-ui` | `hellen_ui` | UI |
| `hellen-desk` | `hellen_desk` | desktop shell |
| `hellen-omicron` | `hellen_omicron` | template/check tooling |

Retired: `hellen-ledger`, `hellen-bridge`, старый `hellen-agent` (после
rename).

### archive.type: agent

Пока можно поставлять двумя entry points в `hellen-harness`:
- `hellen.handler → agent`;
- `hellen.archive.type → agent`.

Если понадобится использовать type без harness — выделить
`hellen-agent-type` отдельным пакетом позже. Сейчас новый пакет не обязателен.

## Почему harness

`hellen-agent` сейчас означает и runtime-обработчик (loop/tools/orchestration),
и domain-тип `archive.type: agent`. Это путает.

`hellen-harness` точнее:
- исполняет цикл агента, tools, subagents, long-lived;
- не является `archive.type: agent`;
- не является product runtime (`hellen-runtime` — сервис/API).

Риск: DSH сейчас тоже называют harness/bridge. Это временный внешний мост;
после отказа от DSH слово останется только за Hellen. Если это смущает,
альтернатива — `hellen-agent-runtime` (длиннее, но однозначнее).

## PyPI/pending

- Новые имена `hellen-storage`, `hellen-harness` требуют новых pending
  publishers.
- `hellen-agora` — тот же PyPI-проект, новый major; pending не нужен.
- `hellen-ledger`/`hellen-bridge` — retired, без новых релизов.
- `hellen-agent` — retired/архив после rename; 0.1.0 оставить историей.
- `hellen-agent-type` сейчас не создаём (два entry points в harness).
- Third-party плагины — собственный ecosystem prefix и свои PyPI-имена.

## Что решить

1. `hellen-harness` — принято; `hellen-agent` retired/архив.
2. `hellen-storage` — отдельный проект; `hellen-axis` не содержит физическую
   реализацию хранилища. Зависимость: `storage → axis → alphabet`;
   `agora → storage`; `harness → agora`.
3. `hellen-agora` — имя archive engine остаётся (тот же PyPI-проект, major).
4. `hellen-agent-type` сейчас не создаём: `archive.type: agent` entry point
   в `hellen-harness`.
