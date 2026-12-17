# Feature Specification: The first edit in a newly opened imported folder is compared with the import

**Feature Branch**: `032-import-handoff-first-edit`
**Created**: 2026-12-17
**Status**: Draft
**Input**: Review of 0.3.4 (finding R11, job 036-C, reproduced in a fresh fake workspace): "Seed the global handoff as importflow.ts does, without copying workspace state. Edit before Preview. The view offers a generic preview instead of the baseline diff described in the changelog." `src/importflow.ts:importApp` writes the baseline and the pointer `"bsp" + profile.id + folder` into the importing window's workspace state and a handoff `"handoff" + hash(canonical folder)` into global state. A new window starts with empty workspace state; `src/local.ts:savedKey` finds no pointer, and the handoff is read only by the deployment path (`src/deployment.ts:targetKeys`, `chooseLiveBsp`). The test "after Use SAP Version as Baseline, an edit is compared with that baseline" in `test/commands.test.cjs` copies workspace state into its second editor, so it never saw the gap.

## Problem Statement

0.3.4 promises that an imported application "keeps the state of the import as its baseline, also when you open it in a new window" (USER-GUIDE "Full or incremental"; CHANGELOG 0.3.4). The import's own notification offers **Open in New Window**, the most common next step. In that window the first edit shows "Local files changed · no deployment from this workspace yet · preview to compare with SAP" until a preview runs. The developer cannot see which files they changed since the import without signing in to SAP, and the Applications view counts nothing against a baseline.

## Goals & Non-Goals

**Goals**

- On the first local comparison in a window (`localEdit()`), when the workspace has no baseline pointer, no preview, and no History entry for the folder, adopt the import handoff of the folder's real path into workspace state: the baseline at `key(target, root)` and the pointer `"bsp" + profile.id + root`, exactly as the importing window holds them.
- Adopt only an unambiguous, unexpired, well-formed handoff: its address and client match exactly one saved connection, or match the connection the workspace last chose for this folder; it is at most 30 days old; and nothing in the workspace names another BSP or connection for this folder.
- Never replace a baseline already stored at that key; never act while a History entry (an unresolved retry included) exists for the folder.
- Zero requests to SAP, no sign-in, no secret read.

**Non-Goals**

- The Applications view wording ("1 file to deploy" without a target name): spec 026 (job 035-D, status model) owns it. Re-verify after spec 026.
- An explicit "active baseline reference" record (see Open Decisions).
- Changing how the deployment path consumes the handoff (`targetKeys()` keeps adopting and removing it) or its 30-day cleanup at activation (`dropOldHandoffs()`).
- Simulation: imports are live only; there is no simulated handoff.

## User Scenarios & Testing

### User Story 1 - Open in New Window, edit, see the change against the import (Priority: P1)

**Why this priority**: The documented 0.3.4 behaviour does not hold for the most common path after an import.

**Independent Test**: Two editor instances sharing only global state; a loopback SAP counts requests.

**Acceptance Scenarios**:

1. **Given** a folder imported from ZAPP in window 1, **When** window 2 opens it with empty workspace state and `webapp/Component.js` is edited, **Then** Changes to Deploy shows "1 file changed since the baseline", "Changed locally (1)", "Component.js · changed", and no request reaches SAP.
2. **Given** the same, **Then** window 2's workspace state holds the import's baseline at `key({ system, client, bsp: "ZAPP" }, root)` and `"bsp" + profile.id + root` = `"ZAPP"`, and the global handoff is still there for the first deployment to consume.

### User Story 2 - Nothing is guessed (Priority: P1)

**Acceptance Scenarios**:

1. **Given** two saved connections with the same address and client and no remembered choice for the folder, **When** a file is edited, **Then** nothing is adopted, no `sel…` or `bsp…` key is written, and the generic "Local files changed" row is shown.
2. **Given** the same two connections and a remembered choice of one of them for ZAPP, **Then** the handoff is adopted for that connection.
3. **Given** a handoff older than 30 days, dated in the future, or malformed (index values that are not SHA-256 digests, an invalid BSP name), **Then** nothing is adopted.
4. **Given** a remembered choice of another BSP (ZOTHER) or another connection for this folder, **Then** nothing is adopted.

