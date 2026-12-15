# Типы фасетов Hellen (proposal)

Статус: обсуждение до фиксации `AxisDefinition` в `ArchiveTypeManifest`.

Все поля объекта — фасеты. `scalars` и `ScalarDefinition` в Hellen нет;
`title`/`description` — обычные text-оси с `display`/`searchable`/
`sortable`.

## Базовые виды

| Kind | Значение | Атрибуты | Операторы |
|---|---|---|---|
| `text` | строка | `sortable`, `searchable`, `display` | `contains`, `any_of`, `exists`, `not_exists` |
| `categorical` | строка из словаря/открытого | `strict`, `values`, `multi` | `contains`, `any_of`, `none_of`, `exists` |
| `measurable` | число | `unit`, `multi`? | `eq`, `gt`, `lt`, `gte`, `lte`, `between` |
| `reference` | id объекта | `target` kind, `multi` | `contains`, `any_of`, `none_of`, `exists` |
| `date` | UTC timestamp | `sortable`, `display` | `eq`, `gt`, `lt`, `gte`, `lte`, `between` |
| `bool` | — | — | не вводить: `categorical(strict, values=[true,false])` достаточно |

`json`/opaque не делать базовым facet kind в v1. `ModelProfile.params` —
не facet и не участвует в query; это config payload, UI может сортировать
имена параметров по алфавиту. Если параметр понадобится в query — его
можно явно поднять в facet отдельной версией конфигурации.

## AxisDefinition

```text
AxisDefinition
  id              # stable, namespaced; rename = новый id
  name            # display
  kind            # text|categorical|measurable|reference|date
  multi           # bool; поддержать для всех kinds, default false
  strict          # categorical
  values          # categorical
  target          # reference: namespaced object kind
  unit            # measurable
  sortable        # text/date/measurable
  searchable      # text/categorical
  display         # показывать в UI
  required        # проверка при создании, не материализует missing
  description
```

## Правила

- **Разреженность:** missing — отдельное состояние; добавление оси не
  переписывает объекты; defaultValue не материализуется.
- **Имена:** axis id стабилен; rename/display — отдельно; удаление —
  deprecate/alias, не hard-delete без миграции.
- **Namespace:** type id + axis id (`agent.custom_tag`, `video.mood`);
  Agora проверяет коллизии.
- **Reference:** ссылка на namespaced kind; dangling проверяется при
  записи; reverse traversal — запрос; отдельной relation-сущности нет.
- **Owners/provenance:** `source/user/agent/tool/analysis`; `derived_by`;
  sync не затирает чужие owner-оси.
- **CAS/rev:** storage ставит rev; expected_rev; conflict.
- **Immutable/append-only:** не свойство facet kind, а object kind
  (`Turn` immutable; storage отклоняет update/delete).
- **Query:** типы проверяются до исполнения; `all` сейчас, `any/not`
  позже; `none_of` вместо неоднозначного `!=`.
- **Artifacts:** blob/media — `ArtifactRef`/artifact role, не facet
  value; content hash, копия в storage.
- **Date:** UTC timestamp/instant; display timezone — UI; date-only
  convention нужно зафиксировать отдельно.
- **Text:** `contains` — substring; `searchable` — оптимизация/индекс;
  `sortable` — порядок; регистр — контракт.
- **Indexing:** способ индексации — capability/конфиг оси, не тип
  значения: exact/categorical index, range index для measurable/date,
  reference index, substring/trigram/FTS для text. У каждого способа свои
  плюсы/минусы; v1 может поддерживать базовые, v2 — vectors.
- **Vectors v2:** вектор — отдельный facet/artifact kind и отдельная
  similarity-операция; FTS и vectors дополняют друг друга, не заменяют.
  Потребует версии контракта и миграции экосистемы; в v1 только
  закладываем extension point.
- **Config management:** direct edit файла конфигурации должен падать
  громко (schema/version/checksum), UI-изменение проходит валидацию и
  миграцию; без silent repair.

## Что берём из AxisLar

Берём:

- axes + facets;
- sparse/missing semantics;
- reference facets;
- owners/provenance;
- rev/CAS;
- artifacts by hash;
- query validation;
- backend-independent storage contracts.

Меняем:

- никаких `scalars`: всё facets;
- глобальная schema → `ArchiveTypeConfig` с пользовательскими осями;
- stable id + display name + namespace;
- `required`/`display`/`sortable`/`searchable` флаги;
- actor ACL отдельно от owner;
- immutable/append-only object kinds;
- `any/not` и graph/statistics позже.

## Открытые вопросы

1. `bool` — решено: categorical strict.
2. `params` — решено: не facet/не query; config payload.
3. `multi` — решено: поддержать; default false.
4. Date — решено: UTC; осталось уточнить date-only и точность.
5. `reference.target` — namespaced kind или type+kind (открыто).
6. Политика alias/removal осей и конфиг-миграции (открыто; direct edit =
   fail loudly).
7. Indexing: substring/FTS/trigram; v2 vectors (открыто).
