# ADR-0013: Архив как контейнер: identity, parent DAG, ссылки и каталог

**Статус:** принято
**Дата:** 2026-12-28
**Связано:** ADR-0012 (каталог архивов и `hellen.session`), ADR-0011
(сессия/участники/контекст), `design/ARCHITECTURE.md`,
`design/product/object-model.md`, `design/product/archive-types.md`,
`design/product/contract-details.md`, `hellen-agora`, `hellen-storage`.
Дополняет ADR-0012: карточка архива и `type_id`/`type_version` трактуются как
основная привязка типа, а архив может владеть объектами нескольких типов.

## Контекст

ADR-0012 ввёл каталог архивов (`hellen.archive`/`archive_card`) и
переименование канонического типа `hellen.agent` в `hellen.session`. Но
абстрактная модель архива как контейнера оставалась недоопределённой.

Фактическое состояние кода на 2026-12-28:

- `Entity` (`hellen-axis`) имеет `id`, `kind`, `facets`, `artifacts`,
  `provenance`, `rev`, `deleted_at`, но **не имеет `archive_id`**; `kind` —
  канонический `<type>.<kind>`, identity объекта — `id` в пределах одного
  `StorageEngine`.
- `ArchiveTypeManifest` (`hellen-agora/alpha/public/archive.py`) задаёт
  `namespace`, `type_id`, `version`, `object_kinds`, `axes`,
  `kind_policies`; `ArchiveEngine` валидирует kind/axes по одному registry
  и одной общей `StorageSchema`, требует scopes `archive.read/write/append/
  delete`; несколько типов в одном engine технически смешиваются в одном
  storage, но notion «архив как экземпляр-контейнер» отсутствует.
- Ссылки — `ReferenceValue(target: EntityId)` в facet; ось может объявлять
  `target: Kind`; storage при `REFERENCE_CHECK` проверяет
  `DANGLING_REFERENCE` и `REFERENCE_KIND_MISMATCH` только по объектам
  **того же** storage; обратный индекс `references_to`; удаление — tombstone
  через `put`, `KindPolicy(delete=tombstone|forbid)`, входящие ссылки при
  удалении не проверяются, код `REFERENCE_IN_USE` объявлен, но не
  используется; классов hard/soft и `on_delete` нет; кросс-архивных ссылок
  и query-scope нет.
- Каталог карточек (`hellen.archive`/`archive_card`) и `hellen.session`
  описаны ADR-0012 как цель, но ещё не реализованы.

Нужна единая модель, которая:
1. позволяет архиву владеть объектами разных типов/манифестов;
2. разрешает любому объекту быть родителем других объектов;
3. различает intra-archive и inter-archive ссылки;
4. не ломает существующие `hellen.agent`/будущий `hellen.session` и их
   ссылки;
5. закрывает identity, parent/child, reference classes, tombstones,
   query scope, ACL, import/export/relocation, disable/versioning,
   миграцию, edge cases и рекурсию каталога.

## Решение

### 1. Уровни: типы, экземпляры, контейнер

- **`Archive`** — экземпляр-контейнер с `archive_id` (стабильный opaque id,
  никогда не переиспользуется), владелец объектов, конфигурации/привязок
  типов, ACL и lifecycle (`active|archived|deleted`).
- **`ArchiveTypeManifest`** — глобальное определение типа (namespace,
  `type_id`, `version`, kinds, axes, relations, kind policies, import/export
  hooks). Тип не является архивом и не владеет данными.
- **`ArchiveTypeConfig`** — экземпляр конфигурации на пару
  `(archive_id, type_id)`: пользовательские оси/шаблоны/views/projections,
  `config_rev`. Defaults и валидаторы — из manifest; security invariants
  из manifest не переопределяются.
