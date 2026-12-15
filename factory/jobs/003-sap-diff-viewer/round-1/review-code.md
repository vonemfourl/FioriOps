VERDICT: CHANGES

## Summary
- The comparison engine (`src/diff.ts`), the simulator content store and the wiring meet the spec; read by diff, no suite rerun.
- Two small gaps block: the row commands trust caller-supplied `root`/`file`, and a late `cache.set` can put SAP content back after its connection was forgotten.
- SAP content stays in memory only, failed reads never become an empty SAP side, and **Review Conflicts** cancels before any write or history entry.
- No test was weakened (`test/host.cjs` is untouched) and the docs state that nothing ran against a live SAP system.

## Findings
1. `src/extension.ts:1726` (`openLocal`) and `src/extension.ts:1660` (`diff`): the row argument is not checked against the preview.
   - `fdm.open` builds `r.root + "/webapp/" + r.file` from whatever the caller passes, with no `safe()` and no root check. A keybinding or another extension can make it open a path outside the project (`file` may contain `..`). The caller could run `vscode.open` itself, so the impact is low, but the command should act only on rows of the current preview.
   - `fdm.diff` checks `r.root === pv.root` but sends a GET to SAP for any `file` string. `safe()` in `contentUrl` keeps it inside the previewed BSP, so nothing outside the target is read, but a name that was never a row gives an empty-vs-empty comparison or a false "SAP changed again" message.
   - Fix: in both, require `preview`, `r.root === preview.root` and a `file` that is a key of `preview.files` or `preview.index` (own property). For `fdm.open` also require the on-disk condition `diff` already uses (`source !== "dist"`, not the preload, `files.has(name)`). Otherwise show the existing "Run Preview again…" warning.
2. `src/extension.ts:1673`–`1708`: the `preview !== pv` check runs before `await v.workspace.fs.readFile(disk)`, and `cache.set` runs after it.
   - If the connection is deleted or re-authenticated (`forget`) or a new preview lands during that await, the SAP text is cached and a tab opens for a connection that was just forgotten. It then stays until evicted, which breaks FR-015.
   - Fix: move the `if (preview !== pv) return;` check to after the local read, directly before `compare`/`cache.set`.

## Notes
Checked and found correct:
- **Memory only**: live SAP bytes go only to `Cache` (16 MiB cap, least recently used out, unit-tested) and the editor. Nothing reaches `state`, `history`, `output` or disk. `forget()` runs on Delete, Edit and Reauthenticate; a new preview and a verified deployment clear the preview's entries.
- **No false empty side**: `SapSession.read` rejects everything except 200 and 404, and `remote()` rejects an HTML page. A 404 for a file the preview recorded is reported as stale. The providers throw `GONE` on a cache miss. Errors go through `shown()`/`message()`; the only new `SHOWN` entry is "No simulated content for this file".
- **Virtual document URIs**: the providers serve only from the cache by parsed key, so a forged `fdm-sap:` URI cannot trigger a read. `parse` runs `safe()` and `refOf` catches malformed encoding.
- **Registration**: `fdm.diff` and `fdm.open` are registered outside the generic loop, which skips them. Both require a trusted workspace, `fdm.diff` refuses while `busy`, and the argument reaches the handler unchanged.
- **Review Conflicts**: handled before `bundle.verify()`, the journal and the first `save()`, so nothing is sent and no history entry is written.
- **Simulator growth**: stored content is capped at 4 MiB of base64 per simulated BSP (`bodies<key>`), tested with a small cap. Across simulated BSPs it is not capped: no code removes a `bodies` or `remote` key, so each simulated target keeps its content for the life of the workspace state. The existing `remote` index behaves the same way, so this is not a new kind of growth, only a larger one.
- **Docs**: "SAP stores text with CRLF" in `USER-GUIDE.md` repeats a statement `CHANGELOG.md` already records as verified on the reference system; the new feature itself is labelled mock and Simulation only. `CLAUDE.md` is a link to `AGENTS.md`, so the layout line is updated in both.
- **Simulator**: the new constructor arguments are optional and trailing; existing calls and tests are unaffected. `body()` verifies the digest against the index, so stale stored content is an error, not wrong text.

Non-blocking:
- `src/extension.ts:1563`: `save()` runs once per uploaded file and now rewrites the whole `bodies` value (up to 4 MiB of base64) each time. A large simulated deployment serialises that hundreds of times; consider writing `bodies` only in the first and last `save()`.
- `src/core.ts:215`: the cap sum walks every stored body on each `put` (quadratic in file count). Harmless at this size; a running total would be simpler to reason about.
- `src/diff.ts:55` `remote()` repeats the HTML check of `filestore.readFile`; the two differ only in the 404 handling and could share it.
- In Simulation with conflicts the confirmation title is now "Overwrite N files that changed on SAP?" instead of "Run the simulated deployment?". It is intended (the builder notes it), but the title no longer says the run is simulated.
- A local file with mixed LF and CRLF gets every SAP line as CRLF, so its LF lines may show as changed in the `fdm-local` case. Edge case; the spec covers only pure LF/CRLF differences.
- Unverified anywhere: the tab closing in `forget()`, one-sided and binary files in a real editor, and Review Conflicts in a real editor (the UI smoke test covered only the changed-file diff).
