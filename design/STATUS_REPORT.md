# Hellen — статус-отчёт

Дата: 2026-12-26. Работа продолжается.

## 1. Где находимся

Все репозитории на `master`, синхронизированы с origin.

```text
hellen-docs      f02c3e0 / 0faa0ca docs: ADR/roadmap sync
hellen-harness   650ab90 feat: harden BwrapSandbox home masking and capabilities
hellen-runtime   4384db2 feat: serialize turn lifecycle fields in runtime API
hellen-storage   9c0ef39 feat: add blob inventory, stats and GC
hellen-ui        5078de1 feat: show turn lifecycle status and error details
hellen-agora     a27accd refactor: retire legacy Agora read-only provider path
hellen-axis      94daaf8 docs: update storage legacy shim status
hellen-alphabet  60176fc feat: namespaced Kind identifiers
hellen-desk      c9a1c6f release: desk 0.3.0
```

Тесты:

- Python: alphabet, axis, storage, agora, harness, runtime, ui — passed;
- UI JS: 35/35;
- desk headless smoke — ok.

## 2. Что готово по слоям

### alphabet / axis

- namespaced `Kind`;
- AxisDefinition/фасеты/KindPolicy/date metadata/query;
- axis storage shim помечен как legacy.

### storage

- `IStorageEngine` memory/json/sqlite, CAS/revisions/lease/append-only;
- content-addressed blobs: `BlobRef`, `IBlobStore`, Memory/File;
- blob quotas/permissions/atomic write/path safety;
- blob inventory/stats/GC: `list_refs`, `stats`, `gc(protected_hashes, dry_run)`,
  atomic tombstone delete, foreign/tmp files untouched.

### agora / archive core

- `ArchiveTypeManifest/Registry/Engine`, commands, relations, import/export;
- manifest axes + kind policies синхронизируются в storage schema;
- legacy read-only Agora provider path удалён;
- archive type `hellen.agent` расширен: session/turn/step/summary/dyn,
  participant, compaction_checkpoint, user_input steps, turn lifecycle,
  owner/visibility, attachments, approvals, agent/invocation metadata.

`hellen-agora` в текущем блоке не менялся: его generic engine уже
обслуживает новые kind/axes из manifest. Изменения ядра в этом блоке шли в
`hellen-storage` (blob GC) и `hellen-harness` (archive type/store/DTO).

### harness

- Tool contract:
  - ToolSpec/Registry/Dispatcher, schema validation, timeouts, quotas,
    concurrency, result envelope `status/error_code`, token-aware truncation,
    audit with input_hash + redacted preview, grants/escalation, deny-cache;
  - description_required + opt-in description generator.
- Tools:
  - workspace.read/list/glob/grep/write/edit/apply_patch;
  - web.fetch SSRF-safe + web.search provider protocol;
  - image.read;
  - shell.exec + bwrap fail-closed sandbox + home masking/cap-drop;
  - shell.job_* + JobManager + runtime API;
  - browser.* direct Playwright adapter + route guard/SSRF/owner isolation;
  - MCP stdio + HTTP/Streamable HTTP + resources/prompts;
  - lsp.query stdio LSP;
  - agent.invoke participant tool + durable invocation scheduler.
- Multi-agent/context:
  - Participants, Turn owner/sender/target/exchange, Pinned/Dyn/Summary/
    Compaction owner visibility, owner-aware ranges;
  - durable inbox: queued/pending/delivered/cancelled, safe-point user_input
    injection, crash recovery;
  - participant-selected send/stream/regenerate, participant role/profile;
  - interruptible subagent wait with parent inbox wake;
  - auto DynSummary generator + owner/source/usage;
  - CompactionCheckpoint + owner-scoped context.

### runtime

- Unified API: sessions/chat/stream SSE, approvals, roles, participants,
  history/line/steps, archive, events, model settings, blobs, shell jobs,
  compactions, summaries, agents, MCP/LSP/browser/shell configs.
- Durable tool audit JSONL; durable inbox; invocation queue/scheduler;
- blob stats/GC API with `dry_run` default;
- runtime Turn lifecycle and participant fields serialization;
- persistent description and dyn-summary settings.

### UI

- 3-column shell (agent/archive/editor), models settings, approvals;
- participants roster + @mentions + sender/target identity;
- inbox queue + inline user_input steps + SSE;
- participant invocations panel + links to turns;
- compaction checkpoints panel + create;
- shell jobs panel: list/filter/output/kill;
- turn lifecycle badges partial/interrupted/failed + finish/error.

### docs

- ADR-0005..0011, tool-research roadmap, context-assembly/compaction,
  RESUME/IMPLEMENTATION/STATUS_REPORT;
- open tool questions закрыты ADR-0010.
- ADR-0011 фиксирует turn injections, range dyn, compaction, multi-agent.

## 3. Что осталось

- Tool contract: полная observation policy, общий observation store,
  workspace.write observation/atomicity, spill_ref/artifact, output_schema,
  parallel_safe/max_result_bytes, enforcement idempotency, audit fail-closed
  policy.
- Web: web.fetch runtime wiring/allowlist-first approval (в работе),
  search provider, browser DNS pinning/async DNS.
- MCP: OAuth, HTTP/2/proxy/custom CA, server-initiated SSE, content redaction.
- Shell: Landlock/seccomp/rlimits, sandbox modes read-only/workspace-write/
  danger-full-access, macOS/Windows, PTY/stdin, persistent jobs.
- Multi-agent: InboxItem в runtime JSON, run-complete queued → top-level Turn,
  parallel per-participant leases, private memory rights/UI, invocation retry.
- Auto DynSummary: отдельный job/budget/observability, async не под lease.
- UI: SSE для всех панелей, pagination, DOM/E2E.
- Desktop P2: Linux portals/AT-SPI, macOS/Windows providers, release/AppImage
  с актуальным UI.


## Обновление после финализации

