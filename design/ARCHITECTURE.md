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
   hellen-harness → agora
   hellen-harness → hellen.model*
   hellen-harness → hellen.tool*
   tool(archive)   → agora
   tool(workspace) → workspace
   hellen-harness → archive.type:agent (typed API)

4. Runtime и клиенты
   desk ↔ desk-ui ↔ runtime
   tg-bot ↔ tg-ui ↔ runtime
   mobile-app ↔ mobile-ui ↔ runtime
   runtime → agora
   runtime → hellen-harness (если установлен)
```

## 3. Модули

| Модуль | Роль | Не делает |
|---|---|---|
| **alphabet** | Address, Provenance, Kind, Capability; общий словарь | не хранит, не фильтрует |
| **axis** | оси/фасеты/объекты, фильтрация, сортировка | не знает, как и где хранить |
| **storage** | физическое хранилище: объекты, ревизии, CAS/lease, append-only constraints, blob-копии, доступ к axis | не знает плагинов и LLM |
| **agora** | archive engine: хост `archive.type`, каталог архивов, команды, identity/связи/parent DAG, ACL/visibility, import/export | не знает LLM и `hellen-harness` |
| **archive.type*** | schema типа архива: object kinds, оси, связи, шаблоны, views, projections | не выбирает физический backend |
| **hellen-harness** | runtime-обработчик агентов: цикл, model/tool plugins, context, compaction | не пишет настройки сессии и старые turn-ы |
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
hellen-harness→ hellen.model, hellen.tool
```

Плагин имеет manifest (`requires_contract`), не импортирует внутренности
core, может описывать несколько object kinds.

`archive.type: agent` и `hellen-harness` могут поставляться одним
дистрибутивом с **двумя entry points**, но это два контракта, а не один
монолитный плагин. В проектах без агента оба не устанавливаются.

## 5. Архив и сессии

Канонический тип сессии — `hellen.session` (ADR-0012); `hellen.agent` —
legacy-тип чтения для существующих архивов. Тип описывает:

- `Session`, `Participant`, `Exchange`, `Turn`, `Step`, `InboxItem`,
  `ToolCall`, `Approval`;
- `Pin`, `Summary` (`manual|dyn|compaction`), `CompactionCheckpoint`;
- `ModelProfile`, `ProjectRef`;
- связи: session→participants/exchanges, exchange→turns/steps,
  parent/branch, pin→target, summary→covered turns; owner/visibility
  (`shared|participant:<id>`) для Turn/Step/Summary/Checkpoint/Pin/Note;
- инварианты append-only и правила смены настроек. Turn/Step неизменяемы;
  вброшенный ввод — `InboxItem` → `Step(kind=user_input)` в активном
  Turn'е, не top-level Turn; у Turn есть статус
  (`complete|partial|interrupted|failed`) и допустимо отсутствие
  финального ответа; range DynSummary покрывает целые Turn'ы, compaction —
  prefix по exchange (см. ADR-0011).

`storage` обеспечивает физическую запись, ревизии/CAS/lease и проверку
immutable kinds. Отдельного `ledger` нет; история turn-ов — это сами
turn-ы, история изменяемых объектов — ревизии.

### Память и сборка контекста

`Pin` (пользователь) и `Note` (агент) — session-scoped объекты
`archive.type: agent`; они не сжимаются. Пользователь создаёт/меняет/
удаляет pins, читает и чистит notes; агент создаёт/меняет notes, читает
pins; агент не пишет pins. В multi-agent у pins/notes есть owner/visibility
(`shared | participant:<id>`): private memory участника не входит в shared
summary/compaction и не видна другим участникам.

Workspace notes — отдельная сущность: живут в workspace/ProjectRef, не
приписываются автоматически к контексту; доступны агенту только через
workspace scope. Session pins/notes не привязаны к ветке и переживают
смену ветки.

Порядок сборки (рекомендуемый):

```text
system/role
→ compaction checkpoint (owner/mode/line_hash)
→ active DynSummary/range (только dynamic) → raw tail
→ attachments (explicit SummaryArtifact)
→ pins/notes block (shared + own private; не сжимается)
→ текущий prompt
```

Для multi-agent между checkpoint и tail добавляется shared-проекция и
private-проекция участника; они не смешиваются (ADR-0011).

Pins/notes идут после raw context, чтобы изменение памяти не ломало
префикс system/summary/tail; внутри блока — priority/order/created_at.
Не сортируем весь prompt по времени: summary/tail — отдельная проекция,
memory block — отдельный timeline. Необратимые session-объекты остаются
во всех ветках; branch-specific — только exchanges/turns/steps/summary/
compaction/private runs.

