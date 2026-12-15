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

### Архивы как экземпляры

- `Archive` instance: `archive_id`, `type_id`, plugin version, `config_id`.
- Объекты имеют `archive_id`; глобальный object id, но query по умолчанию
  ограничен архивом.
- `ArchiveTypeConfig` — копия конфига на архив; UI редактирует её без
  влияния на другие архивы и plugin defaults.
- Один type plugin → много архивов с разными config/осями/шаблонами.
- Разные object kinds (character/city/animal/chapter) — kinds внутри
  одного конфига; шаблон — projection объекта в заметку, не отдельный kind.
- Отдельные films/edits: два архива одного plugin с разными config или
  разные type plugins; plugin code не копируется.
- Cross-archive references: разрешены явно; у reference есть
  `archive_scope: same|any|list`; поиск/пикер может искать по всем
  доступным архивам; по умолчанию query/контекст не смешиваются.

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

## 4. Reference

- `target` — canonical kind или union разрешённого списка kinds.
- Значение — `ReferenceValue(ObjectId)`; multi; cross-archive через
  `archive_scope`.
- Версионируется **схема/плагин целиком**, не каждая reference/target;
  kind id стабилен.
- Запись обычная: target kind/object должен существовать.
- Import: `allow + mark` — разрешить dangling/pending, пометить
  `unresolved`; после импорта/resolve — связывать.
- Удаление: tombstone, не каскад; входящие references остаются, помечаются
  `target_deleted`/unavailable; restore возможен.
- Self-reference: по умолчанию не нужен; если разрешить — с защитой от
  циклов.
- Reverse index — core capability storage.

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
- uninstall/disabled semantics: read-only/re-enable/migration flow;
- hook API shape/timeout/error codes;
- storage `UNIQUE` enforcement при отсутствии capability;
- date ms vs µs;
- FTS analyzer/tokenizer ru/en, trigram defaults, scan fallback;
- vector format/model/weight (v2);
- self-reference policy (default off).
