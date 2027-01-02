# Первый кодовый срез: runtime-owned lease + event loop + API

Основано на плане `runtime-clients` и текущем коде `hellen-runtime`/
`hellen-harness`. Это временный срез до перехода на storage/archive.type;
не фиксирует legacy ledger/Agora как целевую архитектуру.

## Текущее состояние / что осталось (сводка по ADR-0005..0011, 2026-12-26)

Сверено с последними коммитами `hellen-harness` (`650ab90`),
`hellen-runtime` (`4384db2`), `hellen-ui` (`5078de1`) и
`hellen-storage` (`9c0ef39`); детали и ограничения — в ADR и записях
ниже.

- **Tool contract (ADR-0005).** P0a сделан. P0b частично: `description_required`
  и reserved `description`, redacted audit input + durable JSONL sink,
  in-memory quota/rate/concurrency, token-aware result truncation,
  grants/deny-cache/escalation caps, fail-closed shell/bwrap. Осталось:
  полная observation policy (сейчас `_observed` per-instance в
  `WorkspaceTool`, read-before-write только у edit/apply_patch,
  `workspace.write` без наблюдения/атомарности, нет матрицы
  create/delete/move/symlink/binary/spill и общего store); fail-closed
  видимость опасных семейств/capability-gating; audit fail-closed для
  опасных / best-effort для read; `spill_ref`/artifact (сейчас JSON-превью
  без spill); `output_schema`/annotations/`parallel_safe`/`max_result_bytes`;
  enforcement `idempotent`; runtime/UI-настройка token-бюджета.
- **MCP (ADR-0006).** Реализованы stdio и HTTP/Streamable HTTP,
  resources/prompts content tools, `mcp.<server>.<tool>` с hash-suffix,
  allowlist fail-closed, metadata/redaction, runtime config/lifecycle.
  Осталось: OAuth; HTTP/1.1 без HTTP/2/proxy/custom CA; server-initiated
  SSE requests; HTTPS-тест; `trusted`-метка не ослабляет политику (адаптер
  всегда untrusted/`EXECUTE`/approval); stdio metadata может раскрывать
  пути; base64 content не декодируется и не проходит secret-redaction;
  нет allowlist list/UI.
- **LSP.** `lsp.query` (stdio): definition/references/hover/diagnostics/
  workspace symbols, workspace confinement, timeout/cancel/cleanup,
  runtime-конфиг `lsp_server`. Осталось: только stdio, один явный
  (доверенный) сервер, timeout оставляет сервер, metadata path/секреты,
  нет UI и мультисерверной конфигурации.
- **Shell jobs / bwrap hardening (ADR-0007).** `shell.exec` fail-closed,
  env scrub, workdir confinement, process-group kill; bwrap hardening
  (tmpfs home/root, re-bind workspace, cap-drop, userns fallback);
  `shell.job_*` с owner/session isolation, runtime HTTP API и UI-панель.
  Осталось: нет Landlock/seccomp/rlimits; режимы `read-only`/
  `workspace-write`/`danger-full-access` не реализованы (runtime только
  `off|bwrap`); fallback без cap-drop/userns возможен с warning; macOS/
  Windows unavailable; нет PTY/stdin; jobs in-memory и теряются при
  reopen/restart; probe на каждый вызов; owner filter не per-principal,
  command/cwd раскрываются.
- **Web / browser (ADR-0008).** `web.fetch` SSRF-safe (redirect revalidation,
  pinned IP, лимиты), `web.search` injectable provider; browser direct
  Playwright с allowlist/SSRF/route guard и runtime-конфигом. Осталось:
  `web.fetch` не регистрируется в `build_runtime`/runtime; allowlist-first
  approval/grant по хосту не реализован (`requires_approval=False`,
  статические `allowed_hosts`, `http` в schemes по умолчанию); нет
  model-facing untrusted-маркера; поисковый provider не выбран и не
  конфигурируется в runtime/UI; web spill/token-бюджет; browser DNS
  pinning/async DNS и полноценный API/UI.
- **Blob GC.** `hellen-storage` stats/list_refs/gc с `protected_hashes` и
  `dry_run`, tombstone/atomic delete; runtime API stats/gc со scopes
  `blobs.read/write/admin`, dry-run по умолчанию. Осталось: нет
  автоматических GC roots/refcount/TTL (protected передаёт вызывающий),
  нет cross-process GC lock, legacy store no-op, `blobs.write` допускает
  реальный GC при `dry_run=false`, нет UI.
- **Multi-agent / inbox / participants / invocations (ADR-0011).**
  Реализованы `Participant` model/store/API/UI roster/@mentions,
  owner-scoped Turn/DynSummary/Pin, durable runtime inbox JSON
  (`queued|pending|delivered|cancelled`, claim/ack/reconcile, targeted),
  safe-point `user_input` Steps, `agent.invoke` с durable scheduler и
  idempotent recovery, UI invocations/compaction panels. Осталось:
  `InboxItem` пока runtime JSON sidecar, не archive kind; ack не
  транзакционен с archive; queued после `complete` не превращается в
  top-level Turn (расходится с ADR); нет параллельных run'ов/
  per-participant lease; private memory права/UI; часть owner/disabled
  проверок мягкая; invocation partial/failed не ретраятся, scheduler
  polling 50ms; нет пагинации/SSE/DOM-тестов.
- **Auto DynSummary.** Opt-in генератор в harness и runtime (model-backed,
  model.json/env/UI-настройки), только для `complete` turn'ов, inline под
  lease, raw fallback при сбое. Осталось: inline latency, sync-timeout
  поток может продолжить работу, настройки требуют restart, raw prompt
  включает tool args/output, нет отдельного job/бюджета/наблюдаемости
  стоимости; participant auto summary — private.
- **UI panels.** Есть participants/@mentions, inbox/inline user_input,
  invocations, compactions, shell jobs, dyn summary settings, turn
  lifecycle badges, approvals queue. Осталось: у части панелей нет SSE-
  обновлений (shell jobs/compactions), нет пагинации, эвристический парсер
  prefix в compaction, нет DOM-тестов и часть fallback-путей.

## Порядок

1. **Один runtime event loop.**
   - сейчас agent HTTP использует `ThreadingHTTPServer` + `asyncio.run` на
     запрос — long-lived задачи так жить не могут;
   - runtime получает выделенный asyncio loop/worker;
   - HTTP handler только submit coroutine в loop.

2. **Runtime-owned SessionLeaseManager.**
   - lock на сессию, не на runtime;
   - один активный agent cycle/compaction/branch switch;
   - heartbeat (ttl/3), TTL 60–120s, продление на длинном turn;
   - `409 session_busy`/`lease_lost`, статус lease;
   - убрать/поглотить старый ledger-lease: не два независимых lock.

3. **Единый runtime API.**
   - `/health` (без auth), `/api/v1/capabilities`;
   - `Authorization: Bearer`, `X-Hellen-Api: 1`;
   - sessions/agents/projects/approvals/SSE;
   - `api_url`, `instance_id`, `api_version`, `capabilities` в ready JSON;
   - agent/Agora/UI внутренние порты не отдавать.

4. **Agents API (первый in-memory registry).**
   - `POST /agents` (mode subagent|long_lived, parent, role, profile,
     project, cwd, task, timeout);
   - `send/status/list/inbox/wait/stop`;
   - `agent_id`/`session_id`/`run_id`/status;
   - parent/child scope subset; result in inbox/SSE, не авто в parent
     context;
   - handles in-memory — временно; персистентность после archive.type: agent.

5. **ProjectScope.**
   - project/cwd subset validation;
   - per-session lock, не project lock;
   - это пока не filesystem ACL; не обещать sandbox.

6. **DSH bridge — temporary adapter.**
   - не держать HTTP 15 минут;
   - `start` быстрый, `wait` bounded, фоновая задача runtime;
   - обрыв bridge не убивает long-lived; idempotency key;
   - 15min/750k — наблюдение bridge, не архитектура;
   - runtime сам управляет turn timeout в целевой модели.

## Чего не делать в первом срезе

- не переписывать storage/archive.type/Agora;
- не тащить in-memory handles в финальный контракт;
- не считать project/cwd ACL;
- не строить UI агентов/проектов до API;
- не фиксировать DSH timeout в архитектуре.

## Тесты

- два concurrent send в одну сессию: один 409;
- fake turn >60s с heartbeat;
- DSH 15min simulation: wait bounded, run жив;
- subagent parent/child scope;
- bridge disconnect: long-lived жив;
- auth/scopes, 403/404/409/lease_lost;
- ready JSON/health/capabilities.

## Модульные первые срезы (планы агентов)

### `hellen-harness` (agent-orchestration)

1. Identity integration: `beta/public/identity.py` resolver legacy role →
   `AgentRole`/`SessionProfile`; новый prompt path без `model:`; reexports.
   — **сделано**, коммит `c91a424`.
2. Lease keeper/heartbeat: `ISessionLog.heartbeat`, `SessionLeaseKeeper`,
   `SessionService` lease TTL + heartbeat — **сделано** (`48949d9`).
3. Parent session + orchestration DTO/service: `spawn/start/send/status/
   wait/stop/review`, in-memory handles — **сделано** (`b021866`).
4. Bootstrap/AgentRuntime wiring — **сделано** там же; tools/HTTP — позже.
5. `hellen-harness` AXIS_CONTRACT 11 — **сделано** (`e31f985`).

### `hellen-axis`/`hellen-alphabet` (axis-storage)

1. `DateValue`/`AxisKind.DATE`, namespaced Kind/axis, AxisDefinition
   metadata (display/required/unit), codec/validation/tests — **сделано**
   (`hellen-axis 518c932`, `hellen-alphabet 60176fc`, contract 10;
   `hellen-harness 2ba7fdc` synced).
2. `KindPolicy`/`StorageSchema.kind_policies`, append_only/immutable/delete
   enforcement, contract bump — **далее**.
3. Только потом — `ArchiveTypeManifest`, Agora, actor/ACL.

### `hellen-runtime` (runtime-clients)

1. Dedicated asyncio event loop — **сделано** (`94fe8d9`, `RuntimeWorker`).
2. `SessionLeaseManager` + heartbeat — **сделано** (`94fe8d9`); один lease
   ещё не объединён с agent.
3. Runtime API `/health`, `/capabilities`, `/api/v1`, ready JSON — **сделано**
   (`075c5bb`): health/capabilities/lease endpoints, additive ready JSON.
4. Agents API (in-memory) + ProjectScope; DSH bridge — временный adapter —
   **далее**.

Осталось после `94fe8d9`: объединить runtime lease с `SessionService`
lease (heartbeat/TTL 900), перевести agent HTTP на runtime-loop, добавить
ready `api_url`/health/capabilities, agents API + ProjectScope.

**Правило:** не начинать tools/UI поверх неработающего runtime loop/lease.

## Следующий крупный трек

- Пересоздать `hellen-agora` как archive engine (namespace/manifest/types/
  storage/actors), старый read-only шлюз — legacy.
  - **Сделано (skeleton)**: `a6da0a7` — manifest, registry, engine facade,
    axis storage adapter, bootstrap, tests.
  - **Сделано (validation/actors)**: `5dbf891` — manifest/kind/axis checks,
    CommandContext/scopes, append/delete, disabled lifecycle, tests.
  - **Далее**: persistence/TypeConfig/actor authentication, policy transfer
    из manifest в storage schema, read-scopes.
- После `storage`/`archive.type: agent` перевести agent/runtime и удалить
  `hellen-ledger`/`hellen-bridge` из продукта.
- PyPI: pending publishers не нужны; `hellen-agora` перевыпускается под тем
  же именем; ledger/bridge — retired, без новых релизов.


## Решения по пакетам (2026-12-15)

- `hellen-agent` переименован в `hellen-harness` (import `hellen_harness`); GitHub remote переименован.
- `hellen-storage` — отдельный проект; `hellen-axis` не знает физическую
  реализацию storage; `storage` зависит от axis/alphabet; Agora — от storage.
- `hellen-agora` сохраняет имя; старый read-only API — legacy.
- Новые PyPI pending publishers: `hellen-storage`, `hellen-harness`.
- `hellen-agent` (старый), `hellen-ledger`, `hellen-bridge` — retired.


## hellen-storage (new project)

- Создан `~/Projects/Hellenic/hellen-storage` (package `hellen_storage`).
- `9059fd6`: storage port (`IStorageEngine`/`IReferenceIndex`/`ISimilarityIndex`/
  `IEntitySource`) + compatibility adapter к текущему `hellen-axis`.
- `30475d1`: contract-kit + MemoryStorage перенесены в storage; 23 tests.
- `d8c8c0e`: JSON/SQLite + codec перенесены в storage; 25 tests.
- `hellen-harness` `e36d393` и `hellen-agora` `1460e26`: переключены на
  `hellen_storage` port/resolver.
- `hellen-axis` `94daaf8`: legacy storage shim статус; код пока остаётся.
- Проверки: storage 25, harness, agora, axis — зелёные.
- Remote/PyPI/pending publisher — ещё не настроены.
- `hellen-axis` пока содержит физические реализации; adapter временный.


## archive.type: agent manifest

- `hellen-harness` `786aa86`: entry point `hellen.archive.type = hellen.agent`
  + минимальный `ArchiveTypeManifest` (session/exchange/turn/step/pin/note/
  summary/compaction_checkpoint/model_profile/project_ref).
- Тест загрузки через Agora `ArchiveTypeRegistry` проходит.
- `hellen-agora` `d8efaa7`: manifest axes/kind_policies + sync в
  StorageSchema; canonical axes/kind policies применяются storage.
- `hellen-harness` `87d1bc3`: 11 kinds + 84 axes + kind policies;
  `tool_effect`; sync через Agora проверен.
- Harness всё ещё на legacy ledger/runtime; миграция на ArchiveEngine/storage —
  следующий шаг.


## Archive-backed SessionStore

- `hellen-harness` `4cd5f4d`: `ArchiveSessionStore` поверх
  `ArchiveEngine` + `hellen_storage` (memory/JSON roundtrip).
- Session/Turn -> canonical `hellen.agent.*` axes; parent_session reference;
  history ordering; manifest sync; tests.
- Пока не подключён к `SessionService`/bootstrap; ledger остаётся источником.
- Следующий шаг: `ArchiveSessionLog`/адаптер ISessionLog или перенос
  SessionService; затем ledger/bridge retirement.


## ArchiveSessionLog

- `hellen-harness` `4219ae7`: `ArchiveSessionLog` implements `ISessionLog`
  over `ArchiveSessionStore`.
- create/session/sessions/read/append_turn; in-memory lease/dyn (temporary).
- `read` synthetic LogRecord compatible with turns_from.
- Не подключён к SessionService/bootstrap; ledger остаётся default.
- Следующий шаг: переключить SessionService/bootstrap на ArchiveSessionLog,
  затем удалить ledger/bridge.


## Default runtime on archive session log

- `hellen-harness` `8edc779`: bootstrap/SessionService/RangeSummaryService
  переключены на ArchiveEngine + ArchiveSessionStore + ArchiveSessionLog;
  LedgerSessionLog/Ledger больше не в default path.
- `862080b`: исправлен порядок list_sessions по provenance времени создания.
- `dyn` пока sidecar `dyn.json`; lease in-memory; ledger DTO импорты остаются.
- Все harness tests проходят; mypy 133 files.
- Следующий шаг: перенести dyn/lease в archive type/runtime, вынести DTO из
  hellen_ledger, затем удалить ledger/bridge.


## dyn через archive storage

- `hellen-harness` `ef50322`: `dyn.json` sidecar удалён; DynTurn хранится
  как `hellen.agent.summary` (summary_kind=dyn) через ArchiveEngine/storage.
- `ArchiveSessionStore.append_dyn/list_dyn`; `ArchiveSessionLog.dyn/write_dyn`;
  тесты memory/JSON + reopen.
- Lease остаётся in-memory; `read()` не включает dyn; list_dyn/history
  сканируют entities; covers_from/to 0-based positions.


## Harness DTO extraction

- `hellen-harness` `f7a23a4`: Session/Turn/DynTurn/Lease/LogRecord/Budget/
  ContextMode/ids/helpers перенесены из hellen-ledger в harness.
- Прямых импортов hellen_ledger в harness больше нет; direct dependency
  удалена. Транзитивно ledger ещё через agora→bridge.
- Legacy LedgerSessionLog удалён; lease in-memory; dyn/archive path.


## Runtime lease backend integration

- `hellen-harness` `dae98f1`: `ISessionLeaseBackend` optional; ArchiveSessionLog
  delegates acquire/heartbeat/release; fallback in-memory.
- `hellen-runtime` `cb49821`: RuntimeLeaseBackend + build_runtime lease_backend;
  runtime API and harness share SessionLeaseManager.
- Runtime full tests: 11 passed, 1 failed — legacy Agora `build_api(ledger_root)`
  read path не видит archive sessions (harness now archive storage).
- Следующий срез: ArchiveApi поверх ArchiveEngine для runtime/UI archive.


## Runtime archive path on ArchiveEngine/ArchiveApi

- `hellen-harness` `cf71232`: build_runtime accepts shared archive_engine.
- `hellen-runtime` `a6b6cd9`: runtime builds shared ArchiveEngine/storage
  (harness manifest), serves ArchiveApi via archive_http; old build_api/serve_agora
  removed from runtime path; no hellen_ledger/hellen_bridge imports.
- runtime tests: 12 passed (test_runtime_health_and_archive fixed).
- UI proxy receives archive_url; legacy Agora write/provider endpoints gone
  from runtime path.
- Next: remove legacy hellen-agora API/provider code and retire
  hellen-ledger/hellen-bridge packages/deps; auth/runtime loop for archive HTTP.


## Legacy Agora read-only path retired

- `hellen-agora` `a27accd`: removed AgoraApi/http_api/http_server,
  build_api, PluginRegistry/IProvider/AgoraResolver/builtin ledger provider,
  old tests; removed hellen-bridge dependency; new ArchiveApi/ArchiveEngine/
  ArchiveTypeRegistry/ArchiveHandler remain.
- agora: 42 tests passed, mypy 81, import-linter.
- runtime: 12 passed with new archive path.
- Legacy hellen-bridge/hellen-ledger packages still exist but no longer
  transitive via agora; retire them next.


