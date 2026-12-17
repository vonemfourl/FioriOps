# Stage 7 · Critic Review · spec 024 (retry pinned to journal)

Target: `specs/024-retry-pinned-to-journal/spec.md`, FeatureRange lines 1–227 (before `## Detailed Implementation Plan`). Mode: uninterrupted, single pass, direct dispatch. Reviewers: egm-design (agents/design_critic.md, standard feature-spec-standard), egm-structural (agents/structural.md, standard feature-spec-standard), egm-style (agents/style.md). Each ran as a fresh headless Claude Code process (`claude -p`, Read/Grep/Glob only, no conversation history) with the GoldfishContext of Stage 5. All three completed.

## egm-design

### Review of spec 024 (Continue Deployment continues exactly one run), lines 1–227

**Verdict: no Blockers, 5 Majors, 5 Nits.** All five sections the standard requires are present, and the alternatives are argued with concrete trade-offs. The Majors are design gaps found by checking the spec against `src/` at the base commit; findings 1 and 2 should be fixed before the plan is built.

The base-commit claims I checked hold:

- `key()` hashes system, client and BSP only.
- `byTarget()` orders the connections and never filters them.
- `reuses(true, …)` is always true.
- The dispatch line is at `src/extension.ts:612`.
- History is newest first and capped at 100.

### Major

#### 1. Any edit of a connection makes its open run impossible to continue, and the message is false

- **Citation:** Requirements, FR-003: "names a connection that no longer exists with the same URL and client". Also Proposed Architecture item 2: "`connectionOf`: the saved connection an entry deploys with."
- **Problem:**
  - Every Edit gives the connection a new id. `profileOf()` sets `id: randomUUID()` (`src/connections.ts:140`), and the comment at `src/connections.ts:36-38` says an edit "gives it a new id".
  - The design matches a new entry by `profile` id first. After a rename, a timeout change or a new certificate path, no connection has that id, so the run is refused.
  - The warning then says the connection "was removed or now points to another system or client", which is untrue. FR-003's own wording (same URL and client still exist) says the run should continue.
  - The id never comes back, so the palette Retry lists the run as "removed connection" and refuses it too.
  - Legacy entries (matched by URL, client and user) survive the same edit, so new entries behave worse than old ones.
  - This is a regression: at base, the wizard lets the user pick the edited connection and the retry continues, because `key(target)` still matches.
  - Raising the timeout after an interrupted upload and then continuing is a likely path.
  - Story 3 scenario 2 can only be staged by writing `client` into global state with the id kept. The product never produces that state.
  - The planned TROUBLESHOOTING advice ("add the connection again with the same address and client") cannot work for a new entry.
- **Recommendation:**
  - Match by id when it exists. Otherwise fall back to URL, client and user for every entry, not only legacy ones.
  - Refuse only when no saved connection has the entry's URL and client.
  - Add a test that edits a connection through `manage()` (new id, same URL and client) and continues.
  - Add a Risks row for this.

#### 2. Specs 024 and 026 describe two different versions of 024

- **Citation:** Requirements, FR-006: "`isOpen` and `newestFor` in `src/retry.ts` are the only places that state this rule". Also Alternatives Considered item 7: "spec 026, in the same release, keys the row by the target's open run for every plan".
- **Problem:** Spec 026 (Assumptions, line 116; Architecture, line 138; FR-009, line 98) assumes something else:
  - `src/retry.ts` exports `continuable`, not `isOpen`, `newestFor` or `openFor`.
  - 026 defines its own `openFor` in `src/status.ts`.
  - `showPlan()` has a retry-only prefix `x.pin ? [continueRow(…), ...rows] : rows`, which 026 says it "replaces".

  That retry-only prefix is exactly what 024's Alternative 7 rejects. Built as written, 026 creates a second statement of the open-run rule, which contradicts the Goal "in one place, for every caller". The 024 statements about 026 are also false ("extends `isOpen`", "moves `localEdit()` to `openFor`").

- **Recommendation:** Fix the two drafts together before either is built. Either update 026 to the names and FR-009 of 024, or change 024's claims. State in 024 which module owns `openFor`.

#### 3. A refused click is not free of side effects, and can ask a question first

