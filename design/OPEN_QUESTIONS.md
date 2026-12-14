# Открытые вопросы

Подробная расшифровка вопросов из `ARCHITECTURE.md` и
`QUESTIONS_AND_DECISIONS.md`. Это не решения, а список того, что надо
закрыть до/во время реализации.

Приоритеты:

- **P0** — блокирует storage/archive/agent backend;
- **P1** — нужно для продукта и клиентов;
- **P2** — можно решать после первого вертикального среза.

## P0: блокируют backend

### 1. `archive.type` ABI

**Вопрос:** как именно плагин типа архива описывает объекты, оси, связи,
шаблоны, views, projections, импорт/экспорт и миграции.

Нужно определить:

- manifest: `id`, `version`, `requires_contract`, capabilities;
- object kinds и их поля/оси/фасеты;
- связи и кардинальность (session→exchanges, skill→bonuses);
- инварианты (append-only, immutable, user-only fields);
- templates/views/projections как данные;
- импорт/экспорт и version migration;
- namespacing id (`agent.session`, `skill.bonus`);
- что type-plugin может исполнять, а что только описывает.

**Рекомендация:** schema как данные; плагин не выбирает физический
backend; type-owned commands/импортёры — код плагина; templates/views —
декларативные данные.

**Зависит от:** storage contract, plugin loader, axis.

### 2. Append-only, акторы и ревизии

**Вопрос:** как без ledger гарантировать неизменяемость Turn и права
акторов.

Нужно определить:

- кто такой actor: `user`, `agent`, `tool`, `subagent`;
- где проверяется право: archive engine, type, storage;
- как client доказывает, что действует от имени user;
- какие поля Session меняет только user;
- как хранить ревизии изменяемых объектов;
- нужен ли audit вообще и где (ревизии объекта/отдельная таблица);
- CAS/lease при нескольких клиентах;
- что происходит при попытке agent перезаписать turn/настройку.

**Рекомендация:** actor/capability в контексте команды; immutable kind
проверяет archive engine + storage; user-only поля — отдельные операции;
Turn не имеет update/delete; ревизии только у mutable objects.

**Зависит от:** `archive.type: agent`, storage.

### 3. Storage contract и миграция legacy

**Вопрос:** какой именно API у storage и как вывести ledger/bridge/старый
Agora без потери данных.

Нужно определить:

- объект/фасет/связь/ревизия/запрос;
- CAS, lease, append-only constraints;
- blob/media capability;
- как хранить branches/tip/summary/compaction;
- миграция существующих `hellen-ledger` JSONL и `hellen-bridge` проекций;
- сохранять ли TurnId/line_hash/ветки;
- что делать со старыми `hellen-ledger`/`hellen-bridge` пакетами;
- dual-write или одноразовая миграция.

**Рекомендация:** одноразовая миграция в storage; сохранять TurnId, branch,
summary provenance; ledger/bridge переводятся в legacy, не в runtime;
dual-write не делать.

### 4. ModelProfile и параметры моделей

**Вопрос:** где граница между типизированными осями и generic params.

Варианты:

- жёсткие оси: provider, model, context_window, max_output, reasoning,
  safety;
- generic `params` JSON с JSON Schema от `hellen.model`;
- гибрид: стабильные оси + `params`.

Нужно решить:

- кто валидирует параметры при записи;
- кто показывает UI-схему;
- как хранить defaults;
- как жить с удалённым/обновлённым model plugin;
- где credential_ref и keychain;
- можно ли делать snapshot параметров для воспроизводимости.

**Рекомендация:** стабильные оси + `params` JSON Schema; модель-плагин
поставляет descriptor и schema; `hellen-agent` валидирует; user пишет
через runtime; секреты — keychain; missing model → fail closed.

### 5. Draft/red/branch behavior

**Вопрос:** что именно сохраняется при красной границе и смене ветки.

Нужно определить:

- draft хранится в session object или локально у клиента;
- что происходит с draft при переключении ветки;
- можно ли отправить draft после сжатия;
- блокируется ли send только на текущей линии;
- как пересчитывается red/yellow после branch switch;
- что видит пользователь: предупреждение, не модалка;
- как ведёт себя graceful stop, если контекст пересёк b2 внутри хода.

