# Агенты: роль, профиль, модель и оркестрация

Статус: зафиксировано (2026-12-15).

## Три разные сущности

### Role — самоопределение агента

```text
AgentRole
  id
  lar: LarSettings        # LAR как фундамент
  persona / instructions  # личность, стиль, задачи
  allowed_commands?       # какие LAR-команды разрешены
  version
```

- LAR — фундамент роли.
- Настройки личности — поверх LAR.
- Role не содержит model/provider/API-ключ.
- Role хранится в archive.type: agent и редактируется через UI.
- LAR-параметры могут быть параметрами роли; сессионные команды остаются
  операционными (см. ниже).

### Profile — технические характеристики сессии, видимые агенту

```text
SessionProfile
  tools: [ToolDescriptor]   # наличие/описание инструментов
  capabilities
  context_limit?            # из model profile, но без provider/model
  architecture             # техническая архитектура/проект
  workspace_scope?
```

- Profile видит агент.
- Profile не содержит provider/model/credentials.
- Context limit может быть виден как абстрактный бюджет.

### Model — сменяемый backend, скрытый от контекста

```text
ModelBinding / ModelProfile
  provider
  model
  params
  credential_ref
```

- Model — backend adapter, скрытый от prompt.
- Пользователь настраивает model в UI.
- Агент видит только profile/role; provider/model не просачиваются в
  контекст.
- Смена модели меняет технические capabilities/profile, но не role.

## LAR-параметры

Да, LAR-параметры могут и должны быть **параметрами роли в архиве/UI**:

- role.lar — persisted defaults;
- runtime компилирует role.lar в system/role prompt;
- LAR-команды остаются операционными командами контекста/сессии;
- role задаёт, какие команды разрешены и defaults;
- пользователь может менять role через UI; изменения версионируются;
- временные команды не переписывают role;
- precedence: role defaults < session/user override (если разрешено) <
  temporary command.

## Зачем субагент, если parent может сам

Субагент нужен не для «выполнить те же команды». Его смысл:

- изолировать/сузить контекст (parent выбирает turn-ы, summary, pins/notes,
  а не отдаёт всю сессию);
- дать отдельную роль/задачу (исследователь, ревизор, исполнитель модуля);
- параллелить работу по проектам/модулям;
- получить сжатую выжимку/структурированный результат вместо разрастания
  parent-контекста;
- ограничить tools/бюджет/время и не смешивать ветки;
- выполнить независимую проверку (reviewer).

Если задача — просто несколько команд в том же контексте, субагент не
нужен: parent выполняет их сам.

## Наследование

| Что | Наследует/задаёт |
|---|---|
| model binding | **наследует** от parent (сменяемый backend, скрыт от prompt) |
| user identity / access rights | **наследует**, но только подмножество прав parent; повышать нельзя |
| workspace/project scope | подмножество parent-scope |
| role (LAR/persona/instructions) | parent задаёт |
| profile (tools, capabilities, context_limit, architecture) | parent задаёт подмножество |
| context | parent задаёт выборку: turns/branch/summary/pins/notes/attachments; автоматически весь контекст не передаётся |
| budget/timeout/approval | не выше parent; parent задаёт |
| session | своя сессия и свой lock; parent не смешивается |

Субагент не может расширить права, сменить model backend или читать
parent/чужие сессии. Результат возвращается как tool result /
SummaryArtifact; parent сам решает, что включить в свой контекст.

**Subagent ≠ multi-agent сессия.** `agent.spawn`/`agent.start` создают
отдельную дочернюю сессию с изолированным контекстом и своим lock; это не
участник общей сессии. Multi-agent сессия (несколько участников в одном
timeline, shared/participant owner, видимость, раздельные выжимки и
компакция) — отдельный режим из ADR-0011; контексты subagent-сессий и
multi-agent участников не сливаются автоматически.

## Долгоживущий агент

Долгоживущий агент — отдельный tool для взаимодействия с runtime:

```text
agent.start -> handle (agent_id/session_id)
agent.send(handle, task/message)
agent.status(handle)
agent.wait(handle, timeout)
agent.stop(handle)
```

- только своя сессия; runtime проверяет session_id и не даёт читать/
  изменять parent или чужие сессии;
- живёт до завершения задачи или прерывания; состояние/checkpoint в
  archive.type: agent;
- runtime держит session lease/lock; parent не блокирует свой turn на
  всё время работы long-lived;
- **DSH-мост сейчас** ограничивает turn ~15 минутами — это ограничение
  текущего адаптера, не архитектуры Hellen. В целевой модели runtime сам
  управляет циклом сессии, turn/timeout/interrupt и lease; long-lived
  агент живёт до завершения задачи, прерывания или собственной политики
  runtime.
- Пока DSH используется как bridge: `agent.start` возвращает handle
  быстро, `agent.wait` — с bounded timeout, long-lived продолжает жить в
  runtime после конца turn; parent получает результат в inbox/следующем
  turn/notification.
- Если bridge прерывает turn, long-lived сохраняет состояние; после
  отказа от DSH runtime-цикл не зависит от bridge-таймаута.
