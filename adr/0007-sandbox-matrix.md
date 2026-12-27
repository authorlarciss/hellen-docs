# ADR-0007: Sandbox: матрица платформ, fail-closed и обязательный shell-контур

**Статус:** принято
**Дата:** 2026-12-26
**Связано:** ADR-0005 (tool contract), ADR-0008 (web — отдельная политика),
ADR-0009 (approvals/escalation), `design/product/tool-research.md` (3.5, 4.3,
4.5, 7)

## Контекст

В Hellen пока нет `shell.exec` и sandbox-исполнителя: есть только path
confinement у `workspace.*` (`builtin_tools.py:237+`). Исследование
зафиксировало, что shell без sandbox — RCE с правами пользователя, а
копировать DSH-политику approval как единственный барьер нельзя: approval
нужен для выхода за пределы sandbox, а не вместо него. Открытый вопрос 4
исследования (имена режимов) и поведение на платформах без Linux-механизмов
должны быть решены до появления shell.

## Решение

### 1. Режимы и значения по умолчанию

Используются DSH-совместимые имена (совместимость с permission-presets UI):

| Режим | Файловая система | Сеть | Когда |
|---|---|---|---|
| `read-only` | только чтение разрешённых roots; запись только в эфемерный temp | запрещена | untrusted plugins, read-only сессии/профили |
| `workspace-write` | чтение разрешённых roots; запись только в workspace roots + эфемерный temp | запрещена по умолчанию (opt-in только отдельной политикой) | **default** для `shell.exec`, если sandbox доступен |
| `danger-full-access` | без sandbox-ограничения | по политике хоста | только явный per-call approval + justification; никогда не default и не автоматический fallback |

- `danger-full-access` не выбирается «по недоступности sandbox»: при
  недоступном sandbox shell не исполняется (см. п. 3), пока пользователь
  явно не одобрит полный доступ на конкретный вызов.
- `workspace.*` tools всегда сохраняют собственный path confinement
  (канонический `realpath` + проверка root), независимо от shell-sandbox.

### 2. Матрица platform/kernel → sandbox → default

| Платформа / ядро | Механизм sandbox | Уровень | Default |
|---|---|---|---|
| Linux: Landlock включён + bubblewrap + seccomp | `bwrap` (user/mount/pid/net namespaces, bind mounts) + Landlock (FS; сеть по портам при ABI ≥ 4) + seccomp + `no_new_privs` | enforced (полный) | `workspace-write` |
| Linux: Landlock отсутствует/выключен в ядре, есть `bwrap` + seccomp | `bwrap` + seccomp (FS через mount ns/bind mounts, сеть через `--unshare-net`) | restricted (без Landlock defense-in-depth) | `workspace-write` (degraded, пишется в audit) |
| Linux: нет `bwrap`, есть Landlock + seccomp | Landlock + seccomp (in-process confinement; mount namespace недоступен) | restricted | `workspace-write` только при сетевом запрете (Landlock ABI ≥ 4); иначе fail-closed для сети / `read-only` |
| Linux: нет ни `bwrap`, ни Landlock | — | unavailable | fail-closed `sandbox_unavailable`; только явно одобренный `danger-full-access` при разрешении политики |
| macOS | `sandbox-exec`/Seatbelt-профиль (workspace-write + network deny), помечается restricted (механизм deprecated) | restricted / unavailable | restricted при доступном профиле; иначе fail-closed `sandbox_unavailable` |
| Windows | AppContainer + Job Object + restricted token (планируемый provider, P1/P2) | unavailable сейчас, планируется restricted | fail-closed `sandbox_unavailable` до реализации provider |
| Прочие ОС | — | unavailable | fail-closed `sandbox_unavailable` |

Отсутствие seccomp при наличии `bwrap`/Landlock не делает sandbox
«полным»: режим помечается `restricted` с флагом деградации в audit;
политика runtime может запретить такой запуск. Отсутствие любого механизма
confinement — всегда `unavailable`, а не тихая работа без sandbox.

### 3. Fail-closed

- Перед spawn выполняется проверка доступности выбранного механизма
  (наличие бинарника, поддержка ядром/LSM, успешная инициализация).
- Любая ошибка инициализации/неприменимости sandbox → отказ
  `ToolResult(ok=false, status="ok", error_code="sandbox_unavailable")`,
  handler не запускается; process не стартует.
- Во время исполнения отказ sandbox (запрет FS/сети/syscall) — это
  наблюдаемый результат с маркером `[sandbox: ... denied]` и
  `sandbox_denied=true` в output, а не «тихий» успех и не падение turn.
- Runtime никогда не откатывается молча на unsandboxed исполнение.
- `read-only`/`workspace-write` не могут быть «повышены» без approval;
  escalation — только после реального отказа и по правилам ADR-0009
  (лимит попыток, `justification`).

### 4. Обязательный shell-контур

Для `shell.exec` (и любого shell-подобного tool) обязательны независимо от
режима, кроме явно одобренного `danger-full-access`:

- **Env scrub:** дочерний процесс получает минимальный allowlist окружения
  (`PATH`, `LANG`/`LC_ALL`, `TERM` для PTY, `HOME`/`TMPDIR`/`XDG_*` —
  указывают на эфемерный sandbox-каталог). Наследование окружения хоста
  запрещено: вычищаются все ключи/токены/секреты, `SSH_AUTH_SOCK`, cloud
  credentials, proxy-переменные (если сеть не разрешена явно), функции и
  rc-файлы shell; запуск свежего shell (`bash --noprofile --norc -c ...`).
