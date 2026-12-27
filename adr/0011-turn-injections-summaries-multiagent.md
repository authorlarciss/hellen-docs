# ADR-0011: Turn-инъекции, range-выжимки и контекст multi-agent сессий

**Статус:** принято (уточнено 2026-12-26)
**Дата:** 2026-12-26
**Связано:** `design/ARCHITECTURE.md` (раздел 5),
`design/product/context-assembly.md`, `design/product/context-compaction.md`,
`design/product/agents.md`, `design/product/archive-types.md`

## Контекст

Сообщения пользователя, отправленные во время активного цикла агента, не
должны превращаться в отдельные top-level turn'ы: иначе ломаются
message-level edit/regenerate, агенту приходится писать отдельную динамику
для вброса, а регенерация ответа смешивает старые и новые ветки. Выжимки
нужны для произвольных непрерывных интервалов турнов, а не только для пар
«user → agent», и в multi-agent сессии контекст разных участников не должен
смешиваться.

### Текущие факты кода (на 2026-12-26)

Ниже — фактическое состояние по последним коммитам; целевые пункты, ещё не
реализованные, перечислены в разделе «Текущее состояние / что осталось»:

- **Turn lifecycle** реализован: `TurnStatus` `complete|partial|
  interrupted|failed`, `FinishReason`, `error_code`; `Turn.text` может быть
  пустым у не-`complete` turn; archive axes/legacy defaults, context,
  runtime serialization и UI-бейджи (`hellen-harness 9552701`,
  `hellen-ui 5078de1`, `hellen-runtime 4384db2`). `Turn` получил
  `kind`, `owner`, `sender_participant_id`, `target_participant_id`,
  `exchange_id` (`df14aab`), но user turn по-прежнему обязан быть
  `complete`.
- **Participant / multi-agent:** `Participant` DTO/archive store/status
  (`039edd0`), runtime API (`e24f323`), публичный participant-selected
  send/stream/regenerate в harness/runtime (`2c706c7`, `f327fc1`,
  `d1cf714`), owner-scoped history/pins/dyn (`2d6e6b0`, `5e6887e`), UI
  roster/@mentions (`6c468c1`). Остаются ограничения: один активный agent
  run на сессию (turn-taking), нет параллельных run'ов, часть проверок
  disabled/target выполняется только на выбранном run.
- **DynSummary/range:** `DynTurn` расширен `start_turn_id`/`end_turn_id`,
  `status` (`DynStatus`), `owner` (`DynOwner`), `source`, `usage`;
  `DynSummary = DynTurn`; range-архив/контекст (`aeb3fed`), owner-фильтры
  и owner-aware coverage (`a1b4879`, `5e6887e`, `d397613`). Ручной
  `write_summary` остаётся (поддерживает turn и range), но уже есть
  opt-in автогенератор DynSummary в harness (`b91f1f6`) и runtime
  (`d5fed6b`), настройки model.json/env/UI (`50696b0`, `91a75a4`).
  Автогенерация вызывается inline под lease, только для `complete` turn'ов,
  добавляет latency; sync-timeout поток может продолжить работу.
- **Compaction:** отдельный `CompactionCheckpoint` kind/DTO (`d4e6b96`) с
  owner/status/sealed/source_hash/context_mode, context sealed-prefix
  replacement/raw fallback; runtime API (`efabf60`), UI-панель (`9a4a591`).
  Старый `Summary` (manual/range) сосуществует с `summary_kind` и owner.
  Осталось: нет mutation/delete API для sealed, owner-валидация чтения
  мягкая, UI-парсер prefix эвристический, нет SSE/pagination.
- **Inbox/инъекции:** `UserInputStep` и mixed steps в архиве/рантайме
  (`45b8b75`, `fa9ed81`), safe-point injection в ToolLoop (`172b083`),
  durable runtime inbox `inbox.json` (atomic/0600/flock,
  `queued|pending|delivered|cancelled`, claim/ack/reconcile; `5b34991`,
  `4b50940`), targeted inbox (`8fddf0e`), UI inline queue/user_input
  (`ca869c3`). **`InboxItem` пока runtime-JSON sidecar, а не archive
  kind**; ack не транзакционен с archive; queued после `complete`
  остаётся queued и не превращается автоматически в новый top-level Turn
  (требует явного следующего Turn/Exchange — расходится с §3/инвариантом 3
  целевой модели).
