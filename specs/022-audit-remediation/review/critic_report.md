# Stage 7 · Critic Review

Reviewers: egm-design and egm-structural (feature-spec-standard), egm-style; fresh subagent with the design (FeatureRange, lines 1–114), the audit, the constitution, AGENTS.md, the ADRs and the code. Target at `d06f09e`.

## Design Critic

1. 🔴 No "Alternatives Considered": fix 3 (merge or exclusive CA), fix 4 (child process or no `js-yaml` at all), fix 10 (reuse preview, ADR B/C or keep), fix 11 (refuse or skip and report).
2. 🟡 Fix 10 contradicts the non-goal "No change to the SAP protocol (requests, …)" and bypasses `docs/adr/2026-12-16-fewer-reads-per-deployment.md`; no bound on a preview's age.
3. 🟡 Fix 10 "Nothing is written either way": a request can be created (confirmed in `chooseRequest`); say which review fields (`exists`, `pkg`, `base`, `remote`) are re-checked where.
4. 🟡 Fix 11 enlarges 1.3b; row 1.3a's evidence is an argument, not code, and ignores parent `node_modules`.
5. 🟡 Fix 3 widens TLS trust (a configured `ca` acts as a pin today); "On entry" cannot be done in synchronous `fieldError()`; name both allowlists (`SHOWN`, `message()`).
6. 🟡 Fix 6: decoded `&#x2F;` and `&#46;&#46;` reach path handling; state that decoded names still pass the name and path guards, exclude NUL, controls and surrogates, test refusals.
7. 🟡 Goal 1 not met: missing rows for 3.3 items 2–4, 3.4 `body()` and retained buffers, 4.3 Windows `Uri.path`, CSRF/namespaces/412 in the SAP fake, host Simulation-only and flake, 2.1 community endpoints, 1.2 read before the timeout.
8. 🟡 Fix 8: `bsp<id><root>` is in workspace state; say what scope is cleared.
9. 🟡 Phase 3 "redacted" record versus constitution VI ("names the SAP release"): reconcile or propose an amendment.
10. 🟡 Fix 1: the messages are not in `SHOWN` today; list additions; say `execFile` error output never reaches the user or log.
11. 🟢 Row 1.1 should rate severity (SecretStorage reach).
12. 🟢 Fix 2: Refresh mid-run may show intermediate status.
13. 🟢 Fix 10 saving unmeasured; use `test/bench.cjs`.
14. 🟢 No "Risks & Mitigations".

Verified as stated: 1.2, 1.5a, 2.5a, 2.5b, 2.6, 2.7b, 2.7c, 3.3a, 4.2a, 4.3a–c, 2.1a; counts add up.

## Structural

1. 🔴 Missing "Alternatives Considered" and "Risks & Mitigations".
2. 🟡 Row 1.5b: unescaped `|` splits the cell.
3. 🟡 Verdict column uses values beyond the three defined ones.
4. 🟢 Phase column vocabulary uneven. 5. 🟢 Row id suffixes uneven. 6. 🟢 "Cancellable final verification" belongs in Phase 3. 7. 🟢 Pin a commit instead of a branch. 8. 🟢 2.2 is "deferred", not a decision.

## Style

1. 🟡 CALIBRATE fix 10 "Nothing is written" → "no file is written".
2. 🟡 CALIBRATE row 1.3a's node_modules statement.
   3–10. 🟢 Row 1.1 hedge; row 3.4 sizes; cite Node docs for `ca`; Goal 2 repeated; split fix 10's paragraph; "goldfish" jargon in Status; "a few are wrong" vs "not confirmed"; fix 5 encodings to test.
