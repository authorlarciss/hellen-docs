# Что решаем сейчас / что позже

Версия после уточнений 2026-12-15. Каноническая архитектура —
`ARCHITECTURE.md`.

## Уже решено

- `archive.type` не выбирает физический backend; backend — `storage`.
- Физические данные можно жёстко мигрировать/сбросить: пользователей и
  важных данных пока нет, обратная совместимость не нужна.
- Ledger и bridge удалены из целевой модели; append-only — тип/актор/
  storage; глобального event journal нет.
- Runtime один на устройство/хост; клиенты и боты получают отдельные
  токены; локальный runtime не делит сессии с серверным runtime; сервер —
  отдельный runtime/сессии/UI.
- Draft — просто неотправленный ввод: хранится в сессии/UI state, не
  привязан к ветке. Ветка — проекция сессии. На red send запрещён;
  переключение ветки пересчитывает warning; модалки нет.
- Graceful stop запрещает tools и требует от агента финальный ответ.
- Static-память: per-session notes/pins в `archive.type: agent` не
  сжимаются; компакция всего контекста по тем же yellow/red порогам, но
  без per-step dyn.
- Media копируется в storage; нехватка места — warning + выбор переноса с
  подтверждением; индекс/управление — через archive type tools и Agora.
- Статистика/баланс и детерминированный datapack-экспорт — дело
  `archive.type: skills`; не core.
- Notifications — часть интерфейса handlers; runtime собирает события и
  раздаёт клиентам.
- `archive.type: agent` и `hellen-harness` можно поставлять одним
  дистрибутивом с двумя entry points; тип не импортирует агент.
- Locks: runtime — session lease; agora — namespace/type-registration и
  mutation/rev/CAS; storage — финальный CAS/append-only.
- Identity из вызова: runtime — user, hellen-harness — session/agent,
  agent.tool — agent/tool; agora нормализует в CommandContext.
- Pins — пользовательские, notes — агентские; session-scoped, не
  сжимаются, переживают смену ветки; workspace notes — отдельно.
- Memory block идёт после raw tail; cross-session transfer только явный.
- `hellen-omicron` — tooling: шаблон этики/структуры кода, не runtime.
- AxisLar review: сохранить axes/facets/sparsity/reference/owners/rev/
  artifacts; изменить глобальную schema на TypeConfig, добавить actor ACL
  и immutable/append-only.
- Архив как контейнер (ADR-0012/0013): multi-type архив, identity
  `(archive_id, kind, id)`, parent DAG (`core.parent`), reference classes
  `hard|soft`/`archive_scope`/`on_delete`, tombstone/restore, каталог
  `hellen.archive` вне архива, `hellen.agent`→`hellen.session` opt-in
  миграция; открытые вопросы — URI ObjectRef, generic visibility,
  alias-map, cascade-пределы, per-object type version.

## P0 — решить сейчас

### 1. `archive.type` ABI + настраиваемые оси (основной P0)

Нужно определить:

- `ArchiveTypeManifest`: object kinds, relations, default axes,
  invariants, commands, import/export, blob capabilities, version.
- `ArchiveTypeConfig`: пользовательская настройка осей, шаблонов, views,
  projections; хранится как объект/конфиг архива.
- Как пользователь добавляет/меняет/удаляет оси, не превращая type plugin
  в arbitrary code.
- Как шаблоны/виды/проекции ссылаются на axes по stable id.
- Что должно быть обязательным для `archive.type: agent` (Session/Turn),
  а что можно расширять пользовательскими осями.
- Версия/миграция TypeConfig.

**Пример agent:** Session/Turn/Exchange/Pin/Note/ModelProfile fixed
invariants; optional axes configurable.
**Пример video:** Video/Collection/Person fixed kinds; axes title,
duration, resolution, mood, series — конфигурируемые; blob-поле file;
import/export/projection — код плагина.

### 2. Actor / append-only / revisions

Нужно определить:

