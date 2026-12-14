# Текущие вопросы и решения

Живая заметка по ходу проектирования. Новые решения добавляем в «Решения»,
открытые вопросы — в «Вопросы». Не переписываем историю, только дополняем.

Обновлено: 2026-12-14.

## Решения

### Клиенты и runtime: один runtime — много клиентов

- `hellen-runtime` — **headless-сервис** и единый API/источник истины:
  сессии, история, ветки, права, архив, ledger/model.
- `hellen-desk` — десктопная оболочка: окно, трей, updater, хостит UI;
  запускает runtime sidecar.
- `hellen-ui` — клиентская HTML-поверхность (Агенты/Архив/Редактор);
  работает только с runtime API, не импортирует ядро.
- `hellen-tg-*`, mobile, другие OS — отдельные клиенты к тому же runtime.
- Клиенты тонкие: не держат ledger, не дублируют историю; вся запись через
  runtime.

### Desktop/UI

- Целевая схема: runtime headless; UI-бандл у desk; UI → runtime API.
- Текущая реализация: runtime отдаёт статику UI, desk открывает URL.
  Это deployment-деталь, не архитектурная зависимость.
- `desk → ui` (hosts/loads), `ui → runtime` (HTTP+SSE),
  `desk → runtime` (spawn/ready URL).

### Сессии — archive.type: agent

- Сессии не отдельный `agent.store`; это тип архива.
- `archive.type: agent` описывает Session, Exchange, Step, ToolCall,
  Approval, Pin, Summary, CompactionCheckpoint, связи и инварианты.
- `archive.type: skills` — Skill, Bonus, Tree; тип архива может содержать
  несколько object kinds и связей.
- `hellen-agent` — runtime-обработчик, работает через typed API
  `archive.type: agent`.
- `agent.store` как публичный контракт не нужен; только внутренний adapter.

### ledger и archive engine

- `hellen-ledger` — **generic append-only event journal**: seq/time/id/rev,
  lease, replay/audit; не знает Session/Turn.
- `hellen-axis` — текущие queryable-объекты/фасеты.
- `archive engine` — core-хост archive.type plugins; валидирует объекты/
  связи, выполняет команды, import/export, пишет события в ledger.
- `hellen-bridge` — проекция ledger/архива в axis/read model.
- Payload события интерпретирует archive type; Session/Turn — объекты
  `archive.type: agent`, а не типы ledger.

### Core и plugins

- **Core-core**: статический контракт через `psi/contracts`, точные версии;
  замена требует переписывания зависимостей.
- **Core-plugin**: динамический discovery по entry points; manifest
  `requires_contract`; общий loader в core.
- Core: alphabet, axis, archive engine, ledger, bridge, runtime.
- Plugins: `hellen.archive.type`, `hellen.model`, `hellen.tool`,
  source/export/storage/analyzer.
- Плагин не заменяет core-модуль и не импортирует его внутренности.

### Отказ от Agora

- Agora не является core/runtime-слоем; не запускается в продукте.
- Реестр плагинов → host-модули + общий loader.
- read-only `/api/v1` → runtime API + scope `archive.read`.
- проекция → bridge/archive engine.
- внешний шлюз → runtime HTTP/ACP с auth/scopes.
- `hellen-agora` — legacy-пакет совместимости; не часть bootstrap.

### Модель как плагин

- `hellen.model` — отдельный provider plugin: complete/stream/tools/usage/
  tokenizer/context_window/max_output.
- Provider-specific options (`safety_check`, reasoningEffort, cache) — в
  provider, не в core.
- Серверный `usage` приходит после ответа; для pre-send нужен локальный
  `count_tokens` (или консервативная оценка + запас).
- `context_window`/`max_output` берутся из provider metadata.

### Контекст: три зоны, exchange, static

- окно = X:Y:Z; `b1=X` — жёлтое; `b2=X+Y` — красное; `Z` — резерв
  последнего ответа;
- дефолт **70:15:15**;
- send: `context + prompt <= b2` и `+ max_output <= window`;
- красное — только предупреждение и блокировка send, не модалка выбора;
- компакция только пользователем; система сама не сжимает;
- при сжатии `prefix:tail = X:Y` по текущему контексту; округление по
  exchange; summary ≤70% prefix (сжатие ≥30%);
- static: те же пороги, без per-pair dyn, без лимита числа компакций;
- sealed prefix view-only; старые ветки не продолжаются;
- `exchange = user message + все steps/tools/approvals + финальный ответ`;
  UI-шаги считаются в контекст;
- graceful stop: per-step guard, сигнал «без tools», `tool_choice=none`,
  `budget_exhausted`, финальный ответ без молчаливой обрезки.

### Редактирование архива

- Ручное редактирование — через runtime write API и доменный
  `ArchiveService`/archive engine; Agora не участвует.
- Агент — необязательный путь: tool `archive.update`/`note.update` вызывает
  тот же сервис с policy/approval/audit.
- `Turn` не редактируется; правка = ветка.
- Заметки/метаданные — ревизии (`rev`, `updated_at`).
- `SummaryArtifact` не мутируется: новая версия с `supersedes`.
- `CompactionCheckpoint` не редактируется; только orphaned/не применять.
- Импортированный источник immutable; правятся производные данные.
- scopes `archive.read`/`archive.write`, audit `archive.edit`.

### Сценарии

10 пользовательских сценариев — в `USE_CASES.md`: импорт книжного архива,
просмотр/граф, редактор, агент-писатель, бот-персонаж, выжимка, плагин
типа архива, экспорт datapack, жёлтая/красная границы.

### Медиа-боты

- Фото/видео боты работают с коллекциями/артефактами через runtime/archive
  API, не через ядро модели напрямую.
- Редактор/ФС в них не обязательны; всё через scopes.

## Открытые вопросы

1. Static-рольплей и «помнить всё»: как сохранять события персонажа после
   сжатия — заметки/память или большой контекст.
2. Archive type ABI: manifest, schema, templates, importer/exporter, views,
   metrics, версионирование.
3. Template safety: без JS, но нужны условия/циклы/валидация.
4. Skill tree export: формат datapack, статистика баланса, владелец схемы.
5. Права агента-писателя: tools/write-scopes/approvals.
6. Боты: токены/scopes, identity между ботами, session mapping, remote/relay.
7. Черновик при красном: локально/в сессии; поведение при смене ветки.
8. Media storage: файлы/объектное хранилище/коллекции.
9. Уведомления: SSE/polling/push.
10. DSH auto-compaction: порог/механизм; наблюдение 750k→160k.

## Следующие шаги

- Зафиксировать/синхронизировать canonical docs (см. `design/README.md`).
- Headless runtime + auth/scopes + session mapping.
- Archive engine + archive.type: agent/notes.
- Summary/compaction, editor.
- Первый бот `hellen-tg-agent`.
