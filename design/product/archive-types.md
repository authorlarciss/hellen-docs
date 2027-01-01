# Типы архива, storage и append-only

Каноническая схема — `design/ARCHITECTURE.md` и ADR-0013
(`archive container`/identity/references); каталог и переименование типа
сессии — ADR-0012.

**Сессии — такой же тип архива, как заметки, видео или навыки.**
Отдельного `agent.store` и отдельного `ledger` нет.

## archive.type plugin

Плагин типа архива описывает **набор объектов, осей, связей и правил**,
а не физическое хранилище:

- `archive.type: hellen.session` (канонический; legacy `hellen.agent`
  читается для существующих архивов — ADR-0012):
  - Session, Participant, Exchange, Turn, Step, InboxItem, ToolCall,
    Approval;
  - Pin, Summary (`manual|dyn|compaction`), CompactionCheckpoint;
  - ModelProfile, ProjectRef;
  - связи: session→participants/exchanges, exchange→turns/steps,
    parent/branch, pin→target, summary→covered turns; owner/visibility
    (`shared|participant:<id>`);
  - инварианты append-only и права акторов. Turn/Step неизменяемы; инъекция
    — `InboxItem` → `Step(kind=user_input)` в активном Turn'е; Turn имеет
    статус `complete|partial|interrupted|failed` и может не иметь финала;
    range DynSummary — целые Turn'ы, compaction — prefix по exchange
    (ADR-0011).
- `archive.type: skills`: Skill, Bonus, Tree, Requirement.
- `archive.type: notes`: Note, Collection, Template, Link.
- `archive.type: hellen.archive`: `archive_card` (first-party meta-тип
  каталога, живёт в резервном catalog archive — ADR-0012/0013).

Тип архива задаёт schema, templates, views, projections, import/export.
Он не выбирает физический backend; storage — core.

## Архив как экземпляр-контейнер (ADR-0013)

- `Archive`: `archive_id`, `primary_type_id` и `type_bindings`
  (`type_id → version`, `config_rev`, `enabled`), ACL, lifecycle.
- Один архив может содержать объекты **нескольких типов/манифестов**;
  kind принадлежит ровно одному типу, объект валидируется manifest'ом
  своего kind. `ArchiveTypeConfig` хранится per `(archive_id, type_id)`;
  security invariants manifest не переопределяются.
- Identity объекта — `(archive_id, kind, id)`; `id` уникален в архиве и не
  переиспользуется. Объект принадлежит ровно одному архиву; kind
  неизменяем в обычном update (rename = явная миграция).
- Тип версионируется целиком (`manifest.version`), конфиг — `config_rev`;
  disabled/uninstalled тип не удаляет объекты, блокирует запись/миграцию
  и оставляет read-only доступ по политике. `hellen.agent` → `hellen.session`
  только явной opt-in миграцией с backup/rollback и alias-map для старых
  ссылок.

## Parent DAG и ссылки (ADR-0013)

- Любой объект может быть родителем; `core.parent` — multi-реляция,
  образующая DAG: multiple parents и корни разрешены, self/циклы запрещены
  (включая кросс-архивные); доменные `turn_parent`/`parent_session` — это
  отдельные reference-оси, не `core.parent`.
- Reference-ось объявляет `ref_class` (`hard|soft`), `archive_scope`
  (`same|any|list`), `on_delete` (`restrict|cascade|set_null|retain`).
  Hard требует live target и совпадение kind; soft допускает
  `unresolved`/`target_deleted`; `retain` сохраняет tombstone-ссылку.
- Удаление — tombstone для deletable kinds, запрещено для
  immutable/append-only; входящие ссылки сохраняются как `target_deleted`;
  restore возвращает `resolved`; `restrict` блокирует удаление
  (`REFERENCE_IN_USE`), `set_null` допустим только для optional,
  `cascade` — явный план с проверкой DELETE_FORBID/ACL, `retain` оставляет
  ссылку.
- Query по умолчанию ограничен своим архивом; cross-archive query,
  parent/children traversal — только явный scope + ACL; hidden target не
  раскрывается (`unavailable`).
- Каталог карточек живёт в отдельном системном `hellen.archive` архиве,
  не внутри описываемого архива, уникален по `archive_id` и не рекурсивен.

## storage

`storage` — физическое хранилище:

- хранит объекты/фасеты и умеет читать/писать их; ключ включает
  `archive_id`;
- знает `axis` и `alphabet`;
- обеспечивает ревизии/CAS/lease;
- проверяет append-only constraints и generic reference-проверки
  (dangling/kind mismatch) по метаданным типа/схемы;
- не знает плагинов, LLM и ACL (ACL проверяет Agora/runtime).

`axis` занимается обработкой объектов (оси, фильтры, сортировки), а не
физической записью.

## Append-only без ledger

`ledger` удалён из целевой модели. Append-only — свойство типа/актора:

- `Turn` неизменяем;
- `agent` может только читать сессию и добавлять turn;
- `agent tool` может редактировать другие архивы в рамках scope, но в
  `archive.type.agent`/`hellen.session` только добавлять dynamic turn/
  summary;
- `user` может менять настройки/название/model profile, но не
  перезаписывать старые turn-ы;
- проверка — в archive engine/storage/типе, не в коде агента.

История turn-ов — сами turn-ы; история изменяемых объектов — ревизии.
Глобального replay/audit-журнала нет; если нужен аудит, он хранится как
ревизии объекта.

## Где runtime

- `hellen-axis` — обработка объектов.
- `storage` — физическая запись.
- `agora` — archive engine, каталог архивов, ACL/visibility, ссылки/parent
  DAG, команды.
- `runtime` — единый API; read-only задаётся scope.
- `hellen-harness` — runtime-обработчик, работает через typed API
  `archive.type` (`hellen.session`/legacy `hellen.agent`).


## Default UX: один архив на тип, несколько — advanced

Тип/плагин и архив — разные вещи:

- plugin/type описывает kinds/axes/relations;
- archive — library/container с ACL, config, backup/export/lifecycle;
- default UX: один архив на основной тип/plugin (media, notes, sessions);
- несколько архивов одного типа — advanced: отдельный ACL/tenant/проект,
  независимый backup/retention, отдельный config/schema;
- книги, авторы, локации, категории, теги — это оси/объекты внутри архива,
  а не отдельные архивы;
- cross-archive references остаются явными и не должны быть обычным
  механизмом организации контента.


## Сессии — объекты внутри session archive

`hellen.session` — archive.type plugin; `Session`, `Participant`, `Exchange`,
`Turn`, `Step`, `Pin`, `Note`, `Summary` и т.п. — объекты/связи внутри
одного архива типа `hellen.session`.

- один session archive (`legacy` по умолчанию) содержит **N сессий**;
- `archive_id` — контейнер/ACL/backup boundary, а не идентификатор сессии;
- Session identity = `(archive_id, kind, session_id)`;
- несколько session-архивов одного типа допустимы только для изоляции
  (проект/tenant/ACL/отдельный backup), не как «архив на сессию»;
- default UX: один session archive на runtime/пользователя, все сессии —
  объекты в нём.