Добавлено после первой версии отчёта:

- workspace observation store + atomic write/symlink guards;
- audit fail-closed для опасных tools / best-effort read;
- output_schema validation и idempotency cache;
- spill artifacts (ToolLoop + runtime blob sink);
- ToolSpec annotations/parallel_safe/max_result_bytes;
- web.fetch runtime config + allowlist-first WebFetchPolicy;
- browser async DNS validation (DNS pinning residual);
- shell bwrap hardening (home masking/cap-drop/userns);
- runtime shell jobs HTTP API + UI shell jobs panel;
- blob stats/GC API;
- runtime Turn lifecycle serialization + UI;
- MCP HTTP OAuth tokens + runtime config; MCP resources/prompts;
- LSP query + runtime config;
- runtime model-backed auto DynSummary + persistent settings + UI;
- persistent tool_max_result_tokens + UI;
- ADR-0005..0011 synced with code status.

Финальный прогон: Python all passed, UI JS 36/36, desk smoke ok (capabilities=17).

Осталось: desktop P2 providers, DNS pinning/TOCTOU, shell Landlock/seccomp/rlimits/sandbox modes/PTY, MCP HTTP2/proxy/CA/SSE server requests, multi-agent parallel leases/private memory, UI SSE/pagination/DOM tests, release/AppImage.


## Дополнительно после финального прогона

- MCP: OAuth token provider, TLS ca_bundle/tls_verify, HTTP proxy;
- Browser: async DNS validation (DNS pinning residual);
- Workspace: shared observation store, write atomicity/symlink guards;
- Tool contract: output_schema, idempotency cache, annotations/parallel_safe,
  max_result_bytes, spill artifacts + runtime blob sink, audit fail-closed;
- web.fetch runtime config + allowlist-first policy;
- runtime shell jobs HTTP API + UI, blob stats/GC API, compaction SSE event;
- desktop tool family foundation + optional runtime backend (real OS providers
  still pending);
- tool_max_result_tokens persisted + UI; auto DynSummary persisted + UI;
- Turn lifecycle runtime/UI; MCP resources/prompts; LSP config.


## Последнее обновление

- MCP: OAuth, TLS/custom CA, HTTP proxy, resources/prompts;
- Browser: async DNS validation;
- Desktop: tool family + runtime backend + Linux/X11 backend (real input smoke opt-in only);
- shell.job HTTP API + UI, blob stats/GC API, compaction SSE;
- full pytest: all passed (1 opt-in X11 smoke skipped); UI JS 36/36; desk smoke ok.


## Release 0.4.0

- UI 0.4.0; desk 0.4.0; fresh sidecar UI 0.4.0;
- AppImage `Hellen-0.4.0.AppImage` sha256 `647c2228108f861daa0be3b65be7dcd2bad42e422b02967810000d1aec15b845`;
- desk smoke capabilities=30.


## Release 0.4.1

- Исправлен запуск на существующем data_dir: additive evolution strict categorical axis values (step_kind user_input) в hellen-agora `13fedb5`;
- desk 0.4.1, AppImage `Hellen-0.4.1.AppImage`;
- smoke capabilities=30; old data copy successfully мигрировал и runtime стартовал.


## Release 0.4.2

- AppImage `Hellen-0.4.2.AppImage` sha256 `9f3a8e5fce1d0c888e58ab6c43670e55fdfbfd203bc78e6d8ff8410bfc896a07`;
- sidecar `694f97bbc4baedd8dca3d26717cb25083a1a37cf17c40d05e2e15ad999435534`;
- X11 screenshot ffmpeg fallback; smoke capabilities=30.


## Release 0.4.3

- AppImage `Hellen-0.4.3.AppImage` sha256 `717a84c38a178d30a9255fe04db9ae4c064331f68308bd0608beb9b4620e99e6`;
- sidecar `d810c2b10ca37f1e11b53fb7a98971da341a228ef1075cbd48233baca04773c3`;
- shell modes/read-only/workspace-write/danger opt-in/rlimits; smoke capabilities=30.


## Release 0.4.4

- AppImage `Hellen-0.4.4.AppImage` sha256 `e787c9c3ad2aaf7e8aa64ef971c7473c4f707b5c6f152181ad725fb433cce38a`;
- sidecar `0639d6a076a47fd59942449acec5e5e6badc036d23887a6bdb2dcb135cd0b1c1`;
- notes/private memory UI/API; smoke capabilities=32.


## Release 0.4.5

- AppImage `Hellen-0.4.5.AppImage` sha256 `f0dca92c0020ce6c1c6d3a9d998eb2c2a4c26327cf7ee5f1bd78fcf1e44d0075`;
- sidecar `0c4ed4c85dd62a96672b21471f7c0bf5f84d2480d8d14078611f1b00b5e453ea`;
- seccomp BPF, shell modes/rlimits, notes runtime/UI; smoke capabilities=32.


## Release 0.4.6

- AppImage `Hellen-0.4.6.AppImage` sha256 `453818b9970aeb77fc5451225fe46d826c1551625be3f4aa71df65cbb0114f12`;
- sidecar `b27d0ade0fc785a3b4f840fdc597b0e402b752e72913786f68b7f72ab34287d5`;
- MCP SSE server-initiated requests; smoke capabilities=32.


## Release 0.4.7

- UI 0.4.2, desk 0.4.7; AppImage `Hellen-0.4.7.AppImage` sha256 `c0c5f0d047f9fba2ef54e727fc2675c8bac65e2d013266ec1d8518ffc3a3403c`;
- sidecar `d23c7dbc01e1f511a6a153c988dc068b80bff1c073e244e441aa0ce5a5313457`;
- right panel all modes, browser DNS pinning proxy, notes owner validation; capabilities=32.


## Архитектурный план archive system

