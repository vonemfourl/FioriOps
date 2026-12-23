# Specs and a local factory drive development

## Decision

- Every feature starts as a Spec Kit spec in `specs/`. The priority order and grouping live in `specs/README.md`.
- Specs are built by a software factory pipeline (intake, builder, gate, reviewers, approver), following ZazenCodes' Software Factory for Claude Code v2.
- The factory runs in local mode: jobs come from specs, each job builds in its own git worktree, approved jobs are merged into the working branch, and nothing is merged into `main` by an agent.

## Why

- The plan has 18 features with different risk. A fixed pipeline with a gate and independent reviewers keeps SAP write paths from landing unreviewed.
- The upstream factory is driven by GitHub issues and merges pull requests itself. This repository's owner reviews what reaches `main`, so the merge step stops one level earlier.

## Rejected

- **Upstream factory unchanged.** It opens and merges pull requests into `main` without a person looking. Its scripts are GPLv3, and this project's licence is not decided yet, so they are not copied in.
- **Building features without specs.** `docs/FEATURE-PLAN.md` describes the design but not the acceptance criteria a reviewer can check.
