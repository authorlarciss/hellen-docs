# Unified plan: technical decisions → user scenario E2E

Цель: собрать все технические решения по сценариям (sessions/topics,
book notes/Obsidian, media library, search/embeddings, agent/characters)
в один план подготовки к user scenario E2E и зафиксировать plugin
boundaries: обработка архивов и type-specific tools — в плагинах.

Связанные документы:

- `media-archive-scenario.md`;
- `book-notes-scenario.md`;
- `book-notes-technical.md`;
- `session-topics.md`;
- `archive-types.md`;
- `alpha-readiness.md`;
- `adr/0017-plugin-boundaries-and-archive-type-tools.md`;
- `design/TESTING.md`, `design/technical-e2e.md`.

## 1. Продуктовые сценарии alpha

### S1. Media library (фото + видео)

- один `hellen.media` archive по умолчанию; photo/video (audio later);
- import whole media tree: dry-run, path rules → axes, dedup, copy/reference;
- UI archive: grid/list, filters, bulk edit, preview/player, unsorted;
- unsorted directory + agent: inspect, classify, approval, add;
- будущий TG bot — тот же staging/archive API;
- поиск по title/category/tags/description/kind.

### S2. Book notes / Obsidian vault

- один `hellen.notes` archive по умолчанию; book axis;
- Template objects + dynamic note kinds (`note.character`, `note.planet`, ...);
- declarative TemplateSpec (no arbitrary Templater JS in alpha);
- import vault: dry-run, frontmatter/sections/wikilinks/config;
- title vs technical slug/filename; editor markdown preview;
- create/edit by template with reference pickers;
- body markdown as artifact; template versions/applications;
- agent with workspace for external artifacts;
- character chat agents without workspace, limited archive ACL;
- export back to Obsidian later.

### S3. Sessions / topics / pinning / characters

- sessions are objects in one `hellen.session` archive;
- SessionTopic objects; Unsorted virtual topic;
- pin topic in rail, pin session in topic;
- move sessions between topics; delete topic moves sessions to Unsorted;
- optional cwd/no-workspace sessions;
- topics independent from directory/project;
- character sessions = no-workspace role/session with archive-only tools.

### S4. Cross-scenario mechanics

- one archive per plugin/type is default UX; multiple archives advanced
  (ACL/backup/project/tenant/config), not per-book/per-category;
- axes/objects (book/author/location/category/tags) inside archive;
- archive_id = isolation/lifecycle boundary;
- search: FTS5/trigram + vector/HNSW + hybrid;
- artifacts: body/original/thumbnail/rendered/embedding;
- agent tools: generic + type-specific plugins;
- approvals/scopes/audit; no arbitrary JS in alpha;
- export/import/copy/reference; no automatic bidirectional sync.

## 2. Plugin boundaries (must)

Правило из ADR-0017:

- archive type plugin владеет kinds/axes/validation/templates/import/export/
  render/path mapping/artifact roles/type policy;
- type-specific tools — отдельный `hellen.tool` plugin, который объявляет
  `requires_archive_types` (например `hellen.notes>=1,<2`) и загружается
  только если type plugin зарегистрирован в Agora;
- generic tools (workspace/shell/image/web/MCP/browser/desktop) не зависят
  от типа архива;
- core (`alphabet/axis/storage/agora/runtime`) не содержит
  media/notes/character-специфичных веток;
- dynamic kinds/template schemas принадлежат archive type plugin/config;
- tool plugin не импортирует модуль archive type plugin напрямую — только
  psi contracts/generic archive API.

Зависимости:

```text
hellen.session archive.type + generic agent tools (harness)
hellen.notes archive.type
  └── hellen.notes.tools (requires hellen.notes)
hellen.media archive.type
  └── hellen.media.tools (requires hellen.media)
core: alphabet/axis/storage/agora/runtime (generic)
```

Tool plugin без required type → rejected/disabled с capability
диагностикой; runtime не падает.

