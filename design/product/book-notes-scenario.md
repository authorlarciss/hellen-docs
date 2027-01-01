# Book notes / Obsidian vault scenario

Статус: зафиксированный продуктовый сценарий (alpha/beta).
Дата: 2027-01-06.

## 1. Наблюдаемый vault

`~/Projects/Books/Book1/obsidian`:

- 191 `.md` заметка, 36 шаблонов, 1 `global_config.json` (~49 KB),
  `loadConfig.js`, `tree.txt`, `.obsidian/` (игнорировать при импорте);
- заметки по типам: landform 53, magic 34, ethnicity 28, area 16,
  creature 9, continent 4, ability 3, reference 3, state 3,
  character 1, planet 1; остальные шаблоны пока не заполнены;
- frontmatter: `id`, `name`, `type`, `status`, `tags`, иногда `order`;
- тело: markdown-секции (`## Основное`, `## Описание`, ...), поля
  `- **Поле**: значение`, wikilinks `[[path|label]]`,
  ссылка на шаблон внизу `[[00_Project/00_Templates/template_*.md|Шаблон]]`;
- шаблоны — Obsidian Templater JS: промпты, `global_config.json`
  (категории/расы/роли/ранги/...), рендер markdown, автоподстановка
  reference-значений;
- пример: `template_character.md` → `02_Characters/.../01_Whitemoor.md`.

Vault — хороший реальный кейс для plugin `hellen.notes` (или
`hellen.book` — рабочее имя), но **не** для запуска произвольного
Templater JS в runtime.

## 2. Ключевая модель

### Один notes archive по умолчанию

- один archive типа `hellen.notes` на пользователя/книгу-серию (default UX);
- `book`/`vault` — ось/объект внутри архива, а не отдельный архив на книгу;
- несколько notes-архивов — только для isolation/ACL/backup/отдельного
  config, не для каждой книги.

### Template как объект

`hellen.notes.template` — объект архива:

- `id`, `name`, `note_type`/kind, `version`;
- `description`;
- `fields`/`axes`: typed schema (text/date/number/categorical/reference/tags);
- `defaults` и `options` (из `global_config.json`);
- `reference` declarations: target kinds, cardinality, same-archive;
- `sections`/`body_template` — структура markdown;
- `prompts` — какие поля/подсказки показывать;
- `renderer_version`/`template_hash`;
- `source_path` (например `00_Project/00_Templates/template_character.md`);
- `enabled`.

Шаблон — definition object, а не код, исполняемый в runtime.

### Note как объект типа, определённого шаблоном

- каждый `note_type` становится отдельным kind/object type:
  `note.character`, `note.location`, `note.planet`, `note.magic`,
  `note.scene`, ...;
- note object содержит:
  - `template` (reference на `hellen.notes.template`);
  - `template_version`;
  - `title` — красивый человекочитаемый заголовок;
  - `slug`/`filename` — техническое имя/путь (может быть `02_Characters/...`);
  - `params`/поля как оси (name/id/status/tags/категории/ранги/...);
  - `body_md` — markdown-тело (artifact `body` или text-поле);
  - `rendered_md` — derived artifact, полученный применением шаблона к
    params;
  - `source_path`, `source_hash`, `import_batch`;
  - `status` (`draft|needs_review|curated|archived`).
- связь note↔template — `template_ref` + `template_params`; derived
  `rendered_md` фиксирует результат применения версии шаблона.
- при изменении шаблона существующие notes не переписываются молча:
  новая версия + preview/migration; `template_version` сохраняется.

### Template Application (объект/артефакт применения)

Чтобы не терять параметры и воспроизводимость, у note есть:
`template_ref` + `template_params` + `rendered_md` artifact.
Если нужен отдельный объект для аудита/версий — `template_application`
(kind `hellen.notes.template_application`) с `note_ref`,
`template_ref/version`, `params`, `rendered_hash`, `applied_at`.
Это не копия шаблона на каждую заметку, а запись применения.

## 3. Шаблоны: declarative, не arbitrary JS

Templater JS из Obsidian нельзя исполнять в runtime без sandbox:
он читает файлы, вызывает prompt/UI, генерирует markdown.

План:

1. **Declarative TemplateSpec** — основной формат шаблона:
   - поля/оси с типами и ограничениями;
   - defaults/options из config;
   - reference-поля с target kinds (character/location/planet/...);
   - markdown sections/skeleton;
   - prompt-метаданные/порядок.
2. **Import Obsidian templates**:
   - распознать `template_*.md` и `global_config.json`;
   - извлечь `type`, frontmatter, секции, поля, defaults, config-опции,
     reference-паттерны;
   - сохранить исходный JS как `legacy_source` artifact для сверки, но
     не исполнять;
   - для сложных JS — пометить `needs_review`/ручной перенос.
3. **Runtime renderer**:
   - `template.render(params, body?)` → markdown;
   - reference picker: значения только из разрешённых target kinds/объектов;
   - validation: обязательные поля, enum, reference target, markdown.
4. **Sandboxed JS** — только позже/опционально, если declarative не хватает;
   не в alpha.

## 4. Импорт vault

