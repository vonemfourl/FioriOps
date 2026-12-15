APPROVE

## Summary
- The comparison with SAP is built as specified: engine in `src/diff.ts` (no `vscode`), wiring in `src/extension.ts`, two row commands in `package.json`, docs updated.
- Round 2: `GATE: PASS` (86 tests, 0 failed, 0 skipped), code review `VERDICT: PASS` with both round-1 findings fixed, UI smoke `PASS` for the changed-file diff in a browser-hosted editor in Simulation.
- Nothing a human must always see is touched: no dependency, no new write to SAP, no deletion, no transport release, no secret handling, no TLS or write-guard change, no live SAP claim.
- One addition beyond intake's description: the Simulator now keeps the content it received in workspace state. It is the user's own project content, not SAP source.
- Unverified in a real editor: one-sided files, binary summary, Review Conflicts and tab closing when a connection is removed. The docs say the feature is covered by mocks and Simulation only.

## Why
Every acceptance scenario is met by a `node:test` case, by the browser smoke test or by wiring I read in the diff, and the comparison path only issues GETs. The gaps that remain are real-editor checks of standard editor calls, which this environment cannot run and which the docs state honestly; they are not decisions for a human. The branch owner still reviews `claude/eager-fermi-n7qh4l` before main.

## Acceptance criteria
User story 1
1. Click on a conflicting or changed text row opens SAP vs. local, titled with application and path: met. Conflicts rows and changed Upload rows carry `fdm.diff`; the round-2 browser smoke shows the tab "travel-app · ZTRAVEL_APP: controller/Main.controller.js (Simulated SAP ↔ Local)" with one diff editor. SAP side is a content-provider document, so read-only.
2. LF/CRLF-only difference shows nothing: met. Test "a file that differs only in LF/CRLF compares as equal text"; I ran it, it passes.
3. CRLF on SAP, one edited line: met. Test "CRLF on SAP with one edited line leaves exactly that line different"; smoke shows exactly one inserted line.
4. Inline open-file action: met. `fdm.open` is an inline and context entry on rows with a file under `webapp/`. Rows with no local file (build-files mode, Kept on SAP, preload) have no such button, which is the only sensible reading of "each row". Real editor: builder's fake-`vscode` run only.
5. New preview invalidates earlier SAP content: met. Preview time is in the URI, the earlier preview's cache entries are cleared, and a cache miss throws instead of serving an empty document (tests on the cache; code read).

User story 2
1. Stale message: met. Test "a preview that no longer matches SAP is reported as stale" with the exact text; no diff opens. I checked the live path uses the same fingerprint: `inventory()` in `src/filestore.ts` and `remote()` in `src/diff.ts` read the same URL with the same Accept type and both use `digest()`, so an unchanged live file is not reported stale. Mock only.
2. Expired session gives the normal error: met. `remote()` rejects on everything except 200 and 404 and on an HTML page (loopback test); "Authentication failed or expired", "Unexpected document" and "Response too large" are all in the `message()` allowlist in `src/session.ts`, so the user sees them.
3. New file, empty SAP side: met. Test "one-sided files get an empty document on the missing side". Real editor not exercised.
4. Kept on SAP, empty local side: met. Same test; Kept on SAP rows are now file rows with `fdm.diff`. Real editor not exercised.

User story 3
1. Confirmation includes Review Conflicts: met. Code read: when the plan has conflicts the modal has "Continue" and "Review Conflicts".
2. Review Conflicts cancels with zero writes and opens the view: met. Spot-checked in the diff: the choice is handled before `bundle.verify()`, the journal and the first `save()`; anything other than "Continue" throws `cancel`, so the confirmation is not weakened. Real editor not exercised.

User story 4
1. Binary files are not opened as text: met. Test "binary files never become a text comparison"; binary rows keep the old click and Compare shows a size and SHA-256 summary.
2. Preload comparison from the context menu: met. `package.json` has `fdm.diff` under `view/item/context` for every file row, and the preload's local side is the staged buffer of the preview.

Edge cases and requirements
- 16 MiB limit (FR-016): met. `SapSession.read` rejects with "Response too large" (loopback test); the cache has the same cap.
- Memory only (FR-014): met. The only new `state.update` calls are under `if (sim)` and store simulated content that came from the local project. Live SAP bytes go only to `Cache` and the editor; nothing new is logged except allowlisted error text.
- Cleared with the connection (FR-015): met. `forget()` runs on Delete, Edit and Reauthenticate and clears cache and preview record synchronously; the round-1 race is fixed. The tab closing in `forget()` has never been exercised and runs before the secret is deleted or stored, so a failure there would abort that action with an error; low risk, noted for the owner.
- No runtime dependency, no credentials (FR-017): met. `package.json` gains only commands and menus.
- Scope: inside intake's Scope. Build-files mode uses the staged build file as the local side. No live SAP claim; README, USER-GUIDE and CHANGELOG say mocks and Simulation only, and `TEST-RESULTS.md` is unchanged.

Non-blocking notes carried from the review, left for later: simulated content is capped per BSP but not across BSPs, and `save()` rewrites it once per uploaded file.
