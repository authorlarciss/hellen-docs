# PyPI: что настроить

Это чек-лист для первого релиза. Пока ни один пакет не опубликован;
workflow лежит в каждом репозитории как `.github/workflows/release.yml`.

## Пакеты

| PyPI | GitHub repo | Import | Workflow |
|---|---|---|---|
| `hellen-alphabet` | `hellen-alphabet` | `hellen_alphabet` | `release.yml` |
| `hellen-axis` | `hellen-axis` | `hellen_axis` | `release.yml` |
| `hellen-ledger` | retired | — | — |
| `hellen-bridge` | retired | — | — |
| `hellen-agora` | `hellen-agora` | `hellen_agora` | `release.yml` |
| `hellen-harness` | `hellen-harness` | `hellen_harness` | `release.yml` |
| `hellen-storage` | `hellen-storage` | `hellen_storage` | `release.yml` (позже) |
| `hellen-ui` | `hellen-ui` | `hellen_ui` | `release.yml` |
| `hellen-omicron` | `hellen-omicron` | `hellen_omicron` | `release.yml` |

`hellen-docs` и клиенты (`hellen-tg`, `hellen-desk`) — отдельно; UI-бандл
можно публиковать GitHub Release, не PyPI.

## Сколько форм нужно

Все pending publishers отработали: 8 пакетов опубликованы на PyPI.
Дополнительные формы не нужны.

TestPyPI — опционален и нужен только для `-rc` тегов; без него stable-тег
идёт сразу на PyPI. Готовый список — `PYPI_PENDING.tsv`.

## Один раз на PyPI (и опционально TestPyPI)

1. Создать аккаунт PyPI и, если нужен rc-прогон, TestPyPI; включить 2FA.
2. GitHub-репозитории должны существовать; workflow — в `main`.
3. На **PyPI**: Account → Publishing → Add a pending publisher.
4. На **TestPyPI** — только если планируешь `-rc` теги.
5. Для каждого пакета заполнить одинаково:

| Поле | Значение |
|---|---|
| PyPI Project Name | `hellen-*` |
| Owner | GitHub owner |
| Repository | `hellen-*` |
| Workflow name | `release.yml` |
| Environment | `pypi` (TestPyPI — `testpypi`, только для rc) |

6. В GitHub: Settings → Environments → создать `testpypi` и `pypi`.
   Для `pypi` включить required reviewers, если нужен ручной gate.
7. Не создавать PyPI API-токены: публикация идёт через OIDC
   (`id-token: write`).

Pending publisher **не резервирует имя** до первой публикации. Если имя
займут раньше — pending станет недействительным. Проверить имена заранее.

## Все 8 пакетов опубликованы

`0.1.0` на PyPI:

- https://pypi.org/project/hellen-alphabet/
- https://pypi.org/project/hellen-axis/
- https://pypi.org/project/hellen-ledger/
- https://pypi.org/project/hellen-bridge/
- https://pypi.org/project/hellen-agora/
- https://pypi.org/project/hellen-agent/
- https://pypi.org/project/hellen-ui/ (`0.1.3`)
- https://pypi.org/project/hellen-omicron/

Установка всех восьми в чистый venv проверена; `hellen --help` работает.
`hellen-alphabet` дополнительно лежит на TestPyPI (`v0.1.0-rc1`); его можно
оставить.

### TestPyPI и `hellen-alphabet`

TestPyPI-проект **можно оставить**: он не влияет на PyPI и на stable-релизы.
Удалять не нужно. Если очень хочется чистоты — удалять только
**TestPyPI**-проект через Manage → Settings → Delete project. Удаление
необратимо; PyPI-проект не удалять.

## Первый релиз

Порядок:

```text
alphabet → axis → ledger → bridge → agora → agent → ui
```

1. Поставить тег `v0.1.0` в репозитории.
2. Workflow соберёт wheel/sdist, проверит `twine`, опубликует на PyPI.
   Для rc-тега (`v0.1.0-rc1`) — только TestPyPI.
3. Для rc — установить из TestPyPI в чистый venv:
   ```bash
   uv venv /tmp/hellen-test
   uv pip install --python /tmp/hellen-test/bin/python \
     --index-url https://test.pypi.org/simple/ \
     --extra-index-url https://pypi.org/simple/ hellen-axis
   ```
4. Если зелено — тот же тег/релиз на PyPI (workflow `pypi` job).
5. Обновить `ECOSYSTEM.toml`, CHANGELOG и `HANDOFF.md`.

## Ограничения

- Workflow пока **build+publish**, без полного тестового прогона: dev-тесты
  требуют соседние репозитории через `tool.uv.sources`. Полный CI — отдельная
  задача.
- Публичный GitHub не обязателен для OIDC, но для публичного пакета нужен
  по смыслу: исходники, issues, provenance.
- `0.x` не обещает стабильность; контракты проверяются, но API может
  двигаться.

## Перевыпуск Agora и retirement ledger/bridge

### Pending publishers

`PYPI_PENDING.tsv` пуст: все 8 пакетов уже опубликованы (`0.1.0`), pending
publishers больше не нужны. Новые формы создавать не надо.

### hellen-agora

- PyPI-проект `hellen-agora` сохраняем; trusted publisher остаётся;
- перевыпуск — новая major/minor версия из переписанного archive engine;
- старый `0.1.0` остаётся историей/legacy, при желании можно сделать yank;
- новый PyPI-проект и новый pending publisher не нужны.

### hellen-ledger и hellen-bridge

- новые релизы не публикуем; выводим из product bundles/зависимостей;
- PyPI-проекты не удаляем (история), но помечаем retired/deprecated;
- GitHub release workflow/trusted publisher можно отключить/удалить;
- имена пакетов не переиспользуем;
- yank `0.1.0` — опционально; на текущем этапе достаточно retired-статуса.

### TestPyPI

`hellen-alphabet` TestPyPI (`0.1.0-rc1`) можно оставить; на stable/PyPI не
влияет.

### Порядок

1. Переписать Agora как archive engine.
2. Перевести agent/runtime на storage/archive.type: agent.
3. Убрать ledger/bridge из bootstrap и зависимостей.
4. После этого — retirement-коммиты и новые релизы Agora/agent.