- **Invocations:** `agent.invoke` tool (`7a2b058`), durable
  `InvocationStore`/scheduler с max hops (`8e83329`), idempotent recovery
  через `exchange_id=invocation_id` (`5f545ec`), UI invocations (`53ae0c5`).
  Осталось: partial exchange не ретраится, failed invocations без auto
  retry, polling scheduler 50ms.
- **Subagent ≠ multi-agent сессия.** `agent.spawn` по `agents.md` создаёт
  отдельную дочернюю сессию с изолированным контекстом и своим lock;
  результат возвращается как tool result/`SummaryArtifact` и не
  подмешивается в parent. Multi-agent сессия из этого ADR — явная сессия с
  несколькими участниками в одном общем timeline; это отдельный режим, а не
  автоматическое слияние subagent-сессий.

## Решение

### 1. Участники, owner и видимость

- `Participant` — first-class участник сессии: `participant_id`,
  `session_id`, `kind` (`user|agent`), ссылка на role/profile, статус.
  Пользователь — участник `user`; агенты — отдельные participant_id.
- Owner записи: `shared` или `participant:<id>`. Два класса видимости, без
  третьего:
  - `shared` — общий timeline, видимый всем участникам сессии и
    пользователю;
  - `participant:<id>` (private) — приватный контекст участника; виден
    только этому участнику (и пользователю как владельцу сессии для
    аудита/просмотра), но **никогда** не попадает в shared timeline,
    shared summary/checkpoint или контекст другого участника.
- Адресное сообщение (`target_participant_id`) не создаёт третьего класса
  видимости: если оно часть общего timeline — это `shared` с `target`,
  если должно быть скрыто — `private` владельца.
- Turn гомогенен по owner: все его Steps наследуют owner/visibility Turn'а.
  Приватные шаги/субагентные run'ы не встраиваются в shared Turn, а живут
  в participant-owned Turn/run и ссылаются на shared Turn отношением;
  поэтому shared-выжимка всегда покрывает shared Turn целиком и не содержит
  чужих private steps.
- Участник видит: shared timeline + собственные private Turn/Steps + свою
  память. Чужие private records невидимы и не участвуют в его проекции.

### 2. Turn, Step и Exchange

- `Turn` — неизменяемая единица верхнего уровня (сообщение или agent
  run/attempt). Поля: `id`, `session_id`, `exchange_id`, `branch`
  (branch/parent), `parent_id`/`reply_to`, `sender` (participant_id),
  `target_participant_id?`, `owner`, `kind` (`user_message|agent_run`),
  `text`, `status`, `finish_reason?`, `error_code?`, `created_at`,
  attachments.
- `Step` — неизменяемое событие внутри Turn, упорядоченное `seq/index`:
  `kind` ∈ `assistant | tool_call | tool_result | approval | subagent |
  user_input`; `turn_id`, `exchange_id`, `owner`, actor, input/output,
  `status` (tool-статусы `ok|partial|unknown`), `error_code`,
  timestamps/artifacts. Step не существует вне Turn.
- `Exchange` — branch-scoped контейнер пользовательского взаимодействия:
  ровно один инициирующий top-level `user_message` Turn + один или
  несколько `agent_run` Turn'ов (attempts) + их Steps (включая
  `user_input`-инъекции). Exchange — единица UI-группировки и **граница
  среза компакции**; он не является обязательной границей range-выжимки.
- Инварианты:
  1. `user_message` Turn — только явное сообщение пользователя,
     инициирующее Exchange/ветку; инъекции такими Turn'ами не являются.
  2. `Agent Run` не может быть без Exchange; Steps привязаны к Turn и
     Exchange.
  3. Границы range-выжимки — по целым Turn'ам (включая все их Steps);
     один Turn нельзя расщепить между двумя выжимками.
  4. Компакция режет prefix только по границе Exchange (не разрывает
     user-запрос и его ответ/tool-цепочку); range-выжимка может пересекать
     границы Exchange, но только по целым Turn'ам.

### 3. Инъекции: durable inbox → Step(kind=user_input)

