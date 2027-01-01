# Media archive scenario (photos + videos together)

Статус: зафиксированный продуктовый сценарий (alpha/beta).
Дата: 2027-01-06.

## 1. Принцип

Media — **один архивный plugin/тип**, который поддерживает фото, видео и
(позже) аудио. Нельзя делать отдельный «видео-архив», в котором нет фото:
пользователь хранит личную медиатеку целиком и смешивает фото/видео в одном
архиве.

Плагин `hellen.media` (рабочее имя) содержит kinds:

- `media.photo`;
- `media.video`;
- `media.audio` — зарезервировано на будущее.

Один архив `hellen.media` может содержать объекты всех этих kinds и общие
оси/теги/категории. UI показывает единый media library с фильтром по kind.

## 2. Наблюдаемый реальный датасет

`~/Documents/Owner/Media` (2027-01-06):

- 1338 файлов, ~8.5 GiB, 604 GiB свободно;
- Video: 1183 `.mp4` (~7.8 GiB), структура
  `Video/V Treat/VT <Category>/<Prefix> <Title>/*.mp4`;
  - Anime 507, Reality 283, Movies 185, Literature 75, Games 55,
    Series 54, Cars 20, Unknown 4;
- Photo: 155 файлов (106 jpg, 44 png, 5 jpeg, ~696 MiB),
  `Photo/P Treat/PT Reality/PTR Nature|Urban`;
- Audio: пусто;
- ffmpeg/ffprobe доступны; пример видео: HEVC/AAC, 576x768, 30 fps,
  duration ~18s, до ~516 MiB/файл.

Это хороший реальный кейс для plugin `hellen.media`, но **не** для
бездумного импорта 8.5 GiB в первый же шаг.

## 3. Модель объектов

### Общие оси (photo/video/audio)

- `media_kind` (`photo|video|audio`) — или kind объекта; удобно дублировать
  фильтром;
- `title` — человекочитаемое имя;
- `category` — Anime/Movies/Reality/Games/Series/Literature/Cars/Unknown;
- `subcategory` — Nature/Urban/Space/Nature/...;
- `collection` / `source_collection` — `V Treat`, `P Treat`;
- `original_filename`;
- `relative_path` — путь внутри source root;
- `source_root` — исходный корень (например `~/Documents/Owner/Media`);
- `mime_type`, `extension`, `size_bytes`, `content_hash`;
- `captured_at` / `modified_at` / `imported_at`;
- `import_batch`;
- `status` — `unsorted|needs_review|curated|archived`;
- `tags` — multi-value;
- `description` / `notes`;
- `people` / `place` / `event` — опционально, позже;
- `rating`/`favorite` — опционально.

### Video-specific

- `duration_s`, `width`, `height`, `orientation`;
- `video_codec`, `audio_codec`, `container`, `fps`, `bitrate`;
- artifact roles: `original`, `thumbnail`, `poster`, `keyframe:*`,
  `embedding`, `embedding:*`.

### Photo-specific

- `width`, `height`, `orientation`;
- optional EXIF (`camera`, `lens`, `iso`, `aperture`, `shutter`, `gps`
  только если пользователь разрешил);
- artifact roles: `original`, `thumbnail`, `embedding`, `embedding:*`.

## 4. Импорт существующей медиатеки

Команда/плагин `media.import`:

- `dry_run=true` по умолчанию;
- читает source root, строит preview mapping без записи;
- path rules → оси (настраиваемые в config plugin):
  - `Video/V Treat/VT Anime/VTA Jujutsu Kaisen/*.mp4`:
    `media_kind=video`, `collection=V Treat`, `category=Anime`,
    `subcategory=Jujutsu Kaisen`, `prefix=VTA`, `title` из имени файла;
  - `Video/V Treat/VT Reality/VTR Space/*.mp4`:
    `category=Reality`, `subcategory=Space`;
  - `Video/V Treat/VT Unknown/*.mp4`:
    `category=Unknown`, `status=needs_review`;
  - `Photo/P Treat/PT Reality/PTR Nature/*`:
    `media_kind=photo`, `collection=P Treat`, `category=Reality`,
    `subcategory=Nature`;
  - неизвестная структура → `status=unsorted`, `relative_path` сохраняется,
    axes не выдумываются.
