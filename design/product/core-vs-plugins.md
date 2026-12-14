# Основные модули и плагины

Два разных типа контрактов.

## Core ↔ Core

- статическая связь по `psi/contracts`;
- продукт пинит точные версии;
- заменить модуль другим нельзя без переписывания зависимостей;
- без динамического discovery.

Примеры core-модулей:

- `alphabet` — адрес/провенанс/вид/возможность;
- `axis` — объекты/фасеты/запросы;
- `archive engine` — объекты/связи/типы архива;
- `ledger` — generic append-only event journal;
- `bridge` — проекция ledger/архива в axis/read model;
- `runtime` — composition root продукта.

`hellen-agent` — runtime-обработчик; работает с `archive.type: agent`,
`hellen.model`, tools.

## Core ↔ Plugin

Хост-модуль сам находит плагины по entry points:

```text
archive engine → hellen.archive.type
agent runtime  → hellen.model, hellen.tool
agora          → hellen.provider, hellen.storage, hellen.source, hellen.analyzer
```

Плагин:

- отдельная дистрибуция;
- manifest с `requires_contract`;
- не импортирует продукт/ядро;
- не заменяет core-модуль;
- может описывать несколько object kinds и связей (agent: Session/Exchange/...;
  skills: Skill/Bonus/...).

## Что такое Agora

Agora — **read-only gateway и реестр плагинов-провайдеров**, не archive
engine, не хранилище и не тип архива.

Она:

- отдаёт read-only `/api/v1` для архива/поиска;
- читает через provider/bridge;
- обнаруживает `hellen.provider`/`storage`/`source`/`analyzer`;
- не пишет в ledger/axis;
- не загружает `hellen.archive.type` (это делает archive engine).

В продуктовом runtime Agora **опциональна**:

- локальный UI/agent работают через runtime/archive API;
- Agora нужна внешним read-only клиентам/ботам и provider-плагинам;
- runtime может поднять её как встроенный сервис, но это не обязательный
  core-контур.

Если Agora не даёт ничего сверх runtime read API — её можно не запускать.
Если внешние клиенты/плагинные источники нужны — она остаётся отдельным
read-only шлюзом.

## Итог

- core-core — жёстко и версионно;
- core-plugin — динамически по entry points;
- Agora — необязательный read-only gateway/registry, а не владелец архива;
- archive types, model providers и tools — плагины;
- ledger — generic journal, не архивный тип.

## Отказ от Agora

Agora можно убрать из core/runtime. Её функции распадаются:

| Было у Agora | Куда уходит |
|---|---|
|реестр плагинов|загрузчик плагинов в каждом host-модуле|
|read-only `/api/v1`|runtime API + scope `read`|
|проекция ledger→axis|`hellen-bridge` / archive engine|
|шлюз для внешних клиентов|runtime HTTP/ACP с auth/scopes|

Read-only — это **scope клиента**, а не отдельный процесс. Desktop и боту
нужен один runtime API: desktop получает write, read-only бот — только
read.

### Что остаётся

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
  ├─ hellen-bridge (проекция)
  └─ ui
```

- `agent runtime` ищет `hellen.model`, `hellen.tool`;
- `archive engine` ищет `hellen.archive.type`, source/export;
- плагины обнаруживаются по entry points, но через общий core-загрузчик,
  а не каждый модуль пишет свой сканер;
- `runtime` — единственный API-фасад; UI/боты/desktop ходят в него;
- `hellen-agora` можно оставить как legacy-пакет/совместимость, но не
  запускать в продукте.

### Что нужно добавить

- runtime auth/scopes/TLS/rate-limit для внешних клиентов;
- scopes `archive.read` / `archive.write`, `agent.chat`, `approval`;
- общий plugin loader с manifest/`requires_contract`;
- миграция UI с `/api/v1` Agora на runtime archive API;
- удалить Agora из runtime bootstrap и `ECOSYSTEM.toml` продукта.
