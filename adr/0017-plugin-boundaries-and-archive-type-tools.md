# ADR-0017: Archive type plugins and dependent tool plugins

**Статус:** принято
**Дата:** 2027-01-06
**Связано:** ADR-0006, ADR-0013, `design/product/user-scenario-e2e-plan.md`

## Контекст

В продукте появляются типы архивов (`hellen.session`, `hellen.notes`,
`hellen.media`, ...) и инструменты для работы с ними (`notes.*`,
`media.*`, ...). Если type-specific логика и tools живут в core/runtime,
core превращается в набор if-kind-веток, а plugins становятся
декоративными.

## Решение

### 1. Archive type plugin

Archive type plugin (`hellen.archive.type`, Agora host) владеет всем, что
относится к обработке своего архива:

- manifest: namespace/type_id/version/contract, kinds, axes, kind policies;
- validation/invariants/references/parent rules;
- templates/schema/render/import/export/path rules;
- artifact roles/derived projections/search hints;
- kind-specific ACL/visibility policy hooks (через generic policy API);
- type-specific CLI/import/export adapters, если они не являются tools.

Archive type plugin **не** импортирует внутренности core; работает через
psi contracts/resolvers и generic archive/storage APIs.

### 2. Tool plugin для типа архива

Tools делятся на:

- **generic tools** (workspace, shell, image, web, MCP, browser, desktop,
  generic archive/read/write) — не зависят от конкретного archive type;
- **type-specific tools** (`notes.*`, `media.*`, ...) — отдельный
  `hellen.tool` plugin.

Правило:

> Tool plugin, работающий с архивом типа A, обязан объявить зависимость
> от archive type plugin A и загружается только если A зарегистрирован в
> Agora и совместим по версии/контракту.

Manifest tool plugin получает:

```toml
[project.entry-points."hellen.tool"]
"hellen.notes.tools" = "hellen_notes_tools:manifest"

# manifest fields
plugin_id = "hellen.notes.tools"
version = "1"
requires_contract = ">=1,<2"
requires_archive_types = ["hellen.notes>=1,<2"]
```

(точные имена полей — при реализации; семантика обязательна).

### 3. Загрузка и fail-closed

- Agora загружает `hellen.archive.type` plugins и строит registry
  `{canonical_type: manifest/version}`;
- runtime/harness передаёт доступные archive types в tool discovery;
- tool plugin с `requires_archive_types`:
  - все зависимости зарегистрированы и версия в диапазоне → tool
    регистрируется;
  - тип отсутствует/отключён/несовместим → tool plugin **не
    регистрируется** (fail-closed), попадает в `rejected`/capability
    diagnostics;
  - runtime не падает из-за отсутствующего optional tool plugin;
- generic tool без зависимостей загружается как раньше;
- tool не импортирует Python-модуль archive type plugin напрямую;
  взаимодействие через typed port/psi contract/ArchiveEngine API.

### 4. Type-specific processing не в core

Core (`alphabet`, `axis`, `storage`, `agora`, `runtime`) не содержит
`if kind == media/note/...` и не знает про конкретные типы заметок,
фото/видео, книги или шаблоны.

Допустимые исключения:

- reserved meta-type `hellen.archive`/catalog — часть Agora/каталога;
- `hellen.session` — first-party plugin, поставляемый с harness/runtime,
  но также оформленный как archive.type plugin;
- generic `hellen.notes`/`hellen.media`-независимые механизмы (FTS,
  vectors, artifacts, archive engine) остаются core.

### 5. Зависимости и версии

- archive type plugin версионируется (`manifest.version`, kind/schema
  revisions);
- tool plugin объявляет диапазон совместимых версий типа;
- несовместимость → rejected с диагностикой, без silent fallback;
- dynamic kinds (template-defined `hellen.notes.character` и т.п.)
  принадлежат archive type plugin/его archive config; tool plugin
  работает через generic kind/template API, не хардкодит список kind;
- при удалении/отключении type plugin его tools автоматически
  отключаются; artifacts/objects остаются read-only по политике.

### 6. Пакетирование

Отдельные дистрибутивы/entry points:

```text
hellen-harness            → hellen.session (archive.type) + generic agent tools
hellen-notes-plugin       → hellen.notes (archive.type)
hellen-notes-tools        → hellen.tool, requires hellen.notes
hellen-media-plugin       → hellen.media (archive.type)
hellen-media-tools        → hellen.tool, requires hellen.media
```

Допускается объединение type+tools в один дистрибутив с двумя entry
points, но зависимости всё равно объявляются явно.

## Последствия

- core остаётся generic; новый тип архива = plugin, а не патч runtime;
- tools для типа не могут случайно работать без типа;
- capability/config показывают rejected plugins и причины;
- тесты: missing type rejects tools, version mismatch rejects, both loads,
  disabled type hides tools, no type-specific imports in core.