- Сообщение, пришедшее во время активного agent run'а, сначала попадает в
  **durable inbox** (`InboxItem`: session/run target, actor, text,
  attachments, `status=queued|delivered|cancelled`, `message_id`,
  `received_at`). Оно не создаёт top-level Turn, не меняет tip и не
  ломает edit/regenerate.
- В безопасной точке (между model calls/шагами, не посреди streaming-
  ответа и не во время уже выполняемого tool) runtime доставляет его:
  пишет неизменяемый `Step(kind=user_input, actor=user, message_id=...,
  status=delivered)` в активный agent Turn и включает текст в следующий
  запрос модели. Inbox помечается `delivered` со ссылкой на Step.
- Агент продолжает тот же Turn; финальный ответ — `Turn.text` этого Turn.
  Доставленные `user_input` Steps входят в Turn и покрываются его
  динамической выжимкой/компакцией как часть целого Turn.
- Шаг `user_input` неизменяем и не регенерируется отдельно; UI показывает
  его inline с пометкой queued/injected/delivered. Исправление — новое
  сообщение/новая попытка или edit базового user Turn с созданием ветки.
- Если Turn закрылся **до** доставки queued-сообщения:
  - при `interrupted`/`failed` — item остаётся в inbox и доставляется как
    `user_input`-шаг следующей попытки (agent Turn) в том же Exchange;
  - при `complete` (агент уже ответил) — item становится следующим
    top-level `user_message` Turn нового Exchange (эквивалент отправки после
    ответа), без потери и без дубля.
- Жёсткий interrupt: текущий agent Turn закрывается статусом
  `interrupted`/`partial` (см. §4) с сохранёнными Steps и частичным
  текстом; доставленные инъекции остаются его Steps, недоставленные — в
  inbox для следующей попытки. Turn не теряется и не считается
  завершённым успешно.
- Edit исходного user Turn создаёт новую ветку (новый Exchange/Turn);
  regenerate agent Turn создаёт sibling agent attempt (новый Turn) в том же
  Exchange на новой ветке. Старые Steps/инъекции остаются артефактами
  старой ветки и не переписываются. Новая попытка по умолчанию не копирует
  старые `user_input` Steps; явный replay создаёт новые Steps с
  provenance `replayed_from`, а не переиспользует старые id.

### 4. Статус Turn, отсутствие финального ответа и partial turn

- `Turn.status` для `agent_run`: `complete | partial | interrupted |
  failed`; для `user_message` — всегда `complete`. Отдельного `unknown` у
  Turn нет: неопределённость side-effects живёт в `Step.status`
  (`unknown`) по ADR-0005.
- `finish_reason`: `stop | max_output | interrupted | error |
  budget_exhausted` (расширяемо); `error_code` — при `failed`/`partial` по
  необходимости.
- Семантика:
  - `complete` — финальный ответ получен, `Turn.text` непустой;
  - `partial` — часть ответа получена, но ответ неполный (`max_output`,
    graceful stop, обрыв потока); `Turn.text` содержит частичный текст;
  - `interrupted` — остановлен пользователем/таймаутом/отменой до
    финального ответа; `Turn.text` может быть пустым или частичным;
  - `failed` — ошибка runtime/модели до финального ответа; `Turn.text`
    обычно пустой, `error_code` заполнен.
- Отсутствие финального ответа кодируется пустым `Turn.text` при
  `status ∈ {interrupted, failed}` (и при необходимости `partial`);
  ограничение «`text` непустой» действует только для `complete`.
  Проваленные/прерванные Steps и их tool-статусы сохраняются.
- Завершённый (закрытый) `partial`/`interrupted`/`failed` Turn:
  - неизменяем и может входить в raw range/compaction как обычный Turn с
    сохранёнными статусом/ошибкой (суммаризатор обязан видеть, что финала
    нет);
  - открытый (ещё идущий) Turn **не входит** ни в одну применённую
    выжимку/checkpoint и не seal-ится;
  - `partial`-выжимка (см. §5) по незакрытому/усечённому источнику не
    применяется автоматически в dynamic-проекции — только raw fallback или
    явный просмотр/attach.

### 5. Производные записи: три разных вида

Не смешивать:

