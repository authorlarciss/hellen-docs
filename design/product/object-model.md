# Абстрактная объектная модель (proposal)

Статус: уточнение до финализации `ArchiveTypeManifest`.

## Равноправие объектов

В пространстве имён **все объекты равноправны**. Нет привилегированных
`Session`, `Turn`, `Note` в ядре. Ядро не знает, что такое сессия или
заметка; оно умеет работать с абстрактным объектом:

```text
Object
  id          # namespaced stable id
  kind        # namespaced kind: agent.session, agent.turn, video.video...
  facets      # axis_id -> values (sparse)
  artifacts   # role -> ArtifactRef (blob by hash)
  rev         # storage revision
  owners      # source|user|agent|tool|analysis
  provenance  # derived_by/actor/version
```

`Session`, `Turn`, `Pin`, `Note`, `ModelProfile`, `Video`, `Skill`, `Bonus`
— просто kinds, описанные type-plugin'ом. Ядро обрабатывает их одинаково:
как объекты с набором параметров (facets) и связями (reference facets).

## Кто что знает

- `alphabet` — Address/Provenance/Kind/Capability; общий словарь.
- `axis` — AxisDefinition, FacetValue, Query; обработка abstractions.
- `storage` — физическая запись, rev/CAS, append-only/blob; не знает
  конкретных kinds.
- `agora` — namespace, регистрация type plugins, валидация по manifest,
  команды, actor/scopes; не знает Session/Turn как встроенных сущностей.
- `archive.type: agent` — плагин, который объявляет kinds
  Session/Turn/Pin/Note/ModelProfile и их инварианты.
- `hellen-harness` — runtime-обработчик, который использует generic API
  archive.type: agent.

## Следствия

- append-only/immutable — свойство kind в manifest + проверка Agora/storage,
  а не специальный код для Turn в ядре;
- session-scoped/branch-independent — метаданные/правила типа, не
  привилегия storage;
- namespaced kind/axis позволяет разным плагинам иметь свои `Session`/
  `Note` без коллизий;
- `hellen-harness` не получает особого доступа к storage: он такой же клиент
  Agora, как archive tool;
- один namespace, один object API, один storage.

## Открытые вопросы

1. Где хранится `kind` metadata: в manifest plugin или в объекте? Предложение:
   manifest + type config, объект хранит только kind id.
2. Как задавать kind-level invariants (immutable, append-only, user-only)
   в manifest.
3. Namespace collision policy при установке двух плагинов с одинаковым
   kind id.
4. Версионирование kind/axis и миграция.