Зафиксированы ADR-0012..0015 и `design/product/archive-system-plan.md`:
каталог архивов/карточки, `hellen.session`, archive_id partition, ObjectRef,
parent DAG, reference classes/tombstones, values/terms/recursion boundary,
vectors as artifacts + vector index. Следующие кодовые этапы: A (archive_id
partition), B (catalog), C (session type/migration), D (references/parent),
G (vectors).


## Archive system / vectors progress

- ADR-0012..0015 and `design/product/archive-system-plan.md` committed.
- Vector Phase G first slices in hellen-storage:
  - `EmbeddingRef` metadata/helpers;
  - `IVectorIndex` port;
  - `ExactVectorIndex`;
  - `ArtifactVectorIndexBuilder` rebuild from storage artifacts/entities.
- Next code phases: A archive_id partition/ObjectRef, B archive catalog cards,
  C hellen.session migration, D refs/parent DAG, E ACL query, F import/export.


## Release 0.4.8

- UI 0.4.3, desk 0.4.8; AppImage `Hellen-0.4.8.AppImage` sha256 `cc950bd0988b454e929178d9ef1ecc184407571c33bce687264a5aa605bf0055`;
- sidecar `cf4393620e2766a8550670c6a4001495f276ba6633c5311d2ce30c0170c58a47`;
- archive catalog cards API/UI; capabilities=33.


## Release 0.4.9

- UI 0.4.4, desk 0.4.9; AppImage `Hellen-0.4.9.AppImage` sha256 `71de7a7ca46b448e4151f857262b805ded8b00bfcd065aa7b3187d2744590d7e`;
- sidecar `8979e9fb70a4cfc6e8fd36e7e2c3ba831bae7700af8c6f31390aa4ccea41a8e6`;
- archive catalog lifecycle SSE; capabilities=33.


## Release 0.4.10

- desk 0.4.10; AppImage `Hellen-0.4.10.AppImage` sha256 `d7fd81e5e07803c39881ee2f3691034a2e616e0b6b23c1c3e4e592dcf5bda952`;
- sidecar `5486fac12824dc75fed30362970dfcf849d8ec13ee2538247be138e7be45c76b`;
- archive scope fix session legacy/catalog hellen.catalog; capabilities=33.


## Release 0.4.11

- desk 0.4.11; AppImage `Hellen-0.4.11.AppImage` sha256 `68d5c05060dfccc01955d3dc5cfd58273fa93a06dccaf4646b9ff0e59a38a988`;
- sidecar `c8efca54bf78e0c43cd2321b6c758e228ca0ec2a354491d768fc18c4afea8109`;
- canonical hellen.session type; capabilities=33.


## Release 0.4.12

- desk 0.4.12; AppImage `Hellen-0.4.12.AppImage` sha256 `dd793bce0d8de935131f9b850654d026b254859c046d706bda6154863ee96ada`;
- sidecar `ea631aeeb4e2743a60df789de875edefc962997d6c32658a938af8e41c72b3e3`;
- runtime archive scope config; archive-scoped vectors; capabilities=33.


## Release 0.4.13

- desk 0.4.13; AppImage `Hellen-0.4.13.AppImage` sha256 `f17cfb11fdc3428c07fddd19ae18887f1f409b8319255b19d1ba91f4b7a72795`;
- sidecar `e69a91383c25bf4277aeaf572f4ac4657195bccfd4d9cba0f1570e052f0a7995`;
- reference policy metadata + on_delete enforcement; capabilities=33.


## Release 0.4.14

- UI 0.4.5, desk 0.4.14; AppImage `Hellen-0.4.14.AppImage` sha256 `17cca4b47bd67fa25f889c3b7cfeedb496d626fe297d57157197508a74f4c64e`;
- sidecar `199897ee97d931df70e0c1ad4167d78369a13d4815da1211988b1c0893a5fa94`;
- archive-scoped entities API/UI; capabilities=34.


## Release 0.4.15

- desk 0.4.15; AppImage `Hellen-0.4.15.AppImage` sha256 `539d7a9515dfe340af20090907ff68aaf7b8edf40defdbb46be109bbc1440652`;
- sidecar `ab0b6cc400a78816e4b9d1733a24de09a9f9ebbe2267f6224f3d9868b3e2f30b`;
- reference policies/cross-archive refs/core.parent DAG/restore; capabilities=34.


## Release 0.4.16

- desk 0.4.16; AppImage `Hellen-0.4.16.AppImage` sha256 `65d2d3d4db465ba504566fbf63a8e14a59fe975318be6efadcbabba8f84fbd4f`;
- sidecar `e6146ab4f8bd48c96915701de83b13c2580fb9d0b4f691cbea2f05e42ed9173b`;
- similarity endpoint; entity restore; capabilities=35.


## Release 0.4.17

- UI 0.4.6, desk 0.4.17; AppImage `Hellen-0.4.17.AppImage` sha256 `368e51ddfa08dba0c5578fe59aad4da5c49d7cde0c5422eb27f3b61a34956fd1`;
- sidecar `b9236ad20048f152cb60054a235a0f1db2347161df6c9212a8ff69ebeb488559`;
- restore deleted entities UI; capabilities=35.


## Release 0.4.18

- UI 0.4.7, desk 0.4.18; AppImage `Hellen-0.4.18.AppImage` sha256 `d1a2d07cef92faa40b4b23d8ce9cfc462b14f81cf4f95e2d25531bc6507071cf`;
- sidecar `18653045746783d3b6ddd999323167a164ae8df5c393d874ca1e864a02b7efac`;
- delete archive-scoped entities UI; capabilities=35.


## Release 0.4.19

- UI 0.4.8, desk 0.4.19; AppImage `Hellen-0.4.19.AppImage` sha256 `022537bb157be00142193226f4269d49c62d94364faa9980cc2368c6fa929a2c`;
- sidecar `7316539e4bb0e4d9f0442f6666c8d539ec95b536b4583760095ffcf7dbd0a401`;
- Editor read-only workspace viewer; capabilities=37.


