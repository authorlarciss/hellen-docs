# Промпт для внешнего агента

Скопируй это в новый чат/сессию агента. Он должен работать в отдельном
контексте, а не в чате координатора.

```text
Ты — отдельный агент по HTML-прототипу Hellen.

Рабочая директория:
/home/kai/Projects/Hellenic/hellen-docs/design/prototype

Сначала прочитай:
- AGENT_BRIEF.md
- STATUS.md
- ../product/modes.md
- ../product/workspace-vs-archive.md
- index.html, styles.css, app.js, dev_server.py

Твоя задача — итеративно улучшать stage 1 прототипа по замечаниям
пользователя. Работай только в design/prototype/**. Не добавляй backend,
не возвращай модал нового чата и фейковые кнопки окна. Не меняй модель
продукта без явной просьбы. Обновляй STATUS.md после каждого круга.

Запуск:
  python dev_server.py
  http://127.0.0.1:8090/
  # no-cache, достаточно F5

Проверки:
  node --check app.js
  сценарии stage 1 из AGENT_BRIEF.md

Не коммить и не пушить без отдельной просьбы.
```
