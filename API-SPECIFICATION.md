# Internal interfaces

No public HTTP server or exported production automation API. Commands are contributed under fdm.* in package.json. All calls are interactive. Host-only UI injection is available in ExtensionMode.Test.

| Interface                                        | Contract                                                                                                                                                                                                              |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| prepare(root)                                    | Returns files as path → Buffer, build fingerprint and async verify(). Reject on unsafe paths, invalid layout, build failure or changed inputs.                                                                        |
| plan(files, build, remote, base?, full?)         | Pure classification. Index values are lowercase SHA-256. Upload order ends with preload. needsFull blocks missing history. An extra remote path appears among retained absences.                                      |
| RepositoryAdapter.validate(target)               | Reject incompatible package, lock, task or status. Synchronous for simulation.                                                                                                                                        |
| inventory()                                      | Independent path → digest snapshot. An incomplete listing must never be used as authoritative.                                                                                                                        |
| put(path, bytes, expected)                       | One conditional operation, undefined expects absence. Must not affect siblings. No delete operation.                                                                                                                  |
| deploy(repo, target, files, plan, journal, save) | Persist intent, compare expected digest, verify, checkpoint and return next baseline only after final readback. Caller owns confirmation and baseline commit.                                                         |
| SapSession                                       | GET only. Basic, sap-client, cookie continuity, CSRF fetch, deadline, 4M character response limit, no redirect following. probe reports shape and string hints. search reads package names with the linear tokenizer. |

For real HTTP inventory and validation, evolve synchronous methods to awaited methods, bind request/task to every write, enforce locks and distinguish absent, inaccessible and unknown results. Implement contract tests before enabling any live operation. See SAP-API-FEASIBILITY for paths. No public SAP payloads are inferred from fixture types.
