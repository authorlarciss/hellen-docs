# Audit 2026-12-09

Внутренний агент прототипа, **0 правок**. Только аудит.

> Статус: P1 (1–5), N1 и пункты P2/P3 закрыты в круге 2 — см.
> `STATUS.md`. Ниже — исходный срез на момент аудита.

## Проверки

- `node --check app.js` — OK.
- `dev_server.py` — стартует, `Cache-Control: no-store` работает.
- HTTP `/` и `/app.js` — 200.
- Firefox headless в песочнице не снял скриншот (tmpfs/профиль).
- На `0.0.0.0:8090` висит старый сервер без no-cache; использовать
  `dev_server.py --port 8091` или остановить старый.

## P1

1. `app.js` ставит `message you`, CSS ждёт `.message.user` — у user-сообщений
   нет акцентной границы.
2. `.rail-section` grid, `.chat-list` flex/overflow — список чатов
   вылезает из рейла при ~8+ чатах; футер уезжает.
3. `.toast` оформлен как ошибка, но используется для успехов.
4. `openSetup` не вызывает `renderChatList` — предыдущий чат остаётся
   active в рейле.
5. CSS содержит мёртвые слои `.titlebar`, `.modal*`, `.welcome`,
   `.topbar`, `.app-header`; `.app`/`.rail`/`.chat-head` объявлены
   по несколько раз.

## P2

- `#branch-btn` не обновляется после клика по ветке в сообщении.
- `#context-pill` показывает `0k`; рядом селект «Контекст» — два смысла.
- `toggleSelection` каждый раз скроллит ленту вниз.
- Слайдер сжатия не влияет на память; «1 сообщения».
- `sendMessage` при `state.typing` молча игнорирует ввод.
- `pickDirectory` кладёт только `handle.name`, а не путь.
- `state.typing` может дорисовать ответ в другой чат.

## P3

- empty-state недостижим;
- архивные карточки без keyboard/role;
- `.archive-body:has` — нужен современный WebView;
- setup input без `width:100%/min-width:0`;
- моки `role-assistant` vs `assistant`;
- `<900px` рейл скрыт целиком.

## Следующий минимум

P1 + `renderChatList` в `openSetup` + чистка мёртвого CSS + синк
`#branch-btn` + читаемый `#context-pill`. Только `app.js`/`styles.css`,
без backend/модала/фейкового titlebar.
