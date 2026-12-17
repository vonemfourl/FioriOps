# Stage 5 · Initial Zoom Out Review · spec 024 (retry pinned to journal)

Target: `specs/024-retry-pinned-to-journal/spec.md` (commit d942bc9). Reviewers: egm-zoom-out (standard zoom-out-standard) and egm-inventive-catalyst (Mode: REVIEW), each in a fresh context with the GoldfishContext: CLAUDE.md, constitution, ARCHITECTURE.md, and the owner's three source documents (review of 0.3.4, zero-rework execution plan, review test scripts).

Note on isolation: the reviewers were fresh subagents with no conversation history; the harness may still have given them the project's CLAUDE.md, which EGM's Claude Code guide asks to omit.

## Skeptical Architect (egm-zoom-out)

**Verdict: Pass with Major findings. No Blockers.** Context sufficiency and root-problem focus pass: the spec pins the target identity to the journal id instead of re-deriving it from mutable `sel<root>` (Alternative 1 explains why another check on `sel<root>` was rejected). The design fits the project (pure headless `src/retry.ts`, `src/extension.ts` untouched, refusals as warnings naming no host or user, `Row.journal` follows `Row.review`) and reuses the existing `remembered()` → `chooseSystem()` → `chooseApp()` → `chooseWriter()` path, `chooseRequest`'s released-request rule and `reuses(true, …)`. The owner's sources mandate the scope; nothing is YAGNI. `out/retry.js` ships via the `out/**` allowlist.

### 🟡 1. Major: the "one shared predicate" of FR-006 is written four times; `continuable` has no caller

Citation: FR-006 "The predicate lives in one headless function shared with spec 026."; Phase 1 step 4; Phase 3 step 1 imports only `openRuns, resolvePin, runItem, runName`.

- The "newest entry of this application and target, not Verified" rule is implemented in `continuable`, `openRuns` and `resolvePin`; `src/local.ts:localEdit` keeps a fourth (`history(c).find((h) => h.root === root)`: newest across all targets, raw root).
- `continuable` is uncalled in 024 and derives root/canon from the entry while the others use the caller's; for a legacy entry beside a newer one with `canon` they can disagree. Spec 026 adds `!e.settled` in three places: drift waiting to happen.
- Recommendation: one helper (e.g. `newestFor(entries, root, canon, target)`), with `continuable`, `openRuns` and the superseded check built on it; either have `localEdit()` use it now or state that 026 does; do not ship `continuable` unused.

### 🟡 2. Major: FR-009's retry-only row is replaced by spec 026 in the same release

Citation: FR-009 "Spec 026 replaces this row's text …"; Architecture item 5; spec 026 FR-009 "This replaces the retry-only row of spec 024, FR-009".

- 024 threads `pin` into `Known`, `Before`, `ShowIn` and branches in `showPlan()`; 026 deletes that and keys the row by the target's open run. 024 also admits the row disappears after a local edit. Probe 035-B.3 only requires that a `fdm.retry` row carry a `journal`, not that it come from `pin`.
- Recommendation: build FR-009 once in 026's shape: add `openFor(entries, root, canon, target)` to `src/retry.ts` and have `showPlan()` prefix `continueRow(open.id, …)` whenever the plan's target has an open run; drop `pin` from `ShowIn`. Otherwise label the narrow row as temporary scaffolding.

### 🟡 3. Major: the plan section reads as code, not design

Citation: Phase 1 step 4 "Exports, exactly:" with bodies; Phase 3 step 1 (~70 lines of `pinRun()`); Phase 3 steps 3 and 9.

- Code in the spec drifts from the implementation and hides the interface decisions (finding 1) in bodies. Spec 023 has no code blocks; 025 has some.
- Recommendation: keep exported signatures of `src/retry.ts`, the ordered refusal rules of `resolvePin` with exact message texts, insertion points in `run()`, `remembered()`, `modeOf()`, `showPlan()`, and line budgets; drop function bodies or move them to `plan.md`.

### 🟢 4. Nit: the duplicate-connection picker serves a legacy-only, near-impossible tie

Citation: Edge Case "Duplicate connections …"; `Pin.profiles`; `pinRun`'s second QuickPick; Alternative 6. Two connections with identical URL, client and user differ only in name, sid, timeout, ca. Recommendation: `Pin.profile: Profile | undefined`; on a legacy tie take the first match or refuse with the existing "removed or changed" message; drop the edge case, picker and test.

