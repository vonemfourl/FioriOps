# Verification strategy

Use npm test for strict compilation, deterministic core tests, real UI5 fixture builds and a transient loopback HTTPS server with generated test certificate. Count adapter calls and compare hashes independently of UI summaries. Run npm run host separately on a fresh desktop test profile. The host opens test as its workspace, so avoid concurrently generating temporary fixtures there.

| Scenario | Oracle                                                                                                   |
| -------- | -------------------------------------------------------------------------------------------------------- |
| 1–2      | 200 staged originals plus preload, original JS and binary digest match, then exact ordered four paths    |
| 3–5      | New module plus preload, retained deletion, unchanged zero calls                                         |
| 6        | Invalid YAML rejects preparation, stale source invalidates review                                        |
| 7        | Two writes verified before failure, uncertain intent recorded, retry targets preload only                |
| 8        | Host simulation creates BSP and request/task, checks reuse. Unit tests reject mismatch, lock and release |
| 9        | Third-party drift and changes after preview reject incremental operation                                 |

Run lint, audits, package and isolated installation. CI repeats the checks on Linux and Windows and runs the packaged extension in an installed editor. Manual release gates are in `docs/live-qualification.md` and `docs/PUBLISHING.md`: the live SAP run, two editor windows, restricted workspaces, CA rotation, remote workspaces and accessibility. Repeat every time tool overrides or SAP patch levels change.
