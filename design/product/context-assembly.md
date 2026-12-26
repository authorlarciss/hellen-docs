# Сборка контекста (proposal)

Статус: обсуждение. Нужно до финализации `ArchiveTypeManifest`/
`ArchiveTypeConfig`.

## Входы

- role/system/tool schemas;
- current session policy/settings (effective state, не история);
- model binding (metadata; агенту не обязательно знать provider/model);
- branch projection: `compaction checkpoint → active DynSummary/range → raw
  tail` (ADR-0011); в static — только raw/checkpoint, DynSummary не
  применяются;
- attachments: `SummaryArtifact`, прикреплённые к сессии;
- session memory: `Pin`, `Note`, `ToolEffect` (контекстные; в multi-agent
  shared и participant-private с owner/visibility);
- current prompt/draft.

## Порядок

```text
1. system/role + tool schemas
2. policy/effective state (минимально; без meta provider/model)
3. branch summary (compaction checkpoint, если валиден по owner/mode/line_hash)
4. branch projection:
     active DynSummary/range (dynamic; целые Turn'ы со Steps/инъекциями)
     → raw tail (непокрытые Turn'ы/Exchange)
   для multi-agent: shared-проекция, затем private-проекция участника
5. attachments (explicit SummaryArtifact, provenance)
6. session memory block:
     shared pins/notes (priority/order, created_at)
     own private notes/pins участника
     tool effects (summary, time)
7. current prompt
```

Почему так:

- 1–4 — стабильный префикс и branch-проекция; cached prefix; покрытие
  Turn'ов атомарно (Turn + все его Steps/инъекции), перекрывающиеся/
  stale/partial выжимки заменяются raw;
- 5–6 — session-scoped внешний контекст; изменение памяти не ломает
  system/summary/tail;
- 7 — всегда последний.

Внутри memory block сортировка:

- pins: priority/order;
- notes/effects: created_at/seq;
- attachments: order/attached_at;
- весь prompt по времени не сортируем: branch timeline отдельно.

## Политики

- `Pin`/`Note` — не сжимаются; в multi-agent owner/visibility
  (`shared`/`participant:<id>`), private memory видна только владельцу;
- `ToolEffect` — `context_policy: always|summary|never`;
- attachments — explicit attach/detach, provenance; не авто;
- `context_mode` static: без автоматических dyn/DynSummary-выжимок;
  range-выжимка — только как `SummaryArtifact`/attach; компакция branch
  работает и в static (checkpoint привязан к mode);
- dynamic: active DynSummary/range внутри branch-проекции (целые Turn'ы,
  Steps/инъекции внутри Turn; stale/partial/конфликт → raw);
- injected `Step(kind=user_input)` внутри agent Turn входит в raw Turn/
  Steps и в его выжимку, но не является top-level Turn'ом (ADR-0011);
- branch switch: меняет 3–4; memory/attachments/effects остаются;
- compaction: prefix по границе exchange; не покрывает pins/notes/
  attachments/tool effects; range DynSummary может пересекать exchange, но
  границы — только по целым Turn'ам;
- открытый Turn не входит в применённую выжимку; закрытый
  `partial/interrupted/failed` Turn входит в raw/выжимку со своим статусом;
- multi-agent: shared и private проекции/выжимки/checkpoints не
  смешиваются; контекст участника = shared projection + own private
  projection + shared/own memory (ADR-0011).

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
