# Hellen — отчёт по работе

Дата: 2026-12-15. Статус: промежуточный, работа продолжается.

## 1. Кратко

Собрано ядро Hellen вокруг четырёх кластеров:

```text
alphabet → axis → storage
archive.type → agora → storage
harness → model/tool/approval/loop
runtime → unified API → UI/desk
```

Сделано:

- разделены `hellen-harness` (бывший `hellen-agent`), `hellen-storage`,
  `hellen-agora` (archive engine), `hellen-runtime`, `hellen-ui`, `hellen-desk`;
- `hellen-ledger` и `hellen-bridge` выведены из продукта/зависимостей и
  архивированы на GitHub;
- runtime стал единым API для sessions/chat/stream, agents, approvals, roles,
  archive entities, events SSE, model settings и blobs;
- harness получил tool/model plugin слои, ToolLoop sync+stream, builtin
  archive/workspace/image.edit tools, approval gate с per-call metadata,
  HTTP model provider, vision и blob attachments;
- UI переведён на unified runtime API, получил SSE, approvals, роли,
  model settings, image attachments и tool steps;
- desk 0.2.0 пересобран с unified sidecar; headless smoke проходит;
- подготовлен `design/RESUME.md`, `design/IMPLEMENTATION.md`,
  `design/product/ui-product-backlog.md` и `scripts/status.sh`.

## 2. Текущие head-коммиты

```text
hellen-docs     a23632a docs: status script and steps-in-GUI backlog note
hellen-harness  645c0ed feat: feed image tool results back to VLM
hellen-runtime   94bf388 fix: include sibling packages in sidecar build
hellen-agora     a27accd refactor: retire legacy Agora read-only provider path
hellen-storage   adbc098 feat: add content-addressed blob storage API
hellen-ui        9fae151 feat: show image thumbnails in tool results
hellen-desk      76362bd release: desk 0.2.0 unified runtime and E2E smoke
hellen-axis      94daaf8 docs: update storage legacy shim status
hellen-alphabet  60176fc feat: namespaced Kind identifiers
```

На момент отчёта `prototype-ui` в процессе переноса оболочки
`design/prototype` в `hellen-ui`; в `hellen-ui` есть незакоммиченные
изменения `index.html/app.js/panels.js/style.css` и asset-тестов. Они не
включены в перечисленные коммиты.

## 3. Что сделано по слоям

### 3.1. Alphabet / axis / storage

- `hellen-alphabet`: namespaced `Kind`.
- `hellen-axis`: date metadata/query, AxisDefinition, KindPolicy,
  namespaced IDs; legacy storage shim помечен.
- `hellen-storage`: отдельный проект; порт, contract-kit, Memory/JSON/SQLite,
  StorageResolver; content-addressed blob storage:
  - `BlobRef`, `IBlobStore`;
  - MemoryBlobStore/FileBlobStore;
  - sha256/media_type/size, квоты, atomic write, permissions, path safety.

### 3.2. Agora / archive

- `ArchiveTypeManifest/Registry/Engine`;
- manifest axes + kind policies синхронизируются в storage schema;
- legacy read-only `AgoraApi`/`IProvider`/`PluginRegistry`/
  builtin bridge provider удалены;
- archive entities теперь отдаёт unified RuntimeApi, отдельный archive HTTP
  server из runtime убран;
- `hellen.agent` archive type расширен:
  - session/turn/step/summary/dyn;
  - `hellen.agent.agent` checkpoint;
  - `turn_attachments`;
  - agent/inbox/result/report.

### 3.3. Harness

- DTO/helpers вынесены из ledger; legacy LedgerSessionLog удалён;
- archive session store/log, dyn через archive storage;
- role/profile/model DTO; orchestration (spawn/start/send/wait/stop/review);
- lease keeper/heartbeat;
- `hellen.tool`:
  - ToolSpec/Manifest/Call/Result/Context;
  - ToolRegistry discovery `hellen.tool`;
  - ToolDispatcher scopes/policy/approval/audit;
  - builtin `archive`, `workspace.read/write`, `image.edit`, EchoTool.
- `hellen.model`:
  - ModelManifest/Profile/Registry; EchoModelProvider;
  - HttpModelProvider (OpenAI-compatible HTTP, stream, usage, tools);
  - OpenAI-safe tool aliases;
  - vision `BlobRefBlock` → image_url data URL;
  - tool result images возвращаются следующему VLM-вызову.
- ToolLoop sync + stream, SessionService.send/send_stream wiring,
  ToolStep archive persistence, approval gate и per-call metadata.
- `Bcf4527`: user-turn blob attachments, blocks, persistence, history/line.
- Model provider: HTTP env/args config, secret redaction.

### 3.4. Runtime

- worker/event loop; SessionLeaseManager; lease backend shared с harness;
- unified RuntimeApi:
  - `health/capabilities/ready`;
  - sessions/chat sync + SSE stream (tool loop/approval);
  - agents (create/list/get/inbox/send/wait/stop, persistence);
  - approvals (list/get/approve/deny, metadata/principal);
  - roles GET/POST/PUT;
  - line/range summaries;
  - archive entities;
  - events SSE;
  - model-settings GET/PUT + `model.json` 0600;
  - blobs upload/download/meta.
