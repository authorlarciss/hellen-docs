# Первый кодовый срез: runtime-owned lease + event loop + API

Основано на плане `runtime-clients` и текущем коде `hellen-runtime`/
`hellen-agent`. Это временный срез до перехода на storage/archive.type;
не фиксирует legacy ledger/Agora как целевую архитектуру.

## Порядок

1. **Один runtime event loop.**
   - сейчас agent HTTP использует `ThreadingHTTPServer` + `asyncio.run` на
     запрос — long-lived задачи так жить не могут;
   - runtime получает выделенный asyncio loop/worker;
   - HTTP handler только submit coroutine в loop.

2. **Runtime-owned SessionLeaseManager.**
   - lock на сессию, не на runtime;
   - один активный agent cycle/compaction/branch switch;
   - heartbeat (ttl/3), TTL 60–120s, продление на длинном turn;
   - `409 session_busy`/`lease_lost`, статус lease;
   - убрать/поглотить старый ledger-lease: не два независимых lock.

3. **Единый runtime API.**
   - `/health` (без auth), `/api/v1/capabilities`;
   - `Authorization: Bearer`, `X-Hellen-Api: 1`;
   - sessions/agents/projects/approvals/SSE;
   - `api_url`, `instance_id`, `api_version`, `capabilities` в ready JSON;
   - agent/Agora/UI внутренние порты не отдавать.

4. **Agents API (первый in-memory registry).**
   - `POST /agents` (mode subagent|long_lived, parent, role, profile,
     project, cwd, task, timeout);
   - `send/status/list/inbox/wait/stop`;
   - `agent_id`/`session_id`/`run_id`/status;
   - parent/child scope subset; result in inbox/SSE, не авто в parent
     context;
   - handles in-memory — временно; персистентность после archive.type: agent.

5. **ProjectScope.**
   - project/cwd subset validation;
   - per-session lock, не project lock;
   - это пока не filesystem ACL; не обещать sandbox.

6. **DSH bridge — temporary adapter.**
   - не держать HTTP 15 минут;
   - `start` быстрый, `wait` bounded, фоновая задача runtime;
   - обрыв bridge не убивает long-lived; idempotency key;
   - 15min/750k — наблюдение bridge, не архитектура;
   - runtime сам управляет turn timeout в целевой модели.

## Чего не делать в первом срезе

- не переписывать storage/archive.type/Agora;
- не тащить in-memory handles в финальный контракт;
- не считать project/cwd ACL;
- не строить UI агентов/проектов до API;
- не фиксировать DSH timeout в архитектуре.

## Тесты

- два concurrent send в одну сессию: один 409;
- fake turn >60s с heartbeat;
- DSH 15min simulation: wait bounded, run жив;
- subagent parent/child scope;
- bridge disconnect: long-lived жив;
- auth/scopes, 403/404/409/lease_lost;
- ready JSON/health/capabilities.
