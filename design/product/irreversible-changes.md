# Необратимые изменения сессии (proposal)

Статус: обсуждение до фиксации `ArchiveTypeManifest`/`ArchiveTypeConfig`.

## Определение

**Необратимое изменение** — session-scoped эффект, который:

- переживает смену ветки;
- не отменяется выбором другого `tip`;
- не является branch-specific exchange/turn;
- должен быть зафиксирован в архиве сессии.

Ветка — проекция exchanges. Всё, что меняет состояние сессии вне
выбранной ветки, — session-scoped.

## Что это может быть

- изменение session settings (title, context mode, limits);
- смена `ModelProfile`/model binding;
- создание/изменение/удаление `Pin` (user);
- создание/изменение/удаление `Note` (agent);
- решение по approval;
- side effect инструмента (workspace write, внешнее действие), которое
  нельзя отменить переключением ветки;
- создание/выбор ветки, если это меняет session state (но не turn);
- `CompactionCheckpoint` — line-bound; фиксируется отдельно как
  branch-specific projection, а не session-wide change.

Не является необратимым изменением:

- новый assistant/user turn (это branch/exchange);
- regenerate/edit, создающий ветку (старые turn-ы остаются);
- draft;
- временное UI state.

## Модель

```text
SessionChange (object kind archive.type: agent)
  id
  session_id
  seq                 # session-wide порядок
  at                  # UTC
  actor: user|agent|tool
  kind:
    settings_updated
    model_binding_changed
    pin_added|pin_updated|pin_removed
    note_added|note_updated|note_removed
    approval_decided
    tool_effect
    branch_created
  target_ref?         # session/model/pin/note/tool
  before? / after?    # diff или state snapshot
  provenance          # actor/session/tool/version
  immutable: true
  branch: null        # не привязан к ветке
  compact: false      # не сжимается
  context_policy: always|state|summary|never
```

`SessionChange` — append-only; update/delete запрещены; хранится как
объект `archive.type: agent` в storage, не как глобальный ledger.

### State vs log

- Текущее состояние (`SessionSettings`, `ModelBinding`) — mutable object с
  `rev`.
- Изменение — immutable `SessionChange` с `before/after`.
- В prompt не попадает весь audit:
  - `always` — pin/important note;
  - `state` — текущие settings/model binding, не история изменений;
  - `summary` — краткая запись эффекта;
  - `never` — только архив/audit.

## Контекст

Session-scoped memory block (не сжимается):

```text
system/role
→ summary / compaction
→ raw tail
→ session memory block (pins, notes, context-relevant SessionChange)
→ current prompt
```

- `SessionChange` с `context_policy=always/state/summary` входит в memory
  block;
- сортировка блока: `priority`, затем `seq/at`;
- branch-specific — exchanges/summary/tail;
- смена ветки не удаляет session memory block;
- весь prompt по времени не сортируем; time-sorted только memory block.

## Права

| Актор | SessionChange |
|---|---|
| user | settings/model/pin/branch; read changes |
| agent | note/turn; read session; не пишет settings/pin |
| tool | tool_effect/approval по scope; не пишет user settings |

Изменение state и запись `SessionChange` должны быть атомарными в одной
команде Agora; при ошибке не пишется ничего.

## Открытые вопросы

1. Какие именно kind считаются необратимыми (pin/note changes? branch
   creation? compaction?).
2. Нужно ли `SessionChange` для каждого изменения Pin/Note или достаточно
   ревизий самих объектов?
3. Как хранить `before/after`: полный snapshot или delta?
4. `context_policy` по умолчанию для каждого kind.
5. Нужна ли отдельная `SessionMemory` projection или memory block строится
   из Pin/Note/SessionChange на лету.
6. Как tool_effect фиксирует внешний side effect (idempotency key,
   результат, отмена).
