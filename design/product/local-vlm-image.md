# Допустимый будущий сценарий: local VLM + SDXL image tool

Статус: допустимый сценарий развития, не текущий MVP.

## Поток

```text
User (image blob + text)
  → runtime
  → harness
  → local VLM (hellen.model plugin)
      → tool_call image.edit{init: blob://…, prompt, denoise}
  → harness tool loop
  → image.edit tool (hellen.tool plugin → Forge/SDXL local)
  → storage.put_blob → ArtifactRef
  → tool_result step
  → VLM sees image ref
      → answer or next tool_call
```

Следующий Exchange использует `init` = blob предыдущего результата.
Внешние провайдеры не нужны: VLM и SDXL локальные; alignment VLM —
вопрос выбранных весов, не сетевого фильтра.

## Что понадобится

1. **Multimodal ContentBlocks** в `ChatRequest`:
   - `TextBlock`, `ImageRefBlock(blob_ref, media_type)`, `ToolCallBlock`,
     `ToolResultBlock`.
   - В архив/prompt идут `ArtifactRef`, не base64.
2. **Blob API storage**:
   - content-addressed `blob://sha256/...`, MIME/size, квоты, GC/retention.
3. **Local VLM `hellen.model` plugin**:
   - vision input, tool calling, `ModelProfile` capabilities (`vision`, `tools`,
     context/image tokens);
   - provider/model hidden from prompt; alignment — выбор весов.
4. **`image.edit` `hellen.tool` plugin**:
   - `init`, prompt, denoise/steps/seed;
   - Forge/SDXL adapter; result `ArtifactRef`;
   - timeout/cancel/idempotency; provenance.
5. **GPU/model manager**:
   - VLM + SDXL на 4060 могут не поместиться одновременно;
   - загрузка/выгрузка по очереди, очередь, отмена, память.
6. **Контекст/компакция**:
   - tool_call/result — Step внутри Exchange;
   - compaction хранит blob refs, не байты;
   - graceful stop/бюджет учитывают image tokens.

## Границы

- локальный инструмент не значит «без approval»: policy/role может разрешить
  автоматически, но scopes/audit остаются;
- генерация изображения — artifact creation (`ToolCall`/`ArtifactRef`), а не
  внешний `ToolEffect`; `ToolEffect` — для внешних side effects;
- никаких внешних сетевых вызовов, если так настроен provider/tool.
