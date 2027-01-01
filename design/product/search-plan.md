# План: embeddings, vector ANN и текстовый поиск

Основание: ADR-0015, ADR-0016.

## Текущее состояние

- storage: `EmbeddingRef`, `ExactVectorIndex`, `SqliteVectorIndex`,
  `IVectorIndex`, `ArtifactVectorIndexBuilder`, archive/model scope,
  object binding, chunk roles;
- runtime: optional vector index, `similar` по vector/entity, rebuild;
- text: только `contains`/runtime `q` substring, FTS/trigram/tokenization нет.

## Этапы

### 1. Text search index

- `ITextSearchIndex`/`TextHit`/`TextQuery`;
- `SqliteFtsIndex`: FTS5 unicode61 (BM25) + trigram mode;
- entries per archive/entity/axis;
- builder из entities по `searchable` осям;
- upsert/delete/clear/rebuild/search; archive scope; snippets;
- tests memory/json/sqlite, reopen, Cyrillic, trigram/fuzzy, delete/rebuild.

### 2. Embedding provider

- `IEmbeddingProvider` contract + local adapter (sentence-transformers/ONNX)
  или remote HTTP;
- default models per ADR-0016;
- generation job: source text/media → embedding artifact + EmbeddingRef;
- batch, limits, provenance, model_key, source_hash;
- tests fake provider, batch, failure, re-embed.

### 3. HNSW vector adapter

- `HnswVectorIndex` implementing `IVectorIndex`;
- per archive/model/dimension partition;
- incremental upsert/delete, persistence, rebuild;
- filters oversampling + post-filter; exact fallback;
- tests recall/parity, delete/reopen, ACL/scope.

### 4. Runtime/API/hybrid

- text query endpoint + filters;
- hybrid FTS+vector RRF;
- ACL before/after, snippets, pagination;
- UI search mode/filters.

### 5. Later

- IVF-PQ/int8 quantization;
- language analyzers/stemming;
- re-embedding scheduler/GC;
- index health metrics.


## Реализовано (2027-01-05)

- SQLite FTS5 unicode61/BM25 + trigram, runtime text search/rebuild,
  stale/tombstone filtering, dedup;
- hybrid FTS+vector RRF endpoint;
- EmbeddingRef.provider_id + vector/text tombstone handling;
- embedding providers: Hash fallback, OpenAI-compatible HTTP, optional
  sentence-transformers (lazy, NOT bundled/default);
- runtime HTTP/local embedding config, `/embed`, live vector index update;
- HNSW adapter + real hnswlib smoke + runtime HNSW backend/tuning;
- bundled sidecar includes hnswlib/numpy and pty_helper.

## Provider policy (уточнение)

- `sentence_transformers` не является default/зависимостью сборки: torch/CUDA
  слишком тяжёлые для desktop-package; адаптер остаётся optional/lazy.
- Для реальных локальных embeddings основной путь — `HttpEmbeddingProvider`
  к локальному серверу (llama.cpp/Ollama/vLLM/embedding service) либо
  будущий лёгкий ONNX provider (`onnxruntime` + tokenizer) как отдельный
  plugin.
- Hash provider — только тесты/fallback, не для релевантности.