- `CommandContext(actor, scopes, session_id)`;
- кто и что проверяет: archive engine vs type vs storage;
- как client доказывает user identity;
- immutable/append-only правила для `archive.type: agent`;
- какие объекты имеют ревизии;
- нужен ли audit и где;
- lock сессии/CAS/lease.

**Пример:**

```text
user  → Session.update_settings   (user-only)
agent → Session.append_turn       (immutable Turn)
tool  → Note.update               (scope archive.write; другой тип)
tool  → agent.type append_turn    (только append)
```

### 3. Context assembly: pins/notes/summary/tail

Уже предложено:

- Pin — user, Note — agent; session-scoped, не сжимаются;
- порядок: system → summary → raw tail → pins/notes → current prompt;
- memory block внутри сортируется priority/order/created_at;
- branch-specific — exchanges/summary/tail; необратимые session-объекты
  включены во всех ветках;
- cross-session только явный attach/copy с provenance;
- ADR-0011: range `DynSummary` (целые Turn'ы, owner/branch/source_hash) и
  multi-agent shared/participant проекции уточнены; инъекции —
  `InboxItem` → `Step(kind=user_input)`; compaction — sealed prefix по
  exchange с mode-эффективным входом.

Осталось решить:

- точная сортировка memory block: priority vs created_at;
- лимиты pins/notes и поведение при переполнении;
- как notes/pins показываются в compaction preview;
- формальная модель «необратимых session-объектов»;
- static/dynamic подтверждение на уровне конфига.

### 4. Storage contract (минимальный)

Нужно определить:

- object/relation/rev/query API;
- append-only/immutable constraints;
- CAS/lease/session lock;
- blob capability: copy в storage, место/перенос, content id;
- как archive engine передаёт type config/storage commands;
- никакого ledger/bridge и никакой миграции legacy (hard cut).

### 5. Handler interface + events/notifications

- runtime находит handlers (`agora`, `hellen-harness`);
- handler отдаёт capabilities/UI, команды, события;
- единый формат события для runtime;
- runtime подписывает клиентов и передаёт события;
- без ledger: cursor/sequence/версия события на стороне handler/runtime;
- SSE/WebSocket/polling — уже реализация клиента.

### 6. Auth/scopes/session mapping — базовый минимум

Уже решено:

- один локальный runtime; сервер — отдельный runtime/сессии/UI;
- session lease в runtime;
- identity из вызова (runtime=user, hellen-harness=session,
  tool=agent/tool);
- токен на клиента/бота, scopes.

Осталось: concrete token format/scopes/session mapping и проверка
approval в Telegram.

### 7. ModelProfile schema в agent ABI

- стабильные оси provider/model/context_window/max_output/reasoning/safety;
- generic `params` с JSON Schema от model plugin;
- кто валидирует и кто показывает UI;
- credential_ref/keychain;
- missing plugin → fail closed;
- defaults/snapshot параметров.

## P1 — после первого вертикального среза

- полный template language и UI-редактор шаблонов;
- `archive.type: notes/video/skills` — после стабилизации agent ABI;
- список tools и subagent scopes;
- media relocation UI, quotas, cleanup/backup;
- skill tree stats/balance/export детали;
- model plugin lifecycle/migrations/credentials rotation;
- notifications transports и mobile/TG-адаптеры;
- remote server runtime, TLS/relay, отдельный серверный UI;
- performance большой книги/графа;
- backup/restore/upgrade storage schema.

## P2 — позже

- DSH auto-compaction: порог/алгоритм (наблюдение 750k→160k);
- audit-таблица для изменяемых настроек (если ревизий недостаточно);
- media/blob dedup/GC;
- масштабирование нескольких runtime;
- миграция legacy данных (не нужна — hard cut);
- точная реализация memory block/limits;
- точная implementation session lease/CommandContext.

## Что делать прямо сейчас

1. Зафиксировать `ArchiveTypeManifest` + `ArchiveTypeConfig` на примере
   agent и video.
2. Описать `CommandContext` и таблицу прав actors.
3. Описать context assembly с pins/notes/summary/tail.
4. Описать минимальный storage API + blob.
5. Описать handler events/notifications.
6. Зафиксировать ModelProfile schema.