- **Citation:** Goals: "is refused before any sign-in, SAP request or question". Also FR-003: "MUST refuse with a warning and no further action".
- **Problem:** `pinRun()` is placed "right after the root and `canon` are known" (Architecture item 3). Two things in `run()` happen before that point:
  - **Preview voided.** `c.planned = undefined` (`src/deployment.ts:710`) and `forgetPreview(c, canon)` (line 730) have already run. A refused stale button voids the Deploy buttons of the preview on screen and drops the rows a local edit would restore. The view still shows them.
  - **Question asked.** When the action's `root` is no longer a workspace folder, `run()` asks "Choose the application" (lines 721-724; `pick()` always asks). The run is then refused as "another application". Review buttons have a guard for this case (lines 717-720); journal actions get none.
- **Recommendation:**
  - Resolve the pin before `forgetPreview` and before clearing `planned`, or state that a refusal voids the preview and say why.
  - Refuse an argument with `journal` whose `root` is not in `roots` without asking.
  - Add both cases to the tests.

#### 4. A run can stay "open" with no way to close it, and FR-009 makes that visible on every plan

- **Citation:** Requirements, FR-006: "`isOpen(entry)` holds (its result is not `Verified`)". Also FR-009: "MUST start with that run's **Continue Deployment** row".
- **Problem:**
  - A retry that finds every file already on SAP ends in `adopt()` (`src/deployment.ts:792-793`, `1531-1546`). It saves the baseline and writes no history entry, so the cancelled entry stays the newest for its target.
  - The same holds for a retry that ends "up to date" (lines 806-809), and for Use SAP Version as Baseline.
  - Under FR-009, every later preview of that target starts with **Continue Deployment**. Each click asks the baseline question again, and the palette Retry keeps listing the run.
  - The Non-Goals defer only the Use SAP Version as Baseline marker to spec 026. The retry-adopt path and the "up to date" path are not mentioned, and Risks has no row.
  - Between 024 and 026 landing, this is a new, permanent wrong row.
- **Recommendation:** Either close the run in this spec when a retry ends in `adopt()` or with nothing to upload (one field on the entry). Or add a Risks row and an Edge Case that names the interim behaviour and ties 024 and 026 to one release gate.

#### 5. A declined or stopped pinned retry still rewrites the remembered target

- **Citation:** Proposed Architecture item 4: "`chooseApp()` writes the reused selection to `sel<root>` as for any run".
- **Problem:**
  - `chooseApp()` writes `sel<root>` (`src/deployment.ts:1087-1100`) before the package check, the plan and the confirmation.
  - Take Story 1: the user clicks the old ZA button and declines. The folder's row buttons (Preview, Deploy) now target ZA, although the user's last choice was ZB.
  - That is the mechanism the Problem Statement criticises: "any later run of the same folder overwrites, even a run the user cancels".
  - On the package stop of FR-004, the message says "Nothing was uploaded", yet `sel<root>` has been rewritten with the new package.
  - The request kept in that write comes from the old `sel<root>` when package and connection match (lines 1093-1097), not from the entry.
  - Risks does not list any of this. The only mitigation is a parenthesis pointing to spec 026.
- **Recommendation:** For a pinned run, write `sel<root>` only after the confirmation is accepted, or at least after the package check. Otherwise add a Risks row, plus a test that fixes what `sel<root>` holds after a dismissed and after a package-stopped pinned retry.

### Nit

#### 6. FR-004 overstates what comes from the entry

- **Citation:** FR-004: "MUST take connection, BSP, package, source and transport request from the entry".
- **Problem:** Three cases contradict it:
  - **Source.** `config.source` wins over the reused source (`src/deployment.ts:943-946`), as the Edge Case "Source" admits.
  - **Request, live.** When SAP reports the BSP locked in another request, `chooseRequest()` returns that one, with no notice for a reused target (lines 322-334).
  - **Request, Simulation.** A transportable package always asks for the request (lines 1612-1618). Story 4 scenario 1's "the only question before the confirmation" therefore holds for `$TMP` only.
- **Recommendation:** Reword FR-004 to "proposes … from the entry", and list the three exceptions.

#### 7. The connection user is checked for legacy entries only

- **Citation:** Alternatives Considered item 6: "would deploy as the wrong user".
- **Problem:** That argument is used for legacy entries. An id match ignores `user`, although `Entry.target.user` is recorded.
- **Recommendation:** State the rule for a changed user, either way. This fits naturally into the fix for finding 1.

#### 8. The `printable()` claim covers one text only

