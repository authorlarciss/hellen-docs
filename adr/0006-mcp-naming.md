# ADR-0006: MCP naming и нормализация имён

**Статус:** принято
**Дата:** 2026-12-26
**Связано:** ADR-0005 (tool contract), ADR-0009 (approvals),
`design/product/tool-research.md` (разделы 2.6, 4.3, 5, 7)

## Контекст

MCP-серверы — предпочтительный внешний источник инструментов Hellen
(ADR-0002, `PLUGINS.md`), но их имена несовместимы с текущим именем tool в
Hellen: `TOOL_NAME_RE = [a-z][a-z0-9_.-]*` (`hellen-harness`
`alpha/public/tools.py:29`) не допускает `_`, а DSH/Claude/Codex
используют `mcp__<server>__<tool>`. MCP-имена также могут содержать
uppercase, дефисы, точки, подчёркивания, пробелы и цифры в начале; два
сервера или два tool могут нормализоваться в одно имя.

Нужно решение до P1 (MCP-адаптер): формат имени, нормализация, сохранение
оригинальных имён, защита от коллизий и стабильность имён между
перезапусками, не ломая существующий ABI и `TOOL_NAME_RE`.

## Решение

1. **Формат имени:** `mcp.<server>.<tool>`. Ровно два разделителя-точки;
   сегменты `<server>` и `<tool>` не содержат точек. Формат удовлетворяет
   `TOOL_NAME_RE` и не требует его расширения: underscore-формат
   `mcp__<server>__<tool>` не принимается.
2. **Нормализация сегментов в `[a-z0-9-]`:**
   - привести к lower-case (ASCII);
   - каждый символ вне `[a-z0-9-]` заменить на `-` (включая `_`, `.`, `/`,
     пробелы, не-ASCII);
   - схлопнуть повторяющиеся `-`, удалить ведущие/хвостовые `-`;
   - пустой после нормализации сегмент — ошибка конфигурации сервера/tool
     (fail closed с диагностикой), а не молчаливое пустое имя;
   - при необходимости сегмент усекается до 64 символов с сохранением
     hash-suffix; полное имя — не длиннее 128 символов.
3. **Оригинальные имена — в metadata, не в имени.** В дескрипторе/tool
   spec и audit сохраняются точные `original_server` и `original_tool`
   (строки из MCP-конфига/`tools/list`), а также нормализованные сегменты.
   Оригиналы используются только для вызова MCP `tools/call`, диагностики,
   audit и UI; они не являются инструкциями и не подменяют имя Hellen.
   Обратное отображение `mcp.<server>.<tool>` → `(server_id, raw_name)`
   однозначно.
4. **Коллизии и hash-suffix.** Коллизия — совпадение нормализованных имён
   разных серверов или разных raw tool внутри сервера.
   - Для всех участников коллизии к конфликтующему сегменту детерминированно
     добавляется `-<8 hex>` от sha256 оригинального имени (для сервера —
     оригинальный id/имя сервера, для tool — raw tool name в UTF-8).
   - Suffix одинаков независимо от порядка регистрации, перезапуска и
     порядка `tools/list`; имена стабильны между сессиями.
   - Если и после suffix есть дубликат — набор отклоняется целиком
     (fail closed), без переименования «по порядку».
   - Допустимый итог: `mcp.<server>-<8hex>.<tool>` или
     `mcp.<server>.<tool>-<8hex>`; оба варианта проходят `TOOL_NAME_RE`.
5. **Namespace `mcp.` зарезервирован** за MCP-адаптером. Обычный
   `hellen.tool` плагин не может зарегистрировать имя, начинающееся с
   `mcp.` (защита от подмены MCP-tool и scope `mcp.<server>`).
6. **Несовместимость с DSH-именами** инкапсулируется в адаптере: внешние
   `mcp__server__tool` при импорте/миграции нормализуются по тем же
   правилам; в Hellen-контракте остаётся только `mcp.<server>.<tool>`.
7. **Risk/approval и scopes для MCP:** scope — `mcp.<server>` (нормализованный
   сервер); аннотации MCP-сервера считаются untrusted-подсказкой, по
   умолчанию риск консервативный (`execute`, approval по ADR-0009), пока
   сервер явно не помечен доверенным администратором. Server instructions не
   вставляются в system prompt автоматически (только opt-in с маркировкой
   untrusted).