- **Архив может содержать объекты нескольких типов.** У архива есть
  `primary_type_id` (основной тип для UI/иконки/карточки, совместим с
  полем `type_id` ADR-0012) и `type_bindings`: набор
  `{type_id → compatible_version, config_rev, enabled}`. Новый объект
  может быть создан только с kind типа, который присутствует в
  `type_bindings` и не disabled. Объект хранит только канонический `kind`;
  его manifest определяется по kind. Один kind принадлежит ровно одному
  типу; локальные имена kinds/axes не пересекаются между типами.
- **Тип vs экземпляр vs объект:** `type` — код/манифест, `archive` —
  экземпляр-контейнер, `archive.type.config` — конфигурация экземпляра,
  `Entity/Object` — конкретный объект с `kind` и facet-значениями.
- Один type plugin может обслуживать много архивов; один архив может
  содержать объекты нескольких types, если их kinds/axes совместимы с
  `type_bindings` и включены.

### 2. Identity и namespacing

- **Канонический `ObjectRef` = `(archive_id, kind_id, object_id)`.**
  Сериализуемый DTO; для отображения/API может иметь URI-форму вида
  `hellen://archive/<archive_id>/<kind_id>/<object_id>` (точный URI —
  открытый вопрос, identity задаёт тройка).
- `object_id` — непрозрачный стабильный id; уникален в пределах архива
  (ограничение `(archive_id, object_id)`), поэтому same-archive ссылка по
  одному id неоднозначна; полная identity-тройка включает `kind` и
  проверяется при resolve/валидации. Одинаковые raw `id` в разных архивах
  допустимы. После purge id не переиспользуется (tombstone/sequence).
- `kind_id` канонический `<namespace>.<type_id>.<kind>` (например
  `hellen.session.turn`; legacy — `hellen.agent.turn`). `archive_id`,
  `kind`, `object_id` — immutable в обычном update; смена kind возможна
  только явной миграцией.
- Перенос объекта в другой архив меняет identity (другой `archive_id`) —
  это не обычный update, а copy+delete или явная rekey-миграция с
  переписыванием ссылок/родителей (см. §8).
- **Совместимость с текущим кодом:** Entity получает `archive_id`
  (аддитивно; для одиночного legacy-storage назначается один дефолтный
  `archive_id`). Legacy `ReferenceValue(target=EntityId)` трактуется как
  same-archive ссылка на `(archive_id, id)` с проверкой `kind` по `target`
  оси; add-on `ObjectRef`/`archive_id` используется для inter-archive
  ссылок. `hellen.agent.*` kinds/axes/id не переименовываются молча;
  `hellen.session.*` — новый канонический тип (ADR-0012).
- Зарезервированные core-оси (`core.parent` и служебные) не входят в
  namespace типа; тип не может их объявлять/переопределять.

### 3. Parent/child: DAG

- Для любого объекта доступна **core-реляция `core.parent`** (multi,
  reference, target — любой kind). Любой объект может быть родителем
  другого; ядро не привилегирует Session/Turn/Note как типы-родители.
- **Parent-граф — DAG, не строгое дерево:**
  - объект может иметь 0..N родителей (multi-parent) и быть корнем;
  - self-parent и циклы (включая транзитивные и кросс-архивные) запрещены
    и проверяются атомарно при create/update/import;
  - если цикл/достижимость нельзя проверить (архив недоступен/disabled),
    hard-parent запись fail-closed; для import допускается только явный
    `unresolved`-режим, но циклы в загружаемой пачке отвергаются всегда.
- `children` — производный reverse-index запрос; parent-связь хранится в
  ребёнке, обратный индекс строится storage/Agora.
- **Не путать с доменными связями.** `turn_parent`, `exchange_parent`,
  `parent_session` в `hellen.agent`/`hellen.session` остаются обычными
  reference-осями своего типа и сохраняют семантику branch/continuation;
  они не конвертируются автоматически в `core.parent` и наоборот.
  Существующие объекты без `core.parent` — корни.
- **Cross-archive parent** разрешён только явно: `archive_scope` связи
  допускает `any|list`, обе стороны (архив ребёнка и архив родителя)
  разрешают внешние связи, ACL даёт чтение родителя. По умолчанию parent
  same-archive; parent считается **hard**-ссылкой с `on_delete=restrict`
  по умолчанию.
