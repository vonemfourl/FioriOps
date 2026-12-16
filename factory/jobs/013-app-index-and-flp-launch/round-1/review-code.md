VERDICT: PASS

## Summary
- The branch replaces the single "Open in Browser" button with the launch options that apply (standalone, Launchpad, Launchpad with debug sources), decided in a new engine module `src/launch.ts`, and adds the `flpIntent` key. It matches the intake scope: no application index code, no request to SAP.
- Only validated values reach an address: the origin must equal the connection's own HTTPS origin (the same rule as `validate()` in `src/session.ts`), the client is three digits, the BSP is `A-Z0-9_` segments, and the intent is `[A-Za-z0-9_]{1,30}-[A-Za-z0-9_]{1,60}`. I found no way to another host or scheme, a path traversal or an injected query or hash, and no input that makes it throw.
- The call site in `run()` is one block: options only for a verified live deployment, none in Simulation, and the message still shows with an empty list. Nothing else in `run()` moved.
- Tests cover the four combinations, the override, hostile inbounds and both staging modes with real `prepare()` output, with exact addresses. Docs make no live claim and `TEST-RESULTS.md` is untouched.
- Two points are not verified anywhere and are stated as such: the namespaced BSP address and the Launchpad address were never opened on a system, and the three-button message was not exercised in an editor.

## Findings
None.

## Notes
Judgement on the decisions in build.md:

- **"Deployed files" = `bundle.files`**: right. An incremental run that does not upload `index.html` must still offer the link, and in build-files mode the built manifest is the one on SAP.
- **Launchpad address** (`/sap/bc/ui5_ui5/ui2/ushell/shells/abap/FioriLaunchpad.html`, not the plan's `/sap/bc/ui2/flp`): acceptable, and I would keep it for the reference system (a development system). It is the address of the BSP `/UI2/USHELL` itself, so it exists wherever the ABAP Launchpad does. Both addresses are ICF nodes that must be active. As far as I recall, SAP recommends the short `/sap/bc/ui2/flp` on newer releases because it adds cache busting, which would matter for a link meant to show what was just deployed; whether that node is there and active on the 750 system is not known. All of this is from memory of SAP's documentation, not checked on a system. The owner should decide after one look at the reference system. The docs state the address used and that it was not opened on a real system, which is truthful.
- **`sap-ui-debug=true`** (not the plan's `sap-ui-xx-componentPreload=off`): right for the label "Open in FLP (Debug Sources)". It is the documented UI5 parameter; it switches the preloads off and asks for the `-dbg` files, which fits `includeDebugSources` in build-files mode. The plan's parameter is an experimental (`xx`) one and only skips the component preload. Two effects worth knowing, both from memory and not observed: in source-files mode no `-dbg.js` copies are deployed, so UI5 asks for them first and falls back to the plain files (extra 404 requests, same result); and the UI5 libraries themselves are also loaded unbundled, so the page loads slowly. The docs name the parameter and promise nothing about what the browser loads, which is truthful; a sentence about the slow load would help users. Spec User Story 3 scenario 2 stays unobserved, as build.md marks it.
- **Namespaced BSP** (`/NS/APP` → `/sap/bc/ui5_ui5/ns/app/index.html`): correct by SAP's scheme as far as I know; the Launchpad's own address (`/UI2/USHELL` → `ui5_ui5/ui2/ushell`) follows it. The old address with `sap//ns/app` was wrong. It is unit-tested and build.md says it was not checked on a system. The user docs do not mention it: `USER-GUIDE.md` gives only the `…/sap/<bsp>/…` form and `CHANGELOG.md` does not list the changed address. Worth one sentence in each, marked as not opened on a real system.
- **Invalid first inbound skipped, next one used**: acceptable and documented. Nothing of a skipped inbound reaches the address (tested).
- **Key order of `inbounds`**: the number-like-keys exception is real, rare, and stated in the code and the user guide with `flpIntent` as the way out. Fine.
- **`flpIntent` checked again in `launchOptions`**: fine; it keeps the module safe on its own and an invalid value does not fall back to the manifest.

Other observations, none blocking:

- `src/launch.ts:51-57` repeats the connection rule of `validate()` and its BSP pattern is looser than `bspName()` (no length limits, any number of segments). Both are safe; the values are already validated upstream, so this is defence only. `encodeURIComponent` on values that passed these patterns changes nothing.
- A connection stored with an upper-case host or an explicit `:443` gives no option, but `validate()` rejects those profiles earlier with the same rule, so this cannot happen in `run()`.
- `src/config.ts`: `flpIntent` is in `KEYS`, type and form are checked with the same `check()` as the other keys, the key stays absent when not set, and unknown-key behaviour is unchanged. `Invalid flpIntent in` reaches the user only through `SHOWN`.
- `test/launch.test.cjs` last test reads `src/extension.ts` as text to assert the call site. It proves the wiring exists, not that it behaves; the behaviour of the message is only testable in an editor (`test/host.cjs`, not run here).
- The semantic object and action limits (30 and 60) and the character set are stricter than what SAP accepts in some cases (for example a namespaced semantic object is not possible). Such a target cannot be opened even through `flpIntent`. Acceptable for now and documented.
- `AGENTS.md` Layout does not list `launch.ts` among the engine files; build.md leaves this to the owner.
- No stale "Open in Browser" text is left in the docs or in `test/host.cjs`. The constitution asks for no ADR for these choices; they are recorded in build.md.
- Commits: two short one-line messages, nothing stray.
