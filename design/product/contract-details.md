# Контракты: namespace, архивы, invariants, date, reference, indexing

Статус: решения зафиксированы; это основа `ArchiveTypeManifest`/
`ArchiveTypeConfig`.

## 1. Namespace и три уровня

### Уровни

1. **Object model** — `type_id`, `kind_id`, manifest, schema.
2. **Facets** — `axis_id`, `AxisDefinition`, значение.
3. **Concrete object** — `object_id`, `title`, `filename`, значения facets.

Agora резолвит все три уровня в canonical ID и передаёт в axis/storage уже
абстрактный объект. Axis/storage не знают plugin-local имён и локализации.

### Namespace

- `hellen.*` — first-party plugins (разрешено).
- Third-party обязан иметь свой ecosystem-префикс: `acme.notes`,
  `com.acme.notes` (формат выбрать до реализации).
- Type: `<ecosystem>.<type>`; kind: `<type>.<kind>`; axis:
  `<type>.<axis>` (или `hellen.<core-axis>`).
- Object id глобальный; kind+id канонический.
- Плагин не может регистрировать kind/axis вне своего namespace.
- Коллизия type/kind/axis → fail closed, `NAMESPACE_CONFLICT`; no last-wins.
- Alias/display name — только UI/config, не ID.
- Переиспользовать старый type/kind id нельзя; переименование = новый id +
  миграция.
- Disabled type/plugin не удаляется; объекты остаются для миграции;
  запись/чтение по политике disabled; можно включить обратно.
- `type_id` стабилен; версия — schema/plugin целиком (`manifest.version`),
  не отдельного kind/axis.

### Локализация и title/filename

- ID, kind, axis, object id — не локализуются.
- `title` — display name объекта; `filename` — имя для экспорта/файла,
  отдельно от id/title; не identity.
- Локализованные display labels (type/kind/axis/UI) — в plugin i18n
  (ru/en сразу, остальные позже); fallback на default locale.
- Значения facet — данные, не UI-локализация; locale-специфичные значения
  можно хранить отдельными осями/текстом, но это не автоматический перевод.
- Клиент получает локализованные labels от runtime; axis/storage получают
  canonical IDs.

### Архивы как экземпляры (уточнено ADR-0012/0013)

- `Archive` instance: `archive_id`, `primary_type_id`, `type_bindings`
  (`type_id → version`, `config_rev`, `enabled`), ACL/lifecycle.