- Тип может объявлять ограничения ребёнка (`min_parents`, required parent,
  максимум родителей), но не запрещает объекту быть родителем глобально;
  удаление/disabled/ACL родителя влияет на видимость ребёнка.

### 4. Reference classes, integrity и tombstones

Каждая reference-ось/реляция объявляет (defaults сохраняют текущее
поведение):

```text
ref_class:    hard | soft          # default hard для ReferenceValue
archive_scope: same | any | list   # default same
target:       kind | union kinds | any
multi:        bool
required:     bool
self_ref:     forbid | allow       # default forbid для core.parent; для
                                   # прочих осей по умолчанию forbid
on_delete:    restrict | cascade | set_null | retain
```

Defaults: typed `ReferenceValue` — `hard`, `archive_scope=same`,
`on_delete=restrict`; soft/импортные ссылки — `soft`, `retain`.
Текущая проверка dangling/kind mismatch в storage становится частным
случаем hard + same-archive (additive, без ломки).

**Классы:**

- **hard** — target обязан существовать и быть live, kind совпадает; запись
  с dangling target отвергается (`DANGLING_REFERENCE`/`REFERENCE_KIND_MISMATCH`);
  bulk/import может разрешить ссылки на объекты той же пачки атомарно.
  Кросс-архивный hard требует проверки target archive/ACL/lock.
- **soft** — ссылка рекомендательная/внешняя: target может отсутствовать,
  быть удалённым или во внешнем архиве; запись разрешена, состояние
  `unresolved`/`target_deleted` сохраняется; чтение возвращает маркер, а не
  ошибку. Soft не блокирует удаление target.

**Состояния ссылки/объекта:**

| Состояние | Значение |
|---|---|
| `resolved` | target существует, live, kind совпадает, доступен |
| `target_deleted` | target в tombstone; ссылка сохранена, restore вернёт `resolved` |
| `dangling` | target отсутствует (hard — ошибка записи; soft — допустимый маркер) |
| `unresolved` | soft/import pending: ссылка ещё не разрешена |
| `unavailable` | target скрыт ACL или архив offline/disabled; без утечки деталей |
| `orphan` | объект без живого родителя (допустимо, если kind не требует parent) |

**Tombstones и целостность:**

- Удаление deletable-объекта = установка `deleted_at` (tombstone), не
  физическое удаление; `DeleteMode.FORBID` (immutable/append-only) запрещает
  tombstone. Tombstone сохраняет identity и ссылки для restore/аудита.
- Входящие ссылки при удалении target **не удаляются каскадно по умолчанию**:
  они остаются и читаются как `target_deleted`; restore возвращает
  `resolved`. Tombstone-источник не учитывается при `restrict`-проверке
  удаления target, но его ссылки остаются в обратном индексе для restore
  (видимость решается на чтении).
- Hard-delete/purge возможен только явной GC-операцией после retention и
  только при отсутствии активных hard-ссылок с `restrict`/`required`;
  после purge ссылки не «воскресают» — остаются `dangling`/`target_deleted`
  по политике.
- **`on_delete` для target:**
  - `restrict` (default для hard/parent) — при наличии активных входящих
    ссылок удаление отклоняется `REFERENCE_IN_USE` со списком источников;
    атомарно, без частичного удаления;
  - `set_null` — удалить/очистить необязательные ссылки (для multi —
    удалить ребро), объекты-дети остаются и становятся orphan; для
    `required`/`min_parents`-ссылок `set_null` запрещён → `restrict`;
  - `cascade` — удалить объекты, ссылающиеся на target (включая детей
    parent-DAG) детерминированным обходом с visited-set; если хотя бы один
    потомок `DELETE_FORBID` или нет ACL/кросс-архивного права — весь план
    отклоняется; кросс-архивный/большой cascade — возобновляемый job с
    checkpoint;
  - `retain` — оставить ссылку с `target_deleted` (исторические/soft-связи).
