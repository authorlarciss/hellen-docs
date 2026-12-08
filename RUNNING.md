# Как поднять рантайм и UI

Пакеты `hellen-*` — не монолит. `hellen-ui` — **клиент**, поэтому он не
тянет рантайм. Рантайм ставится отдельно, но одной командой: резолвер
сам подтянет `alphabet`, `axis`, `ledger`, `bridge`, `agora`, `agent`.

## Установка

```bash
uv venv .venv
uv pip install --python .venv/bin/python \
  hellen-agent==0.1.0 \
  hellen-agora==0.1.0 \
  hellen-ui==0.1.1
```

Это даёт:

- `hellen-agent` + `alphabet/axis/ledger`;
- `hellen-agora` + `bridge`;
- `hellen-ui`.

`hellen-omicron` нужен только для `hellen new/check`, не для рантайма.
Отдельно ставить каждый пакет не надо.

## 1. Роль

```bash
mkdir -p .hellen/ledger .hellen/model
python -m hellen_agent.main \
  --ledger-root .hellen/ledger \
  --model-root .hellen/model \
  role add --id role-dev --model echo --persona "dev"
```

## 2. Агент

```bash
HELLEN_AGENT_TOKEN=secret \
python -m hellen_agent.main \
  --ledger-root .hellen/ledger \
  --model-root .hellen/model \
  serve --port 8767
```

Без токена убери `HELLEN_AGENT_TOKEN` и `--agent-token` у UI.

## 3. Агора

У `hellen-agora` пока нет CLI `serve`; запускается через `build_api`:

```bash
python - <<'PY'
from pathlib import Path
from hellen_agora.psi.bootstrap import build_api
from hellen_agora.gamma.public import serve

serve(build_api(Path(".hellen/ledger")), host="127.0.0.1", port=8765).serve_forever()
PY
```

Агора читает тот же ledger, что и агент.

## 4. UI

```bash
HELLEN_AGENT_TOKEN=secret \
python -m hellen_ui.main \
  --agora http://127.0.0.1:8765 \
  --agent http://127.0.0.1:8767 \
  --port 8766
```

Открыть: http://127.0.0.1:8766/

UI проксирует `/api/v1` в Агору и `/runtime/api/v1` в агент; браузер токен
не видит.

## Продукт (AppImage)

MVP pre-release:
https://github.com/authorlarciss/hellen-desk/releases/tag/v0.1.1-mvp

```bash
curl -L -o Hellen-0.1.1.AppImage \
  https://github.com/authorlarciss/hellen-desk/releases/download/v0.1.1-mvp/Hellen-0.1.1.AppImage
chmod +x Hellen-0.1.1.AppImage
./Hellen-0.1.1.AppImage
```

sha256: `dfc94ff344b8b1260a5a5d67a544c9aa503ee8a0de08c25e502d9b3c127f639e`.

Это per-user AppImage: sidecar уже внутри, Python не нужен. Пока это MVP;
первый мастер и keychain — следующие шаги.

## Если нужен только агент

Агора нужна для архива. Без неё панель агента работает, но `/api/v1`
(архив) будет отвечать ошибкой.
