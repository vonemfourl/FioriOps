# Stage 6 · Comprehension Test

Reviewer: egm-comprehension (fresh subagent, read the target document only). Target: `specs/022-audit-remediation/design.md` at `d06f09e`.

## What this proposes (FeatureRange, lines 1–114)

An outside audit of FioriOps 0.3.3 made 34 claims, and the document gives each one a verdict based on the current code: confirmed, partly true or not confirmed. It then splits the follow-up work into three phases. Phase 1 has 12 fixes that need neither a live SAP system nor an owner decision, each with a test that fails before the fix: clearer build errors; read-only commands that still run while the editor is busy; a validated CA file, read once and added to Node's root store; the `js-yaml` rewrite moved into a child process; case-insensitive and URL-encoding-aware redaction; decoding of numeric XML character references; acceptance of a leading `---`; clean-up when a connection is deleted; cached `node --version` and a timeout on `git`; a Deploy from a preview that reuses the preview instead of building and reading SAP again; `tsconfig.json`/`jsconfig.json` refused on import and pull; more faithful test fakes. Phase 2 lists changes that wait on a measurement from the live SAP run. Phase 3 lists owner decisions, each with a recommendation.

## How the existing system works, per this document

FioriOps is a VS Code extension. It deploys an app's files one at a time to a "BSP" on SAP. Before any write it requires a confirmation, a real `If-Match` ETag and a `corrNr`, and it reads each file back afterwards. It never deletes files and never releases a transport. Error text shown to users comes only from allowlists (`SHOWN`, `message()`). Every command builds a new SAP session that sends Basic authentication on each request, and reads run one at a time (`READ_LIMIT = 1`). The user runs a Preview first, then a Deploy. Today the Deploy builds again and reads the whole BSP several times. `deploy()` checks SAP's files once more before its first write, and the final verification cannot be cancelled. A busy lock blocks all commands while an operation runs. A "Simulation" mode keeps file bodies in workspace state for the demo and the tests.

## Findings

1. 🟡 Non-goals ("No change to the SAP protocol (requests, …)") contradict fix 10, which removes a full read per Deploy from a preview.
2. 🟡 Goal 2 ("a `node:test` case that fails before the fix") does not hold for steps 12a, 12b, 10 and the public-chain proof of fix 3.
3. 🟡 Open test choices in the plan: step 1 "or a new case", step 5 "or diagnostics test", step 8 "or `flows.test.cjs`", step 3 "constructor path or first request", step 9 "spy … not practical".
4. 🟡 Phase 2 heading says every item needs a live measurement; "Cancellable final verification" needs an owner decision instead.
5. 🟡 Verdict labels outside the three defined ones: 1.4b "Latent only", 2.1b "Confirmed as an open question".
6. 🟡 Fix 11 adds `tsconfig.json`/`jsconfig.json` to the deploy-but-not-import mismatch of claim 1.3b without saying so.
7. 🟡 Fix 10 relies on undefined internals: review, review id, the review's remote index, `c.preview`, `verify()`, `inventory()`, "the review check … moves to that read".
8. 🟡 Undefined project terms: handoff key, Simulation, text mode / storage mode, page fragment vs MIME object, `TOOL_CONFIG`, `.Ui5Repository…` files, staging, "On entry", goldfish review.
9. 🟡 IDs without meaning here: SA-15, SA-07, R1-04, spec 008, ADR of 2026-12-16, ADR options B and C, constitution principle V and its amendment.
10. 🟢 SAP terms (ADT, BSP, `corrNr`, transportable package, transport request, `ABAP_REPOSITORY_SRV`, `login/fails_to_user_lock`) need a glossary.
11. 🟢 Fix 2 does not say that Refresh never contacts SAP.
12. 🟢 Step 1 is unclear whether `SHOWN` already lists the build messages.
13. 🟢 Step 8 leaves the key format open; a prefix `req1` would also match `req12…`.
14. 🟢 Verdict 1.1 does not state the risk (a workspace module running in the extension host).
15. 🟢 Row 3.1 does not enumerate the reads.

No Blockers: both ranges could be paraphrased.