- **Citation:** Risks & Mitigations: "pass `printable()`; no host, user or path is shown".
- **Problem:** Only the package stop uses `printable()`. The refusal warnings are built from `runName(e)`, which reads the BSP name from stored history without it. They rely on `plain()` in the adapter.
- **Recommendation:** Correct the row, or pass `runName` through `printable()`.

#### 9. Other views drop the run's action

- **Citation:** FR-009: "Every plan shown in Changes to Deploy by `showPlan()`".
- **Problem:** A pinned retry stopped by `cannotUpload()` (`src/deployment.ts:1361-1377`) or by `refuse()` shows rows without **Continue Deployment**. This is the same symptom FR-009 fixes for a dismissed confirmation.
- **Recommendation:** Name these as out of scope in Edge Cases, or prefix them too.

#### 10. Wording and a missing field

- **Citation:** Open Decisions: "refuse and offer **Continue Latest Deployment** (default, built)".
- **Problem:**
  - Nothing is built: the status is Draft and `src/` is unchanged.
  - The description of a new BSP is taken from `sel<root>` (Edge Case "Description of a new BSP"). This is the one place where a pinned retry still depends on the state the spec sets out to avoid.
- **Recommendation:** Say "default, planned". Consider recording `description` on the entry next to `profile` and `canon`.

## egm-structural

### Structural review: `specs/024-retry-pinned-to-journal/spec.md`, lines 1–227

Mode: REVIEW (the caller gave none). I found no Blocker; there are 5 Major findings and 7 Nits.

### What passes

- **Required sections:** all five areas of the standard are present as H2s: `## Problem Statement`, `## Goals & Non-Goals`, `## Proposed Architecture`, `## Alternatives Considered` and `## Risks & Mitigations`.
- **Alternatives rule:** seven alternatives, each with a technical or scope reason. None attributes a rejection to a maintainer.
- **Heading hierarchy:** one H1, thirteen H2s in range, and H3s only under `## User Scenarios & Testing` and `## Requirements`. No level is skipped.
- **Section order:** identical to sibling specs 025 and 026.
- **Tables:** both tables in range are well formed. The Source Traceability count is correct: 27 rows, split 21 / 1 / 2 / 2 / 1.
- **Numbering:** FR-001 to FR-009 and SC-001 to SC-003 have no gaps or duplicates.
- **Citations:** every `src/file:function` citation I checked exists at the base commit, including the dispatch line at `src/extension.ts:612`. Both ADR paths exist. The source labels in the traceability table match real headings in the owner's documents.

### Major

#### M1. The target and spec 026 describe different interfaces for the same module

- **Scope:** `### Functional Requirements` (FR-006, FR-009), `## Goals & Non-Goals`, `## Alternatives Considered` item 7.
- **Quote:** "`isOpen` and `newestFor` in `src/retry.ts` are the only places that state this rule; `openFor`, `openRuns`, the superseded check of `resolvePin` and the row of FR-009 are built on them. Spec 026 extends `isOpen` and moves `localEdit()` to `openFor`."
- **Problem:** spec 026's Assumptions (line 116) say spec 024 delivers `sameApp`, `continuable`, `openRuns`, `resolvePin`, `runName` and "the retry-only prefix `x.pin ? [continueRow(…), ...rows] : rows` in `showPlan()` (spec 024, FR-009)".
  - Spec 026 never mentions `isOpen` or `newestFor`.
  - Spec 026 defines `openFor` itself (line 138), although the target says it already exists.
  - The pin-only prefix spec 026 expects is the design the target rejects in Alternative 7.
- **Recommendation:** make the two specs agree on the names and on the FR-009 shape. Either update spec 026 to the target's vocabulary, or note here that spec 026 must be re-based. One of the two is stale.

#### M2. The user stories do not share one template

- **Scope:** `### User Story 2` to `### User Story 5`.
- **Quote:** "### User Story 3 - A retry whose connection changed is refused (Priority: P2)", followed directly by "**Acceptance Scenarios**:".
- **Problem:** only Story 1 has a narrative, "**Why this priority**" and "**Independent Test**". Story 2 has a narrative only. Stories 3, 4 and 5 have none of the three, so the P2 and P3 priorities are stated with no reason and no test pointer.
- **Recommendation:** give each story the same three fields. One sentence each is enough, with the test name from the Test Plan as the Independent Test.