### 🟢 5. Nit: a guard for a branch the spec calls "unreachable by construction"

Citation: Phase 3 step 4 `if (key(last.target) !== key(target)) { … STALE_PLAN … }` "(unreachable by construction; protects a future caller)". No failing-first test is possible. Recommendation: remove it; keep the existing branch only if a reachable caller is named.

### 🟢 6. Nit: `runItem` finds the connection by URL and client, not by `e.profile`

Citation: Phase 1 step 4 `profiles.find((p) => p.url === e.target.system && p.client === e.target.client)?.name ?? "removed connection"`. The picker can name a connection the pin will not use. Recommendation: one `connectionOf(e, profiles)` helper used by both; optionally mark or omit refusable runs in the picker.

### 🟢 7. Nit: the pinned `Selection` borrows description and `seen` from `sel<root>`

Citation: Phase 3 step 3; Edge case "Description of a new BSP". Benign (same BSP and connection required) but a second rule. Recommendation: state the principle in Proposed Architecture ("everything that identifies the target comes from the entry; only cosmetic proposals may come from the remembered selection when it names the same BSP and connection") and remove the code.

### 🟢 8. Nit: the Source Traceability table outweighs the design

Citation: "Source Traceability" (47 rows). About a third restate standing factory rules. Recommendation: keep feature-specific rows (035-B fix items, traps 1–3, Script 2 B.1–B.3); replace generic rows with one line pointing to Phase 6.

### Checked and not flagged