## Release 0.4.20

- UI 0.4.9, desk 0.4.20; AppImage `Hellen-0.4.20.AppImage` sha256 `5d83fde4927665a10b7b8101349abbc0c1b554ea7a54b7ea4fc0c7f100f93fad`;
- sidecar `2aaccf38284085a331c00d4a8b3c60d4a30b46b84902a2ce7da0e39aa89bbda5`;
- archive stats refresh API/UI; capabilities=37.


## Release 0.4.21

- UI 0.4.10, desk 0.4.21; AppImage `Hellen-0.4.21.AppImage` sha256 `9b04b979d2a32ddd2bdc6fec13f012996aab2e1ee1db2d06d19e3aaea894f35c`;
- sidecar `80396693481e282f62f5ba8546126c680fd4341a3b728e99becca57a4ee7494a`;
- Editor write/save/conflict; capabilities=38.


## Release 0.4.22

- UI 0.4.11, desk 0.4.22; AppImage `Hellen-0.4.22.AppImage` sha256 `afe24c89bd7be34ad91e922b75fa193f0e6757958f5ae31b3488f3d7531b60de`;
- sidecar `f1cd714955e5d00080642d3eeed7b2887a94d85da068f00f486069af179ea1db`;
- similar objects UI; entity-bound similarity; capabilities=38.


## Release 0.4.23

- desk 0.4.23; AppImage `Hellen-0.4.23.AppImage` sha256 `37c4dfdfc68a241728acf49f08637b8766c956888b4c3489eab0a5620a4ab2a0`;
- sidecar `12c3ca8fd27c6d9d73a4503869828ed2a8006e84658bf4a61b2251744636bee1`;
- archive export/import API; capabilities=40.


## Release 0.4.24

- UI 0.4.12, desk 0.4.24; AppImage `Hellen-0.4.24.AppImage` sha256 `678a902e40f0551def24b9dc7a71655ad9621aecb3245eaf88821a823dc0b043`;
- sidecar `5e74b180a8adcb5b4958ae84c6ecddf96a0cc53c6bb7ca33b0567949698b2c8f`;
- archive export/import UI; capabilities=40.


## Release 0.4.25

- desk 0.4.25; AppImage `Hellen-0.4.25.AppImage` sha256 `f74d465babe0cda3f3206e852cf6ff771ddaa51736211c4ceb6b4c580439c674`;
- sidecar `f2561021543215869ea5ba0d2d798b359dbd9a382b8be049fa88934a61a2d9a8`;
- import creates catalog card; capabilities=40.


## Release 0.4.26

- desk 0.4.26; AppImage `Hellen-0.4.26.AppImage` sha256 `761aeaca2851330ae2c6e0c5e7d141fbe02181eca3bc054fd2f3992231f32b19`;
- sidecar `65b48d34d036d9254533039e2aac2bb8a3ff874784b219279f69307bc226ac22`;
- archive token ACL; capabilities=40.


## Release 0.4.27

- UI 0.4.13, desk 0.4.27; AppImage `Hellen-0.4.27.AppImage` sha256 `ee21677e29fd5d3a89ee2f03849d5d2b46b14cd067e4f932e90499b2a091dc31`;
- sidecar `62bb5eadb3e4166deb6c513bd4a60ab49f5a3b256bbd569118bcc80b00b47c7c`;
- Editor rename/delete UI; capabilities=40.


## Release 0.4.28

- desk 0.4.28; AppImage `Hellen-0.4.28.AppImage` sha256 `a0ee4429b2772117db257bd2d719b9569e6adb3d5179b6a04e628233cbdbad51`;
- sidecar `734778d876cd7187eca6af27f4f9b0118b7c91418b850ce52e913fe8add0a32f`;
- chunk embeddings similar_to; capabilities=40.


## Release 0.4.29

- UI 0.4.14, desk 0.4.29; AppImage `Hellen-0.4.29.AppImage` sha256 `60f768f3887f9d5a69d39b1f689bcfb77ba2953799d7fdf37c5c8f19d78aa96c`;
- sidecar `2b1dc70e6ca7fd496d41828b393b4f1d4190cd44bc5a8c1861876cd05c72d959`;
- detail Delete/Restore + expanded Firefox E2E; capabilities=40.


## Release 0.4.30

- UI 0.4.15, desk 0.4.30; AppImage `Hellen-0.4.30.AppImage` sha256 `f2f055c3d0a35f082756c4feff167697329e046e7e502c4e174c075f7e205664`;
- sidecar `232fa27f9fb773c569b0f959962aac2e51b92cf183254d39dec632890c382250`;
- entity graph API/UI; capabilities=40.


## Release 0.4.31

- UI 0.4.16, desk 0.4.31; AppImage `Hellen-0.4.31.AppImage` sha256 `ff94853e701f84ec55768736c29e9f07f1b5ab7945fbc8037542cbc3061488be`;
- sidecar `1124c1591e0064ddb6b954d85f1ce250d6707c67d67bd73507ad4e6d6e94c825`;
- cross-archive query, vector object binding/build_into, 10 Firefox E2E; capabilities=41.


## Release 0.4.32

- desk 0.4.32; AppImage `Hellen-0.4.32.AppImage` sha256 `0de62a135463c91619315a6a3f19ef7b821f024291a9bd05a0b4b0583aaf24b4`;
- sidecar `26d25ffe80e25fc1134b30202de964f418e778c309002159f0eaf33f77b2f92d`;
- persistent vector index wiring; capabilities=41.


## Release 0.4.33

- desk 0.4.33; AppImage `Hellen-0.4.33.AppImage` sha256 `eabf7f6aaf085ee8d5e0d09646c412add65ed6ff7ecb4e391180e972eb74932e`;
- sidecar `9b4aa1b72f99f3127af1f5520534163a515b6e7d2b3d315347c7bad3ce05029e`;
- vector index rebuild endpoint; capabilities=41.


