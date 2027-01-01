# Technical E2E / backend checks

Это технические E2E-проверки runtime/API/sidecar/backend, отделённые от
ручного user E2E/UX (`hellen-desk/MANUAL_E2E.md`).

Уровни тестирования:

- unit/integration — `tau/` во всех репозиториях;
- runtime E2E in-process — `hellen-runtime/tau/test_runtime_*.py`,
  `test_stream_chat_api.py`, `test_runtime_http_model.py` и др.;
- packaged runtime E2E — `hellen-desk/scripts/smoke-headless.mjs`:
  health/capabilities, UI root, создание агентной сессии, message, history;
- automated UI E2E — `hellen-ui/tau/gamma/test_e2e_browser.py` (Firefox/geckodriver);
- manual user E2E/UX — `hellen-desk/MANUAL_E2E.md` (alpha/release gate).

## Команды

```bash
# unit/integration
cd ~/Projects/Hellenic/<repo> && .venv/bin/python -m pytest -q

# packaged runtime headless smoke
cd ~/Projects/Hellenic/hellen-desk && npm run smoke

# automated browser E2E (нужны Firefox/geckodriver)
cd ~/Projects/Hellenic/hellen-ui && .venv/bin/python -m pytest -q
```

## Backend / shell / search checks

## 14. Text/vector/hybrid search и embeddings

- [ ] `text_index_path` задан (`HELLEN_TEXT_INDEX_PATH`) и после `POST /api/v1/text-index/rebuild` поиск `POST /api/v1/archives/{id}/search/text` возвращает BM25 hits.
- [ ] Trigram mode находит substring/кириллицу; snippet содержит `<mark>`.
- [ ] Tombstoned entity не возвращается из text search даже при stale index entry; dedup один hit на entity.
- [ ] `vector_index_path` задан; `POST .../entities/{id}/embed` создаёт embedding, `indexed=true`; `/similar` (vector/entity) работает без rebuild.
- [ ] HTTP/local embedding provider настроен через env; `/embed` использует его; api_key не появляется в capabilities/ready/логах.
- [ ] `POST /api/v1/archives/{id}/search/hybrid` с text query и vector/entity возвращает `sources=["text","vector"]` и RRF score.
- [ ] Disabled text/vector index дают понятный 409; tombtones не попадают в hybrid.
- [ ] `vector_index` rebuild и `text_index` rebuild обновляют metadata/capabilities.

## 15. Текущие ограничения поиска/embeddings

- Hash provider — детерминированный non-semantic fallback, не для качества.
- Real local `sentence_transformers` provider требует установленного optional пакета/весов; в текущем окружении skipped.
- ANN/HNSW ещё не реализован: exact `SqliteVectorIndex` full scan.
- Embeddings и text indexes rebuild/live ограничены: text index требует rebuild; vector index live обновляется при `/embed`, внешние записи — rebuild/restart.
- Hybrid RRF scores — weighted contributions, не raw BM25/cosine.


## 16. Shell jobs: stdin, PTY, metadata

- [ ] `shell.exec` без `pty` работает как раньше; `pty=true` показывает `test -t 1 && echo tty` как tty; без pty — no-tty.
- [ ] `shell.exec` `pty_rows=24`, `pty_cols=80` даёт `stty size` → `24 80`; `pty_raw=true` включает raw termios (проверить `stty -a`: `-icanon`/`-echo`).
- [ ] `shell.job_start` с `interactive_stdin=true` принимает `shell.job_input` (data/eof) и `cat` возвращает отправленный текст; после EOF job completed.
- [ ] HTTP `POST /api/v1/sessions/{id}/shell-jobs/{job_id}/input` с `data`/`eof` работает и не эхает stdin в response.
- [ ] PTY job: `job_start pty=true` + `shell.job_input`; вывод может содержать `\r\n`/эхо; timeout/kill освобождают stdin.
- [ ] При отсутствии util-linux `script` PTY деградирует в non-PTY с warning/metadata `pty_degraded=true`, job не падает.
- [ ] Landlock+PTY: запись в workspace разрешена, вне workspace запрещена; `/dev/null`/`/dev/pts` разрешены только для PTY.

## 17. HNSW backend

- [ ] `HELLEN_HNSW_INDEX_PATH=/path/to/dir` (или `--hnsw-index`) запускает HNSW backend; capabilities/metadata `backend="hnsw"`, `path` directory.
- [ ] `HNSW_M/EF_CONSTRUCTION/EF_SEARCH/EXACT_SCAN_THRESHOLD` меняют metadata/tuning; `hnsw_exact_scan_threshold=0` допустим.
- [ ] `vector_index_path` и `hnsw_index_path` одновременно → fail-fast.
- [ ] `/embed` live upsert и `/vector-index/rebuild` работают с HNSW; `/similar` entity/vector mode находит соседей.
- [ ] HNSW directory сохраняется между restart; при отсутствии `hnswlib` startup fail-fast (в поставке hnswlib/numpy включены).
- [ ] Tuning передаётся при reopen заново — directory metadata tuning не хранит.

## 18. Оставшиеся ограничения

- Нет dynamic PTY resize/termios API (есть только initial rows/cols/raw).
- MCP HTTP/2 не реализован; desktop macOS/Windows providers отсутствуют.
- final manual E2E ещё не проведён пользователем; real sentence_transformers weights/package smoke opt-in.


## 19. PTY control API (0.4.66)

- [ ] PTY job через helper (`pty_backend=helper`): `shell.job_resize`/HTTP `/resize` меняет `stty size` (например 24x80 → 40x120).
- [ ] `shell.job_termios`/HTTP `/termios` с `raw=true`/`echo=false` меняет `stty -a` (`-icanon`, `-echo`); `raw=false` возвращает sane-режим.
- [ ] HTTP resize/termios требуют `sessions.write`, owner/participant isolation, отдают safe payload без stdout/stderr/data.
- [ ] script fallback PTY: resize/termios возвращают 409 `shell_job_pty_control_unavailable` (dynamic control недоступен).
- [ ] raw PTY + EOF: stdin pump останавливается, но процесс может требовать timeout/kill; canonical PTY EOF работает через VEOF.
- [ ] `pty_backend` виден в job payload/capabilities; helper и landlock helper присутствуют в packaged sidecar.