### User Story 3 - Existing state wins (Priority: P1)

**Acceptance Scenarios**:

1. **Given** a cancelled deployment of this folder in History, **When** a file is edited, **Then** "Continue Deployment" stays first, and no baseline or pointer is written.
2. **Given** a baseline already stored at the key for ZAPP and this folder (for example from a connection that was removed and added again), **Then** that baseline is kept unchanged, the pointer is written, and the edit is compared with that baseline.

### Edge Cases

- **Two windows open the same imported folder**: each adopts into its own workspace state; the handoff stays until a deployment in one of them removes it.
- **Connection deleted after the import**: no matching connection, nothing adopted (the deployment path then tells the user, as today).
- **Folder path spelled differently** (symbolic link, Windows 8.3 short name): the handoff key uses the real path (`c.canonical(root)`); baseline and pointer use `root` as the workspace lists it, like `importApp()` and `savedKey()`.
- **A handoff that expires during a long session** is not adopted (checked on each comparison); `dropOldHandoffs()` removes it at the next activation.
- **Preview on screen**: the local view uses the preview's baseline; adoption does not run.

## Requirements

### Functional Requirements

- **FR-001**: `localEdit()` MUST call the adoption only when there is no preview on screen, no History entry for `root`, and `savedKey()` found nothing.
- **FR-002**: The adoption MUST read only workspace state, global state, the saved connections and the folder's real path. It MUST NOT create a session, read a secret or send a request.
- **FR-003**: A handoff MUST be adopted only when: `system`, `client`, `bsp` are strings; `bsp` passes `bspName()`; `index` is a plain object whose keys are non-empty and whose values match `/^[0-9a-f]{64}$/`; `ts` is a finite number with `0 <= now - ts <= HANDOFF_DAYS * 864e5`.
- **FR-004**: The connection MUST be the only saved connection with `url === system` and `client === client`; with several, the one whose id `sel<root>.profile` names; otherwise nothing is adopted.
- **FR-005**: Nothing MUST be adopted when `sel<root>` exists and names another connection or another BSP, or `"bsp" + profile.id + root` exists with another BSP.
- **FR-006**: The baseline `{ index: handoff.index, build: "" }` MUST be written at `key({ system, client, user: "", pkg: "", bsp, request: "" }, root)` only when that key holds nothing; the pointer `"bsp" + profile.id + root` MUST be written in both cases; the log says "Baseline from the import of <BSP> used." when the baseline is written.
- **FR-007**: The global handoff MUST NOT be removed by the adoption.
- **FR-008**: `HANDOFF_DAYS` MUST be defined once, in the engine (`src/deployment.ts`), and used by both the adoption and `dropOldHandoffs()`.

### Key Entities

- **Handoff** (global state `"handoff" + hash(real path)`): `{ system, client, bsp, index, ts }`, unchanged.
- **Baseline pointer** (workspace state `"bsp" + profile.id + root`): the BSP last used or imported for this folder on that connection; read by `savedKey()` and `chooseLiveBsp()`.

## Success Criteria

- **SC-001**: The red tests of the Test Plan fail at `HEAD` and pass after the change; every new test asserts zero requests to the loopback SAP.
- **SC-002**: No golden trace changes.
- **SC-003**: `bash factory/checks.sh` passes.

## Assumptions