1. **`DynSummary`** — динамическая проекция (расширение `DynTurn`,
   `summary_kind=dyn`): покрывает один Turn (legacy per-turn), Exchange или
   произвольный непрерывный range целых Turn'ов; применяется в dynamic-
   проекции владельца. Не удаляет и не seal-ит raw.
2. **`SummaryArtifact`** — ручная/явная выжимка (`summary_kind=manual`,
   текущий `Summary`): не заменяет сообщения автоматически, хранится в
   архиве, прикрепляется к диалогу явно (attach) с provenance; в static это
   основной способ использовать range-выжимку.
3. **`CompactionCheckpoint`** — prefix-компакция ветки/владельца
   (`summary_kind=compaction`/отдельный kind): заменяет sealed prefix в
   prompt, привязана к tip/line_hash/owner/mode; не является range-
   выжимкой.

- Обычный закрытый Exchange на ветке по умолчанию получает **одну**
  dyn-запись на закрытие Exchange (инициирующий user Turn + agent
  attempt(s) + Steps/инъекции; обычно одна попытка), а не отдельные записи
  для user и agent. При regenerate новая ветка получает собственную запись,
  поэтому покрытия на одной линии не перекрываются. Явные range-DynSummary
  могут покрывать любой непрерывный диапазон целых Turn'ов, в том числе
  пересекать границы Exchange.
- Raw Turn'ы/Steps — всегда источник истины. Любая выжимка — производная
  проекция; при отсутствии/устаревании/`partial`/конфликте контекст
  использует raw.

### 6. Range DynSummary: поля, source_hash, покрытие, режимы

`DynSummary` хранит:

- `id`, `session_id`, `owner` (`shared|participant:<id>`), `branch`/snapshot
  (`line_hash`, `tip`);
- `covers`: упорядоченный список `TurnId` (непрерывный в линии владельца),
  `start_turn_id`, `end_turn_id`, `coverage_kind`
  (`turn|exchange|range`), необязательный `seq_range`; все Steps покрытых
  Turn'ов входят в покрытие неявно;
- `source_mode` (`dynamic|static`), `source_hash`, `context_hash?`;
- `author` (participant/generator/user), `created_at`, `supersedes`,
  `status` (`active|superseded|orphaned|partial`), `token_count?`.

Правила покрытия и валидности:

- **source_hash** — sha256 канонического raw-представления покрытых
  Turn'ов и их Steps в порядке линии: id, sender/owner, kind, status,
  finish_reason, text/attachments, step id/kind/status/input/output/
  artifact refs (для больших outputs — их content hash). Считается по raw
  до любого усечения/редактирования.
- `line_hash`/branch snapshot привязывает диапазон к ветке; `covers`
  должен быть непрерывен в текущей линии владельца.
- Применение допустимо только если: запись `active`, `source_mode=dynamic`,
  owner совпадает с контекстом, все покрытые Turn'ы существуют в текущей
  линии подряд и в том же порядке, raw source_hash совпадает,
  line_hash/branch snapshot совпадает, текущий режим сессии `dynamic` для
  автоматического применения.
  Иначе запись stale/`orphaned`, проекция падает в raw для этих Turn'ов.
- `supersedes` — цепочка версий: активна только голова цепочки.
  Активные DynSummary не должны перекрываться; при конфликте
  непересекающихся правил нет — перекрывающиеся Turn'ы отдаются raw до
  разрешения (новая superseding-запись), в диагностику/audit пишется
  конфликт.
- `partial`-статус (источник был незакрыт/усечён/суммаризатор не покрыл
  весь диапазон) не применяется автоматически; он доступен для
  UI/явного attach. Закрытый `partial`/`interrupted` Turn входит в
  полноценный `active` DynSummary как raw-событие со своим статусом, если
  диапазон целиком закрыт.
- **Генерация range-выжимки:** суммаризатор получает:
  1. контекст до начала диапазона в текущей mode-проекции (ограниченный,
     только для ориентации; в coverage/source_hash не входит);
  2. целевой диапазон **в исходном raw-виде**: все Turn'ы, их Steps,
     инъекции, tool-результаты, статусы/ошибки. Существующие выжимки не
     используются как источник покрываемого диапазона.
  Если raw не влезает в окно — map-reduce по кускам целых Turn'ов/шагов с
  тем же покрытием; молчаливое усечение источника запрещено (иначе
  `partial`, не auto-apply).
