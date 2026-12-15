# Architecture

```mermaid
flowchart TD
  UI[Commands and four native views] --> Profile[Global metadata + SecretStorage]
  Profile --> Session[HTTPS GET session]
  Session --> Gateway[ADT and Gateway metadata]
  UI --> Wizard[Simulation wizard]
  Wizard --> Build[Snapshot and local UI5 CLI]
  Build --> Stage[Original buffers plus generated preload]
  Stage --> Plan[SHA-256 planner]
  State[Workspace state] --> Plan
  Plan --> Review[Review and confirm]
  Review --> Execute[Deploy and verify]
  Execute --> Sim[Digest repository]
  Execute --> State
```

## Responsibilities

src/extension.ts discovers local manifests across roots, handles native prompts, connection persistence, selection and journal persistence. src/session.ts owns HTTPS and capability hints. src/build.ts owns file policy, deterministic traversal, temporary build and staged buffers. src/core.ts owns the planner, simulator, validation, transport model and write loop. No VS Code imports in core, build or session.

## State transitions

```mermaid
stateDiagram-v2
  [*] --> Prepared
  Prepared --> Reviewed
  Reviewed --> Pending: confirmed
  Pending --> Uncertain: journal intent
  Uncertain --> Pending: digest verified
  Uncertain --> Interrupted: error
  Interrupted --> Prepared: fresh inventory
  Pending --> Verified: final inventory matches
  Verified --> [*]
```

Baseline identity hashes system, client, BSP and local root. Inventory identity omits root to surface edits by other projects in this workspace. The build fingerprint covers Node version, CLI entry and manifest, ui5.yaml, optional ui5-local.yaml, project manifest and common lockfiles. Every preview rebuilds to expose additional output changes. Installed transitive trees and arbitrary external custom task inputs are not exhaustively fingerprinted.

The wizard serializes commands within one extension host. The simulator persists digests and journal separately. A crash can leave an in-progress record. Retry rereads inventory and plans from verified state. A committed write with lost acknowledgment is recognized by hash. No cross-window mutex or durable transaction is assumed. Production needs shared target locks and explicit multi-user consistency checks. Memory scales with staged bytes. Whole-state saves per operation favor recovery over throughput.
