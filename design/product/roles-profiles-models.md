# Role / Profile / Model

См. также `agents.md`.

## Почему разделяем

Старый `RoleSpec` смешивал model, tools, persona, budgets. В Hellen:

- **Model** — backend (provider/model/params/credential), не в prompt;
- **Profile** — техническая видимость сессии (tools/context/architecture);
- **Role** — LAR + личность/поведение.

## Поток

```text
user → runtime → role + profile + model binding
                         ↓
                 hellen-harness
                         ↓
              archive.type: agent
```

- model profile меняется пользователем; model binding не попадает в
  сообщения;
- profile строится из role/session/tool capabilities/model context window;
- role меняется только осознанно (UI/approval), версионируется.

## LAR

- LAR protocol/base prompt — foundation role;
- LAR settings хранятся в role object;
- LAR commands — session operations;
- role может запрещать/разрешать команды;
- UI редактирует role, не скрытые model params.

## Что видит агент

- role self-definition;
- profile: tools, capabilities, context limit, architecture, workspace scope;
- не видит: provider/model names, API keys, raw model params, credential_ref.