- **Автогенерация:** целевая модель допускает отдельный provenance-aware
  job, который после закрытия Exchange/попытки создаёт DynSummary
  (источник — raw; при сбое — raw fallback, Turn не блокируется и не
  теряется). В текущем коде `write_summary` ручной и автоматического job
  ещё нет; до него ручная запись трактуется как совместимый per-turn/
  range `DynSummary`.
- **Dynamic:** active DynSummary применяются к старым Turn'ам; последние
  `raw_tail` Turn'ов остаются сырыми. **Static:** автоматические
  dyn/range не применяются; range-выжимка в static существует как
  `SummaryArtifact`/attach, пока явно не прикреплена. Переключение режима
  не ретроактивно: записи сохраняются, но применяются только совместимые с
  текущим режимом; в static DynSummary игнорируются.

### 7. Compaction и его отличие от range DynSummary

- `CompactionCheckpoint` покрывает непрерывный **prefix линии владельца**
  и делает его sealed/read-only; граница — по Exchange (целые user+agent
  пары/попытки), хвост остаётся raw.
- Вход суммаризатора:
  - `static`: raw Turn'ы prefix;
  - `dynamic`: **эффективный контекст prefix в текущем режиме** —
    действующий предыдущий checkpoint (C1, если есть) + active
    DynSummary/range + raw Turn'ы, ещё не покрытые ими (при
    stale/partial/конфликте соответствующего Turn'а — raw для него).
  Компакция — проекция того, что реально было в prompt, поэтому не
  пересобирает prefix из иного источника; raw остаётся источником истины
  для пересборки/аудита и проверяется `source_hash`.
