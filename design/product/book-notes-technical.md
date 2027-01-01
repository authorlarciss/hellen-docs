# Book notes: 6 технических вопросов

Дополнение к `book-notes-scenario.md`. Здесь — предлагаемые решения и
границы alpha/beta.

## 1. Динамические kinds из шаблонов

Проблема: `archive.type` manifest сейчас статичен, а типы заметок
(`note.character`, `note.planet`, ...) появляются из пользовательских
шаблонов vault.

Предлагаемое решение:

- plugin `hellen.notes` объявляет **dynamic-kind capability**:
  manifest фиксирует базовые invariants/роли/common axes и разрешает
  template-defined kinds в `ArchiveTypeConfig`;
- при импорте template создаётся/обновляется `hellen.notes.template`
  object; его `note_kind` (например `hellen.notes.character`) и schema
  полей попадают в `ArchiveTypeConfig.kinds` архива;
- canonical kind = namespaced (`hellen.notes.character`), local alias
  (`character`) — UI/импорт;
- `KindSpec` из template:
  - `axes`: typed fields (text/date/number/categorical/reference/tags);
  - `defaults/options`;
  - `reference` declarations (target kinds, same archive);
  - `required`/validation;
  - `template_version`.
- engine validation:
  - kind допустим, если он есть в manifest или в
    `ArchiveTypeConfig.kinds` этого архива;
  - security invariants (scopes, ACL, append-only, references) задаются
    plugin-кодом и не переопределяются template;
  - неизвестный kind при импорте → fallback `hellen.notes.note` +
    `status=needs_review`.
- schema/axis changes:
  - additive axes — безопасны, версионируются `template_version`;
  - rename/removal — только explicit migration/alias map;
  - template deletion не удаляет kind/objects; `enabled=false` блокирует
    создание/миграцию, чтение остаётся.
- ограничение: template не может исполнять произвольный код; только
  declarative schema/renderer.

Альтернатива (проще, но хуже продукту): один generic kind
`hellen.notes.note` + ось `note_type`; не даёт type-specific validation/UI.
Рекомендация: dynamic kinds, generic `note` только как fallback.

## 2. Версия шаблона и миграция заметок

Модель:

- `Template` (`hellen.notes.template`) — immutable version:
  `template_id`, `version`, `template_hash`, `note_kind`, `spec`,
  `legacy_source` (исходный JS/markdown), `renderer_version`;
- note хранит:
  - `template_ref` (на конкретную версию);
  - `template_version`;
  - `template_params` (snapshot параметров применения);
  - `body_md` (canonical markdown);
  - `rendered_md`/`rendered_hash` (derived, если применялся renderer).
- `TemplateApplication` object/artifact:
  `note_ref`, `template_ref/version`, `params`, `rendered_hash`,
  `applied_at`, `applied_by`.

Правила изменений:

- новая версия шаблона создаёт новый Template object; существующие notes
  не переписываются;
- при обновлении шаблона:
  - additive fields → доступны для новых заметок; старые получают
    `missing_optional`/defaults только через preview;
  - rename/removal/required → migration plan с diff;
  - body sections changes → diff/patch proposal, не silent overwrite;
  - migration выполняется explicit batch/approval, с backup/rev;
  - после миграции `template_ref` обновляется, старый
    `TemplateApplication` остаётся в истории.
- «обновить по шаблону» в UI показывает:
  - какие поля добавятся/изменятся;
  - какие reference-поля не разрешились;
  - какие секции body будут затронуты; пользователь подтверждает.
- rollback — через rev/старый TemplateApplication; артефакты old body/
  rendered сохраняются до GC.
- `global_config.json`versioned как `hellen.notes.config` object/artifact;
  новые заметки используют latest config; старые хранят snapshot
  параметров в TemplateApplication.
- template JS не исполняется; `legacy_source` хранится для сверки.

## 3. Wikilinks и ссылки

Obsidian-формы:

- `[[Target]]`, `[[Target|label]]`, `[[path/Target]]`,
  `[[Target#Heading]]`, `[[Target#^block]]`, `![[embed]]`.

Model:

- `NoteLink` (`hellen.notes.link`) — отдельный object/edge:
  - `source_note` ref;
  - `raw_target`;
  - `target` optional soft ref на note/artifact;
  - `label`, `heading`, `block_id`, `embed`, `status`;
  - `status`: `resolved|unresolved|ambiguous|missing_anchor`;
  - `target_kind` optional.
- note может иметь `links` derived index; обратные ссылки — через
  reference index / NoteLink target.
- reference semantics:
  - `archive_scope=same`;
  - `ref_class=soft` (не ломать импорт);
  - `on_delete=retain`/tombstone, чтобы ссылка оставалась видимой как
    `target_deleted`.

Resolution:

1. exact `source_path` (relative vault);
2. frontmatter `id`;
3. unique filename stem / normalized basename;
4. unique title/`name`;
5. casefold/NFKC fallback;
6. иначе `unresolved`; при нескольких совпадениях — `ambiguous`, не
   угадывать;
- anchors:
  - heading normalize: casefold/trim/whitespace collapse; store
    `heading`;
  - block `^id`; store block id;
  - missing anchor → `missing_anchor`, target note остаётся resolved;