**Рекомендация:** draft в session/UI state, привязан к ветке; send
заблокирован на red; после смены ветки warning пересчитывается; сжатие
только по кнопке.

### 6. Auth/scopes/identity для ботов и Runtime

**Вопрос:** как боты и внешние клиенты подключаются к одному runtime.

Нужно определить:

- токен на бота/клиента или на пользователя;
- scopes: `archive.read/write`, `agent.chat`, `approval`, `model.read`;
- identity: `(user, bot_id, telegram_chat_id, thread_id)`;
- session mapping;
- где живёт runtime: домашний сервер, VPS, desktop;
- TLS/relay/reverse proxy;
- запрет клиенту запускать runtime вне native bundle;
- как approvals приходят в Telegram.

**Рекомендация:** отдельный токен/scope на бота; один runtime; session
mapping в runtime; desktop не открывает порт в интернет; remote — только
через TLS/relay; боты не имеют права Launch runtime.

## P1: нужно для продукта

### 7. Static-память персонажа после сжатия

Static допускает компакцию, но после неё часть событий теряется. Варианты:

- character memory objects/pins в архиве;
- обязательные факты в summary;
- большой контекст без сжатия;
- память через отдельные заметки.

Нужно решить, что считается «помнить всё» и кто отвечает за факты.

### 8. Права агента-писателя и tool scopes

- какие tools по умолчанию;
- какие архивы доступны на edit;
- какие операции требуют approval;
- как выдаются/отзываются права;
- наследуют ли subagents;
- как tool выбирает actor.

Рекомендация: default deny; grants per session; agent type append-only;
edit других архивов — только после явного scope; destructive — approval.

### 9. Media/blob storage

- media в storage как blob или как внешние файлы;
- content-addressed ids;
- metadata в archive.type;
- source immutable;
- backup/export;
- лимиты;
- кто владеет blob cleanup.

### 10. Template language без JavaScript

- условия/циклы/фильтры;
- валидация;
- версия шаблона;
- миграция заметок;
- защита от произвольного кода;
- preview/ошибки.

Рекомендация: ограниченный декларативный язык; не Turing-complete;
шаблон — данные с версией.

### 11. Skill tree export / projection

- формат datapack;
- кто владеет схемой: archive.type: skills или export plugin;
- статистика/баланс;
- детерминированный экспорт;
- validation;
- куда пишется артефакт (workspace/archive);
- как не мутировать архив.

### 12. Уведомления

- SSE/WebSocket/polling;
- события: branch, compaction, approval, tool, error;
- mobile/TG;
- cursor/идентификатор события;
- идемпотентность;
- что делать без ledger/replay.

### 13. Model plugin lifecycle

- удаление/обновление плагина;
- старые ModelProfile;
- migration параметров;
- defaults;
- model version changes;
- fallback/fail closed;
- credentials rotation.

### 14. Performance большой книги

- десятки тысяч заметок;
- дерево/граф;
- индексы axis;
- пагинация;
- поиск по фасетам;
- кеш;
- лимиты графа;
- backpressure.

## P2: исследования/позже

### 15. DSH auto-compaction

- точный порог;
- алгоритм;
- что сжимается;
- как считается контекст;
- сравнить с ручным 70:15:15.
Наблюдение: DSH сжал ~750k → 160k (~75%); текущая сессия была ~66%.

### 16. Deployment/backup

- standalone runtime+storage;
- desktop native bundle;
- mobile bundle;
- один runtime на устройство;
- lock хранилища;
- backup/restore;
- upgrade storage schema;
- где лежит data dir.

### 17. Аудит изменяемых настроек

- достаточно ли ревизий объекта;
- нужна ли отдельная audit-таблица;
- кто читает аудит;
- как удалять/экспортировать;
- privacy.

## Что решать первым

1. `archive.type` ABI.
2. Actor/append-only/immutable Turn.
3. Storage contract + миграция legacy.
4. ModelProfile schema.
5. Draft/red/branch.
6. Bot auth/session mapping.

После этого можно кодить `storage` + `archive.type: agent` + `hellen-agent`
без риска переделывать контракты.
