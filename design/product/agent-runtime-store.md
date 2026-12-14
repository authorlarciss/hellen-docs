# Agent runtime vs agent.store

Это два разных контракта, их нельзя сливать в один «agent plugin» без
размытия ответственности.

## Коротко

- **agent.runtime** — *что делать*: цикл диалога, модель, tools, context
  assembly, политика, approvals, субагенты, компакция.
- **agent.store** — *что сохранилось*: сессии, turn-ы/exchange/steps,
  line/tip, pins/dyn/summaries/compaction, settings, usage, approvals,
  lease.

```text
runtime → model        (LLM)
runtime → store        (state)
store   → ledger/axis  (backend)
```

## Таблица

| | agent.runtime | agent.store |
|---|---|---|
| Смысл | исполнение и решения | durable-состояние |
| Состояние | на время хода/вызова | переживает рестарт |
| Знает про LLM | да, через `hellen.model` | нет |
| Исполняет tools | да | нет |
| Собирает prompt | да | отдаёт line/summary/pins |
| Выбирает компакцию | да | хранит checkpoint |
| Policy/approval | применяет | хранит запрос/решение |
| Lease/append | использует | обеспечивает атомарность |
| Может менять line | через store | владеет tip/append |
| Может писать в ledger | нет, только через store | да, через backend |

## Границы

### Runtime делает

- `send` / `stream`;
- цикл «prompt → model → tool → result → answer»;
- сбор контекста из store;
- token pre-count и wrap-up;
- выбор ветки/сжатия;
- вызов summarizer и запись checkpoint через store;
- policy/approval/subagent decisions.

### Store делает

- создаёт/читает сессии;
- append turn/exchange/steps;
- реконструирует `line(tip)`;
- хранит ветки и локальные `branch`;
- хранит context settings, pins, dyn, summaries, compactions;
- хранит approvals/usage/settings;
- lease и ревизии;
- ничего не знает о модели и tools.

## agent.store ≠ ledger

`agent.store` — **порт**, а не ещё одна БД.

```text
agent.store
  ├─ ledger  — append-only turn/exchange log
  └─ axis    — roles, context, summaries, settings
```

`hellen-ledger` и `hellen-axis` остаются backend-ами. Store может быть
реализован поверх них, но runtime не должен ходить в ledger/axis напрямую.

## Связь с плагинами

- `hellen.agent.runtime` — плагин/реализация runtime;
- `hellen.agent.store` — отдельный контракт/плагин хранилища;
- `hellen.model` — отдельный LLM-провайдер;
- `hellen.provider` у Agora — архивный read-only provider, не store.

Первый first-party набор может поставляться в `hellen-agent`, но контракты
должны быть раздельными.
