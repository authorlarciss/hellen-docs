# Model provider как отдельный плагин

`hellen-agent` не должен знать, как именно устроен DeepSeek/OpenAI/локальная
модель. Всё, что зависит от провайдера, выносится в отдельный контракт
`hellen.model`.

## Границы

```text
runtime
  → agent.runtime
      → archive.type: agent (sessions/exchanges/pins/context)
      → model               (LLM provider)
          → HTTP / local / test
```

- `agent.runtime` — цикл, роли, tools, контекст, компакция, approvals.
- `archive.type: agent` + archive engine — durable сессии/турны/пины/выжимки/settings.
- `model` — вызов LLM, streaming, tools, usage, tokenizer, context metadata.
- `http`-провайдер — только одна реализация `model`; `command`/echo —
  тестовые реализации.
- `hellen.provider` (legacy Agora) — про архивные provider/storage, не про LLM;
  не смешивать entry groups.

## Контракт `hellen.model`

Манифест/возможности:

- `id`, `requires_contract`;
- `context_window`;
- `max_output`;
- `supports_stream`, `supports_tools`;
- `supports_usage`;
- `tokenizer` (точный или `None`);
- provider-specific options (`safety_check`, `reasoningEffort`, cache).

Методы:

```text
complete(request) -> ModelResponse
stream(request) -> AsyncIterator[ModelChunk]
count_tokens(prompt) -> int | None
```

`ModelResponse`:

- content blocks;
- tool calls;
- `usage` (`input`, `output`, `cache_read`, `cache_write`, `total`);
- `finish_reason`;
- raw provider metadata (только в adapter).

`ModelRequest`:

- system/developer/user/assistant messages;
- tools schema;
- max_output;
- sampling/options;
- provider-specific options.

## Tokenizer и usage

- Серверный `usage` приходит **после** ответа; он нужен для аудита,
  cache, фактической стоимости.
- Для pre-send проверки `context + prompt <= b2` нужен локальный
  `count_tokens`; его даёт provider plugin.
- Если точного tokenizer нет — консервативная оценка + запас; после ответа
  сверить с серверным `usage`.
- `context_window`/`max_output` берутся из provider metadata, а не
  хардкодятся в runtime.
- `safety_check`, `reasoningEffort`, cache и прочие поля — provider options,
  не core-поля.

## Плагины и версии

- Entry group: `hellen.model`.
- `requires_contract` обязателен; несовместимый провайдер отклоняется.
- Продукт пинит first-party провайдера; сторонние — только явная установка.
- `hellen.model` не должен импортировать `hellen-agent`/`hellen-runtime`.

## Почему отдельный плагин

- новый провайдер не требует правок agent/store;
- tokenizer/context metadata живут рядом с моделью;
- можно тестировать echo/command без HTTP;
- проще добавить DeepSeek `safety_check`, local model, OpenAI tools;
- контракт версионируется отдельно от agent.