Cross-session transfer: только явный `attach`/`copy` с provenance (как
SummaryArtifact); автоматически pins/notes в другой чат не переходят.
Static не делает per-pair dyn, но допускает ручную компакцию всего
контекста по тем же b1/b2; pins/notes не покрываются компакцией.

### Актёры

| Актор | Права |
|---|---|
| **user** | менять название/настройки сессии, model profile, создавать ветки; не перезаписывать turn-ы |
| **agent** | читать сессию/контекст, append turn; не менять настройки и старые turn-ы |
| **agent tool** | редактировать другие архивы в пределах scope; в `archive.type.agent` только append dynamic turns/summaries в пределах owner/visibility |

Проверка — в `archive engine`/`storage`/типе, не в коде агента.

### Locks, identity и namespace

- **Runtime** владеет session lease/lock: один активный agent cycle /
  compaction / branch switch на сессию; `hellen-harness` не управляет
  сессиями, он получает цикл.
- **Agora** — центр namespace и мутаций: регистрирует types/namespaced
  kinds/axes, проверяет команды и rev/CAS, ведёт короткие mutation locks;
  storage не знает плагинов.
- **Storage** — финальный CAS/append-only/physical lock; возвращает
  `rev`/`CONFLICT`.
- Identity берётся из вызова:
  - `runtime → agora`: user principal (token клиента, scopes);
  - `hellen-harness → agora`: session/agent principal (session_id,
    role/agent, scopes);
  - `agent.tool → agora`: agent/tool principal (session_id, tool_id,
    scopes).
- Agora нормализует это в `CommandContext` и проверяет право; storage
  получает уже проверенный контекст и применяет CAS/append-only.

`archive.type` не является физическим хранилищем: один storage может
обслуживать notes, video, skills и agent одновременно.

### Namespace, архивы, локализация

- First-party использует `hellen.*`; third-party — свой ecosystem-префикс;
  коллизии fail closed.
- Agora резолвит три уровня: object model (type/kind), facets (axis),
  concrete object (id/title/filename) — и передаёт в axis/storage
  abstract-объекты.
- `Archive` — экземпляр-контейнер с `archive_id`, `primary_type_id` и
  `type_bindings`; может владеть объектами нескольких типов/манифестов.
  `ArchiveTypeConfig` хранится per `(archive_id, type_id)`; один type
  plugin может иметь несколько архивов с разными осями/шаблонами.
- Identity объекта — `(archive_id, kind, id)`; `id` уникален в архиве и не
  переиспользуется; kind принадлежит ровно одному типу.
- Cross-archive references/parent разрешены явно (`archive_scope` + ACL),
  по умолчанию query не смешивает архивы; скрытая цель даёт `unavailable`
  без утечки существования.
- Любой объект может быть родителем: `core.parent` — multi-DAG (multiple
  parents/корни разрешены, self/циклы запрещены); доменные
  `turn_parent`/`parent_session` остаются отдельными reference-осями.
- Reference-оси объявляют `ref_class: hard|soft` и `on_delete:
  restrict|cascade|set_null|retain`; удаление — tombstone для deletable
  kinds, входящие ссылки сохраняются как `target_deleted`, restore
  возвращает `resolved`.
- Каталог (`hellen.archive`/`archive_card`) живёт в резервном системном
  catalog archive, не внутри описываемого архива и не рекурсивен
  (ADR-0012/0013).
- Disabled type/plugin не удаляется; объекты остаются для миграции,
  запись/миграция блокируется, read-only доступ по политике.
- Локализация — display labels клиента/plugin; ID/kind/axis не
  локализуются; title и filename — отдельные поля, не identity.

### Kind invariants

Manifest объявляет mutation/scope/branch/compact/delete/operations/fields/
invariants, а reference-оси — `ref_class`/`archive_scope`/`on_delete`.
Declarative — база; type hook (pure, Agora) — для cross-object/custom.
Storage проверяет generic immutable/append-only/CAS/unique/reference/
tombstone; Agora — auth/ACL/visibility/manifest/hook/parent-DAG cycle check.
`context_policy` может переопределяться TypeConfig, security invariants —
нет. Миграция invariants — явная (kind/axis rename = новый id + миграция).

### TypeConfig и настраиваемые оси

