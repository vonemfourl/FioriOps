# Delivery and release gates

| Stage                          | Disposition                                           | Exit condition                                       |
| ------------------------------ | ----------------------------------------------------- | ---------------------------------------------------- |
| Architecture and investigation | Reference review complete                             | Target release evidence still required               |
| Proof of concept               | Read-only candidate client                            | Compare actual discovery and service metadata        |
| Engine                         | Local preparation and simulator implemented           | Confirm byte semantics and conditional writes on SAP |
| VS Code                        | Native commands and sidebar                           | Corporate desktop pilot and accessibility review     |
| Automated QA                   | See evidence                                          | Repeat on Windows and managed CA configuration       |
| Distribution                   | Unsigned internal evaluation VSIX                     | Security review, signing and controlled rollout      |
| SAP UAT                        | Blocked on corporate access and authorized test scope | Basis and application owner sign-off                 |

Next prioritize exact schema adapters, multi-process locking, interrupted initial-run recovery tests, detailed eligibility and CTS message handling. Then assess scale, custom layouts, branch changes and artifact signing. Evaluate rollback only after authorized snapshots can be protected and restored through a fresh transport with a new conflict check. No automatic reverse writes.
