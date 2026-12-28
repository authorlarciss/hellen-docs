# ADR-0014: Values, terms, objects и граница рекурсии

**Статус:** принято
**Дата:** 2026-12-28
**Связано:** ADR-0013, `design/product/object-model.md`, `archive-types.md`

## Контекст

Обсуждалась идея «все оси — reference, каждое поле — объект»: тогда тип
объекта определяет значение/сортировку/фильтр, а типы связей превращаются в
наследование. Идея даёт максимальную гибкость, но без явной границы ведёт
к бесконечному размножению объектов, рекурсивным схемам, дорогим join-
запросам и размыванию контракта Agora/storage.

Нужно определить, что является объектом, что — значением (facet), что —
схемой/метаданными, и где рекурсия останавливается.

## Решение

### 1. Четыре слоя, а не один граф

1. **Value (facet value)** — встроенное типизированное значение:
   `text`, `number`, `integer`, `boolean`, `date`, `categorical`,
   `measurable` (число + unit-ref), `blob/artifact`, `vector/array`.
   Хранится в facet объекта, не имеет собственной identity/lifecycle.
2. **Term / ValueObject** — объект-термин с identity, который можно
   переиспользовать и на который можно ссылаться:
   `Category`, `Tag`, `Universe/Theme`, `Person`, `Unit`,
   `MetricDefinition`, `Collection` и т.п. Это обычный объект своего kind,
   но с ограниченной схемой (обычно title/aliases/parent/sort_key + refs).
3. **Entity / domain object** — объект архива: `Movie`, `Game`, `Session`,
   `Turn`, `Note`, `Video` и т.д. Хранит facets (values и term-refs) и
   доменные связи.
4. **Schema / meta** — `ArchiveTypeManifest`, `AxisDefinition`, `Trait`,
   `ArchiveTypeConfig`, `ArchiveCard`, каталог архивов. Это метаданные
   уровня Agora/типа, а не объекты пользовательского контент-графа.
   Исключение — `ArchiveCard` как объект reserved catalog archive; это
   единственный контролируемый meta-уровень, не рекурсивный.

### 2. Когда значение обязано быть объектом

Значение становится объектом **только если** выполняется хотя бы одно:

- на него ссылаются несколько объектов/архивов;
- у него есть собственный lifecycle (create/rename/delete/restore);
- ему нужны собственные ACL/visibility/provenance/metadata;
- оно имеет собственные связи/иерархию (категория-родитель, вселенная,
  персонаж, коллекция);
- оно должно независимо импортироваться/экспортироваться/мигрировать.

Иначе это Value в facet. В частности:

- `title`, `description`, произвольный текст, число, дата, bool — Value;
- длительность фильма — `measurable` (секунды + unit-ref), **не** отдельный
  объект на каждый фильм; единица измерения (`minute`) — Term;
- жанр/категория/тег/вселенная/персона — Term-объекты (если переиспользуются);
- вектор/embedding — artifact/typed array с dimension metadata, не объект
  на каждую размерность;
- `blob://sha256` — ArtifactRef, не объект.

### 3. Axis остаётся схемой, а не объектом

`AxisDefinition` — описание слота, а не объект контента. Ось объявляет:

```text
value_kind:     scalar | reference | artifact | vector
scalar_type:    text|number|integer|boolean|date|categorical|measurable
target:         kind | trait | any        # для reference
sort/filter:    declared semantics         # scalar order или target.sort_key
```

- `reference` ось хранит `ReferenceValue`/`ObjectRef` на Term/Entity;
- `scalar` ось хранит Value прямо в facet;
- сортировка reference-оси может идти по `target.sort_key` (например
  `category.order`, `term.title`, `unit.code`) без превращения каждого
  значения в объект;
- наследование типов (traits/kind composition) — отдельный schema DAG,
  а не object parent DAG и не runtime-объекты.

### 4. Граница рекурсии

Рекурсия останавливается на четырёх барьерах:

1. **Schema barrier.** Kind/trait/axis definitions задаются manifest'ом
   при установке плагина; runtime-объект не может определять новый kind
   или trait. Наследование traits — ациклический DAG с ограничением
   глубины. Обязательная (required) рекурсивная ссылка kind→kind
   запрещена: рекурсия допустима только как optional self/cycle с явным
   `cycles: allow`; иначе manifest отклоняется.
2. **Value barrier.** Любая цепочка обязательных ссылок должна
   заканчиваться на Value/Term с finite schema; Term-тип не может
   требовать бесконечную цепочку Term→Term. Термин может иметь
   `parent`/`related` только optional; циклы parent запрещены (DAG).
3. **Creation barrier.** Присвоение facet **никогда** не создаёт объекты
   автоматически. Нельзя `movie.genre = "Action"` молча создать новый
   `Category`; нужен существующий ObjectRef либо явная команда создания
   term (с approval/валидацией). Это исключает лавину объектов от каждого
   импорта/редактирования.
4. **Traversal barrier.** Query/чтение по умолчанию не разворачивает
   ссылки рекурсивно; traversal (`parents/children/related`) только явный,
   с depth cap и ACL; general reference cycles допустимы, но обходы
   cycle-safe и bounded; parent DAG — без циклов; cascade — с visited-set
   и лимитами.

### 5. Границы между архивами и каталогом

- Объект принадлежит одному архиву (`ObjectRef = archive_id+kind+id`);
  cross-archive ref — явный, не создаёт копию target и не раскрывает его
  рекурсивно.
- `ArchiveCard` живёт в reserved catalog archive; каталог не содержит
  карточку самого себя; обычный listing исключает системный архив.
- Archive type config/axis definitions не являются объектами контента;
  их изменение — schema/config migration с версией, а не создание
  бесконечной цепочки value-объектов.
- Векторы/embedding-индексы — derived artifacts/sidecar; они не становятся
  объектами графа и не участвуют в рекурсивных ref-цепочках.

### 6. Практические правила для плагинов

- В manifest явно указывается `value_kind` каждой оси и `target` для
  reference;
- `Term` kinds помечаются `value_object=True` (или trait `term`), чтобы
  UI/валидатор знали, что это controlled vocabulary;
- запрещено делать axis `reference` с обязательным target kind, который
  сам требует обязательную ссылку обратно (цикл required refs);
- ссылки на Terms — hard по умолчанию с `on_delete=restrict`; soft — для
  внешних/исторических;
- лимиты: max depth traversal, max cascade nodes, max objects per archive
  (policy), timeouts.

## Последствия

- (+) Гибкость controlled vocabulary без object-per-field;
- (+) Стабильные сортировки/фильтры через `scalar`/`reference` +
  `target.sort_key`;
- (+) Понятная граница: объекты имеют identity/lifecycle, значения — нет;
- (+) Нет бесконечной генерации объектов при импорте/редактировании;
- (-) Плагинам нужно явно описывать `value_kind`/`target` и `value_object`;
- (-) Некоторые «умные» value-типы (например сложные единицы измерения)
  потребуют Term-объектов, а не произвольных вложенных объектов.

## Альтернативы

- **Все facets — reference-объекты.** Отклонено: object explosion, join на
  каждое поле, рекурсивные схемы, тяжёлые ACL/GC/миграции.
- **Только примитивы, без Term-объектов.** Отклонено: нельзя
  переиспользовать категории/вселенные/персоны и строить controlled
  vocabulary.
- **Наследование типов через object parent.** Отклонено: смешивает
  schema (is-a) и data (part-of/parent), ломает manifest/versioning.