- duplicate detection по `content_hash`;
- re-import идемпотентен: существующие объекты обновляются/не дублируются;
- copy vs reference:
  - `copy` — artifact bytes копируются в content-addressed storage
    (портативно; для 8.5 GiB требует времени/места);
  - `reference` — храним path/hash метаданные, bytes не копируем
    (быстро для больших библиотек, но файл может быть перемещён/удалён);
  - по умолчанию для пилота — `copy` для выбранного небольшого набора,
    полный импорт — после решения пользователя; originals не перемещаются
    и не удаляются.
- извлечение метаданных: ffprobe; thumbnails/poster/keyframes: ffmpeg
  (опционально, при наличии); для фото — image backend/thumbnail.

## 5. Пользовательские сценарии

### Первичный импорт

1. Пользователь выбирает root `~/Documents/Owner/Media`.
2. Видит dry-run: сколько photo/video, какие категории/серии/неизвестные.
3. Подтверждает mapping правил/исправляет категории.
4. Импортирует; получает один media archive с фото и видео.
5. В UI архива: grid/table, фильтры category/subcategory/kind/status/tags,
   поиск по имени/описанию/тегам, preview/player, bulk edit.

### Добавление новых файлов через unsorted

1. Пользователь создаёт/выбирает `unsorted` directory.
2. Даёт агенту доступ к directory (workspace/approval).
3. Кладёт туда новые фото/видео.
4. Пишет агенту: «это фото с поездки, тег travel, категория Reality,
   название ...» или «посмотри сам».
5. Агент:
   - сканирует unsorted;
   - читает ffprobe/EXIF/thumbnails/keyframes;
   - смотрит фото/кадры видео (VLM/vision при наличии модели);
   - предлагает title/category/tags/description;
   - показывает proposal пользователю/approval;
   - добавляет в media archive (artifact + entity), помечает source;
   - при дубликате — сообщает и не плодит объект.
6. Пользователь при необходимости правит поля в UI архива.

### Поиск и находка

- по custom `title`/`original_filename`;
- по `category`/`subcategory`/`tags`/`status`;
- по описанию/тексту (FTS/hybrid);
- по визуальному сходству (embeddings) — позже/при наличии модели;
- фильтр по kind/date/duration/размеру.

### Будущий Telegram-бот/другой клиент

Тот же media archive/API, не отдельная модель данных:

1. клиент принимает фото/видео;
2. сохраняет в staging/unsorted + исходный файл/хэш;
3. пользователь или агент заполняет axes/категорию/теги;
4. объект добавляется в тот же media archive;
5. поиск по имени/категории/тегам/описанию работает одинаково из UI,
   агента и бота.

Бот — только транспорт/клиент; archive type и agent flow общие.

## 6. Что делает агент

Агенту разрешено (через approval/workspace scopes):

- сканировать разрешённую unsorted directory;
- читать метаданные (ffprobe/EXIF), генерировать thumbnails/keyframes;
- смотреть фото и keyframes видео (vision/VLM, если модель настроена);
- предлагать/добавлять `title`, `category`, `subcategory`, `tags`,
  `description`, `status`;
- создавать media objects и артефакты в archive;
- находить и обновлять существующие объекты;
- обнаруживать дубликаты;
- делать bulk-предложения по категориям/тегам.

Агент **не** должен без явного подтверждения:

- удалять/перемещать оригинальные файлы;
- перезаписывать чужие метаданные;
- загружать приватные медиа во внешние сервисы (модель должна быть
  локальной или явно разрешённой);
