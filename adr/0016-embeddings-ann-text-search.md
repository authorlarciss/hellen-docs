# ADR-0016: Embedding providers, ANN index и текстовый поиск

**Статус:** принято
**Дата:** 2027-01-04
**Связано:** ADR-0015, `design/product/search-plan.md`

## Контекст

Storage уже хранит embeddings как derived artifacts, имеет Exact/SQLite
vector index и runtime similarity. Генерации embeddings как first-class
сервиса нет; ANN нет; текстовый поиск сейчас ограничен substring (`q` и
`Operator.CONTAINS`). Нужно зафиксировать модели/алгоритмы и план.

## Решение

### 1. Embedding providers

- `IEmbeddingProvider`/plugin contract: provider_id, model_key, modality,
  dimension, dtype, normalized, max_tokens/batch, producer/version.
- Модель не хардкодится в storage; локальный/удалённый provider adapter.
- Дефолты:
  - text multilingual RU/EN: `intfloat/multilingual-e5-base` (768d);
  - quality/long-context: `BAAI/bge-m3` (1024d);
  - low-resource/desktop fallback: `paraphrase-multilingual-MiniLM-L12-v2` (384d);
  - image: SigLIP-base (CLIP ViT-B/32 как fallback);
  - audio/video: отдельные plugins позже (CLAP и т.п.).
- Embeddings — derived artifacts; generation/re-embedding job с provenance
  `model_key`, `source_hash`, batch/limits; разные модели не смешиваются.
- `model_key` (plugin@version) сохраняется в `EmbeddingRef`/Derivation.

### 2. Vector index

- Exact/SQLite exact — baseline и fallback.
- Первый ANN — **HNSW** (`usearch`/`hnswlib`/FAISS HNSW), per
  `(archive_id, model_key, dimension)`, incremental upsert/delete, persistence.
- IVF-PQ/quantization — позже для больших/ограниченных по памяти архивов;
  требует training/rebuild.
- Индекс производный и rebuildable из artifacts; ACL/фильтры по archive
  scope; tombstones исключаются; shared artifact → mapping на object_refs.
- Search API: exact/ANN adapter, filters oversampling + post-filter,
  deterministic tie-break, score metadata.

### 3. Текстовый поиск

- Отдельный `ITextSearchIndex`, не смешивать с vector axis.
- Первый persistent adapter — **SQLite FTS5**:
  - unicode61 tokenizer (casefold/diacritics);
  - BM25;
  - trigram tokenizer для substring/fuzzy/языков без пробелов;
  - опционально language analyzer/stemming позже.
- Индексируются только `searchable` оси, per archive; source of truth —
  entities; incremental write-through + rebuild.
- `TextHit`: archive/entity/axis/score/snippet; ACL/visibility; архивный scope
  по умолчанию.
- Гибридный поиск: FTS top-k ∪ vector top-k → RRF/weighted merge + точные
  фильтры; vector не заменяет FTS.
- Текущий substring `q` остаётся fallback/legacy, пока FTS не подключён.

## Этапы

1. `ITextSearchIndex` + SQLite FTS5 adapter + builder/searchable axes + tests.
2. Embedding provider contract + local/remote adapter + generation job.
3. HNSW adapter + exact fallback + incremental update/rebuild.
4. Runtime/API text query + hybrid FTS+vector + ACL.
5. IVF-PQ/quantization/re-embedding/GC/UI filters по необходимости.

## Инварианты

- embeddings — artifacts, не objects/axes;
- vector/text indexes derived и rebuildable;
- archive scope default; cross-archive explicit + ACL;
- model/analyzer version в metadata индекса;
- ACL/visibility до/после top-k без утечек;
- exact fallback всегда доступен.