#### M3. A goal of the spec sits in Non-Goals and is missing from Goals

- **Scope:** `## Goals & Non-Goals`.
- **Quote:** "This spec adds the journal id to the rows that already exist, and starts every plan shown for a target with an open run with a pinned **Continue Deployment** row (FR-009)."
- **Problem:** FR-009 is new visible behaviour with its own requirement, risk row and probe check. It appears only inside a Non-Goals bullet about spec 026. A reader of the Goals list will not learn of it.
- **Recommendation:** add a Goals bullet for FR-009. Keep only the spec 026 boundary in Non-Goals.

#### M4. One refusal has no text and no scenario in the feature range

- **Scope:** `### Functional Requirements` (FR-003), `### Edge Cases`, `### User Story 1`.
- **Quote:** "MUST refuse with a warning and no further action when the entry is missing, belongs to another application, is replaced by a later entry for the same application and target, is resolved, or names a connection that no longer exists".
- **Problem:** four of the five reasons have their message quoted in a story or an edge case. The "is resolved" case does not. Its text ("This deployment was already completed. Nothing was sent.") appears only in Phase 1 step 5, outside the range. The refusal set is not symmetric.
- **Recommendation:** add an edge case or a Story 1 scenario for an entry that is itself `Verified` and newest, with its text.

#### M5. Acceptance points to a section outside the feature range without naming the test

- **Scope:** `### User Story 1`, `## Success Criteria` (SC-001), `## Risks & Mitigations`.
- **Quotes:** "the Simulation case in `test/commands.test.cjs` named in the Test Plan"; "The new cases … named in the Test Plan pass"; "Phase 3 budgets".
- **Problem:** the feature part cannot be checked on its own. The traceability table already carries the test names, so the detail exists but not where the criterion is stated.
- **Recommendation:** name the test in the Independent Test line, for example "Continue Deployment of a cancelled run on one BSP never continues another". In SC-001, list the test names or link the `### Test Plan` heading.

### Nit

#### N1. Given/When/Then is not kept

- **Scope:** `### User Story 2` scenarios 1–2, `### User Story 3` scenario 3, `### User Story 4` scenarios 2–4.
- **Quote:** "The Applications context menu **Retry Interrupted Deployment** behaves as the palette for its folder (its row carries no journal id in this spec)."
- **Problem:** that scenario is prose. The others listed have no When.
- **Recommendation:** rewrite each as Given/When/Then.

#### N2. A scenario is filed under the wrong story

- **Scope:** `### User Story 3` scenario 3.
- **Quote:** "**Given** a pinned retry where SAP now reports another package for the BSP".
- **Problem:** the story heading is about a changed connection. This scenario is the package check of FR-004, which comes after SAP is read and raises an error, not a warning.
- **Recommendation:** move it to its own story or to Story 5, or widen the Story 3 title.

#### N3. The Mermaid labels may not render as written (not verified; I cannot render)

- **Scope:** `## Proposed Architecture`, the diagram.
- **Quotes:** `R["remembered(): sel<root>"]`; `A["Continue Deployment\n{root, journal}"]`.
- **Problem:** `<root>` inside a label can be read as an HTML tag and dropped. `\n` is not a line break in every Mermaid version.
- **Recommendation:** use `sel&lt;root&gt;` and `<br/>`. `ARCHITECTURE.md` avoids both constructs.

#### N4. The diagram shows `modeOf()` only on the retry path

- **Scope:** `## Proposed Architecture`, the diagram.
- **Quote:** `R --> S2["chooseSystem / chooseApp"] --> PL`.
- **Problem:** `modeOf()` runs for every operation at the base commit. The two branches of the diagram are not parallel.
- **Recommendation:** route both branches through one `modeOf` node, or label the retry node as the pinned variant.

#### N5. SC-002 is one long paragraph that mixes the criterion with base-commit history

- **Scope:** `## Success Criteria`.
- **Quote:** "Acceptance is per `PASS` line, not the `--assert` exit code".
- **Problem:** the criterion is hard to find. SC-003 has the same pattern with its parenthesis on headroom warnings.
- **Recommendation:** keep the criterion as the first sentence. Move the base-commit results into sub-bullets, or leave them in the traceability row that already repeats them.

#### N6. The traceability summary uses words the Status column does not

