# Stage 5 · Initial Zoom Out Review

Reviewers: egm-zoom-out (zoom-out-standard) and egm-inventive-catalyst (Mode: REVIEW), fresh subagents with the design, the audit, the constitution, AGENTS.md and the code. Target: `specs/022-audit-remediation/design.md` at `d06f09e`.

## Zoom Out

Context check passes; sampled verdicts hold against the code (`preloadConfig()`, per-request `readFileSync(this.p.ca)`, `scrub()` with `split(w)`, `decode()` named entities only, busy lock in the command wrapper, `deploy()` re-reading the remote before writes).

1. 🟡 **Fix 11 makes 1.3b worse.** `refuseToolNames()` refuses the whole operation; `projectName()` still deploys `tsconfig.json`. Move fix 11 into the Phase 3 import decision (skip and report for all such names), or skip and report instead of refusing.
2. 🟡 **Step 1 breaks layering.** `SHOWN` lives in `src/extension.ts`; `build.ts` may not import it. Extend the existing prefix pass-through in `prepare()`'s catch, or have `check()` throw a marker subclass (pattern of `Cancelled`), the seed of Phase 3's typed errors. Each `check()` message in `prepare()` must carry local text only.
3. 🟡 **Fix 3 places one check in three spots.** `fieldError` runs on every keystroke (it is `validateInput`): no file I/O there. Do one guarded synchronous read in the `SapSession` constructor (which already calls `validate(p)`) and keep the buffer.
4. 🟢 **Fix 8 is housekeeping.** Connection ids are random UUIDs, so their keys are never read again; `active` only sorts and labels; `bsp<id><root>` is in workspace state. Limit to the `active` reset or keep as is.
5. 🟢 **Fix 9's version cache** saves one spawn beside a long build and weakens the build fingerprint. Keep the `git rev-parse` timeout, drop the cache.
6. 🟢 **Fix 4's temp script:** use `node -e` or stdin instead of a script file. (The UI5 CLI is an ES module; a separate child is acceptable.)
7. 🟢 Goal 2 versus steps 12a, 12b, 4: reword or name failing cases (step 4's `require.cache` assertion counts).
8. 🟢 Altitude: settle open points (CA read location, cache test) in the prose; keep the table to files and tests.
9. 🟢 Row 1.5b: the literal `|` splits the table cell; escape it.

## Inventive Catalyst

1. 🟡 **Fix 10 false compromise.** In `src/deployment.ts` the request is created by `transport()` before the confirmation, so a stale preview could leave a newly created request on SAP. Resolutions: (Dynamics) skip the planning read only when no request will be created; (Segmentation) move the `sameIndex` read of `deploy()` before the request and the confirmation; then the gap to the first write is covered only by `If-Match`, unproven for text mode (row 2.1b), so the post-confirmation read stays until the live run.
2. 🟢 **Fix 3 widens trust.** Merging public roots lets any public CA vouch for the SAP host when the user pinned a private root. Keep replace semantics and document PEM bundles, or merge only when the file holds no root; make a chain failure an allowlisted message.
3. 🟢 **Fix 1:** use a marker class instead of a second message list (same as Zoom Out 2).

No other false compromise detected.
