---
phase: quick-261225-fza
plan: "01"
subsystem: darknet
tags: [bitburner, netscript, ram, inventory]
requires: []
provides:
  - Home inventory manager and standalone version 5 field worker
affects: [darknet]
actuals:
  tokens: 10961
  tasks: 1
  commits: 2
plan_head_before: 128957207f79781cd0f1ef2e06acddbbd6b92799
plan_head_after: 443b089330578677f56aadaf0c843cd358854a90
tech-stack:
  added: []
  patterns: [Standalone Netscript entry points]
key-files:
  created: [src/darknet-field.js]
  modified: [src/darknet-agent.js, tools/darknet-agent.test.mjs, tools/darknet-inventory.test.mjs, "notes/Darknet file processing.md"]
key-decisions:
  - Keep darknet-agent.js as the home entry point and use darknet-field.js version 5 on remote hosts.
  - Keep the field worker free of imports so each hop needs only one script.
requirements-completed: [quick-261225-fza]
coverage:
  - id: D1
    description: Launch, upgrade and collect reports from standalone field workers.
    requirement: quick-261225-fza
    verification:
      - kind: integration
        ref: node --test tools/darknet-agent.test.mjs tools/darknet-inventory.test.mjs tools/automate.test.mjs
        status: pass
    human_judgment: false
  - id: D2
    description: Compare live RAM usage and confirm the upgrade in Bitburner.
    requirement: quick-261225-fza
    verification: []
    human_judgment: true
    rationale: Only the game can report actual script RAM and live inventory updates.
duration: 10min
completed: 2026-12-25
status: complete
---

# Quick task 261225-fza — Split the darknet home and field agents

**Home now runs the inventory manager and deploys only the standalone field worker to darkweb.**

## Accomplishments

- Commit `33b8236` preserves `run darknet-agent.js`, automatic startup, the unlock check and port 4850. Workers now look for the manager by its home filename to replay discoveries and cache receipts after a restart.
- Version 5 starts before retiring a remote version 4 worker. A failed launch leaves the old process running and the manager available to collect reports. The usage notes cover recovery when both versions cannot fit at once.
- A version 4 neighbor can still launch the old filename on an upgraded host. Commit `443b089` checks for that case each scan. The regression test failed before the fix and passed afterward.
- Both entry points use `ns.self().server`. The local declarations list 6.15 GB of distinct charged calls in the original script, 2.50 GB in the manager and 6.10 GB in the worker. These figures exclude base RAM. The worker saves only the 0.05 GB hostname lookup because archive and port reads already cost zero.

## Verification

- The first launch test failed on the expected copy argument. The old manager copied `darknet-agent.js` to darkweb where the test expected `darknet-field.js`. The GSD TAP check returned `RED_EVIDENCE_OK`.
- All 33 focused tests and all 177 Node tests passed after the upgrade fix. Coverage includes both entry points, versioned launches, duplicates, wrong hosts, unavailable scripts, failed transfers and launches, replay, cache receipts, damaged indexes and unrelated port traffic.
- `npm.cmd run validate` still reports the existing 20 lint errors, 588 TypeScript diagnostics and 25 formatting findings outside the changed files. ESLint and Prettier passed on both scripts and both test files.

## TDD Gate Compliance

The initial refactor and the follow-up upgrade fix each include their regression tests.

## Live checks

Compare `mem darknet-agent.js` and `mem darknet-field.js` with the original script in Bitburner. Restart the manager on home and confirm version 5 runs on darkweb and reports reach the home index. These checks remain with the player.

## Self-Check: PASSED

All five task files and this summary exist. Git confirmed that `33b8236` and `443b089` are in the current branch history.
