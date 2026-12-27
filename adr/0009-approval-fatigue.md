# ADR-0009: Approval fatigue: grants для read-only, лимит escalation, durability audit

**Статус:** принято
**Дата:** 2026-12-26
**Связано:** ADR-0005 (tool contract/audit), ADR-0007 (sandbox/escalation),
ADR-0008 (web allowlist-first), `design/product/tool-research.md` (4.5, 5, 7)

## Контекст

Per-call approval на каждый повторяющийся безопасный вызов приводит к
approval fatigue: пользователь начинает одобрять не читая, а соблазн
«разрешить плагин навсегда» открывает опасные операции навсегда. В
`hellen-harness` уже есть `ApprovalRepository` с осями `tool_name`,
`tool_call_id`, `input_hash` (`beta/public/approvals.py:65-66`), но
привязка approval к конкретному вызову и одноразовое потребление должны быть
жёстко enforced, а не зависеть от того, что передал контекст. Также нужно
решить, что делать с audit при его недоступности: для опасных действий
нельзя исполнять операцию без следа, для read-only — жёсткий fail-closed
слишком дорог.

## Решение

### 1. Привязка approval к вызову

- Approval действителен только для конкретной комбинации: `session_id` +
  `tool` + `tool_call_id` + `input_hash` (hash эффективных аргументов без
  reserved `description`, ADR-0005) + запрошенный режим/sandbox.
- Approval одноразовый: успешное потребление (`consume`) помечает его
  `consumed`; повторное использование того же `approval_id` для другого
  вызова/входа запрещено. `approval_id` в `ToolContext` — только ссылка, а
  не право; dispatcher обязан проверить совпадение всех осей и статус.
- TTL у pending approval; истёкший/чужой/уже использованный approval —
  отказ `approval_required`/`permission_denied`.
- Нет answerer, ошибка answerer, `policy=never` — детерминированный отказ
  (fail-closed). Никаких «approval на плагин навсегда» для опасных
  действий.

### 2. Session/turn-scoped grants для read-only

- Гранты разрешены **только** для read-only операций: `ToolRisk.READ`,
  не destructive, без побочных эффектов (например `workspace.read`,
  `workspace.list/glob/grep`, `image.read`, `lsp.query`, а также
  read-only `web.fetch` к конкретному allowlisted/одобренному хосту по
  ADR-0008).
- Грант имеет scope: `tool`/`scope` + ресурс (workspace root, host) +
  срок жизни:
  - **turn-scoped** — действует до конца текущего turn;
  - **session-scoped** — до конца сессии/перезапуска runtime, отзывается
    пользователем; в архив/новую сессию не переносится.
- Грант создаётся явным одобрением пользователя («разрешить на этот
  turn/сессию») либо предварительной политикой runtime/profile,
  разрешающей read-only; в обоих случаях выдача и каждое использование
  фиксируются в audit (`grant_id`, `auto_approved_by=grant`).
- Грант **никогда** не распространяется на write/execute/network-mutation,
  shell, desktop.input, смену sandbox-режима или escalation. Выход за
  ресурс/scope гранта (другой root/хост) требует нового approval.
- Повторный запрос того же действия после отказа пользователя не
  показывается снова в том же turn (deny-cache); одинаковые pending-запросы
  дедуплицируются.

### 3. Cap на escalation-попытки

- Escalation — запрос более широкого sandbox-режима или выхода за
  allowlist/обычную политику после **реального** отказа (например,
  sandbox denial или `web_host_not_allowed`), с обязательным
  `justification`.
- Лимит: не более **1 попытки escalation на конкретный вызов в turn**
  (после реального отказа; повтор текущего режима approval не требует,
  более узкий режим отклоняется). Повторный отказ в том же turn не
  порождает новый запрос.
- Сессионный cap: по умолчанию **3 одобренных escalation-запроса на
  сессию** (конфигурируется runtime policy; жёсткий верхний предел
  задаётся политикой). Исчерпание — детерминированный отказ
  `escalation_limit` без показа prompt и без исполнения, с записью в
  audit.
- Счётчик turn-лимита сбрасывается на новом turn; сессионный — только на
  новой сессии. `danger-full-access` запрашивается только так (ADR-0007)
  и никогда не выдаётся автоматически.

### 4. Audit: fail-closed для опасных, best-effort для read

- **Опасные действия** (`risk` = write/execute/network, destructive
  аннотации, shell/desktop input, выдача/потребление approval и
  escalation, создание/использование гранта, смена sandbox-режима):
  audit обязателен **до** побочного эффекта/потребления approval.
  Если audit sink недоступен или запись не подтверждена — операция не
  исполняется, approval не потребляется, возвращается
  `error_code=audit_unavailable` (fail-closed).
- **Read-only** действия: audit **best-effort** — при сбое sink чтение не
  блокируется, но фиксируется деградация (`audit_degraded`, warning/метрика
  в локальный fallback-лог), без секретов/base64. Это осознанный
  компромисс против approval fatigue и потери доступности чтения.
