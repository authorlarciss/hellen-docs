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
   `object-model.md`, `agents.md`, `context-compaction.md`.
7. `design/architecture/map.json` + `README.md` — карта.

## Текущие решения (кратко)

- 4 кластера: alphabet/axis/storage; agora/archive.type;
  harness/model/tool/workspace; runtime/clients.
- `hellen-axis` — обработка осей; `hellen-storage` — физическое хранилище;
  `hellen-agora` — archive engine (не legacy read-only gateway).
- Сессии — `archive.type: agent` (Session/Exchange/Turn/Step/Pin/Note/
  Summary/CompactionCheckpoint/ModelProfile/ProjectRef/ToolEffect).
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
  (provider/model/params/credential, скрыт backend).
- Compaction: X:Y:Z = 70:15:15; b1=70, b2=85; send guard; только
  пользователь; sealed prefix; static без лимита компакций.
- Pins/notes session-scoped, не сжимаются; Dyn — `hellen.agent.summary`
  (summary_kind=dyn) в archive storage.
- Pending publishers на PyPI: `hellen-harness`, `hellen-storage` (созданы
  пользователем); `hellen-agora` — тот же проект; `hellen-harness`/
  `hellen-storage` ещё не публиковались.

## Состояние репозиториев (на момент обновления)

```text
hellen-docs     cb77c66 docs: runtime sessions API c45bdf1
hellen-harness  da1a79f feat: pass approval_id through HTTP send flow
hellen-runtime  c45bdf1 feat: unified runtime sessions and chat API
hellen-agora    a27accd refactor: retire legacy Agora read-only provider path
hellen-storage  e9d581d ci: add release workflow for hellen-storage
hellen-axis     94daaf8 docs: update storage legacy shim status
hellen-alphabet 60176fc feat: namespaced Kind identifiers
```

GitHub-репозитории `hellen-ledger` и `hellen-bridge` архивированы; локальные
каталоги оставлены как история. `hellen-agent` переименован в
`hellen-harness` (GitHub remote тоже).

## Что уже сделано по коду (дополнительно)

- `hellen-alphabet`: namespaced Kind.
- `hellen-axis`: DateValue/date query; AxisDefinition metadata; KindPolicy;
  namespaced IDs; legacy storage shim помечен.
- `hellen-storage`: отдельный проект; порт, contract-kit, Memory/JSON/SQLite,
  StorageResolver, тесты.
- `hellen-agora`: ArchiveTypeManifest/Registry/Engine; validation/actors/
  scopes/disabled; manifest axes + kind policies sync в storage; ArchiveApi
  read-only + HTTP server; legacy AgoraApi/IProvider/PluginRegistry удалены.
- `hellen-harness`: role/profile/model DTO; identity integration; lease
  keeper/heartbeat; orchestration service (spawn/start/send/wait/stop/review);
  archive.type agent manifest (11 kinds, 84 axes, policies); ArchiveSessionStore;
  ArchiveSessionLog; default runtime/bootstrap на archive path; dyn в archive
  storage; DTO/helpers вынесены из ledger; shared ArchiveEngine; optional
  runtime lease backend.
- `hellen-runtime`: worker/event loop; SessionLeaseManager + heartbeat/status;
  RuntimeApi health/capabilities/lease; ready JSON additive; lease backend
  shared с harness; runtime archive path на ArchiveEngine/ArchiveApi;
  legacy build_api/bridge/ledger удалены из runtime; Agents API
  (`/api/v1/agents` create/list/get/inbox/send/wait/stop) + basic scopes;
  Agents API handles/inbox in-memory.

## Что сейчас в работе / следующий шаг

- `hellen-harness` `eb451df`/`da87f3f`/`0b9af2e`/`374a5de`/`771e83a`/
  `1d365bf`/`a8e6289`/`da1a79f`: tool/model plugins, minimal ToolLoop,
  SessionService.send wiring, ToolStep archive storage, builtin archive/workspace
  tools, approval gate, HTTP approval_id/409 flow.
- `hellen-runtime` `7fc217a`/`6253fe1`/`133875e`/`ec8a5fb`/`c45bdf1`: Agents API
  (in-memory), plugin discovery, per-client token scopes, Approval API,
  unified sessions/chat API; runtime archive path.
- **Running:** `runtime-impl` — runtime SSE/event stream (`RuntimeEventBus`,
  `/api/v1/events`, events approvals/agents/sessions).
- После SSE: streaming POST/UI migration, approval enforcement на send,
  production tool/model plugins, local VLM + SDXL future.
- После него:
  1. подключить tool calls к model/harness loop;
  2. `archive`/`workspace` tools через Agora/storage;
  3. per-client token registry/scopes в runtime;
  4. UI/agents/archive panels;
  5. `hellen.tool` page/Agent API integration;
  6. release `hellen-harness`/`hellen-storage` после pending publishers и тегов;
  7. local VLM + SDXL scenario — будущее, см. `design/product/local-vlm-image.md`.

## Известные ограничения / риски

- Lease in-memory в runtime/harness; не переживает рестарт.
- Agents API handles/inbox in-memory; subagent/reviewer POST синхронный;
  wait cap 60s; SSE/push нет.
- Archive HTTP server: ThreadingHTTPServer + asyncio.run; shared engine без
  runtime-owned loop для write/long operations; auth на ArchiveApi нет.
- `ArchiveSessionStore.history()`/`list_dyn()` сканируют entities; query/index
  позже.
- DTO/совместимые имена: `ledger_root`, `LEDGER_CONTRACT`, authority
  `ledger` остаются; пакет ledger больше не зависимость.
- `hellen-storage` remote/CI есть; pending publisher/тег ещё нужны;
  `hellen-harness` release workflow нужно проверить и опубликовать.
- Sidecar build (`build/`, `dist/`) требует пересборки после retirement.
- `hellen-ledger`/`hellen-bridge` PyPI проекты retired; не удалять/не
  переиспользовать имена.
- `hellen-storage` extraction: legacy axis storage shim ещё в axis до
  полной чистки; bridge/ledger локальные каталоги оставлены историей.

## Как быстро проверить состояние

```bash
cd ~/Projects/Hellenic
for d in hellen-docs hellen-harness hellen-runtime hellen-agora hellen-storage hellen-axis hellen-alphabet; do
  echo "## $d"; git -C "$d" status --short | head -5; git -C "$d" log --oneline -1
done
```

Тесты по проектам:

```bash
cd ~/Projects/Hellenic/hellen-harness && .venv/bin/python -m pytest -q
cd ~/Projects/Hellenic/hellen-runtime && .venv/bin/python -m pytest -q
cd ~/Projects/Hellenic/hellen-agora && .venv/bin/python -m pytest -q
cd ~/Projects/Hellenic/hellen-storage && .venv/bin/python -m pytest -q
```
