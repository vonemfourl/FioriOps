# A known target is used without asking

Date: 2026-12-22. Status: accepted as the recommended default. The owner asked for all versions up to 1.0.0 to be built and will review each branch; merging this branch confirms the decision.

## Context

Preview Deployment and Deploy All Files (Full), started from a view title or the Command Palette, asked for system, source and BSP each time, although the application's row did not. The UX review of 1.0 (U9) and the owner's reports name this.

## Decision

- With one application open, both commands use its remembered target, as its row does. Simulation is still asked about: it is never a silent target.
- Deploy… asks for every choice. It is the way to another target.
- The confirmation names the target in every case.

## Consequences

- Whoever used Preview from the Command Palette to change the target now uses Deploy….
- To undo the decision, remove the first condition of `startOf()` in `src/deployment.ts`.