- **Scope:** `## Source Traceability`.
- **Quote:** "1 partly covered and fixed, 2 missing and added … 1 belongs to spec 025".
- **Problem:** the column says "Partly → fixed", "Missing → added" and "Not this spec". The counts are right; only the labels differ.
- **Recommendation:** use the column's labels in the summary sentence.

#### N7. "Built" under a Draft status

- **Scope:** `## Open Decisions`.
- **Quote:** "One owner preference, with the default built" and "(default, built)".
- **Problem:** the header says "**Status**: Draft" and nothing in `src/` has changed.
- **Recommendation:** write "default, planned", or "the default the plan builds".

## egm-style

### Style Goldfish review: `specs/024-retry-pinned-to-journal/spec.md`, lines 1-227 (Mode: REVIEW)

No Blockers. 8 Major, 9 Nit. Every Major is a claim that does not match its evidence (the source at `e1d65b9`, spec 026 as drafted, or another section of the same spec).

### Major

#### M1. Claims about spec 026 that spec 026 does not back

- **Citation**:
  - Non-Goals: "spec 026 adds that marker to the one predicate defined here (`isOpen`)" and "spec 026 moves `localEdit()` to `openFor()`"
  - FR-006: "Spec 026 extends `isOpen` and moves `localEdit()` to `openFor`."
  - Alternatives Considered 7: "spec 026, in the same release, keys the row by the target's open run for every plan"
- **Problem**: Spec 026 as drafted says something different on each point.
  - It never names `isOpen` or `newestFor` (0 matches).
  - Its Assumptions list the 024 exports as `sameApp`, `continuable`, `openRuns`, `resolvePin`, `runName`.
  - It defines its own `openFor` in `src/status.ts`, built on `continuable`.
  - It describes 024's FR-009 as "the retry-only prefix `x.pin ? [continueRow(…), ...rows] : rows`", which is the form Alternative 7 here rejects.
- **Recommendation**: CALIBRATE. Either update spec 026 to the names and FR-009 form defined here, or reduce these sentences to what this spec owns ("`isOpen` is the single predicate; later specs extend it there"). Drop statements about what 026 "does" until the two drafts agree.

#### M2. "One rule, one place, every caller" contradicts the `localEdit()` carve-out

- **Citation**:
  - Goals: "One rule decides which run of an application and target is open (FR-006), in one place, for every caller."
  - FR-006: "`isOpen` and `newestFor` in `src/retry.ts` are the only places that state this rule"
- **Problem**: Non-Goals and Risks say `localEdit()` "keeps its own rule for its row (newest entry by root string, any target) until spec 026". So after this spec there are two rules and one caller outside the shared one.
- **Recommendation**: CALIBRATE. "…for every caller except `localEdit()`, which keeps its rule until spec 026."

#### M3. FR-004, Goal 3 and the Architecture "Principle" are absolute; the spec lists exceptions elsewhere

- **Citation**:
  - FR-004: "A pinned retry MUST take connection, BSP, package, source and transport request from the entry."
  - Goals: "comes from the journal entry, never from `sel<root>`"
  - Proposed Architecture 3: "everything that identifies the target (connection, BSP, package, source, request) comes from the entry"
- **Problem**: Two exceptions are stated in other sections.
  - Edge Cases "Source": `fdm.config.json` can set another source, and the run becomes a preview. `chooseSystem()` reads `config.source` before the reused source.
  - Story 5 scenario 2: a released request is asked again.

  A MUST with unstated exceptions cannot be tested as written.

- **Recommendation**: CALIBRATE. Name the two exceptions in FR-004 itself. Rename Story 5 ("…does not retarget…") so it does not suggest the request is kept.

#### M4. "No question" claims are wider than the behaviour

- **Citation**:
  - FR-003: "before reading `sel<root>`, signing in, reading SAP or asking anything"
  - Goals: "asks nothing when it has none"
  - Proposed Architecture 3: "(no question is asked for a reused target)"
  - Diagram node: "chooseSystem / chooseApp (no questions)"
- **Problem**: Four cases ask something.
  - Story 4 scenario 3 asks the application first ("no question is asked after the application").
  - Edge Cases "Description of a new BSP" says the description box can be asked in `chooseApp()`.
  - A live pinned retry can ask for sign-in in `chooseSystem()`.
  - `run()` asks "Choose the application" when `arg.root` is not among the workspace roots. A pinned button for a folder since removed from the workspace therefore gets one question before any refusal. The spec leaves that line unchanged and does not list the case under Edge Cases.
