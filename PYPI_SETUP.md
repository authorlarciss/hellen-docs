# PyPI: что настроить

Это чек-лист для первого релиза. Пока ни один пакет не опубликован;
workflow лежит в каждом репозитории как `.github/workflows/release.yml`.

## Пакеты

| PyPI | GitHub repo | Import | Workflow |
|---|---|---|---|
| `hellen-alphabet` | `hellen-alphabet` | `hellen_alphabet` | `release.yml` |
| `hellen-axis` | `hellen-axis` | `hellen_axis` | `release.yml` |
| `hellen-ledger` | `hellen-ledger` | `hellen_ledger` | `release.yml` |
| `hellen-bridge` | `hellen-bridge` | `hellen_bridge` | `release.yml` |
| `hellen-agora` | `hellen-agora` | `hellen_agora` | `release.yml` |
| `hellen-agent` | `hellen-agent` | `hellen_agent` | `release.yml` |
| `hellen-ui` | `hellen-ui` | `hellen_ui` | `release.yml` |
| `hellen-omicron` | `hellen-omicron` | `hellen_omicron` | `release.yml` |

`hellen-docs` и клиенты (`hellen-tg`, `hellen-desk`) — отдельно; UI-бандл
можно публиковать GitHub Release, не PyPI.

## Сколько форм нужно

Для **stable**-релизов достаточно pending publisher только на **PyPI**.
`hellen-alphabet` уже опубликован; `axis`, `ledger`, `bridge` настроены;
осталось 4 формы: `agora`, `agent`, `ui`, `omicron`.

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

## Первый пакет проверен

`hellen-alphabet 0.1.0` опубликован:

- TestPyPI: https://test.pypi.org/project/hellen-alphabet/
- PyPI: https://pypi.org/project/hellen-alphabet/
- PyPI: https://pypi.org/project/hellen-axis/, https://pypi.org/project/hellen-ledger/, https://pypi.org/project/hellen-bridge/
- Теги: `v0.1.0-rc1` (TestPyPI), `v0.1.0` (PyPI).
- Установка из PyPI в чистый venv проверена.

Опубликованы: `alphabet`, `axis`, `ledger`, `bridge` (все `0.1.0`).
Pending publishers уже созданы для `axis`, `ledger`, `bridge`; осталось
`agora`, `agent`, `ui`, `omicron` (4 формы на PyPI).

### TestPyPI и `hellen-alphabet`

TestPyPI-проект **можно оставить**: он не влияет на PyPI и на stable-релизы
(workflow stable-тега идёт сразу на PyPI). Удалять не нужно.

Если очень хочется чистоты — удалять только **TestPyPI**-проект через
Manage → Settings → Delete project. Удаление необратимо и освобождает имя;
повторная загрузка того же имени может упереться в резервирование/похожесть.
PyPI-проект не удалять.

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
