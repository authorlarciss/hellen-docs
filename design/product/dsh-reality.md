# DSH: реальность vs цель Hellen

## Реальность сейчас

- текущий мост/DSH-сессия живёт в `~/.dsh/sessions/...`;
- DSH auto-compaction сжал контекст примерно **750k → 160k**;
- это свойство текущего harness/моста, не целевая архитектура Hellen;
- DSH usage приходит от API; наш pre-count сравнивается с server usage.

## Цель Hellen

- собственная компакция по `70:15:15` (см. `context-compaction.md`);
- компакция запускается пользователем, не DSH;
- provider usage используется для сверки/калибровки tokenizer и стоимости;
- DSH-логи — исследовательский материал, не источник контрактов.

## Следствие

- не тащить `session-log-deepseek`/DSH event format в Hellen;
- не считать DSH auto-compaction частью архитектуры Hellen;
- зафиксировать 750k→160k только как observation в research.
