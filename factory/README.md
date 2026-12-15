# Software factory

Specs in `specs/` are built by a pipeline of agents, following ZazenCodes' [Software Factory for Claude Code v2](https://github.com/zazencodes/zazencodes-season-3/tree/main/src/software-factory-claude-code-v2).

```
spec (specs/NNN-name/spec.md)
        ▼
intake ── WAIT       → waits for the owner's decision
        │  REJECT     → not built, reason recorded
        ▼ ACCEPT, maybe rescoped; rates risk and surfaces
builder → commits on the job's branch, in its own git worktree
        ▼            ▲
gate ─FAIL───────────┤  factory/checks.sh; no reviewer runs on a failing build
        ▼ PASS       │
reviewers ─CHANGES───┘  code always; security and ux when intake flags them
        ▼ all PASS
approver ── APPROVE  → merged into the working branch, gate run again
         └─ ESCALATE → left for the owner, with the decision needed
```

## Local mode

The upstream factory takes its work from GitHub issues labelled `factory`, opens a pull request per job and merges it into `main` itself. This repository runs it in local mode instead (see `docs/adr/2026-12-15-specs-and-a-local-factory-drive-development.md`):

| Upstream | Here |
| :-- | :-- |
| A job is a GitHub issue | A job is a spec in `specs/` |
| spec-writer agent writes `spec.md` | The Spec Kit spec is the job's spec |
| Builder pushes `factory/<job>` and opens a draft PR | Builder commits on a local `factory/<job>` branch in a worktree, one job at a time; only the working branch is pushed |
| Approver's APPROVE merges the PR into `main` | APPROVE merges the job into the working branch; the owner decides what reaches `main` |
| `factory/bin/*` scripts keep `job.json` | The orchestrating session keeps `job.json`; the upstream scripts are GPLv3 and are not copied in |

To run the upstream factory unchanged (issues in, merged pull requests out), install it from the link above in a local Claude Code session with `gh` signed in. That lets agents merge into `main` without a person looking, so decide that first.

## Files

```
factory/config.json            concurrency, rounds, reviewer routing, protected paths
factory/checks.sh              the gate: lint, type check, unit tests, VSIX packaging
factory/jobs/<job>/job.json    the job's state
factory/jobs/<job>/intake.md   ACCEPT, NEEDS-INFO or REJECT, with scope, risk and surfaces
factory/jobs/<job>/build.md    what the builder did and the evidence per acceptance criterion
factory/jobs/<job>/round-N/    checks.md (gate) and review-*.md
factory/jobs/<job>/decision.md APPROVE or ESCALATE
```

A job has at most `max_rounds` build rounds. After that it goes to the owner.