- **Self/cycles:** `core.parent` — всегда DAG (self/cycle запрещены);
  обычные reference-оси могут допускать циклы, если тип явно разрешил
  `self_ref/cycles`; cascade-обход обязан быть cycle-safe (visited-set) и
  лимитированным по глубине/числу объектов.
- **Multiple parents:** разрешены в DAG; удаление одного родителя не
  удаляет объект, пока есть другой живой родитель (если `on_delete` не
  cascade); orphan-объекты допустимы, если kind не требует parent.

### 5. Query scope и кросс-архивные запросы

- **Default scope — один архив** (`archive_id` из контекста запроса).
  Query без явного scope не смешивает архивы и не видит чужие объекты;
  это сохраняет текущее правило «по умолчанию query не смешивает архивы».
- `QueryScope`: `archive(id)` (default), `archives([ids])`,
  `visible` (все доступные вызывающему архивы), `cross_archive`
  (явный opt-in); `include_deleted` — отдельный флаг (default false).
- Storage/Agora добавляют обязательный фильтр `archive_id`;
  кросс-архивный запрос выполняется по каждому архиву и детерминированно
  сливается (порядок по `(archive_id, kind, id)` или явной сортировке),
  с ACL-фильтрацией до пагинации; результат содержит `ObjectRef`, а не
  голый id. Неявных join/merge контекстов нет.
- **Parent/children traversal:** `parents(ref)` и
  `children(ref, depth, scope, include_deleted)`; глубина ограничена
  (default 1, hard cap), кросс-архивный обход только явный и с ACL на
  каждом узле; циклы исключены для parent-DAG, для произвольных ссылок —
  visited-set.
- **Резолв ссылок:** по умолчанию lazy (id + kind + состояние); явный
  `resolve=true` возвращает target-объект или `unavailable`/`dangling`/
  `target_deleted`; для неавторизованного target не раскрывается разница
  между «нет» и «скрыт» (без existence-leak).
- Каталог (`hellen.archive`) — отдельный системный scope; запросы
  карточек не смешиваются с объектами архивов; `object_count`/
  `storage_bytes` — derived-кэш, не source of truth.

### 6. ACL и видимость

- **Archive ACL** — основной слой прав: principal (user/agent/tool),
  scopes `archive.read/write/append/delete/export/admin`, а также
  типизированные ограничения по `(type_id, kind)` и отдельным операциям
  (parent/ref/cascade). Runtime передаёт identity, Agora проверяет ACL и
  type invariants, storage применяет CAS/append-only/immutable и не знает
  ACL.
- **Object visibility** — отдельный от ACL слой:
  - generic-объекты: `visibility: archive|shared|private` (default
    `archive` — видимость для читателей архива);
  - `hellen.agent`/`hellen.session` сохраняют доменную owner/visibility
    (`shared|participant:<id>`), она комбинируется с archive ACL, не
    заменяя его;
  - owner/provenance — происхождение, а не право (axislar-review).
- **Кросс-архивные ссылки/parent:** для создания hard-ссылки/ребра нужен
  read target-архива и разрешение target-объекта (`shared`/явный grant);
  для чтения ссылки — read target; иначе `unavailable` без деталей.
  Children-обход скрывает недоступных детей (или отдаёт redacted-count,
  если политика разрешает агрегат).
- **Каталог:** карточка видна по ACL архива; deleted/archived — владельцу/
  admin; статистика не раскрывает недоступные архивы. Третий-party
  плагины не могут создавать/менять чужие карточки; lifecycle каталога —
  Agora.
- **Акторы:** агент/инструмент не могут повысить права/видимость; импорт/
  экспорт/миграция выполняются с ACL вызывающего; security invariants
  типа не переопределяются TypeConfig.

### 7. Типы/плагины: disable, versioning, миграция

