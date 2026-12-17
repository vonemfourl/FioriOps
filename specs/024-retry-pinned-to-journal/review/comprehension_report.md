# Stage 6 · Comprehension Test · spec 024 (retry pinned to journal)

Target: `specs/024-retry-pinned-to-journal/spec.md` (working tree after the Stage 5 findings were applied; 365 lines). Split at `## Detailed Implementation Plan` (line 228): FeatureRange 1–227, DetailedRange 228–365. Reviewer: egm-comprehension, run as a fresh headless Claude Code process (`claude -p`, Read/Grep/Glob only, no conversation history), with no GoldfishContext and no document standard. Completed.

## Reviewer output

Mode: REVIEW. I read the target alone. No Blocker: both ranges can be paraphrased. There are 9 Major and 7 Nit findings.

---

## FeatureRange (lines 1-227)

### What this proposes

Every **Continue Deployment** button or row will carry the id of the one history entry ("journal") it continues, and a retry continues that entry or refuses. The retry's target (connection, client, BSP, package, source, transport request) comes from that entry, not from the last remembered selection `sel<root>`. A stale action is refused with a warning before any sign-in, SAP request or question; a replaced run's refusal offers **Continue Latest Deployment**. **Retry Interrupted Deployment** without an id lists the application's open runs: none warns, one continues, several asks which. Every plan shown for a target with an open run starts with a pinned **Continue Deployment** row.

### How the existing system works, per this document

A cancelled or interrupted deployment leaves the application partly updated on SAP. Three places offer **Continue Deployment**: the cancel notification, the cancel rows in Changes to Deploy, and a row after a local edit. All three pass only the folder (`root`). The retry rebuilds its target from `sel<root>`, which any later run of the same folder overwrites, and `modeOf` then continues the newest history entry of that target. An old button can therefore open the confirmation of another BSP, client or run. From the Command Palette, the retry asks the whole wizard and only then says there is nothing to continue. History keeps the newest 100 entries, newest first, and a retry is always Incremental.

### Findings

**F1. Major. The document never says when a history entry is written or changed.**

- Citation: Goals, "a retry continues that entry or nothing"; User Story 2, "**When** the run's notification button is clicked and its confirmation dismissed".
- Problem: "Continues that entry" reads as if the entry is updated. The Test Plan implies the opposite ("retry (pinned to run 1) cancelled again → run 2"): a started retry writes a new entry, and the old one stays cancelled and becomes "replaced". Story 2 scenario 3 only works if a dismissed confirmation writes no entry. None of this is stated, and the superseded rule (FR-003, FR-006) depends on it.
- Recommendation: Add an entry-lifecycle paragraph to Assumptions. It should say when an entry is created, which result values it can take, whether a retry updates the entry or writes a new one, and that a dismissed confirmation writes nothing.

**F2. Major. "Open" has five names, and the user texts do not match the rule.**

- Citation: FR-006, "`isOpen(entry)` holds (its result is not `Verified`)"; Goals, "an entry that is resolved"; User Story 4, "No interrupted or cancelled deployment for freestyle."
- Problem: The document uses resolved, unresolved, completed, `Verified`, open and unfinished for one concept. The result values (`Cancelled`, `Interrupted`, `Failed`, `In progress`) are listed only in Phase 4 of the DetailedRange. By the rule, a `Failed` run is open, yet the Problem Statement and the warning speak only of "interrupted or cancelled". The document also does not say how an `In progress` entry of a deployment that is still running differs from one left by a crash, or whether two runs can overlap.
- Recommendation: Define the result values once, and define "open" and "resolved" in terms of them. Say whether `Failed` is meant to be continuable. Say what stops a retry of a run that is still executing.

**F3. Major. "Target" has two meanings.**

- Citation: Goals, "The target of a pinned retry (connection, client, BSP, package, source, request)"; Assumptions, "`key(target)` hashes system, client and BSP only".
- Problem: In the Goals and in Proposed Architecture item 3, the target is six things. In FR-003, FR-006 and FR-009, "the same target" means system, client and BSP. A reader cannot tell which one "replaced by a later entry for the same application and target" means until the Assumptions section. The shapes of `Entry`, `Entry.target` and `Selection` are never listed, although the plan reads their fields.
- Recommendation: Define "target" once near the top as system, client and BSP, and use another word for the full six-part set. Add the field lists of `Entry`, `Target` and `Selection` to Key Entities.

