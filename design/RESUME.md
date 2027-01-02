# RESUME / checkpoint после сжатия контекста

Обновлено: 2026-12-15. Это короткая точка входа; канонические детали — в
`ARCHITECTURE.md`, `PACKAGING.md`, `IMPLEMENTATION.md`, `OPEN_QUESTIONS.md`.

## Что читать первым

1. `design/RESUME.md` — этот файл.
2. `design/ARCHITECTURE.md` — итоговая 4-кластерная модель.
3. `design/PACKAGING.md` — пакеты, namespace, retired/rename.
4. `design/IMPLEMENTATION.md` — что уже сделано по коду и что дальше.
5. `design/OPEN_QUESTIONS.md` — что решаем сейчас / что позже.
6. `design/product/contract-details.md`, `facet-types.md`,
   `object-model.md`, `agents.md`, `context-compaction.md`,
   `model-provider-plugin.md`, `local-vlm-image.md`.
7. `design/architecture/map.json` + `README.md` — карта.

## Текущие решения (кратко)

- 4 кластера: alphabet/axis/storage; agora/archive.type;
  harness/model/tool/workspace; runtime/clients.
- `hellen-axis` — обработка осей; `hellen-storage` — физическое хранилище;
  `hellen-agora` — archive engine (не legacy read-only gateway).
- Сессии — `archive.type: agent` (Session/Exchange/Turn/Step/Pin/Note/
  Summary/CompactionCheckpoint/ModelProfile/ProjectRef/ToolEffect/Agent).
- `hellen-harness` — бывший `hellen-agent` (agent loop/orchestration,
  model/tool plugin host); `hellen-agent` retired.
- `hellen-runtime` — composition root/service, единый API; клиенты
  подключаются, runtime не запускается клиентом вне native bundle.
- `ledger` и `bridge` удалены из целевой модели и код-путей; пакеты
  retired/архивированы; `hellen-ledger`/`hellen-bridge` не использовать.
- `archive.type` объекты равноправны; ядро не знает Session/Turn special
  cases; namespace first-party `hellen.*`, third-party свой ecosystem prefix.
- Все поля — facets; scalars нет. Date — UTC ms; multi поддержан;
  reference targets canonical; kind policies (append_only/immutable/delete).
- Role (LAR+persona), Profile (tools/context/architecture, видим), Model
  (provider/model/params/credential, скрыт backend). Текущий RoleSpec ещё
  содержит legacy `model`; полный split — следующий слой.
- Compaction: X:Y:Z = 70:15:15; b1=70, b2=85; send guard; только
  пользователь; sealed prefix; static без лимита компакций.
- Pins/notes session-scoped, не сжимаются; Dyn — `hellen.agent.summary`
  (summary_kind=dyn) в archive storage.
- ADR-0011: turn-инъекции — `InboxItem` → `Step(kind=user_input)` в
  активном Turn'е (не top-level Turn); Turn статусы
  `complete|partial|interrupted|failed`; range `DynSummary` (целые Turn'ы,
  owner/branch/source_hash) vs `CompactionCheckpoint` (sealed prefix по
  exchange); multi-agent shared/participant owner/visibility и раздельные
  выжимки/компакция. Текущий код (2026-12-26): Turn lifecycle, Participant,
  range/owner DynSummary, CompactionCheckpoint, durable runtime inbox,
  `agent.invoke` и opt-in auto DynSummary реализованы; остались
  InboxItem-в-архив/транзакционный ack, parallel participants/lease,
  mutation/delete sealed checkpoint, часть source_hash/stale и UI SSE/DOM.
- ADR-0012/0013: канон типа сессии `hellen.session` (legacy `hellen.agent`);
  каталог `hellen.archive`/`archive_card` вне архива; архив — контейнер
  нескольких типов, identity `(archive_id, kind, id)`, `core.parent` DAG,
  reference classes hard/soft + `archive_scope`/`on_delete`, tombstone/
  restore, cross-archive query только явный + ACL, opt-in миграция с
  alias-map.
- Pending publishers на PyPI: `hellen-harness`, `hellen-storage` (созданы
  пользователем); `hellen-agora` — тот же проект; `hellen-harness`/
  `hellen-storage` ещё не публиковались; тегов/релизов не было.

## Состояние репозиториев (на момент обновления)

```text
hellen-docs     a3f828e docs: capture UI product backlog and ideas
hellen-harness  645c0ed feat: feed image tool results back to VLM
hellen-runtime   94bf388 fix: include sibling packages in sidecar build
hellen-agora     a27accd refactor: retire legacy Agora read-only provider path
hellen-storage   adbc098 feat: add content-addressed blob storage API
hellen-ui        4827c04 fix: restore prototype shell matrix (rail | main | session-panel)
hellen-desk      c9a1c6f release: desk 0.3.0 with UI three-mode shell
hellen-axis      94daaf8 docs: update storage legacy shim status
hellen-alphabet  60176fc feat: namespaced Kind identifiers
```

GitHub-репозитории `hellen-ledger` и `hellen-bridge` архивированы; локальные
каталоги оставлены как история. `hellen-agent` переименован в
`hellen-harness` (GitHub remote тоже).

## Что уже сделано по коду