- The review probe `review-status-handoff.cjs` (036-C.1) expects Applications text with "ZAPP" and "1 local" and a "Local Changes" row; neither wording exists in the current code. The acceptance here uses the current Changes to Deploy labels ("1 file changed since the baseline"). Spec 026 may change the Applications text; re-verify after spec 026.
- Spec 024 adds a journal id to the "Continue Deployment" row of `localEdit()`; this spec only adds a line before `base` is computed. Re-verify after spec 024 and spec 026 (which may replace `savedKey()` with its status model).
- `localEdit()` is 99 lines and gains 1 line; the adoption is a new function in `src/local.ts`. `activate()` (139 lines) gains none: only an import changes in `src/extension.ts`.

## Proposed Architecture

```mermaid
flowchart TD
  E[local edit] --> L{"preview or History entry?"}
  L -- yes --> X[existing path]
  L -- no --> S{"savedKey()"}
  S -- found --> B[compare with baseline]
  S -- none --> H["importedBase(): handoff of the real path"]
  H -- valid, one connection, no other target --> W["write baseline if absent, and the pointer"] --> B
  H -- otherwise --> G[generic: preview to compare]
```

1. `src/deployment.ts`: `export const HANDOFF_DAYS = 30;` and `export function validHandoff(h: unknown, now: number): h is Handoff` next to the `Handoff` type.
2. `src/local.ts`: `importedBase(c, root)` implements FR-002–FR-007 and returns `{ k, bsp }` or `undefined`; `localEdit()` uses it when `savedKey()` returns nothing.
3. `src/extension.ts`: removes its own `HANDOFF_DAYS` and imports it from `./deployment`.

## Alternatives Considered