## 3. Технические решения по сценариям (checklist)

### Архивы/идентичность

- [ ] default one archive per plugin; multiple allowed advanced;
- [ ] sessions/topics inside one session archive; no archive-per-session;
- [ ] notes one archive + book axis; no archive-per-book;
- [ ] media one archive + photo/video kinds; no video-only plugin;
- [ ] ArchiveTypeConfig per archive; dynamic kind config for notes;
- [ ] cross-archive refs explicit/ACL; not normal organization.

### Book notes

- [ ] `hellen.notes` archive.type plugin (Template, dynamic kinds);
- [ ] TemplateSpec declarative; Templater JS stored as `legacy_source`, not executed;
- [ ] template version/application; migration preview/apply/rollback;
- [ ] body_md artifact + structured axes; rendered_md derived;
- [ ] wikilinks → NoteLink objects; resolution priorities; unresolved/ambiguous;
- [ ] import dry-run/frontmatter/folder/config/template; idempotent;
- [ ] title vs slug/filename; editor MD preview;
- [ ] export to new vault, deterministic, warnings, no silent overwrite;
- [ ] character ACL: visibility/owner/kind policy/approval/append-only clarifications;
- [ ] no-workspace character sessions; agent workspace for external artifacts;
- [ ] `hellen.notes.tools` requires `hellen.notes`.

### Media

- [ ] `hellen.media` archive.type plugin: photo/video/audio future;
- [ ] path rules + media.import dry-run/dedup/copy/reference;
- [ ] ffprobe/ffmpeg metadata/thumbnails/keyframes optional;
- [ ] media UI archive: grid/table/filter/preview/player/bulk edit/unsorted;
- [ ] agent unsorted flow: inspect/classify/approval/add/find;
- [ ] TG bot later = same staging/archive API;
- [ ] `hellen.media.tools` requires `hellen.media`.

### Sessions/topics

- [ ] SessionTopic kind + topic ref + pinned flags + Unsorted;
- [ ] topic create/rename/delete/move/pin; session pin/move;
- [ ] cwd optional/no-workspace session;
- [ ] topic pin/view prefs per-user later; alpha local;
- [ ] topics UI in rail; character sessions grouped.

### Search/embeddings

- [ ] text index sync/lifecycle/direct storage (done);
- [ ] vector index exact/SQLite/HNSW + provider_id + lifecycle/direct sync (done);
- [ ] hybrid FTS+vector RRF (done);
- [ ] body/import artifacts trigger text/vector sync;
- [ ] notes/media search fields/templates integration.

### Agent/tools/security

- [ ] generic archive/read/write tools; note/media tools in plugins;
- [ ] tool plugin dependency resolution (requires_archive_types);
- [ ] plugin manifest/version/contract validation;
- [ ] approvals for write/canon/shell; scopes/ACL;
- [ ] no-workspace character tools only archive; no shell/FS;
- [ ] audit/rev/provenance.

### Packaging/ops

- [ ] plugin packages/entry points;
- [ ] capabilities/rejected plugin diagnostics;
- [ ] backup/export/import; artifact GC dry-run;
- [ ] performance baselines (start/session/search/import);
- [ ] tests: plugin missing/version mismatch/type disabled.

## 4. Phases

### Phase 0 — Plugin framework & contracts

- ADR-0017 implementation:
  - `requires_archive_types` in tool manifest + resolver;
  - archive type registry availability passed to tool registry;
  - rejected diagnostics/capabilities;
  - tests missing/mismatch/disabled type;
- archive type plugin API for dynamic kinds/templates/import/export hooks;
- generic body/artifact/template contracts;
- no type-specific core code audit.

### Phase 1 — hellen.notes plugin + Book1 pilot