## Runtime bridge/ledger retirement

- `hellen-runtime` `f53bdc1`: runtime pyproject/spec/scripts/uv.lock больше не
  содержат hellen-bridge/hellen-ledger; mypy 15 files, pytest 12 passed.
- Build artifacts требуют пересборки sidecar.


## Harness/runtime retirement cleanup

- `hellen-harness` `78c8b14`: pyproject/uv.lock/docs cleaned of
  hellen-ledger/hellen-bridge; mypy 135 files, pytest/import-linter/uv lock pass.
- `hellen-runtime` `f53bdc1`: runtime pyproject/spec/scripts/uv.lock cleaned;
  mypy 15, pytest 12 pass.
- Product code paths no longer depend on ledger/bridge; packages remain as
  legacy/retired and need final metadata/GitHub/PyPI retirement.


## Runtime Agents API

- `hellen-runtime` `7fc217a`: AgentService + `/api/v1/agents` endpoints
  (create/list/get/inbox/send/wait/stop); modes subagent/long_lived/reviewer;
  project/cwd subset validation; bearer/X-Hellen-Api; basic scopes via
  X-Hellen-Scopes; wait bounded 60s; runtime tests 16 passed, mypy 17.
- Handles/inbox in-memory; subagent/reviewer POST sync; cwd validation records
  requested cwd but orchestrator child inherits parent cwd; per-client tokens later.


## hellen.tool plugin layer

- `hellen-harness` `eb451df`: ToolSpec/ToolManifest/ToolCall/ToolResult/
  ToolContext/ITool + ToolRegistry discovery `hellen.tool` + ToolDispatcher
  scope/policy/approval/audit/handler.
- Builtin EchoTool tests; no production tools/entry point; input_schema/timeout/
  idempotent пока metadata; policy/approval minimal; audit in-memory.
- Next: model tool loop + archive/workspace tools + policy/approval integration.


## hellen.model plugin layer

- `hellen-harness` `da87f3f`: ModelManifest/ModelProfile/IModelProvider/
  ModelRegistry discovery hellen.model + EchoModelProvider; ModelBinding.profile;
  contract gate/rejected;
- no production entry point; echo provider not wired into SessionService/tool loop;
- tokenizer metadata only; model loop not integrated.


## Minimal model/tool loop

- `hellen-harness` `0b9af2e`: ResponderReply.tool_calls + ChatRequest.tools/tool_results;
  ToolStep/ToolLoopResult; ToolLoop with model→tools→results→final, max iterations,
  timeout; EchoTool; tests success/multi/deny/approval/error/limit/timeout.
- Пока не подключён к SessionService/stream/runtime; шаги не сохраняются в archive.


## ToolLoop wired into SessionService.send

- `hellen-harness` `374a5de`: build_runtime optional model_provider/tool_dispatcher/
  tool_loop; SessionService.send uses ToolLoop when present, IResponder fallback;
  ChatResult.tool_steps/tool_loop/tool_calls/tool_results.
- ToolStep/ToolCall пока не в archive storage; stream/edit/regenerate fallback.
- next: persist ToolStep/ToolCall via ArchiveSessionStore.


## ToolStep persisted in archive storage

- `hellen-harness` `771e83a`: `hellen.agent.step` axes + ArchiveSessionStore
  append_steps/list_steps; ArchiveSessionLog methods; SessionService.send
  saves steps after agent turn; AgentRuntime.steps; tests memory/JSON/reopen.
- step_input/output JSON default=str; no own step id exposed; no transaction
  turn+steps; stream/edit/regenerate not yet; list_steps scans entities.


## Model/tool registries in build_runtime

- `hellen-harness` `582accb`: build_runtime discover_plugins/model_registry/
  tool_registry; EchoModelProvider/ToolRegistry/ToolLoop wiring; fallback
  IResponder when plugin mode off; tests.
- Runtime/UI/agora/axis/storage untouched; runtime still needs pass
  discover_plugins or registries explicitly.


## Runtime plugin discovery

- `hellen-runtime` `6253fe1`: build_runtime(discover_plugins=True) when no
  explicit responder; Ready/RuntimeInfo/models/tools; capabilities models/tools;
  /api/v1/capabilities additive models/tools; tests echo model/tool loop.
- Runtime 17 tests passed, mypy 18 files.
- Snapshot at bootstrap; only builtins currently; custom responder disables
  discovery.


## Per-client tokens/scopes

- `hellen-runtime` `133875e`: RuntimeTokenRegistry + ClientToken scopes;
  Bearer auth resolves token→scopes; X-Hellen-Scopes no longer elevates;
  capabilities returns client_id/principal/scopes; master token compat;
  tests 19 passed, mypy 20.
- Token store in-memory; approval scope reserved; exact scopes.


## Builtin archive/workspace tools

- `hellen-harness` `1d365bf`: ArchiveTool (get/list/search, archive.read) and
  WorkspaceTool (workspace.read/write, write requires approval, path confinement);
  fallback ToolRegistry includes Echo/Archive/Workspace; ToolLoop tests.
- Runtime plugin discovery now sees archive/workspace/echo; test updated
  (`hellen-runtime`).


## Approval API

- `hellen-runtime` `ec8a5fb`: ApprovalService + /api/v1/approvals
  list/get/approve/deny; scopes approval/approval.read/approval.write;
  401/403/404/409 mapping; capabilities approvals; tests 22 passed.
- API only reads/decides; approval request creation remains harness/agent;
  decided_by still "user"; no consume/UI yet.


## Approval gate in ToolDispatcher

- `hellen-harness` `a8e6289`: HarnessApprovalGate over ApprovalRepository;
  ToolContext role/project/context_mode/approval_id; SessionService.send
  approval_id; fallback dispatcher with gate; workspace.write approval flow
  end-to-end (request→approve→consume→write).
- Approval DTO unchanged; context-level approval not per tool/call; consume
  before handler; stream/edit/regenerate not wired.


## HTTP approval flow

- `hellen-harness` `da1a79f`: send accepts optional approval_id; ApprovalRequiredError
  → 409 approval_required with approval_id/status; ChatRequest.approval_id;
  tests end-to-end workspace.write approve→retry.
- user-turn on failed send remains; stream unchanged; approval context-scoped.


## Runtime sessions/chat API

- `hellen-runtime` `c45bdf1`: unified /api/v1/sessions endpoints
  (list/create/get/history/line/read/steps/messages), scopes sessions.read/write,
  approval_id, ChatResult/tool_steps/tool_loop, error mapping; tests 25 passed,
  mypy 24.
- POST messages sync; no SSE/streaming; read=history alias; steps str output.


## Runtime EventBus + SSE

- `hellen-runtime` `91585dd`: RuntimeEventBus pub/sub, bounded queue/drop;
  GET /api/v1/events SSE, heartbeat, scope events.read; events approvals/
  agents/sessions; tests 28 passed, mypy 26.
- In-memory no replay; slow clients drop; message text in session.message_sent;
  approval.created only API path; no streaming POST.


## Streaming chat endpoint

- `hellen-runtime` `cd9a48f`: POST /api/v1/sessions/{id}/messages/stream
  SSE message.start/delta/done/error; sessions.write; timeout 60s; disconnect
  cleanup; capabilities sessions.stream.
- Stream path uses responder/send_stream, not ToolLoop; approval_id →
  stream_approval_unsupported; no replay/resume; errors after SSE HTTP 200.


## Streaming ToolLoop

- `hellen-harness` `bafdca7`: StreamChunk.tool_calls; ToolStreamEvent;
  ToolLoop.stream/run_stream with delta/tool_call/tool_result/done/error;
  max_iterations/timeout/approval error; tests.
- SessionService.stream/runtime stream ещё не подключены к streaming ToolLoop;
  streaming steps не сохраняются в archive; incremental tool-call deltas нет.


## Streaming ToolLoop wired to SessionService.send_stream

- `hellen-harness` `15e1cae`: StreamKind tool_call/tool_result/error;
  send_stream optional approval_id/tool_loop; mapping and steps after DONE;
  AgentRuntime.stream approval_id/tool_loop; HTTP SSE new events; tests
  approval flow/disconnect/fallback.
- On streaming ERROR agent-turn/steps not saved; pre-tool delta not in history;
  runtime stream still needs update to use new harness support.


## Runtime streaming ToolLoop/approval flow

- `hellen-runtime` `4b7d296`: /messages/stream uses AgentRuntime.stream with
  tool_loop/approval_id; SSE message.tool_call/tool_result/error; approval.created
  event; removed stream_approval_unsupported/headers; tests 34 passed, mypy 27.
- Sync /messages unchanged; fallback without tool_loop no tools; approval retry
  creates new user turn (harness behavior).


## UI migration to unified runtime API

- `hellen-ui` `ec9a6dc`: static api.js → runtime sessions/chat/stream/approvals/
  events/entities; server proxy unified runtime + archive; legacy fallback for
  line/range-summaries.
- `hellen-ui` `1ba5344`: version 0.2.0.
- `hellen-runtime` `41f8ce4`: runtime passes runtime_url/legacy_agent_url to UI.
- `hellen-runtime` `4a15f6e`/`2783579`: pin hellen-ui 0.2.0, editable source,
  mypy path; runtime tests 34 passed.
- Legacy fallback: POST /line/range-summaries via legacy_agent_url; UI roles via
  entities kind=role; SSE EventSource proxy; tool events not rendered.


## UI legacy fallback removed

- `hellen-ui` `ef8a556`/`137c50c`: runtime roles/line/range-summaries endpoints;
  removed legacy_agent_url/--agent/fallback/X-Agent-Api/legacy tests.
- `hellen-runtime` `eb3c855`: UI gets only agora_url/runtime_url/agent_token.
- UI server proxies /api/v1/entities to archive, rest to runtime; SSE unbuffered.
- Legacy agent_server still runs in runtime for now; UI no longer uses it.


## Legacy agent server removed from runtime

- `hellen-runtime`: runtime больше не стартует harness `serve_agent` HTTP;
  UI/клиенты используют unified RuntimeApi + ArchiveApi; harness HTTP остаётся
  только для CLI/dev.


## UI runtime SSE/tool events

- `hellen-ui` `7a0a9a2`: EventSource runtime envelope; approval/agent/session
  events update panels; streaming tool_call/tool_result rows; archive dirty
  reload; JS node tests + pytest 28.
- Tool rows only during stream; agents not loaded initially; events no debounce.


## UI agents/steps/debounce

- `hellen-ui` `44fd1f3`: listAgents on mount; stepsByTurn/tool steps in history;
  debounce session/archive reloads; JS 6 tests, pytest 28.
- N+1 /steps per turn; tool steps binding by query; no DOM tests.


## Agent persistence

- `hellen-harness` `837d94e`: kind hellen.agent.agent + axes + AgentStore
  (checkpoint/inbox/result/report) over ArchiveEngine; memory/JSON reopen tests.
- `hellen-runtime` `2869cc8`: AgentService loads checkpoints on start, persists
  create/send/status/result/stop; stale running -> stopped with interrupted
  result; restored send falls back to sessions.send; tests 39 passed.
- Checkpoint entity id agent_<agent_id>; no in-memory orchestrator handle after
  restart; list scans entities; inbox JSON default=str.


## Unified runtime archive entities

- `hellen-runtime` `4f1b6ee`: RuntimeApi serves /api/v1/entities and
  /entities/{id} over shared ArchiveEngine; archive.read scope; ETag/304;
  X-Agora-Api compatibility; runtime no separate archive server; tests 41.
- archive.write reserved; archive_http remains unused; UI still X-Agora-Api
  until migration.


## UI fully on unified runtime API

