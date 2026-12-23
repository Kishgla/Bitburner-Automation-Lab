---
phase: quick-261223-1xv
plan: "01"
subsystem: hacknet
tags: [bitburner, hacknet, budgeting]
requires: []
provides: [Cash-based Hacknet upgrade limits]
affects: [hacknet-automator]
tech-stack:
  added: []
  patterns: [Install accounting, marginal income estimates]
key-files:
  created: []
  modified: [src/hacknet-automator.js, tools/hacknet-automator.test.mjs, README.md]
key-decisions:
  - Cap each purchase by cash and expected earnings and track net spending since installation.
requirements-completed: [quick-261223-1xv]
actuals:
  tokens: 4024
  tasks: 1
  commits: 1
plan_head_before: 6268d94854270cd3a724272e14eda85d6ea81494
plan_head_after: 06f4e1d5612007bc58f273d4d0bf8c89e8e3cad3
duration: 3min
completed: 2026-12-23
status: complete
---

# Quick task 261223-1xv — Scale Hacknet upgrades with available cash

Commit `06f4e1d` keeps the starter and 10% round limit. Later purchases must fit both the installation budget and two hours of extra income plus 0.1% of cash. The script ranks eligible options by extra income per dollar and skips hash upgrades.

The simulated $100,000 upgrade earning $1 per second qualified at $92.8M. A $100M balance with no prior net investment allowed $2M across rounds and restarts. Tests also cover manual spending, install resets and failed purchases.

## Verification

All 17 Hacknet tests and all 171 tests in the full suite passed. Focused ESLint, Prettier and `git diff --check` passed. `npm run validate` retained the baseline of 20 lint errors, 588 TypeScript diagnostics and 25 files with formatting issues. No changed file had findings.

A separate simulation started with $100,000 and added three $25M rewards a second apart. With standard cash node multipliers and no unrelated spending, the automator left $73,356,335 one minute after processing the third reward. Net investment stayed within $1,751,000.

No live game actions occurred. In-game confirmation remains pending.

## TDD Gate Compliance

The initial windfall test failed before implementation and passed afterward. The quick plan combined tests, implementation and README in one commit, so there is no separate failing-test commit.

## Self-Check: PASSED

All three files and the summary exist. Commit `06f4e1d` is in the current branch history.