**F4. Major. The Source edge case does not connect to FR-004.**

- Citation: Edge Cases, "a retry whose source differs from the unfinished run shows a preview first and uploads nothing"; FR-004, "MUST take connection, BSP, package, source and transport request from the entry".
- Problem: If the source always comes from the entry, I cannot work out how the retry's source can differ from the unfinished run's. The document does not say which source the preview uses, or how the user then continues the run. The rule lives in an ADR that is only named.
- Recommendation: State in two sentences what a pinned retry does when `fdm.config.json` names another source: which source is planned, what is shown, and what the user's next step is.

**F5. Major. An edited user is checked for old entries but not for new ones.**

- Citation: FR-003, "names a connection that no longer exists with the same URL and client"; Alternatives Considered item 6, "would deploy as the wrong user".
- Problem: Legacy entries are matched by URL, client and user, because a wrong user is treated as unacceptable. New entries are matched by connection id, URL and client. The document does not say what happens when the user of a saved connection is edited after the cancel. As written, the retry would continue as the other user. I cannot tell whether that is intended.
- Recommendation: Say whether a changed user is a refusal reason for entries with a connection id, and give the reason either way.

**F6. Major. The Risk row on `localEdit()` describes a case I cannot construct.**

- Citation: Risks & Mitigations, "its pinned row can then be refused as replaced".
- Problem: The row pins the newest entry of the folder, whatever its target. The newest entry of a folder is also the newest entry of its own target, so by the document's rules it cannot be replaced at the moment it is shown. The text does not say whether the risk is only a row left on screen (as with every row) or a difference between the root string and `canon`.
- Recommendation: Name the concrete sequence that leads to this refusal, or drop the row if it is only the general stale-row case.

**F7. Major. Acceptance depends on material the reader cannot find.**

- Citation: Success Criteria, "the probe is not kept in the repository"; Success Criteria, "The owner's meta-gate `review-zero-rework-gate.cjs --assert` reports 0 failures".
- Problem: SC-002 and part of SC-003 rest on scripts kept outside the repository, with no location given. Other unexplained or unlinked items:
  - "finding R2", "job 035-B", "R3" and "R9";
  - "the zero-rework execution plan", "master prompt", "Script 2" and "Script 7";
  - "headroom warnings" and "the transport-gate patch";
  - specs 025 and 026, which carry part of the behaviour and are cited by number only.
- Recommendation: Add a short "References" list that says, for each external document and script, what it is and where it lives. Link specs 025 and 026. State that SC-002 can only be checked by the owner, if that is the case.

**F8. Major. Three function-length numbers appear without saying what each one gates.**

- Citation: Success Criteria, "no function exceeds 150 lines and"; Target Scope & File Boundary, "None of the modified functions reaches 120"; Phase 6, "`node factory/lengths.cjs 120`".
- Problem: SC-003 uses 150 and 115. The Detailed plan uses 120 as the trigger for extraction and as the handoff listing, 115 as the budget, and 40 as a listing argument. A reader cannot tell which number is a hard gate, which is a budget, and why they differ.
- Recommendation: Add one sentence: 150 is the gate in `factory/checks.sh`, 115 (or 120) is this job's budget, and the argument of `lengths.cjs` is only the listing threshold. Use one budget number throughout.

**F9. Nit. One command has three names, and nothing says so outright.**

- Citation: Edge Cases, "Only `fdm.retry` reads `journal`."
- Problem: **Continue Deployment**, **Retry Interrupted Deployment** and `fdm.retry` appear to be one command under different labels. The reader has to infer that from Phase 1.
- Recommendation: Say it once in the Problem Statement.

**F10. Nit. Project and code terms are used without a one-line definition.**

- Citation: FR-004, "MUST stop the run with a `Shown` error"; User Story 5, "the summary names the file's deviation"; FR-009, "(preview, dismissed confirmation, blocked run, retry)".
- Problem: The following are not defined:
  - domain and UI terms: Simulation versus live, Full, Incremental, Preview, "plan", "blocked run", "the summary", "the incomplete status", "row buttons" and "the file values last seen";
  - code names: `Shown`, `ensure()`, `Ctx.planned.rows`, `Known`, `Before`, `ShowIn`, `review` ids, and `systems` and `known` in the last Assumption.
