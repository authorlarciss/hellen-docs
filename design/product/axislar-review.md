# AxisLar: что взять и что изменить

Проверено по `~/Projects/Greek/Tools/AxisLar` (README, `lambda/DOMAIN.md`,
ADR-0010/0011/0018/0024/0030). Это не копирование, а разбор для Hellen.

## Что было хорошо

### 1. Оси и фасеты, а не таблицы

- `AxisDefinition`: `name`, `kind` (`categorical`/`measurable`/`reference`/
  `date`/`text`), `multi`, `target`, `strict`, `values`, `description`.
- `Entity`: `id`, `kind`, `scalars`, `facets` (разреженный словарь
  `axis → values`), `owners`, `derived_by`, `rev`.
- Объект — не строка таблицы, а точка в пространстве осей.
- `multi` и разреженность — первоклассные.

### 2. Разреженность

- Отсутствие значения — отдельное состояние, не `NULL`/`""`/`[]`.
- Добавление оси не переписывает объекты; старые объекты разрежены.
- Фиксированная семантика операторов для отсутствующих значений.
- Это надо сохранить: иначе `exists/not_exists/none_of` ломаются.

### 3. Reference-фасеты вместо отдельной сущности relation

- Ссылка — фасет с `kind=reference`, `target` = kind цели.
- Одна валидация, один способ запроса, обратные ссылки как запрос по
  reference-оси.
- `none_of` и отказ от неоднозначного `!=`.
- Для Hellen это хорошо: session→exchanges, skill→bonuses — это
  reference-оси, а не второй графовый API.

### 4. Владелец фасета и provenance

- `owners`: `source`, `user`, `analysis`.
- `derived_by`: plugin/version/at для анализа.
- Синхронизация не затирает ручные/аналитические фасеты; источник
  авторитетен только для своих осей.
- Это пригодится для импорта книги, видео и plugin-анализов.

### 5. Ревизии и CAS

- `rev` ставит storage; `expected_rev`/`CONFLICT`; HTTP `ETag`/`If-Match`.
- История/undo в ядре не живут — только ревизия.
- Подходит для Hellen: ledger не нужен, ревизии объекта + CAS.

### 6. Артефакты по хэшу

- `Artifact`/`ArtifactRef` с `content_hash`, `media_type`, `size`.
- Потоковая запись, dedup, проверка размера.
- Идеально для media: видео/фото копируются в storage как blob,
  метаданные — в archive.type.

### 7. Контрактные тесты и backend independence

- `IStorageEngine`, capability flags, общий набор тестов для бэкендов.
- Ядро не знает файлов/SQL; storage — сменный адаптер.
- Это ровно наш `storage` cluster.

### 8. Query-модель

- `Query` — дерево фильтров; семантика операторов по типам осей;
  валидация отделена от исполнения.
- `all/any/not` зарезервированы; в v0 only `all`.
- `contains/any_of/none_of/exists`, числовые диапазоны, text/date.
- Хорошая основа для archive query/statistics, но `any/not` надо
  довести.

## Что надо изменить для Hellen

### 1. Schema не глобальная, а конфигурируемая

В AxisLar `StorageSchema` — одна глобальная схема; ось нельзя удалить/
переименовать. В Hellen пользователь должен настраивать оси (особенно
video/notes). Нужно:

- `ArchiveTypeManifest` — object kinds/relations/invariants/default axes;
- `ArchiveTypeConfig` — пользовательские axes/templates/views;
- schema scope: archive/type instance, а не весь storage;
- stable axis id + display name; rename = новый id/миграция;
- версия config и миграции.

### 2. Scalars vs facets

AxisLar отделяет `scalars` (title/description) от `facets` (аналитика).
В Hellen все доменные поля должны быть настраиваемыми, поэтому:

- оставить `scalars` только для системных/обязательных полей (id/title/
  description) или
- сделать `text`-фасеты с ролью `display`, чтобы не было двух словарей.

Рекомендация: системные поля — `scalars`; пользовательские оси — facets;
неплодить параллельные названия.

### 3. Имена и namespace

Агенту/плагинам нужны namespaced kinds и axes:

```text
agent.session
agent.turn
video.video
skill.bonus
```

Agora преобразует локальные id плагинов в единое пространство имён и
проверяет коллизии.

### 4. Actor-aware ownership

AxisLar owners: `source/user/analysis`. В Hellen нужны:

- `user`, `agent`, `tool`, `source`, `analysis` (или `derived`);
- provenance: кто/какая сессия/инструмент/версия;
- ACL отдельно от owner: owner — происхождение, actor/scopes — право.

### 5. Immutable/append-only

AxisLar `upsert` обновляет любой объект. В Hellen:

- `archive.type` может объявить `immutable`/`append_only`;
- storage отклоняет update/delete для Turn;
- append-only Turn — не просто «агент не вызывает update»;
- tombstone тоже запрещён для Turn, если тип так решил.

### 6. История и audit

AxisLar сознательно не хранит историю/undo; ревизия — только CAS.
В Hellen `ledger` удалён, поэтому:

- история Turn — сами Turn;
- история mutable-объектов — ревизии;
- audit изменяемых настроек — открытый вопрос (ревизии или отдельная
  таблица).

### 7. Media/artifacts

AxisLar уже даёт content-addressed artifacts и streaming. В Hellen:

- storage копирует media в blob;
- archive.type объявляет `blob` capability/поле;
- relocation/квоты/GC — storage/plugin, не axis;
- `ArtifactRef` не должен содержать физический путь.

### 8. Graph/statistics

Reference-фасеты дают граф, но нужны:

- обходы/статистика для дерева заметок и skill tree;
- `any/not` и агрегаты;
- лимиты/пагинация;
- метрики — plugin/type, не core.

### 9. Runtime/ACL

AxisLar не знает runtime/actor. В Hellen:

- runtime — session lease + user identity;
- Agora — namespace, type registration, mutation validation/locks;
- storage — canonical objects, rev/CAS, append-only;
- actor context приходит из вызова, но проверяется Agora.

## Итог

Хорошее ядро для переноса:

- axes/facets/sparsity;
- reference facets;
- owners/provenance;
- rev/CAS;
- artifacts by hash;
- query validation;
- backend-independent storage contracts.

Что нельзя переносить без изменений:

- глобальную immutable schema;
- отсутствие user-configurable axes;
- upsert-only без immutable/append-only;
- owners без actor/ACL;
- отсутствие истории/audit как решения по умолчанию.

## Связь с `archive.type: agent`

`agent.session`/`agent.turn`/`agent.pin`/`agent.note` — kinds;
`agent.session`/`agent.turn` relations — reference axes;
`owner` — user/agent/tool/source/analysis;
`turn` — immutable;
`Pin`/`Note` — session-scoped, non-compacted;
`ModelProfile` — object kind с generic params.