### База

- `hellen-alphabet`: namespaced Kind.
- `hellen-axis`: DateValue/date query; AxisDefinition metadata; KindPolicy;
  namespaced IDs; legacy storage shim помечен.
- `hellen-storage`: отдельный проект; порт, contract-kit, Memory/JSON/SQLite,
  StorageResolver, тесты.
- `hellen-agora`: ArchiveTypeManifest/Registry/Engine; validation/actors/
  scopes/disabled; manifest axes + kind policies sync в storage; ArchiveApi;
  legacy AgoraApi/IProvider/PluginRegistry удалены; legacy read-only path retired.

### hellen-harness

- role/profile/model DTO; identity integration; lease keeper/heartbeat;
  orchestration service; archive.type agent manifest (13 kinds incl. `agent`
  checkpoint, axes policies); ArchiveSessionStore/ArchiveSessionLog; dyn in
  archive storage; DTO/helpers extracted from ledger; shared ArchiveEngine.
- Tool plugin layer `hellen.tool`: ToolSpec/Manifest/Call/Result/Context;
  ToolRegistry discovery `hellen.tool`; ToolDispatcher scopes/policy/approval/
  audit; EchoTool.
- Model plugin layer `hellen.model`: ModelManifest/Profile/Registry/
  EchoModelProvider; ModelBinding.profile; HttpModelProvider (OpenAI-compatible
  HTTP, stream, usage, tools/tool_calls, OpenAI-safe aliases, api_key redacted).
- Minimal ToolLoop sync+stream; SessionService.send/send_stream wiring;
  ToolStreamEvent/StreamEvent; steps persisted as `hellen.agent.step`;
  builtin ArchiveTool + WorkspaceTool; approval gate (per-call metadata);
  HTTP approval_id/409 flow; AgentStore persistence (agent/inbox/result/report);
  stream tool loop + approval flow; HTTP model provider.
- Known: step input/output JSON default=str; streaming fatal errors don't save
  agent turn/steps; no incremental tool-call args; no production `hellen.model`
  entry point yet.

### hellen-runtime

- worker/event loop; SessionLeaseManager; runtime lease backend shared with
  harness; RuntimeApi unified API:
  - health/capabilities/ready;
  - sessions/chat (sync + SSE stream tool loop/approval), agents (persistent),
    approvals (per-call metadata/principal), roles CRUD, line/range summaries,
    archive entities, events SSE, model-settings;
  - per-client token registry/scopes (sessions/agents/approval/archive/events/
    roles/model/settings);
  - agent persistence via ArchiveStore; runtime archive/agent HTTP servers
    removed (unified API only); archive alias/legacy cleanup;
  - HTTP model configuration via env/args/model.json 0600 (restart required);
  - RuntimeEventBus/SSE; UI served via unified runtime_url.
- Known: lease/agent async task state after restart; model settings live apply
  not implemented; GET model-settings shows persisted not effective override;
  api_key plaintext in 0600 file; tools setting doesn't rebuild registry.

### hellen-ui

- Fully on unified runtime API (no archive backend/agora/legacy agent path);
- sessions/chat/stream, approvals metadata/decisions, agents list+cards, tool
  steps in history, runtime SSE events, debounced reloads;
- role editor (create/update RoleSpec), model settings panel (api_key hidden,
  restart notice);
- JS node tests + pytest; no DOM/headless tests; one approval banner only;
  approvals list not shown; N+1 `/steps`.

## UI product backlog

- `design/product/ui-product-backlog.md` — сбор сырых идей пользователя и
  продуктовых зон (агенты/архив/редактор/approvals/изображения).
- Прототип `design/prototype` — источник interaction/visual logic; не отдельный
  продукт. Следующий UI-этап: перенести оболочку/логику в `hellen-ui`,
  сохранить глобальную логику и заменить mock на runtime API.

## Что сейчас в работе / следующий шаг

- Локальный VLM + SDXL scenario — будущий, не начат:
  multimodal ContentBlocks, blob API storage, local VLM provider, image.edit
  tool, GPU/model manager (см. `design/product/local-vlm-image.md`).
- Role/Profile/Model split (RoleSpec больше не должен хранить model в идеале).
- UI approvals queue/list, batch `/steps`, DOM tests.
- Production `hellen.model`/`hellen.tool` entry points (HttpModelProvider
  сейчас доступен через resolver/runtime config, не entry point).
- Release: bump metadata, tag, publish `hellen-harness`/`hellen-storage` после
  pending publishers; обновить `ECOSYSTEM`/PYPI docs; sidecar rebuild.

## Известные ограничения / риски

- Lease in-memory в runtime/harness; не переживает рестарт.
- Restored long-lived agent не имеет orchestrator handle; mailbox/async state
  не восстанавливается; stale running → stopped.
- ArchiveSessionStore history/list_steps/list_dyn сканируют entities; нужен
  query/index.
- Approval context-only legacy сохраняется; per-call metadata добавлена.
- `ArchiveApi`/Agora read-only; `archive.write` scope зарезервирован.
- UI EventSource через proxy; нет replay/Last-Event-ID.
- Runtime model settings требуют restart; секрет в model.json 0600.
- `hellen-storage` extraction: legacy axis storage shim ещё в axis до
  полной чистки; bridge/ledger локальные каталоги оставлены историей.
