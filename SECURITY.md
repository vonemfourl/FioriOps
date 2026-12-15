# Security assessment

Evaluation only. A trusted desktop workspace and trusted Node, Git and local UI5 tooling are prerequisites. Review ui5.yaml, tasks, plugins and dependency lockfiles. The CLI runs without shell interpolation but with user privileges and inherited environment. It may access files and network independently. Restrict build egress and use an isolated account for sensitive projects. No extension telemetry or source upload code is enabled.

Passwords go to VS Code SecretStorage under random IDs. Profile names, endpoint, user, SID, CA path and timeout are global metadata. Editing requires a fresh secret. Never paste credentials into labels. No redirects or certificate bypass. The optional CA replaces default trust for the request. Verify the approved origin with Basis before entering credentials. Session state is transient. The small cookie cache is scoped to a single profile session and does not implement a browser cookie policy. Replace with a reviewed standards-compliant jar before production.

Logs use selected fields, static failures and HTTP statuses. History contains paths, target metadata, branch and commit, which may be confidential. Protect the workstation, remove profiles when no longer needed and sanitize evidence. Unexpected response bodies and CLI stderr are suppressed. No encrypted source backup or rollback store.

Read the audit snapshots in evidence. Development-only dependency overrides mitigate advisories and need regression testing when upstream changes. No runtime npm dependencies ship. Tests do not constitute a penetration test or SAP security sign-off.