`notes.import`:

- `dry_run=true` по умолчанию;
- scan `.md` (игнорировать `.obsidian/`), templates, config;
- определить kind по `frontmatter.type`, сверить с template;
- folder path → axes (`book`, `section`, `category`), например:
  - `01_World/00_Geography/...` → `section=World`, `category=Geography`;
  - `02_Characters/02_Antagonist/...` → `section=Characters`,
    `category=Antagonist`;
  - `03_Magic/00_Types/...` → `section=Magic`, `category=Types`;
- `id`/`name`/`status`/`tags`/`order` → оси;
- `filename` сохранить как `slug`/`source_path`; `title` из `name` или
  заголовка; UI показывает title, не технический filename;
- wikilinks `[[path|label]]` → references на notes, если target найден;
  unresolved → soft reference/`needs_review`, не терять;
- markdown body сохранить как artifact; `rendered_md` — при наличии
  шаблона/полей;
- неизвестный `type`/шаблон → `note` + `status=needs_review`, raw md
  сохранён;
- re-import идемпотентен по `source_path`/`content_hash`; существующие
  notes обновляются с conflict/rev, не дублируются;
- оригинальный vault не изменяется; import — copy в archive, не
  двусторонняя sync.

## 5. UI

### Archive panel

- список note objects: title, kind/type, status, tags, section/category;
- фильтры по kind/template/section/category/status/tags;
- поиск по title/body/frontmatter;
- filename/slug не главный label (показывать в detail);
- открыть note в editor panel.

### Editor panel

- markdown editor + rendered preview;
- structured fields/params (по template schema) + reference pickers;
- template selector при создании;
- title vs filename: title editable, slug/filename технический;
- save/rev; validation ошибок;
- template version badge; «обновить по шаблону» — preview/migration.

### Create note

- выбрать template/type;
- заполнить prompts/fields (defaults + options из config);
- reference-поля — picker объектов разрешённых kinds;
- создать: rendered_md + body + axes + template_application;
- новый note появляется в списке с title.

## 6. Агент и персонажи

### Book/archive agent (с workspace)

- сессия с `cwd` (workspace) для внешних артефактов книги
  (исходники, изображения, экспорты, черновики);
- agent tools:
  - `notes.find/read/create/update/link`;
  - `notes.apply_template`/render;
  - `workspace.read/write/list`;
  - `notes.import`/`media.import` (позже);
- может читать/создавать/изменять notes с approval/scope;
- workspace artifacts не обязаны быть archive objects; при импорте
  становятся artifacts/links.

### Character chat agents (без workspace)

- сессия без `cwd`/workspace (нужен optional cwd);
- доступ только к archive (read/limited write), не к файловой системе;
- видит разрешённые notes: свои character notes, связанные lore,
  сцены/события (по ACL/kind/template/ref);
- может дополнять «уточнения истории» в разрешённые note/kind (например
  `note.character`/`note.story_note`/`note.clarification`) с audit/rev;
- не может менять канон/чужие notes без approval;
- темы сессий группируют чаты персонажей; pin как в session topics.

### Права

- archive scopes + role tools;
- ограничение по kind/template/owner/ref (character sees own + linked);
- write в отдельный `note.clarification`/append-only field или
  approval на изменение canon;
- все действия — rev/audit.

## 7. Что нужно реализовать

1. `hellen.notes` archive.type plugin:
   - `hellen.notes.template` object;
   - dynamic kind per template/note type (или kind registry в archive
     config — нужно расширить manifest/config модель);
   - common axes: title/slug/section/category/status/tags/source_path;
   - reference axes: `template`, wikilinks/notes, book;
   - artifacts: `body`, `rendered_md`, `legacy_source`.
2. `notes.import` / `notes.export`:
   - dry-run, frontmatter/sections/template/config parsing;
   - wikilink resolution;
   - idempotent import; export markdown back (позже).
3. Declarative TemplateSpec + renderer + reference pickers.
4. Archive/editor UI: list/filter/create/edit/preview/template fields.
5. Agent tools + character roles/permissions + no-workspace sessions.
6. Session topics/pinning + no-cwd for character chats.

## 8. Открытые технические вопросы

- динамические kinds: текущий archive.type manifest статичен; нужно
  решить, как template-defined kinds регистрируются в manifest/config;
- версия шаблона и миграция notes;
- разрешение wikilinks по `id`/path/title и конфликты;
- ACL видимости notes для character agents;
- безопасный declarative renderer vs sandboxed JS;
- import copy vs reference для vault; экспорт обратно в Obsidian-совместимый
  markdown;
- хранение body как text facet vs artifact (markdown может быть большой).

## 9. Alpha vs later

Alpha:
- один notes archive;
- Template objects + declarative schema;
- import Book1 vault (dry-run + subset/full);
- note list, title/slug split, markdown preview, create/edit by template;
- agent tools for notes;
- character chat sessions without workspace, limited archive access.

Later:
- sandboxed Templater JS compatibility;
- bidirectional sync/export;
- template migration UI;
- template marketplace/plugin packaging;
- smart templates/saved queries;
- multi-book library.
