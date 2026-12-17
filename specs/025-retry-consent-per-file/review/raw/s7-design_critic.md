# Stage 7 (Critic): design_critic on spec 025, lines 1-215

Persona: Design Critic Goldfish (Mode: REVIEW). Standard: feature-spec-standard. Scope: `specs/025-retry-consent-per-file/spec.md` lines 1-215 (before "## Detailed Implementation Plan"). I checked claims against `src/core.ts`, `src/deployment.ts`, `src/flow.ts` and `test/core.test.cjs` at HEAD `caf4d05`.

**Verdict: Needs revision.** The required sections are all there (problem, goals and non-goals, architecture, alternatives, risks). The overlay design is sound for the first retry, and I confirmed it against `plan()`'s conflict rule (`src/core.ts:68`). The carry-forward rule for later retries has a problem. It reopens R3 for files that the first retry found already written. It also contradicts the "Files not in the project" edge case. The mixed-conflict warning is underspecified.

Counts: Blocker 0, Major 3, Nit 4.

---

## Finding 1: Dropping already-written approvals reopens R3 on the next retry

- **Severity**: Major
- **Citation**: Edge Cases, "Several retries": "carries forward the approvals that still hold (rule 2), adds the ones it asked for itself, and drops the ones already written." Proposed Architecture step 1: "plus every `consent.held` entry of the continued run". In the step 2 pseudocode, a rule-1 path (`l === a.intended`, `r === l`) is neither `changed` nor `held`.
- **Problem**: A cancelled run never updates the baseline. `record()` (`src/deployment.ts:1700-1800`) saves only the history entry. `deployed()` alone advances the base. Take this case:
  - A Full approves X→L and writes L, then is cancelled before the other files.
  - Retry 1 classifies the file under rule 1. It uploads nothing for it and leaves it out of its new entry's `approved`.
  - Retry 1 is cancelled again.
  - A colleague restores B on SAP.
  - Retry 2 plans this file against the old baseline B. SAP holds B, the project holds L, so there is no conflict and L is uploaded over the colleague's B.

  This is exactly the R3 scenario (Input line: "a colleague restored B. Retry queued L with zero conflicts"), one retry later. None of the acceptance scenarios cover a second retry.
- **Recommendation**: Do not drop rule-1 approvals while the run chain is unverified. Carry them forward as `{ before: intended, intended }`. For an already-written file, SAP's value that the user knowingly accepts is now L. The overlay then turns L→B into a conflict under the existing rule. Add a two-retry acceptance scenario: written by the cancelled run, retry cancelled, colleague restores B, retry blocks. Also consider stating as a known limit (Risks table) that a non-approved file the cancelled run already wrote has the same "colleague reverts to the baseline" blind spot. The journal's `completed` list with the planned digests could close that the same way.

## Finding 2: Approvals for files missing from the project are lost after one retry, which contradicts the edge case

- **Severity**: Major
- **Citation**: Edge Cases, "Files not in the project": "The same holds for an approved file the user deleted locally after the confirmation: nothing is written for it, it stays on SAP, and it blocks only when SAP changed it since." The step 2 pseudocode reads `else if l === a.intended && r === a.before → held` and, for legacy entries, `before[n] = h; if local has n → changed`.
- **Problem**: Three cases are neither `changed` nor `held`, so step 1 does not record them in the next entry:
  - an approved file with `intended: L` that the user deleted locally (`l = null`, so `l !== a.intended`);
  - a legacy `overwrites` path that is not in the project;
  - a legacy path that SAP still holds as confirmed.

  On the following retry these files plan against the old baseline B. `plan()`'s deleted-file loop (`src/core.ts:82-86`, `if (current.get(n) !== h) conflicts.push(n)`) then reports SAP's X as a conflict and blocks, even though SAP has not changed since the confirmation. The design fails safe, because it blocks rather than overwrites. But it breaks the stated guarantee "blocks only when SAP changed it since", and test authors working from the Edge Cases will expect behaviour that the pseudocode does not produce.
- **Recommendation**: Define `held` as "SAP still holds `before` and either nothing is written for the path (`l === null`) or `l === a.intended`", and carry legacy not-in-project paths forward as `{ before: h, intended: null }`. Otherwise, narrow the edge-case text to the first retry only. Add a two-retry scenario either way.

## Finding 3: The blocked warning undercounts when approved and unapproved conflicts mix