## Текущее состояние / что осталось (2026-12-26)

Реализовано:

- нормализация `mcp.<server>.<tool>`, metadata оригиналов и
  детерминированный hash-suffix при коллизиях, резерв namespace `mcp.`
  (`hellen-harness dee5b40`);
- MCP stdio JSON-RPC и HTTP/Streamable HTTP (JSON/SSE/chunked, session,
  cancel, redirect-политика), mixed stdio+http, redaction секретов
  (`8ce275b`);
- MCP resources/prompts: DTO, `resources/list|templates|read`,
  `prompts/list|get` content tools для stdio+http, pagination/errors/
  timeouts, untrusted metadata, approval/scope (`fd367b5`);
- runtime opt-in конфиг `mcp_servers` (stdio/http, headers/bearer,
  allowlist fail-closed, lifecycle cleanup) (`a0c479d`).

Осталось реально:

- нет OAuth; HTTP-клиент минимальный HTTP/1.1 без HTTP/2, proxy и
  custom CA; server-initiated requests в SSE не поддержаны; HTTPS-сервер
  не покрыт тестом;
- `trusted` в конфиге парсится, но адаптер сейчас всегда помечает
  MCP-инструменты `untrusted`, `risk=EXECUTE`, `requires_approval=True`
  (административная trusted-метка не ослабляет политику);
- stdio metadata может раскрывать пути/секреты (частичная redaction);
  content-инструменты доступны только при capability сервера, base64 blob
  не декодируется, содержимое не проходит secret-redaction;
- нет allowlist-list API/UI; server instructions не вставляются в prompt
  автоматически (это осознанное решение, opt-in не реализован);
- MCP-инструменты не покрыты полной матрицей `profile`/capabilities
  fail-closed (см. ADR-0005); approval-scope `mcp.<server>` работает.

## Последствия

- (+) `TOOL_NAME_RE` и ABI 1.x не меняются; существующие tools и plugins
  совместимы.
- (+) Имена MCP-tools детерминированы, читаемы и не зависят от порядка
  загрузки; коллизии не «съедают» tool.
- (+) Оригинальные имена доступны для вызовов, audit и диагностики.
- (−) Адаптеру нужен явный mapping `normalized ↔ (server, raw)` и хранение
  metadata в дескрипторе; UI показывает нормализованное имя, оригинал — в
  деталях.
- (−) Некоторые MCP-имена (например, состоящие только из недопустимых
  символов) требуют исправления конфигурации сервера/локального alias.

## Альтернативы

- **Расширить `TOOL_NAME_RE` до `_` и использовать
  `mcp__<server>__<tool>`.** Отклонено: ослабляет общий regex для всех
  tools и plugins, ломает единый формат family; underscore-имена DSH — не
  контракт Hellen.
- **Оставлять сырые MCP-имена.** Отклонено: не проходят ABI, неоднозначны
  при точках/дефисах, ломают namespace/scopes.
- **Отклонять весь MCP-набор при любой коллизии** (как DSH). Отклонено:
  хрупко для динамических серверов; детерминированный hash-suffix безопаснее
  и сохраняет оба tool.

## Проверка

- `hellen-harness` `alpha/public/tools.py` (`TOOL_NAME_RE`, `_validate_name`),
  `beta/public/mcp.py` (`normalize_mcp_segment`,
  `normalize_mcp_tool_name`, `_hash_suffix`, `McpToolAdapter`).
- `design/product/tool-research.md`: 2.6, 4.3, 5, 7; `design/IMPLEMENTATION.md`
  (MCP stdio/HTTP/resources/prompts/runtime config).
- Коммиты: `hellen-harness dee5b40`, `8ce275b`, `fd367b5`;
  `hellen-runtime 4fb5629`, `a0c479d`.
- Покрыто тестами: нормализация/коллизии/hash suffix, reserved namespace,
  stdio/HTTP/resources/prompts, allowlist fail-closed; не покрыты OAuth,
  HTTP/2/proxy/custom CA, server-initiated SSE, trusted-метка.