## Release 0.4.34

- desk 0.4.34; AppImage `Hellen-0.4.34.AppImage` sha256 `5a670084159ffbb45c29061c6be3936346b888dfc3955d7adbb5ee691d5c49ba`;
- sidecar `b151b8750b1630015a615b9c43ddf7fd993c38798d509b13fe3ec6360facbca3`;
- tombstone purge/GC; capabilities=41.


## Release 0.4.35

- desk 0.4.35; AppImage `Hellen-0.4.35.AppImage` sha256 `634aead64be1103ff453d34d38cc0b080cfa2f274349ee575a765e4c8c9e76bc`;
- sidecar `cd0ffc9836d476403ffff9ac32bfcb4244e0867806a0ac5044a18755dfbaac07`;
- embedding media type + import card stats; capabilities=41.


## Release 0.4.36

- desk 0.4.36; AppImage `Hellen-0.4.36.AppImage` sha256 `2b72da50ba5470e41f1075ab9f834fc27824e0c029c582205504c74b57e05b95`;
- sidecar `8b7d5c5f2cc3813a66ab2e6e19be49b387e8a7870fddf50c3501d9386dc94079`;
- cross-archive core.parent; capabilities=41.


## Release 0.4.37

- desk 0.4.37; AppImage `Hellen-0.4.37.AppImage` sha256 `ac3e513a2c4b219fa9c7b1f4219dddb774c590202b8b83399059cb7289e71f02`;
- sidecar `7a3288156a3fa689f0d3fafcb944f53584be001c2ef59ff534d85daf9b46877f`;
- runtime entity purge endpoint; capabilities=41.


## Release 0.4.38

- desk 0.4.38; AppImage `Hellen-0.4.38.AppImage` sha256 `4f43267131f96388089df67070c2e36ff025b0f7060ba0efe1f1b15873d3c95a`;
- sidecar `84f7f8a06ada43f199eed7116e3a69f6b00fb8931866b5b9a9116b768081bd02`;
- artifact GC API; capabilities=41.


## Release 0.4.39

- desk 0.4.39; AppImage `Hellen-0.4.39.AppImage` sha256 `cc7e1b82df83d135a4e6fdd4709a9ed926cbec77a069f1b8b079081c108106d0`;
- sidecar `2714daa9003ec690b45ca9ef806389e896cd042c5fbcc9c8075f107e793a4aa2`;
- entity sorting; 15 Firefox E2E; capabilities=41.


## Release 0.4.40

- UI 0.4.17, desk 0.4.40; AppImage `Hellen-0.4.40.AppImage` sha256 `498dcf26841e0a07295dc3fcea1f8401efd134ee0d865c74bcc3d764cdc66e50`;
- sidecar `c3de0d487a97b46fff7fbec7d09c8cd17e268d0f348a0658e77cbc8a2931877c`;
- cross-archive graph API/UI; capabilities=41.


## Release 0.4.41

- desk 0.4.41; AppImage `Hellen-0.4.41.AppImage` sha256 `924c108309cea59cd480b0fe7c812be72c939b902b920e7da34930f74517e509`;
- sidecar `bcd0a656036987436983dd6abd1a2ccbe767f8ed58cddce3d8c2d041eb8cde32`;
- batch tombstone GC; capabilities=41.


## Release 0.4.42

- UI 0.4.18, desk 0.4.42; AppImage `Hellen-0.4.42.AppImage` sha256 `dd8a7adf34662d7ca6d890a46e4121418b6936ed415e8571e4fb8211b0a7f93f`;
- sidecar `1c519e29cccfdf480f881800bb9c1efbb9c15cb1e7ef6832de13610cc31527c1`;
- cross-archive query UI; browser pinning hardening; capabilities=41.


## Release 0.4.43

- UI 0.4.19, desk 0.4.43; AppImage `Hellen-0.4.43.AppImage` sha256 `369f0d59de8c26a6fe3cd8dba99d054717c5ff03ab95cb64181fcba815bd2dbb`;
- sidecar `ca6c478acf80971a1d9e3d3df25bc03b7a0fb7977377d5856123f5d070bfe5e2`;
- E2E readiness marker; capabilities=41.


## Release 0.4.44

- desk 0.4.44; AppImage `Hellen-0.4.44.AppImage` sha256 `2dcdcabb63b1d20e73c5b9971c7ff43813a91af98ca2678f0476e0d86ff870c4`;
- sidecar `06c75164c79f69e801a9c1907cc63e4687d6e912ae8338b3c81a53528e1b44f7`;
- participant lease lanes API; capabilities=41.


## Release 0.4.45

- desk 0.4.45; AppImage `Hellen-0.4.45.AppImage` sha256 `08bc563dde6d16198ce8069980c2f308bd48471e4d446e5a193cb65c821273e3`;
- sidecar `c58f7aea322be22fb7d2523c7a1250b238ea475ad168c7f357cb50f1da7c6f21`;
- shell one-shot stdin; capabilities=41.


## Release 0.4.46

- desk 0.4.46; AppImage `Hellen-0.4.46.AppImage` sha256 `e15288944bbcd1ed54631c2f5a8396e3d5aa2b8858c5d92d4e4f9233d653f577`;
- sidecar `e24de567fe12caac814e8a9ac821eaf24911dd897e143ab5792d1e2af2bc0149`;
- participant lease wiring; capabilities=41.


## Release 0.4.47

- desk 0.4.47; AppImage `Hellen-0.4.47.AppImage` sha256 `b290303a1ec88a021f0bd62421578663c8bffaa989bd19144911a42945f08ac3`;
- sidecar `c335bbb3f89c1d973abd3f6e87a8ec232dd562ee8b395d9493323abb27385f67`;
- parallel participant invocation scheduler; capabilities=41.


## Release 0.4.48