- embeds `![[...]]`:
  - md note → embed/transclusion link;
  - attachment (png/pdf/...) → artifact/media object, иначе unresolved.
- re-import:
  - notes match по source_path/hash/frontmatter id; id stable;
  - пересобирает NoteLink для imported notes;
  - manual resolved links не затираются без diff/approval;
  - unresolved переоцениваются после импорта targets.
- rename/move:
  - ссылки по identity не ломаются; export использует актуальный path/slug;
  - UI backlinks считает через NoteLink/ref index;
  - cycles разрешены (soft refs), parent DAG не используется.

## 4. ACL и character agents

Нужна не только archive-ACL, но object/kind policy.

Модель:

- role/session profile:
  - `character_id`/`character_ref`;
  - `archive_policy`:
    - allowed archive_ids (same session archive);
    - allowed kinds/templates;
    - read mode (`shared+related`, `kind-filter`);
    - write mode (`append_clarification`, `edit_own`, `approval_only`);
- note axes:
  - `visibility`: `shared|restricted|private`;
  - `owner`: user/character ref;
  - `readers`/`writers`: refs/groups (optional, later);
  - `canon`: bool;
  - `subject_character`: optional ref (character note);
- enforcement:
  - в archive engine/query/read/write, не только в UI/tools;
  - `query/list/get/search/backlinks` фильтруются по policy;
  - скрытый target — `unavailable`, не раскрывать метаданные;
  - tools `notes.*` получают actor/policy; workspace tools отсутствуют у
    character-агента (`cwd=None`);
  - запись:
    - character может создавать `note.clarification`/append-only
      уточнения с `author_character` ref;
    - изменение canon/shared — только approval/user или явный
      `write_mode=edit_own`;
    - изменение fields/body — rev/audit/provenance.
- character context:
  - видит свой character note + связанные lore/сцены/места по
    `subject_character`/refs/visibility;
  - не видит private notes других персонажей/пользователя;
  - no-workspace: только archive tools, никаких shell/filesystem/MCP,
    если role не разрешил.
- audit: tool audit + entity rev/provenance; pending proposals для
  canon-изменений.
- alpha: visibility/owner/kind policy + approval; readers/writers groups
  и полноценный per-object ACL — beta.

## 5. Хранение markdown body

Рекомендация: **body — artifact**, structured fields — axes/facets.

- artifact role `body`:
  - media type `text/markdown; charset=utf-8`;
  - content-addressed sha256;
  - note хранит `body_hash`/`ArtifactRef`;
  - import сохраняет exact bytes; edit создаёт новый artifact + rev.
- `legacy_source` artifact (если импортирован из template/source md) и
  `rendered_md` derived artifact — отдельные роли.
- почему не text facet:
  - markdown большой, не должен раздувать entity/JSON;
  - content-addressing/dedup/ревизии;
  - artifacts уже используются для embeddings/thumbnails;
  - можно хранить версии/GC отдельно.
- structured fields:
  - canonical axes для title/status/tags/category/...;
  - body parser извлекает fields/sections/wikilinks при импорте;
  - при редактировании structured field UI делает patch соответствующей
    строки/секции body (round-trip), при невозможности — body остаётся
    canonical, field помечается `needs_review`;
  - template creation: render initial body, затем body canonical; template
    update не перезаписывает body молча.
- search:
  - FTS индексирует title + body extracted text + params;
  - body artifact changes trigger reindex (storage/index sync hook);
  - большие body можно chunk/truncate для FTS/embeddings, original bytes
    остаются artifact.
- revision/GC: старые body artifacts сохраняются по rev/retention;
  unreferenced body artifacts подпадают под artifact GC (dry-run default).

## 6. Export обратно в Obsidian

`notes.export`:

- default: export в **новую директорию**, dry-run + manifest/checksums;
- mode `in_place` — только explicit, с backup/diff и без silent overwrite;
- mapping:
  - note kind/template → folder/path rules (`source_path` или
    `section/category/slug`);
  - `slug` → filename `.md`; sanitize forbidden chars; conflict suffix;
  - frontmatter: `id`, `name`/title, `type` (local type), `status`, `tags`,
    `order`, custom axes по template; stable ordering/key formatting;
  - body: `body_md` bytes (UTF-8, LF); normalized only if explicit flag;
  - wikilinks:
    - resolved NoteLink → `[[target_path|label]]` (или `[[id|label]]` по
      настройке);
    - unresolved/ambiguous → сохранить raw target + warning;
    - embeds/attachments → копировать artifacts в attachments или
      warning, если external/workspace path вне export;
  - templates:
    - `template_*.md` — экспорт `legacy_source` (исходный JS) или
      declarative skeleton, по настройке;
    - `global_config.json` — export current config snapshot;
  - `.obsidian/` не генерируется (или отдельный opt-in export
    workspace/appearance).
- safeguards:
  - export manifest (`exported.json`/checksums) и report
    resolved/unresolved/missing attachments;
  - не перезаписывать существующие файлы без confirm/backup;
  - deterministic output для diff/round-trip tests;
  - не делать автоматическую двустороннюю sync: import → archive копия;
    export — явная операция; конфликты решаются вручную.
- round-trip test:
  - Book1 subset: import → export → re-import в новый archive;
  - сравнить title/params/body/links (по normalized representation);
  - unresolved links/attachments warning.