- `hellen-ledger`/`hellen-bridge` PyPI проекты retired; имена не
  переиспользовать.
- Sidecar build (`build/`, `dist/`) требует пересборки после cleanup.
- DeepSeek/DSH bridge 15-минутный лимит — ограничение адаптера, не target.

## Как отслеживать последний синхронизированный вариант

Запусти:

```bash
~/Projects/Hellenic/hellen-docs/scripts/status.sh
```

Скрипт показывает head-коммит и dirty-state каждого репозитория и версии UI/desk.
Канонический checkpoint — этот `RESUME.md`; последние изменения — в
`IMPLEMENTATION.md` и `git log` соответствующих репозиториев.

## Как быстро проверить состояние

```bash
cd ~/Projects/Hellenic
for d in hellen-docs hellen-harness hellen-runtime hellen-agora hellen-storage hellen-ui hellen-axis hellen-alphabet; do
  echo "## $d"; git -C "$d" status --short | head -5; git -C "$d" log --oneline -1
done
```

Тесты по проектам:

```bash
cd ~/Projects/Hellenic/hellen-harness && .venv/bin/python -m pytest -q
cd ~/Projects/Hellenic/hellen-runtime && .venv/bin/python -m pytest -q
cd ~/Projects/Hellenic/hellen-agora && .venv/bin/python -m pytest -q
cd ~/Projects/Hellenic/hellen-storage && .venv/bin/python -m pytest -q
cd ~/Projects/Hellenic/hellen-ui && .venv/bin/python -m pytest -q
```


## Handoff 2026-12-28 (после 0.4.6)

Текущие head-коммиты:

```text
hellen-docs     395b499 docs: browser pinning proxy d4b6cf4
hellen-harness  d4b6cf4 feat: add browser DNS pinning proxy
hellen-runtime  568043d fix: harden notes owner validation for active agent participants
hellen-agora    13fedb5 fix: allow additive archive axis vocabulary evolution
hellen-storage  9c0ef39 feat: add blob inventory, stats and GC
hellen-ui       541d109 release: UI 0.4.1 notes panel
hellen-desk     c34a114 docs: record 0.4.6 hashes
```

Что уже есть:

- tool contract: observation store/atomic write, audit fail-closed/best-effort,
  output_schema, idempotency cache, spill_ref/runtime blob sink,
  annotations/parallel_safe/max_result_bytes, quotas/concurrency, token
  truncation, grants/escalation;
- tools: workspace, web.fetch/search, image.read, shell.exec/jobs,
  browser + DNS pinning proxy, MCP stdio/HTTP/TLS/OAuth/proxy/resources/prompts/
  SSE server requests, LSP, agent.invoke, desktop tool family + X11;
- shell sandbox: bwrap home masking/cap-drop/userns, seccomp BPF, modes
  read-only/workspace-write/danger-full-access, rlimits;
- multi-agent: participants, turn owner/sender, durable inbox + safe-point
  user_input, invocations, interruptible agent wait, owner-scoped
  dyn/summary/compaction, auto DynSummary, notes/private memory;
- runtime: unified API/SSE/configs, shell jobs API, blob stats/GC, compaction
  events, notes API, turn lifecycle/participant serialization;
- UI: 3-column shell, approvals, participants/@mentions, inbox, invocations,
  compactions, shell jobs, notes, turn lifecycle, model/dyn settings;
- storage/agora: blob GC, additive axis vocabulary migration (old data_dir
  from pre-0.4.1 starts on 0.4.1+);
- релизы: desk 0.4.6, AppImage `Hellen-0.4.6.AppImage`.

Следующие шаги (если контекст сброшен):

1. UI: правая панель параметров во всех 3 режимах (в работе `runtime-clients`),
   доработка Архива/Редактора.
2. shell: Landlock (сейчас bwrap+seccomp+rlimits+modes).
3. browser: pinning proxy уже есть; residual QUIC/WebRTC/direct sockets.
4. MCP: HTTP/2 (сейчас HTTP/1.1 proxy/TLS/OAuth/SSE).
5. multi-agent: parallel per-participant leases; durable ack/InboxItem
   archive; run-complete top-level Turn.
6. UI DOM/E2E; release 0.4.7 после накопленных изменений.


## ADR-0012..0015 (архив как система)

- ADR-0012: каталог архивов `hellen.archive/archive_card`; `hellen.agent` →
  `hellen.session` (legacy read-path, opt-in migration).
- ADR-0013: архив-контейнер нескольких типов, ObjectRef
  `(archive_id,kind,id)`, parent DAG, hard/soft refs, on_delete/tombstones,
  default archive-scope query, cross-archive ACL, import/export/relocation.
- ADR-0014: values/terms/objects/schema; не все оси reference;
  controlled vocabulary Terms, axis `value_kind`, schema/value/creation/
  traversal barriers против рекурсии.
- ADR-0015: vectors/embeddings — derived artifacts + rebuildable sidecar
  index, не оси/объекты; model_key/source_hash/chunks/ACL/hybrid search.
- План: `design/product/archive-system-plan.md` (этапы A–H).