- **Namespace/ids:** kind/axis/type ids стабильны и не переиспользуются;
  rename = новый type id + явная миграция (ADR-0012 `hellen.agent` →
  `hellen.session`). Коллизия kind/axis/type между плагинами — fail closed.
- **Версия:** версионируется весь manifest (`version`) и `ArchiveTypeConfig`
  (`config_rev`), не отдельная ось/ссылка. Additive-изменения осей/
  vocabulary допускаются без переписывания объектов (как в текущем
  `sync_manifests`); несовместимое изменение kind policy/cardinality/
  target/security invariant требует новой версии/явной миграции; downgrade
  без совместимого manifest запрещён.
- **Disable/uninstall плагина или типа:**
  - объекты не удаляются и остаются в архиве;
  - запись/append/миграция kinds этого типа блокируется (`type_disabled`);
  - чтение — по политике: raw read-only для owner/admin или явный отказ;
    type hooks/UI/новые проекции недоступны;
  - если архив содержит другие enabled-типы, они продолжают работать;
    архив с недоступным основным типом помечается `read-only/limited` и
    не даёт молча писать;
  - re-enable с совместимой версией возвращает доступ; несовместимая
    версия требует миграции.
- **`hellen.agent` и `hellen.session`:**
  - `hellen.agent` — legacy manifest и legacy-архивы с `hellen.agent.*`;
    ничего не переименовывается молча; `legacy=true` в descriptor/карточке;
  - `hellen.session` — новый канонический тип для новых архивов; тот же
    набор kinds/семантики;
  - миграция opt-in, с backup/dry-run/rollback: переписывает kind/axis IDs,
    **kind-часть всех входящих/исходящих ссылок и parent-рёбер**, обновляет
    `type_bindings`/`primary_type_id`/карточку, сохраняя `archive_id`,
    object_id и значения фасетов; кросс-архивные ссылки мигрируются
    согласованным планом или разрешаются compatibility-alias резолвером;
  - на время/после миграции Agora держит alias-map
    `hellen.agent.* → hellen.session.*` для чтения старых ссылок; после
    завершения миграции alias остаётся для импортированных/внешних
    legacy-ссылок, пока они не разрешены;
  - оба типа могут сосуществовать в разных архивах; смешивание legacy и
    new kinds в одном архиве — только как явное состояние миграции с
    alias, не как обычная конфигурация.

### 8. Import/export/relocation

- **Archive bundle** (портируемый формат): описание архива (metadata/
  card snapshot — не authoritative), `type_bindings`/версии/config,
  объекты с `ObjectRef`, facets, artifacts (по content hash), provenance,
  parent-рёбра, внутри- и меж-архивные ссылки, опционально tombstones;
  ACL не переносится автоматически (только по явному решению/политике).
  Экспорт фильтруется ACL экспортирующего; недоступные цели остаются
  внешними `ObjectRef` или `unresolved`, не превращаются молча в dangling.
- **Import modes:**
  - *new archive_id (copy/clone)*: `archive_id` новый; object_id
    сохраняются, если нет коллизий, иначе remap по таблице; все intra
    ссылки и parent-рёбра переписываются; inter-ссылки разрешаются по
    `archive_id`/ObjectRef или помечаются `unresolved` только в явном
    режиме `allow_unresolved`;
  - *restore/import в существующий archive_id*: CAS/revision-конфликты
    fail closed (без молчаливой перезаписи), идемпотентность по
    `(archive_id, bundle_hash)`; parent DAG проверяется на циклы;
  - *merge* — только явная политика (по id/kind, с конфликтами); по
    умолчанию запрещён.
- **Проверки импорта:** дубликаты `(archive_id, object_id)`, отсутствующие/
  disabled типы и несовместимые версии (fail closed, либо явный
  `pending/read-only` режим), hard-ссылки на отсутствующие цели (только
  same-batch или `unresolved`-режим), циклы parent (всегда reject),
  битые/отсутствующие blobs (fail closed/явный marker), несоответствие
  kind/axis manifest.
