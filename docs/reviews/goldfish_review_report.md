# Goldfish review report: README.md as the listing page

Review with the Elephant-Goldfish Model (google/elephant-goldfish-model, `egm-review-loop`, direct dispatch). Each reviewer was a fresh subagent with no knowledge of the project's history, told to read its persona file first. This review replaces the community-reception simulation that was planned at first: it answers "how would a developer who finds this listing receive it", from documents, not from a simulated crowd.

- **Target:** `README.md`, full file (it is the page shown in the VS Code Marketplace and Open VSX).
- **Reviewers and standards:** `zoom_out` (`docs/reviews/listing-reception-standard.md`, `zoom-out-standard`), `comprehension`, `codebase_details`, `style` (all three against `docs/reviews/listing-reception-standard.md`).
- **Reading list:** `USER-GUIDE.md`, `TROUBLESHOOTING.md`, `CHANGELOG.md`, `package.json`, `PUBLISHING.md`, `SECURITY.md`, `TEST-RESULTS.md`, `src/`.
- **Human checkpoint:** EGM asks for the owner's decision between rounds. The owner was away; clear fixes were applied and everything that is a choice is listed under "Open for the owner".

## Round 1 (2026-12-15)

All four reviewers completed. Verdict of each: not ready as a public listing.

| Id | Reviewer(s) | Severity | Finding | Resolution |
| --- | --- | --- | --- | --- |
| R1-01 | all four | 🔴 | Trust signals missing: no publisher, source, problem route, security route; licence only linked, and `LICENSE` says "Internal evaluation only. All rights reserved." | Partly fixed: the README now states the licence as it is, the source address, and that no security route exists yet. The values themselves are owner decisions (open). |
| R1-02 | zoom_out, comprehension, style | 🔴 | Release state and version not stated; "this version" has no number; `package.json` 0.2.0 against change log "0.3.0 unreleased" | Partly fixed: "Preview, not yet published" in the first screen. The version number is an owner decision (open). |
| R1-03 | codebase_details | 🔴 | "TypeScript files are never uploaded" is false for source files (`src/build.ts` `snapshot()` has no `.ts` filter) | Fixed: the README says build files leave `.ts` out, source files upload them. |
| R1-04 | zoom_out, codebase_details | 🔴 | The ETag claim is stronger than behaviour and evidence: Full, a first incremental run to an existing BSP and a retry without a record overwrite files changed on SAP; the only recorded stale update of a text-mode file was accepted (`evidence/v0.2/sap-deploy-dummy.json`, `put-probe-etag`) | Fixed in the README: claim reworded, two new entries under Known limits. The text-mode refusal itself needs a run on SAP (open). |
| R1-05 | comprehension, zoom_out, style | 🔴/🟡 | No reason to use this instead of existing tools, and no "who is it for" | Fixed: sections "Who this version is for" and "Why use it, and when not to", with statements about this extension only. |
| R1-06 | zoom_out, style, comprehension | 🟡 | Evidence bookkeeping and internal words in the feature list ("verification record", "reference system", "probe file"); text-mode caveat three times; switched-off parallel reads advertised | Fixed: test status moved to the table, one plain statement under Known limits, internal words removed. |
| R1-07 | codebase_details | 🟡 | Evidence rows describe the 0.2.0 build and overstate "create": the application was created with single requests, the interruption was simulated, confirmations in the editor run were answered by the test program | Fixed: table rows reworded, new row for creation. |
| R1-08 | zoom_out, codebase_details | 🟡 | Import and pull refusals and the pull cap not disclosed | Fixed: Known limits. |
| R1-09 | codebase_details | 🟡 | Empty files stop a live deployment part-way; in no shipped document; Simulation accepts them | Fixed in the README (Known limits). The guides and a check before the first upload are open (below). |
| R1-10 | zoom_out, codebase_details, style | 🟡 | "Certificates are always checked" beside an untested proxy path; "no runtime dependencies" beside the `@ui5/cli` requirement | Fixed: both reworded. |
| R1-11 | zoom_out, comprehension, codebase_details | 🟡 | History and log contents incomplete (address, user name, project path); report location missing | Fixed. |
| R1-12 | comprehension, zoom_out | 🟡 | Setup needs another file for the first safe result; `npm install` is not a step; no pointer to a fix | Fixed: two setup parts, first without SAP. |
| R1-13 | zoom_out, comprehension, codebase_details | 🟡 | Requirements not checkable; editor "VS Code 1.107-based" hides that the tests ran in Antigravity IDE on Windows 11 only | Partly fixed: how to check a system, the editor and platform named. Service paths and authorization objects are not in the repository (open). |
| R1-14 | style, comprehension | 🟡 | Order: features and evidence before requirements and setup | Fixed: what, who, why, requirements, setup, features, evidence, commands, data, limits, support. |
| R1-15 | style, comprehension | 🟡 | Contradictions: "only the files that differ" against Full; two definitions of incremental; "all commands are in the palette" | Fixed. |
| R1-16 | comprehension | 🟡 | "Conflict" and "baseline" never defined | Fixed: a Conflicts entry; the baseline command is described as "the last deployed state". |
| R1-17 | several | 🟢 | "Careful writes" label; "same content rule as ui5-nwabap-deployer" unsupported; no description of the views; Manage SAP Connections lacks "Refresh capabilities"; junction sentence | Fixed. |
| R1-18 | style, zoom_out, codebase_details | 🟢 | Three names: README "Fiori Deploy Manager", views "Fiori Deploy", display name "SAP Fiori Deploy Manager" | Contested for now: the display name is an owner decision in `PUBLISHING.md`. The README says "Fiori Deploy (this extension's views)". |
| R1-19 | codebase_details | 🟢 | Details not in the README: timeout range, 60-character description, report covers at most 400 files, a user name under 3 characters is not removed from the report, further caps (16 MiB per file, 5000 objects, 180 s build) | Recorded without a fix: reference detail for the guides. "every file path" in the diagnostics entry was changed to "file paths". |

Checked by the reviewers and found correct: all command titles and the four buttons, the connection inputs and default, the quoted SSO and proxy messages, the switched-off features (`READ_LIMIT = 1`, `TRANSPORT_DEPLOY = false`), the history cap, readback after every upload, no delete or release path, HTTPS only and no redirects, every relative link and anchor.

