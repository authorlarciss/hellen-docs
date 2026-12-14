# Agent runtime vs archive.type:agent

Ранее мы называли `agent.store` отдельным портом. После уточнения:
**сессии — это тип архива**, а не отдельный store.

## Границы

- **hellen-agent / agent.runtime** — цикл агента: model, tools, context
  assembly, approvals, compaction, wraps.
- **archive.type: agent** — schema объектов: Session, Exchange, Step,
  ToolCall, Pin, Summary, CompactionCheckpoint, связи и инварианты.
- **archive engine** — валидация, команды, импорт/экспорт, работа с
  объектами и связями.
- **hellen-axis** — текущие объекты и фасеты.
- **hellen-ledger** — generic append-only event journal.
- **hellen.model** — LLM provider.
- **hellen-agora** — legacy-пакет, не участвует в runtime.

```text
agent.runtime
  ├─ archive.type: agent   (typed session/turn API)
  ├─ hellen.model
  └─ tools

archive engine
  ├─ axis
  ├─ ledger
  └─ archive.type plugins
```

Runtime не пишет в ledger/axis напрямую: он вызывает archive API.
Ledger не знает про Session/Turn; он пишет события, которые формирует
archive engine/type.

## `agent.store`?

Если оставить это имя, то только как **внутренний адаптер** к
`archive.type: agent`, а не как отдельный плагин/порт хранилища.
Публичного контракта `hellen.agent.store` может не быть.

## Роль ledger

Ledger — журнал событий всех archive types, а не хранилище сессий:

- seq/time/id/rev;
- append-only, lease, replay/audit;
- payload события интерпретирует archive type;
- Session/Turn — объекты типа `agent`, а не типы ledger.

## Плагины

- `hellen.archive.type` — типы архива: agent, notes, video, skills;
- `hellen.model` — LLM provider;
- `hellen.tool` — tools;
- `hellen.provider` — legacy-группа Agora (не runtime).
