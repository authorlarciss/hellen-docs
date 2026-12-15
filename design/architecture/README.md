# Архитектурная карта Hellen

Интерактивная карта итоговой 4-кластерной архитектуры. Данные — в
`map.json`; канонический текст — `../ARCHITECTURE.md`.

## Запуск

```bash
cd design/architecture
python dev_server.py --port 8093
# http://127.0.0.1:8093/
```

No-cache: правишь `map.json` → F5 → видишь.

## Что на карте

18 узлов, 22 связи.

- **Клиенты/runtime:** runtime, desk/desk-ui, tg-bot/tg-ui, mobile.
- **Ядро:** alphabet, axis, storage, agora (archive engine), hellen-harness.
- **Плагины:** archive.type: agent/notes/skills, hellen.model, hellen.tool.
- **Внешнее:** workspace.
- **Tooling:** hellen-omicron (шаблон этики/структуры кода; не runtime).

## Ключевые решения

- runtime — composition root и единый API; узлы storage читает через agora;
- agora — archive engine, не legacy read-only шлюз;
- ledger и bridge в целевой модели отсутствуют;
- `archive.type: agent` — плагин Agora; `hellen-harness` зависит от него,
  тип не импортирует агент;
- append-only обеспечивается archive.type/storage/actor;
- `ModelProfile` хранится в archive.type: agent; секреты — в keychain;
- runtime запускает клиент только в native bundle;
- один runtime/storage на устройство.

## Редактирование

`map.json`: `groups`, `nodes` (`id`, `label`, `group`, `x`, `y`, `status`,
`summary`), `edges` (`id`, `from`, `to`, `kind`, `label`, `description`).

Кнопка **подписи** включает/выключает подписи связей; **Скопировать layout
JSON** — координаты после drag.
