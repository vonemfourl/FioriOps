VERDICT: PASS

## Summary

- Round 3 (`23a4655..HEAD`, 4 commits) only narrows the deploy-side name rule: `snapshot()` and `stage()` in `src/build.ts` now call the new `projectName()` (`src/names.ts:119-127`) in place of `toolName()`.
- Import and pull are untouched: `toolName()`, `fold()`, `refuseToolNames()`, `src/importer.ts` and `src/pull.ts` have no code change in this round (the only removed lines in `src/names.ts` are the file's header comment). SA-01 and SA-03 stay closed as in round 2.
- `projectName()` is judged in `fold()` form like `toolName()`; I found no name that gets `node_modules`, `package.json`, `ui5*.yaml` or a secret-type file uploaded from either source.
- Uploading `*.config.js` modules and a nested `webapp/manifest.json` restores what the extension uploaded before this job; it opens no new path to a workstation, because a later import or pull by this extension still refuses those names.
- `SECURITY.md` and `THREAT-MODEL.md` state the rule as built, including the consequence for a later import or pull.

## Findings

None.

## Notes

Non-blocking.

1. Low. `src/build.ts:92` and `src/build.ts:187`: the dot-name check on the deploy side is `name.startsWith(".")` on the raw name, and `SECRET` (`src/build.ts:72`) is also matched on the raw name. In round 2 `toolName()` covered both in folded form; `projectName()` does not check dots. A file named with a look-alike dot, for example `．env` or `．git/config` (U+FF0E, fullwidth full stop), is uploaded again from both sources (ran). This is the behaviour before this job, not a new leak, and I know of no file system that treats U+FF0E as `.`, so no tool writes its secrets under such a name. Still, `SECURITY.md:27` says the deploy direction leaves out "dot names" next to a sentence about the folded form, which a reader can take to mean folded dot names. Fix if wanted: test `fold(name).startsWith(".")` and `SECRET.test(fold(name))` in both places, or say in `SECURITY.md` that dot and secret names are judged as written on the deploy side.
2. Info. Files at the root of `webapp/` such as `eslint.config.js` are uploaded again and become readable to everyone who can read the BSP on SAP. As before this job; a configuration module is not a secret-type file. `USER-GUIDE.md:291` keeps the advice not to place secrets under `webapp/`.
3. Info. A workstation can still receive a `*.config.js` file or a second manifest that this extension uploaded, through tools other than this extension (SAP's own tooling, abapGit). That is outside what this extension controls and existed before this job.
4. Info. The secret rule is by extension only (`.pem`, `.key`, `.p12`, `.pfx`, `.env`): `id_rsa`, `credentials.json`, `package.json.bak` are uploaded. Unchanged by this round (SA-12 was closed on this list).
5. Info. `SECURITY.md:27` says such an application "is refused by a later import or pull". Exactly: the import is refused as a whole; a pull refuses that file, and Pull All Conflicting Files when the file is among the conflicts. `USER-GUIDE.md:130,165` say it exactly.
6. Info. `docs/SECURITY-AUDIT.md:297,299` close SA-01 and SA-03 on the rule for import and pull; neither closure depends on the deploy direction.
7. The notes of round 2 stand unchanged.

## What I probed

On the compiled `out/*.js` of `628e141`, built with `npm run build`; scripts and fixtures in the scratchpad, removed afterwards; `git status` in the worktree shows only the untracked `node_modules` that was there before.

- `toolName()` unchanged: `git diff 23a4655..HEAD -- src/names.ts` removes 3 comment lines and adds `projectName()`; no diff in `src/importer.ts`, `src/pull.ts`. `toolName()` still true for `model/app.config.js`, `x/webapp/manifest.json`, `.npmrc`, `．git/config`, `eslint.config.js` and the folded forms below.
- `projectName()` true for: `package.json`, `PACKAGE.JSON`, `package.jſon`, `pacKage.json` (Kelvin sign), `sub/package.json`, `ui5.yaml`, `uı5.yaml`, `ui5-deploy.YML`, `ui５.yaml`, `a/node_moduleſ/x.js`, `Node_Modules/x`. False, as intended, for `model/app.config.js`, `x/webapp/manifest.json`, `eslint.config.js`; false for `package.json.bak`, `package.json/x.js` (a folder), `xnode_modules/a.js`, which are other names.
- `snapshot()` and `stage()` on one tree with 31 entries. Left out and reported from both sources: `package.json`, `sub/Package.Json`, `sub/package.jſon`, `ui5.yaml`, `uı5.yaml`, `x/webapp/package.json`, `lib/Node_Modules/`, `lib/node_moduleſ/`, `sub/prod.env`, `sub/a.ENV`, `sub/id.PEM`, `sub/k.key`, `sub/c.P12`, `sub/c.pfx`; from the build output also `x/webapp/node_modules/`. Never staged: `.env`, `sub/.env.local`, `x/webapp/.env`, `.git/config`, `.npmrc`, `sub/.npmrc`, top-level `node_modules/`. Staged: `Component.js`, `manifest.json`, `eslint.config.js`, `model/app.config.js`, `x/webapp/manifest.json`, `package.json.bak`, and the two look-alike dot names of note 1.
- A nested `x/webapp/` does not carry its own dot names, `package.json` or `node_modules` to SAP: the rule is applied at every level.
- Pull with the new input (a staged file can now have a `toolName()` name, which round 2 excluded): the guards are keyed on the name alone (`src/pull.ts:39`, `181`, `229`; `src/importer.ts:98`). With `model/app.config.js` and `x/webapp/manifest.json` staged and listed as conflicts: `canPull()` false and `pullRows()` undefined for each (no pull button), `localPath()` throws "Unsafe remote file name", and `collect()` for Pull All refuses "2 of 3" with 0 reads.
- Before this job (`56f690b:src/build.ts:72-78`): source mode skipped raw dot names, the five folder names and `.pem`, `.key`, `.p12`; it uploaded `package.json`, `ui5*.yaml`, `*.config.js` and nested manifests. So round 3 uploads nothing that the base did not, and leaves out more.
- `npm test`: 180 tests, 179 pass, 1 skipped, 0 fail.
- Documents read against the code: `SECURITY.md:27`, the "Filesystem → package" and "SAP → workstation" rows of `THREAT-MODEL.md`, `USER-GUIDE.md:130,164,165,193,291`, `CHANGELOG.md`, `PUBLISHING.md:19,41`, the preview text in `src/extension.ts:1553`. No sentence still claims that the two directions use one rule.

## Not assessed

- macOS and Windows file systems, a desktop editor and a real SAP system, as in round 2.
- `TROUBLESHOOTING.md` beyond its diff (mostly table reformatting).
