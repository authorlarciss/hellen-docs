# Alpha readiness: техническая заморозка, backup, performance, security

Статус на 2027-01-06. Цель — закрыть технический минимум перед переносом
основных сил на UX-редизайн/alpha.

## 1. Backend freeze

Зафиксировано:

- новые backend-фичи не добавляются без явного решения;
- допускаются только исправления blockers/security/data-loss/perf;
- optional-адаптеры (MCP HTTP/2, HTTP/1.1 pooling, ONNX, ST, HNSW,
  PTY) остаются за своими контрактами/extra и не требуют новых core-зависимостей;
- user E2E/UX вынесен в отдельный alpha gate (`design/TESTING.md`,
  `hellen-desk/MANUAL_E2E.md`).

## 2. Backup / export / import / restore

Покрыто существующими механизмами:

- archive export/import bundle (`archive_bundle`, runtime `/archives/{id}/export|import`);
- import card/stats; archive_id remap; unresolved references;
- tombstone/restore/purge; artifact GC (dry-run default);
- runtime archive export/import tests:
  `tau/test_runtime_archive_export_import.py`,
  `tau/test_runtime_archive_import_card.py`, `..._import_stats.py`.

Проверено: тесты export/import/import-card прошли (2027-01-06).

Остаётся на alpha/beta:

- пользовательский backup всего data_dir/UI-flow;
- restore после смены версии/миграции;
- проверка целостности bundle на большом архиве.

## 3. Performance baseline (packaged sidecar)

Скрипт: `hellen-desk/scripts/bench-headless.mjs` (запускает packaged
`runtime-dist/hellen-runtime`, echo model, headless API).

Результат на текущем окружении (Linux x86_64, release 0.4.77):

```json
{
  "readyMs": 1354.18,
  "healthMs": 55.08,
  "capabilitiesMs": 6.47,
  "sessionCreateMs": 9.59,
  "firstMessageMs": 10.58,
  "messageAvgMs": 12.16,
  "historyMs": 4.76,
  "sessions": 1,
  "messages": 6
}
```

Метрики — baseline для сравнения, не SLA; учитывают cold start и echo-модель.
Для alpha/beta нужно добавить:

- cold start без debug/с прогретым cache;
- импорт 1k/10k объектов;
- text/vector search latency на 10k/100k;
- HNSW rebuild/index memory;
- PTY/shell job latency;
- AppImage size.

## 4. Security review (технический минимум)

Проверено/зафиксировано:

- scopes/ACL: sessions/archive/workspace/roles/model/settings/blobs;
  restricted tokens и archive allowlist; reserved `hellen.catalog` denied;
- approval flow для tool calls (`requires_approval`), в т.ч. shell jobs;
- sandbox: bwrap + Landlock write-only + seccomp + rlimits;
  PTY helper control fd; Landlock allows `/dev/null`, `/dev/pts`, `/dev/ptmx`
  только при PTY; script fallback не поддерживает dynamic control;
- MCP: OAuth/TLS/proxy/SSE, HTTP/2 and HTTP/1.1 pools, safe metadata,
  secret redaction; pool limits/idle timeouts;
- embeddings: provider_id/model_key isolation, tombstone filtering,
  API keys redacted from metadata/capabilities; URL query secrets — residual;
- browser/desktop: optional/opt-in, fail-closed unavailable; macOS/Windows
  descoped Linux-first;
- shell HTTP API: list/get/output/kill/input/resize/termios under
  sessions.write; start only через tool `shell.job_start` с approval
  (HTTP start endpoint намеренно не добавлен).

Residual risks to track:

- HTTP shell control endpoints use sessions.write (нет отдельного approval flow);
- shell helper cleanup relies on PR_SET_PDEATHSIG/signals/killpg;
- raw PTY EOF not terminating process without timeout/kill;
- MCP stale retry on non-idempotent POST;
- artifact GC min_age unavailable (no ArtifactRef timestamp);
- URL query secrets in embedding/MCP config metadata not redacted;
- browser pinning proxy best-effort, native/non-proxy traffic may bypass;
- real sentence_transformers weights not smoke-tested (optional/heavy).

## 5. Alpha gate checklist

- [x] full test sweep (unit/integration/runtime/UI E2E) passed;
- [x] packaged headless session create/message/history smoke;
- [x] packaged HNSW startup verified;
- [x] real ONNX generated-model smoke;
- [x] export/import tests;
- [x] performance baseline script + numbers;
- [x] placeholder/stub audit cleanup;
- [x] testing taxonomy technical E2E vs user E2E/UX;
- [x] packaged PTY tool-path e2e (`scripts/smoke-pty-tool-e2e.py`): fake model tool call -> approval -> shell.job_start -> PTY helper -> resize/termios/input/eof; HTTP shell start deliberately NOT implemented (separate product/security decision).
- [ ] manual user E2E/UX (alpha stage).


## Packaged PTY tool-path smoke (0.4.78)

`hellen-desk/scripts/smoke-pty-tool-e2e.py` проверяет packaged sidecar:
fake model tool-call `shell.job_start` -> approval -> PTY helper ->
HTTP resize 40x120 -> termios -> input -> EOF -> output contains `hello pty`.

HTTP shell-job **start** endpoint намеренно не добавлен: это отдельное
продуктово-безопасностное решение. Smoke проверяет только approved tool-path
и не означает покрытие HTTP start.


## Packaged media tool-path smoke (0.4.82)

`hellen-desk/scripts/smoke-media-tool-e2e.py`:
message -> approval -> `media.import` (photo, probe+thumbnail) -> `media.find` ->
archive entities query. Verifies `hellen.media.photo` entity and tool path;
no HTTP media start endpoint.


## Packaged notes tool-path smoke (0.4.82)

`hellen-desk/scripts/smoke-notes-tool-e2e.py`:
fixture and real Book1 (`HELLEN_NOTES_VAULT=~/Projects/Books/Book1/obsidian`)
via fake model `notes.import_obsidian` approval -> `notes.find` -> archive
entities. Book1 result: 155 notes, 36 templates, dynamic kinds; raw body not
returned; no HTTP import endpoint.


## Real media pilot subset (0.4.82)

Packaged sidecar fake-model approved `media.import` on 4 real files:
2 videos from `VT Unknown`, 2 photos from `PTR Nature`; copy+probe+thumbnails;
result 4 `hellen.media.*` entities (photo+video), original/thumbnail artifacts,
probe axes; source files untouched. Full 8.5GB import not run.


## Packaged media unsorted agent smoke (0.4.87)

`hellen-desk/scripts/smoke-media-unsorted-e2e.py`:
approved `media.import` on inbox file (needs_review) -> `media.update`
classification (curated, category/subcategory/tags/description) -> rev bump.
Verifies unsorted agent flow through packaged tool path.
