# Типы архива и роль ledger

Уточнение модели: **сессии — такой же тип архива, как заметки, видео или
навыки**. Отдельного `agent.store` как самостоятельного хранилища нет.

## Archive type plugin

Плагин типа архива описывает **набор объектов и связей**, а не один объект.

Пример `archive.type: agent`:

- `Session`
- `Exchange` (промпт + все steps + финальный ответ)
- `Step` / `ToolCall` / `Approval`
- `Pin`, `Summary`, `CompactionCheckpoint`
- связи: session→exchanges, exchange→steps, turn.parent/branch,
  pin→target, summary→covered exchanges;
- инварианты: append-only, lease, sealed prefix, local branch numbering.

Пример `archive.type: skills`:

- `Skill`
- `Bonus`
- `Tree` / `Requirement`
- связи: skill→bonuses, tree→skills, skill→requirements.

То есть тип архива — это **schema + relations + templates + views +
import/export**, а не «одна таблица».

## Что делает core archive engine

- регистрирует archive.type плагины;
- валидирует объекты/связи по schema;
- выполняет команды (create/update/link/import/export);
- хранит текущие объекты в `hellen-axis`;
- пишет журнал изменений в `hellen-ledger`;
- отдаёт read-only проекции через runtime API / bridge.

## Роль hellen-ledger

`hellen-ledger` — **generic append-only event journal**, а не хранилище
сессий и не архивный тип.

Он умеет:

- append события с `seq`/`time`/`id`/`rev`;
- атомарность, lease, идемпотентность;
- replay/audit;
- хранить события для любых archive type.

Он **не знает**, что такое `Session`, `Turn`, `Skill` или `Bonus`.
Payload события принадлежит типу архива:

```text
event: archive.object.created  {type:"agent.session", id:...}
event: archive.link.added      {from:"agent.exchange", to:"agent.session"}
event: agent.turn.appended     {parent:..., branch:...}
```

Session/Turn — это объекты `archive.type: agent`, а не типы ledger-а.
Ledger лишь хранит их историю.

## Где bridge и runtime

- `hellen-axis` — текущая queryable-модель (entities/facets).
- `hellen-ledger` — append-only история изменений.
- `hellen-bridge` — проекция ledger/архива в axis/read model.
- `hellen-runtime` — единый API; read-only задаётся scope клиента.
- `hellen-agora` — legacy-пакет, в runtime не запускается.

## Agent runtime

`hellen-agent` — runtime-обработчик, но работает с сессиями через
типизированный API `archive.type: agent`, а не через собственный
`agent.store`.

```text
hellen-agent (runtime)
  ├─ archive.type: agent  (Session/Exchange/Pin/Summary/...)
  ├─ hellen.model         (LLM provider)
  └─ tools

archive engine
  ├─ axis      (current objects)
  ├─ ledger    (append-only events)
  └─ archive.type: agent / notes / video / skills
```

`agent.store` как отдельный порт можно оставить только как внутренний
adapter к `archive.type: agent`, но это не отдельный тип хранилища и не
плагин типа архива.
