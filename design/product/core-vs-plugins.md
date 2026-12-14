# Основные модули и плагины

Два типа контрактов и один legacy-пакет.

## Core ↔ Core

- статическая связь через `psi/contracts`;
- продукт пинит точные версии;
- заменить модуль без переписывания зависимостей нельзя;
- динамического discovery нет.

Core-модули:

- `alphabet` — адрес/провенанс/вид/возможность;
- `axis` — текущие объекты/фасеты/запросы;
- `archive engine` — object kinds, связи, команды, import/export;
- `ledger` — generic append-only event journal;
- `bridge` — проекция ledger/архива в axis/read model;
- `runtime` — composition root и единый API продукта.

`hellen-agent` — runtime-обработчик (цикл, model, tools, context,
approvals, compaction), работает с `archive.type: agent`.

`hellen-ui` и `hellen-desk` — клиенты, не core backend.

## Core ↔ Plugin

Хост находит плагины по entry points через общий loader:

```text
archive engine → hellen.archive.type, source/export
agent runtime  → hellen.model, hellen.tool
```

Плагин:

- отдельная дистрибуция;
- manifest с `requires_contract`;
- не импортирует продукт/ядро;
- не заменяет core-модуль;
- может описывать несколько object kinds и связей:
  - `agent`: Session, Exchange, Step, Pin, Summary, Compaction;
  - `skills`: Skill, Bonus, Tree.

## Agora: legacy, не runtime

Agora **не входит** в runtime продукта. Её функции распределены:

| Было у Agora | Куда ушло |
|---|---|
| реестр плагинов | загрузчики в host-модулях |
| read-only `/api/v1` | runtime API + scope `archive.read` |
| проекция ledger→axis | `hellen-bridge` / archive engine |
| внешний шлюз | runtime HTTP/ACP с auth/scopes |

Read-only — **scope клиента**, а не отдельный процесс. Desktop имеет
write-scope, read-only бот — только read.

`hellen-agora` может оставаться пакетом совместимости/legacy, но не
запускается в bootstrap продукта и не является обязательной зависимостью.

## Runtime

```text
runtime
  ├─ agent runtime
  │   ├─ archive.type: agent
  │   ├─ hellen.model (plugin)
  │   └─ hellen.tool  (plugin)
  ├─ archive engine
  │   ├─ archive.type plugins
  │   ├─ source/export plugins
  │   ├─ axis
  │   └─ ledger
  ├─ hellen-bridge
  └─ API для desk/ui/ботов
```

- `runtime` — единый API для desktop, UI, Telegram-ботов, mobile;
- `archive engine` — владелец archive types, объектов и связей;
- `agent runtime` — обработчик сессий/модели/tools/компакции;
- `ledger` — generic journal, не хранилище сессий;
- `bridge` — проекция в axis/read model.

## Нужно добавить

- runtime auth/scopes/TLS/rate-limit для внешних клиентов;
- scopes `archive.read` / `archive.write`, `agent.chat`, `approval`;
- общий plugin loader с manifest/`requires_contract`;
- миграцию UI с Agora `/api/v1` на runtime archive API;
- удаление Agora из runtime bootstrap и `ECOSYSTEM.toml` продукта.
