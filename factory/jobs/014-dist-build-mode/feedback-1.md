# Feedback after escalation (round 2)

Decided by the orchestrating session on 2026-12-15 so the queue is not blocked. Each point is reversible and is reported to the owner.

1. **TypeScript sources in the build output: option 2.** Leave `.ts` files out of the upload without stopping, as `.d.ts` files are today, and say in the preview summary and the log how many were left out. FR-006 changes from "stop" to "never staged". Reason: the owner asked for build files as an alternative to source files; a default `ui5-tooling-transpile` project keeps its `.ts` files in the output, and refusing it would make the feature unusable for the projects that most need it.
2. **No TypeScript fixture now.** It would add `ui5-tooling-transpile` and its dependency tree to the development dependencies. The documents must therefore not present TypeScript projects as proven: say that build files are what the project's UI5 build produces, that TypeScript sources are never uploaded, and that a real TypeScript project has not been run yet.
3. **Skipped folder names.** In build-files mode, skip `test`, `localService`, `node_modules`, `dist` and `coverage` only at the top level of the build output, so a bundled dependency path such as `thirdparty/<package>/dist/x.js` is uploaded. Source-files mode is unchanged.
4. Update spec wording for FR-006 and SC-001 in `specs/014-dist-build-mode/spec.md` to match points 1 and 2.
