# hellen-docs — решения экосистемы

Репозиторий договорённостей: что строим, как, зачем. Продукты живут отдельно,
их документация — в их собственных `lambda/`.

| Файл | Что внутри |
|---|---|
| [`CHARTER.md`](CHARTER.md) | устав: роли, инварианты, порядок работ, дом имён |
| [`AGENTS.md`](AGENTS.md) | правила для агентов — выросли из реальных ошибок |
| [`HANDOFF.md`](HANDOFF.md) | состояние: что сделано, что дальше |
| [`BACKGROUND.md`](BACKGROUND.md) | легаси-инвентарь: что переносим, что отвергнуто, чего нет в уставе |
| [`ROLES.md`](ROLES.md) | роли и политика как данные модели: оси, сессия, границы |
| [`RELEASING.md`](RELEASING.md) | публикация, плагины, клиенты и совместимость |
| [`ECOSYSTEM.toml`](ECOSYSTEM.toml) | машинный срез релизного поезда |
| [`PYPI_SETUP.md`](PYPI_SETUP.md) | что настроить на PyPI/TestPyPI |
| [`PYPI_PENDING.tsv`](PYPI_PENDING.tsv) | 7 строк для pending publishers |
| [`RUNNING.md`](RUNNING.md) | как поднять агент, Агору и UI |
| [`UX.md`](UX.md) | продукт vs пакеты, desktop-first |
| [`PLUGINS.md`](PLUGINS.md) | инструменты/провайдеры/клиенты, tool plugins |
| [`RUNTIME.md`](RUNTIME.md) | продуктовый sidecar: данные, порты, упаковка |
| [`UI.md`](UI.md) | информационная архитектура интерфейса |
| [`design/`](design/README.md) | продуктовая проекция, режимы, сценарии, экраны, потоки |
| [`design/architecture/`](design/architecture/README.md) | интерактивная карта модулей |
| [`design/QUESTIONS_AND_DECISIONS.md`](design/QUESTIONS_AND_DECISIONS.md) | текущие вопросы и решения |
| [`adr/`](adr/) | решения уровня экосистемы |

## Что строим

След работы не исчезает вместе с инструментом: сессии, решения и артефакты
остаются в общей модели, находятся по смыслу и переиспользуются в другом
проекте. Клиент — сменная деталь, память — нет.

## Дом имён

Одно пространство — **`hellen`**. Имя = `hellen-<домен>`, без исключений.

| Где | Как |
|---|---|
| PyPI, репозиторий | `hellen-axis` |
| Пакет внутри домена | `hellen-axis-signatures` |
| Python-импорт | `import hellen_axis` |
| CLI | `hellen new`, `hellen check`, `hellen modules` |
| URI | `hellen://axis/entity/<id>` |
| Entry points | `hellen.storage`, `hellen.provider` |
| Плагин сообщества | `hellen-plugin-<что>` |

## Проекты

| Домен | Роль | Состояние |
|---|---|---|
| **hellen-omicron** | генератор проектов | работает, `b63ee38` |
| **hellen-alphabet** | адрес, провенанс, вид, возможность | работает, `7384365` |
| **hellen-axis** | модель объектов, контракт 9 | работает, `5365d4d` |
| **hellen-ledger** | летопись: лог, lease, турны, пины, role_rev | работает, `43d4ef5` |
| **hellen-agora** | реестр плагинов, API v1, readonly | работает, `2a927c1` |
| **hellen-ui** | S1: архив, чат, approval, SSE, линия/ветки, range summary, авто-сессия | работает, `a9a0c1c` |
| **hellen-agent** | роли/политики, approvals, usage, выжимки/режимы, tip/edit/regenerate, range summaries, responder, auth, SSE | работает, `0dd07eb` |
| **hellen-bridge** | стык летописи и модели | работает, `28c0dab` |
| **hellen-runtime** | sidecar продукта: agent + Agora + UI | MVP-бинарник, `599fd80` |
| **hellen-desk** | Electron-оболочка продукта | AppImage+трей, `58d8bab` |
| **hellen-tg** | клиент | не начат |

Кольца (зависимость между **пакетами**): `0` алфавит → `1` подписи →
`2` логика → `3` реализации → `4` поверхности → `5` сборка.
Внутри пакета модули независимы — это разные оси, см. `CHARTER.md §2a`.

## Порядок работ

1. ~~`hellen-omicron` — генератор~~ — сделано.
2. ~~`hellen-alphabet` — четыре типа и резолвер адресов~~ — сделано.
3. ~~`hellen-axis` (контракт 9)~~ — сделано.
4. ~~`hellen-ledger` (открытый kind, лог, lease, миграции)~~ — сделано.
5. ~~`hellen-bridge` (проекция и read-only провайдер)~~ — сделано.
6. ~~`hellen-agora` (реестр, API v1, readonly)~~ — сделано.
7. ~~`hellen-ui` S1 (архив, Panel, readonly)~~ — сделано.
8. ~~`hellen-agent` (роли, политики, lease, echo-чат, HTTP)~~ — сделано.
9. ~~`hellen-ui` создание сессии, approval и токен через runtime~~ — сделано; SSE и usage есть, дальше редактор ролей, ACP и полный контекст.
10. **Продукт:** `hellen-runtime` + `hellen-desk` — каркас; дальше установщик,
    bundle sidecar, keychain и автообновление.

Подробно — `CHARTER.md §5`, текущее состояние — `HANDOFF.md`.
