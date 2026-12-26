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

## Последствия

- P0b не блокируется выбором search-провайдера и macOS/Windows;
- artifacts не плодят storage backends;
- MCP не получает неявного доверия;
- required descriptions становятся строгим контрактом;
- generator остаётся явным расходом токенов.
