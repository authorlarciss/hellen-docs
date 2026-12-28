# Абстрактная объектная модель

Статус: уточнено ADR-0013 (2026-12-28). Контракт identity/archive/parent/
reference/каталога — `adr/0013-archive-container-identity-references.md`.

## Равноправие объектов

В пространстве имён **все объекты равноправны**. Нет привилегированных
`Session`, `Turn`, `Note` в ядре. Ядро не знает, что такое сессия или
заметка; оно умеет работать с абстрактным объектом:

```text
Object
  archive_id  # контейнер-владелец (ADR-0013)
  id          # archive-local уникальный, непереиспользуемый id
  kind        # namespaced kind: hellen.session.turn, notes.note...
  facets      # axis_id -> values (sparse), включая core.parent
  artifacts   # role -> ArtifactRef (blob by hash)
  rev         # storage revision
  owners      # source|user|agent|tool|analysis
  provenance  # derived_by/actor/version
  deleted_at  # tombstone, если kind допускает delete
```

`Session`, `Turn`, `Pin`, `Note`, `ModelProfile`, `Video`, `Skill`, `Bonus`
— просто kinds, описанные type-plugin'ом. Ядро обрабатывает их одинаково:
как объекты с набором параметров (facets) и связями (reference facets).

## Архив как контейнер

- `Archive` — экземпляр-контейнер с `archive_id`, ACL, lifecycle и
  набором привязок типов (`primary_type_id` + `type_bindings`);
  один архив может владеть объектами **нескольких типов/манифестов**.
- Каноническая identity объекта — `(archive_id, kind, id)`; `id` уникален
  внутри архива, kind принадлежит ровно одному типу.
- `ArchiveTypeManifest` — определение типа; `ArchiveTypeConfig` —
  экземпляр конфига на `(archive_id, type_id)`; тип не владеет данными.
- Объект принадлежит ровно одному архиву; ссылки и parent-рёбра могут
  быть меж-архивными только явно (см. ниже).
- Каталог архивов (`hellen.archive`/`archive_card`) живёт в резервном
  системном catalog archive и не является объектом внутри описываемого
  архива (ADR-0012/0013); каталог не рекурсивен.

## Parent/child и ссылки

- Любой объект может быть родителем; `core.parent` — multi-реляция,
  образующая **DAG** (multiple parents, корни разрешены, self/циклы
  запрещены). Доменные `turn_parent`/`parent_session` и т.п. остаются
  обычными reference-осями своего типа и не конвертируются в `core.parent`.
- Ссылка объявляет `ref_class` (`hard|soft`), `archive_scope`
  (`same|any|list`), `on_delete` (`restrict|cascade|set_null|retain`);
  hard требует live target совпадающего kind, soft допускает
  `unresolved`/`target_deleted`.
- Удаление — tombstone для deletable kinds; входящие ссылки сохраняются
  как `target_deleted`, restore возвращает `resolved`; cascade только
  явный и уважает DELETE_FORBID/ACL/parent-DAG.
- Query по умолчанию ограничен одним архивом; cross-archive query/traversal
  — только явный scope и ACL.

## Кто что знает

- `alphabet` — Address/Provenance/Kind/Capability; общий словарь.
- `axis` — AxisDefinition, FacetValue, Query; обработка abstractions.
- `storage` — физическая запись, archive-партиция, rev/CAS, append-only/
  immutable, blob; не знает конкретных kinds и ACL.
- `agora` — namespace, регистрация типов, каталог архивов, ACL/visibility,
  валидация manifest/references/parent DAG, команды, actor/scopes; не знает
  Session/Turn как встроенных сущностей.
- `archive.type: hellen.session` (legacy `hellen.agent`) — плагин, который
  объявляет Session/Turn/Pin/Note/ModelProfile и их инварианты.
- `hellen-harness` — runtime-обработчик, который использует generic API
  archive.type (`hellen.session`/legacy `hellen.agent`).

## Следствия

- append-only/immutable — свойство kind в manifest + проверка Agora/storage,
  а не специальный код для Turn в ядре;
- session-scoped/branch-independent — метаданные/правила типа, не
  привилегия storage;
- namespaced kind/axis позволяет разным плагинам иметь свои `Session`/
  `Note` без коллизий;
- `hellen-harness` не получает особого доступа к storage: он такой же клиент
  Agora, как archive tool;
- один namespace, один object API, один storage; архивы — контейнеры с
  явными границами и ссылками.

## Открытые вопросы

1. Точная URI-сериализация `ObjectRef` и совместимость со старым
   `hellen://axis/entity/<id>` (identity-тройка зафиксирована ADR-0013).
2. Единый глоссарий generic object visibility vs доменной
   `shared|participant:<id>` в `hellen.session`.
3. Формат alias-map при миграции `hellen.agent`→`hellen.session` и его
   очистка.
4. Пределы/триггеры автоматического cascade и поведение при недоступном
   архиве-цели.
5. Per-object provenance версии типа при upgrade/disable (кроме
   archive-level `type_bindings`).
