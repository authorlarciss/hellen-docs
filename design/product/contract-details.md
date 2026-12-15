# Детали контрактов: namespace, invariants, date, reference, indexing

Статус: proposal до финальных `ArchiveTypeManifest`/`ArchiveTypeConfig`.
Объекты в namespace равноправны; ядро работает с абстрактным `Object`.

## 1. Namespace collision policy

### Пространство

- `type_id` — стабильный идентификатор типа архива.
- `hellen.*` — резерв ядра/первого party.
- Первый party: `agent`, `notes`, `video`, `skills`.
- Третий party: только с vendor-префиксом (`com.acme.notes` или
  `acme.notes`; формат зафиксировать).
- Kind: `<type_id>.<kind>` → `agent.session`, `agent.turn`.
- Axis: `<type_id>.<axis>`; общие core-оси — `hellen.<axis>`.
- Object id — глобально уникальный (UUID/NSID); kind + id канонический.

### Коллизии

- Два плагина с одинаковым `type_id` → fail closed на регистрации,
  `NAMESPACE_CONFLICT`; никакого last-wins.
- Два kind/axis с одинаковым canonical id → fail closed.
- Плагин не может зарегистрировать kind/axis вне своего namespace.
- User-оси: `type_id.user.<axis>` или namespace конкретного архива;
  глобальные имена не занимают.
- Alias/display name — только UI/config, не в object id.
- Нельзя переиспользовать старый type/kind id; переименование = новый id
  + миграция/alias.
- Удаление типа: нельзя, пока есть объекты (или только tombstone/readonly);
  uninstall → namespace `unavailable`, fail closed при записи.

### Версии

- `type_id` стабилен; `manifest.version` semver.
- `requires_contract` проверяется до регистрации.
- Новая версия с несовместимыми kind/axis требует migration-команды;
  без неё регистрация отклоняется.
- Namespace lock — короткий lock в Agora на регистрацию/type config.

### Открытые вопросы

1. Формат vendor id: `acme.notes` или `com.acme.notes`.
2. Кто резервирует `hellen.*`: только core или first-party plugins тоже.
3. Поведение при uninstall с существующими объектами.
4. Нужны ли глобальные aliases или только display name в config.

## 2. Kind invariants в manifest

### Что декларирует kind

```text
kind:
  id
  mutation: mutable | append_only | immutable
  scope: global | session | workspace | branch
  branch: dependent | independent
  compact: true | false
  delete: forbid | tombstone
  operations:
    create: [user, agent, tool]
    update: [user]
    append: [user, agent]
    delete: [user]
  fields:
    immutable: [id, session_id, created_at]
    user_only: [title, model_binding]
    system_only: [...]
    required: [...]
    unique: [...]
  invariants:
    - reference must exist
    - parent kind allowed
    - session_id must match
    - branch must exist
  context_policy: always | state | summary | never
```

Примеры:

- `agent.turn`: `append_only`, `branch dependent`, `delete=forbid`,
  `compact=true`, append user/agent.
- `agent.session`: `mutable`, `branch independent`, `update user`,
  `delete user`, `compact=false`.
- `agent.pin`: `mutable`, `branch independent`, `create/update/delete user`,
  `compact=false`.
- `agent.note`: `mutable`, `branch independent`, `create/update agent`,
  delete agent/user, `compact=false`.
- `agent.tool_effect`: `append_only`, `branch independent`, admin/tool create,
  no delete, `compact=false`.
- `agent.model_profile`: `mutable`, `branch independent`, user update.
- `agent.compaction_checkpoint`: `immutable`, branch/line-bound.

### Где проверяется

- manifest — декларативные правила;
- Agora — валидация manifest/команд/ACL/связей;
- storage — CAS/rev/immutable/append-only на уровне объекта;
- type plugin — только явные command validators, если декларации мало;
- никаких произвольных выражений/скриптов в manifest.

Ошибки: `IMMUTABLE_OBJECT`, `FORBIDDEN`, `CARDINALITY_VIOLATION`,
`DANGLING_REFERENCE`, `UNKNOWN_FIELD`, `CONFLICT`.

### Открытые вопросы

1. Достаточно ли декларативных invariants или нужен hook для custom
   validation.
2. Как выражать cross-object invariants (session_id match, parent kind).
3. Можно ли переопределять `context_policy` на уровне instance.
4. Как мигрировать invariants между версиями type plugin.
5. Нужны ли `unique` поля на уровне storage/axis.

## 3. Date-only и точность

### Предложение

- `date` — UTC instant, integer milliseconds since epoch (int64).
- API/JSON — ISO-8601 Z при необходимости; storage — целое.
- `date_only` — отдельный kind `YYYY-MM-DD` (calendar date, без timezone),
  если нужен.
