# Итоговая архитектура Hellen

Статус: рабочая целевая модель (2026-12-14).

## 1. Принципы

- **Один runtime + storage на устройство** (или на хост); клиенты подключаются.
- **Runtime — независимый корень**, а не дочерняя программа клиента. Клиент
  запускает его только в составе нативного бандла (desktop/mobile).
- **Core ↔ core** — статический контракт, точные версии.
- **Core ↔ plugin** — динамический discovery по entry points.
- **Сессии — обычный тип архива**, а не скрытый store агента.
- **Agora — archive engine**, не старый read-only шлюз.
- **Ledger и bridge отсутствуют** в целевой модели: append-only/revision/
  lease — свойства storage и archive.type.
- **Пользователь — единственный, кто меняет настройки сессии/модели**.
  Агент читает сессию и добавляет turn-ы.
- **Плагины не заменяют core** и не запускают друг друга напрямую.

## 2. Четыре кластера

```text
1. Объекты
   alphabet ← axis ← storage

2. Архив
   archive.type* → agora (archive engine) → storage

3. Агент
   hellen-agent → agora
   hellen-agent → hellen.model*
   hellen-agent → hellen.tool*
   tool(archive)   → agora
   tool(workspace) → workspace
   hellen-agent → archive.type:agent (typed API)

4. Runtime и клиенты
   desk ↔ desk-ui ↔ runtime
   tg-bot ↔ tg-ui ↔ runtime
   mobile-app ↔ mobile-ui ↔ runtime
   runtime → agora
   runtime → hellen-agent (если установлен)
```

## 3. Модули

| Модуль | Роль | Не делает |
|---|---|---|
| **alphabet** | Address, Provenance, Kind, Capability; общий словарь | не хранит, не фильтрует |
| **axis** | оси/фасеты/объекты, фильтрация, сортировка | не знает, как и где хранить |
| **storage** | физическое хранилище: объекты, ревизии, CAS/lease, append-only constraints, blob-копии, доступ к axis | не знает плагинов и LLM |
| **agora** | archive engine: хост `archive.type`, команды, связи, import/export, scopes/actors | не знает LLM и `hellen-agent` |
| **archive.type*** | schema типа архива: object kinds, оси, связи, шаблоны, views, projections | не выбирает физический backend |
| **hellen-agent** | runtime-обработчик агентов: цикл, model/tool plugins, context, compaction | не пишет настройки сессии и старые turn-ы |
| **hellen.model*** | LLM provider: complete/stream/tools/usage/tokenizer/context/window + UI schema | не хранит данные и секреты в архиве |
| **hellen.tool*** | инструменты агента: archive, workspace, внешние | не ходит в storage напрямую |
| **workspace** | внешний проект/каталог | не является архивом Hellen |
| **runtime** | composition root, единый API, auth/scopes, handlers | не занимается доменом архива/агента |
| **desk / desk-ui** | desktop-клиент: оболочка + UI | не запускает runtime вне native bundle |
| **tg-bot / tg-ui** | Telegram-клиент: транспорт + UI-адаптер | не дублирует агента/архив |
| **mobile-app / mobile-ui** | мобильный клиент (позже) | — |

## 4. Контракты

### Core ↔ Core

`psi/contracts`, статические версии, без discovery. Заменить core-модуль
без переписывания зависимостей нельзя.

### Core ↔ Plugin

Общий loader в core, entry groups:

```text
runtime     → hellen.handler (agora base, agent optional)
agora       → hellen.archive.type
hellen-agent→ hellen.model, hellen.tool
```

Плагин имеет manifest (`requires_contract`), не импортирует внутренности
core, может описывать несколько object kinds.

`archive.type: agent` и `hellen-agent` могут поставляться одним
дистрибутивом с **двумя entry points**, но это два контракта, а не один
монолитный плагин. В проектах без агента оба не устанавливаются.

## 5. Архив и сессии

`archive.type: agent` — плагин Agora, который описывает:

- `Session`, `Exchange`, `Turn`, `Step`, `ToolCall`, `Approval`;
- `Pin`, `Summary`, `CompactionCheckpoint`;
- `ModelProfile`, `ProjectRef`;
- связи: session→exchanges, exchange→steps, parent/branch, pin→target,
  summary→covered exchanges;
- инварианты append-only и правила смены настроек.

`storage` обеспечивает физическую запись, ревизии/CAS/lease и проверку
immutable kinds. Отдельного `ledger` нет; история turn-ов — это сами
turn-ы, история изменяемых объектов — ревизии.

### Память и сборка контекста

