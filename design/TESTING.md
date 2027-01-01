# Testing taxonomy

## 1. Unit / integration

`tau/` tests в каждом репозитории; mypy/ruff/import-linter.

## 2. Runtime / API E2E (без UI)

- in-process HTTP runtime tests: `hellen-runtime/tau/test_runtime_*.py`,
  `test_stream_chat_api.py`, `test_runtime_http_model.py`, inbox/shell/notes/...
- packaged sidecar smoke: `hellen-desk/scripts/smoke-headless.mjs` —
  ready JSON, health, capabilities, UI root, headless agent session
  create/message/history.

## 3. Backend feature E2E

`hellen-docs/design/technical-e2e.md`: text/vector/hybrid search, embeddings,
HNSW, shell stdin/PTY, HTTP endpoints, zero-UI checks.

## 4. Automated UI E2E

`hellen-ui/tau/gamma/test_e2e_browser.py`: Firefox/geckodriver DOM/SSE E2E;
это automated UI tests, не ручной user UX.

## 5. User E2E / UX (alpha/release)

`hellen-desk/MANUAL_E2E.md`: ручной прогон AppImage/UI, визуальная проверка,
сценарии пользователя. Не смешивать с runtime/API/backend checks.