## Handoff 2026-12-30 (после 0.4.27)

Текущие head-коммиты:

```text
hellen-docs     d2df5ad docs: release 0.4.27
hellen-harness  252f989 feat: rename canonical archive type to hellen.session
hellen-runtime  538ba7c chore: use UI 0.4.13
hellen-agora    ed9eace feat: add archive bundle export/import/relocation
hellen-storage  8a71176 feat: mirror QueryResult keys/archive scope in storage
hellen-ui       05ccbba release: UI 0.4.13 editor rename/delete
hellen-desk     cdea03b docs: record 0.4.27 hashes
hellen-axis     53ce265 feat: add canonical keys and archive scope to QueryResult
```

Полный test sweep перед handoff: alphabet/axis/storage/agora/harness/runtime/UI —
все passed (harness 1 opt-in X11 skip); UI node 42 tests.

Что уже реализовано по archive system (ADR-0012..0015):

- archive_id metadata + composite key storage partition Memory/Json/Sqlite;
- ObjectRef/ArchiveId/ArchiveCard + canonical URI;
- hellen.archive catalog manifest/service + runtime `/api/v1/archives`;
- UI Archive catalog cards/filters/editor/SSE/stats refresh/export/import;
- archive-scoped entities API/UI + restore/delete entity UI;
- canonical hellen.session type (legacy hellen.agent schema additive preserved);
- reference policies hard/soft + on_delete restrict/retain/set_null/cascade;
- cross-archive references + cross-archive on_delete safety;
- core.parent DAG validation;
- tombstone restore + runtime restore/delete endpoints;
- QueryResult canonical keys/archive scope;
- vectors: EmbeddingRef, IVectorIndex, ExactVectorIndex, artifact builder,
  archive-scoped similar_to, runtime vector/entity similarity API/UI;
- Editor read-only/write workspace API + UI (save/CAS/new file/rename/delete);
- archive allowlist ACL for runtime tokens;
- archive bundle export/import/relocation + runtime endpoints/cards/UI.

Известные остатки:

- DOM/E2E tests (browser automation) — не добавлены;
- multi-agent parallel per-participant leases / durable InboxItem archive;
- Landlock for shell (bwrap+seccomp+rlimits уже есть);
- MCP HTTP/2;
- cross-archive parent (core.parent SAME only);
- vector ANN/persistent index, multi-embedding candidate indexing;
- ArchiveCatalog/Storage filters Python-side; per-request scoped engines;
- final manual E2E/release notes (user deferred UX/manual).


## Handoff 2026-12-31 (после 0.4.30)

- релиз 0.4.30: UI 0.4.15, desk 0.4.30, capabilities=40;
- полный test sweep: все репозитории passed; UI 48 pytest (7 Firefox E2E) +
  node 42;
- Firefox E2E: geckodriver 0.37.1 + Firefox 160;
- ARCHIVE plan statuses updated: A/B/C/D/F done; E/G/H partial residuals:
  cross-archive query API, ANN/live index, final manual E2E; separate backlog:
  parallel participant leases, Landlock, MCP HTTP/2.


## Handoff 2027-01-01 (после 0.4.43)

- релиз 0.4.43: UI 0.4.19, desk 0.4.43, capabilities=41;
- все suite passed: UI 58 pytest (17 Firefox E2E) + node 42; runtime 249;
  storage 170; axis 224; agora full; harness full (1 opt-in X11 skip);
- geckodriver 0.37.1 + Firefox 160; browser E2E via stdlib WebDriver;
- manual E2E checklist расширен Archive/Editor/Notes (hellen-desk/MANUAL_E2E.md);
- выполнено: archive_id partition, catalog, session type, refs/on_delete/
  tombstones/purge/GC, parent DAG cross-archive, graph API/UI cross-archive,
  import/export/UI, vector indexes/rebuild/object binding, runtime ACL,
  Editor workspace CRUD/save/rename/delete, cross-archive query UI, browser
  hardening args, 17 Firefox E2E.
- осталось: multi-agent parallel per-participant leases; Landlock; MCP HTTP/2;
  vector live write-through/ANN/re-embedding/GC; desktop macOS/Windows;
  shell PTY/stdin/persistent jobs; final manual E2E/UX.


## Handoff 2027-01-02 (после 0.4.46)

- релиз 0.4.46: UI 0.4.19, desk 0.4.46, capabilities=41;
- full sweep passed: alphabet/axis/storage/agora/harness/runtime/UI
  (harness 1 opt-in X11 skip; UI 58 pytest incl 17 Firefox E2E + node 42);
- lease lanes: manager/runtime API/harness Lease/ArchiveSessionLog/
  SessionLeaseKeeper/SessionService send/stream/regenerate; scheduler/run
  tracker still serialized;
- implemented since 0.4.43: shell one-shot stdin, cross-archive query UI,
  browser pinning hardening args, lease lanes/wiring, artifact GC, batch
  tombstone GC, entity purge API, cross-archive graph API/UI, entity sorting,
  manual E2E checklist.
- remaining backlog: parallel scheduler/run tracker; Landlock; MCP HTTP/2;
  vector live write-through/ANN/re-embedding/GC; desktop macOS/Windows;
  persistent shell stdin/PTY; final manual E2E/UX.


