# План: Archive system, catalog, session type and vectors

Основание: ADR-0012, ADR-0013, ADR-0014, ADR-0015.

## Принципы

- Archive — контейнер; type — манифест; object — `(archive_id, kind, id)`.
- Archive may own objects of multiple types (`type_bindings`), config per
  `(archive_id, type_id)`.
- Значения (Value) не объекты; Term/ValueObject — только controlled
  vocabulary; axis остаётся schema-слотом.
- Parent/child — DAG `core.parent`, не schema inheritance.
- References: hard/soft, archive_scope, on_delete; tombstone/restore.
- Default query scope — один архив; cross-archive только explicit + ACL.
- Каталог архивов — `hellen.archive/archive_card` в reserved catalog archive,
  не внутри описываемого архива.
- Векторы — derived artifacts + rebuildable sidecar index.

## Этапы

### A. Identity и archive partition

- `archive_id` в storage/agora/entity (legacy default archive для старых
  данных);
- `ObjectRef = (archive_id, kind, object_id)`; legacy `ReferenceValue` —
  same-archive shorthand;
- query scope по умолчанию archive; ACL/locks;
- обратная совместимость `hellen.agent` и существующих reference-осей;
- acceptance: старые данные читаются, новые объекты имеют archive_id,
  cross-archive ссылка не смешивает выдачу.

### B. Archive catalog

- `hellen.archive` first-party meta type:
  - object kind `archive_card`;
  - fields/axes: archive_id/title/description/type_id/type_version/config_rev/
    owner/tags/favorite/icon/color/status/created_at/updated_at/
    last_opened_at/object_count/storage_bytes;
  - reserved catalog archive/registry; Agora lifecycle hooks;
- API `/api/v1/archives` list/get/create/update/delete/restore;
- UI Archive mode: каталог карточек → объекты выбранного архива;
  правая панель — карточка архива;
- derived stats (`object_count`/`storage_bytes`) projections/rebuild;
- acceptance: карточка не исчезает при пустом/удалённом архиве, сортировка
  по title/updated/type/object_count, catalog не рекурсивен.

### C. `hellen.session` и legacy `hellen.agent`

- зарегистрировать first-party `hellen.session` (object model как текущий
  agent-тип, но canonical kind/axis namespace `hellen.session.*`);
- новые сессии — `hellen.session`; `hellen.agent` — legacy read-path;
- UI label «Сессия», legacy badge;
- migration tool `hellen.agent → hellen.session`:
  - backup, dry-run, rollback, alias-map;
  - rewrite kinds/axes/kind-части refs/parent;
  - только explicit;
- acceptance: старые архивы читаются, новые создаются в session, миграция
  проходит на копии, rollback работает.

### D. References, parent DAG, tombstones

- `AxisDefinition`/manifest: `value_kind`, `target`, `ref_class`,
  `archive_scope`, `on_delete`;
- storage `REFERENCE_CHECK` + Agora policy enforcement;
- `core.parent` DAG (multiple parents, no cycles/self), cross-archive parent
  explicit+ACL;
- tombstone/restore, `REFERENCE_IN_USE`, restrict/set_null/cascade/retain;
- cycle-safe cascade with limits/checkpoint;
- acceptance: dangling hard write fails; soft unresolved allowed; delete
  target restrict/cascade/set_null; restore; parent cycle rejected.

### E. Query/cross-archive/ACL

- QueryScope archive default / archives/visible/cross_archive;
- lazy ref resolution + unavailable/dangling markers;
- parent/children traversal bounded; cross-archive ACL;
- result ObjectRef; no existence leak;
- acceptance: no cross-archive leakage; deterministic pagination; ACL before
  top-k/pagination.

### F. Import/export/relocation/migration

- bundle canonical refs/artifacts/parents/tombstones;
- archive_id remap/restore; unresolved explicit; duplicate/cycle/missing type
  fail-closed;
- relocation keeps id/refs/locator only;
- acceptance: roundtrip; import into new archive_id; collision handling.

### G. Vectors / embeddings

- `EmbeddingRef` metadata: content_hash/model_key/dimension/dtype/normalized/
  source_hash/producer/created_at;
- multiple embeddings/chunks;
- `IVectorIndex` exact adapter → persistent/ANN adapter; rebuild/upsert/delete;
- query `similar_to`/`similar_object` with scope/ACL/filters/hybrid;
- re-embedding job + GC; tombstone excluded;
- acceptance: vectors not axes/objects, model/dimension mismatch fail-closed,
  index rebuild from artifacts, ACL/private isolation.

### H. UI / hardening

- Archive mode catalog + archive card right panel;
- Editor mode real workspace file/editor (currently placeholder);
- right params panel all modes (done UI shell);
- DOM/E2E tests; release notes.


## Статус на 0.4.30

- A archive_id/ObjectRef: done (composite storage, ObjectRef/URI, archive scope,
  QueryResult.keys, ArchiveEngine.query_refs); residual: cross-archive query API.
- B catalog: done (manifest/service/runtime/UI/SSE/stats/export/import card).
- C hellen.session: done (legacy hellen.agent schema additive).
- D refs/parent/tombstones: done (policies, cross-archive refs/on_delete,
  core.parent DAG, restore/delete, graph API/UI); residual: cross-archive parent,
  transactional cascade.
- E query/ACL: partial (archive scope, token allowlist incl workspace/read-only;
  residual cross-archive query/ACL).
- F export/import/relocation: done (bundle, remap, runtime API/UI/card).
- G vectors: done first slices (EmbeddingRef, Exact/SQLite index, IVectorIndex,
  builder, chunk roles, archive scope, runtime similarity/UI Similar, resolver
  factories); residual: ANN/index live updates/vector ACL UI filters.
- H UI/hardening: Archive/Editor/Settings + Firefox E2E (7) done; residual:
  final manual E2E, parallel leases, Landlock, MCP HTTP/2.