- **Recommendation**: CALIBRATE. State each claim with its scope: "no target question", "nothing after the application", "when `root` is an open folder". Add the removed-folder case to Edge Cases or exclude it explicitly.

#### M5. "(default, built)" claims work that does not exist

- **Citation**: Open Decisions: "One owner preference, with the default built" and "(default, built)"
- **Problem**: Status is Draft and `src/` is unchanged. "Built" reads as implemented. The lead-in "None that block the plan" followed by one decision also muddles whether the owner has to act.
- **Recommendation**: CALIBRATE. "One decision for the owner; the plan specifies option (a)."

#### M6. Risk row describes an outcome that does not follow from the rule it cites

- **Citation**: Risks & Mitigations: "its pinned row can then be refused as replaced"
- **Problem**: `localEdit()` shows the row only when the newest entry of the root is not `Verified`. That entry is also the newest of its own target, so it is not replaced when the row is built. The reachable effect of the "any target" rule is different: when the newest entry of the folder is `Verified` on one BSP, an open run on another BSP gets no row. The text does not say when a refusal would occur.
- **Recommendation**: CALIBRATE. State the real consequence (no row for an open run on an older target until spec 026), or give the sequence that produces the refusal.

#### M7. Alternative 7's rejection rationale is contradicted by the plan

- **Citation**: Alternatives Considered 7: "would thread a field through `Known`, `Before` and `ShowIn` only to remove it"
- **Problem**: Proposed Architecture 3 has `remembered()` return the pin and `modeOf()` read it, so the pin travels through `Known` and `Before` in the chosen design too. Only `ShowIn` is spared.
- **Recommendation**: CALIBRATE. "would add the pin to `ShowIn` only to remove it."

#### M8. "A retry is always Incremental" contradicts the Source edge case

- **Citation**: Assumptions: "A retry is always Incremental (`src/flow.ts:fixedMode`)."
- **Problem**: `fixedMode` returns "Incremental", but `modeOf()` then turns a retry with a switched source into "Preview". Edge Cases "Source" says exactly that ("shows a preview first and uploads nothing").
- **Recommendation**: CALIBRATE. "`fixedMode` gives a retry Incremental; a changed source turns it into a preview (`modeOf`)."

### Nit

#### N1. Terms with two meanings

- **Citation**:
  - Goals: "an entry that is resolved"
  - Problem Statement: "deploys to the wrong application"
  - Goals: "The target of a pinned retry (connection, client, BSP, package, source, request)"
  - Assumptions: "`key(target)` hashes system, client and BSP only"
- **Problem**:
  - "Resolved" means `Verified` in Goals and FR-003, the Use-SAP-Version marker of spec 026 in Non-Goals, and "completed" in the user texts.
  - "Application" is the local folder nearly everywhere (`sameApp`, "belongs to another application") but the BSP in the Problem Statement.
  - "Target" is six fields in Goals and three in FR-006.
  - "Replaced" and "superseded" alternate, as do "run", "entry" and "journal". The Continue Deployment row is also called "action", "tree action" and "prefix".
- **Recommendation**: Fix one word per concept in a short glossary line. For example: "completed" for `Verified`, "replaced" throughout, "application" for the folder and "BSP" for the SAP side, "target key" for the triple.

#### N2. Problem Statement contradicts itself about the button

- **Citation**: Problem Statement: "under a button that names a different one"
- **Problem**: Two sentences earlier: "None of the three says which run it continues." The button reads "Continue Deployment"; the notification text names the BSP.
- **Recommendation**: "under a notification that names a different BSP."

#### N3. "even a run the user cancels in the wizard" is wider than the source

- **Citation**: Problem Statement: "which any later run of the same folder overwrites, even a run the user cancels in the wizard"
- **Problem**: `sel<root>` is written at the end of `chooseApp()`. A run dismissed at the system, source, package or BSP question does not overwrite it.
- **Recommendation**: CALIBRATE. "even a run dismissed after its target was chosen."

#### N4. Two smaller claims about existing behaviour need narrowing

- **Citation**:
  - Assumptions: "`key(target)` hashes system, client and BSP only (`src/core.ts:key`)"
  - SC-002: "it checks only that no question is asked"