- FR-007's reason for the `Shown` error ("because it comes after SAP was read") does not explain why reading SAP turns a warning into an error.
- Recommendation: Add a short glossary, and one sentence on how a `Shown` error differs from a warning for the user.

**F11. Nit. Several words are used for the same thing, and "system" for three things.**

- Citation: Edge Cases, "They can differ only in name, system id, timeout or certificate, never in system, client or user."
- Problem: Connection, profile, saved connection and saved profile are one thing. Application, folder and root are another. Run, entry and journal are a third. "System" means the URL in `target.system`, the SAP system id, and a wizard question.
- Recommendation: Pick one word per concept and note the code name once.

**F12. Nit. "No questions" conflicts with the description box.**

- Citation: Edge Cases, "else the description box is asked as for any new BSP"; Proposed Architecture diagram, "chooseSystem / chooseApp (no questions)".
- Problem: Item 3 also says "no question is asked for a reused target". The Goals say the palette retry "asks nothing when it has none", while Story 4 scenario 3 still asks for the application.
- Recommendation: List the questions a pinned retry may still ask: application (palette only), description of a new BSP, transport request, confirmation.

**F13. Nit. One refusal text is missing from the FeatureRange.**

- Citation: FR-003, "is resolved, or names a connection".
- Problem: The text for a resolved entry ("This deployment was already completed. Nothing was sent.") appears only in Phase 1 `resolvePin` rule 4. The document also does not say how an action can point at a `Verified` entry at all, which goes back to F1.
- Recommendation: Add an Edge Case with the text and the sequence that reaches it. If no action created by this spec can reach it, say it is defensive.

---

## DetailedRange (lines 228-365)

### What this proposes

The plan runs in six phases. Phase 1 adds the `journal` field to `Row`, adds `profile` and `canon` to `Entry`, adds two row builders, and creates a pure module `src/retry.ts` with the open-run rule and `resolvePin`. Phase 2 adds tests that must fail first. Phase 3 adds `pinRun()` to `run()`, builds the remembered selection from the pinned entry, checks the package after SAP is read, pins `modeOf()`, puts the id on the notification and rows, and prefixes every plan with the open run's row. Phases 4 to 6 update existing tests and one trace, update five documents, and run the gates and probes.

### How the existing system works, per this document

`run()` calls `remembered()`, then `chooseSystem()` and `chooseApp()`, then `modeOf()`, then planning and `showPlan()`. `remembered()` reads `sel<root>` only when the command argument has a `root`. For a retry, `modeOf()` searches History for the entry of the current target and warns when there is none. `chooseRequest()` reuses a remembered transport request only while it is still modifiable. `localEdit()` finds its run as the newest entry with the same root string. `activate()` forwards a command argument only when it has `root`.

### Findings

**F14. Major. Phase 3 step 8 may change behaviour that the Non-Goals say is unchanged.**

- Citation: Phase 3, "the `retry` rows become `!pv && last && isOpen(last) ? [resumeRow(root, last)] : []`"; Goals & Non-Goals, "This spec only adds the journal id to that row".
- Problem: The step does not show the expression at the base commit, so a reader cannot tell whether `isOpen(last)` is a new condition. The budget drops from 99 to about 88 lines, which suggests more than a field was added. `pv` is not explained.
- Recommendation: Quote the base condition and state whether the row appears in exactly the same cases as before. Say what `pv` is.

**F15. Nit. Two Test Plan headings contradict rows under them.**

- Citation: Test Plan, "Guards (pass at base and must keep passing)."; Test Plan, "(b) passes at base (guard)."
- Problem: The Guards table includes the `cancelRows` case in `test/flow.test.cjs` that checks the journal id. It cannot pass before the parameter exists. The failing-first table is headed "each fails at the base commit" but contains a sub-test that passes at base.
- Recommendation: Move the `cancelRows` case to the failing-first table and sub-test (b) to the Guards table, or reword the headings.

**F16. Nit. Placeholders and the base commit are introduced late or not at all.**

- Citation: Phase 2, "record the failures and their messages in `factory/jobs/<job>/` per the factory rules"; Test Plan, "each fails at the base commit `e1d65b9`".
- Problem: `<job>` and `<probes>` are never resolved. "The factory rules" and "the job's `ui` surface" are not explained or linked. The base commit hash appears only in the Test Plan, although "the base commit" is used from line 108 on.
- Recommendation: Name the job folder and give the base commit hash in the header. Link or summarise the factory rules that Phases 2 and 6 rely on.
