# Текущие вопросы и решения

Живая заметка. Каноническая архитектура — `design/ARCHITECTURE.md`.
Обновлено: 2026-12-14.

## Решения

### Четыре кластера

1. **Объекты:** alphabet, axis, storage.
2. **Архив:** agora (archive engine), archive.type*.
3. **Агент:** hellen-harness, hellen.model*, hellen.tool*, workspace.
4. **Клиенты/runtime:** runtime, desk/desk-ui, tg-bot/tg-ui, mobile.

### Runtime и клиенты

- один runtime + storage на устройство/хост;
- runtime — независимый корень и единый API;
- клиент запускает runtime только в native bundle;
- desktop: `desk ↔ desk-ui ↔ runtime`;
- Telegram: `tg-bot ↔ tg-ui ↔ runtime`;
- mobile: отдельный бандл или remote-клиент;
- `runtime` находит handlers: `agora` — базовый archive handler,
  `hellen-harness` — опциональный;
- `runtime` не читает storage напрямую.

### Locks и identity

- session lock — `hellen-runtime` (один agent cycle/compaction/branch switch
  на сессию); `hellen-harness` сессиями не управляет;
- Agora — namespace, регистрация типов, mutation/rev/CAS и короткие lock;
- storage — финальный CAS/append-only/физический lock;
- identity из вызова: runtime → user; hellen-harness → session/agent;
  agent.tool → agent/tool; Agora нормализует в `CommandContext`.

### Pins и notes

- Pin — пользователь, Note — агент;
- user: CRUD pins, read/clean notes, не пишет notes;
- agent: CRUD notes, read pins, не пишет pins;
- session-scoped, не сжимаются, переживают смену ветки;
- memory block после raw tail: system → summary → tail → pins/notes →
  current prompt; сортировка priority/order/created_at;
- workspace notes отдельно, не автоматически в контексте;
- cross-session только явный attach/copy с provenance.

### Tooling

- `hellen-omicron` возвращён в карту как tooling-узел: шаблон
  структуры/этики кода, generator/check; не runtime.

### AxisLar review

- сохранить axes/facets/sparsity/reference/owners/rev/artifacts/query;
- изменить глобальную schema на TypeConfig с пользовательскими осями;
- добавить actor ACL и immutable/append-only;
- см. `design/product/axislar-review.md`.

### Ядро объектов

- `alphabet` — словарь Address/Provenance/Kind/Capability;
- `axis` — обработка объектов/фасетов/фильтров/сортировок;
- `storage` — физическое хранилище: объекты, ревизии/CAS/lease,
  append-only constraints; плагинов не знает;
- `storage → axis → alphabet`.

### Agora = archive engine

- Agora — archive engine и хост `archive.type` плагинов;
- принимает команды, валидирует объекты/связи, import/export, scopes;
- зависит от storage;
- не знает LLM и не импортирует `hellen-harness`;
- старого read-only Agora-шлюза больше нет; read-only = scope клиента.

### Архив как контейнер (ADR-0012/0013)

- канонический тип сессии `hellen.session`; `hellen.agent` — legacy-тип
  чтения до opt-in миграции; каталог `hellen.archive`/`archive_card` — в
  резервном системном catalog archive (не внутри архива, не рекурсивен);
- `Archive` — контейнер с `archive_id`, `primary_type_id`, `type_bindings`;
  может владеть объектами нескольких типов; `ArchiveTypeConfig` per
  `(archive_id, type_id)`;
- identity объекта — `(archive_id, kind, id)`; id уникален в архиве и не
  переиспользуется; kind принадлежит одному типу;
- любой объект может быть родителем: `core.parent` — multi-DAG (multiple
  parents/корни ок, self/циклы запрещены, кросс-архивный parent явный);
  доменные `turn_parent`/`parent_session` остаются отдельными осями;
- ссылки: `ref_class: hard|soft`, `archive_scope: same|any|list`,
  `on_delete: restrict|cascade|set_null|retain`; удаление — tombstone,
  входящие ссылки сохраняются как `target_deleted`, restore возвращает
  `resolved`; `restrict` default для hard/parent;
- query по умолчанию ограничен архивом; cross-archive query/traversal —
  явный scope + ACL; hidden target → `unavailable` без утечки;
- import/export/relocation сохраняют identity/ссылки или явно remap/
  unresolved; миграция `hellen.agent`→`hellen.session` — backup/dry-run/
  rollback + alias-map; disabled type сохраняет объекты, блокирует запись.

### Ledger и bridge удалены

- `hellen-ledger` и `hellen-bridge` в целевой модели отсутствуют;
- append-only — условие типа архива и актора;
- ревизии/CAS/lease — storage;
- `Turn` неизменяем;
- агент: read session + append turn; не меняет настройки/старые turn-ы;
- agent tool: edit других архивов по scope; в `archive.type.agent` только
  append dynamic turns;
- user: меняет название/настройки сессии/model profile; не перезаписывает
  turn-ы;
- проверка в archive engine/storage/типе, не в коде агента.

### Сессии = archive.type: hellen.session (legacy hellen.agent)

- Session, Participant, Exchange, Turn, Step, ToolCall, Approval, Pin,
  Summary, CompactionCheckpoint, ModelProfile, ProjectRef;
- `archive.type` описывает набор object kinds, осей, связей, шаблонов,
  views/projections; не выбирает физический backend;