- **Problem**:
  - `key` hashes `[system, client, bsp, root]`; root defaults to `""`.
  - Probe check `035-B.1` also requires the newest History entry to be `Verified`.
- **Recommendation**: CALIBRATE. "`key(target)` without a root…" and "checks only that run 2 is Verified and no question is asked".

#### N5. Requirements carry narrative that belongs elsewhere

- **Citation**:
  - FR-009: "At the base commit a dismissed retry confirmation leaves only the plan rows"
  - SC-002: "At the base commit `035-B.1` already prints `PASS`"
- **Problem**:
  - FR-009 mixes the rule with base-commit history, a probe id and a forward reference.
  - FR-006 mixes the rule with function names and a 026 note.
  - SC-002 is one paragraph holding the criterion, the `--assert` caveat, three base-state results and a retention rule. The traceability row for Script 2 repeats the base states.
- **Recommendation**: RELOCATE. Keep one MUST sentence in each FR. Move base-commit facts to the Test Plan or the traceability note. Split SC-002 into criterion, then caveat.

#### N6. A Non-Goal states in-scope work

- **Citation**: Non-Goals: "This spec adds the journal id to the rows that already exist, and starts every plan shown for a target with an open run with a pinned **Continue Deployment** row (FR-009)."
- **Problem**: That is a goal. No Goals bullet covers FR-009.
- **Recommendation**: Add a Goals bullet for FR-009. Leave only "status texts: spec 026" under Non-Goals.

#### N7. SC-001 parses two ways

- **Citation**: Success Criteria: "pass and fail at the base commit for the reason stated there"
- **Recommendation**: "pass after the change; at the base commit each fails for the reason stated there."

#### N8. Informal or loose wording

- **Citation**:
  - Problem Statement: "when the user guessed the target wrong"
  - Story 1: "is one click from a wrong deployment"
  - FR-007: "because it comes after SAP was read"
  - Source Traceability: "never the host (FR-007)"
  - Story 5: "the summary names the file's deviation"
  - Risks: "The refusal says the run belongs to another application"
- **Problem**:
  - The base warning also appears when nothing is open at all, not only on a wrong guess.
  - "One click from" is figurative.
  - The FR-007 reason does not explain why an error and not a warning.
  - FR-007 covers refusals; the picker text is governed by `runItem` (Architecture item 2).
  - "Summary" is not defined in this spec.
  - For a legacy entry under another spelling of the same folder, "belongs to another application" is untrue for the user, and the row does not say so.
- **Recommendation**:
  - Problem Statement: "when the chosen target has no open run".
  - Story 1: "the next click on **Continue** deploys to the other BSP".
  - FR-007: state the actual reason or drop the clause.
  - Source Traceability: cite `runItem`.
  - Story 5: name where the summary appears.
  - Risks: note the message is inaccurate in that case.

#### N9. Story format is uneven

- **Citation**:
  - User Story 3: heading followed directly by "**Acceptance Scenarios**:"
  - Story 4, scenario 4: "behaves as the palette for its folder"
  - Story 2, scenario 1: "**Given** a cancel, **Then** the first row's `args` are"
- **Problem**:
  - Stories 3, 4 and 5 have no narrative, no "Why this priority" and no "Independent Test".
  - Story 2 has a narrative but neither of the other two.
  - Story 4 scenario 4 is not Given/When/Then.
  - Story 2 scenarios 1 and 2 have no When.
- **Recommendation**: Give every story the three parts Story 1 has, or drop them from Story 1. Rewrite the three scenarios in full form.

### Checked and found accurate (no finding)

- The Input quote matches the owner's review.
- `stopped()`, `cancelRows()` and `localEdit()` pass `{ label: "", root }`, and `modeOf` looks up by the current target.
- The dispatch line is at line 612 of `src/extension.ts`.
- History keeps 100 entries, newest first.
- `reuses(true, …)` is always true.
- `byTarget` and `byClient` only reorder connections.
- `Row.review` is the precedent Alternative 3 cites.
- The `Profile` fields match the legacy tie rule.
- `factory/lengths.cjs` lists functions strictly over the limit.
- Spec 025 SC-002 names `035-C.2`, `.6` and `.7`.
- The traceability counts add up: 27 rows, split 21/1/2/2/1.

Not verified (read-only, nothing was run): the function line counts and the meta-gate headroom warnings in SC-003, and the base-commit PASS/FAIL states of the probe.
