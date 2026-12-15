# DSH session: наблюдения

Это **наблюдение по логам**, не спецификация DSH. Нужно для сравнения с
Hellen, не для копирования формата один-в-один.

## Реальность, не цель

Это наблюдение текущего DSH-моста; 750k→160k — реальность DSH,
не целевая архитектура Hellen. См. `design/product/dsh-reality.md`.

## Формат

`~/.dsh/sessions/<project>/<session-id>/session.v4.jsonl.zstd`

- JSONL, сжатие zstd;
- каждая строка — событие с `type`, `seq`, `time`, `data`;
- метаданные сессии — первая строка `type=session`;
- `version=4`.

Примеры типов событий из маленькой сессии (один turn):

```text
session
model/selection
agent/inbox/spliced
turn/start
step/start
system/message
user/message
request/header
request/context
session/title
session-log-deepseek/delivery-accepted
assistant/message
step/end
turn/end
session/end-seed
```

## Токены и контекст

В `assistant/message`:

```json
"usage": {
  "inputTokens": 195,
  "outputTokens": 429,
  "cacheReadTokens": 2176,
  "cacheWriteTokens": 0,
  "totalTokens": 2800
}
```

- `usage` приходит **от API/сервера**;
- `request/context` содержит `contextWindow` (в примере 1 048 576);
- `request/header.config.maxTokens` — лимит output;
- `session-log-deepseek/delivery-accepted` — провайдер-специфичный ack;
- в логе не видно локального pre-count; он может быть в harness, но по
  логу это не доказано.

## Auto-compaction

Пользователь подтверждает: у DSH **работает авто-сжатие**.

Известно:

- точный порог пока неизвестен;
- текущая сессия была примерно на **66% заполнения**;
- отдельное наблюдение: DSH сжал контекст примерно с **750k до 160k**
  (≈75% сокращения); точный порог/алгоритм неизвестен;
- формат/порог нужно уточнить отдельно.

В Hellen сейчас принята **ручная компакция**: система только
предупреждает на `b1/b2`, отправку блокирует на `b2`, но сама не сжимает.
DSH — пример, где auto есть; это не отменяет наше решение, но повод
сравнить поведение позже.

## Отличия от Hellen

- DSH: линейная сессия, авто-сжатие (порог TBD).
- Hellen: ветки, ручная компакция, `70:15:15`, sealed prefix.
- DSH: `inbox/spliced`, delivery ack, stream chunks.
- Hellen: line/tip, SummaryArtifact, CompactionCheckpoint.

## TODO

- Найти точный порог auto-compaction DSH.
- Посмотреть, как DSH считает pre-count.
- Сравнить поведение при 66% и при превышении порога.