- desk 0.4.48; AppImage `Hellen-0.4.48.AppImage` sha256 `34ff87c8a36229905cebad40a691ac2d5a021ca5ab21e91e66b29afedb2dff97`;
- sidecar `af8b03a584f74fab2f3a3860b88caae2b8d80808aa8b23702dee269422ce7cb4`;
- stream run context; capabilities=41.


## Release 0.4.49

- desk 0.4.49; AppImage `Hellen-0.4.49.AppImage` sha256 `3eb6026ec40a6eaacf7ba267d0e60c86c0586287c00ff0fc6e12d694ec575bd7`;
- sidecar `e1a9ada821f81830254c8d3fdcf8f2bdf1f58d8bd6fd52fb2eb86641d5ebe994`;
- Landlock write-only shell layer; capabilities=41.


## Release 0.4.50

- desk 0.4.50; AppImage `Hellen-0.4.50.AppImage` sha256 `6a544a22af4445c9103dbe6163d4e70e622bae3428e09b6b1d3b28cb7966b50c`;
- sidecar `25e0e4332cc4cec627ac9c88441293a4114225838b7dccc21fd980d6a02ba813`;
- shell.job_start initial stdin; capabilities=41.


## Search plan (ADR-0016)

- embedding models: multilingual-e5-base default, bge-m3 quality, MiniLM
  low-resource; SigLIP image; provider plugin contract.
- vector: exact fallback now; HNSW first ANN; IVF-PQ/quantization later.
- text search: not FTS yet; plan SQLite FTS5 unicode61/BM25 + trigram,
  searchable axes, archive scope, hybrid FTS+vector.


## Release 0.4.51

- desk 0.4.51; AppImage `Hellen-0.4.51.AppImage` sha256 `483ddae2dc1d2f58247820be77bc1e6239c6b90f2f72e79a7d1a4d2f9f35b28d`;
- sidecar `dde3a8456a975b6ff48113fb66945c1b573fa2920cbb6efc4050008f9c0056f3`;
- text search API/FTS5; capabilities=41.


## Release 0.4.52

- desk 0.4.52; AppImage `Hellen-0.4.52.AppImage` sha256 `eda680068e5a62cf4e2d7b39d7e497fc9c8d30e4aa8ac9caa5a5c5601d4569db`;
- sidecar `558f796427bd695a0ce7bd022d3b5b7b916587862cebcecc05f96375887ee2ad`;
- text search tombstone/stale filtering; provider_id; capabilities=41.


## Release 0.4.53

- desk 0.4.53; AppImage `Hellen-0.4.53.AppImage` sha256 `abfbcc03ccc6aa8adc28df09af1f06d3aa5d1c5c9e0d7b56a273140aaa285d39`;
- sidecar `219759374635200329c70abc75977ca71e989338b5d0929f827991b649a135f7`;
- hybrid FTS+vector search; capabilities=41.


## Release 0.4.54

- desk 0.4.54; AppImage `Hellen-0.4.54.AppImage` sha256 `064c44fe279ea2dab5fc18e524754549eb1964c5f9798c449f14a59a60fca90a`;
- sidecar `1b97843e4ae3bf4642d6edc0cfef0bbc542e0204b5a972380a3215dfd53c307f`;
- entity embedding generation; capabilities=41.


## Release 0.4.55

- desk 0.4.55; AppImage `Hellen-0.4.55.AppImage` sha256 `a7df9c91139406b795ef564476131f1256a469241ff82cd2aa7ee2b611c41a01`;
- sidecar `07e27ce3f4b3e50ba97b01b33282f989a6d8a8cbecf0cc2a3665b9b28ca7cce1`;
- HTTP embedding provider runtime; capabilities=41.


## Release 0.4.56

- desk 0.4.56; AppImage `Hellen-0.4.56.AppImage` sha256 `78bf81fe9539c33c35cbfd6b736ffa81f24d6009b708fca753005aaaedcdeea5`;
- sidecar `885f859c33c21749cd345b447182ad4b8820b66c07d9ac7a78e239e838dafb41`;
- local embedding provider runtime; capabilities=41.


## Release 0.4.57

- desk 0.4.57; AppImage `Hellen-0.4.57.AppImage` sha256 `e8fb063cb004e197518c83020857e12b4f2e2cfddb76ee64a939df7bb6a2b37e`;
- sidecar `521f39e7d936d436e85502257447e180f249e25b9813d6e6505a14b6054f2320`;
- interactive shell job stdin; capabilities=41.


## Release 0.4.58

- desk 0.4.58; AppImage `Hellen-0.4.58.AppImage` sha256 `46a701cb84d2b4fba381759a2425d0962ea441c63ccb54dc22f5cf538c8e6415`;
- sidecar `48e3d2f6e9e8a264aa277e5fdaa2cd06acdcd797e2e413d0d6fb3b7ab84ba321`;
- basic PTY shell jobs; capabilities=41.


## Release 0.4.59

- desk 0.4.59; AppImage `Hellen-0.4.59.AppImage` sha256 `695c9577a723e84b893d106adc2c6d4e097d4b3ace99c70d624427373ee0e174`;
- sidecar `718687cdbfc13a28b817864ca469874e15e930cf4254337a22f4f4e4ff69f939`;
- shell.exec PTY; capabilities=41.


## Release 0.4.60

- desk 0.4.60; AppImage `Hellen-0.4.60.AppImage` sha256 `c1ab7e1313c586e340cd5318b6a1aa279d6b1ea063d447bf282761315b91b7c4`;
- sidecar `0a26b0627ee5bedcc735ff7e7ed477bba155d98ee1f5d9c179e98ff8f78ec4db`;
- HTTP shell job stdin input; capabilities=41.


## Release 0.4.61