- **Severity**: Major
- **Citation**: FR-006: "MUST show the warning of Story 1 when at least one conflict is an approved path; otherwise the current warning." Story 1 scenario 1 reads "1 file you confirmed to overwrite changed since that confirmation …".
- **Problem**: The FR does not say what number the warning shows, or what happens to unapproved conflicts in the same plan. Suppose a retry has one approved conflict and two files a colleague changed that were never approved. The warning names only "1 file you confirmed" and says nothing about the other two. The plan's `blockedText()` (outside this range) does exactly that: it counts `p.conflicts ∩ approved` and suppresses the rest. The current text (`src/deployment.ts:787-796`) counts every conflict. A user who acts on "1 file" then meets more conflicts in Full than the warning announced.
- **Recommendation**: State the count rule in FR-006 and add a mixed scenario to Story 1. For example: "N files changed since your last deployment, M of them after you confirmed overwriting them", or two sentences, one per group.

## Finding 4: Legacy entries from no-baseline Full runs change behaviour without a risk entry

- **Severity**: Nit
- **Citation**: OD-1 (a); Story 4; Alternatives item 6: "a no-baseline Full run is where most approvals come from (every differing file is a conflict without a baseline)".
- **Problem**: At HEAD a direct-mode retry ignores `overwrites` entirely (`src/deployment.ts:1243-1246`: `base && mode !== "Preview" ? … : {}`). Under OD-1 (a) combined with FR-004, a 0.3.4 entry from a cancelled no-baseline Full blocks on almost every approved file that is still unwritten. In practice, Continue Deployment stops working for those users after the upgrade. This is intended, but it is not in Risks & Mitigations or the CHANGELOG expectations.
- **Recommendation**: Add a Risks row naming the upgrade effect on direct-mode legacy entries, with "run Full once" as the mitigation.

## Finding 5: The race between planning and writing is not addressed in Risks

- **Severity**: Nit
- **Citation**: FR-002: "using SAP's inventory and `digests()` of the current build". Risks & Mitigations has no entry for it.
- **Problem**: The classification is a snapshot taken at planning time. A colleague can deploy between planning and the first PUT. The code already closes this gap: `deploy()` re-reads the inventory and requires `sameIndex(before, p.remote)` (`src/core.ts:192`), and every PUT is conditional. The spec does not say that it relies on this, so a later refactor could drop the guarantee without noticing.
- **Recommendation**: Add one sentence or a Risks row: "classification is re-validated by `deploy()`'s inventory check against `p.remote` and the If-Match writes; no change there."

## Finding 6: No alternative records the written value instead of dropping it

- **Severity**: Nit
- **Citation**: Alternatives Considered, items 1-6.
- **Problem**: The standard requires alternatives to be rejected for concrete trade-offs. The design choice behind Finding 1, which is to drop written approvals rather than re-anchor them to the written value, is not weighed. The same goes for overlaying the cancelled run's `completed` files with their planned digests.
- **Recommendation**: Add the alternative "re-anchor written approvals (and completed uploads) to the written digest", with an explicit adoption or rejection.

## Finding 7: The `Consent.changed` description is broader than the behaviour

- **Severity**: Nit
- **Citation**: Key Entities, `Consent`: "`changed` (paths whose consent cannot hold whatever SAP holds: project changed, or legacy)".
- **Problem**: Story 2 scenario 2 and the step 3 rule `actual !== digest` mean a `changed` path does not block when SAP already holds the project's content. "Whatever SAP holds" reads as an unconditional block.
- **Recommendation**: Reword: "paths whose earlier consent no longer applies: they block unless SAP already holds the project's content."

---

### Checked and not raised

- The overlay with `before` plus `plan()`'s rule `actual !== before && actual !== digest` gives the stated outcomes for X→B, X→Y, X→absent, absent→B, X (held) and L (rule 1).
- SC-003's existing test "confirmed(): only what is still on SAP …" (`test/core.test.cjs:671`) still yields `[]` and `["a","b"]` under an overlay that applies every approval.
- A retry always runs as Incremental (`src/flow.ts:fixedMode` returns "Incremental" for `retry`), so `full` is false and FR-005 is the only preload path that matters.
- FR-006's claim that one read-only planning transport check stays is consistent with `planStage()` calling `repo.validate()` before `plan()`.
