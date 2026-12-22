## Red run on 028
- `test/core.test.cjs` 7, `test/flow.test.cjs` 1, `test/live.test.cjs` 2. Two live cases passed already and guard against a rule that blocks too much: a file that is never bundled, and a module SAP already had.

## Owner's probe
- `review-cts-and-preload.cjs`: the six checks of 035-G PASS; those of 036-A belong to spec 030.

## SAP changes
- None on a blocked plan: the live tests assert that no PUT is sent (mocks).

## Gate
- `bash factory/checks.sh`: passed.

## Not run
- `npm run host` (needs a desktop VS Code), any real SAP system.

## After the first commit
- A review found gaps in the tests, not covered by the first build: the real Pull path with an old file only on SAP, Compare on a missing module, build files, and Pull All.
- `bash factory/checks.sh` after these changes: passed.
- Changed: beside another conflict the missing modules are listed at once (before, Pull All looked complete and the next run blocked again). Keeping one of several conflicts no longer lists the preload under both Conflicts and Upload.

- A teammate who only adds a module changes no file the project has. The preload is then the only conflict and stays one, also after the module was pulled (an existing test requires it). The view after such a pull wrongly listed the preload for upload; it now agrees with the next run. Whether pulling the module should be enough is an owner decision.
