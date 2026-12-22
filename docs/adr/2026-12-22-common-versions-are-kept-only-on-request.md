# Common versions are kept only on request, encrypted

Date: 2026-12-22. Status: accepted as the recommended default. The owner asked for all versions up to 1.0.0 to be built and will review each branch; merging this branch confirms the decision.

A three-way merge needs the bytes both sides last had in common. The extension stores digests only, and a digest cannot be turned back into a file. `fdm.keepCommonVersions` (off by default, machine scope, always off in remote windows) keeps the text files after each verified deployment, pull, import or adopted baseline.

The specification recommended storing them unencrypted and saying so. They are encrypted instead (AES-256-GCM, key in SecretStorage): spec 043 needs the same encryption for its snapshots, and its source, the roadmap, forbids relying on the storage folder being protected. One module, `src/vault.ts`, serves both.

Rejected: SAP's current file or the Git commit as the base (a guessed base silently drops edits), workspace or global state (readable, synced, unbounded), the project folder (ends up in Git).