- desk 0.4.61; AppImage `Hellen-0.4.61.AppImage` sha256 `4a733a45f5ad9a01719751383b93e1bedfa2e43894eaf3dd30ee4b9c8f3d3921`;
- sidecar `d851fbc6647f8dae00c97570e944440b83553bb5cf87edfa5f939567d8e826ac`;
- optional HNSW runtime backend; capabilities=41.


## Release 0.4.62

- desk 0.4.62; AppImage `Hellen-0.4.62.AppImage` sha256 `ef3d9363f0e39bb8f7b5c73837eda82ad62ee0fe263ef3a25862a9d03dcbda10`;
- sidecar `df828c57934b4db45df3ae665c11bd285866c289f0839b809aacbd5f67b5c0c3`;
- HNSW numpy fix + bundled hnswlib/numpy; capabilities=41.


## Release 0.4.63

- desk 0.4.63; AppImage `Hellen-0.4.63.AppImage` sha256 `3110f140e000950a8a018dc122c8b2b174570ad062e1408c7193f0b35d654ddf`;
- sidecar `d22d2ba6c8ff2e3f2f1dea40fd0adbc05480a087839994430ead950935730b35`;
- PTY geometry/raw metadata; capabilities=41.


## Release 0.4.64

- desk 0.4.64; AppImage `Hellen-0.4.64.AppImage` sha256 `6a84952f9454d8db28418911a4a40ecf564defb5784371991adf078fab565bb5`;
- sidecar `03f7de92e05116dc8296b50d086506ae08d974f7ede8e3469ecb76339afcdecd`;
- HNSW runtime tuning; capabilities=41.


## Release 0.4.65

- desk 0.4.65; AppImage `Hellen-0.4.65.AppImage` sha256 `eb9dc5e1c97af59a7722c85e28406ae0c217d3cd1474012a823d0d36b38cb3cc`;
- sidecar `5e50c2f2bf3d3cfb51f4332bfb0a038005ccc8e29be518db653dd054e2f028e1`;
- product PTY helper + control fd; capabilities=41.


## Release 0.4.66

- desk 0.4.66; AppImage `Hellen-0.4.66.AppImage` sha256 `8f7d1c27367d1bc0864e1b92123d382a058c98383a6569ed4026be248085ebbc`;
- sidecar `5f3d64a0ecc5b817f414104d26386e86fb15a8c2e7792912930b6a1040d33a5e`;
- HTTP PTY resize/termios; capabilities=41.


## Release 0.4.67

- desk 0.4.67; AppImage `Hellen-0.4.67.AppImage` sha256 `32a8a9a2b6a7d2acd7bdd191e55aba64f6b01c53d132c3c8927ed1528c2ac3d9`;
- sidecar `e3e61920b34720cfc80e2bcc6f5a69c9bc0f086884774e45be97ef5d642983fa`;
- MCP HTTP/2 optional transport; capabilities=41.


## Release 0.4.68

- desk 0.4.68; AppImage `Hellen-0.4.68.AppImage` sha256 `9b55cbfcf4681546194e18e806e77af7b48dda9886e6c0adb0460a3afe0d8af9`;
- sidecar `036a793a90ad9fe455117cdc858a46da40cb3b80f06f2182b03b0df5ab293d0a`;
- MCP HTTP/2 pooling/multiplexing; capabilities=41.


## Release 0.4.69

- desk 0.4.69; AppImage `Hellen-0.4.69.AppImage` sha256 `41bfae5c893586d7f84df3f84765450379e9056886154bde41819a632fd38d18`;
- sidecar `c166705cc5852545929b668f4f2ad17f51574552378f4bd5dc30cd980e529e2e`;
- MCP HTTP/2 pool tuning; capabilities=41.


## Release 0.4.70

- desk 0.4.70; AppImage `Hellen-0.4.70.AppImage` sha256 `a7661e0c38e75664053ec858964dae66cdd86f9cf38e4bd5b63cdf48facf7ef2`;
- sidecar `6dc554d97427e4043d99ffa66a6f3246d91edf545633cedae9bbac6a7ff857de`;
- ONNX embedding runtime config; capabilities=41.


## Release 0.4.71

- desk 0.4.71; AppImage `Hellen-0.4.71.AppImage` sha256 `0b2f91e1986e8d19abd3abcd97a0adfb91559cd883469c5ab92adcab8466abdb`;
- sidecar `6832b788e12ef27f4e879433caea2ba142db0fe139a1911496b92b55ca294a26`;
- placeholder/stub cleanup; capabilities=41.


## Release 0.4.72

- desk 0.4.72; AppImage `Hellen-0.4.72.AppImage` sha256 `f45a59ad805f4034de418c3770ed61ca50940b97266352d20503dfd3b4b74a41`;
- sidecar `0744db760ea327805b8433d17b09639622b901cac2fa9bfff9ad6cf0aaf7113a`;
- text index lifecycle sync; capabilities=41.


## Release 0.4.73

- desk 0.4.73; AppImage `Hellen-0.4.73.AppImage` sha256 `933ac19510fc6bec1d6c229af60e5bbc44d2fb758856db5c4fcd43b964ad7828`;
- sidecar `0e14f779acd862575db2d1060f08c58edecaad25d8eab303f3ebb90b96747d4e`;
- vector index lifecycle sync; capabilities=41.


## Release 0.4.74

- desk 0.4.74; AppImage `Hellen-0.4.74.AppImage` sha256 `9c1a6e02ad2dfcb6273e6e02aa34e09452c83dad0d5999a30e2f3b40d3e0b222`;
- sidecar `870cc5b6332676d0ea40fad72d2b0c49438f88cfa63bbecc4bfc07e24c3d7d65`;
- MCP HTTP/1.1 pooling; capabilities=41.


## Release 0.4.75

- desk 0.4.75; AppImage `Hellen-0.4.75.AppImage` sha256 `7a5b2b3ce09ce6eca94238d5294b56fb792e0007d7afdb88f558cd675024a393`;
- sidecar `4269bbe33a56455a8536734cf5c39cf649361d815b32868febb8073ce65f9577`;
- storage-level text index sync; capabilities=41.