`Entry.canon` and `sameApp` (owner requires canonical root); palette run picker and Continue Latest Deployment (owner-mandated, cheapest option); package check after `chooseApp()` (no existing guard; placement matches the owner's text); `activate()` untouched (Alternative 5).

## Inventive Catalyst (egm-inventive-catalyst, Mode: REVIEW)

No false compromise detected

Candidates examined and dismissed (each is an owner bound or invariant, a trade-off the spec resolves, or a deferral another spec backs):

1. **FR-009 pinned row lives only on screen.** The row is kept out of `Ctx.planned.rows` because `localEdit` uses `planned.rows.slice(1)`; `showPlan` sets `c.preview`, and `localEdit` shows its own retry row only when there is no preview. In 024 alone the next local edit after a dismissed pinned retry removes the Continue row. The gap comes from a positional row convention and is removable (carry the journal id on the plan/preview and have `localEdit` prepend `continueRow()`). Not a false compromise: spec 026 (same release, depends on 024) replaces FR-009 with "every plan … for a target with an open run MUST start with that run's Continue Deployment row … pinned by journal" and reworks `localEdit`; 024 Architecture §5 names the deferral.
2. **Two rules for which run can be continued.** `localEdit` uses `history.find(h => h.root === root)` (string root, newest across targets) while FR-006 defines `openRuns`/`continuable` per canonical app and target: with ZA cancelled and ZB later verified, the palette lists ZA but Changes to Deploy offers nothing. Pre-existing; closed by spec 026 §4.
3. **Superseded button refused rather than continuing the latest (OD-1, Alternative 2).** Resolves "one-click resume" vs "never silently switch target" via the pinned Continue Latest Deployment action. Required by the owner's review.
4. **Package check (FR-004) only after SAP is read.** Theoretical invariant: SAP's package cannot be known without reading it; the stop is before any request question or write.
5. **Journal argument without `root` treated as a palette run (Alternative 5).** Deliberate security boundary in `activate()`; costless because every action the spec creates carries `root`.
6. **Legacy entries matched by root string and URL/client/user.** Backfilling would add file I/O to a pure resolver and state writes for entries that age out of the 100-entry History. Ties are asked, edited connections refused: proportionate.
7. **History keeps 100 entries.** An open run could be pushed out by 100 later runs. Pre-existing retention rule; exempting open runs changes `record()`, out of scope.
8. **Palette Retry no longer asks the full wizard.** Removes a dead end (the old path refused after four questions when nothing was open).

---

# Stage 5 re-run · after applying the Stage 5 findings (2026-12-17)

Target: `specs/024-retry-pinned-to-journal/spec.md` (working tree after Majors 1–3 and Nits 4–8 were applied; 365 lines). Reviewers: egm-zoom-out (standard zoom-out-standard) and egm-inventive-catalyst (Mode: REVIEW), each run as a fresh headless Claude Code process (`claude -p`, tools Read, Grep and Glob only, no conversation history, started outside the repository so the project CLAUDE.md was not loaded automatically; it was in the GoldfishContext). They were not shown the first report. GoldfishContext: CLAUDE.md, constitution, ARCHITECTURE.md, the owner's three source documents, the probe copies, the source, tests and ADRs, and spec 026. Both reviewers completed.

How the first round's findings were applied: Major 1 → `isOpen` and `newestFor` in `src/retry.ts` are the one statement of the rule; `openFor`, `openRuns` and the superseded check use them; `continuable` removed; `localEdit()` adopts `openFor` in spec 026 (Non-Goals, FR-006). Major 2 → FR-009 keyed by `openFor` of the plan's target, `pin` not in `ShowIn`, Alternative 7. Major 3 → function bodies replaced by signatures, ordered rules, exact texts, insertion points and budgets. Nit 4 → legacy tie takes the first connection, picker removed. Nit 5 → the unreachable guard and the old `modeOf()` warning removed. Nit 6 → `connectionOf()` shared by `resolvePin` and `runItem`. Nit 7 → principle in Proposed Architecture item 3, code removed. Nit 8 → Source Traceability reduced to 27 rows, standing factory rules in one row.

## Skeptical Architect (egm-zoom-out), re-run

**Zoom-out review of `specs/024-retry-pinned-to-journal/spec.md`: no Blockers, 4 Major, 5 Nits.**

Context sufficiency passes: the objective and the root cause are clear, and pinning the action to the history entry fixes the cause, not a symptom. The code-level Detailed Implementation Plan is the house format (specs 025 and 026 use it and the owner's execution plan asks for it), so I do not flag it as weeds.

One caution: `src/deployment.ts` shifted by five lines between two of my reads (`chooseApp` moved from line 952 to 957). Something else may be editing the tree, so the spec's base-commit line numbers and budgets need a re-check before the build.

### Major

### M1. FR-009 is built in its wide form, on a justification the spec itself contradicts

- **Citation:** Alternatives Considered, item 7: "building the narrow form first would thread a field through `Known`, `Before` and `ShowIn` only to remove it". Phase 3, step 3: "Add `pin` to the returned object, so `Known` and `Before` carry it."
- **Problem:**
  - The pin is threaded through `Known` and `Before` anyway, so the narrow form costs one more name in the `ShowIn` list. The wide form adds two (`canon`, `target`) plus a history lookup.
  - Probe check `035-B.3` reads the tree only after a dismissed pinned retry, so the narrow form passes it. Rows on previews and blocked runs are 035-D scope (spec 026).
  - The wide form ships a row that cannot be cleared. `adopt()` writes nothing to History and this spec does not resolve runs. After Use SAP Version as Baseline, or a retry that finds every file on SAP, the entry stays `Cancelled`. Every later preview of that target then starts with **Continue Deployment** until an upload is verified. The Risks table does not list this.
  - The wide form also costs Story 2 scenario 4, one extra test and the whole "FR-009 audit" in Phase 4.
- **Recommendation:** Build the narrow form here: prefix the row only when the run is a pinned retry. Leave "every plan of a target with an open run" to spec 026, which also adds the `settled` marker that makes the row go away. If the wide form stays, add the uncleared-row case to Risks with a test, or move the resolution marker into this spec.

### M2. This spec and spec 026 describe different interfaces for the same module

- **Citation:** Requirements, FR-006: "Spec 026 extends `isOpen` and moves `localEdit()` to `openFor`."
- **Problem:** Spec 026 as drafted does not match what this spec says it delivers.
  - Its Assumptions expect `src/retry.ts` to export `continuable`, and expect a retry-only prefix `x.pin ? [continueRow(…), ...rows] : rows` in `showPlan()`.
  - It defines its own `openFor` in `src/status.ts`, built on `continuable`. That is a second statement of the open-run rule.
  - It builds the **Continue Deployment** row literally in `incompleteRows()` and never uses `continueRow()` or `resumeRow()`. So `resumeRow()` and its text live for one spec, and "The one builder of every **Continue Deployment** row" holds only until 026.
- **Recommendation:** Fix the shared interface once, in this spec, since it lands first: the predicate name, where `openFor` lives, and which function builds the row. Then correct 026 to match. If 026 will replace the row text anyway, drop `resumeRow()` as an export and call `continueRow()` with the description at the call site.

### M3. The "one rule, one place, every caller" goal is not what the plan builds

- **Citation:** Goals & Non-Goals: "One rule decides which run of an application and target is open (FR-006), in one place, for every caller."
- **Problem:**
  - Phase 3 step 8 keeps `history(c).find((h) => h.root === root)` in `localEdit()`: root string, any target.
  - `showRows` in `src/extension.ts` (line 284) decides the Applications text "last deployment … · Retry" by the same root-only lookup. The spec never mentions it.
  - Story 4 scenario 4 gives that row's context menu the new per-target list, so the two can disagree. Example: cancel ZA, then verify ZB. The row no longer says Retry, but the menu's Retry lists ZA. In the reverse order the row says Retry for the newest entry only.
- **Recommendation:** Reword the goal to "for every retry" and name `localEdit()` and `showRows` as callers that keep the old lookup until 026. Add the row-versus-menu mismatch to Risks, or state that 026 closes it.

### M4. A refused click is not "no further action" where `pinRun()` is placed

- **Citation:** Requirements, FR-003: "MUST refuse with a warning and no further action". Phase 3, step 2: "directly before `const r = await remembered(c, op, arg, root);`".
- **Problem:** Before that line, `run()` has already done three things:
  - It sets `c.planned = undefined`.
  - It calls `forgetPreview(c, canon)`. A stale click that is refused with "Nothing was sent." therefore voids the Deploy buttons of a valid preview on screen; the next click on them answers "The deployment plan changed."
  - It asks "Choose the application" when the action's `root` is no longer a workspace folder. That contradicts the goal "refused before any sign-in, SAP request or question". The Edge Cases cover a missing `root`, not a `root` that left the workspace.
- **Recommendation:** Either resolve a pinned id before `forgetPreview()` and the `c.planned` reset, or say in FR-003 that a refusal voids the application's preview, as any run does. Add the removed-folder edge case with its expected message.

### Nit

### N1. Three ways to name one target

- **Citation:** Phase 1, step 5: "`e.target.bsp + " on client " + e.target.client`".
- **Problem:** A refusal says "ZAPP on client 100", the run picker says connection name plus client, and the confirmation and rows say "ZAPP on DEV 100 · ZDEMO" (`where` in `showPlan()`). `showRows` already has a `systemName` helper that returns the connection name or "removed connection"; `runItem` repeats that logic.
- **Recommendation:** Use one naming rule (connection name plus client, "removed connection" as fallback) for refusals, picker and rows.

### N2. `openRuns` restates the rule to save a pass over at most 100 entries

- **Citation:** Phase 1, step 5: "(Equal to `openFor` of each target, without a second pass.)"
- **Problem:** This is a second hand-written copy of "newest per target and open", against the claim that "everything else is built on it". History holds at most 100 entries.
- **Recommendation:** Build `openRuns` from `newestFor` and `isOpen`.

### N3. **Continue Latest Deployment** is extra surface

- **Citation:** Open Decisions, OD-1: "(a) refuse and offer **Continue Latest Deployment** (default, built)".
- **Problem:** The owner's review asks only to refuse stale or superseded actions. The offer adds `later` to `Pin`, a button, a test and a troubleshooting row. The newer run already has its own notification, its own row and the palette Retry.
- **Recommendation:** Option (c) is the smallest. Keep (a) only if the owner picks it.

### N4. Legacy entries get their own matching rule with a different check

- **Citation:** Edge Cases: "It is matched by URL, client and user; when several saved connections match, the first in saved order is used."
- **Problem:** New entries match on id, URL and client and ignore the user. Legacy entries match on user and ignore the id. This costs an Alternative, two Risk rows and test cases, for entries that exist only across one upgrade of a developer preview.
- **Recommendation:** Keep it if cheap, but state one rule for which fields identify a connection and apply it to both branches.

### N5. High-level sections carry line-level facts

- **Citation:** Proposed Architecture, item 5: "because `localEdit()` treats `planned.rows[0]` as the plan's head row".
- **Problem:** Array indexes and base-commit line numbers (such as "Line 612 at the base commit" in Source Traceability) sit in sections meant for structure and data flow.
- **Recommendation:** Keep these in the Detailed Implementation Plan and leave the architecture section with the rule: the stored plan rows do not include the prefix.

### Checked and found sound

- The dispatch line in `src/extension.ts` forwards an argument with `root` whole.
- `reuses(true, …)` is always true, and `byTarget` only orders the saved connections.
- `key()` hashes system, client and BSP.
- `chooseApp()` asks nothing for a reused target, in Simulation and live.
- `chooseWriter()` takes the request from `reuse`, so it comes from the entry.
- `fixedMode` returns Incremental for every retry.
- No existing helper in `src/` matches a connection by URL and client for a history entry, so `connectionOf` is not a duplicate.
- A new headless `src/retry.ts` fits the module boundaries in `ARCHITECTURE.md` and the constitution.

## Inventive Catalyst (egm-inventive-catalyst, Mode: REVIEW), re-run

### Inventive Catalyst review: `specs/024-retry-pinned-to-journal/spec.md`

The core design is balanced: pinning by `Entry.id`, one pure resolver, and refuse-and-offer for a superseded run (OD-1a) resolve the "never switch silently" versus "don't strand the user" contradiction. I found no false compromise there. Five places accept a trade-off that is not forced; none is a Blocker.

### Finding 1: a pinned run dies with any edit of its connection

**Severity**: Major

**Affected scope**: Phase 1 step 5 (`connectionOf`), FR-003, Story 3, Phase 5 (TROUBLESHOOTING), Test Plan live sub-test (b).

**Citation**: Phase 1, "When `e.profile` is set: the profile with `id === e.profile`, `url === e.target.system` and `client === e.target.client`."

**False compromise**: the spec treats the connection id as the connection's identity. In this codebase it is not stable.

- `src/connections.ts:profileOf` gives every edited connection a new `randomUUID()`, and `manage()` drops the old one. The `dropKeys` comment says so: "replaced by an edit (which gives it a new id)".
- So a rename, a timeout or certificate change, or delete and re-add makes every new-format entry of that connection unresolvable for good.
- The refusal text is then false: "was removed or now points to another system or client".
- The Phase 5 TROUBLESHOOTING advice cannot work: "Add the connection again with the same address and client, then continue." A re-added connection gets a new id.
- Legacy entries survive the same edit, because they match by URL, client and user. New entries are more brittle than old ones.
- Live sub-test (b) sets `client` in stored state and keeps the id. The product never produces that state, so the test does not model a real edit.
- FR-009 then puts a **Continue Deployment** row that can only refuse on top of every plan of that target, until a `Verified` run replaces it.
- The palette lists the run as "removed connection", which also only refuses. At base the wizard could still reach such a run; the Risks row "Every open run is listed" does not cover this.
- The owner's execution plan (035-B, resolution rules) asks for id plus URL and client, and for refusal when "deleted or edited to another origin/client". A rename is neither, so the spec refuses more than the owner asked.

**Proposed resolution** (Beforehand Cushioning): treat the id as a hint.

- When no connection has the recorded id, fall back to the legacy rule the spec already defines (URL, client and user; first in saved order).
- Refuse only when that also finds nothing.
- Add a live sub-test that edits the connection through `manage()`, or at least replaces the id, and expects the retry to continue.
- Correct the TROUBLESHOOTING row.

**Secondary liabilities**:

- The first-match tie of Alternative 6 now also applies to new entries.
- An entry may continue under a connection the user re-created, so the user must still match. The confirmation names the target either way.
- This departs from the letter of the owner's id-and-URL rule, so it needs an OD entry.

### Finding 2: a refused click still voids the current preview

**Severity**: Major

**Affected scope**: FR-003, Phase 3 step 2, Proposed Architecture item 3.

**Citation**: FR-003, "MUST refuse with a warning and no further action"; Phase 3 step 2, "directly before `const r = await remembered(c, op, arg, root);` insert".

**False compromise**: the refusal is placed late in `run()` to reuse `root` and `canon`. That position is after two state changes.

- `c.planned = undefined` (first statement of `run()`).
- `forgetPreview(c, canon)` (runs for every argument without `review`).

A stale click therefore changes what the user can do next.

- Example: run 1 cancelled, run 2 verified, the user edits and previews, then clicks run 1's old notification.
- The warning says "Nothing was sent", which is true.
- But the preview's **Deploy** button now answers "The deployment plan changed. Review the files again." although nothing changed.
- A local edit undone no longer restores the preview rows.
- In the "another application" case, the innocent application's preview is the one voided.
- No test asserts that the preview survives a refusal.

**Proposed resolution** (Preliminary Action): keep a refusal free of side effects.

- For `op === "retry"`, compute `root` and `canon` and call `pinRun()` before `c.planned = undefined` and before `forgetPreview`.
- Let both run only once a pin exists.
- Add an assertion to "an old Continue Deployment of a run completed later asks nothing and sends nothing": a preview made before the click still deploys from its button.

**Secondary liabilities**:

- `run()` gains an ordering special case for retry, and a few lines against its 115 budget.
- A dismissed run picker (palette path) must be decided explicitly: does it void the preview or not.

### Finding 3: the entry omits the one target field that forces a question

**Severity**: Nit

**Affected scope**: Edge Cases "Description of a new BSP", Proposed Architecture item 3, FR-002.

**Citation**: Edge Cases, "The entry records no description; the rule of Proposed Architecture item 3 applies".

**False compromise**: FR-002 already widens `Entry` by `profile` and `canon`. The description is left out, then recovered from `sel<root>` when that happens to name the same BSP, and otherwise asked again.

- That is the only case where a pinned retry asks something other than its confirmation.
- It is also the only read of `sel<root>` left in a flow whose goal is to stop reading it.
- It hits exactly the reported scenario: a new BSP ZA cancelled before its first file, then work on ZB.

**Proposed resolution** (Preliminary Action): record `description` in the entry when the run starts. `remembered()` takes it from the pin, and falls back to today's rule only for legacy entries.

**Secondary liabilities**:

- One more optional `Entry` field, up to 60 characters of user text in workspace history. It is not a secret under constitution V.
- `seen` still comes from `sel<root>`.

### Finding 4: History's cap can drop an open run

**Severity**: Nit

**Affected scope**: Edge Cases "Entry gone from History", Assumptions.

**Citation**: Edge Cases, "History keeps the newest 100 entries. A button whose entry has been dropped is refused".

**False compromise**: the cap is taken as a law.

- History is one list for the whole workspace, so 100 later runs of other applications evict an open run of this one.
- This spec makes History the only record of what is partly deployed (palette list, FR-009 row, spec 026 status).
- The eviction is silent. The application then shows no incomplete run at all.

**Proposed resolution** (Segmentation): when trimming in `record()`, keep the newest 100 plus any entry that is the newest of its application and target and is open. The count is bounded by the number of distinct targets.

**Secondary liabilities**:

- `record()` would need a runtime import from `src/retry.ts`, which today imports only types from `deployment.ts`. Keep it cycle-free.
- History can slightly exceed 100.
- Legacy entries without `canon` group by root string.

### Finding 5: looking at an old run retargets the row buttons

**Severity**: Nit

**Affected scope**: Proposed Architecture item 4.

**Citation**: item 4, "`chooseApp()` writes the reused selection to `sel<root>` as for any run".

**False compromise**: a pinned retry no longer reads the target from `sel<root>`, yet still writes it before the user confirms.

- Example: the user clicks ZA's old notification, reads the confirmation and dismisses it.
- The Applications row buttons now reuse ZA, although the user's current work is ZB.
- The Problem Statement names this mechanism as the root cause: "overwrites, even a run the user cancels in the wizard".
- Spec 026 moves the write to after the plan. That is still before the confirmation, so the peek case stays.

**Proposed resolution** (Extraction): for a pinned retry, write `sel<root>` only when the upload starts, that is after the confirmation in `chooseWriter()`. The request is already written there.

**Secondary liabilities**:

- A second commit point beside the one spec 026 defines, so two rules to explain.
- After a dismissed pinned retry the row buttons and the rows on screen (the ZA plan) name different targets. Spec 026's status text must cover that.

### Checked and found sound

- Superseded handling (OD-1a) and its rejected alternatives.
- The `adopt()` path leaves a run open here, but spec 026 FR-006 closes it in the same release.
- The `localEdit()` rule and the `planned.rows` gap are declared and scheduled.
- `reuses(true, …)`, `byTarget` (orders, never filters) and `fixedMode` (retry is always Incremental, no mode question) behave as the Assumptions say.
- `key()` hashes system, client and BSP as the spec states.
- The dispatch line in `src/extension.ts` forwards an argument with `root` whole.
