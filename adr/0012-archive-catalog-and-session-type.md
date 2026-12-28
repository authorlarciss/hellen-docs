# ADR-0012: Каталог архивов и переименование agent-типа в session

**Статус:** принято
**Дата:** 2026-12-28
**Связано:** ADR-0011, `design/ARCHITECTURE.md`, `design/product/archive-types.md`

## Контекст

Текущий first-party тип `hellen.agent` вырос из «архива разговоров» в
мульти-агентную сессию: Session, Participant, Exchange, Turn/Step, Pin,
Note, Summary, CompactionCheckpoint, ModelProfile, ProjectRef, ToolEffect и
agent checkpoints. Название `agent` больше не описывает содержимое, а
карточки самих архивов (сортировка/фильтры/избранное/статистика) отсутствуют.

## Решение

### 1. Канонический тип сессии — `hellen.session`

- `type_id = "session"`, канонический type `hellen.session`.
- Объектная модель переносится из `hellen.agent` без изменения семантики:
  session, participant, exchange, turn, step, pin, note, summary,
  compaction_checkpoint, model_profile, project_ref, tool_effect, agent.
- `hellen.agent` остаётся **legacy-типом чтения** для существующих архивов:
  - нельзя молча переименовать kind/axis (`hellen.agent.*` → `hellen.session.*`)
    в существующих storage-entities без явной миграции;
  - Agora registry продолжает отдавать legacy manifest, пока есть архивы
    этого типа;
  - новый тип регистрируется как first-party built-in и используется для
    новых сессий.
- Миграция старых архивов — отдельная явная операция:
  - archive descriptor получает `type_id=hellen.agent`, `legacy=true`;
  - migration tool переписывает schema/entities/axes/kind ids в новом
    namespace (с backup/rollback), только по явному запуску;
  - после миграции descriptor переключается на `hellen.session`.
- UI показывает оба типа как «Сессия»; legacy — с пометкой.

### 2. Каталог архивов — first-party meta-тип `hellen.archive`

- Встроенный (trusted first-party) archive type plugin:
  - `type_id = "archive"`, канонический type `hellen.archive`;
  - object kind `archive_card`.
- Карточки хранятся в reserved catalog archive/registry Agora, **не внутри
  описываемого архива**. Удаление/очистка архива не удаляет карточку.
- Третьи-party archive.type плагины не могут создавать/менять карточки
  чужих архивов; lifecycle каталога принадлежит Agora.
- Agora автоматически поддерживает карточки при:
  - create archive;
  - rename/change config/type;
  - open/update stats;
  - delete/restore.
- Поля/оси карточки:
  - `archive_id`, `title`, `description`;
  - `type_id`, `type_version`, `config_rev`;
  - `owner`, `tags`, `favorite`, `icon`, `color`;
  - `status` (`active|archived|deleted`);
  - `created_at`, `updated_at`, `last_opened_at`;
  - `object_count`, `storage_bytes` (derived projection/cache, не source of truth).
- Сортировка/фильтры — стандартные axis queries:
  - title, updated_at, last_opened_at, type_id, favorite, object_count, size.
- API:
  - `/api/v1/archives` list/get/create/update/delete/restore;
  - архивные объекты остаются за `/api/v1/archives/{id}/...`/Agora.
- UI Archive mode:
  - основной экран — карточки архивов (каталог);
  - выбор карточки показывает объекты выбранного архива;
  - правая панель показывает карточку выбранного архива и его параметры.

### 3. Границы

- `archive_card` не является объектом внутри `hellen.session` и не входит в
  контекст сессии.
- `object_count`/`storage_bytes` не редактируются пользователем вручную.
- `archive_id` — reference; конфигурация архива не дублируется в карточке.
- Удаление архива → карточка `status=deleted/archived`, не исчезает молча.
- Плагин каталога — только first-party meta-тип; third-party типы не
  управляют каталогом.

## Этапы

1. Добавить `hellen.archive` meta-тип/catalog registry + Agora lifecycle
   hooks; runtime `/api/v1/archives`; UI каталог карточек.
2. Ввести `hellen.session` first-party тип (новая сессия) + legacy
   `hellen.agent` read-path; UI label «Сессия».
3. Написать opt-in migration tool `hellen.agent → hellen.session`
   (backup/rollback, dry-run) и мигрировать существующие архивы.
4. После миграции — перевести runtime/harness на `hellen.session` и
   помечать `hellen.agent` deprecated.
