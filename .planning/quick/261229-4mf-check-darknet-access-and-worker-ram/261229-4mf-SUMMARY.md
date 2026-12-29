---
phase: quick-261229-4mf
plan: "01"
status: complete
subsystem: darknet
tags: [netscript, node-test]
requires:
  - phase: quick-261225-fza
    provides: Separate manager and field worker
provides: [Worker session and RAM checks, Manual launch notices]
affects: [darknet-agent, darknet-field]
tech-stack:
  added: []
  patterns: [Simulated game sessions]
key-files:
  created: []
  modified: [src/darknet-agent.js, src/darknet-field.js, tools/darknet-agent.test.mjs, tools/darknet-inventory.test.mjs, "notes/Darknet file processing.md"]
key-decisions:
  - Preserve manual workers and require a script session for automatic deployment.
requirements-completed: [quick-261229-4mf]
plan_head_before: 1023e53484313b45560f1d7fab2bc073c589e2b1
plan_head_after: 0978593bf8af78bae6989c0ad51708e2911409e5
actuals:
  tokens: 5085
  tasks: 1
  commits: 1
duration: 8min
completed: 2026-12-29
---

# Darknet worker access and RAM

Commit `0978593` updates the manager and field worker to version 6. With browser-only access, the player still needs to start `darknet-field.js` manually without arguments. A neighboring worker with its own game session can deploy automatically when enough RAM is free. Both scripts recognize manual launches.

## Verification

- The new guard and notice tests initially failed. All 45 focused tests and all 196 repository tests now pass. Simulations covered the player's A and B example, repeated RAM shortages, an exact fit and duplicate protection.
- Validation output matched the baseline exactly. It still reports 20 lint errors, 587 TypeScript errors and formatting issues in 25 files. None involve the darknet files.
- Live checks in Bitburner and the player's explanation of the finished code and an edge case remain pending.

## Deviations from Plan

None.

## Self-Check: PASSED

Verified the five files, the summary and the single task commit on the working branch.