- **Relocation** (перенос архива между storage root/машиной): `archive_id`,
  object_id, kind и ссылки не меняются; меняется только физический
  locator/размещение; каталог обновляет locator; кросс-архивные ссылки
  остаются валидными по ObjectRef; offline/unavailable архив даёт
  `unavailable` при резолве, не `dangling`. Relocation не является
  copy/import и не требует remap id.
- **Каталог при import/export:** authoritative карточка всегда остаётся в
  catalog archive; bundle-card — только метаданные; после импорта/restore
  карточка регистрируется/обновляется через lifecycle Agora (уникальность
  `archive_id`). Копия каталога не создаёт рекурсивных карточек.

### 9. Каталог архивов и рекурсия

- `hellen.archive` — first-party meta-тип; `archive_card` — объект в
  **резервном системном catalog archive**, не внутри описываемого архива.
  Карточка ссылается на архив через `archive_id` (уникальный reference),
  хранит metadata/`primary_type_id`/`type_bindings`/`type_version`/
  `config_rev`/status/derived stats (ADR-0012).
- Каталог **не рекурсивен**: catalog archive — системный контейнер,
  исключённый из обычного списка пользовательских архивов (или имеет
  единственную системную карточку `system=true`, скрытую из normal
  listing); карточка ссылается на объект-архив по `archive_id`, а не
  является его родителем/ребёнком; cards не образуют дерево.
- Если объекты `hellen.archive`/`archive_card` встречаются внутри
  обычного архива (импорт/данные), они являются обычными объектами и не
  управляют каталогом; authoritative lifecycle — только у Agora.
- Удаление/очистка архива не удаляет карточку (она меняет status);
  удаление карточки каталога — только административный lifecycle Agora;
  `archive_id` карточки уникален; stats derived, eventual consistency.
- Каталог может содержать объекты других типов? По умолчанию catalog
  archive допускает только `hellen.archive` (system first-party),
  third-party типы туда не подключаются; расширение — отдельное решение.

### 10. Edge cases (обязательные правила)

| Edge case | Правило |
|---|---|
| Одинаковый id в разных архивах | Разрешён; identity — тройка `(archive_id, kind, id)`, id уникален в архиве |
| Одинаковый id в одном архиве с разным kind | Запрещён: `(archive_id, object_id)` уникален; kind входит в canonical ref |
| Self-parent / цикл parent | Запрещён всегда (включая кросс-архив), проверка атомарна; import с циклом reject |
| Несколько родителей | Разрешены (DAG); orphan допустим, если kind не требует parent |
| Кросс-архивный parent/ref | Только явный `archive_scope:any/list` + ACL + разрешение обеих сторон; иначе `permission_denied`/`unavailable` |
| Удаление target с hard-ссылками | Default `restrict` → `REFERENCE_IN_USE`, без частичного удаления; `set_null` только для optional; cascade — план с проверкой DELETE_FORBID/ACL |
| Tombstone + restore | Ссылки сохраняются как `target_deleted`; restore возвращает `resolved`; purge только GC после retention и без restrict-hard ссылок |
| Deleted source | Не блокирует restrict-удаление target и не виден в query по умолчанию; ссылки retained для restore |
| Удаление архива с входящими cross-ref | Soft-delete архив → ссылки `unavailable`/`target_deleted`; hard purge блокируется active hard refs или требует явного cascade/detach плана; карточка status=deleted/archived |
| Каталог: self-card/рекурсия | Catalog archive системный и не входит в обычный listing; card ссылается на archive_id, не вложена в архив; authoritative только catalog archive |
| Type/plugin disabled/missing | Объекты сохранены; запись/миграция fail closed; read-only raw по политике; другие типы архива продолжают работать |
| Миграция `hellen.agent`→`hellen.session` | Backup/dry-run/rollback; id/архив сохраняются; kind/axis/refs/parents/card обновляются согласованно; alias-map для legacy ссылок |
| Импорт с dangling/cycles/duplicates | Hard dangling/cycles/duplicates — reject; soft/`unresolved` — только явный режим; missing type/version — fail closed или явный read-only pending |
| Relocation | archive_id/id/kind/ref не меняются; меняется locator; offline → `unavailable` |
| Конкурентная запись ref vs delete | Проверка и запись через CAS/lease/snapshot; при гонке — `CONFLICT`/`REFERENCE_IN_USE`, повторить после re-read |
| Смена kind/перенос объекта в другой архив | Не обычный update; только явная миграция/copy+delete с переписыванием ObjectRef и проверкой DAG |

