# Decision log

- Archive semantics are insufficient evidence for preserving siblings. Keep real writes unreachable and implement a separate digest simulator. No custom ABAP until standard contracts have been exhausted.
- Build every preview for deterministic inspection of the actual preload. Hash original bytes separately. This trades local build time for detection of generated output changes.
- Stage in memory to avoid a second source tree. Only temporary UI5 output is removed. Require Node on PATH because the Electron executable changed CLI argument parsing in host testing.
- Persist the prior verified baseline through interruptions. Read current inventory on retry. Explicit full is the only overwrite choice for a detected conflict (two exceptions: `docs/adr/2026-12-16-generated-preload-confirmed-overwrites-and-mixed-line-ends.md`).
- Use native views, prompts and output. Keep UI tests injectable only in extension test mode.
- Pin development dependencies and override transitive versions for npm advisories. The overrides cross upstream major ranges. Validate npm ci, builds, tests and packaging together on changes. No override is applied to a user's project.
