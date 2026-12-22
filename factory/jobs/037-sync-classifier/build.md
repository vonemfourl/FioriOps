## Red run on 036
- `test/sync.test.cjs` new; 8 new tests in core, flow and commands.
- Moved assertions: live tests that looked under Conflicts now look under both groups; one "up to date" text is now "Nothing to upload ... changed on SAP" (FR-013).

## Traces
- 15 changed, each line read: the "No common baseline" row and sentence, and the notes of three rows.

## SAP changes
- Fewer: a remote change outside the preload is neither uploaded nor created again.
