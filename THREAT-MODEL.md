# Threat model

Assets include credentials, source, corporate trust anchors, BSP integrity and CTS ownership.

| Boundary and risk                       | Control                                                                | Residual action                                                                       |
| --------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Workspace → process, malicious build    | VS Code trust, direct executable and arguments                         | Review custom tasks and inherited environment, isolate builds                         |
| Filesystem → package, traversal or leak | Reject source links and unsafe names, isolated temp destination        | Review hidden inputs, secrets, generated bundle, case collisions and filesystem races |
| Client → SAP, credential interception   | HTTPS origin only, validated TLS, no redirects, SecretStorage          | Verify CA ownership and session expiry on target                                      |
| SAP → UI, malicious response            | Bound text, limited extraction, no executable response, generic errors | Replace heuristic XML checks with strict schema validation before writes              |
| Multiple writers → BSP, stale update    | Expected hashes, preflight and final readback in simulation            | SAP enqueue, authorization, distributed lock and immutable evidence needed            |
| Crash → ambiguous writes                | Write-ahead path, readback, retained prior baseline                    | Test durable persistence and multi-window recovery                                    |
| Supply chain → VSIX                     | Pinned lockfile, no production npm modules                             | Review major overrides, sign and distribute via internal channel                      |
