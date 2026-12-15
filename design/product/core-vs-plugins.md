# Основные модули и плагины

Каноническая схема — `design/ARCHITECTURE.md`.

## Core ↔ Core

- статическая связь через `psi/contracts`;
- продукт пинит точные версии;
- заменить модуль без переписывания зависимостей нельзя;
- динамического discovery нет.

Core-модули:

- `alphabet` — словарь Address/Provenance/Kind/Capability;
- `axis` — обработка объектов, фасеты, фильтры, сортировки;
- `storage` — физическое хранилище: объекты, ревизии, CAS/lease,
  append-only constraints; не знает плагинов;
- `agora` — archive engine: хост `archive.type`, команды, import/export;
- `runtime` — composition root и единый API продукта.

`hellen-ledger` и `hellen-bridge` в целевой модели отсутствуют:
append-only/revision/lease принадлежат storage/archive.type; отдельного
проектора нет.

## Core ↔ Plugin

Хост находит плагины по entry points через общий loader:

```text
runtime      → hellen.handler (agora base, hellen-harness optional)
agora        → hellen.archive.type
hellen-harness → hellen.model, hellen.tool
```

Плагин:

- отдельная дистрибуция;
- manifest с `requires_contract`;
- не импортирует внутренности core;
- не заменяет core-модуль;
- может описывать несколько object kinds и связей (agent: Session/Exchange/
  Step/Pin/Summary/Compaction/ModelProfile; skills: Skill/Bonus/Tree).

## Agora = archive engine

Agora — не старый read-only шлюз. Это archive engine и хост
`archive.type` плагинов:

- принимает команды от runtime/клиентов;
- валидирует объекты и связи через тип архива;
- вызывает storage;
- проверяет актора и scopes;
- не знает LLM и не импортирует `hellen-harness`.

Read-only — scope клиента, а не отдельный сервис.

## Сессии

Сессии — `archive.type: agent`, а не отдельный store. Плагин типа
описывает объекты и инварианты; `hellen-harness` зависит от Agora и этого
типа, а тип не импортирует `hellen-harness`.

`hellen-harness` и `archive.type: agent` могут поставляться одним
дистрибутивом с двумя entry points; в проектах без агента оба не
устанавливаются.