- `archive.type: hellen.session` (legacy `hellen.agent`) не импортирует
  `hellen-harness`;
- `hellen-harness` зависит от agora и archive.type: session/legacy agent;
- один дистрибутив может содержать два entry point; без агента оба не
  устанавливаются.

### Модели

- `hellen.model` — плагин поведения: complete/stream/tools/usage/tokenizer/
  context_window/max_output + UI schema параметров;
- `ModelProfile` — объект archive.type: hellen.session (legacy agent):
  provider/model, параметры, capability snapshot, `credential_ref`;
- секреты — в keychain, не в архиве;
- пользователь выбирает модель/параметры через runtime → hellen-harness
  (capabilities/validation) → agora (user actor) → storage;
- агент читает профиль, но не меняет его;
- модель недоступна — fail closed.

### Tools и workspace

- `hellen.tool(archive)` → agora API;
- `hellen.tool(workspace)` → workspace roots;
- workspace — внешний проект; в archive.type: agent хранится ProjectRef/
  метаданные, а не копия кода и не `.lar/.dsh`;
- внутренние заметки — объекты архива.

### Контекст

- окно X:Y:Z, дефолт 70:15:15; b1=X жёлтое, b2=X+Y красное, Z резерв;
- send: `context + prompt <= b2` и `+max_output <= window`;
- компакция только пользователем; система не сжимает;
- `prefix:tail = X:Y` от текущего контекста; округление по exchange;
- summary ≤70% prefix (сжатие ≥30%);
- static: пороги работают, per-pair dyn нет, лимита компакций нет;
- sealed prefix view-only;
- exchange = user + все steps/tools/approvals + финальный ответ;
- graceful stop: per-step guard, сигнал «без tools», tool_choice=none,
  budget_exhausted, финальный ответ без молчаливой обрезки.
- turn-инъекции (ADR-0011): durable inbox `queued` → неизменяемый
  `Step(kind=user_input)` в активном agent Turn на безопасной точке; не
  top-level Turn; hard interrupt закрывает Turn `interrupted/partial`,
  недоставленное остаётся в inbox для следующей попытки;
- Turn статусы: `complete|partial|interrupted|failed` + `finish_reason`;
  отсутствие финального ответа — пустой `text` у не-`complete` Turn;
  закрытые partial/interrupted/failed входят в raw/выжимки со статусом,
  открытый Turn не сжимается и не seal-ится;
- производные записи (ADR-0011): `SummaryArtifact` (manual/attach),
  `DynSummary` (range/Exchange, owner/branch, `source_mode`, `source_hash`,
  `supersedes`, `status`; raw источник), `CompactionCheckpoint` (sealed
  prefix по exchange, mode-эффективный вход);
- dynamic: active DynSummary/range + raw tail; static: без авто-dyn,
  range только artifact/attach; смена mode не ретроактивна, checkpoint
  привязан к mode;
- multi-agent (ADR-0011): участники/owner `shared|participant:<id>`,
  shared timeline vs private run'ы, раздельные DynSummary/checkpoint и
  ветки; private не попадает в shared summary/compaction; один активный
  agent run на сессию (turn-taking); subagent-сессии (`agent.spawn`)
  остаются отдельными сессиями;
- текущий код (2026-12-26): `DynTurn`/`DynSummary` уже range/owner/status,
  `write_summary` ручной сохранён + opt-in auto DynSummary; `Participant`,
  `TurnStatus`, `Step(kind=user_input)`, durable inbox (runtime JSON),
  `CompactionCheckpoint`, participants/invocations UI — реализованы.
  Осталось: `InboxItem` в archive kind, транзакционный ack, parallel
  participants/lease, часть multi-agent owner/stale проверок, auto-summary
  inline latency/job, нет mutation/delete sealed checkpoint и DOM/SSE-панелей.

### Редактирование архива

- ручное редактирование — runtime write API → agora; Agora не read-only;
- агент — опциональный путь через tool, тот же сервис/policy/audit;
- Turn не редактируется; правка = ветка;
- заметки/метаданные — ревизии;
- SummaryArtifact не мутируется: новая версия с supersedes;
- CompactionCheckpoint не редактируется;
- импортированный источник immutable;
- scopes `archive.read`/`archive.write`, audit `archive.edit`.

### Сценарии

10 сценариев — в `USE_CASES.md`.

### DSH

- наблюдение: DSH сжал контекст ~750k → 160k (~75%);
- auto-compaction у DSH есть; точный порог неизвестен.

## Открытые вопросы

Подробная расшифровка — `design/OPEN_QUESTIONS.md`.

1. static-память персонажа после сжатия.
2. archive.type ABI: schema/templates/views/projections/versioning.
3. Template safety без JS.
4. Skill tree export/datapack.
5. Права агента-писателя: tools/write-scopes/approvals.
6. Боты: токены/scopes/identity/session mapping/remote relay.
7. Черновик при красном и смена ветки.
8. Media/blob storage.
9. Уведомления: SSE/polling/push.
10. Audit изменяемых настроек: ревизии storage или отдельная audit-таблица.
11. Порог auto-compaction DSH.

## Следующие шаги

- Синхронизировать карту и legacy-доки с `ARCHITECTURE.md`.
- Storage + archive.type: agent/notes.
- Headless runtime + auth/scopes.
- Summary/compaction, editor.
- Первый бот `hellen-tg-agent`.
