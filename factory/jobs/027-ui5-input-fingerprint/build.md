## Extraction first
- `prepare()` 140 lines, now under 115 (`fingerprint()`, `output()`). The dist, core, commands and ui5deploy tests passed before any behaviour changed.

## Red run on the extraction
- `test/dist.test.cjs` 10, `test/commands.test.cjs` 8, `test/ui5deploy.test.cjs` 1. The control (no edit in `ui/`: the preview's build is deployed) passed.

## Gate and probes
- `bash factory/checks.sh`: passed. `review-build-isolation.cjs`: every check of 035-E and SA-07 PASS.

## Not run
- `npm run host` (needs a desktop VS Code): its new case, the editor's watcher for `ui/`, is pending. Any real SAP system.