## Handoff 2027-01-03 (после 0.4.49)

- релиз 0.4.49: UI 0.4.19, desk 0.4.49, capabilities=41;
- full sweep passed: alphabet/axis/storage/agora/harness/runtime/UI
  (harness 1 opt-in X11 skip; UI 58 pytest incl 17 Firefox E2E + node 42);
- завершено с 0.4.46: Landlock write-only shell layer (auto/required/off,
  helper/probe/degrade); stream task-scoped run context; parallel participant
  invocation scheduler + InboxRunTracker lanes; harness lease lane wiring;
  shell one-shot stdin.
- осталось: MCP HTTP/2; vector live write-through/ANN/re-embedding/GC;
  desktop macOS/Windows; persistent shell stdin/PTY; final manual E2E/UX.


## Handoff 2027-01-04 (после 0.4.54, перед возможным context reset)

Актуальные head-коммиты/состояние:

```text
hellen-docs     3c152f4 docs: release 0.4.54
hellen-harness  44b8db2 feat: add embedding provider contract and hash fallback
hellen-runtime  a677253 feat: add entity embedding generation endpoint
                (ВНИМАНИЕ: на момент записи runtime-impl работает над live
                 vector index update в /embed; файлы
                 hellen_runtime/api.py, hellen_runtime/archives.py,
                 tau/test_runtime_entity_embed.py могут быть dirty)
hellen-agora    a633fbd feat: execute delete plans as atomic batch when available
hellen-storage  ab7536e feat: add provider_id to embeddings and vector index keys
hellen-ui       f59c828 test: cover agent chat, settings and notes E2E
hellen-desk     7bed2fc docs: record 0.4.54 hashes
hellen-axis     8b00ed0 feat: support chunk embedding roles in similar_to
hellen-alphabet 60176fc feat: namespaced Kind identifiers
```

Текущий релиз: **0.4.54** (UI 0.4.19, capabilities=41).

Что сделано по search/embedding плану (ADR-0016 / search-plan.md):

- SQLite FTS5 text index: unicode61 BM25 + trigram, snippets, archive/axes
  scope, builder searchable axes, runtime optional text_index_path + search/
  rebuild, stale/tombstone filtering, dedup per entity, limit after filter;
- hybrid FTS+vector endpoint `/archives/{id}/search/hybrid` с RRF;
- embedding provider contract (`EmbeddingModelSpec`, Request/Batch/Result,
  IEmbeddingProvider, HashEmbeddingProvider non-semantic fallback, registry);
- entity embedding generation `/archives/{id}/entities/{entity}/embed`:
  hash/default provider, searchable facets text, artifact+Derivation+entity CAS,
  custom provider registry;
- provider_id в EmbeddingRef/vector index key, SQLite migration, provider
  isolation; tombstones excluded from vector/text builders;
- vector index optional path/rebuild endpoint; text index optional path/rebuild
  endpoint; runtime text/tombstone filtering.

Что осталось:

- runtime live vector index update при `/embed` (в работе runtime-impl);
- HNSW ANN adapter (exact/SQLite exact сейчас);
- real local/remote embedding model adapters (hash provider — только fallback);
- MCP HTTP/2;
- desktop macOS/Windows;
- persistent interactive shell stdin/PTY (one-shot stdin в shell.exec/job_start
  уже есть);
- vector live write-through для внешних записей / re-embedding job / GC;
- final manual E2E/UX.

Проверки перед handoff (до незакоммиченного runtime-impl):

- alphabet/axis/storage/agora/harness/runtime/UI suites passed;
- UI 61 pytest (41 + 20 Firefox E2E), node 42.


## Handoff update: live vector index update completed

- `hellen-runtime` `8306dd0` feat: live-update vector index after entity embed;
  dirty/working state from earlier handoff resolved;
- `/embed` now returns indexed/warning and updates configured vector index;
- runtime suite 277 passed, mypy 133; commit pushed.
- still remaining: normalized parity on rebuild, stale tombstone entries until
  rebuild, HNSW, real embedding providers, MCP HTTP/2, desktop/persistent PTY,
  final manual E2E/UX.


## Handoff 2027-01-05 (после 0.4.56)

- релиз 0.4.56: UI 0.4.19, desk 0.4.56, capabilities=41;
- full sweep passed: alphabet/axis/storage/agora/harness/runtime/UI
  (harness 2 skips: X11 opt-in, sentence_transformers optional; UI 61
  pytest incl 20 Firefox E2E + node 42);
- search/embedding stack:
  - SQLite FTS5 unicode61/BM25 + trigram, text index runtime API/rebuild,
    stale/tombstone filtering/dedup;
  - vector provider_id index key, SQLite migration, object binding;
  - hybrid FTS+vector RRF endpoint;
  - HashEmbeddingProvider, HTTP embedding provider, LocalSentenceTransformer
    provider (lazy optional);
  - runtime embedding config HTTP/local, `/embed` generation + live vector
    index update;
  - runtime config/rebuild for vector/text indexes; provider_id/tombstones.
