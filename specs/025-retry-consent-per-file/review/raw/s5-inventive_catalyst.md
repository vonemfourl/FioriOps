# Stage 5 (Initial Zoom Out) — Inventive Catalyst Goldfish, Mode: REVIEW

Target: `specs/025-retry-consent-per-file/spec.md`, lines 1-433. GoldfishContext used: CLAUDE.md, owner's review (R3/035-C text), `src/deployment.ts`, `src/flow.ts`, `src/build.ts`.

**Verdict:** The core design is balanced. Overlaying the approved `before` on the baseline and reusing `plan()`'s existing conflict rule gives safety and simplicity together (Alternatives 1 and 2 are good examples of turning down a compromise). I found three smaller false compromises, all advisory: 0 Blocker, 1 Major, 2 Nit.

---

## F1. Consent for a generated file depends on the build being byte-deterministic, and the stated mitigation does not cover user builds

1. **Severity**: Major
2. **Affected Scope**: Risks & Mitigations, row 2 ("A non-deterministic preload build blocks every such retry." / "The existing live test of a continued Full fails if the build is not deterministic; the dist and webapp fixtures use the real UI5 build."); Assumptions ("The UI5 build of an unchanged project produces the same `Component-preload.js` bytes"); Proposed Architecture §2 (`if l !== null && l !== a.intended → changed`).
3. **False Compromise**: The spec stores `intended` as the digest of the build's output, including the generated `Component-preload.js`. It treats "an exact output digest" as the only possible proof that the intent has not changed. As a result, a user whose build is not byte-stable can never continue a deployment that approved the preload. Examples: custom UI5 tasks that embed timestamps, a different tooling version on rebuild, or a minifier with unstable ordering. `resolveBundle` rebuilds on every retry (Phase 1: "else a fresh build"), so for those users every such retry is blocked, and the only way out is Full. The mitigation is a test of this repository's fixtures. It shows that *our* fixtures build deterministically. It says nothing about the user's project, which is where the risk lies. So the risk row accepts the trade-off without a mitigation.
4. **Proposed Resolution**: Preliminary Action. Separate the generated file's intent from its bytes. Either option below works.
   - (a) For a generated preload, record `intended` as a fingerprint of its *inputs*: the `digest()`s of the source files that go into the preload, plus `ui5.yaml` and the builder version. Compare this fingerprint on retry instead of the output digest. A real source edit still changes the fingerprint, so OD-2 (a) is kept. A non-deterministic rebuild no longer blocks.
   - (b) Keep the cancelled run's built bundle (the mechanism `resolveBundle` already uses for a preview's kept build) and continue with those exact bytes when the sources are unchanged. Then `intended` matches by construction.
   At the least, replace the mitigation text with an honest one: "a non-deterministic user build makes Continue Deployment unusable for approved preloads; Full remains". Also add a TROUBLESHOOTING row for that symptom.
5. **Secondary Liabilities**: (a) An input fingerprint misses output changes that are not caused by inputs it names, for example a global tool upgrade outside the project. Its definition then has to be kept in step with the build's real input set. This adds a second digest type next to `digest()`, which runs against the spec's "one digest form" argument (Alternative 3). (b) Caching built bytes across a cancel means state on disk that can go stale. It also needs an invalidation rule tied to source digests, and it adds memory or storage use between runs.

## F2. Alternative 4 assumes that asking again needs a new per-file dialog, but a local-only change can reuse the existing count-only confirmation

1. **Severity**: Nit (advisory; the owner's acceptance text sets the default)
2. **Affected Scope**: Alternatives Considered 4 ("it needs a new dialog listing what changed on which side"); Risks row 1 ("Users who 'cancel, fix a typo, continue' must preview and run Full again"); OD-2.
3. **False Compromise**: The spec presents the choice as "block" or "build a new dialog listing what changed on which side". That premise holds when SAP changed: the user never saw the colleague's new value. It does not hold when only the project changed and SAP still holds `before`. In that case the SAP content being destroyed is exactly what the user already agreed to overwrite. The original consent was itself a count-only modal ("Overwrite 2 files that changed on SAP?"). A changed project file that was not approved goes up with no question at all (Story 2, scenario 3). So for this case, a second count-only consent carries as much information as the first one did. The friction in Risk 1 is accepted on a premise that is not needed.
4. **Proposed Resolution**: Segmentation of consent into an SAP-side guard (`before`) and a content guard (`intended`). SAP-side changes keep blocking, as specified. Local-only changes are folded into the existing retry modal as a second clause, for example "Overwrite 2 files that changed on SAP? 1 of them changed in your project since you confirmed." Add this as OD-2 option (c), or as an option of a new OD. The owner's review says "allow a newly confirmed retry only when prior state and intent still match, and block all other changes", so the default (block) stays unless the owner changes it.
5. **Secondary Liabilities**: The modal text becomes more complex, with two counts. Users may get used to confirming without reading. The consent is weaker than a diff-based review, and it departs from the owner's acceptance wording. One more modal branch also needs tests and traces.

## F3. `cs.changed` is computed and then discarded, so Changes to Deploy labels a project-side change as "changed on SAP"

1. **Severity**: Nit
2. **Affected Scope**: Risks row 3 ("Conflict rows in Changes to Deploy say 'changed on SAP since your last deployment' also for a project-side change." / "Recorded here as a known limit."); Phase 4 step 8; the blocked retry shows its rows through `showPlan` → `planRows` (`src/deployment.ts:1392-1406`), with fixed row text at `src/flow.ts:350`.
3. **False Compromise**: The spec accepts the wrong row label as unavoidable until 050-A. Yet `consent()` already knows the cause of each blocked path. `cs.changed` (project side or legacy) is computed one call before `plan()`. The blocked warning then sends the user to "Review Changes to Deploy", where the rows describe the wrong side. The information is lost at a module boundary, and no real limit forces that loss.
4. **Proposed Resolution**: Extraction of the conflict cause. Pass `cs.changed` (or a `cause` map) from `computePlan` through `showPlan` to `planRows`, and give those rows a distinct description such as "changed in your project since you confirmed". This keeps 050-A's classifier as the later, general fix. Alternatively, record in the spec that 050-A must take `Consent` as an input, so the two designs do not drift apart.
5. **Secondary Liabilities**: Row texts change. The spec promises no trace changes and leaves `test/traces/*` untouched, so this would need a trace review. It also partly overlaps 050-A's scope, with a risk of rework.

---

Counts: Blocker 0, Major 1, Nit 2.
