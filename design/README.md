# Design: продуктовая проекция

Здесь лежит модель **того, что видит пользователь**, а не внутренняя
архитектура модулей. Мосты, ядра, контракты, entry points и ledger-файлы
остаются под капотом.

Порядок:

1. продуктовая проекция (`product/projection.md`);
2. сценарии (`product/scenarios.md`);
3. режимы (`product/modes.md`);
4. граница workspace/archive (`product/workspace-vs-archive.md`);
5. настройки сессии (`product/session-settings.md`);
6. выжимки/компакция (`product/context-compaction.md`);
7. ветки (`product/branches.md`);
8. экраны (`product/screens.md`);
9. потоки (`flows/*.mmd`);
10. low-fi Penpot/HTML;
11. high-fi только после утверждения потоков.

`UI.md` — текущая реализация; `design/` — целевая модель.

## Сценарии

- [`USE_CASES.md`](USE_CASES.md) — 10 пользовательских сценариев и что они
  требуют от архитектуры.

## Агент

- [`product/agent-runtime-store.md`](product/agent-runtime-store.md) —
  runtime vs archive.type:agent.
- [`product/archive-types.md`](product/archive-types.md) —
  типы архива, объекты/связи и роль ledger.
- [`product/core-vs-plugins.md`](product/core-vs-plugins.md) —
  core-core / core-plugin; Agora — legacy, не runtime.

## Провайдеры и исследования

- [`product/model-provider-plugin.md`](product/model-provider-plugin.md) —
  LLM provider как плагин.
- [`research/dsh-session-notes.md`](research/dsh-session-notes.md) —
  наблюдения по DSH-сессиям.

## Текущие вопросы

- [`QUESTIONS_AND_DECISIONS.md`](QUESTIONS_AND_DECISIONS.md) — живая
  заметка по клиентам, ботам, runtime и открытым вопросам.

## Архитектура

- [`RESUME.md`](RESUME.md) — checkpoint после сжатия контекста.
- [`WORK_REPORT.md`](WORK_REPORT.md) — отдельный отчёт по работе и текущему состоянию.

- [`ARCHITECTURE.md`](ARCHITECTURE.md) — итоговая 4-кластерная модель.
- [`OPEN_QUESTIONS.md`](OPEN_QUESTIONS.md) — подробные открытые вопросы.

- [`architecture/`](architecture/README.md) — интерактивная карта модулей
  (`map.json` + HTML); запуск `python dev_server.py --port 8093`.
