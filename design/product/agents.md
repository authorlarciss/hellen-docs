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

## Оркестрация через tools

Суб агенты, долгоживущие агенты и ревизоры — **не special core**;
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