- менять архив вне разрешённого scope.

## 7. UI media archive (alpha/beta)

- единый media archive view (photo+video);
- grid/table toggle;
- filters: kind, category, subcategory, status, tags, date, duration;
- search field (FTS/hybrid);
- selection + bulk edit;
- detail panel: preview/player, metadata, axes editor, artifacts/source;
- import wizard: source root → dry-run → mapping rules → import;
- unsorted inbox view (files waiting for classification);
- add-to-archive action for selected files.

## 8. Что нужно реализовать

1. `hellen.media` archive.type plugin:
   - manifest, `media.photo`/`media.video` kinds, common axes, roles;
   - path/import rules config.
2. `media.import`:
   - dry-run, ffprobe/ffmpeg metadata/thumbnails, dedup, copy/reference;
   - CLI/runtime endpoint.
3. Media UI:
   - archive view, filters, editor, import wizard, unsorted inbox.
4. Agent media tools:
   - `media.inspect`, `media.thumbnail`, `media.classify`, `media.add`,
     `media.find`, `media.update`;
   - vision/VLM optional; approval/scopes.
5. Future clients:
   - staging API reusable by TG bot; no separate data model.

## 9. Пилотный план на реальном `~/Documents/Owner/Media`

1. Реализовать plugin + dry-run importer без записи.
2. Прогнать dry-run по всему Media: проверить counts/mapping/unknown.
3. Взять маленький пилот: `VT Unknown` (4), `VT Cars` (20), 5–10 фото
   `PTR Nature`; copy-import; проверить UI/поиск/агент.
4. Решить copy vs reference для полного 8.5 GiB.
5. После UX-среза — импорт полного Media и unsorted/agent flow.

## 10. Non-goals alpha

- отдельный video-only archive plugin;
- TG bot;
- video editing/transcoding;
- cloud upload;
- автоматическое распознавание лиц/мест без модели;
- тяжёлый видеоплеер/монтаж;
- macOS/Windows.


## 11. Архивы одного типа: default one-per-plugin, multiple allowed

Решение: **основной UX — один архив на тип/плагин**, но несколько архивов
одного типа разрешены как advanced-сценарий изоляции.

- `hellen.media` → по умолчанию один архив `media`; фото и видео вместе.
- `hellen.notes` → по умолчанию один архив `notes`; книги/авторы/локации —
  это оси (`book`, `author`, `location`, `chapter`, `tags`), а не отдельные
  архивы на книгу.
- `hellen.session` → один session archive по умолчанию (`legacy`), если нет
  отдельного ACL/tenant/проекта.

Почему не «один архив на книгу/категорию»:

- `archive_id` — это boundary для ACL, backup/export, retention, GC,
  lifecycle и производительности; он не должен использоваться как тег;
- каждый объект имеет identity `(archive_id, kind, id)`, поэтому лишние
  архивы усложняют ссылки и делают межархивные операции явными;
- разные книги/категории/локации лучше описывать осями и (при необходимости)
  объектами-справочниками (`book`, `author`, `place`) внутри одного архива;
- несколько архивов одного типа нужны, когда действительно разные boundaries:
  - личное vs рабочее/клиентское;
  - разные ACL/visibility/tenant;
  - независимый backup/export/retention;
  - разные schema/config axes или версии plugin;
  - большие независимые библиотеки/проекты.

UX-правило:

- создать первый архив типа — предлагается по умолчанию;
- «создать ещё один архив этого типа» — advanced, с пояснением, зачем
  (ACL/бэкап/проект/конфиг);
- UI группирует архивы по типу, но показывает их как библиотеки;
- cross-archive ссылки остаются поддержанными, но не являются обычным
  способом связывать книги/фото/заметки.

Важно: архивы всё ещё могут содержать несколько типов (ADR-0013), но
default UX не заставляет смешивать типы без необходимости и не создаёт
архив на каждый тег.
