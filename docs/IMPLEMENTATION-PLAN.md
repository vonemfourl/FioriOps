# Delivery and release gates

Where 1.0.0 stands. What was planned and built is in `specs/README.md`, the evidence in `docs/TEST-RESULTS.md`, the steps of a publication in `docs/PUBLISHING.md`.

| Stage           | State                                                                                            | Still open                                                                                            |
| --------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| Engine          | Built: incremental, full and repeated deployment, retry, pull, merge, import, snapshots, restore | None                                                                                                  |
| SAP writes      | Built on the ADT UI5 filestore; the owner reported live runs on 2026-12-17 and 2026-12-21        | A run of `docs/live-qualification.md` on the release candidate; no SAP release is named as supported  |
| VS Code         | Built: five views, commands, status bar                                                          | Two real windows at the same time (`docs/live-qualification.md`, LQ-C7 to LQ-C9), screen reader check |
| Automated tests | Linux and Windows on Node 22 and 24, an installed editor on Linux, Windows and macOS             | None                                                                                                  |
| Distribution    | Published as `keivi.fioriops`; 1.0.0 is not published yet                                        | The checklist in `docs/PUBLISHING.md`, verified publisher                                             |
