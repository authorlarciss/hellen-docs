# Сборка контекста (proposal)

Статус: обсуждение. Нужно до финализации `ArchiveTypeManifest`/
`ArchiveTypeConfig`.

## Входы

- role/system/tool schemas;
- current session policy/settings (effective state, не история);
- model binding (metadata; агенту не обязательно знать provider/model);
- branch projection: `summary + raw tail`;
- attachments: `SummaryArtifact`, прикреплённые к сессии;
- session memory: `Pin`, `Note`, `ToolEffect` (контекстные);
- current prompt/draft.

## Порядок

```text
1. system/role + tool schemas
2. policy/effective state (минимально; без meta provider/model)
3. branch summary (compaction checkpoint)
4. branch raw tail exchanges
5. attachments (explicit SummaryArtifact, provenance)
6. session memory block:
     pins (priority/order)
     notes (created_at/order)
     tool effects (summary, time)
7. current prompt
```

Почему так:

- 1–4 — стабильный префикс и branch-проекция; cached prefix;
- 5–6 — session-scoped внешний контекст; изменение памяти не ломает
  system/summary/tail;
- 7 — всегда последний.

Внутри memory block сортировка:

- pins: priority/order;
- notes/effects: created_at/seq;
- attachments: order/attached_at;
- весь prompt по времени не сортируем: branch timeline отдельно.

## Политики

- `Pin`/`Note` — не сжимаются;
- `ToolEffect` — `context_policy: always|summary|never`;
- attachments — explicit attach/detach, provenance; не авто;
- `context_mode` static: без per-pair dyn, компакция всего branch-контекста;
- dynamic: dyn-выжимки внутри branch-проекции;
- branch switch: меняет 3–4; memory/attachments/effects остаются;
- compaction: покрывает только exchanges; не покрывает pins/notes/
  attachments/tool effects.

## Бюджет

- total prompt + output reserve <= window;
- send guard: context + prompt <= b2;
- memory/attachments не удаляем молча;
- если не влезает: warning, пользователь чистит pins/notes/attachments или
  сжимает branch;
- `tool effects` могут быть summary, но запись в архиве остаётся.

## Открытые вопросы

1. Включать ли `ToolEffect` в memory block по умолчанию или только
   `summary`?
2. Attachments идут до или после pins/notes? Предложение: attachments
   отдельным блоком до memory.
3. Сортировка pins: priority vs created_at; proposal priority.
4. Что делать с очень длинными attachments/pins: лимит на объект, warning,
   или только ручная чистка?
5. Показывать ли в prompt effective model settings (provider/model) —
   proposal: нет, только policy/behavior flags.
6. Как отображать branch summary и sealed marker в UI.