- Audit-событие содержит: `approval_id`/`grant_id`, `decision`, `tool`,
  `call_id`, `session_id`, `input_hash`, `redacted_input` (ADR-0005),
  sandbox-режим, причину, время; события грантов — issued/used/revoked/
  expired.
- Sink — append-only (архив/лог), а не только in-memory список dispatcher.

### 5. UX-правила против усталости

- Approval-запрос показывает: tool, редакцию аргументов, sandbox-режим,
  хост/URL для web, срок действия; для опасных — только «одобрить этот
  вызов» (без «навсегда»), для read-only — опции «turn»/«session».
- Таймаут/закрытие prompt = отказ, не одобрение; очередь approval
  дедуплицируется; решение пользователя не переспрашивается в том же
  turn.
- Пользователь может отозвать session-грант в UI; отзыв немедленно
  действует на последующие вызовы.

## Последствия

- (+) Повторяющееся read-only чтение не заваливает пользователя
  запросами, при этом опасные операции остаются per-call.
- (+) Escalation-лимит и deny-cache убирают цикл «отказ → повторный
  prompt → одобрение от усталости».
- (+) Для опасных действий нет исполнения без audit-следа; для read
  доступность не страдает от сбоя audit.
- (−) Нужны хранилище грантов/счётчиков escalation и audit-sink с
  подтверждённой записью; in-memory недостаточно.
- (−) Best-effort audit для read означает возможные пробелы в логах
  чтения при сбое sink — фиксируется метрикой деградации.

## Текущее состояние / что осталось (2026-12-26)

Реализовано:

- per-call approval binding: `HarnessApprovalGate` проверяет
  `tool_name`/`tool_call_id`/`input_hash` (+ role/actor/cwd/project/mode),
  pending approval, одноразовый `consume`, deny-cache и recent-denial
  (`hellen-harness a6e6848`/approval_gate/approvals);
- read-only turn/session grants, revoke/expiry/audit, dispatcher
  grant-bypass/record, deny-cache и escalation limits 1/call-turn,
  3/session (`a6e6848`);
- redacted audit input (`bf3d6d7`) и durable JSONL sink
  (`hellen-runtime a18dd5b`); approval queue в UI (`dd82b22`, `68a5d0f`).

Осталось реально:

- grants, deny-cache и escalation tracker — **in-memory**, grant audit
  отдельный от call audit, нет API/UI выдачи и отзыва grants;
- escalation определяется эвристически по metadata/полям вызова; нет
  sandbox-mode API и реального счётчика попыток после sandbox denial;
- **durability-политика audit не реализована**: нет явных
  `audit_unavailable`/`audit_degraded`, sink-ошибки не разделяются на
  fail-closed (опасные) и best-effort (read); JSONL sink синхронный fsync
  может блокировать loop; `input_redacted` считается доверенным полем,
  grant audit не попадает в общий call audit;
- UI не показывает/не отзывает grants и не управляет escalation-лимитом;
- нет тестов на отказ audit sink по классам риска и на интеграцию
  grants/escalation в runtime.

## Альтернативы

- **«Разрешить плагин навсегда».** Отклонено: необратимо расширяет права,
  противоречит per-call binding и scope-модели.
- **Оставлять per-call approval для всех read-only.** Отклонено:
  approval fatigue и привычка одобрять не читая.
- **Fail-closed audit для всего.** Отклонено: сбой логгера блокирует
  безобидное чтение; для опасного — да, для read — best-effort.
- **Без лимита escalation.** Отклонено: бесконечный цикл запросов и
  давление на пользователя.

## Проверка

- `hellen-harness`: `beta/public/approvals.py` (оси `tool_call_id`,
  `input_hash`, `consume`), `beta/public/approval_gate.py`
  (`HarnessApprovalGate`), `beta/public/grants.py` (`ToolGrantStore`,
  `ApprovalDenyCache`, `EscalationPolicy`/`Tracker`),
  `beta/public/tools.py` (dispatcher gate/grant/escalation).
- `hellen-runtime`: `hellen_runtime/audit_log.py` (JSONL sink),
  `approvals.py`; `hellen-ui`: approvals queue (`68a5d0f`).
- `design/product/tool-research.md`: 4.5, 5, 7; `design/IMPLEMENTATION.md`
  (Audit redacted input, Tool grants/escalation, Durable tool audit log).
- Коммиты: `hellen-harness bf3d6d7`, `a6e6848`; `hellen-runtime a18dd5b`;
  `hellen-ui dd82b22`, `68a5d0f`.
- Покрыто тестами: binding/consume, deny-cache, grants read-only/expiry/
  revoke, escalation cap; не покрыты audit fail-closed/best-effort,
  runtime/UI wiring grants, sandbox-mode escalation.