- Checkpoint хранит: `id`, `owner`, `branch`/`line_hash`/`tip`,
  `covers` (TurnId'ы prefix), `source_mode`, `source_hash` raw-покрытия,
  `input_hash` фактического входа суммаризатора, `previous_id`,
  `token_count`, `model`, `status/orphaned`, `created_at`.
- Валидность: mode/owner/branch line_hash/raw source_hash совпадают;
  иначе checkpoint не применяется (raw fallback/пересборка). Смена
  ветки/правка внутри prefix/смена mode делает его невалидным.
- Повторная компакция: `C2 = f(C1 + raw tail до нового cut)`, а не сумма
  `C1+C2`; `C2.previous = C1`, `C2.covers = 1..K`; старые C1 остаются
  provenance. `C2` в dynamic строится из эффективного входа (C1 + raw
  tail), в static — из raw prefix.
- Pins/notes/attachments/memory block в компакцию не входят. Открытый Turn
  не компактится и не seal-ится; закрытые `partial/interrupted/failed`
  Turn входят в prefix как raw-события со своим статусом. Старые
  dyn/range записи внутри sealed prefix сохраняются для provenance, но
  новые активные выжимки на них не опираются.
- Compaction и range DynSummary — разные механизмы: первая seal-ит prefix
  и заменяет его в prompt; второй — неразрушающая проекция выбранного
  интервала, не seal-ит Turn'ы и может быть пересобрана/заменена через
  `supersedes`.

### 8. Multi-agent сессии: контекст, ветки, память, компакция

- **Shared timeline:** Turn'ы с `owner=shared`; участники видят его через
  shared-проекцию. **Private run'ы** участника — Turn'ы/Steps с
  `owner=participant:<id>`; они не входят в shared-проекцию других.
- **Контекст участника** собирается из:
  1. role/profile/system участника;
  2. shared-проекции branch: shared checkpoint → active shared
     DynSummary/range → shared raw tail;
  3. собственной private-проекции: participant checkpoint → active
     participant DynSummary → private raw tail;
  4. явных attachments (`SummaryArtifact`);
  5. memory block: shared pins/notes + собственные private notes/pins +
     tool effects;
  6. текущего сообщения/задачи.
  Это две отдельные owner-проекции в фиксированном порядке (shared →
  private), а не один смешанный список; покрытие выжимок остаётся
  раздельным, связи private run со shared Turn задаются ссылками.
- **Выжимки/видимость:** shared DynSummary покрывает только shared
  Turn'ы/Steps и виден всем; participant DynSummary покрывает только
  private Turn'ы/Steps этого participant и не содержит shared Turn'ов;
  participant context использует shared-выжимки для shared части и свои —
  для private. Чужие private steps/dyn/summary не попадают в контекст,
  shared summary не содержит private данных.
- **Ветки:** shared timeline и private run'ы branch-scoped; private run
  привязан к shared branch/Exchange и имеет собственный private branch
  для retry/regenerate. Переход по ветке выбирает соответствующую
  shared-линию и совместимую private-линию; dyn/range/summary/checkpoint
  другой ветки не применяются (raw fallback). Edit/regenerate создаёт
  ветку, старые private/shared записи не мутируются. Память
  (shared и private pins/notes) — session-scoped и переживает смену ветки.
- **Компакция двух уровней:**
  - shared checkpoint — prefix shared timeline, branch-scoped, общий для
    всех участников;
  - participant checkpoint — prefix private контекста участника,
    branch-scoped, только для него; не покрывает shared Turn'ы.
  Оба привязаны к owner/line_hash/mode; participant checkpoint
  недействителен при смене базовой shared-ветки, shared checkpoint — при
  смене shared-ветки. Shared checkpoint никогда не включает private
  данные.
- **Память:** существующие `Pin` (user) / `Note` (agent) остаются
  session-scoped; добавляется owner/visibility (`shared|participant:<id>`).
  User создаёт/меняет pins, agent — notes; agent не пишет pins. Private
  notes/pins участника не входят в shared summary/compaction и не видны
  другим агентам.
- **Concurrency:** на первом этапе — один активный agent run на сессию
  (turn-taking), runtime держит session lease/lock. Параллельные run'ы
  участников потребуют per-participant lease и отдельной модели порядка —
  отдельное расширение, не часть этого ADR.
- **Связь с subagent:** `agent.spawn`/`agent.start` из `agents.md` —
  отдельные сессии с изолированным контекстом и своим lock; их результаты
  передаются явно (tool result/`SummaryArtifact`). Multi-agent сессия
  этого ADR — явный режим общей сессии; автоматического слияния контекстов
  нет.

### 9. Инварианты

1. Raw archive — источник истины; summary/dyn/compaction всегда можно
   пересобрать; raw Turn/Steps не удаляются и не мутируются.
2. Edit/regenerate создаёт ветку; прошлые Turns/Steps/инъекции не
   мутируются; новая попытка не копирует старые инъекции без явного replay.
3. Сообщение, доставленное в активный Turn, не является top-level Turn'ом:
   до доставки — `InboxItem(queued)`, после — неизменяемый
   `Step(kind=user_input)` в активном agent Turn. Невостребованный queued
   item после `complete`-закрытия становится следующим top-level
   `user_message` Turn'ом нового Exchange (это уже не инъекция).
4. Turn (включая все его Steps) атомарен для покрытия выжимкой; один Turn
   не расщепляется между двумя выжимками; перекрывающиеся active
   выжимки — конфликт → raw fallback.
5. Границы range-выжимки — целые Turns; граница compaction prefix — целые
   Exchange.
6. Открытый Turn не входит в применённую выжимку/checkpoint; закрытый
   `partial/interrupted/failed` Turn не теряется, входит в raw/выжимки со
   своим статусом; отсутствие финального ответа не маскируется под успех.
7. Shared и private контексты не смешиваются; shared summary/checkpoint не
   содержит чужих private steps; участник не видит чужой private контекст.
8. Range DynSummary генерируется из raw целевого диапазона; compaction
   использует mode-эффективный prefix; оба проверяют source_hash,
   line_hash/branch и mode.
9. `DynSummary`/`DynTurn` уже поддерживает range, owner, status, source и
   usage; ручной `write_summary` сохранён, opt-in автогенерация — отдельный
   generator с raw fallback при сбое/таймауте, не теряющий Turn.

## Последствия и миграция

- `archive.type: agent` уже расширен `Participant`, owner/visibility и
  статусами Turn/Step, `Step(kind=user_input)`, диапазонными полями
  DynSummary (start/end, status, owner, source, usage), CompactionCheckpoint
  с owner/status/sealed/source_hash/context_mode, owner у Pin; `Summary`
  сосуществует с `summary_kind=manual|dyn|compaction`.
- `DynTurn` (per-turn) остаётся частным случаем `DynSummary` (covers одного
  Turn); ручной `write_summary` поддерживает turn/range и сохранён;
  opt-in автогенерация (Exchange/range) реализована в harness/runtime и
  вызывается inline под lease, только для `complete` turn'ов; сбой
  генератора не теряет Turn (raw fallback), но добавляет latency.
- Turn уже имеет status/finish_reason/error_code/participant/owner и
  допускает пустой `text` у не-`complete`; user turn остаётся `complete`.
- Runtime/harness имеют durable inbox (JSON sidecar), safe-point delivery,
  mixed Steps и UI inline queue; UI показывает статусы partial/
  interrupted/failed, owner/visibility, participants/mentions, invocations,
  compaction и shell jobs.
- Multi-agent получил participants/owner/visibility и owner-scoped
  dyn/pin/context; v1 остаётся turn-taking (один активный agent run на
  сессию).

### Текущее состояние / что осталось

Реализовано (см. `design/IMPLEMENTATION.md` и коммиты выше): Turn
lifecycle, participant model/API/UI, owner-scoped DynSummary/range/pins,
CompactionCheckpoint, durable inbox + safe-point user_input, `agent.invoke`
с idempotent recovery, opt-in auto DynSummary + runtime/UI настройки,
UI-панели participants/invocations/compactions/shell jobs/status badges.

Осталось реально:

- **Inbox:** перенести `InboxItem` в archive kind (сейчас runtime
  `inbox.json` sidecar), сделать claim/ack транзакционным с записью
  Step/архива; убрать/определить расхождение: queued после `complete`
  сейчас не превращается в новый top-level Turn (нужен явный следующий
  Turn/Exchange); нет кросс-процессной блокировки очереди (есть flock
  только на файл) и retention-политики; targeted/disabled-participant
  проверки не на всех путях.
- **Multi-agent:** нет параллельных run'ов/per-participant lease (только
  turn-taking); shared/participant overlap и часть owner-валидаций дают
  raw fallback/мягкие проверки; права пользователя на просмотр private
  записей и отображение private memory в UI не формализованы; участники
  создаются не атомарно, disabled после постановки в inbox
  перепроверяется только на выбранном run.
