# Текущие вопросы и решения

Живая заметка по ходу проектирования. Новые решения добавляем сверху/в
раздел «Решения», открытые вопросы — в «Вопросы». Не переписываем историю,
только дополняем.

Обновлено: 2026-12-13.

## Решения

### Клиенты и runtime: один runtime — много клиентов

- `hellen-runtime` — **headless-сервис** и единственный источник истины:
  сессии, история, ветки, права, архив, ledger/model.
- `hellen-desk` — один из клиентов: десктопная оболочка (окно, трей,
  редактор, настройки). Он не является runtime.
- Другие клиенты (`hellen-tg-*`, мобильный, другой OS) подключаются к
  тому же runtime по HTTP/ACP.
- Клиенты **тонкие**: не импортируют ядро, не держат ledger, не дублируют
  историю. Вся запись — через runtime.

### Не один бот, а отдельные боты по доменам

- Не делаем один Telegram-бот «и агенты, и архив, и фото, и видео».
- Отдельные боты: например `hellen-tg-agent`, `hellen-tg-photo`,
  `hellen-tg-video`, `hellen-tg-archive`.
- Каждый бот — отдельный клиент к **одному и тому же runtime**.
- У каждого бота свой профиль возможностей и свои scopes:

  ```text
  tg-agent:  chat, streaming, approvals, archive.read
  tg-photo:  media.collection.read, media.upload, archive.search
  tg-video:  media.collection.read, media.upload, archive.search
  ```

- Бот не получает права, которых нет у его клиента/пользователя.
- Боты не доверяют друг другу; общение только через runtime.
- У бота своё пространство имён сессий/чатов:

  ```text
  (bot_id, telegram_chat_id, thread_id) -> session / collection
  ```

- Один runtime может обслуживать много ботов одновременно.

### Desktop и другие OS

- `hellen-desk` собирается под Linux/macOS/Windows.
- Локальный режим: desk запускает runtime sidecar.
- Remote-режим: клиент подключается к уже запущенному runtime.
- Другой OS/мобильный клиент — отдельный клиент к тому же API, не новый
  runtime.

### Agent как первый плагин — предложение

Идея: сделать `agent` первым плагином, чтобы обкатать versioned contract
и вынести сессии/турны/контекст/пины в единый storage.

Плюсы:

- dogfooding plugin ABI;
- явный контракт для других агентов;
- версионирование storage/API;
- можно подменять реализацию агента, не меняя runtime.

Ограничения:

- продукт пинит first-party агент-плагин; это не «любой неизвестный
  плагин вместо ядра»;
- разделить **agent runtime** и **session/context store**:
  - agent runtime: roles, tools, context assembly, compaction;
  - store: sessions, turns, pins, dyn, summaries, settings.
- `ledger`/`axis` остаются за store-контрактом; Agora читает через
  provider/bridge;
- `hellen-ledger` — core-журнал сессий (session/turn/branch), не плагин и
  не архивный тип;
- `agent.store` — порт состояния агента, не `archive.type`;
- `archive.type` (notes/video/skills) — отдельное семейство плагинов;
- нужны `hellen.agent` (или `hellen.agent.runtime`), `hellen.agent.store`
  contract и `hellen.archive.type`;
- миграции storage и `requires_contract` обязательны.

Статус: обсуждается; до реализации нужен отдельный ABI-документ.

### Отказ от Agora

- Agora не является обязательным core/runtime-слоем;
- plugin discovery — в host-модулях через общий loader;
- read-only = scope клиента, а не отдельный сервис;
- runtime — единый API для desktop/ботов/клиентов;
- Agora остаётся legacy/опциональным пакетом, не частью продукта;
- проекция ledger→axis — bridge/archive engine.

### Модель как плагин

- `hellen-agent` не знает конкретного LLM;
- `hellen.model` — отдельный provider plugin: complete/stream/tools/usage/
  tokenizer/context metadata;
- `agent.store` — отдельный контракт для сессий/турнов/контекста/пинов;
- `hellen.provider` (Agora) и `hellen.model` (LLM) — разные entry groups;
- product пинит first-party provider; сторонние — явная установка.

### Контекст: три зоны и static

- окно = X:Y:Z; `b1=X` — жёлтое, `b2=X+Y` — красное; `Z` — резерв ответа;
- дефолт 70:15:15;
- send: `context + prompt <= b2` и `+max_output <= window`;
- красное — только блокировка send, не модалка выбора;
- компакция только пользователем; при сжатии `prefix:tail = X:Y`,
  округление по парам; summary ≤70% prefix (>=30% сжатия);
- static: same thresholds, no per-pair dyn, no cap on number of compactions;
- sealed prefix: view-only; old branches не продолжаются.

### Редактирование архива

- `hellen-agora` остаётся **read-only**; через неё только чтение/поиск.
- Ручное редактирование идёт через **runtime write API** и доменный
  `ArchiveService` (внутри runtime/agent), а не через Agora.
- Агент — **не обязательный путь**. Пользователь может нажать
  «Редактировать» в UI: `PATCH /runtime/api/v1/archive/...`.
- Агент может делать то же через tool `archive.update`/`note.update`,
  но это тот же сервис, policy, approval и audit.
- `Turn` не редактируется; правка сообщения создаёт ветку.
- Заметки/метаданные коллекций — ревизии (`rev`, `updated_at`).
- `SummaryArtifact` не мутируется: правка = новая версия с `supersedes`.
- `CompactionCheckpoint` не редактируется; можно только пометить
  orphaned/не применять.
- Импортированный источник (видео/книга/файл) — immutable; правятся
  производные заметки/метаданные/аннотации.
- Нужны scopes `archive.read` / `archive.write`; destructive — approval;
  аудит `archive.edit`.

### Сценарии

10 пользовательских сценариев вынесены в `USE_CASES.md`: импорт книжного
архива, просмотр/граф, редактор, агент-писатель, бот-персонаж, выжимка,
плагин типа архива, экспорт datapack, жёлтая/красная границы.

### Медиа-боты

- Фото/видео боты работают с **коллекциями/артефактами**, а не с ядром
  модели напрямую.
- Загрузка медиа, коллекции и поиск — через runtime/Agora.
- Редактор и файловая система в таких ботах не нужны.

## Открытые вопросы

1. Как выдаются токены ботам: один токен на бота, scopes на бота или
   отдельный пользовательский контекст?
2. Может ли один Telegram-пользователь иметь несколько ботов к одному
   runtime? Да, но как связывать его identity между ботами?
3. Может ли бот видеть чужие сессии/коллекции? По умолчанию нет;
   какие правила шаринга нужны?
4. Кто владеет сессией: пользователь, бот или пара
   `(user, bot)`?
5. Как выглядит headless-режим runtime: CLI-флаг, отдельный сервис,
   systemd-юнит?
6. Где живёт runtime для Telegram: домашний сервер, VPS, desktop с
   туннелем? Нужен ли relay?
7. Как хранить медиа: файлы в workspace, объектное хранилище, коллекции
   Hellen? Что попадает в архив?
8. Нужны ли ботам разные модели/роли или один runtime-профиль?
9. Как уведомлять клиента о ветках/компакции/approvals? SSE, polling,
   push?
10. Нужен ли отдельный бот для архива или архив — это read-only
    команда внутри каждого бота?

## Следующие шаги

- Сначала: headless runtime + auth/scopes + session mapping.
- Потом: первый бот `hellen-tg-agent`.
- Медиа-боты — после появления коллекций/артефактов.
