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
