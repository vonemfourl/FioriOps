# The demo is known by its place and uses ready-made bundles

Date: 2026-12-22. Status: accepted as the recommended default. The owner asked for all versions up to 1.0.0 to be built and will review each branch; merging this branch confirms the decision.

**Context.** A demo must work without SAP, UI5 tooling or network, yet a deployment needs a generated `Component-preload.js`. Bundling a builder would add a runtime dependency.

**Decision.** The extension ships the sample with one bundle for each of the five states of its tutorial, found by a digest of the exact source bytes. Any other state stops the preview. A folder counts as the demo only when its real path is inside the extension's own `playground` folder; a marker in the folder would let any repository switch the rules on. In the demo the target is always the shipped one in Simulation: connections, remembered choices, `fdm.config.json` and stored copies are not used, and the commands that need a system refuse. The tutorial is a Markdown file, not a walkthrough.

**Consequences.** Any change to the sample needs `node test/playground-fixtures.cjs`. `.gitattributes` keeps its bytes the same on every platform.