## Release 0.4.76

- desk 0.4.76; AppImage `Hellen-0.4.76.AppImage` sha256 `d496537b892b2aa5debc128cb1ba74666cd97e8cfd094e8f5d68d48c96494d5e`;
- sidecar `018433f75d21e02b1d96f2aa1d57868246399489141681e633e64edc52d63ae0`;
- storage-level vector index sync; capabilities=41.


## Release 0.4.77

- desk 0.4.77; AppImage `Hellen-0.4.77.AppImage` sha256 `749c3833d94e5bd575f96025f22a819e6bdd2d36898d53cd317bdcc4f0b31c4e`;
- sidecar `ae1a362baf1c2a6c1d9cc2d84095aa97b74cd3532388f630476b7e893b3e41a2`;
- real ONNX smoke compatibility; capabilities=41.


## Release 0.4.78

- desk 0.4.78; AppImage `Hellen-0.4.78.AppImage` sha256 `79fa2ed9e07b6023b15e19d0a2bad891bb4f12190df0c477b263de588fe94418`;
- sidecar `635c86499fcaba009d7ff597a24aabc262e2a4e101b1b2335868a075fce19299`;
- shell scopes master fix + packaged PTY tool-path smoke; capabilities=41.


## Release 0.4.79

- desk 0.4.79; AppImage `Hellen-0.4.79.AppImage` sha256 `717ac3d69392ea8c9727cf6b44dd7f1cfe689b3cffa8380d7a1acfd380d7177d`;
- sidecar `482b5c1a1f0849d968d302b1c8bc78e454c4f5de2a14d672428a7a9409986ae3`;
- ADR-0017 tool plugin archive gating; capabilities=42.


## Release 0.4.80

- desk 0.4.80; AppImage `Hellen-0.4.80.AppImage` sha256 `5346ee03338cee64039f84ed09404cee755a167252c7fb6ed598a537afcb0f01`;
- sidecar `0e8e116054d92acff833184d4f30a349fb0e334474f47c4a24c98b7c9d02781b`;
- hellen.notes plugin wired; capabilities=42.


## Release 0.4.81

- desk 0.4.81; AppImage `Hellen-0.4.81.AppImage` sha256 `a6aaa728439171c93a8f497e821ef9191f140c6c6e7af66ad43760e0952b6e27`;
- sidecar `ec997ae523022f718fba2fe0be6857ac9158dc53d17b09d8a62f863bece1b6f6`;
- hellen.media plugin wired; capabilities=42.


## Release 0.4.82

- desk 0.4.82; AppImage `Hellen-0.4.82.AppImage` sha256 `bfce7b2274aa57a1169db445deb1650c4616d3f2098f3f6c7685f75d41cc1aea`;
- sidecar `f13555f888a76fd82ec095dc65c821b99e21e7038f2206f98a6c2f51bde369da`;
- media probe/thumbnails; capabilities=42.


## Release 0.4.83

- desk 0.4.83; AppImage `Hellen-0.4.83.AppImage` sha256 `22d83f5ed835960fb9ad74dc7788ae08bea1bea1d6b2ca2412fca5a895bc38f4`;
- sidecar `519cd05a02a0f34812b970fca152e28544e607094348062e45d76a5282823c27`;
- media.update tool; capabilities=42.


## Release 0.4.84

- desk 0.4.84; AppImage `Hellen-0.4.84.AppImage` sha256 `aeb310d33aca2faff9359ea74983e81c4881fc8e507226aab86bf84790c0034b`;
- sidecar `85684d483ad809bc4f03590babf7f5ba1695abb4475c80d78eccdc2ce25205ac`;
- session topics/pinning runtime API; capabilities=42.


## Release 0.4.85

- desk 0.4.85; AppImage `Hellen-0.4.85.AppImage` sha256 `159c3a4fd4a31427ceca4d76a02d41e777c32be4b2b8b9d502cb2e18f094915b`;
- sidecar `394dfa53cf9376d36ea28a6bca06ed31c8e2ff01a6a0de4fc8931bc867e6af1f`;
- no-workspace sessions; capabilities=42.


## Release 0.4.86

- desk 0.4.86; AppImage `Hellen-0.4.86.AppImage` sha256 `e23bb7b4964bda115c4418b2f5d3bbf5fd78341cba870856136f36c000f1ee0b`;
- sidecar `0a5d25c0624b7363f48621840511c6dc721e6f14b84658b1ba56aa62f0f72b23`;
- character archive policy, notes ACL, template applications; capabilities=42.


## Release 0.4.87

- desk 0.4.87; AppImage `Hellen-0.4.87.AppImage` sha256 `9c5e2b8a30a02bd28ac68fea691a91b751a17d50d5ab26e74b87411738059b3b`;
- sidecar `ec098451ca4cbd52e58090997a3465a8243d144af5ff5dbe2730d74bf7fb6c8d`;
- notes/media export tools; capabilities=42.


## Release 0.4.88

- desk 0.4.88; AppImage `Hellen-0.4.88.AppImage` sha256 `78ccbb3e8bbd368c492c71c69760e676d476e8250c1e0124e7b5b4c51af27a89`;
- sidecar `04c7c8af2dd08191001117a229b5ba8c1a1d0d9c8164f5e6f678dc0ea555627c`;
- notes template tools; capabilities=42.


## Release 0.4.89

- desk 0.4.89; AppImage `Hellen-0.4.89.AppImage` sha256 `94e29fd6b1cbb5397727880570eda35f48225045c044327777317b2123b92c86`;
- sidecar `34c49b27201ad6fb4e55382eddf0ca34fabfc2f0d1fa9d2731bc7c4993f5e074`;
- missing-anchor detection, media ACL, template migration apply/rollback; capabilities=42.