- **Compaction/DynSummary:** нет mutation/delete API для sealed
  checkpoints; нет SSE/pagination для compactions/invocations/shell jobs;
  UI-парсер prefix эвристический; auto DynSummary inline под lease
  (latency), sync timeout может оставить поток работать, модель
  настраивается только на старте (restart required), raw prompt включает
  tool args/output (риск утечки в модель/логи); `source_hash`/line_hash
  покрытие реализовано частично — нет полной проверки всех сценариев
  stale/partial.
- **Invocations:** partial exchange не ретраится, failed invocations без
  auto retry, scheduler polling 50ms; at-least-once crash-окно закрыто
  проверкой архива, но нужна проверка на конкурентные запуски.
- **Turn/UI:** `error_code` turn не редактируется/не redacted в runtime
  payload; `message.start` обычно `complete`; нет DOM-тестов; часть
  панелей без SSE-обновлений и пагинации.

## Открытые вопросы

1. Durable inbox: миграция `InboxItem` в archive kind vs сохранение
   runtime JSON sidecar; транзакционный claim/ack вместе с Step и
   retention/cleanup.
2. Триггер/бюджет auto DynSummary: inline под lease vs отдельный job;
   выбор модели/лимитов, стоимость и таймаут-поведение (сейчас opt-in,
   restart required).
3. Политика конкурирующих/перекрывающихся range-выжимок при явном
   пользовательском создании: всегда raw fallback до supersedes или
   приоритет по времени с предупреждением.
4. Модель порядка и lease для параллельных участников (сейчас один
   активный agent run на сессию).
5. Формат private memory/прав пользователя на просмотр private записей
   участников в archive type/UI (owner-поля Pin уже есть, UI/права — нет).
6. Отображение закрытых `partial/interrupted/failed` Turn в UI/суммаризаторе
   (UI-бейджи уже есть; нужны обязательные маркеры в prompt/summarizer и
   redaction error_code).
