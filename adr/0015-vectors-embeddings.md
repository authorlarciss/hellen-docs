# ADR-0015: Векторы и embeddings как производные артефакты

**Статус:** принято
**Дата:** 2026-12-28
**Связано:** ADR-0013, ADR-0014,
`design/product/facet-types.md`, `hellen-storage/iota/public/embeddings.py`

## Контекст

В хранилище уже есть embedding-артефакт (`EMBEDDING_ROLE`,
`application/vnd.hellen.axis.embedding+float32`) и brute-force `similar_to`
в storage memory. При переходе к произвольным типам объектов и графу
ссылок нужно решить, является ли вектор осью/объектом/артефактом, как
поддерживать несколько моделей, chunks, переиндексацию, ACL и
масштабирование поиска.

## Решение

### 1. Вектор — не ось и не объект на измерение

- Embedding хранится как **производный immutable artifact** (content-
  addressed bytes) с ролью `embedding` (или namespaced ролью
  `embedding:<model_key>`), а не как facet axis и не как объект на каждую
  размерность/координату.
- В объекте хранится `ArtifactRef`/`EmbeddingRef` с metadata:
  - `content_hash` (sha256 артефакта);
  - `model_key` (provider/model/version/params hash);
  - `dimension`;
  - `dtype` (`float32` и future `float16/int8/sparse`);
  - `normalized` (bool);
  - `source_hash` (hash текста/объекта/chunk, из которого получен вектор);
  - `producer`/`created_at`/`version`.
- Сами числа — opaque `bytes` артефакта; метаданные модели/размерности
  обязательны для сравнения. Векторы разных `model_key`/dimension не
  сравниваются (fail-closed).

### 2. Chunks и несколько embeddings

- Один объект может иметь несколько embedding-артефактов (разные модели,
  версии, chunks); роль/имя embedding хранит `model_key` и, при
  необходимости, `chunk_id`.
- Если chunk является самостоятельным доменным объектом (например
  `DocumentChunk`/`Segment`), он оформляется как дочерний Entity с
  `core.parent` на исходный объект и своим embedding-артефактом; сам
  вектор chunk’а остаётся артефактом, не объектом.
- Если chunk не имеет самостоятельной identity/ACL/ссылок, он остаётся
  частью объекта/текста и отдельного объекта не создаёт.
- Старые embeddings при смене модели/контента не удаляются автоматически:
  помечаются superseded/provenance; queries фильтруют по актуальному
  `model_key`/`source_hash`.

### 3. Source of truth и индекс

- **Source of truth — объект + его embedding-артефакт в storage.**
  Векторный индекс — производная, пересобираемая projection/sidecar
  (`sqlite-vec`/FAISS/внешний адаптер — по plugin/capability).
- Интерфейс `IVectorIndex`:
  - `upsert(ObjectRef, embedding_ref, model_key, dimension, metadata)`;
  - `delete(ObjectRef, model_key?)`;
  - `search(vector, model_key, k, filters, scope)`;
  - `rebuild(archive_id, model_key)`, `stats()`.
- Маленькие архивы могут использовать exact/brute-force (`similar_to`
  storage memory); большие — approximate index. Индекс всегда можно
  пересобрать из артефактов; потеря индекса не потеря данных.
- Индекс партиционируется по `archive_id` + `model_key` (и dimension);
  cross-archive search — только явный scope + ACL.

### 4. Query

`similar_to`/`similar`:

```text
input: vector | ObjectRef (взять готовый embedding) | text (через model adapter)
model_key: обязателен (или вывод из input ObjectRef)
filters: kind/axis/core.parent/owner visibility
scope: archive(id) default; archives/visible/cross_archive explicit
k, min_score, include_deleted=false
```

- Возвращает `ObjectRef` + `score` + embedding source metadata
  (`model_key`, `source_hash`, `dimension`), а не голый id.
- Default scope — один архив; ACL фильтрует до top-k; скрытые объекты не
  раскрываются.
- Гибридный поиск: vector top-k ∪ FTS/trigram/filter candidates, затем
  детерминированное слияние (RRF/weighted), tie-break по
  `(archive_id, kind, id)`; vector не заменяет FTS и точные фильтры.
- Пагинация top-k: cursor по `(score, archive_id, kind, id)`; k
  ограничен политикой.

### 5. Lifecycle/GC/безопасность

- Embeddings — derived artifacts; object tombstone/deleted исключается из
  поиска; restore возвращает актуальный embedding, если `source_hash`
  совпадает, иначе требуется re-embed.
- Re-embedding — фоновая команда/job с `source_hash` проверкой,
  provenance и ограничением ресурсов; не блокирует запись объекта.
- Embedding наследует ACL/visibility исходного объекта; private Turn/
  participant embeddings не попадают в shared/cross-archive поиск.
- GC embedding-артефактов — по refcount/активным ссылкам; удаление
  индекса безопасно (rebuild).
- Вектор не является parent/child объектом и не участвует в object
  explosion; объекты-значения для координат запрещены.

## Этапы

1. `EmbeddingRef` metadata + multiple embeddings/model_key в storage/API.
2. `IVectorIndex` интерфейс + exact adapter; parity с `similar_to`.
3. Persistent/ANN adapter + rebuild/upsert/delete.
4. Query API `similar_to`/`similar_object` с scope/ACL/filters/hybrid.
5. Chunk convention (Entity vs inline) + re-embedding job + GC/тесты.
