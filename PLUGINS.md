# Плагины: инструменты, провайдеры, клиенты

## Главное различие

- **Модули ядра** (`alphabet`, `axis`, `archive engine`, `ledger`, `bridge`,
  `runtime`) — не плагины. Продукт собирается из их точных версий.
- `agent runtime` — обработчик продукта; `ui`/`desk` — клиенты.
- `agora` — legacy-пакет, не core/runtime.
- **Плагины** — расширения в заранее определённых точках.
- **Клиенты** — отдельные приложения/процессы, не плагины ядра.

Совместимость ключевых модулей важнее их заменяемости. Плагины не должны
подменять ledger/axis/agent; они добавляют инструменты, провайдеров,
источники, панели.

## Могут ли инструменты быть плагинами?

Да. Более того, **так и надо**. Встроенные инструменты должны реализовывать
тот же контракт, что и внешние, иначе появятся два разных мира.

### Tool plugin

Entry group: `hellen.tool`.

Манифест — данные:

```python
ToolManifest(
    name="git",
    description="Git operations in the session worktree",
    requires_contract=">=1,<2",
    tools=(ToolSpec(...),),
)
```

`ToolSpec`:

- `name`, `description`;
- `input_schema` — JSON Schema;
- `risk`: `read` / `write` / `execute` / `network`;
- `requires_approval`;
- `timeout_s`, `idempotent`;
- `scopes` (fs/network/process).

`ITool.call(arguments, context) -> ToolResult`; `context` содержит сессию,
cwd, окружение, отмену. Инструмент **не пишет** в ledger/model напрямую:
результат возвращается агенту, агент пишет `tool_call`-запись и применяет
политику.

### MCP

MCP-серверы — предпочтительный внешний источник инструментов. Адаптер
превращает MCP-tools в `ToolSpec`; политика/approval те же. Не нужно
заставлять каждый инструмент быть Python-пакетом.

### Встроенные инструменты

`shell`, `read_file`, `write_file`, `git`, `http` — те же `ITool`, но
поставляются с агентом. Опасные (`execute`/`write`) по умолчанию требуют
approval; `read` может быть разрешён политикой.

### Безопасность

- untrusted tool plugins запускаются в subprocess/контейнере;
- манифест объявляет scopes, агент проверяет политику;
- approval — на конкретный вызов, не «на плагин навсегда»;
- audit: `kind=tool_call` с hash входа/выхода и решением политики;
- `requires_contract` обязателен; несовместимый плагин отклоняется.

## Провайдеры/хранилища/источники

Entry groups: `hellen.storage`, `hellen.source`, `hellen.analyzer`,
`hellen.export`. Это не tools: они поставляют данные/поведение, а не
вызываемые агентом операции. Host-модули (archive engine/runtime) сами
находят их через общий loader; продукт по-прежнему использует first-party
набор. `hellen.provider` — legacy Agora, не runtime.

### Типы архива

`hellen.archive.type` — отдельное семейство: agent, notes, video, photo,
skills. Плагин типа описывает **набор объектов и связей**, например:

- `agent`: Session, Exchange, Step, Pin, Summary, Compaction;
- `skills`: Skill, Bonus, Tree.

Отвечает за schema, templates, связи, import/export, views и metrics.
`hellen-ledger` — generic append-only event journal, не тип архива и не
хранилище сессий. Session/Turn — объекты `archive.type: agent`.

## Клиенты

`hellen-tg`, `hellen-desk`, IDE-плагин — отдельные клиенты. Они говорят
по HTTP/ACP и не импортируют ядро. Клиент — не плагин инструмента.

## Совместимость

- tool ABI версионируется отдельно (`requires_contract`);
- продукт пинит точные версии ядра и проверяет плагины при установке;
- плагин, требующий другой ABI, отклоняется fail-closed;
- «заменить agent/ledger плагином» — не поддерживаемый сценарий.
