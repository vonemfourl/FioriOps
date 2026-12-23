# Public summary of a live qualification: template

Copy the block below into `docs/TEST-RESULTS.md`, under "Real SAP systems", after the run of `docs/live-qualification.md`. Only the owner does this. Nothing else from the run goes into the repository.

- **Outcome:** PASS, FAIL, BLOCKED or NOT RUN. A case without a run is NOT RUN.
- **Capability:** connection, import, create, update, delta, conflict, pull, transport recording, index, runtime or parallel inventory.
- **Evidence:** "owner-reported live", "loopback mock", "Simulation" or "editor host". A mock or Simulation pass is never written as a live pass.
- **Release:** the product line if the owner may name it, else "kept private by owner decision".

```markdown
### Live qualification of FioriOps VERSION • DATE

The owner reports this run on an SAP development system. SAP release: kept private by owner decision. Approved build: kept privately (commit and VSIX checksum). Evidence kept privately by the owner.

| Case   | Title                        | Capability          | Evidence            | Outcome |
| ------ | ---------------------------- | ------------------- | ------------------- | ------- |
| LQ-01  | Preview of a known app       | import              | owner-reported live | NOT RUN |
| LQ-06  | New local BSP                | create              | owner-reported live | NOT RUN |
| LQ-11  | Two controllers and one view | delta               | owner-reported live | NOT RUN |
| LQ-T01 | New BSP, new request         | transport recording | owner-reported live | NOT RUN |

| Measurement                       | Category     |
| --------------------------------- | ------------ |
| M1 Stale timestamp ETag           | not measured |
| M2 Session kept by its cookie     | not measured |
| M3 Failed sign-ins before a lock  | not measured |
| M4 Idle connections               | not measured |
| M5 Listing has a version per file | not measured |
| M6 Storage visible                | not measured |
```