- Не хранить timezone в значении; timezone — UI/profile.
- `created_at`/`at` — UTC ms.
- `date` operators: eq/gt/lt/gte/lte/between; сортировка по instant.
- `date_only` сравнивается лексикографически/календарно; timezone не
  применяется.
- Точность ms; если нужен µs — отдельная версия/поле, не смешивать.

### Почему

- UTC instant однозначен для событий/сортировки.
- date-only без timezone нельзя хранить как UTC midnight: при смене
  timezone дата сдвигается.
- Millisecond precision совместима с JS/JSON; Python datetime можно
  конвертировать.

### Открытые вопросы

1. Нужен ли `date_only` в v1 или позже.
2. ms vs µs.
3. Диапазон дат/эпох; leap seconds не учитываем?
4. Как отображать дату в UI: локальная зона, UTC, date-only.
5. Формат API: int ms или ISO string (рекомендация: int в storage,
   ISO в API-представлении).

## 4. `reference.target`

### Предложение

- `target` — canonical namespaced kind string: `agent.session`,
  `video.collection`.
- Значение — `ReferenceValue(target: ObjectId)`; ObjectId глобальный.
- `multi: true` — несколько references.
- Проверка при записи: target kind зарегистрирован и объект существует.
- Cross-type references разрешены, если target kind доступен.
- Отдельной entity relation нет; ось — имя связи.
- Обратные ссылки — запрос по reference-оси/reverse index.
- Dangling при импорте — только двухфазный импорт; обычная запись
  fail closed.
- Target kind отсутствует (плагин удалён) → reference становится
  unavailable/read-only, не переписывается.
- Self-reference разрешён/запрещён на уровне type/axis config.

### Открытые вопросы

1. `target` string или object `{type, kind}`.
2. Нужен ли union target (`one_of: [agent.session, agent.exchange]`).
3. Нужен ли target version.
4. Политика dangling при импорте/удалении.
5. Разрешить ли self-reference.
6. Нужен ли reverse index как core capability.

## 5. Стратегии индексации

### Индексы

| Индекс | Для чего | Плюсы | Минусы |
|---|---|---|---|
| exact/set | categorical, reference | быстрый contains/any_of | нет диапазонов/ранжирования |
| range/btree | measurable, date | gt/lt/between, сортировка | multi требует отдельного индекса |
| reference/reverse | reference | backlinks/граф | доп. запись при ссылках |
| trigram | text substring | произвольный `contains` | размер/запись, без ranking |
| FTS/inverted | text words | ранжирование, язык | не substring, токенизация/язык/словарь |
| vector v2 | смысловой поиск | семантика | модель/размерность/стоимость/миграция |

### Операторы

- `contains` для text — substring; FTS не меняет семантику `contains`.
- `search` — отдельный оператор для FTS (если включён).
- `none_of`/`exists` — без индекса или exact.
- `reference` — target check + reverse.

### Конфиг

- `AxisIndexConfig` в `ArchiveTypeConfig` / manifest defaults:
  - `exact` для categorical/reference;
  - `range` для measurable/date;
  - `trigram` default для text, если нужен substring;
  - `fts` optional для больших заметок/поиска;
  - `none/scan` fallback для малых данных.
- Storage объявляет `Capability` (INDEX_EXACT/RANGE/TRIGRAM/FTS/REFERENCE/
  VECTOR); Agora/query planner проверяет.
- UI управляет индексом/конфигом; direct edit → fail loudly; изменение
  через UI запускает rebuild/migration.
- Rebuild индекса — storage/фоновый job; не блокирует запись? политика.

### Vectors v2

- Вектор — отдельный facet/artifact kind + `similar_to` операция, не
  подмена text.
- Embedding artifact: model key/version/dimension; content hash.
- FTS и vector дополняют друг друга; hybrid ranking — позже.
- Требует версии контракта и миграции экосистемы; в v1 только extension
  points (`FacetValue`/IndexCapability/Query`), без реализации.

### Открытые вопросы

1. Default text index: trigram vs FTS vs scan.
2. Один индекс на ось или несколько (trigram + FTS).
3. FTS tokenizer/язык/стоп-слова/нормализация.
4. Fallback scan при отсутствии индекса: разрешать или ошибка.
5. Индекс для multi-value осей.
6. Формат vector/embedding и модель в v2.

## Итог

Эти пять решений нужно зафиксировать до `ArchiveTypeManifest`/`Config`.
Предложения выше — рабочая основа; после подтверждения переносим их в
финальные контракты и карту.
