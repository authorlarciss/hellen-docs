# ADR-0005: Tool contract hardening

**Статус:** принято
**Дата:** 2026-12-26
**Связано:** `design/product/tool-research.md` (разделы 4.2–4.5),
ADR-0006 (MCP-имена), ADR-0007 (sandbox), ADR-0008 (web), ADR-0009 (approvals)

## Контекст

Исследование инструментов (`design/product/tool-research.md`) показало, что
tool-контракт Hellen доработан не полностью: `ToolResult.output` был
произвольным, не было машинно-читаемого статуса и кода ошибки, `timeout_s` не
применялся, profile-видимость проверялась только в `ToolLoop`, а approval не
был жёстко привязан к вызову. Часть пробелов уже закрыта в P0a:

- `hellen-harness` `0ea1b14` (P0a): `ToolResultStatus/status/error_code`,
  маппинг в dispatcher, raw-валидация reserved `description`, видимость
  `profile`/`allowed_tools` в `ToolDispatcher`, `partial` у `apply_patch`;
- `hellen-harness` `277ba12`: subset JSON Schema preflight в dispatcher,
  `ToolSpec.timeout_s` через `wait_for`/`to_thread`;
- `hellen-harness` `f1c9ff2`: оси `step_status`/`step_error_code`, `ToolStep`
  status/error_code;
- `hellen-runtime` `c60954d`, `hellen-ui` `762d097`: сериализация и показ
  status/error_code (бейдж `ok/partial/unknown/error`).

Оставшиеся вопросы ревью: однозначная таблица `ok`/`status`/`error_code`,
observation policy для всех файловых операций, порядок валидации reserved
`description`, границы видимости в dispatcher, состав audit с редакцией
входа, квоты/rate/concurrency и token-aware truncation, а также разделение
P0a (уже сделано) и P0b (оставшаяся работа).

## Решение

### 1. Итоговый конверт результата: `ok`, `status`, `error_code`

`status` — **авторитетное** поле о полноте/определённости эффекта вызова;
`ok` остаётся legacy-булевым «успехом» для совместимости ABI 1.x. Инвариант:

```text
ok == (status == "ok" and error_code is None)
```

| `status` | `ok` | `error_code` | Смысл | UI-бейдж |
|---|---|---|---|---|
| `ok` | `true` | `None` | tool полностью выполнен, целевой эффект достигнут | `ok` |
| `ok` | `false` | обязателен | отказ/ошибка **до** исполнения или без побочных эффектов; исход известен | `error` |
| `partial` | `false` | обязателен | часть эффектов применена, часть нет; детали в `output` (per-item статусы, `affected_paths`, diff) | `partial` |
| `unknown` | `false` | обязателен | исход не установлен: timeout, исключение после старта, обрыв неатомарной операции; нужен re-read/re-observe | `unknown` |

Правила:

- `error_code` — стабильный `lower_snake_case` из общего словаря
  (не free-text); `error` — человекочитаемая строка. Базовые коды:
  `unknown_tool`, `invalid_arguments`, `permission_denied`,
  `approval_required`, `handler_error`, `timeout`, `rate_limited`,
  `quota_exceeded`, `concurrency_limited`, `sandbox_unavailable`,
  `sandbox_denied`, `fs_not_observed`, `fs_stale_version`, `binary_file`,
  `description_required`, `escalation_limit`, `audit_unavailable`,
  `web_search_unavailable`; tool-специфичные коды — с префиксом family.
- `partial`/`unknown` обязаны нести `ok=false` и непустой `error_code`;
  `status=ok` + `ok=true` не может иметь `error_code`.
- Исключения (`PolicyDeniedError`, `ApprovalRequiredError` и др.) могут
  оставаться внутренним control-flow dispatcher/UI, но **терминальный
  исход** на границе `ToolLoop`/runtime всегда конвертируется в
  `ToolResult` и сохраняемый `ToolStep` со `status`/`error_code`; сырое
  исключение не должно попадать в архив шага.
- Проверка в коде: `alpha/public/tools.py:187` (`ToolResultStatus`),
  `alpha/public/tools.py:256` (`ToolResult`), `beta/public/tools.py:533`
  (`invalid_arguments` + `status=ok`), `:707` (timeout + `unknown`),
  `:735` (handler error + `unknown`), `builtin_tools.py:843` (`partial`).

### 2. Observation policy (read-before-write)

Наблюдение — это зафиксированная tool-слоем версия файла (sha256 сырых
байтов) и диапазоны содержимого, реально возвращённые модели, для
канонического пути (`realpath`) в пределах разрешённых roots. Хранилище
наблюдений — общее на session/dispatcher/workspace root, а не `_observed`
внутри экземпляра tool (сейчас `builtin_tools.py:400` — in-memory per
instance; переносится в P0b).

