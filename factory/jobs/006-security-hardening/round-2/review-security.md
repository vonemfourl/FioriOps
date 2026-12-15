VERDICT: PASS

## Summary

- The blocking finding of round 1 is fixed: names are judged in a folded form (`fold()` = NFKC, upper case, lower case; `src/names.ts:22-23`), in `toolName()`, in both collision checks and in the local "differs only in case" check. `node_moduleſ/…`, `package.jſon`, `uı5.yaml` and `x/webapp/manifeſt.json` now refuse an import before `mkdir` and a pull before the first read (ran both).
- The round 1 notes are answered in code: more invisible characters and C1 control characters are refused in every listing, 8.3-shaped segments are refused by `localSafe()`, `plain()` cuts its input first and breaks `://` and `$(`, and the import checks the target folder again before it creates anything.
- I found nothing that the round 2 changes opened. `npm test` on a fresh build: 178 pass, 1 skipped, 0 fail. The worktree is unchanged.
- SA-01, SA-03 and SA-05 are closed as far as this environment can show. What a real APFS or NTFS volume treats as the same name is still assumed, not tested; `SECURITY.md` says so.

## Findings

None.

## Status of SA-01, SA-03, SA-05

| Id | Status | Evidence (all ran on the compiled `out/*.js` of `a2ccb05`) |
| --- | --- | --- |
| SA-01 | Closed | `importBsp()` with a stub reader refuses, with the target folder absent afterwards: the four round 1 names, `.git/config`, `a/b/Node_Modules/x.js`, `zapp/ui5.yaml`, `zapp/webapp/manifest.json`. `toolName()` also refuses `NODE_MODULEſ`, `pacKage.json` (Kelvin sign), `ui５.yaml` (fullwidth digit), `manifeﬅ.json` (ligature), `eslint.conﬁg.js`, `eſlint.config.js`, `eslint.config.jſ`, `x.config-dbg.js`, `node＿modules`, `sub／webapp／manifest.json` (fullwidth solidus), `．git`, `․git`, `﹒git`. `Component.jſ` next to `Component.js` refuses the import as a collision. |
| SA-03 | Closed | `collect()` refuses `node_moduleſ/x.js` with 0 reads; `inspect()` refuses `Component.jſ` against a local `Component.js`, `ESLINT~1.JS` and a name with U+0085; `pullRows()` and `replace()` behave as in round 1. |
| SA-05 | Closed | `parseListing()` refuses U+034F, U+3164, U+115F, U+FE0F, U+E0100 (new) and U+007F, U+0085, U+009F (new), next to the format characters of round 1. |

The other findings are as in round 1 (closed or accepted in writing); round 2 did not touch their code except as listed below.

## Round 2 changes, checked

- **Fold.** I looked for a name that the fold makes harmless while the raw name is refused, and found none: NFKC and the case mapping leave ASCII as it is, never remove a `/` and never remove a leading dot, so the fold only adds refusals. Combining marks do not help an attacker: `.` + U+0338 + `git` is refused; `node_modules` + cedilla is accepted and is a different name on disk as well.
- **8.3 names.** `GIT~1/config`, `NODE_M~1/x.js`, `PACKAG~1.JSO`, `ESLINT~1.JS`, `~1`, `a~12.js` are refused by `localSafe()` (`src/importer.ts:45`), so by import and by `localPath()`/`inspect()`. `a~b.js` and `x~1y.js` pass, correctly: they do not have the short-name shape.
- **`plain()`.** `https://`, `HTTP://`, `file:///`, `vscode://` come out as `: //`, also when a zero-width character, a control character or a bracket sat inside the `://` in the input (the order of the replacements is right). `$(alert)`, `$[(x)`, `$<U+200B>(y)` come out as `$ (`; `$TMP` is unchanged. 16 MiB of input: about 10 ms.
- **`guard()`.** Only the three message functions are wrapped; the options object is passed on as the same object; other members are returned as they are (ran).
- **Import cancel.** Cancel with a new folder: folder removed. Cancel with an existing empty folder: folder kept, empty. A file placed in the folder while the listing was read: the import stops with "Target folder is not empty" and the file is kept.
- **Deploy direction.** Dot names are skipped as before; names of the rule and secret-type files are now collected in `left` and written to the log through `printable()`. No new sink.
- `CookieJar.clear()` was removed; it had no caller.

## Notes

Non-blocking.

1. Info. `ẞ` (U+1E9E) folds to `ß` here, while a file system with full case folding would read it as `ss`. No name of the rule contains `ss`, so the rule is not affected; only the collision checks miss `claẞ.js` against `class.js` (ran: both imported on Linux). On such a file system the second write fails because files are created exclusively, so nothing is overwritten. `Uİ5.yaml` (U+0130) passes as well; neither NTFS nor Unicode case folding maps that letter to `i`, as far as I know.
2. Info. Visible-blank look-alikes pass the listing: U+00A0, U+3000, U+2800. They are not in the classes FR-011 names; a row can look like another name with a space. Messages escape them through `printable()`.
3. Info. `inspect()` now compares local names in NFKC form (`src/pull.ts:77-79`). A local file whose stored name differs from the remote one only in Unicode normalisation is refused as "differs only in case". That is the safe direction; on macOS it could stop a pull of a file with an accented name. For the code reviewer or a macOS run.
4. Unchanged from round 1: tool files outside the rule (accepted in `SECURITY.md`), the size of the Cookie header, `outermost()` needing the outer folder to be listed, the token of SA-16 in history (commit `db0642b`, nothing to revoke).

## Not assessed

- macOS and Windows: which letters APFS and NTFS treat as equal, 8.3 aliasing itself, reserved names, junctions.
- Desktop editor: rendering of notifications, quick picks and the output channel (including whether `: //` is enough to stop its link detection), the Git scan, the module lookup of linter and formatter extensions.
- SAP: whether the filestore stores any of these names.
