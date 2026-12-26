# ADR-0011: Turn-инъекции, range-выжимки и контекст multi-agent сессий

**Статус:** принято
**Дата:** 2026-12-26
**Связано:** `design/product/context-assembly.md`,
`design/product/context-compaction.md`, `adr/0009-approval-fatigue.md`

## Контекст

Сообщения пользователя, отправленные во время активного цикла агента, не
должны превращаться в отдельные top-level turn'ы: иначе ломаются
message-level edit/regenerate, агенту приходится писать отдельную динамику
для вброса, а регенерация ответа смешивает старые и новые ветки. Кроме
того, выжимки нужны для произвольных непрерывных интервалов турнов, а не
только для пар «user → agent», и в multi-agent сессии контекст разных
участников не должен смешиваться.

## Решение

### 1. Turn, Step и вброшенные сообщения

- `Turn` — сообщение участника (user/agent/participant); остаётся единицей
  message-level edit/regenerate и ветвления.
- `Exchange` — пользовательский turn + agent turn(s) + steps; это
  view/compaction-единица, а не обязательная граница выжимки.
- Вброшенное пользователем сообщение во время работы агента — это
  `Step(kind=user_input, actor=user, ...)` внутри активного agent turn'а,
  а не новый top-level user turn.
- Шаг `user_input` неизменяем и не регенерируется отдельно. В UI он
  показывается inline в turn'е с пометкой injected/queued.
- При безопасной доставке агент продолжает тот же turn; финальная
  динамическая выжимка покрывает весь turn, включая `user_input`-шаги.
- При жёстком interrupt текущий agent turn закрывается как
  `interrupted/partial/unknown` с сохранёнными шагами и частичным текстом;
  новый ввод становится шагом следующего turn'а/попытки.
- Edit исходного user turn или regenerate agent turn создаёт новую ветку.
  Старые шаги/инъекции остаются артефактами старой ветки и не
  переписываются. По умолчанию новая попытка не копирует старые
  инъекции; явное повторное использование — отдельное действие.

### 2. Range-выжимки (dynamic projection)

- `DynSummary` (расширение `DynTurn`) покрывает произвольный непрерывный
  диапазон **целых Turn'ов**; границы не обязаны совпадать с
  user/agent/exchange.
- Для обычного закрытого обмена запись по умолчанию одна на попытку
  (user turn + agent turn + Steps/инъекции), а не две независимые записи
  для user и agent. Явные range-выжимки могут покрывать любой непрерывный
  диапазон.
- Один Turn (включая его Steps) нельзя расщепить между двумя выжимками.
- `DynSummary` хранит:
  - `owner`: shared timeline или participant_id;
  - `covers`: start/end turn id + sequence range;
  - `source_mode`, `source_hash`;
  - `author`, `created_at`, `supersedes`, `status`.
- Raw Turn'ы всегда остаются источником истины. Выжимка — производная
  проекция; при отсутствии/устаревании/`partial` контекст использует raw
  turn'ы.
- **Генерация range-выжимки:** суммаризатор получает:
  1. контекст до начала диапазона в том виде, в каком он использовался в
     ходе диалога (текущая mode-проекция);
  2. сам диапазон **в исходном raw-виде**, включая Steps/инъекции/статусы.
  Результат — выжимка диапазона, не заменяющая raw.
- В `dynamic`-режиме range-выжимки могут применяться как dyn-проекция.
  В `static` они остаются явными артефактами/attach и не включаются
  автоматически.
- Незавершённый/interrupted turn не входит в sealed/применённую выжимку до
  закрытия; для него допустим только raw-fallback или выжимка со
  статусом `partial`.

### 3. Compaction (сжатие начала диалога)

- `CompactionCheckpoint` — отдельный вид производной записи; покрывает
  prefix ветки и делает его sealed/read-only.
- Вход суммаризатора при compaction — **эффективный контекст prefix в том
  режиме, в котором вёлся диалог**:
  - `static`: raw turn'ы prefix;
  - `dynamic`: действующие dyn/range-выжимки + raw turn'ы, ещё не покрытые
    ими.
- Pins/notes/attachments и memory block в compaction не входят.
- Raw prefix остаётся доступным для просмотра/аудита; его нельзя
  редактировать/продолжать как tip.
- Старые dyn/range-записи внутри sealed prefix сохраняются как
  provenance/архив, но новые активные выжимки на них не опираются.

### 4. Multi-agent сессии

- Участники — first-class `Participant` (user/agent); общий timeline
  состоит из `ChatMessage`/Turn'ов с `sender`, `target`, `reply_to`,
  `branch`.
- Каждый agent run имеет собственный `ParticipantContext`:
  - role/profile/system;
  - shared timeline projection;
  - личные notes/pins;
  - private dyn/raw tail по своим run'ам.
- Выжимки разделены по owner/visibility:
  - **shared summary** — только по общим сообщениям/видимым событиям;
  - **participant summary** — только по private run'ам/шагам участника;
  - чужие private steps/dyn не попадают в контекст.
- Shared range-выжимка может покрывать произвольный непрерывный интервал
  shared timeline (сообщения разных участников); participant range-выжимка
  — только свои Turn/run'ы.
- Compaction также двух уровней:
  - shared checkpoint для общего timeline (branch-scoped);
  - participant checkpoint для private context (branch-scoped).
- Память/notes участника session-scoped (как pins/notes), runs и shared
  timeline — branch-scoped. Переход по ветке не переносит dyn/runs между
  ветками.
- На первом этапе — один активный agent run на сессию (turn-taking).
  Параллельные run'ы потребуют per-participant lease и отдельной модели
  порядка; это отдельное расширение.

### 5. Инварианты

1. Raw archive — источник истины; summary/dyn/compaction всегда можно
   пересобрать.
2. Edit/regenerate создаёт ветку; прошлые turns/steps/инъекции не
   мутируются.
3. Вброшенное сообщение не является отдельным top-level turn'ом.
4. Выжимка не расщепляет Turn/Steps; покрытие проверяется по range/hash.
5. Прерванный turn не теряется и не считается завершённым.
6. Shared и private контексты не смешиваются; shared summary не содержит
   чужих private steps.
7. Compaction использует mode, в котором вёлся диалог; range-выжимка
   всегда читает целевой интервал в raw.

## Последствия

- `DynTurn`/summary нужно расширить до range/owner/status/supersedes.
- `archive.type: agent` нужно расширить `Step(kind=user_input)` и
  participant/message/run-моделью.
- Runtime/harness получают inbox и безопасные точки доставки, а
  summary-generation — отдельный provenance-aware job.
- UI показывает injected steps inline, owner/visibility выжимок и
  interrupted/partial статусы.