- `hellen-ui` `b1a8e81`: removed agora_url/archive backend/X-Agora-Api/--agora;
  all /api/v1/* including entities via runtime_url Bearer/X-Hellen-Api.
- `hellen-runtime` `f8b1c77`: build_app(runtime_url=api_url only).
- UI 27 tests, node 6; runtime 41 tests.
- X-Agora-Api alias in runtime and RuntimeInfo.archive_url still remain for compat.


## Legacy archive alias cleanup

- `hellen-runtime`: removed X-Agora-Api fallback, RuntimeInfo/ready archive_url,
  unused archive_http.py; tests 41 passed, mypy 30.


## Per-call approval metadata

- `hellen-harness` `db58279`: Approval optional tool_name/tool_call_id/input_hash;
  ApprovalRepository axes/request/find_pending; HarnessApprovalGate exact call
  matching; context-only legacy; AgentRuntime approve/deny principal/by; tests.
- HTTP approve/deny doesn't pass by/principal yet; runtime/UI fields next.


## Approval metadata/principal in runtime

- `hellen-runtime` `ba9e27c`: ApprovalService JSON includes tool_name/
  tool_call_id/input_hash; approve/deny pass principal/client_id to harness;
  decided_by reflects principal; tests 42.
- approval.created SSE still brief (no metadata); context-only nulls.


## UI approval metadata/decision

- `hellen-ui` `1bfe849`/`31dd103`: approval metadata (tool_name/tool_call_id/
  input_hash/session/role/cwd), decision (status/decided_by/reason), detail
  fetch fallback, stale-detail guard; JS 8 tests, pytest 27.
- One banner only; no approvals list; N+1; no DOM tests.


## HTTP model provider plugin

- `hellen-harness` `9349835`: HttpModelProvider over OpenAI-compatible
  HttpResponder; manifest/model metadata; complete/stream/count_tokens;
  api_key redacted; AgentResolver factory; tests fake HTTP server.
- tools/vision false; heuristic tokens; no entry point yet; runtime not wired.


## Runtime HTTP model configuration

- `hellen-runtime` `9cc9d09`: ModelConfig env/args HELLEN_MODEL_*;
  HttpModelProvider via AgentResolver; model_provider to build_runtime;
  ModelRegistry metadata; secrets redacted; tests 45 passed, mypy 32.
- Partial config falls back to Echo; config read at Runtime creation; range
  summaries still fallback responder.


## HTTP model provider tool calls

- `hellen-harness` `93850e0`: HttpResponder sends tools schemas, assistant
  tool_calls, tool result messages; parses non-stream/stream tool_calls;
  HttpModelProvider manifest tools=True (configurable); ToolLoop passes tool_calls
  into ChatRequest; tests fake HTTP server.
- Payload history simplified; dotted tool names may need OpenAI aliasing; stream
  tool_calls emitted at end; usage final chunk.


## OpenAI-safe tool aliases

- `hellen-harness` `e772517`: HttpResponder maps dotted/invalid tool names to
  OpenAI-safe aliases (64 chars, hash/counter collision-safe), reverse maps
  parsed tool calls; tool messages use call_id; tests workspace.write/collision/
  stream/ToolLoop.
- Alias stable per request; unknown alias/dotted return left as is.


## Role write API

- `hellen-runtime` `5df32b5`: POST/PUT /api/v1/roles with RoleSpec fields,
  validation/id_mismatch; scopes roles.read/write (+sessions.read GET compat);
  tests 47 passed, mypy 33.
- PUT full replacement; no delete/dry-run/patch; extends existence not checked.


## UI role editor

- `hellen-ui` `4956cc7`: createRole/updateRole API client; AgentPanel role
  editor form all RoleSpec fields; create POST/update PUT; validation/403 errors;
  dropdown refresh; PUT proxy; JS 9 tests, pytest 28.
- No rename/optimistic locking/DOM tests; RoleSpec still legacy role fields.


## Model settings persistence/API

- `hellen-runtime` `6405a7d`: ModelSettings/Store model.json 0600, atomic;
  GET/PUT /api/v1/model-settings; scopes model.read/write/settings.read/write;
  api_key redacted; restart_required; args > env > file > defaults; tests 51.
- Live apply not implemented; GET shows persisted not effective override; api_key
  plaintext in 0600 file; tools setting doesn't rebuild registry.


## UI model settings panel

- `hellen-ui` `c16425c`: GET/PUT /api/v1/model-settings panel; url/model/
  api_key clear/timeout/context/max/tokenizer/tools; api_key never shown;
  restart_required notice; validation/403 errors; JS 10 tests, pytest 29.
- Redacted URL not editable/clear without raw; empty numeric fields -> null 400.


## Blob storage API

- `hellen-storage` `adbc098`: BlobRef (sha256/media_type/size), IBlobStore
  put/get/has/stat/delete; MemoryBlobStore/FileBlobStore content-addressed
  blobs/<sha> bin+json, atomic 0700/0600, quotas, integrity/path checks;
  StorageResolver factories; tests 57.
- No streaming, refcount/GC, cross-process lock; strict MIME; get verifies full sha.


## Multimodal content blocks

- `hellen-harness` `5f2e384`: TextBlock/BlobRefBlock/ToolCallBlock/
  ToolResultBlock; ChatRequest.content/blocks compatibility prompt; serialization
  helpers; no base64; tests roundtrip/validation/compat.
- HTTP provider still uses legacy prompt; no vision payload; no blob existence check.


## image.edit blob tool

- `hellen-harness` `3f84bed`: ImageBackend protocol; ImageEditTool (image.edit,
  risk execute, requires_approval, scope image.edit); init blob://sha256/BlobRef,
  prompt/denoise/steps/seed; validates blob integrity; output BlobRef JSON/uri;
  optional registration via build_runtime/ToolRegistry with blob_store+backend;
  tests fake backend/MemoryBlobStore/ToolLoop/approval.
- No real Forge/SDXL adapter; only blob://<sha256>; integrity recalculates sha;
  auto registration can enable plugin mode with EchoModel.


## Forge/A1111 image backend

- `hellen-harness` `164a675`: ForgeImageBackend over /sdapi/v1/img2img;
  base64 init_images/prompt/denoise/steps/seed; parse images[0] PNG;
  ImageBackendError; api_key redacted; AgentResolver factory; fake HTTP tests.
- img2img only; PNG fixed; in-memory base64; no retry/cancel; userinfo URL not
  stripped.


## Runtime blob API/image backend

- `hellen-runtime` `190ecfe`: FileBlobStore in data_dir; POST /api/v1/blobs
  (base64+media_type, blobs.write, 10MiB), GET /blobs/{sha} bytes, GET meta;
  scopes blobs.read/write; dedupe/conflict/413; optional Forge backend env
  HELLEN_IMAGE_* passed to build_runtime => image.edit registered; tests 55.
- No streaming/delete/GC; metadata only sha/media/size; image config read at start.


## Vision input in HTTP model provider

- `hellen-harness` `f3d3ffc`: HttpResponder optional blob_store; BlobRefBlock
  validates blob and sends OpenAI image_url data URL; text+image parts; manifest
  vision true if blob_store/vision; resolver args; tests fake HTTP.
- base64 in memory; manifest.capabilities no vision; only Text/Blob blocks;
  runtime doesn't pass blob_store yet.


## Runtime vision wiring

- `hellen-runtime` `5255c4d`: ModelConfig.make_provider(blob_store) passed to
  HttpModelProvider; runtime shared FileBlobStore -> manifest.vision/ModelInfo
  vision true; /blobs + vision ChatRequest data URL; tests 57 passed.
- Vision auto-enabled with blob_store; no model_vision flag; base64 data URL;
  no runtime capability gate.


## Session turn blob attachments

- `hellen-harness` `bcf4527`: Turn.attachments BlobRef tuple; axis
  turn_attachments; send/send_stream blocks/attachments; ChatRequest blocks
  text+image; persistence/history/line; HTTP attachments/blocks; edit preserves;
  tests/JSON reopen/backcompat.
- Attachments are refs only; blob existence/integrity checked by provider;
  stored as JSON text not archive refs; edit attachment set not API.


## Runtime attachments API

- `hellen-runtime` `9342577`: /messages and /messages/stream accept attachments/
  blocks; BlobRef validated against blob_store; return attachments in ChatResult/
  user_turn/history/line/read/message.start; persistence; 400/SSE errors; tests 59.
- Stream validation after SSE headers -> message.error; blocks extra fields not
  strict whitelist; SessionApiError default code bad_request.


## UI image attachments

- `hellen-ui` `f28b090`: uploadBlob/blobUrl; file input image/* multiple; previews
  pendingAttachments; send attachments sync/stream; history/stream image previews
  via /api/v1/blobs/{sha}; 10MB limit; proxy MAX_BODY 16MB; tests JS 11, pytest 30.
- Text required; orphan blobs no delete; UI accepts images only; no DOM tests.


## VLM tool-result image feedback

- `hellen-harness` `645c0ed`: ToolLoop sync/stream extracts image blob refs from
  ToolResult output (blob_ref/flat/uri), adds BlobRefBlock to next ChatRequest
  blocks, dedupe; HttpModelProvider sends image_url; fake VLM + ImageEditTool test.
- One image per result; invalid ignored; provider blob_store needed; images in
  user content next request, not tool message.


## UI tool result image thumbnails

- `hellen-ui` `9fae151`: extractImageRefs from output/result (blob_ref/flat/uri),
  thumbnails via /api/v1/blobs/{sha}, history + streaming tool_result, dedupe,
  ignore inline base64; JS 12 tests, pytest 30.
- Heuristic extraction; no DOM tests; thumbnails via UI proxy auth.


## Three-mode UI shell from prototype

- `hellen-ui` `5bdcc8b` (0.3.0): matrix shell agent/archive/editor,
  design tokens, chat/composer, params panel, archive inspector, editor
  placeholder, settings; real runtime API; 34 pytest, JS 13, mypy 70,
  headless Firefox fake-runtime run with 9 screenshots.
- `hellen-runtime`: pin hellen-ui 0.3.0; tests 59.
- TODO: editor workspace, context/depth write, archive collections/pagination,
  branch continuation, real-runtime headless/E2E, DOM tests.


## Profile-aware tools and spawn depth

- `hellen-harness` `dfeae8c`: SessionProfile.max_depth + Session.profile;
  session_profile axis/JSON; create_session/orchestrator pass narrowed child
  profile; runtime cap default 4; profile tool visibility filtering in
  SessionService/ToolLoop; hidden tool call denied; tests.
- profile.tools empty = legacy unrestricted; RoleSpec.max_depth=0 -> None;
  depth absolute from root; handles still in-memory.


## Runtime session profiles and max depth

- `hellen-runtime` `8934d47`: max_agent_depth Runtime arg/env
  HELLEN_MAX_AGENT_DEPTH default 4, None/unlimited; capabilities/ready;
  POST /sessions profile (tools/capabilities/context_limit/architecture/
  workspace_scope/max_depth), validation/return/persistence; spawn depth 403;
  tests 63 passed, mypy 41.
- Profile max_depth not clamped at create; workspace_scope type-only;
  context_limit no model check; env read at start.


## UI session profile display

- `hellen-ui` `de78477`: effectiveSessionProfile profile/legacy fallback;
  params shows tools/capabilities/context_limit/max_depth/workspace/architecture;
  model metadata vision/tools/provider; JS 15 tests, pytest 34.
- Read-only; model matching role.model; capabilities snapshot; no DOM tests.


## Desk 0.3.0 build

- `hellen-desk` `c9a1c6f`: version 0.3.0, UI 0.3.0 docs, smoke checks
  chat/settings screens; sidecar rebuilt and packaged; AppImage built
  dist/Hellen-0.3.0.AppImage (126 MB, sha256 1d9981ab...f32c10f); npm run smoke ok
  (capabilities=17).
- Visual Electron/AppImage launch not yet verified; manual E2E pending.


## Prototype shell matrix restored

- `hellen-ui` `4827c04` (0.3.1): 3-column grid rail|main|session-panel,
  params separate full-height column, mode-header 3 equal tabs with dynamic
  Агент: title, settings bottom-left, chat-head removed; non-agent modes hide
  params/composer; profile/model/context/agents sections preserved; headless
  Firefox checks 900/1280/1706; pytest 35, JS 16.
- `hellen-runtime`: pin hellen-ui 0.3.1.


## UI approvals queue

- `hellen-ui` `dd82b22`: right-panel approvals queue/detail (list/select/
  approve/deny reason, counters, SSE refresh, error mapping) + single-banner
  fallback; JS 18 tests, pytest 35.
- Queue only in agent mode; no pagination; race/dedup caveats; no DOM tests.


## ToolCall/ToolStep descriptions

- `hellen-harness` `d5e0f47`: ToolCall.description, ToolStep.description +
  DescriptionSource; extraction/normalization from arguments; ToolLoop fallback;
  HTTP complete/stream description; archive axes step_description(_source);
  HTTP steps/turns include descriptions; tests.
- description key removed from handler args; untrusted text (UI must escape);
  raw call description not separately archived; GET /turns steps N+1.


## DSH v4 dialog import

- `hellen-runtime` `ace635b`: dsh_import parser/stream reader (.zstd via
  zstandard or system zstd, plain jsonl); DSH session/turns/tool steps into
  ArchiveSessionStore; user/assistant text, tool results/errors, description
  fallback; reasoning/injected skipped; deterministic idempotent session id
  dsh-<source>; CLI import-dsh; fixture/tests; runtime 65 passed, mypy 43.
- DSH format observed not contract; no incremental resume/partial recovery;
  reasoning skipped; zstandard may be absent.


## UI step descriptions

- `hellen-ui` `d52b8d9`: tool steps/streaming show `tool: <description>` +
  source badge agent/tool/generator/none, tool name secondary, args/output
  details, escaping/truncation, image previews; JS 20 tests, pytest 35.
- Runtime/harness not yet serializing description/source; UI fallback name/none.


## ToolDescriptionGenerator

- `hellen-harness` `56042f3`: opt-in description generator via IModelProvider/
  ModelRegistry; prompt/redaction/cache/timeout/no-retry/usage/audit; ToolLoop
  integration only when agent description missing; build_runtime arg; tests.
- Runtime/UI not wired; runtime must serialize step descriptions and expose
  generator/model config; fallback tool/name.


## DSH incremental import/reasoning

- `hellen-runtime` `2fde9f9`: incremental/resume by deterministic turn IDs
  and (iteration,callId) steps; partial backfill; --with-reasoning steps;
  runtime step payload includes description/source; tests 70 passed, mypy 44.
- Existing turn/step mutations not applied; partial steps appended; injected
  filtered; zstd fallback.


## Tool research

- `hellen-docs` `31ea96d`: research report `design/product/tool-research.md`:
  local DSH tool inventory/mechanics, web best practices (apply_patch,
  Playwright MCP, browser-use, XDG portals/AT-SPI, VLM blobs, sandboxing, MCP),
  gap analysis vs hellen ToolRegistry/Dispatcher/Profile and P0-P3 roadmap.


## Runtime description generator/serialization

- `hellen-runtime` `b504b50`: /steps, /history, /line, ChatResult carry
  description/source; SSE tool events carry description; opt-in generator via
  HELLEN_DESCRIPTION_MODEL/MAX_CHARS/TIMEOUT, Runtime args/CLI; metadata in
  capabilities/ready; explicit error for missing model; tests 75 passed, mypy 46.
- Generator mode delays message.tool_call until result; /history now steps per
  agent turn; model id in metadata.


## Workspace tools P0

- `hellen-harness` `4f44682`: workspace.list/glob/grep(regex)/edit
  (read-before-write, atomic, stale version, approval) + existing read/write;
  limits/truncation/VCS excludes; tests/ruff/mypy 175.
- No apply_patch; grep regex only; read-before-write in-memory per tool
  instance; write not atomic; no pagination; edit UTF-8 only.


## workspace.apply_patch

- `hellen-harness` `3dc0527`: Codex/DSH apply_patch Add/Update/Delete/Move,
  hunks, preflight validation, read-before-write/version, atomic writes,
  approval/scope/confinement, diff output; tests.
- No multi-file transaction; in-memory observation; strict hunk uniqueness;
  no binary/EOF markers; write unchanged.


## Tool schema validation and timeout

- `hellen-harness` `277ba12`: subset JSON Schema preflight in ToolDispatcher
  (required/type/enum/limits/pattern/items/additionalProperties) before
  policy/scopes/approval; audit invalid; ToolSpec.timeout_s via wait_for/to_thread;
  tests.
- Unknown/advanced JSON Schema keywords ignored; sync timeout leaves thread
  running; integer strict; timeout not retried.


## Description generator settings

- `hellen-runtime` `c70cd2f`: model.json/API description_model/
  description_max_chars/description_timeout; partial PUT, safe metadata,
  priority args > env > file; restart required; tests 79 passed, mypy 47.
- PUT doesn't validate model in registry until Runtime start; hot reload absent.


## web.fetch / web.search

- `hellen-harness` `c928bbe`: SSRF-safe web.fetch (DNS/IP checks, redirect
  revalidation, pinned IP, limits, content-type, HTML text extraction, network
  risk/scope); web.search injectable WebSearchProvider, provider absent/error
  handling; tests. Not auto-registered; policy/approval configurable.
- Provider choice/API key/ToS/rate limits/allowlist-first still product decisions.


## UI description generator settings

- `hellen-ui` `1ed1b86`: model settings panel description_model/max_chars/
  timeout, configured state, cost warning, GET/PUT, defaults, 400/403; JS 20
  tests, pytest 35.
- Restart required; no client-side model format validation; static warning.


## P0a contract hardening

- `hellen-harness` `0ea1b14`: ToolResultStatus/status/error_code additive;
  dispatcher mappings; reserved description raw validation; profile/allowed_tools
  visibility in ToolDispatcher; apply_patch partial status; tests.
- status/error_code not yet archive-step axes; exceptions still raised;
  multi-file apply_patch not transactional.


## Step status/error_code persistence

- `hellen-harness` `f1c9ff2`: archive axes step_status/step_error_code; ToolStep
  derived status/error_code; sync/stream/HTTP step payloads; legacy default
  OK/None; tests/reopen. Runtime/UI not yet wired.


## UI step status/error_code

- `hellen-ui` `762d097`: tool status badge ok/partial/unknown/error,
  error_code detail, streaming/history fallback; JS 21 tests, pytest 35.
- Runtime not yet serializing status/error_code; UI legacy fallback.


## Runtime step status/error_code

- `hellen-runtime` `c60954d`: /steps, /history, /line, ChatResult, SSE
  tool_call/tool_result expose status/error_code (top + nested); DSH errors
  normalized partially (error.code/name fallback handler_error); legacy defaults;
  Runtime tool_dispatcher pass-through; tests 82 passed, mypy 48.
- DSH error_code not normalized to harness taxonomy; tool_call unknown until result.


## Audit redacted input

- `hellen-harness` `bf3d6d7`: shared redaction helper; ToolAuditEvent
  input_redacted/preview bounded JSON; dispatcher fills all audit events;
  input_hash unchanged; tests; mypy 186.
- Raw preview includes reserved description; redaction heuristic; truncated
  wrapper; fixed 512/120 limits.


## description_required policy

- `hellen-harness` `36e4b77`: ToolSpec.description_required; ToolLoop agent→
  generator→description_required error/no fallback; direct dispatcher rejects
  missing; reserved args description; stream error_code; tests.
- Direct dispatcher no generator; generator before validation; failure continues
  loop; source generator with original call description None.


## Tool quota/rate/concurrency limits

- `hellen-harness` `895fda3`: optional in-memory ToolQuotaPolicy sliding window
  per tool/session/actor + concurrency limits, injectable clock; dispatcher
  acquire before policy/handler, release finally; error codes rate_limited/
  quota_exceeded/tool_busy; default off; tests.
- Window count not rolled back on failure; no global concurrency; in-memory only;
  sync timeout thread may continue.


## Token-aware result truncation

- `hellen-harness` `219558c`: ToolLoop max_result_tokens default 4000/None;
  model.count_tokens or chars/4; model gets bounded ToolResult copy with JSON
  truncated marker; full result stays step/archive/events; sync/stream/tests.
- Preview is text prefix; fallback estimate; HTTP tool message carries
  status/error_code; runtime/UI not wired to new budget setting.


## image.read

- `hellen-harness` `9ac6e80`: image.read over IBlobStore; blob/sha/uri/blob_ref
  args, image/* + integrity/size checks, PNG/JPEG/WebP dimensions, no base64,
  token/dim metadata; optional registry/build_runtime registration when
  blob_store; tests.
- anyOf not validated by schema dispatcher; malformed images dims null;
  duplicate tool name rejection if custom builtins collide.


## UI approvals queue stabilization

- `hellen-ui` `68a5d0f`: debounce SSE refetch 250ms, load/detail sequence
  guards, deny reason reset, dedupe, selected preservation, client limit 20
  with "more"; JS 22 tests, pytest 35.
- Limit client-side; sequence doesn't cancel requests; no DOM tests.


## shell.exec fail-closed sandbox

- `hellen-harness` `5d1fc9e`: SandboxBackend + BwrapSandbox; ShellExecTool
  command/cwd/timeout/max_output, env scrub, workdir confinement, process group
  kill; risk execute/scope shell.exec/approval; nonzero exit ok=true; sandbox
  unavailable fail-closed; timeout unknown; opt-in non-default; tests including
  bwrap smoke.
- bwrap only mount/pid/ipc/uts/net namespaces; no Landlock/seccomp/rlimits;
  host root ro-bind still readable; namespace init failure may look nonzero
  exit not sandbox_unavailable.


## Tool grants/escalation limits

- `hellen-harness` `a6e6848`: ToolGrant/GrantStore read-only turn/session
  grants, revoke/expiry/audit; dispatcher grant bypass/record; deny-cache;
  EscalationPolicy caps 1/call-turn,3/session; escalation_limit; tests.
- Grants/deny-cache in-memory; grant audit separate from call audit;
  escalation detection heuristic; no sandbox-mode API; runtime/UI not wired.


## MCP stdio adapter

- `hellen-harness` `dee5b40`: MCP stdio JSON-RPC client + McpToolAdapter;
  allowlist, normalize mcp.<server>.<tool>, collision hash, metadata untrusted,
  inputSchema passthrough, execute risk/approval, cleanup; ToolRegistry
  integration/from_mcp; fake server tests; mypy 199.
- Minimal stdio only; no HTTP/OAuth/resources/prompts; annotations/trusted don't
  relax policy; discovery fail-closed.


## MCP teardown/bwrap probe/result budget

- `hellen-harness` `d3bca5d`: MCP timeout/error terminates process group and
  closes client; restart; idempotent close; bwrap probe checks namespaces and
  shell fail-closed sandbox_unavailable; build_runtime max_result_tokens;
  tests; mypy 200.
- MCP closes on any RPC error; probe per shell call no cache; POSIX teardown.


## Runtime max_result_tokens

- `hellen-runtime` `58a3daf`: HELLEN_TOOL_MAX_RESULT_TOKENS/CLI/Runtime
  max_result_tokens default 4000/off; metadata ready/capabilities/config;
  tests truncation full archive; custom responder blob_store compatibility
  adjustment; 86 passed, mypy 49.


## Browser direct Playwright adapter

- `hellen-harness` `1ffb23c`: BrowserTool navigate/snapshot/click/type/
  read_text/screenshot/close; owner/domain allowlist, approval, screenshot
  BlobRef; lazy Playwright/fake driver; fail-closed browser_unavailable;
  tests; mypy 202.
- allowed_domains None permits all; no SSRF/private-network block; minimal API
  subset; screenshot PNG fixed; session state in-memory; not auto-registered.


## Browser allowlist/SSRF hardening

- `hellen-harness` `b8be103`: default allowlist deny-all, explicit wildcard
  opt-in; SSRF/private IP checks/DNS/credentials; validate navigate/redirect/
  click/type final URL; close session on policy rejection; allow_private tests
  only; tests/mypy 202.
- DNS rebinding/pinning not implemented; redirect request may occur before
  post-check; sync DNS; default allowlist breaks old callers.


## Browser route guard

- `hellen-harness` `231fb92`: BrowserRouteGuard + Playwright page.route for
  all requests; allowlist/SSRF/DNS per request; fail-closed drivers without
  route API; session close on denial; tests subresource/redirect/click/type;
  mypy 202.
- Sync DNS in route handler; DNS pinning still absent; data/blob/about blocked;
  session closes after violation.


## Runtime shell sandbox config

- `hellen-runtime` `8affd64`: HELLEN_SHELL_SANDBOX/ROOT, CLI/args;
  BwrapSandbox probe fail-closed; shell.exec registration/capabilities;
  metadata; tests 92 passed, mypy 50.
- Sync probe at start; shell_root not validated until call; path exposed.


## build_runtime MCP/browser wiring

- `hellen-harness` `b8845ae`: build_runtime mcp_adapters/browser_tool;
  plugin mode, builtin registry, auto-discover non-discovered MCP, closeable
  registry/idempotent aclose, cleanup on discovery failure; tests; mypy 203.


## Runtime browser/MCP config

- `hellen-runtime` `4fb5629`: opt-in browser allowlist/allow_private; MCP
  servers JSON/file/env config, allowlist fail-closed, fake server registration,
  cleanup registry close on stop; metadata redaction; tests 100 passed, mypy 52.


## build_runtime audit_sink

- `hellen-harness` `fed6d44`: optional audit_sink in build_runtime;
  plugin mode, fallback dispatchers, custom override preserved; tests
  success/validation/policy/handler; mypy 204.
- custom dispatcher/tool_loop not reconfigured; sink errors/durability owner.


## Durable tool audit log

- `hellen-runtime` `a18dd5b`: JsonlToolAuditSink append-only JSONL, fsync,
  0600, rotation max_bytes/max_files, async/thread-safe; Runtime/env/CLI
  HELLEN_TOOL_AUDIT_*; audit_sink via build_runtime; metadata/capabilities;
  tests 107 passed, mypy 54.
- Sync fsync may block loop; input_redacted trusted; custom dispatcher/sink
  close caveats.


## Range DynSummary

- `hellen-harness` `aeb3fed`: range DynSummary with start/end turn/status/
  supersedes, archive axes, write_summary range API, context assembly raw
  fallback; tests; mypy 205.
- HTTP/CLI legacy summary only; overlap validation linear; no multi-agent owner.


## Turn lifecycle/status

- `hellen-harness` `9552701`: TurnStatus/FinishReason/error_code; empty text
  for non-complete; archive axes/legacy defaults; context/summarizer metadata;
  non-complete raw fallback; tests; mypy 206.
- Agent turn frame_id still required; archive text facet omitted if empty.


## Immutable user_input step

- `hellen-harness` `45b8b75`: StepKind/UserInputStatus/UserInputStep; archive axes
  and mixed steps; append/list user inputs, owner/duplicate checks; runtime
  SessionService/AgentRuntime append_user_input; HTTP minimal; tests; mypy 207.
- Runtime inbox/UI/multi-agent owner not yet; runtime serialization needs
  union handling.


## Runtime mixed steps/user-input serialization

- `hellen-runtime` `fa9ed81`: polymorphic step payloads; /steps,/history,/line,
  ChatResult, endpoints append/list user_input; mixed ordering; legacy tool;
  tests 110 passed, mypy 55.
- No inbox/queue or SSE user_input event; attachments not blob-verified; tool_steps
  remains tool-only.


## ToolLoop safe-point input injection

- `hellen-harness` `172b083`: input_source/pending_inputs provider; safe-point
  user_input injection before model calls/after tool batch; mixed trajectory,
  USER_INPUT event, cancellation/partial, runtime archive persistence; tests;
  mypy 208.
- No runtime inbox/UI; provider drains whole batch; cancelled inputs not in prompt.


## Durable session inbox

- `hellen-runtime` `5b34991`: durable per-session inbox JSON atomic/0600;
  queue/list/cancel API; safe-point delivery via ToolLoop input_source; claim
  delivered; SSE events; tests 116 passed, mypy 57.
- Run-complete keeps queued (differs ADR top-level turn); claim before archive
  persist crash window; private ToolLoop hook; no cross-process lock.


## UI inbox/user_input

- `hellen-ui` `ca869c3`: inbox API client, composer queue during run,
  inline user_input steps, SSE queued/delivered/cancelled, cancel; JS 25
  tests, pytest 36.
- Old runtime fallback; no attachments preview in queue; no DOM tests.


## Inbox hardening

- `hellen-runtime` `4b50940`: pending/ack/reconcile crash recovery; active-run
  run_id tracking, post-complete stays queued (no silent injection); POSIX
  flock/reload; blob attachment existence; tests 120 passed, mypy 57.
- Lazy reconcile; ack not transactional with archive; no auto top-level turn.


## DynSummary owner visibility

- `hellen-harness` `a1b4879`: DynOwner shared/participant; archive summary_owner;
  write/list owner filters; owner-scoped overlaps/supersedes; context owner
  filter/raw fallback; tests; mypy 209.
- Multi-agent runtime/UI participant contexts not wired.


## Participant model/store

- `hellen-harness` `039edd0`: ParticipantKind/Status/DTO; Session.participants
  additive; archive participant kind/axes/store append/get/list/update status;
  legacy implicit user; tests; mypy 210.
- Runtime/UI participant APIs and Turn owner/sender not wired.


## Turn participant ownership fields

- `hellen-harness` `df14aab`: TurnKind/owner/sender/target/exchange; archive
  axes/legacy defaults; context owner filtering (shared + own private); tests;
  mypy 211.
- Context visible-history indexing vs private turns needs owner-aware range
  handling; target doesn't affect visibility.


## Runtime participants API

- `hellen-runtime` `e24f323`: participants GET/POST/PATCH/PUT, implicit user,
  metadata redaction, session create participants, capability/events; tests
  123 passed, mypy 58.
- Metadata update uses private harness helpers; participant create not atomic;
  disabled not enforced yet.


## Owner-aware range dyn/coverage

- `hellen-harness` `5e6887e`: range positions/validation in owner-visible
  history; interleaved private turns fixed; legacy full-history covers fallback;
  context by TurnId; tests; mypy 212.


## UI participants roster/mentions

- `hellen-ui` `6c468c1`: participants roster, sender/target identity,
  @mention picker, participant_id/target_participant_id send fields, SSE
  participant events, legacy fallback; JS 27 tests, pytest 36.
- Runtime send doesn't consume participant fields yet; inbox mention fallback
  drops mention; no DOM tests.


## Participant-selected agent runs

- `hellen-runtime` `f327fc1`: POST/stream participant_id/target alias;
  validation disabled/non-agent/unknown; user/agent turn sender/target/exchange;
  participant-scoped context/role/profile; stream errors; tests 127 passed,
  mypy 61.
- Uses private harness services; profile_key only role fallback; context full
  owner-visible history; dyn/pins owner visibility needs harness support;
  inbox participant fields not covered.


## Participant-targeted inbox

- `hellen-runtime` `8fddf0e`: InboxItem participant_id/target/owner; API
  validation active agent/target consistency; run tracker target routing;
  SSE fields; tests 129 passed, mypy 62.
- Targeted items wait matching active run; UserInputStep DTO lacks participant
  fields; direct store bypasses participant validation; disabled after queue
  rechecked only via selected run.


## Public participant-selected harness API

- `hellen-harness` `2c706c7`: SessionService/AgentRuntime send/stream/regenerate
  participant_id+exchange; validation errors; role/profile; owner-visible
  history/pins/dyn; turn fields; public participant delegates; tests; mypy 213.
- Pin.owner DTO/context only no pin store API; shared/participant dyn conflicts
  may raw fallback.


## Runtime public participant API integration

- `hellen-runtime` `d1cf714`: removed private participant runner; send/stream/
  regenerate use harness public participant API; Participant*Error mapping
  HTTP/SSE; regenerate endpoints; tests 131 passed, mypy 61.
- Branch-only context; regenerate no ToolLoop/inbox; metadata update still
  private helper.


## Pin.owner archive + public participant updates

- `hellen-harness` `2d6e6b0`: pin_owner/author/supersedes axes, append/get/list
  pins owner-scoped supersedes, context shared+own private; public
  update_participant status/metadata with redaction; tests; mypy 214.
- Pin id global; metadata update replaces; legacy implicit user not updatable.


## Runtime public participant updates

- `hellen-runtime` `74a799f`: participant service uses public harness
  get/participants/append/update; private redaction/helper removed; tests 132
  passed, mypy 61.
- Requires harness 2d6e6b0+; participant_store param removed; legacy archive
  metadata not re-redacted on read.


## agent.invoke tool

- `hellen-harness` `7a2b058`: ParticipantInvocation/Invoker DTO/protocol;
  agent.invoke ToolSpec/validation/result normalization/approval scope/dedupe;
  build_runtime participant_invoker; tests; mypy 217.
- Invoker resolution runtime still absent; default approval required.


## Durable agent.invoke scheduler

- `hellen-runtime` `8e83329`: InvocationStore/service; target/from validation,
  loop/max hops; sequential scheduler after active run; active context; API/SSE;
  crash recovery; tests 136 passed, mypy 63.
- agent.invoke registered approval=False in runtime; at-least-once crash can
  duplicate target run; scheduler polling 50ms; metadata not redacted.


## UI agent invocations

- `hellen-ui` `53ae0c5`: invocations API/SSE, right-panel section,
  from→target/hop/status/error, links to turns/exchange, message badges;
  JS 29 tests, pytest 36.
- No pagination; scroll resets possible; turn links limited to loaded line; no DOM tests.


## Idempotent invocation recovery

- `hellen-runtime` `5f545ec`: exchange_id=invocation_id; archive check before
  target send; crash-after-send completed without duplicate; partial exchange
  failed; metadata redaction; max_invocation_hops; tests 139 passed, mypy 63.
- Partial exchange not retried; failed invocations no auto retry; exchange
  prefix inv- instead of ex-; old raw JSON sanitized on next mutation.


## Summary owner visibility

- `hellen-harness` `d397613`: Summary.owner; owner axis; SummaryRepository/
  RangeSummaryService filters; context shared+own private, foreign hidden;
  cross-owner overlap raw fallback; tests; mypy 218.
- Separate CompactionCheckpoint store/DTO absent; RangeSummary owner contiguity
  not strict; runtime/UI not wired.


## Edit/regenerate through ToolLoop

- `hellen-harness` `dc03214`: edit/regenerate use ToolLoop when configured;
  request/profile/tools/participant context, input_source/injected steps,
  mixed archive steps, usage/tool_loop results; legacy responder fallback;
  approval_id additive; tests; mypy 219.
- ChatResult.tool_steps tool-only; no per-call tool_loop override; edit no
  participant selection.


## Runtime range/owner summaries + regenerate ToolLoop

- `hellen-runtime` `8244f93`: POST /summaries/range, GET /summaries owner
  filter; validation/reopen; regenerate uses ToolLoop and persists steps/usage,
  inbox ack; tests 142 passed, mypy 65.
- GET without owner all; owner not active/kind validated; no summary SSE;
  regenerate sync only.


## CompactionCheckpoint

- `hellen-harness` `d4e6b96`: DTO/status/owner/sealed/source_hash; repository
  create/list/get legacy compaction summaries; context owner-scoped sealed
  prefix replacement/raw fallback; SessionService/AgentRuntime API; tests;
  mypy 221.
- New checkpoints separate kind; no mutation/delete API for sealed; runtime/UI
  not wired.


## Runtime compaction API

- `hellen-runtime` `efabf60`: POST/GET compactions; prefix turn list/count;
  owner/status/sealed/supersedes; validation/404/400; capabilities/reopen;
  tests 144 passed, mypy 66.
- Owner not active/kind validated; GET all owners default; prefix optional
  full line; POST 201; no UI.


## UI compaction checkpoints

- `hellen-ui` `9a4a591`: compactions API client, right-panel list/form,
  owner/status/sealed/coverage/tip/hash/time; JS 31 tests, pytest 37.
- No SSE updates/pagination; heuristic prefix parser; no DOM tests.


## Strict owner validation writes

- `hellen-runtime` `1992617`: summary/compaction POST owner requires active
  agent; user/disabled 400, unknown 404, shared ok; reads remain soft; tests
  144 passed, mypy 66.


## MCP HTTP transport

- `hellen-harness` `8ce275b`: McpServerConfig HTTP/headers/bearer/redirects;
  stdlib async McpHttpClient JSON/SSE/chunked/session/cancel/close; adapter
  mixed stdio+http; secret redaction; fake server tests; mypy 223.
- No OAuth; minimal HTTP/1.1 no HTTP2/proxy/custom CA; server-initiated
  requests in SSE not supported.


## Runtime MCP HTTP config

- `hellen-runtime` `a0c479d`: mcp_servers transport/url/headers/bearer/
  max_redirects validation; safe metadata; allowlist fail-closed; mixed
  stdio/http lifecycle cleanup; tests 147 passed, mypy 68.
- stdio metadata shape unchanged; path secrets visible; HTTPS server not tested;
  no allowlist list support.


## lsp.query tool

- `hellen-harness` `07be2f8`: stdio LSP client/config; lsp.query
  definition/references/hover/diagnostics/workspace symbol; 1-based API;
  workspace confinement; cancel/timeout/cleanup; registry/build_runtime;
  fake server tests; mypy 226.
- stdio only; trusted language server; one explicit config; timeout keeps server.


## Runtime LSP config

- `hellen-runtime` `f6c4562`: HELLEN_LSP_CONFIG/CLI/Runtime lsp_server;
  validation; LspQueryTool build_runtime; capabilities/safe metadata; lazy
  spawn; cleanup/reopen; tests 149 passed, mypy 70.
- Scope lsp.read required; one server; paths in metadata; command repr may
  contain secrets.


## Background shell jobs

- `hellen-harness` `f9aa82d`: JobManager/ShellJob/status; shell.job_start/
  status/output/kill/list; Bwrap run_stream/process-group kill; owner/session
  isolation; bounded output/TTL/cleanup; registry/build_runtime auto register;
  fake+real bwrap tests; mypy 228.
- In-memory jobs; streaming only default Bwrap; all job tools approval/scope;
  no PTY/stdin.


## Runtime shell jobs integration

- `hellen-runtime` `1273ea9`: JobManager passed to build_runtime; shell.job_*
  capabilities/tools/metadata; stop cleanup without closing sandbox; reopen;
  tests 151 passed, mypy 71.
- Jobs in-memory; custom registry metadata may differ; job output exposes
  command/cwd; UI not wired.


## Auto DynSummary generation

- `hellen-harness` `b91f1f6`: DynSummaryGenerator/DTO; SessionService hooks
  send/stream/edit/regenerate; owner/range/raw dedupe/supersedes/partial;
  DynTurn source/usage axes; build_runtime dyn_generator; tests; mypy 231.
- Inline under lease (adds latency); participant auto summary private;
  sync timeout thread continues; runtime model generator config not wired.


## Runtime auto DynSummaryGenerator

- `hellen-runtime` `d5fed6b`: model-backed DynSummaryGenerator; env/CLI/Runtime
  HELLEN_DYN_SUMMARY_MODEL/MAX_CHARS/TIMEOUT; raw turn/steps prompt;
  sync/async/stream provider; active/partial; metadata/redaction; tests 154
  passed, mypy 73.
- on fallback Echo; raw prompt includes tool args/output; model settings
  model.json not extended; sync-only provider via custom generator.


## Interruptible subagent wait

- `hellen-harness` `97390d4`: AgentWaitOutcome/Result; wait_interruptible with
  wake_event/input_event, timeout/completed/interrupted, subagent continues,
  repeated wait, cancellation/stop; public AgentRuntime wrappers; tests;
  mypy 232.
- Runtime/UI not wired; wake only interrupts wait not subagent.


## Runtime interruptible agent wait

- `hellen-runtime` `2d130aa`: agents wait interruptible/wake_on_input; parent
  inbox wake; outcomes/202/SSE/metadata; stop/reopen; tests 158 passed, mypy 74.
- interruptible implies wake_on_input; seen ids in-memory; queued input not
  consumed; 50ms polling fallback.


## UI dyn summary settings

- `hellen-ui` `91a75a4`: model panel dyn summary model/max_chars/timeout,
  configured state, token warning, fallback old runtime; JS 31 tests, pytest 37.
- Runtime persistence pending; no DOM tests; empty values default.


## Runtime persist dyn summary settings

- `hellen-runtime` `50696b0`: model.json/API dyn_summary_model/max_chars/
  timeout/configured; partial PUT/clear; priority args>env>file; restart
  required; metadata redaction; tests 162 passed, mypy 75.
- Requires restart; settings-only PUT on empty store rejected; "off" string
  treated disabled; missing persisted model ValueError at start.


## Blob inventory/stats/GC

- `hellen-storage` `9c0ef39`: BlobStats/BlobGcReport; additive
  IBlobStore.list_refs/stats/gc; memory/file implementations; protected/dry_run;
  atomic delete/tombstone; quota/reopen tests; pytest 66, mypy 91.
- No GC roots/refcount; caller supplies protected; default legacy store empty;
  corrupt blob fail-closed; no streaming.


## Runtime blob stats/GC API

- `hellen-runtime` `91f1649`: GET blobs/stats, POST blobs/gc dry_run default;
  scopes blobs.read/write/admin; validation/report; metadata; tests 165 passed,
  mypy 76.
- blobs.write allows real GC; explicit dry_run=false dangerous; no cross-process
  GC lock; legacy stores no-op; no UI.


## Full test sweep

- Python pytest: alphabet, axis, storage, agora, harness, runtime, ui — all passed.
- UI JS: 31/31; desk smoke ok: capabilities=17.


## MCP resources/prompts

- `hellen-harness` `fd367b5`: DTOs/content tools resource-read/prompt-get for
  stdio+http; pagination/validation/errors/timeouts; untrusted metadata;
  approval/scope; fake server tests; mypy 233.
- Content tools only when capabilities; base64 blob not decoded; content not
  secret-redacted; no auto prompt injection.


## Bwrap hardening

- `hellen-harness` `650ab90`: home/root tmpfs + workspace re-bind; cap-drop;
  unshare-user/disable-userns fallback; help/probe detection; fail-closed
  warnings; real bwrap smoke; tests; mypy 234.
- Fallback without disable-userns/cap-drop possible with warnings.


## Runtime shell jobs HTTP API

- `hellen-runtime` `73cf4b1`: session-scoped shell-jobs list/get/output/kill;
  owner/session isolation; sessions.read/write scopes; capabilities/metadata;
  tests 167 passed, mypy 78.
- Owner filter not per-principal auth; in-memory jobs/reopen lost; output
  slices chars; command exposed.


## UI shell jobs

- `hellen-ui` `a660f4a`: shell jobs panel list/filter/owner/output/kill,
  API client, fallback; JS 33 tests, pytest 38.
- No SSE refresh; output pagination manual; no DOM tests.


## UI Turn lifecycle

- `hellen-ui` `5078de1`: turn status/finish_reason/error_code badges in
  history/streaming, empty non-complete placeholder; JS 35 tests, pytest 38.
- Runtime turn payload not yet serialized lifecycle (fallback complete); no DOM.


## Runtime Turn lifecycle serialization

- `hellen-runtime` `4384db2`: _turn_payload status/finish_reason/error_code
  across messages/history/line/ChatResult/SSE/edit/regenerate; legacy defaults;
  tests partial/interrupted/failed/reopen; pytest 168, mypy 79.
- error_code not redacted; message.start generally complete.


## WebFetchPolicy allowlist-first approval

- `hellen-harness` `846a7d4`: WebFetchPolicy host allowlist/subdomain,
  blocked priority, malformed/scheme deny, base policy composition; build_runtime
  web_fetch_tool/allowed_hosts/blocked_hosts; tests; mypy 235.
- Runtime config/registration not yet wired; SSRF stays in WebFetchTool.


## Runtime web.fetch config

- `hellen-runtime` `f31cacb`: HELLEN_WEB_ALLOWED_HOSTS/BLOCKED/MAX_BYTES/
  TIMEOUT; WebFetchTool + policy wiring; allowlist-first; metadata/capabilities;
  tests 173 passed, mypy 81.
- Outside allowlist approval; SSRF private denied; wildcard suffix behavior;
  scope web.read required; UI not wired.


## Shared workspace observation/write hardening

- `hellen-harness` `f201226`: WorkspaceObservationStore shared; read/stat
  observe; write existing requires version/atomic mode; new file create; symlink
  guards; edit/apply_patch same store; tests; mypy 236.
- Public manifest specs not extended; symlink post-replace error can't rollback;
  binary delete/move allowed; ACL/xattrs not preserved.


## Audit fail-closed/best-effort policy

- `hellen-harness` `f5f7ee4`: dangerous preflight audit before policy/approval/
  handler; sink failure audit_unavailable; read best-effort audit_degraded;
  sync/async sink; metadata/properties/tests; mypy 237.
- Extra preflight ALLOWED event; final sink failure after side effect can't
  rollback; audit_sink=None legacy.


## Tool output_schema validation

- `hellen-harness` `7b5eda8`: ToolSpec/ToolManifest output_schema; subset
  validator root label output; dispatcher invalid_output status UNKNOWN/audit;
  tests; mypy 238.
- Only successful handler result validated; unsupported JSON Schema keywords
  ignored; side effects may have occurred on invalid output.


## Tool idempotency cache

- `hellen-harness` `8ece058`: optional ToolIdempotencyCache TTL/LRU canonical
  key tool+input+context; dispatcher lookup after policy/approval/quota; success
  only; replay audit; default off; tests; mypy 239.
- No in-flight coalescing; mutable output ref; lazy TTL; per-dispatcher memory;
  runtime/UI not wired.


## Tool result spill artifacts

- `hellen-harness` `d1c459c`: ToolLoop spill_sink/provider for truncated
  results; spill_ref/spill in model copy; spill_failed fallback; full step
  preserved; sync/stream tests; mypy 240.
- Sync sink inline; runtime blob wiring not done; spill only model copy.


## Runtime spill sink

- `hellen-runtime` `259b149`: RuntimeSpillSink over blob_store application/json;
  spill_ref in truncated model copy; disabled off/no blob store; metadata/
  capabilities; spill_failed fallback; tests 176 passed, mypy 83.
- Tiny token budgets may fail spill_ref; orphan blobs; private store no ACL;
  full archive output remains.


## UI tool max result tokens

- `hellen-ui` `d8d2581`: model panel tool_max_result_tokens 4000/off/null,
  state/fallback old runtime; JS 36 tests, pytest 38.
- Runtime persistence pending; no DOM tests.


## Runtime tool max result settings

- `hellen-runtime` `db534eb`: model.json tool_max_result_tokens default 4000;
  API partial/clear/standalone PUT; priority args>env>file; restart required;
  spill off when null; tests 179 passed, mypy 84.
- API numeric strings rejected; env empty unset; off disables spill; invalid
  model.json start error; UI wired.


## ToolSpec annotations/parallel_safe/max_result_bytes

- `hellen-harness` `337fa73`: ToolSpec fields propagation; ToolLoop bytes cap
  alongside token cap, wrapper original_bytes/preview/spill_ref; full step
  preserved; tests; mypy 243.
- Bytes cap applies to output wrapper not full envelope; tiny limits degrade;
  annotations strict JSON-safe.


## Browser async DNS validation

- `hellen-harness` `d90419d`: async validate_browser_url/route guard via
  loop.getaddrinfo/to_thread; sync API preserved; async route handler;
  fail-closed DNS; no-blocking tests; mypy 244.
- DNS pinning/TOCTOU residual documented; sync default resolver still blocking
  in sync API; browser connection resolves DNS separately.


## MCP OAuth token support

- `hellen-harness` `0ea70d2`: McpOAuthConfig/OAuthTokenProvider
  client_credentials/refresh_token; token cache/lock/expiry; 401 refresh retry;
  secure repr/redaction; fake OAuth server tests; mypy 245.
- No auth-code/PKCE/device; client creds sent both Basic+form; runtime config not
  wired; cross-origin auth removed.


## Runtime MCP OAuth config

- `hellen-runtime` `2670f9e`: mcp_servers oauth aliases/validation;
  McpOAuthConfig wiring; metadata/redaction/capability mcp.oauth; fake OAuth
  server tests 183 passed, mypy 86.
- Tokens in-memory; path secrets in token_url remain; discovery fails on bad
  token; runtime alias strictness.


## MCP HTTP TLS config

- `hellen-harness` `c1295b6`: McpServerConfig ca_bundle/tls_verify; HTTPS
  SSL context/OAuth token endpoint; explicit insecure warning; metadata/repr;
  tests TLS/OAuth; mypy 246.
- No proxy/HTTP2; CA path visible; tls_verify=false insecure opt-in.


## Runtime MCP TLS config

- `hellen-runtime` `6ec61fc`: mcp_servers ca_bundle/tls_verify aliases;
  validation/stdio conflict; metadata/capabilities mcp.tls; warning insecure;
  tests HTTPS OAuth/invalid CA 185 passed, mypy 87.
- CA checked at start/TLS; duplicate warnings; tls_verify=false downgrade;
  path exposed; relative alias conflict possible.


## MCP HTTP proxy support

- `hellen-harness` `1282132`: McpServerConfig proxy_url aliases/validation/
  safe repr/secrets; HTTP absolute proxy, HTTPS CONNECT+TLS, proxy auth,
  redirects, timeout/redaction; fake proxy tests; mypy 247.
- Plain HTTP proxy sees target headers; HTTPS proxy config limited; OAuth token
  endpoint not proxied; no connection reuse/HTTP2.


## Runtime MCP proxy config

- `hellen-runtime` `4c162e9`: mcp_servers proxy aliases/validation/stdio
  conflict; metadata safe proxy_url/capability mcp.proxy; fake proxy tests
  188 passed, mypy 89.
- OAuth token endpoint direct; one alias only; path secrets visible; config
  raw URL retains credentials.


## Desktop tool family first slice

- `hellen-harness` `c8fb6ce`: DesktopBackend/Unavailable; desktop list/
  screenshot/click/type/key; owner/session, allowlists, consent, approval,
  timeout/abort, blob screenshots; build_runtime desktop_backend; tests;
  mypy 250.
- No real OS backend yet; allowlist None permissive; screenshot approval;
  untrusted window data.


## UI compactions SSE

- `hellen-ui` `d317d9e`: subscribe session.compaction.created, optimistic
  upsert/debounced reload, aliases/fallback; JS 36 tests, pytest 38.
- Runtime event pending; no DOM tests.


## Compaction created SSE event

- `hellen-runtime` `8cd94c6`: session.compaction.created after successful POST;
  safe payload no text/secrets; tests event/owner/error/reopen 189 passed,
  mypy 90.


## Desktop runtime wiring

- `hellen-runtime` `e66a4c5`: optional desktop_backend -> build_runtime;
  tools/capabilities/metadata/cleanup/reopen; default off; tests 192 passed,
  mypy 91.
- Partial protocol validation; backend name class; no env/UI config; desktop
  sessions in-memory.


## Linux X11 desktop backend

- `hellen-harness` `40b6ab3`: X11DesktopBackend ctypes libX11/libXtst, list
  windows/focus, screenshot via ImageMagick import, click/type/key; fail-closed
  unavailable; real smoke opt-in only; tests; mypy 251.
- Incident: earlier manual XTest motion triggered OS remote-control prompt;
  stopped; real smoke now requires HELLEN_DESKTOP_X11_REAL_SMOKE=1 and no
  input/capture; ImageMagick import screenshot currently fail-closed.


## X11 screenshot ffmpeg fallback

- `hellen-harness` `510af99`: import first then ffmpeg x11grab fallback;
  screenshot_timeout_s; PNG validation/env DISPLAY; fail-closed; fake tests;
  real smoke opt-in skipped; mypy 251.
- ffmpeg fallback captures root display (not target window); no real capture in tests.


## Shell sandbox modes/rlimits

- `hellen-harness` `b4f4b21`: SandboxMode read-only/workspace-write/
  danger-full-access; rlimits CPU/AS/NPROC/NOFILE/prlimit; ShellExecTool/
  JobManager/ToolContext/registry/build_runtime; danger explicit opt-in
  fail-closed; tests; mypy 252.
- Danger bypasses bwrap with explicit allow; prlimit required inside sandbox;
  Landlock/seccomp still absent.


## Runtime shell modes/rlimits

- `hellen-runtime` `49ec4dc`: HELLEN_SHELL_MODE/ALLOW_DANGER/RLIMITS
  validation/precedence; build_runtime controls only sandbox on; metadata/
  capabilities; danger denied default; tests 199 passed, mypy 92.
- Danger config allowed until probe/tool; partial rlimits mapping resets other
  limits; metadata additive; no UI.


## Private memory notes

- `hellen-harness` `8712f1f`: Note DTO/owner/author/supersedes; archive note
  axes/store owner isolation/mutable+revise; SessionService/AgentRuntime API;
  context notes block shared+own private; tests; mypy 253.
- Dual mutation paths; note axes require additive schema sync (Agora supports);
  runtime/UI not wired.


## Runtime notes API

- `hellen-runtime` `8daad1a`: notes CRUD/revise, owner visibility,
  active_only, events, capabilities; tests 201 passed, mypy 93.
- Owner syntactic only; default author user; text in events; top-level lookup
  scans sessions; no UI.


## UI notes private memory

- `hellen-ui` `992af44`: notes API client/panel/filters/create/edit/revise,
  SSE note events, PATCH proxy; JS 38 tests, pytest 39.
- No all-notes filter; debounce only; no DOM tests.


## Bwrap seccomp

- `hellen-harness` `98044b6`: optional libseccomp BPF via ctypes, deny
  dangerous syscalls, memfd --seccomp/pass_fds; auto degradation warnings or
  required fail-closed; tests fake/real ptrace deny; mypy 254.
- Landlock still absent; danger bypasses bwrap/seccomp; default auto degrades
  without libseccomp.


## MCP HTTP SSE server requests

- `hellen-harness` `b213a50`: server-initiated JSON-RPC requests in SSE
  (ping auto, handler, -32601, response POST best-effort, redaction,
  server_requests/errors); tests; mypy 255.
- Response POST inline bounded; best-effort errors; stdio handler unchanged.


## Notes owner validation hardening

- `hellen-runtime` `568043d`: notes owner participant requires active agent;
  unknown 404, user/non-agent/disabled 400; create/list/get/update/revise;
  shared/legacy unchanged; tests 201 passed, mypy 93.


## Browser DNS pinning proxy

- `hellen-harness` `d4b6cf4`: BrowserPinningProxy HTTP/CONNECT with
  allowlist/SSRF/DNS pin, safe logs; Playwright --proxy-server integration;
  tests; mypy 256.
- Pinning only proxied traffic; QUIC/WebRTC/direct sockets residual; loopback
  proxy unauthenticated; TLS untouched.


## UI right panel all modes

- `hellen-ui` `5c459e5`: unified 3-column grid all modes; right session panel
  visible in Agent/Archive/Editor/Settings; archive/editor context sections;
  chat-only hidden outside agent; tests JS 38/pytest 39.


## EmbeddingRef and exact vector index

- `hellen-storage` `2d3e3d6`: EmbeddingRef metadata/helpers; ExactVectorIndex
  in-memory cosine, model/dimension isolation, filters/min_score/rebuild;
  tests 94 passed, mypy 95.
- No IVectorIndex/persistent/ANN/ACL/ObjectRef binding; sparse/int8 decode
  separate; rebuild needs vectors.


## IVectorIndex port

- `hellen-storage` `dfa9a07`: public IVectorIndex ABC sync v1,
  VectorHit/Stats/Filter; ExactVectorIndex implements; tests 98 passed,
  mypy 97.
- Sync v1; EmbeddingRef-bound; no scope/ACL; ABC not structural Protocol.


## Artifact-backed vector index builder

- `hellen-storage` `8b5f715`: ArtifactVectorIndexBuilder rebuild from storage
  artifacts/entities/derivation, float32, multiple models/chunks, on_error
  skip/fail-closed, source_hashes; tests 103 passed, mypy 99.
- Full scan O(n); tombstones/object binding/source_hash/normalized/residual
  gaps; in-memory only.


## Archive identity/card DTO foundation

- `hellen-agora` `269bc54`: ArchiveId, ObjectRef canonical URI/legacy/conversion/
  collision keys, ArchiveCard DTO/status/immutable-stats/update; tests;
  mypy 85.
- Catalog storage/agora integration not yet; URI format provisional.


## Archive catalog service

- `hellen-agora` `9fd3c2b`: hellen.archive manifest/archive_card axes;
  ArchiveCatalog create/get/list/update/delete/restore/stats CAS, reserved
  catalog id, filters/sort/pagination; tests; mypy 88.
- Cards share common storage engine; delete=status not tombstone; Python-side
  filter/sort; manifest not entry point.


## Runtime archive catalog API

- `hellen-runtime` `989ee66`: /api/v1/archives CRUD/CAS/stats/restore,
  filters/sort/pagination, reserved catalog, scopes archive.read/write,
  capabilities/metadata; tests 203 passed, mypy 95.
- PATCH requires expected_rev; sessions scopes denied; shared storage with
  sessions; N+1 total/rev; lazy manifest sync.


## UI archive catalog

- `hellen-ui` `7868bdc`: ArchivePanel catalog cards/filters/sort/pagination/
  create/edit/delete/restore/stats CAS; right archive-context; fallback;
  JS 40 tests, pytest 40; no DOM tests.


## UI archive catalog SSE

- `hellen-ui` `07f09eb`: subscribe archive.card.* events, debounced catalog/
  selected reload, fallback; JS 40 tests, pytest 40.
- Runtime events pending; no DOM tests.


## Archive card lifecycle events

- `hellen-runtime` `719514f`: archive.card.created/updated/deleted/restored/
  stats_updated events with safe payload; failures no events; tests
  204 passed, mypy 96.
- Events runtime-only, non-persistent; publish after persistence.


## Phase A first slice: archive_id metadata/filter

- `hellen-axis` `bd918a8`, `hellen-storage` `d06acc1`: Entity.archive_id
  default legacy, validation, codec roundtrip, storage/query filters,
  memory/json/sqlite; tests 190/113; mypy 116/100.
- Key layout still raw EntityId: same id across archives overwrites; composite
  partition/reference/get/ACL default archive scope next.


## Phase A composite archive partition

- `hellen-axis` `7a8ba17`, `hellen-storage` `49fd243`: composite
  (archive_id, EntityId) keys Memory/Json/Sqlite, archive-aware CRUD/query/
  references, legacy JSON/SQLite migration, cross-archive same id coexist;
  tests 196/119; mypy 116/100.
- QueryResult raw ids, similar_to not scoped, same-archive refs only,
  address legacy; next Agora ObjectRef/query scope.


## Phase A Agora archive scope

- `hellen-agora` `504076a`: ArchiveEngine archive_id scope/storage calls/
  validation; StorageAdapter archive-aware; ObjectRef.from_entity;
  ArchiveCatalog cards in hellen.catalog reserved archive; tests; mypy 89.
- Engine scope fixed per engine; schema shared; catalog re-wrap; deleted
  status not tombstone.


## Archive-scoped similar_to

- `hellen-axis` `b894790`, `hellen-storage` `08b7fcc`: SimilarHit.archive_id;
  similar_to archive_id default legacy/None all; where scope intersection;
  deterministic tie-break; cross-archive same id; tests 197/123; mypy 117/101.
- Full scan; no ACL; JSON/SQLite in-memory; legacy bridge not extended.


## Runtime session/catalog scope fix

- `hellen-runtime` `c56758f`: split session_engine legacy vs catalog_engine
  hellen.catalog on shared storage/registry; session/agent/entities on legacy,
  cards catalog; one-time migration of non-card catalog entities; regression
  tests 207 passed, mypy 97.
- Migration batch fail-safe, conflicts retained; sessions no longer in catalog.


## Phase C: canonical hellen.session type

- `hellen-harness` `252f989`: manifest type_id=session; canonical kinds/axes
  hellen.session.*; ArchiveSessionStore/AgentStore/compactions constants;
  aliases AGENT_ARCHIVE_*; old hellen.agent schema additive preserved;
  tests/mypy 256.
- `hellen-runtime` `cde0009`: tests aligned only.
- Old data not migrated; entry point hellen.session; local compaction schema
  remains separate legacy layer.


## Runtime archive scope config

- `hellen-runtime` `ff1fe45`: HELLEN_ARCHIVE_ID/--archive-id/Runtime arg,
  default legacy, validation/reserved catalog; session_engine scope config;
  catalog fixed hellen.catalog; metadata session_archive_id; tests 209,
  mypy 98.
- Changing archive_id isolates sessions; migration target configured scope;
  blank env default legacy; wrapper normalizes harness entity archive_id.


## Archive-scoped vectors

- `hellen-storage` `6298aa6`: EmbeddingRef.archive_id; ExactVectorIndex
  composite archive/model/hash; archive-aware search/delete/clear/stats;
  builder archive scope/all; shared artifact per archive; tests 131,
  mypy 102.
- Default legacy; delete no all; all-scope dimension mismatch fail-closed;
  source_hashes global; scanned global; rebuild whole.


## Reference policy metadata

- `hellen-axis` `238bfa9`, `hellen-storage` `aeb92d1`: AxisDefinition
  ref_class/ref_archive_scope/on_delete, codec defaults, hard/soft validation;
  tests 208/135; mypy 118/103.
- archive_scope=any and on_delete metadata-only; cross-archive/cascade next.


## on_delete enforcement

- `hellen-agora` `55155d5`: ArchiveEngine.delete preflight restrict/retain/
  set_null/cascade with limits/cycle-safe/soft literal policies; tests; mypy 90.
- Non-transactional rollback best-effort; cross-archive not enforced; soft
  default restrict unless explicit retain.


## Tombstone restore

- `hellen-agora` `f920ff1`: ArchiveEngine.restore with WRITE scope,
  tombstone lookup/include_deleted, state/archive/kind/rev CAS validation,
  DomainError return, preserves refs/facets; tests; mypy 91.
- Restore rev increments; cross-archive/parent/cascade not included.


## Archive-scoped entities endpoint

- `hellen-runtime` `63546fd`: GET /api/v1/archives/{id}/entities read-only
  list/kind/q/include_deleted/pagination; scoped engine; catalog reserved 404;
  safe payload; tests 212, mypy 99.
- Existence entity-or-card; per-request engine; O(N) Python filter; no max
  limit; q not FTS; updated_at heuristic.


## UI archive-scoped entities

- `hellen-ui` `10519cc`: selecting archive card loads /archives/{id}/entities
  into object list; scope pill/deselect/include_deleted; fallback; JS 40, pytest 40.
- No DOM tests; SSE catalog reload doesn't refresh scoped object list.


## Cross-archive references

- `hellen-axis` `6f17ecc`, `hellen-storage` `797e1f7`: ReferenceValue.archive_id,
  ReferenceLink source archive, SAME/ANY scope validation, known by archive,
  cross-archive reverse index, memory/json/sqlite; tests 217/145; mypy 120/104.
- Cross-archive on_delete not enforced; ACL none; QueryResult raw ids.


## Cross-archive on_delete safety

- `hellen-agora` `4d468eb`: cross-archive retain allowed; restrict/
  set_null/cascade fail-safe REFERENCE_IN_USE; preflight mixed; same raw id
  handling; tests; mypy 92.
- Cross set_null/cascade not auto-mutated; ACL none; index-dependent.


## core.parent DAG

- `hellen-agora` `6f103c4`: global CORE_PARENT axis schema sync; parent DAG
  validation put/append with multiple parents/roots, cycle/self/limits,
  same-archive; conflict code; tests; mypy 93.
- Cross-archive parent reject; traversal loads list; tombstone included;
  new ErrorCode not added.


## Runtime similarity endpoint

- `hellen-runtime` `1e740d8`: POST /archives/{id}/similar (alias) exact
  similar_to archive-scoped; archive.read; model/dim/archive isolation;
  caps; safe payload; tests 215, mypy 100.
- k cap clamps; min_score [-1,1]; exact O(N); dimension mismatch may empty;
  raw archive_storage exposed.


## Runtime entity restore endpoint

- `hellen-runtime` `7a67d1a`: POST /archives/{id}/entities/{entity}/restore
  archive.write, scoped engine restore, CAS, safe payload, archive isolation;
  tests 217, mypy 101.
- Conflicts mapped entity_conflict; existence extra O(N); entity_id URL decoded.


## QueryResult canonical keys

- `hellen-axis` `53ce265`, `hellen-storage` `8a71176`: QueryResult.keys
  (archive_id, EntityId), archive_id scope, validation parity, storage
  populate scoped/all; tests 223/145; mypy 120/104.
- Keys tuple not ObjectRef; legacy empty keys; no QueryScope; equality
  includes new fields.


## UI restore deleted entity

- `hellen-ui` `b742208`: restoreArchiveEntity; restores button in
  archive-scoped list, refresh detail/list, 403/404/409/503 messages; JS 40,
  pytest 40; no DOM tests.


## Runtime entity delete endpoint

- `hellen-runtime` `5b434ff`: DELETE /archives/{id}/entities/{entity}
  archive.write, scoped engine delete, CAS pre-check, on_delete restrict/
  retain/set_null/cascade/cross, safe response; tests 219, mypy 102.
- CAS pre-check race; conflict mapping; extra O(N); URL decode; updated_at
  heuristic.


## UI delete artifact entity

- `hellen-ui` `230aa94`: deleteArchiveEntity; Delete button for active
  archive-scoped entities, expected_rev, 409/403/404/503 messages; JS 40,
  pytest 40; no DOM tests.


## Read-only workspace API

- `hellen-runtime` `3e280e7`: session workspace list/read file, workspace.read
  scope, cwd root/path symlink traversal/binary/size protections; tests 220,
  mypy 104.
- Separate workspace.read; dir type; 415/413/403 statuses; 1 MiB cap;
  strict paths; TOCTOU acceptable.


## UI Editor read-only workspace viewer

- `hellen-ui` `6d12b24`: EditorPanel session select/list/navigate/open UTF-8
  readonly, symlink/error handling, editor-context; JS 42, pytest 41.
- No write; no DOM tests; session selection snapshot; old content persists
  on read error.


## Archive stats refresh

- `hellen-runtime` `0bb8e89`: POST /archives/{id}/stats/refresh computes
  object_count active entities + unique artifact bytes, CAS update, event;
  tests 221, mypy 105.
- Empty card archive 409; snapshot non-atomic; missing artifacts skipped;
  raw storage required.


## UI archive stats refresh

- `hellen-ui` `492ee58`: refreshArchiveStats; button in archive stats editor,
  CAS/errors/reload; JS 42, pytest 41; no DOM tests.


## Workspace file write API

- `hellen-runtime` `c26593f`: workspace.write scope; PUT workspace/file
  content/max 1MiB/expected_sha256/atomic replace/symlink deny; read sha256;
  tests 222, mypy 106.
- JSON body; create 200; transport limit; CAS race; symlink target
  fail-closed; read/write split.


## UI Editor write

- `hellen-ui` `c74ecee`/`276f3ac`: writeWorkspaceFile, editable textarea/
  dirty/save/Ctrl-S, expected_sha256 conflict reload, new file guard,
  editor context sha; JS 42, pytest 41; no DOM tests.


## Entity-bound similarity search

- `hellen-runtime` `2d3c548`: /similar accepts entity_id embedding artifact
  (role embedding/embedding:*), model derivation, exclude_source default
  true, parity/model mismatch/errors; tests 223, mypy 107.
- embedding:* candidates not in storage similar_to; media type unchecked;
  default entity excludes source; no UI.


## UI similar objects

- `hellen-ui` `a29573c`: similarArchiveEntities; Similar button in archive detail,
  hits list/click open; embedding errors; JS 42, pytest 41; no DOM tests.


## Archive bundle export/import

- `hellen-agora` `ed9eace`: ArchiveBundle export/import/remap artifacts/
  schema/tombstones/refs/core.parent preflight/rollback; tests; mypy 95.
- Requires empty target; schema preexisting rules; rev reset; rollback
  best-effort; no ACL/audit.


## Runtime archive export/import endpoints

- `hellen-runtime` `e1c264b`: GET /archives/{id}/export,
  POST /archives/import; scopes/reserved/validation/201 summary; tests 225,
  mypy 108.
- Import doesn't create catalog card; 201; artifact_count global; target only
  entities check; card not blocked; body 16MiB; no events/stats.


## Canonical object refs in runtime payloads

- `hellen-runtime` `8554717`: object_ref/ref canonical URI in archive
  entities/restore/delete and read-only entities; tests 227, mypy 109.
- object_ref is URI string; read-only no archive_id; validation all-or-error;
  path whitespace restriction.


## UI archive export/import

- `hellen-ui` `ec29e42`: exportArchive download Blob, importArchive form
  file+target, reload/select/errors/fallback; JS 42, pytest 41; no DOM tests.


## Import creates catalog card

- `hellen-runtime` `10e0e89`: import creates target card copied from source/
  fallback hellen.session, event, rollback on card conflict; tests 229,
  mypy 110.
- Rollback best-effort; card metadata source/fallback; duplicate empty target
  now conflicts; event after card.


## Archive allowlist ACL for tokens

- `hellen-runtime` `f91d0f2`: ClientToken archive_ids/allows_archive/parser;
  archive endpoints/sessions/entities enforcement/list filter/import target;
  tests 231, mypy 111.
- Reserved ACL statuses differ; notes/workspace/etc not gated; configured
  session archive must be allowed; create archive gated.


## Workspace delete/move API

- `hellen-runtime` `c6ef77f`: DELETE file (file only), POST move (file/dir),
  workspace.write, symlink/traversal/parent protections, atomic rename;
  tests 233, mypy 112.
- Move dirs supported; destination 409; symlink fail-closed; TOCTOU races.


## UI Editor rename/delete

- `hellen-ui` `20a1fe7`/`2fbb382`: deleteWorkspaceFile/moveWorkspaceFile; Editor
  delete file/rename file/dir; reopen nested paths; errors; JS 42, pytest 41;
  no DOM tests.


## Workspace ACL coverage

- `hellen-runtime` `5d9dc33`: allowlist ACL already applied session routes/workspace
  endpoints; regression tests allowed/forbidden/legacy/scopes; tests 235,
  mypy 113.


## Chunk embedding roles in similar_to

- `hellen-axis` `8b00ed0`, `hellen-storage` `7bb7afd`: similar_to considers
  embedding and embedding:* roles, per-entity max score, model/archive
  isolation, contract kit; tests 224/151; mypy 121/105.
- Any matching broken chunk fail-closed; empty embedding: suffix accepted;
  full scan; JSON/SQLite in-memory.


## Persistent SQLite vector index

- `hellen-storage` `1d7646c`: SqliteVectorIndex implements IVectorIndex,
  persistent entries/vector blobs, search/rebuild/archive/model scope,
  context manager; tests 159, mypy 107.
- Sync SQLite; full scan; corrupt fail-closed; no sparse/schema migration/
  factory yet.


## Firefox WebDriver E2E scaffold

- `hellen-ui` `7390fe3`: conftest shared ui fixture; stdlib geckodriver WebDriver
  helper; opt-in tests page/Archive catalog/Editor workspace; skipped without
  binaries; verified with Firefox 160 + geckodriver 0.37.1: 44 passed.


## Expanded Firefox E2E

- `hellen-ui` `5f7c382`: stateful FakeRuntime archive/workspace; detail
  Delete/Restore actions; 7 browser E2E (modes, catalog, delete/restore/similar,
  editor save/conflict); 48 pytest passed, node 42.


## Vector index resolver factories

- `hellen-storage` `9bfe702`: StorageResolver make_exact_vector_index/
  make_sqlite_vector_index lazy; tests 161, mypy 108.
- IVectorIndex no close; SQLite created at factory; exact in-memory.


## ArchiveEngine.query_refs

- `hellen-agora` `b30b351`: query_refs/query_objects canonical ObjectRef from
  QueryResult.keys, scoped fetch,pagination, legacy fallback, fail-closed skip;
  tests; mypy 96.
- Skip missing/foreign/tombstone silently; no cross-archive query; no context
  permission check.


## Runtime entity graph API

- `hellen-runtime` `a5b45fa`: GET /archives/{id}/entities/{entity}/parents
  and /graph, direct parents/children core.parent, safe payloads;
  tests 236, mypy 114.
- Children full payloads; only direct; deleted excluded; cross archive same.


## UI entity graph

- `hellen-ui` `5494927`: getEntityGraph; Archive detail graph block with
  parents/children/canonical refs/click open; fake endpoint/E2E; JS 42,
  pytest 48.


## ArtifactVectorIndexBuilder.build_into

- `hellen-storage` `d3f5899`: build_into/rebuild_into any IVectorIndex,
  rebuild target, result index EVectorIndex, SQLite persistence parity tests;
  storage 163 passed, mypy 109.
- build_into replaces target contents; no merge; target requires IVectorIndex.


## Cross-archive query endpoint

- `hellen-runtime` `de7681a`: POST /api/v1/query (alias /archives/query),
  archives list/kind/q/include_deleted/limit cap 200; allowlist/reserved/
  missing; merge deterministic, ObjectRef payloads; tests 237, mypy 115.
- Missing archives fail-closed 404; full safe payloads; O(total) in-memory;
  reserved before allowlist.


## Embedding object binding

- `hellen-storage` `6aa9f08`: EmbeddingRef object_id/object_kind paired;
  VectorHit properties; Exact/Sqlite preserve/migrate columns; builder fills
  entity binding; tests 170, mypy 109.
- Index key still content hash; shared artifact one binding; no strict id/kind
  validation; equality includes metadata.


## Extended Firefox E2E (rename/delete/stats/import)

- `hellen-ui` `5d66068`: stateful fake runtime workspace CRUD/stats/import;
  WebDriver find/send_keys; 10 browser E2E (51 pytest, node 42); SSE error
  retention fix.


## E2E graph clicks / similar hit / new file

- `hellen-ui` `7d62c3b`: 13 Firefox E2E; graph parent/child click,
  similar hit open, Editor new file; 54 pytest, node 42.


## Runtime persistent vector index wiring

- `hellen-runtime` `dbc18ab`: optional vector_index_path env/CLI/Runtime;
  SqliteVectorIndex bootstrap build_into all archive artifacts; similar uses
  index hits binding/fallback; metadata/capabilities; tests 239, mypy 116.
- Index rebuilt at bootstrap only; no live write-through; closed index
  fallback; invalid path fail-fast; skip corrupt; shared artifacts dedup.


## Vector index rebuild endpoint

- `hellen-runtime` `675c8d9`: POST /vector-index/rebuild settings.write;
  rebuild all artifacts on_error skip; metadata/counters; tests 241, mypy 117.
- Blocking sync rebuild; no lock; disabled 409/unavailable 503; counters only.


## Tombstone purge/GC

- `hellen-agora` `bc59bab`: ArchiveEngine.purge DELETE scope, visible/missing/
  CAS/incoming refs incl cross/deleted sources fail-closed, hard delete; tests;
  mypy 97.
- Blocks any incoming ref; no artifacts/archive GC; delete CAS preflight if
  backend lacks expected_rev.


## Runtime media type/import stats + DNS-independent test

- `hellen-runtime` `dad0000`: embedding media type validation (409
  embedding_missing) and import card derived stats; tests.
- browser unavailable test made DNS-environment independent
  (browser_allow_private=True for backend-unavailable branch); full runtime
  suite all passed (243).


## Cross-archive core.parent

- `hellen-agora` `5c46e7d`: CORE_PARENT axis ANY, additive SAME->ANY
  evolution, cross-archive parent traversal/cycles/limits, delete/restore
  fail-safe; tests; mypy 97.
- Traversal reads full archives cached; runtime graph/UI same-archive; bundle
  preflight doesn't traverse external parents.


## Runtime entity purge endpoint

- `hellen-runtime` `b4d0126`: DELETE /archives/{id}/entities/{entity}/purge
  archive.write, CAS, incoming refs fail-closed, hard delete; tests 245,
  mypy 120.
- DELETE only; artifacts not GC; hard delete irreversible; reserved ACL order.


## Conservative artifact GC

- `hellen-agora` `133d148`: ArtifactGarbageCollector all archives/
  include_deleted, referenced/tombstone/keep, dry_run default true, min_age
  conservative, report; tests memory/json/sqlite; mypy 99.
- No timestamp grace; full scan; no lock; artifacts global; failed_errors.


## Runtime artifact GC endpoint

- `hellen-runtime` `f49b6a0`: POST /artifacts/gc (+alias), settings.write,
  dry_run default true, explicit delete, min_age conservative, safe report;
  tests 246, mypy 121.
- Blocking sync scan; hashes in response; failed_errors omitted; scope strict.


## Archive entities sorting + export E2E

- `hellen-runtime` `1c4cde8`: sort_by id/kind/updated_at/rev + order,
  before pagination, safe payload; tests 247, mypy 122.
- `hellen-ui` `a39b401`: E2E export Blob/URL download and new file save;
  56 pytest (15 E2E), node 42.


## Atomic delete plan batch

- `hellen-agora` `a633fbd`: ArchiveStorage.put_many/upsert_many, delete plan
  batch set_null+cascade+target, preflight CAS, atomic bulk on memory/json/
  sqlite, fallback/rollback; tests; mypy 100.
- bulk no native rev CAS; narrow race; custom backends rollback best-effort.


## Harness browser tests DNS-independent

- `hellen-harness` `2f992f4`: browser tool tests use explicit public
  resolver instead of external example.com DNS; full harness suite passed
  (1 opt-in X11 skip).


## Cross-archive graph API/UI

- `hellen-runtime` `16bdb91`: graph parents/children cross-archive via
  ReferenceValue.archive_id/ReferenceLink.source, allowlist omits, safe payload;
  tests 248, mypy 123.
- `hellen-ui` `1e37bfb`: graph cross-archive refs/click opens target archive
  entity, allowlist/error messages, E2E 16; pytest 57, node 42.


## Runtime batch tombstone GC

- `hellen-runtime` `c8e5a88`: POST /archive/gc settings.write dry_run default,
  optional archives (active cards allowed), purge unreferenced tombstones,
  reference_in_use skip, per-archive report; tests 249, mypy 124.
- Omitted archives only active cards; dry-run would_purge; sequential purge
  iterative consistency; generic failed reasons.


## Browser pinning proxy hardening args

- `hellen-harness` `7c30317`: opt-in pinning proxy adds disable-quic/WebRTC
  non-proxied UDP/disable mDNS feature; normalizes user args; tests; mypy 256.
- Best-effort Chromium flags; extensions/direct sockets residual; plain
  browser unchanged.


## UI cross-archive query

- `hellen-ui` `202a366`: queryArchives; Archive search section q/kind/archives/
  include_deleted; cross-archive result click; FakeRuntime query; E2E 17;
  pytest 58, node 42.


## E2E readiness marker

- `hellen-ui`: app sets `window.__hellenAppReady = true` after mounts/events;
  E2E waits for it (fix mode-switch flake); 58 pytest passed.


## Participant lease lanes

- `hellen-runtime` `e1519ec`: SessionLease.participant_id; manager optional
  lanes parallel, default session lock conflicts with lanes; heartbeat/release/
  status/active; tests.
- Status default lane only; API/harness not wired yet.


## Lease lanes runtime API

- `hellen-runtime` `9b0b4e7`: participant_id through Runtime methods/HTTP lease
  endpoints/session detail; lane status/heartbeat/release; tests 253, mypy 125.
- Harness lease backend still default lane; top-level status participant
  semantics; blank query 400.


## Shell one-shot stdin

- `hellen-harness` `6e8a11f`: SandboxCommand.stdin, ShellExecTool stdin
  UTF-8/1MiB, Bwrap run/run_stream pipe stdin, custom runner handling; tests
  fake/real bwrap; mypy 257.
- Persistent stdin/PTY job_start not implemented; stdin not echoed; command may
  print it; custom runner responsibility.


## Participant lease wiring in harness

- `hellen-harness` `f80a717`: Lease.participant_id; ISessionLeaseBackend/
  ArchiveSessionLog/SessionLeaseKeeper/SessionService send/stream/regenerate
  lanes; fallback leases keyed (session, participant); tests; mypy 258.
- `hellen-runtime` `6bcdbd2`: RuntimeLeaseBackend participant lanes/status/meta;
  tests 125.
- Scheduler/run tracker still serialized; fallback in-memory; only send/stream/
  regenerate participant lanes.


## InboxRunTracker participant lanes

- `hellen-runtime` `fc580bb`: lanes per participant; default exclusive; active_for/
  context/participant lookup; begin replacement/end isolation; tests 258,
  mypy 126.
- Scheduler still checks any active; InboxInputSource no-arg selection caveat.


## Parallel participant invocation scheduler

- `hellen-runtime` `7160abd`: scheduler launches queued invocations per
  participant lane concurrently; default blocks, same lane sequential, stop
  cancels; tests 262, mypy 127.
- No-arg active_context caveat for nested invoke; stop marks cancelled not
  requeued; default release latency 50ms; harness timeline concurrent writes.


## Task-scoped run context

- `hellen-runtime` `08031f4`: InboxRunContext.session_id; ContextVar current_run_context;
  invocation task binding; ParticipantInvoker context-accurate from/chain;
  InboxInputSource targeted inbox per task; tests 266, mypy 128.
- Stream does not bind context; strict invoke fallback removed; nested chain.


## Stream run context

- `hellen-runtime` `bd73856`: bind current_run_context per stream iteration,
  reset same task, nested invoke/targeted inbox in stream participant lane;
  tests 268, mypy 129.
- Manual async generator control; context only within iteration; cleanup suppress;
  message_sent after cleanup.


## Landlock write-only shell layer

- `hellen-harness` `bcb88f4`: helper ctypes Landlock write-only mask
  (no read/exec), workspace+/tmp allowed; Bwrap auto/required/off, helper bind,
  python3/probe/degrade; tests fake/real bwrap ABI 11; mypy 260.
- Landlock only writes; bwrap/seccomp cover read/net; auto default; /tmp mount
  caveat; helper /run; required fail-closed.


## E2E Agent/Settings/Notes

- `hellen-ui` `f59c828`: stateful fake notes; 20 Firefox E2E (Agent send,
  Settings forms/right panel, Notes create); pytest 61, node 42.


## shell.job_start initial stdin

- `hellen-harness` `2fd1d60`: optional stdin on job_start, validation 1MiB,
  has_stdin metadata, forwarded to SandboxCommand/run_stream; tests fake/real
  bwrap/timeout; mypy 261.
- One-shot EOF stdin only; persistent PTY no; runtime HTTP job payload no
  has_stdin yet.


## SQLite FTS5 text search index

- `hellen-storage` `d4aba88`: TextSearch DTO/port; SqliteFtsIndex unicode61/
  trigram/Bm25/snippets/archive/axes; builder searchable axes; tests 180,
  mypy 114.
- Requires FTS5 trigram; duplicate FTS tables; token AND not phrase; destructive
  table recovery; no resolver factory yet.


## Runtime text search API

- `hellen-runtime` `572e330`: optional text_index_path; FTS bootstrap/rebuild;
  POST /archives/{id}/search/text (BM25/trigram/Cyrillic/axes/snippet),
  POST /text-index/rebuild; tests 271, mypy 130.
- Index rebuild-only live; disabled 409; searchable snapshot; limit cap 100;
  no UI.


## Embedding provider_id and tombstones

- `hellen-storage` `ab7536e`: EmbeddingRef.provider_id; vector index key includes
  provider, SQLite migration, hit/stats provider; builder explicit/fallback
  derivation.plugin; vector/text builders exclude tombstones; tests 190,
  mypy 115.
- Search without provider may mix providers; provider change leaves old entry;
  None default.


## Text search stale hits/tombstones

- `hellen-runtime` `c839290`: filter text hits against visible entities/searchable
  axes snapshot, dedup per entity best score, limit after filter, candidate cap;
  rebuild uses schema axes; tests 272, mypy 131.
- Dedup one hit per entity; candidate cap 10k; visibility scan cost.


## Hybrid FTS+vector search

- `hellen-runtime` `40fd7db`: POST /archives/{id}/search/hybrid; text+vector
  RRF weights/sources, visible/tombstone filtering, explicit index disabled;
  tests 274, mypy 132.
- Weighted RRF contributions not raw scores; candidate cap; both indexes
  required; repeated validation cost.


## Embedding provider contract

- `hellen-harness` `44b8db2`: EmbeddingModelSpec/Request/Batch/Result,
  IEmbeddingProvider, HashEmbeddingProvider deterministic non-semantic,
  registry/resolver; tests; mypy 264.
- No real model adapters/entry points; hash fallback only; registry in-memory.


## Runtime entity embedding generation

- `hellen-runtime` `a677253`: POST /archives/{id}/entities/{entity}/embed
  archive.write; hash provider default/custom registry; text from searchable
  axes/explicit; artifact+Derivation+entity CAS; tests 276, mypy 133.
- Model key derivation version; orphan artifact on CAS fail; index rebuild
  needed; fixed 409 codes.


## Live vector index update after /embed

- `hellen-runtime` `8306dd0`: upsert EmbeddingRef/vector into configured vector
  index after embed; indexed/warning response; metadata refresh; tests 277,
  mypy 133.
- Index rebuild normalized parity differs; tombstone stale entries remain until
  rebuild but filtered; metadata best effort.


## HTTP embedding provider

- `hellen-harness` `7b3a170`: HttpEmbeddingConfig/HttpEmbeddingProvider
  OpenAI-compatible HTTP via urllib/to_thread; batching/auth/redaction/
  fail-closed errors; tests fake server; mypy 265.
- API key in memory; no retry/redirect policy/TLS pin/custom CA; normalized
  strict; timeout thread caveat.


## HTTP embedding provider runtime config

- `hellen-runtime` `348ece4`: EmbeddingConfig env/Runtime args; HttpEmbeddingProvider
  registration/metadata/capabilities; /embed HTTP+live index; safe api_key;
  tests 279, mypy 135.
- URL metadata not redacted query; only Bearer headers; env ignored without URL;
  explicit None override; custom registry conflict fail-fast.


## Local sentence-transformers provider

- `hellen-harness` `3eb2445`: LocalEmbeddingConfig/LocalSentenceTransformerProvider
  lazy optional import/model_loader injection, to_thread encode, dimension
  inference, validation; tests fake loader; mypy 266.
- sentence_transformers not installed/real weights not downloaded; encode thread
  safety not serialized; normalized strict.


## Local embedding runtime config

- `hellen-runtime` `e319f85`: local model args/env, lazy loader, registry
  alongside hash/HTTP, metadata/capabilities, /embed/live index; tests 281,
  mypy 136.
- Placeholder spec lazy dimension; metadata dimension not updated after load;
  provider_id fixed local; env ignored without model; 503 loader errors.


## Interactive shell job stdin (no PTY)

- `hellen-harness` `2754fcd`: Bwrap run_stream stdin_queue writer; JobManager
  interactive_stdin/stdin_open + input/EOF; ShellJobsTool shell.job_input;
  tests fake/real cat/owner/timeout/cancel; mypy 267.
- `hellen-runtime` `1662751`: shell.job_input capability + has_stdin/stdin_open
  metadata; runtime tests; mypy 136.
- Default stdin closed; 1MiB per chunk; no total bound; no PTY/echo/resize;
  HTTP input endpoint not added.


## Basic PTY mode for shell jobs

- `hellen-harness` `1a40eaf`: SandboxCommand/JobManager/ShellJobsTool pty bool;
  Bwrap wraps via script -qefc; Landlock allows /dev/null,/dev/pts; auto-degrade
  when script missing; metadata pty; tests fake/real bwrap/landlock/timeout;
  mypy 268.
- `hellen-runtime` `3f8499b`: pty in safe shell job payload; mypy 136.
- No resize/termios/raw mode; shell.exec pty not exposed; HTTP input/PTY
  endpoint absent; auto-degrade not fail-closed.


## shell.exec PTY

- `hellen-harness` `daef619`: optional pty bool in shell.exec; SandboxCommand.pty;
  safe pty_requested/effective/degraded/warnings output; auto-degrade missing
  script; tests fake/real bwrap/landlock/stdin/timeout/danger; mypy 269.
- One-shot only; no resize/termios; fake backend assumes effective.


## HTTP shell job input

- `hellen-runtime` `4479628`: session-scoped/global POST /shell-jobs/{id}/input
  data/eof; sessions.write; JobManager.input; 400/404/409/405; safe payload;
  tests 282, mypy 137.
- Global alias no session lookup; empty data/eof no-op; stdin closed code;
  request size/race semantics.


## Optional HNSW vector adapter

- `hellen-storage` `bb8dca9`: HnswVectorIndex IVectorIndex with lazy optional
  hnswlib; partitions archive/provider/model/dimension; metadata sqlite +
  partition files; exact small/filters/min_score; tests fake/skip real; 195
  pass, mypy 117.
- hnswlib not installed/real untested; no silent fallback; save per mutation;
  tombstones accumulate; no resolver/default wiring yet.


## Runtime HNSW backend

- `hellen-runtime` `bdeec48`: optional hnsw_index_path/env/CLI; HnswVectorIndex
  directory backend; mutual exclusion with sqlite vector_index_path; metadata
  backend; rebuild/live embed/reopen; missing hnswlib fail-fast; tests 284
  pass 1 skip, mypy 138.
- hnswlib optional/real fake only; tuning defaults; bootstrap rebuild cost;
  directory semantics.


## Real hnswlib verification

- installed hnswlib 0.8.0/numpy in storage/runtime venvs; real HNSW smoke
  found numpy ndarray truthiness bug in `_query_labels`;
- `hellen-storage` `3b9a82d` fix numpy-safe labels; real smoke passed
  (save/load/knn/delete/reopen); fake tests pass; 195 passed, 1 skipped.
- runtime hnsw tests passed with real hnswlib; mypy 138.


## PTY geometry and raw termios options

- `hellen-harness` `9031246`: SandboxCommand pty_rows/cols/raw; Bwrap stty
  wrapper before bash; shell.exec/job_start schema/metadata; validation
  require pty; tests fake/real stty size/raw/quoting/interactive; mypy 270.
- `hellen-runtime` `8986600`: pty geometry/raw in safe job payload; mypy 138.
- No dynamic resize/termios; raw EOF caveat; script auto-degrade; Landlock
  /dev/null,/dev/pts allow.


## HNSW runtime tuning

- `hellen-runtime` `9dd0b1b`: hnsw_m/ef_construction/ef_search/
  exact_scan_threshold args/env; bounds; fail-fast without hnsw path; pass to
  HnswVectorIndex; metadata/capabilities/rebuild/live; tests 286, mypy 138.
- Tuning not persisted in HNSW directory; env accidental fail-fast; upper bounds
  not imposed; real hnsw test passed.
- runtime spec collects hnswlib/numpy committed.


## Packaged sidecar HNSW verification

- ran `hellen-desk/runtime-dist/hellen-runtime --hnsw-index <tmp>` (0.4.64
  build); startup succeeded, capabilities include `vector_index`,
  `archives.vector_index`, `vector_index.hnsw`; metadata backend hnsw with
  tuning defaults and hnswlib bundled.


## Product PTY helper with separate control fd

- `hellen-harness` `9d8e5bf`: pty_helper.py openpty/setsid/TIOCSCTTY/pump;
  Bwrap helper backend + script fallback + control fd pass_fds; JobManager
  socketpair resize/termios; ShellJobsTool shell.job_resize/shell.job_termios;
  Landlock /dev/null,/dev/pts,/dev/ptmx; tests real bwrap; mypy 272.
- `hellen-runtime` `25dc1f6`: PTY control tool capabilities + pty_backend
  metadata; mypy 138.
- Raw EOF caveat; script fallback no dynamic control; PR_SET_PDEATHSIG cleanup;
  no HTTP resize/termios endpoints yet.


## HTTP PTY resize/termios

- `hellen-runtime` `7ac516c`: POST session/global shell-jobs/{id}/resize|termios;
  sessions.write; JobManager control forwarding; 400/404/409/405; safe payload;
  tests 287, mypy 139.
- 2s control timeout; script/none precheck; termios all-null 400; ack snapshot
  lacks echo/canonical; HTTP approval unchanged.


## Packaged PTY helper presence

- `strings runtime-dist/hellen-runtime` confirms bundled
  `hellen_harness/beta/public/pty_helper.py` and `landlock_helper.py`
  in 0.4.66 sidecar; packaged HNSW previously verified.


## MCP HTTP/2 transport

- `hellen-harness` `681a3bf`: optional h2 extra; McpServerConfig http2
  auto/off/required; McpHttpClient h2 ALPN/h2c, JSON-RPC POST, SSE over DATA,
  redirects/OAuth/proxy CONNECT, timeout/RST/GOAWAY, flow control, close
  DELETE; capabilities/mcp.http2 metadata; tests 12 h2 + existing; mypy 273.
- One h2 connection per exchange (no pooling); push ignored; HTTP/1.1 upgrade
  h2c unsupported; cleartext proxy h2 unsupported; OAuth token endpoint HTTP1.1.


## MCP HTTP/2 connection pooling

- `hellen-harness` `04defd0`: persistent _H2ClientConnection reader/streams/flow
  control; pool key origin/proxy/TLS; concurrent multiplex; per-stream RST;
  GOAWAY/EOF reconnect; pool stats capabilities; tests 15 h2; mypy 273.
- One connection per pool key; no idle/max-stream/health; no inflight retry;
  HTTP1.1 timeout closes client; last headers client-level; no HTTP1.1 pooling.


## MCP HTTP/2 pool tuning

- `hellen-harness` `fe9aff1`: http2_max_streams/http2_idle_timeout config/env/
  mapping; per-connection stream slot limiter; idle close/reconnect; stats/
  capabilities; tests 18 h2; mypy 273.
- Waiter broadcast non-FIFO; timeout cancel notification can occupy slot;
  server request under max_streams=1 may wait; HTTP1.1 not pooled; idle race
  handled by reopen; stats cumulative.


## Optional ONNX embedding provider

- `hellen-harness` `405d4f2`: OnnxEmbeddingConfig/Provider lazy onnxruntime+
  tokenizers; injectable loaders; tokenizer/padding/pooling mean/cls; session
  run/validation/dimension; registry/exports; optional extra onnx-embedding;
  tests 7 + skip; mypy 274; also HTTP/2 auto-fallback race fix.
- Real onnxruntime/tokenizers not installed/tested; rank-3 outputs only;
  input_ids+attention_mask required; CPU provider only; pad token limited.


## Packaged headless agent session smoke

- `hellen-desk` `c0da189`: `smoke-headless.mjs` now creates session via
  `/api/v1/sessions`, sends message, asserts echo agent_turn, reads `/history`
  turns; packed sidecar smoke passed. In-process runtime already had extensive
  session/message/history tests; packaged smoke previously only health/
  capabilities/UI root.


## Runtime ONNX embedding config

- `hellen-runtime` `f5191f2`: OnnxEmbeddingProviderConfig args/env; lazy
  registration; metadata/capabilities embedding.onnx; /embed fake loaders +
  live index; tests 290, mypy 140.
- Placeholder spec lazy dimension; metadata dimension not updated; file/deps
  lazy; input_names needs input_ids+attention_mask; loaders args only.


## Text index lifecycle sync

- `hellen-runtime` `376c0dd`: delete/restore/purge/import best-effort FTS sync;
  response text_index/warning; shared metadata; tests 294, mypy 141.
- Partial sync failure stops remaining import entities; stale rows until
  rebuild; direct storage mutations still not hooked.


## Vector index lifecycle sync

- `hellen-runtime` `331ce8d`: delete/restore/purge/import best-effort full
  rebuild via ArtifactVectorIndexBuilder; response vector_index/warning; shared
  metadata; tests 296, mypy 142.
- Full rebuild cost; partial failure/stale; on_error skip warnings not exposed;
  combined warnings; RuntimeInfo snapshot.


## MCP HTTP/1.1 connection pooling

- `hellen-harness` `eb5addd`: http1_max_connections default 4, idle timeout;
  per-key pool; keep-alive reuse Content-Length/chunked; concurrent slots;
  stale retry; timeout closes affected; SSE no reuse; proxy/TLS reuse; stats
  capabilities mcp.http1; tests 7 + existing; mypy 275.
- SSE/redirect/OAuth close connection; stale retry risk; waiters non-FIFO;
  timeout aborts client HTTP1.1; no pipelining; delete fallback.


## Storage-level text index sync

- `hellen-runtime` `ae55a0b`: TextIndexSyncStorage decorator wraps raw storage
  before adapter/engines; sync live/tombstone upsert/bulk/delete; worker-loop
  index ops; shared metadata/warning; tests 299, mypy 144.
- Sync latency per write; best-effort stale; worker loop dependency; double
  lifecycle sync; protocol delegation caveat; direct storage API no warning.


## Storage-level vector index sync

- `hellen-runtime` `8e14784`: TextIndexSyncStorage extended vector sync; per
  entity old refs delete/artifact embedding upsert; direct storage tombstone/
  delete; shared metadata; tests 302, mypy 145.
- per-entity list_refs/decode cost; shared content hash binding; remove-before-
  extract failure stale; builder metadata; worker-loop dependency; double
  lifecycle sync.


## Real ONNX generated-model smoke

- `hellen-harness` `e37cbac`: real onnxruntime/onnx/tokenizers smoke with
  generated tiny ONNX + WordLevel tokenizer; default loaders; batch/unicode/
  padding/mean/normalized/dimension; fixed tokenizers 1.x compile API and
  numpy single-output unwrap; onnx dev extra only; mypy 275, harness tests pass.
- Artificial opset13 graph only; real transformer exports may need config;
  onnx-embedding extra still onnxruntime+tokenizers; onnx dev only.


## ADR-0017 tool plugin archive-type gating

- `hellen-harness` `f24faac`: ToolManifest requires_archive_types; ToolRegistry
  available_archive_types gating; rejected diagnostics; tests; mypy 276.
- `hellen-runtime` `6d49e7c`: available_archive_types from Agora registry;
  build_runtime wiring; tool_plugins diagnostics safe; tests 304, mypy 146.
- Available map passed only plugin mode (legacy responder path unchanged);
  disabled reason missing-or-disabled; sanitized reasons; capability additive.


## Dynamic kinds for archive types

- `hellen-agora` `af433d7`: ArchiveTypeManifest.dynamic_kinds; DynamicKindSpec;
  registry register/resolve/effective; engine sync/validate dynamic axes/policies;
  tests 207, mypy 101.
- Registry in-memory only; dynamic axis namespace kind.local; kind policies
  local; version/template metadata only; empty axes allows any kind namespace;
  dynamic kinds not in available/tool gating; conflicts fail-closed.


## hellen.notes archive.type plugin skeleton

- new repo `hellen-notes` `0e92355`: hellen.notes manifest (dynamic_kinds,
  template/note/link base kinds), FieldSpec/TemplateSpec/DynamicKindSpec,
  register_template, Template/NoteLink/TemplateApplication DTOs,
  NotesTemplateRegistry; Agora sync/put/get integration tests; 13 passed,
  mypy 20.
- Templates/registry in-memory; no import/export/tools/UI/version migration;
  dynamic axes only persisted via storage schema; no remote yet.


## Obsidian dry-run importer

- `hellen-notes` `d6de78d`: import_obsidian scan/frontmatter/templates/wikilinks/
  folder mapping; ImportPlan/Report; CLI --dry-run; tests 17, mypy 22.
- Real Book1: 191 md, 36 templates, 155 notes, 11 types, 325 wikilinks,
  4 unresolved, reference missing template, episode ambiguous; no writes.
- Minimal frontmatter parser; no name aliases; non-md embeds unresolved;
  body bytes only length/hash; import apply not implemented.


## Obsidian import apply

- `hellen-notes` `c319e71`: apply_import plan -> templates/dynamic kinds/
  notes/body+legacy_source artifacts; idempotent by source path; fallback
  needs_review; wikilinks raw facets; tests 22, mypy 24; real Book1 in-memory
  smoke 191 entries/316 artifacts/reapply skipped 191.
- Dynamic kind schema not migrated; NoteLink entities not created yet; old
  artifacts not GC; rename creates new entity; template_version limited.


## hellen.notes.tools plugin

- `hellen-notes` `77581d0`: `hellen.tool` entry point; manifest
  requires_archive_types hellen.notes>=1,<2; notes.find/read/list_templates/
  create/update; archive engine/storage via context; approval/scopes/CAS/body
  artifacts; tests 25, mypy 26.
- Notes plugin now depends on harness contracts; create requires dynamic kind
  registered; slug/id collisions; old artifacts not GC; no runtime/UI wiring yet.


## Runtime notes plugin wiring

- `hellen-runtime` `2201527`: hellen-notes dependency/lock; archive type
  discovery hellen.notes; notes.tools gating/registration; runtime call tests
  307; PyInstaller spec/build script copy_metadata/collect notes; packaged
  smoke notes gating.
- ToolLoop context does not inject archive_engine yet (notes.* via agent loop
  returns engine_unavailable until harness injection); optional hnsw/h2 venv
  note; spec vs build script optional deps discrepancy; schema notes axes added.


## ToolLoop archive context injection

- `hellen-harness` `f4fb068`: ToolLoop context_metadata; build_runtime passes
  archive_engine/archive_storage; per-request metadata overrides; no mutation;
  tests 278 mypy; notes.* callable via normal agent loop.
- Shallow copy; custom tool_loop not auto-injected; model ChatRequest no metadata;
  storage adapter caveat.


## notes.import_obsidian tool

- `hellen-notes` `14deebc`: notes.import_obsidian WRITE/approval; cwd-contained
  path; dry_run default; apply via apply_import; safe report; tests 31, mypy 27.
- Requires cwd/scopes both even dry-run; engine needed dry-run; partial apply
  errors report; warnings may include frontmatter fragment.


## hellen.media archive type skeleton + dry-run importer

- new repo `hellen-media` `7cbf446`: manifest hellen.media kinds photo/video
  together; 27 axes; policies; dry-run importer path rules; tests 6, mypy 14.
- Real Media dry-run: 1338 files, video 1183/photo 155, unknown 4,
  6 duplicate hash groups, ~9.0GB; no writes.
- No apply/tools/UI/thumbnails/ffprobe/EXIF/audio yet; prefix not manifest axis;
  slug collisions not resolved; source_path absolute.


## Media import apply

- `hellen-media` `d406c16`: apply_import copy/reference; photo/video entities;
  original artifacts; deterministic id from relative_path; idempotent; dedup
  artifacts/deduplicate flag; tests 12, mypy 16.
- Rename creates new entity; reference mode no artifact/verification; same bytes
  different mime fail; old artifacts no GC; full 8.5GB copy not run.


## hellen.media.tools plugin

- `hellen-media` `dc5a133`: media.find/read/import; requires hellen.media;
  cwd-contained import; dry-run/apply; safe no raw bytes; tests 17, mypy 19.
- Requires harness dependency; cwd/scopes both for dry-run; no ffprobe/inspect;
  real 8.5GB apply not run.


## Runtime media plugin wiring

- `hellen-runtime` `61a61e9`: hellen-media dependency/lock; archive type/tools
  discovery; available_archive_types media/notes/session; media real tool calls;
  PyInstaller metadata/collect notes+media; packaged smoke notes+media; tests
  309, mypy 149.
- ToolLoop context risk still noted (runtime registry context works; standard
  harness loop needs check); fresh uv sync optional hnsw/h2 caveat; editable
  version pins; notes tools additive.


## Media ffprobe enrichment

- `hellen-media` `feec90d`: probe_media ffprobe JSON width/height/duration/
  codecs/fps; apply_import probe best-effort fills axes; media.import probe arg;
  tests 23, mypy 21.
- First video/audio stream only; attached_pic caveat; probe failure warnings;
  no artifact; full real Media probe not run.


## Media thumbnail extraction

- `hellen-media` `5b3fa0a`: extract_thumbnail ffmpeg JPEG; apply_import
  thumbnails best-effort artifact role thumbnail; media.import args; tests 30,
  mypy 23.
- Always JPEG; retry first frame; idempotency depends deterministic ffmpeg;
  thumbnail params not stored; real full media thumbnails not run.


## Packaged media tool-path smoke

- `hellen-desk` script `smoke-media-tool-e2e.py`: packaged sidecar + fake
  OpenAI model tool-call `media.import` (approval) -> `media.find` -> archive
  entities query; generated png probe+thumbnail; verifies hellen.media.photo
  entity, safe output; passed on 0.4.82 sidecar.
- Import runs only via approved tool; no HTTP media start endpoint.


## Packaged notes tool-path smoke

- `hellen-desk` script `smoke-notes-tool-e2e.py`: packaged sidecar + fake
  model `notes.import_obsidian` (approval) -> `notes.find` -> archive entities;
  temp fixture and real Book1 (`HELLEN_NOTES_VAULT`) passed: 155 notes,
  36 templates, dynamic kinds; no HTTP import endpoint.


## NoteLink entities on import

- `hellen-notes` `5c03604`: link axes/status; apply_import creates
  hellen.notes.link entities resolved/unresolved/ambiguous; deterministic ids;
  backlinks/template links; update reconciliation tombstone; tests 33, mypy 28;
  Book1 in-memory 191 sources + 325 links.
- No missing_anchor; resolution only current plan entries; stale link removal
  requires DELETE scope; body change revs all links; manual links untouched.


## Real media pilot subset (packaged 0.4.82)

- packaged sidecar + fake-model approved `media.import` on temp workspace with
  4 real files copied from ~/Documents/Owner/Media (2 video VT Unknown,
  2 photo PTR Nature): copy_files/probe/thumbnails/deduplicate;
  4 media entities (photo+video); original/thumbnail artifacts/probe axes
  created; vault originals not modified.


## media.update tool

- `hellen-media` `9bbe10c`: media.update WRITE/approval/CAS; fields title/
  category/subcategory/collection/tags/status/description/location/event/people;
  no-op skip; preserve artifacts/origin; tests 32, mypy 24.
- Scalar clear unsupported; slug/source/mime immutable; provenance changes;
  approval dispatcher; CAS race mapping.


## Session topics/pinning backend

- `hellen-harness` `a627195`: SessionTopic DTO/kind/axes; session topic/pin
  axes/fields; ArchiveSessionStore topics CRUD/move/delete->Unsorted/pin/unpin/
  list ordering; legacy unsorted; archive isolation/reopen; tests, mypy 279.
- cwd still required (no-workspace flow not supported yet); no runtime API/UI.


## Session topics runtime API

- `hellen-runtime` `9c3fddf`: /api/v1/session-topics CRUD/pin/delete;
  sessions topic/pin/filter; create topic_id; scopes/allowlist; delete topic
  Unsorted; tests 310, mypy 150.
- Runtime uses private sessions._log._store; topic/session owner isolation only
  archive/allowlist; create topic race caveat; PATCH pinned no auto order;
  session_pinned searchable axis added.


## No-workspace sessions (harness)

- `hellen-harness` `3279412`: Session/Approval/AgentRecordData cwd optional;
  SessionService/AgentRuntime create_session/request cwd=None; approvals cwd
  None; ArchiveSessionStore omits session_cwd facet; legacy missing -> None;
  rootless workspace/shell tools fail closed; tests, mypy 280.
- HTTP/CLI/runtime not yet updated for cwd None; approvals find_pending scans
  all pending with post-filter for None; root-bound tools still run with
  explicit root.

## Plugin remotes

- `hellen-notes` and `hellen-media` now have GitHub remotes
  `git@github.com:authorlarciss/hellen-notes.git` and
  `git@github.com:authorlarciss/hellen-media.git`, branches `main`.


## Runtime no-workspace sessions

- `hellen-runtime` `d0b22cf`: POST /sessions cwd omitted/null -> None;
  session payload cwd null; messages/history/regenerate/topics/pin work;
  approvals cwd null; workspace endpoints 400 workspace_root_invalid;
  shell/PTY endpoints 409 session_workspace_unavailable; child agent explicit
  cwd denied; tests 313, mypy 151.
- Global shell aliases no session cwd; old clients sending no cwd now create
  no-workspace; UI not updated.


## TemplateApplication entities on notes import

- `hellen-notes` `6f50893`: kind hellen.notes.template_application + axes;
  apply_import creates deterministic app per mapped note, refs note/template,
  source mtime applied_at, frontmatter values snapshot, metadata hashes;
  idempotent/update; stale tombstone; report counts; tests 35, mypy 29;
  Book1 smoke 191 source + 325 links + 152 apps = 668 entities.
- Latest application only (no per-version history/rollback); applied_at from
  note mtime; hard refs may block delete; removed files not reconciled.


## Character archive access policy (harness first slice)

- `hellen-harness` `3427fcc`: ArchiveAccessPolicy DTO/read/write modes;
  role/session profile persistence + role axes; child narrowing fail-closed;
  no-workspace character role works; tests, mypy 281.
- Enforcement in archive query/read/write/backlinks/notes tools not connected
  yet; empty allowed lists mean all; restricted parent rejects child all;
  JSON policy precedence over granular facets.


## Notes archive ACL enforcement (read tools)

- `hellen-notes` `8e39f68`: visibility/owner/canon/subject_character axes
  + importer mapping; notes.find/read/list_templates enforce archive_policy
  allowed archives/kinds/read_mode shared_related/kind_filter; hidden = not_found
  no leak; basic write archive/kind checks; tests 39, mypy 30.
- Global engine query/backlinks not filtered; kind_filter same visibility as
  shared_related; canon not used; write_mode/import ACL not implemented; user
  actor bypasses policy.


## Runtime role archive policy API

- `hellen-runtime` `724a223`: roles create/get/list/update archive_policy;
  GET role detail; strict validation; null clear/preserve; session payload
  top-level archive_policy + profile archive_policy when present; character
  role no-cwd session; tests 315, mypy 152.
- Runtime only exposes/validates/persists; enforcement stays harness/notes;
  explicit session profile replaces role profile; legacy invalid policy -> null.


## Notes write-mode ACL + clarifications

- `hellen-notes` `033a3e7`: clarification append-only kind; write_mode
  all/approval_only/edit_own/append_clarification enforced in create/update/
  import; owner/author_character auto; tests 45, mypy 31.
- approval_only trusts dispatcher approval_id; clarification create-only;
  import checks planned kinds not side-effect kinds; other repos not changed.


## Notes Obsidian export

- `hellen-notes` `2a7360d`: export_vault templates/notes/dynamic/clarification
  exact body + legacy_source frontmatter; excludes links/apps; dry-run default;
  no silent overwrite; path traversal validation; report safe; CLI; tests 53,
  mypy 33; Book1 subset exact roundtrip/import counts.
- No .obsidian config/plugin export; BOM/empty frontmatter delimiters not exact;
  source_path required; created notes get <slug>.md facet.


## Media export/backup

- `hellen-media` `4cdc514`: export_media photo/video original artifacts to
  relative_path; reference fallback source_path with content_hash check;
  optional thumbnails; dry-run default; no silent overwrite; traversal/dup
  validation; safe report; CLI; tests 41, mypy 26; real 5-file optional smoke.
- No metadata sidecar/.obsidian/playlists; overwrite=False nonempty target
  fails whole export per-item; missing thumbnail warning only.


## notes.export_obsidian tool

- `hellen-notes` `46b9ef2`: export tool WRITE/approval scopes
  archive.read+workspace.write; cwd-contained target path; dry_run default;
  overwrite flag; export_vault; safe report; tests 58, mypy 34.
- Approval gate dispatcher; export ignores archive read ACL (backup all notes/
  templates); overwrite=false returns report ok with failed items.


## media.export tool

- `hellen-media` `5bdcdf6`: export tool WRITE/approval scopes
  archive.read+workspace.write; cwd-contained path; dry_run/overwrite/
  include_thumbnails/copy_reference args; export_media safe report; tests 48,
  mypy 27.
- Approval dispatcher; overwrite=false returns report ok with failed; export
  ignores archive read ACL (backup all media); reference fail-closed.


## Packaged media unsorted agent smoke

- `hellen-desk` `smoke-media-unsorted-e2e.py`: packaged 0.4.87 sidecar;
  fake model approved media.import inbox photo -> needs_review -> query entity;
  second turn approved media.update status curated/category Nature/subcategory/
  tags/description -> rev 2 verified; no raw bytes. Passed.


## Template render + migration preview

- `hellen-notes` `c238e4c`: render_template {{field}} strict placeholders/
  defaults/required/options/multi/type errors; preview_template_migration field
  diffs + per-application missing/unknown/invalid/values_diff advisory; tests
  64, mypy 36.
- No conditionals/loops/filters/escaping; no auto-apply/rollback; preview
  doesn't flag schema-only changes if values valid; foreign template_id fails.


## Notes template persistence and tools

- `hellen-notes` `86e2af2`: template_fields facet/persistence; notes.create_template
  WRITE/approval dynamic kind registration; notes.render_template READ ACL;
  notes.create derives kind from template_id; tests 71, mypy 37.
- Description not persisted; create schema still requires kind/title so schema
  validator may reject kind-less create; no rollback on sync failure; legacy
  template without template_fields not renderable.


## Notes missing-anchor detection

- `hellen-notes` `31dbbe0`: link_status missing_anchor; ATX headings and ^block
  anchor check against target body; fenced code ignored; target ref retained;
  warning missing_anchor:<target>; precedence unresolved/ambiguous; report
  counts; tests 73, mypy 38.
- Inline code not excluded; block id limited; heading last segment lenient;
  missing_anchor counted separately.


## Media tools archive_policy enforcement

- `hellen-media` `2d92286`: media.find/read/update/import/export enforce
  allowed archives/kinds/read_mode/write_mode; restricted read fail-closed
  (media no visibility); hidden not_found no leak; approval_only approval_id;
  edit_own/append_clarification deny media writes; export/import whole-plan
  fail-closed; tests 52, mypy 28.
- Policy at tool layer only; library export/apply_import no policy; approval
  gate dispatcher; update denied kind generic permission_denied.


## Template migration apply/rollback (pure)

- `hellen-notes` `9bed6a2`: apply_template_migration old/new/applications;
  defaults added/removed/unknown; validation; allow_needs_review best-effort;
  version bump; TemplateMigrationResult before/after; rollback returns originals;
  tests 81, mypy 39.
- In-memory only; no engine/storage persist; allow_needs_review migrates all
  dirty apps with raw invalid values; mapping epoch applied_at; nested values
  dict copies.
