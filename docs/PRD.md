# Product requirements

Fiori developers need readable sources in BSP, runtime preload and reviewable incremental changes. Basis administrators need client separation, auditable change control and an explicit stop when a repository contract is unsafe. The extension is published for VS Code and compatible editors. No S/4 dependency is assumed.

## Acceptance

1. Stage 200 original files plus a CLI-generated preload, preserving binary and text bytes. Build failure leaves BSP untouched.
2. Two changed controllers and a view produce four writes including preload. One new module produces two. Config changes can require just preload.
3. Local removal retains the remote asset and warns. Repeat identical runs produce zero writes.
4. Separate system/client/application/BSP history, require explicit full or reconciliation for new baselines, detect drift and journal uncertain writes.
5. Integrate package, BSP and eligible task selection with no silent reassignment, release or replacement. Require developer confirmation before changes.
6. Require TLS, local secrets and restricted-mode protection. Evidence of real per-file traffic and CTS correctness gates production.

All six are built. What was tested on SAP, with mocks and in Simulation is in `docs/TEST-RESULTS.md`. Automatic deletion, releasing transport requests and installing anything on SAP stay out of scope.