| Операция | Политика |
|---|---|
| **create** | Разрешено без предварительного чтения, только если путь отсутствует и находится в write-root; результат фиксируется как новая версия. Если путь уже есть — это overwrite (см. ниже). |
| **update / edit / patch / overwrite** | Требуется наблюдение затронутых существующих файлов и совпадение версии; иначе `fs_stale_version`. Для `edit`/`apply_patch` изменяемые диапазоны должны быть покрыты наблюдением; полная перезапись (`write`) требует полного (не усечённого) наблюдения существующего файла. |
| **delete** | Требуется наблюдение файла + approval (write-risk); отсутствующий файл — детерминированная ошибка `not_found`, а не молчаливый успех. |
| **move** | Требуется наблюдение источника и версии; цель не должна существовать (или должна быть предварительно наблюдена); перемещение атомарное в пределах одного root; cross-root move запрещён; symlink-цель — см. ниже. |
| **symlink** | Путь канонизируется через `realpath`; выход за root — отказ (`permission_denied`/`fs_escape`); запись **не выполняется через symlink**; для смены цели symlink требуется наблюдение и повторная проверка канонического пути непосредственно перед записью (защита от race/symlink swap). |
| **binary** | Версия считается по sha256 сырых байтов независимо от текстовости; `edit`/текстовый patch отказывают на не-UTF-8 с `binary_file` (без lossy-декодирования); `read` возвращает метаданные и blob/artifact, а не битый текст. |
| **spill / truncation** | Наблюдением считается только то, что реально возвращено модели; spill-файл/artifact сам по себе наблюдения не создаёт, пока не прочитан. Усечённое чтение помечается как частичное наблюдение и не разрешает полную перезапись «невидимой» части; spill живёт вне workspace roots. |

После собственной успешной мутации tool записывает новую версию как
наблюдённую (чтобы последовательные правки не требовали лишнего re-read);
внешнее изменение всё равно даёт `fs_stale_version`. Observation store не
персистится в архив в P0b (переживает turn/вызовы в рамках сессии).

### 3. Reserved `description`: порядок валидации

`description` — зарезервированное meta-поле верхнего уровня, вход модели, а
не аргумент handler. Порядок в dispatcher:

1. Найти tool и проверить видимость в profile/`allowed_tools` (скрытый tool
   не раскрывает схему и не доходит до валидации).
2. Валидировать **сырые** аргументы по `input_schema`; при
   `additionalProperties: false` верхнеуровневый `description` допускается
   как reserved-строка, но проверяется на тип `string`. Вложенные
   `description` — обычные поля схемы.
3. Извлечь верхнеуровневый `description` в `ToolCall.description` и удалить
   его из аргументов handler. `description` не входит в `input_hash` и в
   привязку approval: текст намерения не меняет авторизацию эффекта.
4. Проверить `description_required` (per-tool, P0b) — пустое/отсутствующее
   описание даёт `error_code=description_required` до policy/approval.
5. Далее scopes → policy → approval → handler.

Схема tool может объявлять `description` для модели (например, `minLength`
у `shell.exec`), но handler его никогда не получает. Проверка в коде:
`beta/public/tool_schema.py` (`allow_reserved_description`),
`beta/public/tools.py:479` (нормализация до dispatcher), `:516`
(raw-валидация).

### 4. Profile visibility в dispatcher

Источник правды видимости — `ToolDispatcher`: при наличии
`context.allowed_tools` используется он, иначе `context.profile.tools`;
совпадение по имени tool или по scope. Скрытый tool — отказ
`permission_denied` с audit-причиной `tool not visible in profile`; вызов
dispatcher напрямую не обходит проверку (`beta/public/tools.py:452-514`,
`profile_tools.py`).

В P0b добавляется fail-closed для новых опасных семейств: пустой legacy
`profile.tools` по-прежнему означает «без ограничения» для базовых
read/write tools, но `shell.*`, `web.*` (network), `browser.*`, `desktop.*`,
`mcp.*` не видны без явного имени/префикса/scope в profile. Capability-gating
(`vision`, `network`, `platform`, `workspace_scope`) проверяется там же.

### 5. Audit: `input_hash` + redacted input

Audit-событие расширяется до: `call_id`, `tool`, `actor`,
`session_id`/`role`/`project`, `decision`, `reason`, `input_hash`,
`output_hash`, `status`, `error_code`, `approval_id`, `sandbox_mode`,
`scopes`, `duration_ms`, `affected_paths`, `urls`/domain, `exit_code`,
`artifact_refs`, `redacted_input`.

- `input_hash` — sha256 канонического JSON эффективных аргументов (без
  reserved `description`), как в `ToolCall.input_hash`.
