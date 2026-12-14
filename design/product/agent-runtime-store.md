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

## agent.store ≠ archive.type

Это две разные оси:

| | `agent.store` | `archive.type` |
|---|---|---|
| Отвечает за | хранение состояния агента: сессии, turn-ы, pins, context, summaries, settings | тип данных архива: заметки, видео, фото, skills |
| Владелец | agent runtime / store backend | archive engine / плагин типа |
| Меняет | персистентность сессии | schema, templates, import/export, views |
| Пример | ledger + axis adapter | notes/video/skill-tree plugin |

`agent.store` **не является плагином типа архива**. Он не определяет, что
такое «заметка» или «видео». Это порт персистентности agent-состояния.

## Роль hellen-ledger

`hellen-ledger` — **core-модуль журнала сессий**, не плагин и не архивный
тип:

- `Session`, `Turn`, `parent_id`, `branch`, `line(tip)`;
- append-only JSONL log;
- pins/effects/dyn/summaries на уровне ledger;
- lease и ревизии;
- проекция в axis через `hellen-bridge` для Agora.

Он является backend-ом для части `agent.store`. Модель ролей/политик/
контекста/настроек хранится в `hellen-axis`, а не в ledger.

```text
agent.store (port)
  ├─ hellen-ledger  → session/turn/branch log
  └─ hellen-axis    → roles/context/summaries/settings
```

## Связь с плагинами

- `hellen.agent.runtime` — плагин/реализация runtime (first-party);
- `hellen.agent.store` — контракт/порт; реализация может быть встроенной
  (ledger+axis) или отдельным плагином персистентности;
- `hellen.model` — LLM-провайдер;
- `hellen.archive.type` — плагины типов архива (notes/video/skills);
- `hellen.provider` у Agora — архивный read-only provider, не store.

То есть первый плагин `agent` может обкатать runtime/store, а типы архива
остаются отдельным семейством плагинов.