- remaining: HNSW ANN; MCP HTTP/2; desktop macOS/Windows; persistent shell
  stdin/PTY; final manual E2E/UX; real sentence_transformers smoke/setup.


## Handoff 2027-01-05 (после 0.4.57, context reset check)

Актуальные head-коммиты:

```text
hellen-docs     8805d3e docs: release 0.4.57
hellen-harness  2754fcd feat: add interactive stdin stream for shell jobs
hellen-runtime  1662751 feat: expose shell.job_input capability and job stdin metadata
hellen-agora    a633fbd feat: execute delete plans as atomic batch when available
hellen-storage  ab7536e feat: add provider_id to embeddings and vector index keys
hellen-ui       f59c828 test: cover agent chat, settings and notes E2E
hellen-desk     ac76cf4 docs: record 0.4.57 hashes
hellen-axis     8b00ed0 feat: support chunk embedding roles in similar_to
hellen-alphabet 60176fc feat: namespaced Kind identifiers
```

Текущий релиз: **0.4.57** (UI 0.4.19, capabilities=41).

Добавлено после 0.4.56:

- interactive shell job stdin без PTY:
  - `BwrapSandbox.run_stream(stdin_queue=...)`, pipe остаётся открытым до EOF;
  - `JobManager interactive_stdin/stdin_open`, `input`/`finish_stdin`;
  - `shell.job_input` tool (data/eof), owner/session isolation;
  - `ShellJob.has_stdin/stdin_open`, runtime shell capabilities/metadata.
- В работе `agent-orchestration` (на момент handoff): basic PTY mode
  (`pty: bool`, `script -qefc`, tests real bwrap); возможно dirty harness.
- Ещё осталось: PTY resize/termios, HNSW ANN, MCP HTTP/2, desktop
  macOS/Windows, final manual E2E/UX, real sentence_transformers smoke.

Проверки после 0.4.57 (до PTY-агента):

- harness suite passed (2 skips: X11 opt-in, sentence_transformers optional);
- runtime suite passed; mypy harness 267 / runtime 136;
- UI 61 pytest (41 + 20 Firefox E2E), node 42.


## Handoff 2027-01-05 (после 0.4.60, full sweep)

- релиз 0.4.60: UI 0.4.19, desk 0.4.60, capabilities=41;
- full sweep passed: alphabet/axis/storage/agora/harness/runtime/UI
  (storage 1 skip hnswlib; harness 2 skips X11 opt-in/sentence_transformers;
  UI 61 pytest incl 20 Firefox E2E + node 42);
- added since 0.4.56:
  - interactive shell job stdin + PTY basic (script), shell.exec pty;
  - HTTP shell job input endpoints;
  - HNSW optional adapter in storage (not resolver/runtime wired; real hnswlib
    skip/unverified);
  - shell job metadata pty/has_stdin/stdin_open.
- remaining: runtime HNSW wiring/real hnswlib verification; PTY resize/termios/
  raw; MCP HTTP/2; desktop macOS/Windows; final manual E2E/UX; real
  sentence_transformers smoke.


## Handoff 2027-01-05 (после 0.4.64, full sweep)

- релиз 0.4.64: UI 0.4.19, desk 0.4.64, capabilities=41;
- full sweep passed: alphabet/axis/storage/agora/harness/runtime/UI
  (storage skip unavailable hnswlib branch because hnswlib installed; harness
  skips X11 opt-in/sentence_transformers optional; UI 61 pytest incl 20
  Firefox E2E + node 42);
- added since 0.4.60:
  - HNSW adapter + numpy fix + real hnswlib smoke + runtime HNSW backend;
  - runtime HNSW tuning (M/ef_construction/ef_search/exact_scan_threshold);
  - PTY geometry/raw initial options for shell.exec/job_start;
  - hnswlib/numpy packaged in sidecar/spec;
- remaining: dynamic PTY resize/termios API; MCP HTTP/2; desktop
  macOS/Windows; final manual E2E/UX; real sentence_transformers smoke.


## Handoff 2027-01-05 (после 0.4.66, full sweep)

- релиз 0.4.66: UI 0.4.19, desk 0.4.66, capabilities=41;
- full sweep passed: alphabet/axis/storage/agora/harness/runtime/UI
  (storage skip unavailable hnswlib branch; harness skips X11 opt-in/
  sentence_transformers optional; UI 61 pytest incl 20 Firefox E2E + node 42);
- added since 0.4.64:
  - product PTY helper (separate control fd) + script fallback;
  - dynamic PTY resize/termios (tool + HTTP endpoints) + pty_backend metadata;
  - real helper tests bwrap/landlock/seccomp/timeout/kill/interactive;
  - packaged sidecar verified contains pty_helper/landlock_helper and HNSW.
- remaining: MCP HTTP/2; final manual E2E/UX; optional light ONNX embedding
  provider; packaged end-to-end PTY job via runtime HTTP (harness real tested).


## Handoff 2027-01-06 (после 0.4.70, full sweep)

- релиз 0.4.70: UI 0.4.19, desk 0.4.70, capabilities=41;
- full sweep passed: alphabet/axis/storage/agora/harness/runtime/UI
  (storage skip unavailable hnswlib branch; harness 3 skips X11 opt-in/
  sentence_transformers optional/onnxruntime optional; UI 61 pytest + node 42);
