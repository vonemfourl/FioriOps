# Recovery snapshots are kept only on request

Date: 2026-12-22. Status: accepted as the recommended default. The owner asked for all versions up to 1.0.0 to be built and will review each branch; merging this branch confirms the decision.

**Context.** A deployment overwrites files on SAP, and FioriOps kept only digests. The earlier version of a file was then gone unless Git or SAP's version management had it. "Rollback" had been ruled out in `docs/FEATURE-PLAN.md`.

**Decision.** With **Configure Recovery Snapshots** the user can have SAP's version of every file a deployment is about to overwrite copied to this computer first.

- Off by default. The choice is in the editor's global state; no project file can switch it on. A remote window needs its own consent, per host.
- Stored under the extension's global storage, encrypted (AES-256-GCM) with a key in secret storage, one folder per run, within a quota (default 256 MiB) and for a limited time (default 30 days).
- All or nothing: a copy that cannot be read, no longer matches the plan, does not fit or cannot be stored stops the deployment before its first write.
- Simulated deployments are copied too, so the feature can be tried without SAP.
- What stays ruled out: any automatic or transactional rollback, deleting on SAP, and releasing a transport request.

**Consequences.** Deployments with snapshots on read each overwritten file once more. History entries now hold digests per file (`schema: 2`); only the newest 20 entries and those with stored content keep them, because workspace state is written during every upload.