### 11. Инварианты

1. Каждый объект принадлежит ровно одному архиву (`archive_id`) и имеет
   каноническую identity `(archive_id, kind, object_id)`; `archive_id`,
   `kind`, `object_id` неизменяемы в обычном update; id не переиспользуется.
2. Архив — контейнер нескольких типов/манифестов; kind принадлежит ровно
   одному типу, тип валидирует свои оси/политики; конфиг — per
   `(archive_id, type_id)`; security invariants не переопределяются.
3. Parent-граф — DAG: любой объект может быть родителем, multi-parent и
   корни разрешены, self/циклы запрещены; `core.parent` отделён от
   доменных `turn_parent`/`parent_session`.
4. Hard-ссылка требует live target совпадающего kind (или same-batch);
   soft допускает `unresolved`/`target_deleted`; состояние ссылки всегда
   наблюдаемо и не маскируется.
5. Удаление — tombstone для deletable kinds и запрещено для
   immutable/append-only; входящие ссылки сохраняются; restore
   восстанавливает разрешение; purge только явный GC.
6. `on_delete` (`restrict` default, `cascade`, `set_null`, `retain`)
   выполняется атомарно/возобновляемо, уважает DELETE_FORBID, ACL и
   parent-DAG; `set_null` запрещён для required-ссылок.
7. Query по умолчанию ограничен архивом; кросс-архивный query/parent
   traversal — только явный scope + ACL; результат несёт ObjectRef; скрытые
   target не раскрываются.
8. Каталог — системный `hellen.archive` в резервном catalog archive;
   карточка вне описываемого архива, уникальна по `archive_id`, не
   рекурсивна; lifecycle карточек — Agora; stats derived.
9. Disable/uninstall типа сохраняет объекты и блокирует запись/миграцию;
   версия типа/config явная; kind/axis rename — только явная миграция с
   backup/rollback и alias-совместимостью для legacy refs.
10. Import/export/relocation сохраняют identity и ссылки либо применяют
    явную таблицу remap/unresolved; молчаливая перезапись, потеря ссылок и
    циклы запрещены.
11. ACL проверяется Agora/runtime до storage; owner/provenance не является
    правом; кросс-архивные операции требуют прав на обе стороны.

### 12. План поэтапной реализации

**Этап 0 — контракт/документы (этот ADR).** Зафиксировать DTO-дельта-
контракт: `archive_id`, `ObjectRef`, `core.parent`, `ref_class`,
`archive_scope`, `on_delete`, `visibility`, `ArchiveDescriptor`/
`type_bindings`, `archive_card` (с расширением ADR-0012); инварианты и
тестовые матрицы. Код не менять.

**Этап 1 — storage/Agora identity partition (совместимо).** Добавить
`archive_id` в Entity/ключам storage и обязательный archive-фильтр
query; дефолтный legacy archive для существующих данных; `ObjectRef`
аддитивно к `ReferenceValue`; reference validation остаётся same-archive
hard по умолчанию; существующие `hellen.agent` тесты и семантика не
меняются. Критерий: все текущие сценарии и reopen работают, новый id
архива не ломает ссылки.

**Этап 2 — каталог и multi-type container (ADR-0012).** Реализовать
`hellen.archive`/`archive_card` в резервном catalog archive, lifecycle
hooks Agora, `/api/v1/archives`, `type_bindings`/`primary_type_id`,
per-archive TypeConfig/schema; `hellen.session` как новый тип, legacy
`hellen.agent` read-path; каталог не рекурсивен. Критерий: архив с
несколькими типами, карточка переживает delete/restore, старые архивы
читаются.