1. **Adopt at activation for every workspace folder.** Rejected: `activate()` is 139 lines and its refresh runs before connections may be loaded; the first comparison is where a baseline is needed, and adoption there is idempotent.
2. **Copy the importing window's workspace state.** Impossible: VS Code gives each workspace its own state.
3. **Store the whole baseline in global state for every folder.** Rejected: global state is shared by all workspaces and would grow with every deployment; the handoff exists only for the window change after an import.
4. **Remove the handoff when adopted.** Rejected: the deployment path (`targetKeys()`) still needs it to tell a mismatching target apart ("was imported from … this run compares directly with SAP"), and `chooseLiveBsp()` proposes the BSP from it; a second window on the same folder would lose it.
5. **Pick the first matching connection when several match.** Rejected: the probe 036-C.2 and the finding ask for no guessed binding; a wrong pointer would make the next deployment propose that connection's BSP.
6. **Add an explicit "active baseline reference" record** (the finding's wording). Deferred to Open Decision 1: the pointer `"bsp" + profile.id + root` already plays that role for import, reconcile and deployment; spec 026 is the place to replace it.

## Risks & Mitigations

| Risk                                                             | Mitigation                                                                                                           |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| A stale handoff from an earlier import of a reused folder name.  | The handoff is keyed by the real path and expires after 30 days; a remembered other target blocks adoption (FR-005). |
| The adopted baseline is wrong for the folder's actual SAP state. | It is only a local comparison; the preview and the deployment read SAP and detect conflicts as for any baseline.     |
| A malformed global state value crashes the local view.           | FR-003 validates the shape first.                                                                                    |
| Two matching connections with different users.                   | Not adopted unless the workspace already chose one (FR-004).                                                         |

## Open Decisions

1. **Explicit active-baseline record.** Options: (a) keep the existing pointer `"bsp" + profile.id + root` (recommended; same as the importing window, read by `savedKey()` and `chooseLiveBsp()`); (b) add a new workspace key `"base" + root` = `{ k, profile, bsp }` written on import, adoption, reconcile and deployment. Default (a); revisit in spec 026.
2. **Apply the same validation in `targetKeys()`.** Options: (a) leave `targetKeys()` as it is (recommended; existing tests seed handoffs with non-digest values and the deployment reads SAP anyway); (b) validate there too. Default (a).

## Detailed Implementation Plan

### Target Scope & File Boundary

Modified:

- `src/deployment.ts` (new exports `HANDOFF_DAYS`, `validHandoff`)
- `src/local.ts` (`localEdit`, new `importedBase`, imports)
- `src/extension.ts` (remove the local `HANDOFF_DAYS`, import it)
- `test/live.test.cjs`
- `test/package.test.cjs` (the import pin of `src/local.ts`)
- `CHANGELOG.md`, `USER-GUIDE.md` (line 74), `ARCHITECTURE.md` (row `local.ts`), `TEST-RESULTS.md`

Not touched: `src/importflow.ts`, `targetKeys()`, `activate()` body, `test/traces/`.

### Phase 1 - Move the constant (behaviour-preserving)

1. `src/deployment.ts`, after `type Handoff`: `/** Days an import's baseline waits for its folder (global state). */ export const HANDOFF_DAYS = 30;`
2. `src/extension.ts`: delete `const HANDOFF_DAYS = 30;` (line 76) and add `HANDOFF_DAYS` to the import list from `"./deployment"`.

`npx tsc && node --test test/commands.test.cjs`: green, traces unchanged.

### Phase 2 - Failing-first tests (recorded red)

Add the tests of the Test Plan; record red and guard results in `factory/jobs/<job>/`.

### Phase 3 - Adoption

1. `src/deployment.ts`, after `HANDOFF_DAYS`:

   ```ts
   /** An import's handoff that may be used: well formed and not expired. */
   export function validHandoff(h: unknown, now: number): h is Handoff {
     if (!h || typeof h !== "object" || Array.isArray(h)) return false;
     const x = h as Handoff;
     if (
       typeof x.system !== "string" ||
       typeof x.client !== "string" ||
       typeof x.bsp !== "string" ||
       !/^(\/[A-Z0-9_]{1,10}\/)?[A-Z0-9_]{1,15}$/.test(x.bsp) ||
       typeof x.ts !== "number" ||
       !Number.isFinite(x.ts) ||
       now - x.ts < 0 ||
       now - x.ts > HANDOFF_DAYS * 864e5 ||
       !x.index ||
       typeof x.index !== "object" ||
       Array.isArray(x.index)
     )
       return false;
     return Object.entries(x.index).every(
       ([n, d]) =>
         n !== "" && typeof d === "string" && /^[0-9a-f]{64}$/.test(d),
     );
   }
   ```

   (The BSP pattern is `bspName()`'s from `src/filestore.ts`, used as a test instead of a throw.)

2. `src/local.ts`:
   - Imports: `hash` from `./build` (with `isText`, `snapshot`); `Handoff`, `validHandoff` from `./deployment` (with `Ctx`, `Selection`, `history`).
   - In `localEdit()`, replace `const saved = pv || last ? undefined : savedKey(c, root);` with

     ```ts
     const saved =
       pv || last
         ? undefined
         : (savedKey(c, root) ?? (await importedBase(c, root)));
     ```

   - Add after `savedKey()`:

     ```ts
     /**
      * The baseline an import recorded for this folder in another window
      * (global state, see importApp()), taken over by this workspace on its
      * first local comparison: only an unexpired, well-formed record whose
      * address and client name exactly one saved connection, or the one last
      * chosen here, and only when nothing here names another target. A
      * baseline stored at its key is never replaced. State only: no request to
      * SAP. The record stays for the deployment (targetKeys()) to use.
      */
     async function importedBase(c: Ctx, root: string) {
       const { state, g, ui } = c;
       const h = g.get<Handoff>("handoff" + hash(await c.canonical(root)));
       if (!validHandoff(h, Date.now())) return undefined;
       const sel = state.get<Selection>("sel" + root);
       const same = c
         .profiles()
         .filter((p) => p.url === h.system && p.client === h.client);
       const p =
         same.length === 1 ? same[0] : same.find((x) => x.id === sel?.profile);
       if (!p || (sel && (sel.profile !== p.id || sel.bsp !== h.bsp)))
         return undefined;
       const known = state.get<string>("bsp" + p.id + root);
       if (known !== undefined && known !== h.bsp) return undefined;
       const k = key(
         {
           system: h.system,
           client: h.client,
           user: "",
           pkg: "",
           bsp: h.bsp,
           request: "",
         },
         root,
       );
       if (!state.get<Base>(k)) {
         await state.update(k, { index: h.index, build: "" } satisfies Base);
         ui.log("Baseline from the import of " + h.bsp + " used.");
       }
       await state.update("bsp" + p.id + root, h.bsp);
       return { k, bsp: h.bsp };
     }
     ```

3. `test/package.test.cjs`, test "a local edit cannot reach SAP: src/local.ts imports no client": the pinned imports become `["build", ["hash", "isText", "snapshot"]]` and `["deployment", ["Ctx", "Handoff", "Selection", "history", "validHandoff"]]`; the `core` and `flow` entries stay. Neither new name sends a request, so the test keeps its purpose.

   `npx prettier --write src/local.ts src/deployment.ts src/extension.ts`.

### Phase 4 - Documents

1. `USER-GUIDE.md` line 74: "An application imported with **Import BSP Application from SAP** keeps the state of the import as its baseline, also when you open it in a new window or add it to the workspace: your first edit there is compared with it, without signing in. If two connections have the same address and client, the baseline is used once you have chosen one of them for the folder."
2. `ARCHITECTURE.md`, `local.ts` row: append "In a window that has no baseline for the folder yet, it takes over an import's handoff from global state (unexpired, one matching connection)."
3. `CHANGELOG.md` under `## Unreleased`: "**The first edit after Open in New Window is compared with the import.** A folder imported in another window now shows the files changed since the import from the first edit, without a preview or a sign-in. Nothing is taken over when two connections have the same address and client and none was chosen for the folder, when the import is older than 30 days, or when the folder already has a deployment or another target. Tested in the test editor with a loopback SAP that receives no request."
4. `TEST-RESULTS.md`: red-then-green record and the gate run, observed values only.

### Phase 5 - Gate

`bash factory/checks.sh`; `git diff test/traces/` empty.

### Test Plan

All in `test/live.test.cjs` (a loopback SAP proves zero requests). Add at the top: `const crypto = require("node:crypto");`, `const { editor, load, Memento } = require("./vscode-fake.cjs");` (extend the existing import), `const { prepare, digests, hash } = require("../out/build");`, `const { key } = require("../out/core");`, and the helpers

```js
const settled = async (api) => {
  await new Promise((r) => setTimeout(r, 450));
  await api.edits();
};
const labels = (ed) =>
  ed
    .rows()
    .flatMap((r) => [
      r.label,
      ...(r.children ?? []).map((c) => "  " + c.label + " · " + c.description),
    ]);
/**
 * A folder imported from ZAPP in another window: global state holds the
 * connections and, after `seed`, the handoff; this window's workspace state
 * starts empty. Returns after one local edit of Component.js.
 */
async function secondWindow(
  t,
  { connections, handoff, workspace: ws0 = () => ({}) },
) {
  const { ws, root } = workspace();
  t.after(() => fs.rmSync(ws, { recursive: true, force: true }));
  const pass = crypto.randomUUID();
  const srv = await serve(t, undefined, { password: pass });
  const g = new Memento();
  await g.update("connections", connections(srv.profile));
  const ed = editor(ws, g);
  ed.ctx.extensionMode = ed.vscode.ExtensionMode.Test;
  for (const [k, v] of Object.entries(ws0(srv.profile, root)))
    await ed.ctx.workspaceState.update(k, v);
  await ed.ctx.secrets.store(srv.profile.id, pass);
  const { api } = load(ed);
  await api.refresh;
  // Written after activation, so the activation cleanup leaves it alone.
  const index = digests((await prepare(root, "webapp")).files);
  const hk = "handoff" + hash(fs.realpathSync.native(root));
  if (handoff) await g.update(hk, handoff(srv.profile, index));
  srv.seen.length = 0;
  const file = path.join(root, "webapp", "Component.js");
  fs.appendFileSync(file, "\n// edited\n");
  ed.touch("change", file);
  await settled(api);
  const base = key(
    { system: srv.profile.url, client: srv.profile.client, bsp: "ZAPP" },
    root,
  );
  return { ed, root, srv, g, hk, index, base };
}
const imported = (p, index, more = {}) => ({
  system: p.url,
  client: p.client,
  bsp: "ZAPP",
  index,
  ts: Date.now(),
  ...more,
});
```

(The option `workspace` is renamed `ws0` inside, so the file's `workspace()` helper stays reachable.)

Drafting check (scratch copy, not a record): at HEAD tests 1, 3 and 7 fail and 2, 4, 5 and 6 pass; with Phase 3 all seven pass, the whole suite passes once the `package.test.cjs` pin is updated, and `test/traces/` is unchanged.

1. "a folder imported in another window: the first edit is compared with the import, without SAP" (red): `secondWindow(t, { connections: (p) => [p], handoff: imported })`. Assert `labels(ed)` deep-equals `["1 file changed since the baseline", "Changed locally (1)", "  Component.js · changed"]`; `srv.seen` deep-equals `[]`; `ed.ctx.workspaceState.get(base)` deep-equals `{ index, build: "" }`; `ed.ctx.workspaceState.get("bsp" + srv.profile.id + root) === "ZAPP"`; `g.get(hk)` is still defined; `ed.log` contains "Baseline from the import of ZAPP used.".
2. "an import's baseline is not guessed between two connections with the same address and client" (guard): `connections: (p) => [p, { ...p, id: "c2", name: "DEV2" }]`. Assert `labels(ed)[0] === "Local files changed"`; no workspace key starts with `"sel"` or `"bsp"`; `ed.ctx.workspaceState.get(base)` undefined; `srv.seen` empty.
3. "with two such connections, the one chosen for the folder takes the import's baseline" (red): as 2, plus `workspace: (p, root) => ({ ["sel" + root]: { profile: p.id, pkg: "$TMP", bsp: "ZAPP", description: "", source: "webapp" } })`. Assert the labels of test 1 and `srv.seen` empty.
4. "an expired, future or malformed import record is not used" (guard): three runs with `handoff: (p, i) => imported(p, i, { ts: Date.now() - 31 * 864e5 })`, `… { ts: Date.now() + 864e5 }`, and `… { index: { "Component.js": "teammate" } }`. Each: `labels(ed)[0] === "Local files changed"`, `get(base)` undefined, `srv.seen` empty.
5. "another target remembered for the folder keeps the import's baseline out" (guard): `workspace: (p, root) => ({ ["sel" + root]: { profile: p.id, pkg: "$TMP", bsp: "ZOTHER", description: "", source: "webapp" } })`. Assert `get(base)` undefined and `get("bsp" + p.id + root)` undefined, `srv.seen` empty.
6. "a cancelled deployment stays first; the import's baseline is not taken" (guard): `workspace: (p, root) => ({ history: [{ target: { system: p.url, client: p.client, user: p.user, pkg: "$TMP", bsp: "ZAPP", request: "" }, root, id: "j1", start: new Date().toISOString(), mode: "Full", git: "-", planned: ["Component.js", "Component-preload.js"], completed: ["Component.js"], failed: [], uncertain: [], result: "Cancelled" }] })`. Assert `labels(ed)[0] === "Continue Deployment"`, `get(base)` undefined, `get("bsp" + p.id + root)` undefined, `srv.seen` empty.
7. "a baseline already stored for the import's target is kept" (red): `workspace: (p, root) => ({ [key({ system: p.url, client: p.client, bsp: "ZAPP" }, root)]: { index: { "x.js": "1".repeat(64) }, build: "b" } })`. Assert `get(base)` deep-equals that value; `get("bsp" + p.id + root) === "ZAPP"`; `labels(ed)[0]` matches `/since the baseline$/`; `srv.seen` empty.
