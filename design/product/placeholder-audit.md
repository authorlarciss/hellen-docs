# Placeholder / stub audit (release gate)

Цель: в продукте (все 4 кластера) не должно быть заглушек/плейсхолдеров.
Допустимы только:

1. явные optional dependencies/adapters (lazy import, fail-closed или
   auto-degrade по контракту) — не входят в default/core;
2. явные platform/feature unavailable ошибки (Linux-first desktop,
   optional LSP/MCP/browser/ONNX/sentence-transformers);
3. abstract-контракты (`ABC`/`@abstractmethod`) и Python dunder
   `NotImplemented` (`__eq__`/`__lt__`).

## Проведённый аудит (2027-01-06)

Команда:

```bash
grep -RIn --include='*.py' --include='*.js' --include='*.mjs' --include='*.ts' \
  -E "TODO|FIXME|XXX|HACK|stub|not implemented|NotImplemented|placeholder" \
  <product source directories>
```

Исправлено:

- `hellen-ui/static/panels.js`:
  - удалён literal `placeholder` из editor context panel;
  - panel теперь заполняется реальным `EditorPanel.renderEditorContext()`.
- `hellen-harness/beta/public/tool_loop.py`:
  - удалён stale TODO из docstring.
- `hellen-harness/beta/public/archive_log.py`:
  - обновлён docstring lease (backend/in-memory fallback), снят TODO.
- `hellen-harness/beta/public/orchestration.py`:
  - снят TODO про depth cap (runtime `max_agent_depth` политика).
- `hellen-harness/beta/public/sessions.py`:
  - снят TODO про failed ToolStep; stream error path — осознанная политика.
- `hellen-harness/beta/public/browser.py`:
  - `BrowserBackend` переведён на `ABC` + `@abstractmethod` вместо
    `NotImplementedError`-заглушек.
- `hellen-agora/.../archive_engine.py`:
  - docstring restore уточнён: single-entity contract; parent/cascade —
    отдельные явные команды.
- `hellen-runtime/embedding_config.py`:
  - `placeholder` variable переименована в `registration_spec` (lazy dimension
    registry key, не пользовательская заглушка).

## Что остаётся допустимым (не заглушки)

- optional dependencies: `sentence_transformers`, `onnxruntime`/`tokenizers`,
  `h2`, `hnswlib` (+ bundled hnswlib/numpy/h2 in sidecar where packaged);
- lazy optional providers/adapters: MCP HTTP/2, ONNX/local/HTTP embeddings,
  LSP, browser/Playwright, desktop X11;
- platform unavailable: macOS/Windows desktop (descoped, Linux-first);
- abstract contracts/protocols and dunder `NotImplemented`;
- external tool/service unavailable errors (`sandbox_unavailable`,
  `lsp unavailable`, `image backend unavailable`, etc.) — fail-closed
  поведение при отсутствии опционального backend.

## Release gate check

- no TODO/FIXME/HACK/stub/placeholder in product source;
- no `raise NotImplementedError` in concrete product code;
- optional dependencies are lazy/optional or explicitly fail-closed;
- packaged sidecar smoke (headless session) passes.