- Template/TemplateApplication/NoteLink/body artifact;
- `hellen.notes` type plugin + dynamic kinds;
- `hellen.notes.tools` (find/read/create/update/link/apply_template);
- `notes.import` dry-run on Book1;
- pilot subset: character + planet + magic + landform notes;
- UI archive/editor: title/slug, MD preview, create-by-template;
- character no-workspace ACL + topics/pins.

### Phase 2 — hellen.media plugin + Media pilot

- media type plugin (photo/video), path rules, import dry-run;
- ffprobe/ffmpeg metadata/thumbnails (optional);
- pilot: VT Unknown 4 + VT Cars 20 + PTR Nature 5–10;
- media UI archive + unsorted inbox;
- agent unsorted classify/approval/add;
- `hellen.media.tools` requiring `hellen.media`.

### Phase 3 — sessions topics/pinning + character chat

- SessionTopic/Unsorted/pin/move/no-cwd;
- character role/session profile/archive policy;
- no-workspace character tools and ACL;
- UI rail topics/pins.

### Phase 4 — Unified UX + user scenario E2E

- UX redesign for Agent/Archive/Editor/Search/Settings;
- vertical scenario:
  - Book1 archive: search → open note in editor → ask agent → approval → create/update note;
  - Media: import → unsorted → agent classifies → add → search;
  - character chat: no workspace → related notes → clarification;
- manual user E2E (`MANUAL_E2E.md`), browser E2E, packaged smoke.

### Phase 5 — Export/backup/hardening

- notes export to Obsidian-compatible vault (new dir default);
- media export/backup;
- performance benchmarks for import/search;
- security review of plugin/tool deps and ACL;
- optional later: sandboxed Templater JS, TG bot, ONNX/ST models.

## 5. E2E acceptance criteria

### P1 book notes

- [ ] `notes.import` dry-run on Book1 reports mapping/unknowns;
- [ ] templates imported as Template objects; dynamic kinds registered;
- [ ] note object has title/slug/body artifact/template ref/params;
- [ ] UI list searches by title/params; opens note in MD editor with preview;
- [ ] create note from `template_character` with reference picker;
- [ ] wikilinks resolve/unresolved/ambiguous; backlinks visible;
- [ ] template new version previews migration, doesn't overwrite silently;
- [ ] `hellen.notes.tools` hidden/rejected if `hellen.notes` plugin absent;
- [ ] character agent without workspace cannot access FS, sees allowed notes,
  can append clarification with approval/rev;
- [ ] export to new directory re-imports losslessly for subset.

### P2 media

- [ ] `media.import` dry-run on `~/Documents/Owner/Media` maps counts/categories;
- [ ] photo+video together in one archive; kinds both;
- [ ] pilot copy import; search/filter by category/title/tags;
- [ ] unsorted + agent inspect/classify/approval/add;
- [ ] duplicate content hash no duplicate object;
- [ ] `hellen.media.tools` hidden/rejected without `hellen.media`.

### P3 sessions

- [ ] topics/pins/Unsorted/move/delete behavior;
- [ ] no-cwd session works;
- [ ] character chat sessions grouped/pinned, archive-only policy.

### P4 cross-plugin

- [ ] core has no media/notes-specific code;
- [ ] tool plugin fails closed without type plugin;
- [ ] version mismatch rejected with diagnostics;
- [ ] full test sweep + packaged smoke + user E2E.

## 6. Не входит в alpha

- arbitrary Templater JS execution;
- bidirectional Obsidian sync;
- TG bot;
- macOS/Windows;
- plugin marketplace;
- video editing/transcoding;
- cloud embeddings/VLM;
- auto face/location recognition.

## 7. Следующий конкретный шаг

1. Реализовать ADR-0017 dependency resolver (`requires_archive_types`) +
   tests;
2. Выделить generic archive-type plugin hooks для dynamic kinds/templates/
   import/export;
3. Создать skeleton `hellen.notes` plugin + `hellen.notes.tools` без
   core-хардкода;
4. Dry-run `notes.import` на Book1;
5. После этого — media plugin skeleton и pilot dry-run на Media.