`ArchiveTypeManifest` задаёт object kinds/relations/invariants/default axes.
`ArchiveTypeConfig` хранит пользовательскую конфигурацию осей/шаблонов/
views/projections для конкретного `(archive_id, type_id)`. Плагин
поставляет defaults и валидаторы, пользователь может добавлять/менять оси.
Для session-типа Session/Turn/инварианты фиксированы, дополнительные оси —
настраиваемые. Для video-типа object kinds Video/Collection/Person
фиксированы, а axes (title, duration, mood, series...) настраиваются.
Физический backend выбирает storage, не type plugin.

## 6. Агент и модели

```text
user → runtime → hellen-harness (capabilities + validation)
     → agora (user actor) → archive.type:agent → ModelProfile
```

- `hellen.model` плагин даёт поведение + `ModelDescriptor` + JSON Schema
  параметров; UI получает схему через runtime/hellen-harness.
- `ModelProfile` хранит provider/model, выбранные параметры, capability
  snapshot, `credential_ref`. **Секреты — в keychain, не в архиве.**
- `hellen-harness` читает профиль и пишет turn-ы; он не меняет профиль.
- `hellen-harness` не импортирует `archive.type.agent` как код-зависимость
  в обратную сторону: зависимость идёт `hellen-harness → archive.type` и
  `hellen-harness → agora`, а тип архива не знает про агент.
- Профиль хранится как объект `archive.type: agent`; session/role хранит
  ссылку на профиль (`ModelBinding`). Изменение профиля пользователем
  создаёт rev; старые turn-ы сохраняют model/version/usage в provenance.
- `params` — generic JSON Schema от `hellen.model`; стабильные оси
  (provider/model/context_window/max_output/reasoning/safety) остаются
  типизированными. UI форму строит `hellen-harness`; запись идёт через
  runtime→agora user actor.
- Если модель/тип недоступны — fail closed, не откатываться молча.

## 6a. Роль, профиль, модель и агентные tools

- **Role** — самоопределение: LAR как фундамент + persona/instructions;
  хранится в archive.type: agent, редактируется через UI.
- **Profile** — технические характеристики сессии, видимые агенту: tools,
  capabilities, context limit, architecture, workspace scope; без
  provider/model/credentials.
- **ModelBinding** — скрытый backend (provider/model/params/credential_ref);
  пользователь настраивает, агент видит только profile и role.
- LAR-параметры могут быть параметрами роли в архиве/UI; LAR-команды
  остаются операционными командами сессии; role задаёт defaults/разрешённые
  команды.
- Суб агенты, долгоживущие агенты и ревизоры реализуются через tools
  (`agent.spawn/start/send/wait/status/stop`, `review.request`), а не как
  special core; runtime держит session locks/lifecycle.
- Lead-агент распределяет проекты/задачи между субагентами; контексты
  изолированы, результаты возвращаются как tool result/SummaryArtifact.
- DSH 750k→160k и 15-минутный turn-limit — реальность текущего моста, не
  цель Hellen; целевая компакция — своя 70:15:15; runtime сам управляет
  циклом сессии/turn-timeout/interrupt; provider usage — для сверки.

## 7. Tools и workspace

- `hellen.tool(archive)` вызывает Agora API с actor/scopes; не storage.
- `hellen.tool(workspace)` работает с разрешёнными roots.
- `Workspace` — внешний каталог; в `archive.type:agent` хранится
  `ProjectRef`/метаданные, но не копия кода и не служебные `.lar/.dsh`.
- Внутренние заметки/память — объекты архива, не файлы workspace.

## 8. Runtime и клиенты

- Runtime находит handlers (`agora` — базовый, `hellen-harness` — если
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

## 9a. Tooling

`hellen-omicron` — шаблон структуры/этики кода и генератор/check проектов.
Он не входит в runtime, но остаётся в архитектурной карте как tooling-узел:
по нему проверяются структура модулей, контракты и правила кода.

## 10. Открытые вопросы

- `archive.type` ABI: schema/templates/views/projections/versioning
  (identity, container, parent DAG, reference classes, catalog — ADR-0012/0013).
- Generic `params` vs типизированные axes для ModelProfile.
- Audit изменяемых настроек: ревизии storage или отдельная audit-таблица.
- Границы blob/media storage.
- Remote auth/scopes/relay для ботов.
- DSH auto-compaction: порог/механизм (наблюдение 750k→160k).
- Точная сортировка memory block (priority vs created_at) и лимиты
  pins/notes.
- Формальная модель immutable session objects и их контекстного блока.