- Архив — контейнер: может владеть объектами **нескольких типов/**
  манифестов; kind принадлежит ровно одному типу; объект валидируется
  manifest'ом своего kind.
- Identity объекта — `(archive_id, kind, id)`; `id` уникален в архиве и не
  переиспользуется. `ArchiveTypeConfig` — per `(archive_id, type_id)`;
  UI редактирует её без влияния на другие архивы и plugin defaults.
- Один type plugin → много архивов с разными config/осями/шаблонами.
- Разные object kinds (character/city/animal/chapter) — kinds внутри
  одного конфига; шаблон — projection объекта в заметку, не отдельный kind.
- Отдельные films/edits: два архива одного plugin с разными config или
  разные type plugins; plugin code не копируется.
- Каталог (`hellen.archive`/`archive_card`) живёт в резервном системном
  catalog archive и ссылается на архив по `archive_id`; не вложен в
  описываемый архив и не рекурсивен.
- Cross-archive references/parent разрешены явно; у reference есть
  `ref_class: hard|soft` и `archive_scope: same|any|list`; поиск/пикер
  может искать по всем доступным архивам; по умолчанию query/контекст не
  смешиваются. ACL проверяется на обе стороны; скрытая цель даёт
  `unavailable` без утечки существования.
- Parent/child — core-реляция `core.parent` (multi) как DAG: multiple
  parents/корни разрешены, self/циклы запрещены; доменные `turn_parent`/
  `parent_session` остаются обычными reference-осями.

## 2. Kind invariants

Manifest объявляет kind:

```text
kind:
  id
  mutation: mutable | append_only | immutable
  scope: global | session | workspace | branch
  branch: dependent | independent
  compact: bool
  delete: forbid | tombstone
  operations:
    create/update/append/delete: [actors]
  fields:
    immutable/required/unique/user_only/system_only
  invariants: [declarative]
  context_policy: always | state | summary | never
```

- Declarative invariants — основа.
- Hybrid: type plugin может дать `validate` hook для cross-object/custom
  правил.
- Hook вызывается **Agora** до storage: pure, без I/O, timeout, возвращает
  ошибки; не может отменить auth/immutable.
- Storage проверяет generic-инварианты: `immutable`, `append_only`,
  `tombstone`, `required`, `unique`, `reference`, `CAS`.
- Cross-object invariants — Agora/type; storage не знает домена.
- `context_policy` можно переопределять на уровне archive instance
  (TypeConfig), defaults — manifest; security invariants не переопределяются.
- Миграция invariants — явная, через версию type plugin/config; no silent.
- `unique` — storage capability + index; если backend не умеет — fail closed
  или Agora pre-check + explicit unsupported (решить по capability).

## 3. Date

- `date` — UTC instant **с временем**: int64 milliseconds since epoch.
- API/JSON: ISO-8601 Z при представлении; storage int.
- Timezone не хранится; отображение/локаль — клиент.
- `date_only` отдельно не вводим сейчас (если понадобится — отдельный kind
  `YYYY-MM-DD`).
- Операторы range/eq; сортировка по UTC; `created_at`/`at` — UTC ms.
- Точность ms; µs — отдельная версия/поле позже.

## 4. Reference (уточнено ADR-0013)

- `target` — canonical kind, union разрешённого списка kinds или `any`
  (для core-реляций вроде `core.parent`).
- Значение — `ObjectRef(archive_id, kind, id)`; legacy
  `ReferenceValue(ObjectId)` — same-archive shorthand с проверкой kind по
  `target` оси. multi; cross-archive только через
  `archive_scope: same|any|list`.
- `ref_class: hard|soft`; для каждой оси/реляции — `on_delete:
  restrict|cascade|set_null|retain` (default hard=restrict, soft=retain).
- Версионируется **схема/плагин целиком**, не каждая reference/target;
  kind id стабилен; смена kind — только явная миграция.
- Hard-ссылка: target kind/object существует, live, доступен; запись
  dangling/kind mismatch — ошибка. Soft/import: `allow + mark` —
  `unresolved`/`target_deleted` допустимы, после resolve связываются.
- Удаление: tombstone (не физическое удаление) для deletable kinds;
  входящие ссылки остаются как `target_deleted`; restore возвращает
  `resolved`; purge только явный GC после retention и без active
  restrict-hard ссылок. `restrict` → `REFERENCE_IN_USE`; `set_null` — только
  optional (иначе restrict); `cascade` — явный план с проверкой
  DELETE_FORBID/ACL/parent-DAG; `retain` оставляет tombstone-ссылку.
- Parent/child: `core.parent` — multi-DAG; self/циклы запрещены; parent
  hard с default `on_delete=restrict`; orphan допустим, если kind не
  требует parent. Обычные reference-оси могут допускать циклы по политике
  типа (cascade обязан быть cycle-safe).
- Parent-связь хранится в ребёнке; `children` — reverse-index.
- Reverse index — core capability storage (с tombstone-видимостью на
  чтении).

## 5. Indexing

- Несколько индексов на ось (например, trigram + FTS) — допустимо.
- `contains` = substring (trigram/scan); `search` = FTS token query.
- Categorical/reference: exact/set + reference/reverse.
- Measurable/date: range/btree.
- Text: trigram, FTS; язык ru/en на старте, localization hooks; позже
  другие.
- Sparse: индексируются только существующие значения; multi — отдельное
  измерение/индекс.
- Конфиг индексов — per archive/axis через UI; direct edit конфига падает
  громко; UI-изменение валидирует/мигрирует/rebuild.
- Storage capability: `INDEX_EXACT/RANGE/TRIGRAM/FTS/REFERENCE/VECTOR`;
  неподдерживаемый оператор — explicit error/scan fallback по политике.
- Vectors v2: отдельный facet/artifact + `similar_to`; FTS и vector
  дополняют друг друга; hybrid ranking с весами позже; v1 — только
  extension points, миграция экосистемы во v2.

## Оставшиеся решения

- точный формат third-party ecosystem prefix;
- точная URI-сериализация `ObjectRef` и совместимость со старым
  `hellen://axis/entity/<id>`;
- generic object visibility vs доменная `shared|participant:<id>`;
- alias-map при миграции `hellen.agent`→`hellen.session` и его очистка;
- триггеры/пределы автоматического cascade (особенно кросс-архивного);
- hook API shape/timeout/error codes;
- storage `UNIQUE` enforcement при отсутствии capability;
- date ms vs µs;
- FTS analyzer/tokenizer ru/en, trigram defaults, scan fallback;
- vector format/model/weight (v2);
- per-object provenance версии типа при upgrade/disable.
