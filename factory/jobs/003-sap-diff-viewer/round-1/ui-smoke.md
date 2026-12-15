SMOKE: PASS

## Summary
- The built VSIX was installed in a browser-hosted editor (code-server) and driven with Playwright on the sample project, in Simulation.
- Preview, then "Deploy 12 files": the confirmation names the source and ends in "Deployed and verified 12 files".
- After adding one line to `webapp/controller/Main.controller.js` and previewing again, the row reads "changed"; clicking it opens the tab "travel-app · ZTRAVEL_APP: controller/Main.controller.js (Simulated SAP ↔ Local)".
- One diff editor is open and it marks exactly one inserted line.
- Not exercised in the UI: one-sided files, binary files, Review Conflicts, a live SAP target.