- **Workdir:** относительный `workdir` резолвится от session cwd,
  канонизируется (`realpath`) и должен быть внутри разрешённого root;
  symlink-выход за root → отказ. `cd` внутри команды не меняет cwd сессии.
- **Confinement:** запись только в разрешённые roots и эфемерный temp;
  системные каталоги read-only; домашний каталог пользователя недоступен;
  сеть запрещена по умолчанию; отдельные pid/net namespaces при наличии;
  `no_new_privs`, сброс capabilities, запрет запуска от root;
  rlimits (CPU, память, число процессов/файлов); kill всей process group
  при отмене/таймауте; ограничение вывода + spill.
- **Approval/escalation:** sandbox — первый барьер; approval нужен для
  выхода за его пределы, а не для обычного запуска в `workspace-write`.

### 5. Audit и диагностика

В audit пишутся: запрошенный и фактический режим, реализация sandbox и
версия/уровень (например, Landlock ABI, bwrap/seccomp), флаги деградации,
`workdir`, факт отказа (`sandbox_denied`), exit code/signal. Секреты env и
команд в audit не попадают (редакция по ADR-0005).

## Последствия

- (+) На Linux shell получает реальный FS/network/syscall-барьер; на
  платформах без него поведение предсказуемо fail-closed, а не «как
  повезёт».
- (+) Имена режимов совпадают с permission-presets, UI и DSH-подобными
  настройками.
- (−) Появляется матрица тестов по ядрам/платформам и явная деградация
  (restricted) с аудитом.
- (−) macOS/Windows в MVP не дают полноценного `workspace-write`; shell
  там ограничен/недоступен до платформенных provider'ов.

## Текущее состояние / что осталось (2026-12-26)

Реализовано:

- `shell.exec` поверх fail-closed `SandboxBackend`/`BwrapSandbox`:
  probe до запуска, `sandbox_unavailable` без запуска процесса, env scrub
  (`minimal_sandbox_env`), workdir/cwd confinement, process-group kill,
  timeout → `unknown/timeout`, ненулевой exit как данные (`5d1fc9e`);
- bwrap hardening: tmpfs `/home`/`/root`, re-bind workspace, `--cap-drop
  ALL`, `--unshare-user`/`--disable-userns` с fallback и warnings,
  help/probe-проверка (`650ab90`);
- background shell jobs `shell.job_start/status/output/kill/list` с
  owner/session isolation, bounded output/TTL, process-group kill
  (`f9aa82d`), runtime wiring (`1273ea9`), HTTP API (`73cf4b1`) и UI-панель
  (`hellen-ui a660f4a`).

Осталось реально:

- **нет Landlock и seccomp**, нет rlimits (CPU/память/процессы/файлы);
  bwrap даёт mount/pid/ipc/uts/net namespaces, но host root доступен
  read-only bind; полноценный `workspace-write`/`read-only` по матрице не
  гарантирован;
- hardening fallback без `--disable-userns`/`--cap-drop` возможен с
  warning, а не hard fail;
- **режимы `read-only`/`workspace-write`/`danger-full-access` не
  реализованы** как API/политика: runtime конфиг только `off|bwrap`,
  escalation/sandbox-mode API отсутствует;
- macOS/Windows: `unavailable` (macOS `sandbox-exec`/Seatbelt и Windows
  AppContainer provider не реализованы);
- нет PTY/stdin; background jobs in-memory (теряются при reopen/restart);
  probe выполняется на вызов без кэша; нет полной матрицы тестов по
  ядрам/платформам; job output/HTTP API раскрывает command/cwd, owner
  filter не per-principal.

## Альтернативы

- **Свои имена режимов (`workspace_ro`/`workspace_rw`/`full`).** Отклонено:
  дублирование и рассинхрон с permission-presets UI/DSH.
- **Запускать unsandboxed, если sandbox недоступен.** Отклонено: скрытое
  повышение прав; нарушает fail-closed.
- **Только approval без sandbox.** Отклонено: approval fatigue и
  человеческая ошибка; sandbox обязан быть первым барьером.
- **Linux-only shell без явной деградации на macOS/Windows.** Отклонено:
  нужна явная матрица restricted/unavailable, чтобы не обещать ложную
  изоляцию.

## Проверка

- `design/product/tool-research.md`: 3.5, 4.3, 4.5, 7 (открытый вопрос 4 —
  закрыт; статус — раздел 6).
- `hellen-harness`: `beta/public/sandbox.py` (`BwrapSandbox`,
  `minimal_sandbox_env`), `beta/public/builtin_tools.py` (`ShellExecTool`,
  workspace confinement), `beta/public/shell_jobs.py` (`JobManager`).
- `hellen-runtime`: shell sandbox config/jobs API
  (`hellen_runtime/runtime.py`, `shell_jobs.py`).
- Коммиты: `hellen-harness 5d1fc9e`, `650ab90`, `f9aa82d`; `hellen-runtime
  8affd64`, `1273ea9`, `73cf4b1`; `hellen-ui a660f4a`.
- Покрыто тестами: fail-closed probe, env scrub, workdir escape, timeout/kill,
  bwrap smoke, job isolation; не покрыты Landlock/seccomp/rlimits, macOS/
  Windows, PTY, sandbox modes/escalation.