- parent не может случайно разделить контекст с long-lived: только явные
  message/result.

## Оркестрация через tools

Субагенты, долгоживущие агенты и ревизоры — **не special core**;
это tools/agent roles over archive.type:agent.

### Tool family `hellen.tool` / agent orchestration

```text
agent.spawn          # создать subagent (task-scoped)
agent.start          # создать long-lived agent
agent.send           # отправить сообщение/задачу
agent.wait           # дождаться результата/события
agent.status/list    # состояние/список
agent.stop           # остановить/завершить
review.request       # запросить review у reviewer-агента
```

- subagent — дочерняя сессия/агент с изолированным контекстом; parent/child
  relation; возвращает результат/выжимку;
- long-lived agent — persistent session с mailbox/status; может работать
  между вызовами; lifecycle через tools;
- reviewer — роль/профиль + review tool; read-only/limited scope; возвращает
  структурированные findings;
- lead agent распределяет задачи по проектам/workspace, спавнит субагентов,
  собирает результаты;
- runtime держит session locks и lifecycle; tools вызывают runtime/Agora;
- контекст родителя не смешивается с контекстом ребёнка: результат
  возвращается как tool result/SummaryArtifact;
- проекты/workspace изолированы scopes; cross-project ссылки явные.

## Оптимизация реальности

- несколько агентов/субагентов на разные проекты;
- lead управляет ими через tools;
- один runtime/storage; отдельные session locks;
- результаты собираются как summary/артефакты, не как общий prompt.

## Глубина субагентов: где настраивается

Три уровня, effective = минимум:

```text
runtime policy:   max_agent_depth        # абсолютный предел процесса/деплоя
profile/session:  max_depth              # технический лимит профиля/сессии
parent depth:     remaining = max_depth - current_depth - 1
effective_child = min(runtime_policy, parent remaining, child profile.max_depth)
```

- **Runtime policy** — жёсткий предел, который нельзя обойти ролью/профилем;
  задаётся конфигом runtime/администратором. DSH-мост с `maximum 1` — временное
  ограничение адаптера, не архитектура Hellen.
- **Profile** — видимый агенту технический лимит `max_depth`; родитель задаёт
  профиль ребёнка как подмножество (не выше своего remaining).
- **Session settings** — повышение глубины требует approval, понижение сразу;
  изменение действует на будущие ходы.
- **Role** — не владелец технического лимита; текущий legacy `RoleSpec.max_depth`
  должен переехать в `SessionProfile`/`Profile` при split. Роль может задавать
  только defaults/persona/LAR-команды.

Итог: глубину настраивает **профиль + runtime policy + session approval**, а не
модель и не персональная роль.

## Tools: подключение, видимость и исполнение

Три независимых слоя:

1. **Plugin/adapter layer (runtime environment)**
   - установленные `hellen.tool` plugins и их manifest;
   - endpoint/backend/credentials/roots (например Forge URL/key, workspace root);
   - credentials и adapter-конфиг НИКОГДА не попадают в profile/prompt.
2. **Profile (видимость)**
   - `tools`: какие tool descriptors/имена доступны агенту;
   - capabilities/context_limit/workspace_scope/architecture;
   - parent задаёт child profile как subset; ребёнок не расширяет права.
3. **Role / policy / session (права и поведение)**
   - Role: LAR/persona/allowed commands и поведенческие ограничения;
   - Runtime policy и ToolDispatcher: scopes, risk, approval, audit;
   - Session: добавить tool/root — только approval, убрать — сразу.

Поток вызова:

```text
profile.tools + role/policy
  → ChatRequest.tools (schemas, без секретов)
  → model tool_call
  → ToolDispatcher (scopes/policy/approval/audit)
  → plugin handler/adapter
  → ToolResult/ArtifactRef/Step
```

Пример:

```text
Runtime: max_agent_depth=3; image backend URL/key в env
Profile: tools=[workspace.read, workspace.write, image.edit], max_depth=2
Role: persona/LAR; allowed_commands; без model/API-ключей
Model: hidden provider/model/credential_ref
```

То есть инструменты **подключаются отдельно** (plugin/adapter config), а
**видимость** задаётся профилем; роль и policy определяют допустимость,
approval и пределы.

## ToolCall.description и ToolStep.description

Не объединять:

- `ToolCall.description: str | None` — сырое намерение агента на конкретном
  вызове (вход модели); может быть пустым; недоверенное значение.
- `ToolStep.description: str | None` — нормализованная подпись сохранённого
  шага для UI/истории/архива; может быть взята из вызова, сгенерирована,
  заменена fallback или `без описания`.
- `ToolStep.description_source`: `agent | generator | tool | none`.

Политика:

- по умолчанию `description` optional; fallback `без описания`;
- `description_required` — per-tool/per-adapter (например, shell);
- генератор описаний — opt-in, выбирается отдельная модель из `hellen.model`,
  только при отсутствии agent description; предупреждение о токенах/API;
- генератор не ломает tool call при ошибке/таймауте, args редактируются;
- DSH-требование 100% description — специфика адаптера, не core Hellen.
