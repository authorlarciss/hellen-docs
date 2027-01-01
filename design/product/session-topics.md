# Session topics and pinning

Статус: зафиксированное продуктовое решение (alpha/beta).
Дата: 2027-01-06.

## 1. Решение

Темы сессий — **объекты внутри session archive**, а не архивы и не
обязательно файловые проекты/директории.

- один session archive (`legacy` по умолчанию) содержит N сессий;
- `SessionTopic` — объект `hellen.session.topic` в том же архиве;
- сессия ссылается на тему optional-осью `topic` (или `session_topic`);
- сессия без темы показывается в виртуальной теме **Unsorted**;
- тема может быть pinned в общем списке тем;
- сессия может быть pinned внутри своей темы (включая Unsorted как
  виртуальную тему);
- сессии можно переносить между темами, создавать/переименовывать/
  удалять/архивировать темы;
- тема не привязана к `cwd`/workspace и не требует `project`; чат-агент
  может существовать без workspace.

Важно: тема — organizational object, а не ACL/container boundary.
Несколько session-архивов нужны только для isolation (ACL/tenant/backup/
schema), не для тем.

## 2. Модель

### SessionTopic (`hellen.session.topic`)

- `id` (topic_id);
- `title` (обязательный, editable);
- `description` optional;
- `icon`/`color` optional UI metadata;
- `pinned: bool` — тема закреплена в общем списке;
- `pin_order: int`/`pinned_at` — детерминированный порядок pinned-тем;
- `order: int` optional — ручной порядок тем;
- `created_at`, `updated_at`;
- `archived: bool` optional (скрыта из основного списка, сессии сохраняются);
- `owner`/visibility — если понадобится multi-user; для alpha обычно shared.

### Session additions

- `topic: TopicId | None` — optional reference внутри того же archive;
- `pinned: bool` — pinned внутри текущей темы;
- `pin_order`/`pinned_at` — порядок pinned-сессий;
- `updated_at`/`last_activity_at` — сортировка;
- `cwd` должен стать optional (`str | None`) или получить явный
  no-workspace режим: текущая модель требует non-empty cwd, это нужно
  исправить для чат-сессий без файлового workspace;
- `project` остаётся отдельной optional-осью/ProjectRef и не заменяет тему.

### Специальная тема Unsorted

- виртуальная, не хранится как объект (или хранится как системная тема с
  фиксированным id, но не редактируется);
- содержит все сессии с `topic=None`;
- показывается в списке тем (если есть сессии или всегда — UI-решение);
- сессию из Unsorted можно перенести в тему;
- сортировка/пин внутри Unsorted работают как в обычной теме;
- удаление темы переводит её сессии в Unsorted (не удаляет сессии).

## 3. Pinning semantics

- **Тема pinned** → показывается вверху общего списка тем; порядок —
  `pin_order`/`pinned_at`, затем ручной `order`, затем `updated_at`.
- **Сессия pinned** → показывается вверху внутри своей темы; порядок —
  `pin_order`/`pinned_at`, затем `last_activity_at`.
- Перемещение сессии в другую тему:
  - `topic` меняется;
  - `pinned` сохраняется (сессия остаётся pinned уже в новой теме) — можно
    явно снять пин;
  - либо UI может предложить снять пин при переносе; зафиксировать
    поведение в API/UX (рекомендация: сохранять флаг).
- Удаление/архивирование темы:
  - сессии получают `topic=None` → Unsorted;
  - pinned-сессии сохраняют `pinned` в Unsorted;
  - тема tombstone/archived, не удаляет сессии.
- Pinning — view-state; для single-user alpha можно хранить на объектах.
  Для multi-user/participants позже вынести pin/prefs в per-user
  `SessionViewPref`/`TopicPin`, чтобы pin одного пользователя не менял
  список другого.

## 4. API / storage

- session archive schema (hellen.session manifest) добавляет kind
  `hellen.session.topic` и optional axis `session_topic`;
- endpoints (или generic archive entity API):
  - `GET/POST /api/v1/session-topics`;
  - `PATCH/DELETE /api/v1/session-topics/{id}`;
  - `POST /api/v1/session-topics/{id}/pin` / `unpin` (или PATCH pinned);
  - `POST /api/v1/sessions/{id}/topic` body `{topic_id|null}`;
  - `POST /api/v1/sessions/{id}/pin` / `unpin`;
  - `GET /api/v1/sessions?topic=<id|unsorted>&pinned=true`.
- list sessions:
  - without filter — grouped by topic/unsorted для UI;
  - sort: pinned first, then last activity/created;
  - topic filter: `topic_id`, `unsorted` special.
- topic delete: `set_null` semantics for session refs; topic tombstone;
  sessions remain.
- topic reference:
  - `archive_scope=same`; optional; `on_delete=set_null` (или explicit
    command, если archive engine не поддерживает set_null);
  - soft/hard: hard на live? удаление темы не должно блокироваться; лучше
    soft/optional + set_null on delete.
- existing sessions:
  - миграция не требуется: отсутствие `session_topic` = Unsorted;
  - schema additive; старые session objects читаются.

## 5. UI

Left rail / session list:

```text
Topics
  📌 Project Alpha                  [pinned topic]
     📌 Session: architecture review [pinned session]
        Session: bug triage
  📌 Book: Dune                     [pinned topic]
  Notes / research
  Unsorted
     Session: quick question
     Session: no-workspace chat
+ New topic
```

- topics list: pinned first; collapse/expand; drag-and-drop session to topic;
- session row: pin icon, title, last activity, role/cwd badge (cwd optional);
- topic row: pin icon, count, menu rename/archive/delete/color/icon;
- create session: optional topic selector; default Unsorted;
- create topic inline; no workspace/directory required;
- search across sessions and topics; filter by topic;
- empty states: no topics → Unsorted + "New topic";
- topic delete dialog: "Sessions will move to Unsorted".
- pins are per-user view state eventually; alpha shared local.

## 6. Почему не архив на тему/книгу

- `archive_id` — identity/ACL/backup/lifecycle boundary;
- темы — organizational grouping, меняются часто, не должны менять
  `ObjectRef` и ломать ссылки;
- книги/авторы/локации — оси/объекты внутри archive, не архивы;
- один session archive с N сессиями и M темами проще для поиска, ACL и
  backup.

## 7. Alpha vs later

Alpha:
- SessionTopic kind + optional topic ref + pinned flags;
- list/create/rename/delete topic, move session, pin topic/session, Unsorted;
- optional `cwd=None`/no-workspace session;
- UI rail with topics and Unsorted.

Later:
- per-user pin/view prefs;
- drag-drop ordering/colors/icons;
- topic ACL/shared topics;
- smart topics (saved query/filter, e.g. "all sessions with tag X");
- cross-archive topics not needed.