- `redacted_input` — ограниченный по размеру (по умолчанию 4 KiB) снимок
  аргументов с редакцией: ключи вида `secret/password/token/authorization/
  cookie/api_key/private_key`, значения `blob://`, `data:`, длинные
  base64-подобные строки, userinfo и чувствительные query-параметры URL;
  снимок помечается как untrusted и не является секретом/источником правды.
- Сырые секреты, base64 и полные тела бинарных ответов в audit не пишутся.
- Audit sink — append-only вне in-memory списка; долговечность
  (fail-closed для опасных / best-effort для read) определяется ADR-0009.
- Проверка в коде: `alpha/public/tools.py:371` (`ToolAuditEvent`),
  `beta/public/tools.py:740` (эмиссия итогового события).

### 6. Quota, rate, concurrency и token-aware truncation

Всё задаётся политикой runtime/profile, а не схемой модели; per-call
override ограничен верхним cap.

- **Quota:** `max_result_bytes`, `max_output_tokens_estimate`,
  `max_spill_bytes`, бюджет вывода/токенов на turn и сессию. Исчерпание —
  `quota_exceeded` до исполнения или усечение результата.
- **Rate:** token bucket на tool/сессию; превышение — `rate_limited` с
  `retry_after_ms` в `output`, без запуска handler.
- **Concurrency:** семафор на tool/сессию; мутирующие и shell-вызовы
  сериализуются на workspace root; параллельно идут только tools с
  `parallel_safe=True`; фоновые задания расходуют ту же квоту.
- **Token-aware truncation:** лимит результата = минимум из
  байтового cap, оценки токенов токенайзером модели и остатка бюджета
  turn; сохраняются голова/хвост и footer-подсказка о spill; полный вывод
  кладётся в artifact/spill вне workspace; результат помечается
  `truncated=true` и `spill_ref`. Автоматическая нарезка на несколько
  вызовов не делается — модель сама запрашивает продолжение. Изображения
  передаются только blob-ref'ами, не текстом/base64.

### 7. Разделение P0a / P0b

**P0a — контрактный минимум (сделано):**

- `status`/`error_code` в `ToolResult` и audit, маппинг dispatcher
  (`0ea1b14`);
- schema preflight и `timeout_s` (`277ba12`);
- reserved `description`: raw-валидация с разрешённым полем (`0ea1b14`);
- profile/`allowed_tools` visibility в `ToolDispatcher` (`0ea1b14`);
- `partial` у `apply_patch` (`0ea1b14`);
- персистенция/сериализация/UI status/error_code (`f1c9ff2`, `c60954d`,
  `762d097`).

**P0b — оставшееся укрепление контракта (не сделано):**

- observation policy по матрице выше и общий session-scoped observation
  store;
- `description_required` per-tool и окончательный порядок валидации;
- fail-closed видимость опасных семейств и capability-gating в dispatcher;
- полный audit schema, redacted input, append-only sink;
- quota/rate/concurrency и token-aware truncation/spill;
- инвариант конверта в конструкторе/normalize + словарь `error_code` +
  нормализация терминальных исключений на границе loop/runtime;
- тесты на таблицу `ok`/`status`/`error_code`, observation-матрицу,
  скрытый tool, reserved description, редакцию audit и квоты.

## Последствия

- (+) UI/архив/модель получают однозначный машинный исход; `ok` не
  приходится интерпретировать по-разному в разных местах.
- (+) Read-before-write распространяется на все мутации, включая
  delete/move/symlink/binary, а не только на `edit`/`apply_patch`.
- (+) Секреты не попадают в audit, но hash и redacted-снимок сохраняют
  forensics.
- (−) P0b требует общего observation store и аудит-хранилища; per-instance
  `_observed` и in-memory audit придётся заменить.
- (−) Token-aware лимиты зависят от токенайзера выбранной модели;
  при отсутствии токенайзера используется консервативная оценка по
  байтам с явным флагом деградации.

## Альтернативы

- **Оставить только `ok` + свободный `error`.** Отклонено: нельзя отличить
  «ничего не произошло» от «частично применилось» и «неизвестно»;
  `apply_patch` уже требует `partial`/`unknown`.
- **Сделать `status` только успехом/ошибкой.** Отклонено: теряется
  неатомарный исход и необходимость re-read.
- **Считать `description` обычным аргументом.** Отклонено: ломает
  handler-контракт, audit/approval hash и UI-подпись шага.

## Проверка

- `design/product/tool-research.md` — разделы 4.2, 4.4, 6 (P0a/P0b).
- `hellen-harness`: `hellen_harness/alpha/public/tools.py:187,256,371`;
  `hellen_harness/beta/public/tools.py:452-540,691-740`;
  `hellen_harness/beta/public/tool_schema.py`;
  `hellen_harness/beta/public/builtin_tools.py:400,843`.
- P0a-коммиты: `hellen-harness 0ea1b14`, `277ba12`, `f1c9ff2`;
  `hellen-runtime c60954d`; `hellen-ui 762d097`.
