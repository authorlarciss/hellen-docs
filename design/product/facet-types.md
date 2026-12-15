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
| `bool`? | — | — | использовать `categorical(strict, values=[true,false])`; отдельный kind не обязателен |

`json`/opaque не делать базовым facet kind без необходимости:
`ModelProfile.params` — `json`/text-поле, не участвующее в query; если
понадобится — отдельный `opaque` kind позже.

## AxisDefinition

```text
AxisDefinition
  id              # stable, namespaced; rename = новый id
  name            # display
  kind            # text|categorical|measurable|reference|date
  multi           # bool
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
- **Date:** UTC timestamp; display timezone — UI.
- **Text:** `contains` — substring; `searchable` — оптимизация/индекс;
  `sortable` — порядок; регистр — контракт.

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

1. Нужен ли `bool` kind или достаточно categorical strict?
2. Нужен ли `opaque/json` facet для ModelProfile.params?
3. `measurable` multi или только одно значение?
4. Date: timestamp UTC vs локальная дата без времени?
5. Как кодировать `reference.target` — namespaced kind или type+kind?
6. Политика alias/removal осей и конфиг-миграции.
7. Индексация text: substring vs FTS/trigram.