- technical additions since 0.4.66:
  - MCP HTTP/2 transport + pooling/multiplexing + stream/idle tuning;
  - ONNX embedding provider contract + runtime config;
  - testing taxonomy split: `design/TESTING.md`, `design/technical-e2e.md`;
  - headless packaged smoke now creates agent session/message/history;
  - helper/landlock/hnswlib/numpy/h2 packaged in sidecar.
- remaining technical: real ONNX model/onnxruntime smoke; search/embedding
  live/incremental updates for external writes; packaged end-to-end PTY job via
  runtime HTTP; MCP HTTP/1.1 pooling/health; optional compaction/GC.
- user E2E/UX deferred to alpha stage (`hellen-desk/MANUAL_E2E.md`).


## Handoff 2027-01-06 (после 0.4.74, full sweep)

- релиз 0.4.74: UI 0.4.19, desk 0.4.74, capabilities=41;
- full sweep passed: alphabet/axis/storage/agora/harness/runtime/UI
  (storage skip unavailable hnswlib branch; harness 3 skips X11 opt-in/
  sentence_transformers/onnxruntime optional; UI 61 pytest + node 42);
- added since 0.4.70:
  - placeholder/stub audit cleanup (`design/product/placeholder-audit.md`);
  - text index lifecycle sync (delete/restore/purge/import);
  - vector index lifecycle sync (best-effort rebuild);
  - MCP HTTP/1.1 keep-alive connection pooling;
- remaining technical: packaged PTY job via runtime HTTP; real ONNX/ST model
  smoke; direct storage mutation index sync; optional compaction/GC.


## Handoff 2027-01-06 (после 0.4.77, full sweep)

- релиз 0.4.77: UI 0.4.19, desk 0.4.77, capabilities=41;
- full sweep passed: alphabet/axis/storage/agora/harness/runtime/UI
  (storage skip unavailable hnswlib; harness skips X11/sentence_transformers;
  UI 61 pytest + node 42);
- added since 0.4.74:
  - text + vector lifecycle sync and direct storage-decorator sync;
  - real ONNX generated-model smoke with tokenizers1.x/numpy unwrap fixes;
  - MCP HTTP/1.1 pooling;
- remaining technical: packaged PTY job via runtime HTTP; optional compaction/GC;
  MCP health/extra tuning; real sentence_transformers weights (optional).


## Alpha preparation status (2027-01-06)

- backend freeze documented in `design/product/alpha-readiness.md`;
- backup/export/import tests run; performance baseline script
  `hellen-desk/scripts/bench-headless.mjs` added; security review recorded;
- packaged PTY tool-path e2e still pending approval/tool-path decision;
- next focus: UX redesign / user E2E after technical freeze.


## Handoff 2027-01-06 (Phase 1/2 plugins, context-reset safety)

Текущие head-коммиты:

```text
hellen-docs     fb91b98 docs: NoteLink entities 5c03604
hellen-harness  f4fb068 feat: inject archive context metadata into ToolLoop
hellen-runtime  61a61e9 feat: wire first-party hellen-media plugin into runtime and sidecar
hellen-agora    af433d7 feat: add template-defined dynamic kinds first slice
hellen-storage  3b9a82d fix: make HNSW label handling numpy-safe
hellen-ui       455a563 fix: remove placeholder editor context markup
hellen-desk     2174c2f test: add packaged notes tool-path smoke
hellen-axis     8b00ed0 feat: support chunk embedding roles in similar_to
hellen-alphabet 60176fc feat: namespaced Kind identifiers
hellen-notes    5c03604 feat: add NoteLink entities to notes apply_import
hellen-media    5b3fa0a feat: add ffmpeg thumbnail extraction for media
```

Текущий релиз: **0.4.82** (UI 0.4.19, capabilities=42).

Сделано после 0.4.79:
- ADR-0017 tool plugin archive-type gating + runtime diagnostics;
- dynamic kinds in Agora (`hellen.notes.character` etc);
- new repo `hellen-notes`:
  - plugin skeleton TemplateSpec/DynamicKindSpec/Template/NoteLink/TemplateApplication;
  - dry-run Obsidian importer, apply importer (templates/dynamic notes/body+legacy_source artifacts, idempotent, reference/copy none? notes body only);
  - NoteLink entities + link resolution/update;
  - `hellen.notes.tools` (find/read/list_templates/create/update/import_obsidian);
  - runtime wired + packaged sidecar metadata;
- new repo `hellen-media`:
  - manifest hellen.media (photo+video together, 27 axes);
  - dry-run Media importer + path rules;
  - apply_import copy/reference/dedup, original artifacts;
  - ffprobe probe enrichment + ffmpeg thumbnails;
  - `hellen.media.tools` (find/read/import);
  - runtime wired + packaged sidecar metadata;
- ToolLoop context_metadata archive_engine/archive_storage injection;
- packaged smoke scripts:
  - `smoke-headless.mjs` session create/message/history;
  - `smoke-pty-tool-e2e.py` fake model PTY tool path;
  - `smoke-media-tool-e2e.py` fake model media import/find;
  - `smoke-notes-tool-e2e.py` fake model notes import/find; Book1 real smoke 155 notes/36 templates;
