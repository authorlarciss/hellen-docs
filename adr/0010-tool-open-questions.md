# ADR-0010: Закрытие открытых вопросов tool-слоя

**Статус:** принято
**Дата:** 2026-12-26
**Связано:** ADR-0005..0009, `design/product/tool-research.md` (раздел 7)

## Решения

### 1. Платформенный приоритет desktop

**Linux-first** для P0/P1: текущий продукт и CI — Linux/AppImage; Linux даёт
XDG Desktop Portal, PipeWire/libei, AT-SPI2 и X11/XTest. macOS/Windows
получают restricted/unavailable для desktop/shell до отдельного этапа.
Это не архитектурный запрет: контракт tools платформенно-нейтрален, но
приоритет реализации и тестирования — Linux.

### 2. Артефакты: один blob-store + artifact metadata

Физически — один content-addressed blob-store на runtime (`FileBlobStore`);
логически — artifact metadata/refs поверх него (kind, media_type, size,
provenance, owner, retention). Не создаём отдельные физические хранилища
для diff/screenshot/office. GC/retention — по ссылкам/refcount и TTL,
а не по «типу артефакта».

### 3. MCP trust model

По умолчанию **все MCP-серверы недоверенные**:
- сервер должен быть явно добавлен в allowlist;
- первый/новый tool вызывает approval;
- instructions/resources MCP не вставляются в system prompt автоматически;
- `annotations` и `outputSchema` считаются untrusted metadata;
- trusted-метка возможна только как явное административное действие и
  не отменяет scopes/approval/audit.

### 4. Description generator

Глобально **opt-in**, по умолчанию выключен (защита от неожиданных токенов).
Для tool с `description_required=True`:
- agent description приоритетен;
- при отсутствии и включённом generator — генерируем;
- если generator выключен/не смог — вызов отклоняется с
  `description_required` (никакого молчаливого fallback для required tool);
- для optional tools fallback `без описания`/spec сохраняется.

### 5. Web search provider

Встроенного поискового провайдера по умолчанию нет. `web.fetch` работает
независимо (SSRF-safe, allowlist-first approval). `web.search` — только через
явно настроенный `WebSearchProvider` (плагин/HTTP adapter); без него tool
недоступен. Конкретный провайдер (API/ключ/ToS/стоимость/приватность) —
отдельное продуктовое решение пользователя; менять контракт tool это не
требует.

## Текущее состояние / что осталось (2026-12-26)

- **Desktop/Linux-first:** desktop/screen tools ещё не реализованы (P2);
  browser direct Playwright + route guard/SSRF + runtime-конфиг уже есть
  (`hellen-harness 1ffb23c`, `b8be103`, `231fb92`; runtime `4fb5629`),
  macOS/Windows для desktop/shell остаются unavailable/restricted. XDG
  Portal/AT-SPI/X11 и Windows/macOS провайдеры — впереди.
- **Артефакты/blob-store:** `FileBlobStore`, blob API, stats/inventory/GC с
  `protected_hashes` + `dry_run` и scopes `blobs.read/write/admin`
  реализованы (`hellen-storage 9c0ef39`, `hellen-runtime 91f1649`).
  Осталось: единый artifact metadata/refs (kind/provenance/owner/retention)
  поверх блобов, автоматические GC roots/refcount/TTL (сейчас protected
  передаёт вызывающий), кросс-процессный GC lock, UI, legacy store no-op;
  `blobs.write` может запускать реальный GC при `dry_run=false`.
- **MCP trust:** allowlist fail-closed, untrusted metadata, запрет
  авто-вставки instructions реализованы (`dee5b40`, `8ce275b`, `fd367b5`,
  runtime `a0c479d`); `trusted` в конфиге парсится, но адаптер всё ещё
  принудительно `untrusted`/`risk=EXECUTE`/approval (административная
  trusted-метка не подключена); resources/prompts доступны как content
  tools только при capabilities.
- **Description generator:** opt-in generator, `description_required`,
  settings model.json/env/UI и runtime-wiring реализованы (`56042f3`,
  `36e4b77`, `c70cd2f`, `1ed1b86`, `b504b50`); осталось: hot-reload
  настроек (сейчас restart required), валидация model id до старта/
  перезапуска, UI/контракт для генератора при required-tool и наблюдаемость
  стоимости/таймаутов в UI.
- **Web search provider:** provider не выбран; `web.search` работает только
  через явно переданный `WebSearchProvider` в `build_runtime`, runtime
  конфига/UI нет; `web.fetch` не зарегистрирован в runtime и
  allowlist-first approval ещё не реализован (см. ADR-0008); `web.fetch`
  остаётся независимым от выбора search-провайдера.

## Последствия

- P0b не блокируется выбором search-провайдера и macOS/Windows;
- artifacts не плодят storage backends;
- MCP не получает неявного доверия;
- required descriptions становятся строгим контрактом;
- generator остаётся явным расходом токенов.