`Pin`/`Note` — session-scoped объекты `archive.type: agent`; они не
сжимаются. Компакция покрывает exchange-и, но не pins/notes. Порядок
сборки: system/role → pins/notes → summary → raw tail → текущий prompt;
внутри pins/notes — priority/order/created_at. Static не делает per-pair
dyn, но допускает ручную компакцию всего контекста по тем же b1/b2.

### Актёры

| Актор | Права |
|---|---|
| **user** | менять название/настройки сессии, model profile, создавать ветки; не перезаписывать turn-ы |
| **agent** | читать сессию/контекст, append turn; не менять настройки и старые turn-ы |
| **agent tool** | редактировать другие архивы в пределах scope; в `archive.type.agent` только append dynamic turns |

Проверка — в `archive engine`/`storage`/типе, не в коде агента.

`archive.type` не является физическим хранилищем: один storage может
обслуживать notes, video, skills и agent одновременно.

### TypeConfig и настраиваемые оси

`ArchiveTypeManifest` задаёт object kinds/relations/invariants/default axes.
`ArchiveTypeConfig` хранит пользовательскую конфигурацию осей/шаблонов/
views/projections для конкретного архива/типа. Плагин поставляет defaults
и валидаторы, пользователь может добавлять/менять оси. Для agent-типа
Session/Turn/инварианты фиксированы, дополнительные оси — настраиваемые.
Для video-типа object kinds Video/Collection/Person фиксированы, а axes
(title, duration, mood, series...) настраиваются. Физический backend
выбирает storage, не type plugin.

## 6. Агент и модели

```text
user → runtime → hellen-agent (capabilities + validation)
     → agora (user actor) → archive.type:agent → ModelProfile
```

- `hellen.model` плагин даёт поведение + `ModelDescriptor` + JSON Schema
  параметров; UI получает схему через runtime/hellen-agent.
- `ModelProfile` хранит provider/model, выбранные параметры, capability
  snapshot, `credential_ref`. **Секреты — в keychain, не в архиве.**
- `hellen-agent` читает профиль и пишет turn-ы; он не меняет профиль.
- `hellen-agent` не импортирует `archive.type.agent` как код-зависимость
  в обратную сторону: зависимость идёт `hellen-agent → archive.type` и
  `hellen-agent → agora`, а тип архива не знает про агент.
- Если модель/тип недоступны — fail closed, не откатываться молча.

## 7. Tools и workspace

- `hellen.tool(archive)` вызывает Agora API с actor/scopes; не storage.
- `hellen.tool(workspace)` работает с разрешёнными roots.
- `Workspace` — внешний каталог; в `archive.type:agent` хранится
  `ProjectRef`/метаданные, но не копия кода и не служебные `.lar/.dsh`.
- Внутренние заметки/память — объекты архива, не файлы workspace.

## 8. Runtime и клиенты

- Runtime находит handlers (`agora` — базовый, `hellen-agent` — если
  установлен), собирает их capabilities/UI и отдаёт клиентам.
- Runtime не имеет прямых чтений/записей storage: только через handler.
- **desk** — нативный shell; **desk-ui** — UI; desk хостит UI и может
  запускать runtime только в native bundle.
- **draft** — неотправленный ввод; хранится в session/UI state, не
  привязан к ветке; на red send запрещён, при смене ветки warning
  пересчитывается; модалки нет.
- **notifications** — handler отдаёт события, runtime агрегирует и
  рассылает подписанным клиентам; transport (SSE/WS/polling) — дело
  клиента.
- **tg-bot** — Telegram-транспорт/команды; **tg-ui** — представление и
  capability mapping; один путь `user ↔ tg-bot ↔ tg-ui ↔ runtime`.
- **mobile** — отдельный бандл runtime+storage или remote-клиент.
- Один runtime/storage на устройство; storage lock не даёт двум runtime
  писать одновременно.

## 9. Чего в целевой модели нет

- `hellen-ledger` как отдельного журнала;
- `hellen-bridge` как отдельного проектора;
- старого read-only `hellen-agora` (имя Agora теперь у archive engine);
- `hellen.agent.store` как публичного контракта;
- `hellen.provider` как runtime-зависимости.

`hellen-ledger`/`hellen-bridge` — legacy-пакеты, подлежащие выводу из
bootstrap и постепенной замене storage/archive engine.

## 10. Открытые вопросы

- `archive.type` ABI: schema/templates/views/projections/versioning.
- Generic `params` vs типизированные axes для ModelProfile.
- Audit изменяемых настроек: ревизии storage или отдельная audit-таблица.
- Границы blob/media storage.
- Remote auth/scopes/relay для ботов.
- DSH auto-compaction: порог/механизм (наблюдение 750k→160k).
