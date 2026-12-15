# Feedback 2: answer to the escalation (decision-1.md)

Written by the orchestrator while the owner is away. Each answer can be undone and is reported to the owner; none of them is the owner's approval.

1. **Constitution amendment: kept, provisionally.** The change stays on the branch. `PUBLISHING.md` must list it as an owner decision still to be confirmed, with the alternative (log the status only, restore principle V to 1.0.0).
2. **Deploy direction: option (b), narrowed to what cannot break an application.** A deployment must upload what it uploaded before this job, except `package.json`, `ui5*.yaml` and `node_modules`. `*.config.js` modules (with their `-dbg` copies) and a `manifest.json` in a folder named `webapp` are application files and are deployed again, from both sources. The spec (FR-006) asks for the name rule on import and pull only. The consequence, that an application holding such a file is refused by a later import or pull, goes into the documentation and into `PUBLISHING.md` as an open owner decision.
3. **Import refusal of other dot names: kept as built.** Add it to `PUBLISHING.md` as an owner decision to revisit after the first import from a real system.

## Round 3 (the last round)

- `src/build.ts` (`snapshot()`, `stage()`): leave out by name only dot names (as before), `node_modules`, `package.json`, `ui5*.yaml` and secret-type files; keep reporting them in `left`. Do not change `toolName()` for import and pull.
- Tests: a `model/app.config.js` module and a nested `x/webapp/manifest.json` are deployed in source mode and in build-output mode; a module under `preloadExclude` named `*.config.js` is uploaded; `package.json` and `ui5.yaml` in `webapp/` are still left out and reported.
- `USER-GUIDE.md`, `CHANGELOG.md`, `TROUBLESHOOTING.md`, comments in `src/names.ts` and `src/build.ts`: describe the rule as it now is.
- `PUBLISHING.md`: the three owner decisions above, and the note that a pull of a file with an accented name may be refused on macOS because local names are compared in NFKC form (unverified).
- Nothing else. Run `bash factory/checks.sh` and append a "Round 3" section to `build.md` in the job folder is not possible from the worktree; report the summary in the final message instead.
