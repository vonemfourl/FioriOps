# Fewer reads per deployment

Date: 2026-12-16. Status: proposed (needs the owner's decision; nothing is changed yet).

## Context

`node test/bench.cjs` (loopback SAP mock of `test/fake-sap.cjs`, 20 ms per answer, mocks only) counts the requests of one Incremental deployment of one changed file plus `Component-preload.js`:

| Files in the BSP | Reads at once | Requests | Seconds |
| ---------------: | ------------: | -------: | ------: |
|               10 |             1 |       51 |     1.1 |
|              100 |             1 |      348 |     7.3 |
|              500 |             1 |     1668 |    34.8 |
|              500 |             6 |     1668 |     6.4 |

About a third of the requests come from each of three full inventories (every folder listed, every file read and hashed):

1. Planning (`plan()` needs SAP's index; the review check compares it with the preview).
2. Before the first write, in `deploy()`: SAP must still equal the plan (`Remote changed. Preview again.`).
3. After the last write, in `deploy()`: the whole BSP must equal the planned result (`Final verification failed`).

Each uploaded file is also read before its write (its ETag for `If-Match`) and read back after it. The planning stage further repeats SAP's package lookup and transport check once per repository (`validate()` of the reading and of the writing repository), 3 to 4 times per deployment.

Constitution principle III requires a confirmation, a real `If-Match` ETag and a readback for every change. It does not require the full inventories 2 and 3.

## Options

- **A. Keep all three** (today). Safest against concurrent changes by others; slowest.
- **B. Inventory 2 becomes a listing plus the files of the plan.** Between planning and the first write only seconds pass, the user confirmed the plan in between, and every write still reads its file and sends that read's ETag, so a file changed by someone else in that window is still refused by SAP (412) or by the digest check before the write. What is no longer caught before the first write: a change to a file this deployment does not touch. That change is caught by inventory 3.
- **C. Inventory 3 becomes a listing plus the uploaded files' readback.** The readbacks already prove every uploaded file. The listing proves no file appeared or disappeared. A change by someone else to an untouched file after planning would no longer fail the deployment; it would show as a conflict in the next preview.
- **D. One package lookup and one transport check per deployment**, reused by the writing repository. No safety change: the writer's check is still made before the first write, the request is still checked against SAP's answer.

Each of B and C would save about one read per file of the BSP: for the 500-file Incremental above about 1000 of its 1668 requests. D saves 4 to 6 requests on every deployment.

## Proposal

Do D first (no change to what is checked). Decide B and C together after the live run of `PUBLISHING.md` ("Parallel reads") records real numbers; if parallel reads are switched on, the 500-file case drops to a few seconds without B and C, and they may not be worth the weaker check.

## Consequences

- Whatever is decided, every write keeps its read-before-write, real `If-Match` and readback (principle III), and nothing deletes or releases (principle IV).
- The benchmark stays in the repository so that the effect of each change is measured the same way.