**Этап 3 — reference hardening.** Ввести `ref_class` hard/soft,
`archive_scope`, `on_delete` (restrict/cascade/set_null/retain),
incoming-ref проверки (`REFERENCE_IN_USE`), tombstone/restore/purge,
обратный индекс с tombstone-видимостью; default hard/same/restrict
сохраняет поведение. Критерий: матрица delete/restore/soft/hard,
bulk/import unresolved, отсутствие частичных удалений.

**Этап 4 — parent DAG и кросс-архивные ссылки.** `core.parent`/children,
цикл-детект (включая кросс-архив), ACL/visibility, кросс-архивные
query/parent traversal/pagination, `unavailable` без existence-leak;
критерий: multi-parent DAG, cross-archive parent/ref, orphan, ACL-тесты,
циклы reject, query scope.

**Этап 5 — import/export/relocation и миграция `hellen.agent`→
`hellen.session`.** Bundles, remap/new archive_id, restore/CAS,
unresolved refs, relocation без смены id, opt-in migration tool с
backup/dry-run/rollback и alias-map, type disable/versioning, каталог при
import/export. Критерий: round-trip bundle, collision/cycle/dangling tests,
миграция с cross-refs и rollback, legacy refs резолвятся.

**Этап 6 — hardening/cleanup.** Возобновляемые cascade/purge jobs с
checkpoint, GC/retention, индексы и производительность кросс-архивных
запросов, конкурентные CAS/lease-тесты, UI-каталог/дерево/ссылки,
депрекация legacy-типа после миграций. Критерий: нагрузочные/краевые
тесты, отсутствие silent loss/dangling.

## Открытые вопросы

1. Точная URI-сериализация `ObjectRef` (`hellen://archive/...`) и
   совместимость со старым `hellen://axis/entity/<id>` (identity-тройка
   уже зафиксирована).
2. Гранулярность generic object visibility (`archive|shared|private`)
   против доменной `shared|participant:<id>` в `hellen.session`; нужен ли
   единый глоссарий видимости в API/UI.
3. Формат/хранение alias-map при миграции `hellen.agent`→`hellen.session`
   (в Agora registry, в storage, или оба) и политика его очистки.
4. Триггер/пределы автоматического `cascade` (особенно кросс-архивного)
   и поведение при недоступном архиве-цели.
5. Нужен ли объектам `type_bindings` per-object provenance версии типа
   (кроме archive-level) для аудита после upgrade/disаble.
6. Политика кэша derived-статистики каталога и способы её инвалидации
   при кросс-архивных операциях.

## Проверка

- Текущие контракты/код (read-only):
  `hellen-agora/alpha/public/archive.py` (`ArchiveTypeManifest`,
  `canonical_type/kind/axis`), `hellen-agora/beta/public/archive_engine.py`
  (`ArchiveEngine`, scope checks, `sync_manifests`),
  `hellen-axis/alpha/public/entities.py` (`Entity`),
  `hellen-axis/alpha/public/policy.py` (`KindPolicy`),
  `hellen-axis/alpha/public/errors.py` (`ErrorCode`),
  `hellen-axis/beta/public/validation.py` (`validate_entity`,
  `validate_mutation`), `hellen-storage/delta/public/memory.py`
  (`references_to`, artifact refs, tombstones).
- Документы: ADR-0012, `design/ARCHITECTURE.md`,
  `design/product/object-model.md`, `archive-types.md`,
  `contract-details.md`, `axislar-review.md`.
- Будущие тесты этапов: archive partition identity; multi-type container и
  card lifecycle; hard/soft refs + delete policies + restore; parent DAG
  с multiple parents/cycles/cross-archive; ACL/visibility cross-archive;
  import/export/relocation + unresolved; `hellen.agent`→`hellen.session`
  migration rollback/alias; catalog uniqueness/non-recursion.
