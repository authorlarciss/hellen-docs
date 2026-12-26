# Agent runtime и archive.type: agent

Каноническая схема — `design/ARCHITECTURE.md`.

## Границы

- **hellen-harness / agent runtime** — цикл агента: model, tools, context
  assembly, approvals, compaction, wraps.
- **archive.type: agent** — schema объектов: Session, Participant, Exchange,
  Turn, Step, InboxItem, Pin, Summary (`manual|dyn|compaction`),
  CompactionCheckpoint, ModelProfile, ProjectRef; связи и инварианты
  (ADR-0011: инъекции как `Step(kind=user_input)`, owner/visibility,
  статусы Turn, range DynSummary vs compaction).
- **agora** — archive engine: типы, команды, scopes.
- **storage** — физическое хранилище; ревизии/CAS/lease/append-only.
- **hellen.model** — LLM provider plugin.
- **runtime** — единый API и менеджер обработчиков.

```text
agent.runtime
  ├─ archive.type: agent   (typed session/turn API)
  ├─ hellen.model          (plugin)
  └─ hellen.tool           (plugin)

agora → storage → axis → alphabet
```

Runtime не пишет в storage напрямую: он вызывает archive API.
`hellen-harness` не импортирует `archive.type.agent` как обратную
зависимость: тип не знает про агент.

## `agent.store`?

Отдельного публичного контракта `hellen.agent.store` нет. Сессии — это
объекты `archive.type: agent`. Если имя остаётся, только как внутренний
adapter.

## Append-only

`ledger` отсутствует. `Turn` неизменяем; append-only обеспечивается
типом/актором/storage. `hellen-harness` может только читать сессию и
добавлять turn-ы.

## Плагины

- `hellen.archive.type` — agent, notes, video, skills;
- `hellen.model` — LLM provider;
- `hellen.tool` — tools;
- `hellen.handler` — обработчики, которые находит runtime.
