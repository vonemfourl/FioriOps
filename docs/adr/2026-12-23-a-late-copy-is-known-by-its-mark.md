# A late copy of the connections is known by its mark, not by its value

Date: 2026-12-23. Tested with an in-memory store and SAP service mocks only; two real VS Code windows have not been tested.

## Context

VS Code keeps an extension's global state as one block and hands every write back a moment later. A late copy can replace a newer write, and a deleted connection was there again in CI. `src/kept.ts` wrote its own value back whenever it saw a value it had replaced. It could not tell a late copy from another window that chose the earlier connection again: DEV, QAS, DEV became QAS once more. It also repeated a write that VS Code had refused.

## Decision

- Every write of `connections` and `active` gets a random mark, stored beside it as `mark:<key>`. A state is the mark and the value together. Only a state this window replaced itself is a late copy and is written back, at most three times. Any other state stands, also one an earlier release wrote without a mark.
- The mark and its value are written in one tick, which VS Code saves and hands back as one block (`extHostMemento.ts`, read for 1.96.4 and the main branch of 2026-12-23). Written one after the other, a copy from between them had the new mark and the earlier value, and in one CI run on Windows a connection was gone right after it was added.
- A write counts once VS Code has accepted it. A refused one is neither reported nor sent again. If the editor's memory holds it all the same, the default connection becomes none and the list goes back to what it was.
- Writes of one window go one after the other.
- Packages and transport requests remembered for a connection are not written back any more. They only mark entries of a list.
- An id is never given twice, so a window never lists a connection it deleted again. A default connection that is gone is not replaced by another one unasked.
- Right before the first write the confirmed connection must still be saved with the same address, client, user and CA file. Otherwise the run stops and nothing is sent. The default connection plays no part in this.

## Why

- The connection decides which SAP system is written to. When in doubt, the saved choice stands and the user is asked.

## Rejected

- **Stop writing back the default connection only.** The list of connections has the same fault: one added here and deleted in another window came back.
- **A revision number.** Two windows can give the same one. VS Code has no compare-and-swap for state, so the number would promise an order that does not exist.
- **Value, writer and revision in one record.** Earlier releases read `connections` as a list and would not open it.

## Open

- Another window's change that has not reached this window yet can still be overwritten within the second in which late copies are written back. The API offers no way to see it. The check before the first write reads the same store, so it has the same limit. A confirmed deployment never goes to another system because of it: its target is fixed when it is confirmed.
- To be tried by hand with two real windows: `docs/live-qualification.md`.

## Amendment for spec 052

During the repair window, a newly observed external mark supersedes the previous repair value. A delayed echo of a known older state can restore only that latest observed choice. An unmarked or inconsistent update ends repair for that key. This cannot order changes that VS Code has never delivered.

The saved profile is checked again immediately before each mutating HTTP request, including CSRF retries. A connection change cannot reverse earlier uploads or remove an already created transport.