- real media dry-run counts 1183 video/155 photo; real Book1 notes apply in-memory 191 source + 325 links.

Next technical:
- notes template application/render/version migration;
- media unsorted/agent flow/UI;
- notes/media UI archive/editor;
- unified UX/user E2E (after backend scenario hooks);
- optional HNSW/ONNX/MCP tuning/GC.

Known caveats:
- `hellen-notes`/`hellen-media` now have GitHub remotes origin/main (created 2027-01-06);
- runtime optional hnswlib/h2 venv packages may need reinstall after `uv sync`;
- media full 8.5GB apply not run (dry-run + fixture/packaged smoke only);
- notes body stored as artifact, links only plan entries, no missing_anchor;
- notes/media tools require archive_engine/archive_storage context (ToolLoop/build_runtime injects now).


## Handoff update (0.4.82, real pilots)

- latest release 0.4.82; heads:
  - docs 1fb443a, harness f4fb068, runtime 61a61e9, agora af433d7,
    storage 3b9a82d, ui 455a563, desk 2174c2f, axis 8b00ed0,
    alphabet 60176fc, notes 5c03604, media 5b3fa0a.
- packaged smoke scripts in hellen-desk/scripts:
  - smoke-headless.mjs (session create/message/history);
  - smoke-pty-tool-e2e.py (fake-model PTY tool path);
  - smoke-media-tool-e2e.py (fake-model media import/find);
  - smoke-notes-tool-e2e.py (fake-model notes import/find; real Book1).
- real media pilot subset on packaged 0.4.82: 2 videos VT Unknown + 2 photos
  PTR Nature -> 4 media entities photo+video, original/thumbnail/probe.
- Book1 packaged notes smoke: 155 notes, 36 templates, dynamic kinds.
- config/status script includes hellen-notes/hellen-media; repos now have origin remotes.
- next: notes template apply/render/version migration; media unsorted/agent UI;
  notes/media UI; session topics/no-cwd; unified UX.


## Handoff 2027-01-06 (после 0.4.84, full sweep)

- релиз 0.4.84: UI 0.4.19, desk 0.4.84, capabilities=42;
- full sweep passed: alphabet/axis/storage/agora/harness/runtime/notes/media/UI;
  storage skip unavailable hnswlib branch; harness 2 skips X11/ST;
- added since 0.4.80:
  - notes plugin: apply imports, NoteLink entities, tools find/read/create/
    update/import_obsidian, runtime/sidecar wiring, packaged Book1 smoke;
  - media plugin: dry-run importer, apply copy/reference/dedup, ffprobe
    enrichment, thumbnails, tools find/read/import/update, runtime/sidecar
    wiring, packaged real media pilot;
  - ToolLoop context archive_engine/storage;
  - session topics/pinning backend + runtime API;
  - real media pilot subset 4 files; Book1 packaged notes smoke 155/36.
- remaining: no-workspace sessions/character ACL; notes template render/migration;
  media unsorted/agent UX; notes/media UI; unified UX/user E2E.


## Handoff 2027-01-06 (0.4.85)

- release 0.4.85 (UI 0.4.19, desk 0.4.85, capabilities=42);
- harness 3279412 no-workspace cwd=None; runtime d0b22cf HTTP no-workspace API;
- notes/media remotes origin/main created and pushed; docs ad5ac64;
- next: character archive-only ACL/policy, notes template render/version,
  media unsorted/agent UI, UI/UX redesign + user E2E.


## Handoff 2027-01-06 (0.4.86)

- release 0.4.86 (UI 0.4.19, desk 0.4.86, capabilities=42);
- harness 3427fcc archive policy; notes 033a3e7 write ACL; runtime 724a223
  role policy API; template applications 6f50893;
- packaged notes smoke fixed to exclude template_application from note count;
- next: notes template renderer/export, media unsorted/agent UI, character UI,
  unified UX/user E2E.


## Handoff 2027-01-06 (0.4.87)

- release 0.4.87 (UI 0.4.19, desk 0.4.87, capabilities=42);
- notes export/tool 2a7360d/46b9ef2; media export/tool 4cdc514/5bdcdf6;
- notes 58 tests, media 48 tests; packaged smokes passed;
- next: template renderer/migration, media unsorted/agent UI, character UI/UX,
  unified user E2E.


## Handoff 2027-01-06 (0.4.88)

- release 0.4.88 (UI 0.4.19, desk 0.4.88, capabilities=42);
- notes template render/migration preview c238e4c + template tools 86e2af2;
- packaged media unsorted agent smoke c93369c;
- next: UI/UX redesign & user scenario E2E; template migration apply/rollback;
  character UI/topics rail; media/notes archive UI.


## Handoff 2027-01-06 (0.4.89)

- release 0.4.89 (UI 0.4.19, desk 0.4.89, capabilities=42);
- notes missing-anchor 31dbbe0, migration apply/rollback 9bed6a2;
- media ACL 2d92286; packaged unsorted smoke; h2? see status;
- next: UI/UX redesign & user E2E; notes.create schema/template description
  cleanup; generic archive ACL hardening; template migration persist/UI.
