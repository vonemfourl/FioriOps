VERDICT: PASS

## Summary
- The reader (`src/ui5deploy.ts`) reads the generator's layout correctly: I ran it on nine files of my own (generator layout, Business Application Studio layout with `destination` and `credentials`, CRLF, quoted values, namespaced names, placeholders). Syntax outside the subset makes it ignore the whole file with one log line, as designed.
- `run()` in `src/extension.ts` skips no prompt or confirmation. A remembered choice, a row button and a retry never see the YAML's values: they only fill prompts that are asked anyway, and `app.transport` is never passed as the previous request.
- Without the file nothing changes: `readTarget` returns no note, `byTarget(list, client, undefined)` equals `byClient`, and `expects`/`matched` give the old texts.
- No blocking finding. The strongest note: `target.url` is compared as a string, so other spellings of the same origin lose the connection ordering. That is the rule the intake names and the docs state, so it is a refinement, not a gap.
- Project rules hold: only `extension.ts` imports `vscode`, no dependency was added, notes carry key names and line numbers only, and no existing test was touched. The one skipped test of the gate is the Windows junction case in an older test file, not part of this job.

## Findings
None.

## Notes
Non-blocking.

- `src/ui5deploy.ts:343` with `src/session.ts:25-28`: `target.url` must equal `new URL(url).origin` character for character. I ran `detect()` on three spellings, one at a time: `https://dev.corp:443`, `https://Host.example.com:44300` and `https://host:44300/` are each dropped as "invalid configuration.target.url", although each is the same origin as a connection saved as `https://dev.corp`, `https://host.example.com:44300` or `https://host:44300`. The ordering by address then falls away, with one log line. This matches the intake ("HTTPS origin rule of `src/session.ts`"), FR-003 (Add SAP Connection at `src/extension.ts:469-485` rejects the same typed input without normalising it) and the user guide. I have no evidence of how often the generator writes such spellings. A later refinement could keep `new URL(x).origin` for an `https:` URL without user info, query, fragment or path, still rejecting user info and `http:`; the intake's words "same origin" point that way.
- Subset against real files. The generator's own output is inside the subset. Outside it, and ignored as a whole (documented, logged): a `{ … }` mapping or a `>`/`|` block anywhere in the file, for example `configuration: { debug: true }` on another custom task added by hand. That is the stated design; no change asked.
- `http://` addresses (common for on-premise development systems) and unquoted clients with a leading zero (`client: 001`) are dropped with a log line naming the key. Both are documented and correct for this extension.
- The sentinel test (`test/ui5deploy.test.cjs:160-224`) checks the return value of every path: understood, invalid values, not understood, no task, and the same through `readTarget`. The file test (`528-602`) covers missing, link, dangling link, folder, exactly 64 KiB, one byte more, not UTF-8 and UTF-16. The unreadable-file case does not run as root, so it did not run in this gate if the gate ran as root.
- `test/ui5deploy.test.cjs:304-320`: the test asserts a wall-clock limit of 3 s over ten hostile inputs. It passes with margin here but can fail on a loaded machine; a larger limit would keep its purpose.
- FR-004 and SC-002 are proven by unit tests only for the helpers (`settle`, `propose`, `leading`, `byTarget`, `matched`, `expects`, `stale`). The wiring in `run()`, `chooseLiveBsp`, `chooseRequest` and `liveTarget` has no automated test, and the browser smoke did not exercise a remembered choice, a retry, the transport prompt or the live connection list. I checked those paths by reading the code (`src/extension.ts:724-732`, `847`, `855-858`, `1078`, `1088-1099`); they are correct.
- `CHANGELOG.md` and `USER-GUIDE.md` say "Not tried in an editor". `round-1/ui-smoke.md` did try the Simulation path in a browser-hosted editor after the build. The sentence can now say so; "not against a real SAP system" stays true.
- `src/extension.ts:1041`: the note "proposals read from …" is written to the output on every run, also on a row button or retry where no proposal is shown. Harmless, slightly noisy.
- `.specify/memory/constitution.md:6` still says YAML parsing resolves `js-yaml` from the project's `@ui5/cli`. The new ADR explains why this reader does not; a half sentence in the constitution would keep the two in step.
