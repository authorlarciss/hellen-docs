# Необратимые изменения (proposal v2)

Статус: обсуждение. Это не лог событий сессии и не audit настроек.

## Определение

**Необратимое изменение** — side effect инструмента, который:

- уже произошёл во внешнем мире/workspace;
- не отменяется сменой ветки или выбором другого `tip`;
- должен быть зафиксирован в архиве сессии;
- не является turn/exchange, настройкой, pin или note.

Примеры:

- запись/удаление/перемещение файла в workspace;
- внешний HTTP POST/сеть;
- выполнение команды с side effect;
- создание/изменение внешнего артефакта.

Не являются необратимыми изменениями:

- settings/title/model binding — это state-объекты с rev, не лог;
- pin/note — memory-объекты; их изменения не пишутся отдельным
  SessionChange;
- создание/выбор ветки — это projection/runtime state, не session effect;
- draft;
- turn/exchange.

## Модель ToolEffect

```text
ToolEffect (object kind archive.type: agent)
  id
  session_id
  tool_call_id
  tool_id
  at
  actor: agent | tool
  kind: fs.write | fs.delete | fs.move | network | process | external
  target              # path/url/object id, не секрет
  before_hash?        # если применимо
  after_hash?
  summary             # короткое описание эффекта
  idempotency_key
  status: applied | failed | partial
  immutable: true
  branch: null
  compact: false
  context_policy: always | summary | never
```

`ToolEffect` — append-only объект `archive.type: agent`; update/delete
запрещены. Это не глобальный ledger и не audit настроек.

## Контекст

ToolEffect не обязан целиком идти в prompt:

- `always` — короткая запись эффекта в memory block;
- `summary` — короткая строка эффекта;
- `never` — только архив.

В memory block попадает `summary`/`always`, а не полный tool output.
Эффект остаётся в архиве и переживает смену ветки.

## Настройки, pin и note

- settings/model binding — state-объекты с `rev`; агент не знает meta
  provider/model, если это не нужно policy;
- pin/note — memory-объекты; их история не является SessionChange;
- если позже понадобится audit изменений настроек, это отдельный вопрос
  (ревизии/audit), не часть ToolEffect.

## Права

- user: читает effects; не создаёт tool effects;
- agent/tool: создаёт ToolEffect по scope;
- отменить side effect веткой нельзя; можно отдельным действием/компенсацией.