- per-client token registry/scopes:
  - sessions, agents, approval, archive, events, roles, model/settings,
    blobs, image.
- runtime больше не запускает legacy `agent_server` и отдельный archive
  server; UI получает unified runtime URL.
- HTTP model config (`HELLEN_MODEL_*`), optional Forge image backend
  (`HELLEN_IMAGE_*`), shared FileBlobStore.
- AgentStore persistence: checkpoint/inbox/result/report, stale recovery.

### 3.5. UI

- полностью на unified runtime API (нет archive backend/agora/legacy agent
  path);
- sessions/chat/stream, approvals metadata/decisions, agents cards,
  tool steps в истории/streaming, image attachments/thumbnails,
  runtime SSE events, debounce;
- role editor (create/update RoleSpec);
- model settings panel (`api_key` скрыт, restart notice);
- JS node tests + Python tests;
- в процессе: перенос оболочки prototype (`Агент/Архив/Редактор`, токены,
  дизайн, чат/composer/params) в `hellen-ui`.

### 3.6. Desk / E2E

- `hellen-desk` 0.2.0:
  - Electron shell запускает unified sidecar;
  - ready JSON validation, token не выходит в renderer;
  - `--data-dir` / `HELLEN_RUNTIME_DATA_DIR`;
  - tray, menu, AppImage packaging;
- sidecar пересобран (gitignored `runtime-dist`);
- `npm run smoke` — headless smoke запускает sidecar, проверяет ready,
  `/health`, capabilities, UI root; проходит;
- `MANUAL_E2E.md` — чеклист пользователя;
- старый AppImage 0.1.1 остаётся старым; новый AppImage 0.2.0 ещё не
  пересобирался.

## 4. Проверки

Последние подтверждённые прогоны:

- `hellen-harness`: ruff/format, mypy 167 файлов, pytest, import-linter;
- `hellen-runtime`: 59 pytest, mypy 40, ruff, uv lock;
- `hellen-storage`: 57 pytest, mypy 90, ruff, import-linter;
- `hellen-agora`: 42 pytest (после legacy cleanup), mypy 81;
- `hellen-ui`: 30 pytest, JS 12, node --check, mypy, import-linter;
- `hellen-desk`: `node --check`, `npm run smoke` — ok;
- `hellen-docs`: docs synced; `scripts/status.sh` показывает clean heads.

## 5. Ограничения и риски

- Lease в runtime/harness in-memory; не переживает рестарт.
- Восстановленный long-lived агент не имеет orchestrator handle; mailbox/async
  state не восстанавливается.
- ArchiveSessionStore history/list_steps/list_dyn сканируют entities; нужен
  query/index.
- Model settings: live apply не реализован; `model.json` 0600 с api_key
  plaintext; GET показывает persisted, не effective override.
- UI: нет DOM/headless тестов; один approval banner; `/steps` N+1; пока
  идёт перенос prototype-shell, визуал может быть нестабилен.
- Local VLM/SDXL: адаптеры и blob/vision/image.edit протестированы на fake
  HTTP backend; реальный Forge/SDXL и локальный VLM ещё не проверялись.
- Approvals: context-only legacy допустим; per-call metadata добавлена.
- Archive write API и `archive.write` scope зарезервированы, не реализованы.
- Релизы: PyPI pending publishers для `hellen-harness`/`hellen-storage`
  созданы, но тегов/публикаций не было; `hellen-ledger`/`hellen-bridge`
  retired, имена не переиспользовать.
- AppImage 0.2.0 ещё не собран; физический E2E пользователем не пройден.
- `hellen-docs/HANDOFF.md`/старые top-level README могут быть историческими;
  актуальный checkpoint — `design/RESUME.md`.

## 6. Что дальше

1. Завершить перенос prototype-shell в `hellen-ui` (Phase A):
   - visual tokens, shell, chat, composer, params, steps timeline;
   - dev page = те же static assets через `hellen-ui`/runtime.
2. Пересобрать AppImage 0.2.0 и пройти `hellen-desk/MANUAL_E2E.md`.
3. Visual/DOM E2E: Playwright/browser screenshots + Electron smoke.
4. Доработать UI product backlog: агенты, архив, редактор, approvals queue,
   вложения, empty states.
5. Core backlog:
   - role/profile/model split;
   - batch `/steps`;
   - live model settings/effective config;
   - blob delete/GC/streaming;
   - production entry points/local VLM;
   - release/tag/publish.

## 7. Как отслеживать состояние

```bash
~/Projects/Hellenic/hellen-docs/scripts/status.sh
```

Канонические документы:

- `design/RESUME.md` — checkpoint;
- `design/ARCHITECTURE.md` — архитектура;
- `design/IMPLEMENTATION.md` — детальный статус по коду;
- `design/product/ui-product-backlog.md` — UI-идеи/продуктовый backlog;
- `design/OPEN_QUESTIONS.md` — открытые вопросы;
- `design/PACKAGING.md` / `PYPI_SETUP.md` — пакеты/релизы.
