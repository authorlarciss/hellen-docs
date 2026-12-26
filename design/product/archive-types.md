# Типы архива, storage и append-only

Каноническая схема — `design/ARCHITECTURE.md`.

**Сессии — такой же тип архива, как заметки, видео или навыки.**
Отдельного `agent.store` и отдельного `ledger` нет.

## archive.type plugin

Плагин типа архива описывает **набор объектов, осей, связей и правил**,
а не физическое хранилище:

- `archive.type: agent`:
  - Session, Participant, Exchange, Turn, Step, InboxItem, ToolCall,
    Approval;
  - Pin, Summary (`manual|dyn|compaction`), CompactionCheckpoint;
  - ModelProfile, ProjectRef;
  - связи: session→participants/exchanges, exchange→turns/steps,
    parent/branch, pin→target, summary→covered turns; owner/visibility
    (`shared|participant:<id>`);
  - инварианты append-only и права акторов. Turn/Step неизменяемы; инъекция
    — `InboxItem` → `Step(kind=user_input)` в активном Turn'е; Turn имеет
    статус `complete|partial|interrupted|failed` и может не иметь финала;
    range DynSummary — целые Turn'ы, compaction — prefix по exchange
    (ADR-0011).
- `archive.type: skills`: Skill, Bonus, Tree, Requirement.
- `archive.type: notes`: Note, Collection, Template, Link.

Тип архива задаёт schema, templates, views, projections, import/export.
Он не выбирает физический backend; storage — core.

## storage

`storage` — физическое хранилище:

- хранит объекты/фасеты и умеет читать/писать их;
- знает `axis` и `alphabet`;
- обеспечивает ревизии/CAS/lease;
- проверяет append-only constraints по метаданным типа;
- не знает плагинов, LLM и `hellen-harness`.

`axis` занимается обработкой объектов (оси, фильтры, сортировки), а не
физической записью.

## Append-only без ledger

`ledger` удалён из целевой модели. Append-only — свойство типа/актора:

- `Turn` неизменяем;
- `agent` может только читать сессию и добавлять turn;
- `agent tool` может редактировать другие архивы в рамках scope, но в
  `archive.type.agent` только добавлять dynamic turn;
- `user` может менять настройки/название/model profile, но не
  перезаписывать старые turn-ы;
- проверка — в archive engine/storage/типе, не в коде агента.

История turn-ов — сами turn-ы; история изменяемых объектов — ревизии.
Глобального replay/audit-журнала нет; если нужен аудит, он хранится как
ревизии объекта.

## Где runtime

- `hellen-axis` — обработка объектов.
- `storage` — физическая запись.
- `agora` — archive engine и команды.
- `runtime` — единый API; read-only задаётся scope.
- `hellen-harness` — runtime-обработчик, работает через typed API
  `archive.type: agent`.
