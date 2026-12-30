---
gsd_state_version: "1.0"
current_phase: 1
current_phase_name: A solver I can explain
status: planning
stopped_at: Version 7 model tallies passed local simulations. The player can explain the expiration edge case and check the list in Bitburner.
last_updated: "2026-12-30T10:33:45.020Z"
last_activity: 2026-12-30
last_activity_desc: Added unsupported model tallies on home and verified older reports expire individually.
state_head: 888859fff3fed0751b31aa2380e28ea1c83ab959
progress:
  total_phases: 2
  completed_phases: 0
  total_plans: 0
  completed_plans: 0
  percent: 0
---

# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-12-20)

**Core value:** I should be able to explain why the code works and apply what I learned to the next problem.
**Current focus:** Phase 1 — A solver I can explain

## Current Position

Phase: 1 of 2 (A solver I can explain)
Plan: None yet
Status: Ready to discuss
Last activity: 2026-12-30 — Completed quick task 261230-37b to tally unsupported models by field agent version.

Progress: [░░░░░░░░░░] 0%

## Performance Metrics

**Velocity:**
- Total plans completed: 0
- Average duration: —
- Total execution time: 0 hours

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| - | - | - | - |

**Recent Trend:**
- Last 5 plans: None
- Trend: No data yet

## Accumulated Context

### Decisions

See the key decisions in PROJECT.md.

- I chose Proper 2-Coloring of a Graph on `n00dles` and shared the prompt and input for `contract-oKhEde.cct`.
- Ask me to explain my approach and trace a concrete example before we implement it together. If I get stuck, offer a small hint or counterexample and wait for me to try again. Keep solutions out of plans and test helpers.
- I authorized default submission for all tested solvers, including new ones. This supersedes Phase 2's original manual submission step. I can submit manually before starting a scan and I confirm live acceptance.
- `run contract-solvers.js` checks each exact game type before its first attempt and tries each eligible contract once per scan. Network scans continue after errors. Normal output groups unresolved files by type with a count and one example location per type.
- The scheduler requests a read-only preview on home every ten minutes. It selects the smaller installed scanner, shows one toast and prints a solvable count only when positive. `automate.js` preserves space for it at startup. Use `run contract-solvers.js --preview --details` to see prompts, candidate answers and tries. Append a host and filename to inspect one example.
- Scheduler v15 prefers `joesguns` and falls back to `n00dles` for XP. Each target requires root access and its current hacking level. Sharing can use all spare RAM if neither qualifies.
- The player wants Hacknet to accept slow upgrades when their cost is small relative to cash and to leave most contract rewards available. After one automatic starter, the defaults allow two hours of additional earnings plus 0.1% of cash per upgrade. Cap each round at 10% of cash. Cap net investment since install, including starter and manual costs, at the smaller of 10% or $1M plus 1% of estimated cash without Hacknet.

- The player chose to separate the darknet home and field roles to reduce RAM. Keep `run darknet-agent.js` on home. It deploys `darknet-field.js` version 7.
- The player wants encounter counts as a guide to choosing the next solver. Use `run darknet-agent.js --models` on home. The player traced three older reports dropping to two, one and zero. Each older report expires after ten minutes. Current counts survive restarts until upgrade. Version 7 is the first worker to report models.
- The player unlocks neighbors in the Dark Net browser. Each field worker needs its own session for automatic deployment. When browser access alone is available, the fallback is a terminal notice to start `darknet-field.js` on the target without arguments. Workers skip launches while RAM is short.
- The player proposed that returning field agents request full updates. They traced D's rescan after C disappeared. A and B were already complete, so only E and F remained. After a successful update from E, D marks E complete and moves to F. The temporary set lasts for one round. Only local tests call `createInitialSync`.
- The player described saving incoming transmissions before acknowledging them, processing rumors individually and matching reports on home by sender, recipient and transmission ID. Those ideas remain under discussion. Keep further coordination work tied to the player's own examples.

### Pending Todos

None yet.

### Blockers/Concerns

The player confirmed that Bitburner accepted the graph answer on `n00dles` and awarded Alpha Enterprises reputation. The live preview and attempt count check remain unverified.

The player traced a greedy counterexample, built the triangle solver and copied each row to preserve the original input. The simulated scan of `hong-fang-tea / contract-n7AoFe.cct` submitted `16` once. Live acceptance of this triangle answer is unconfirmed.

The player traced three combinations for 12 and explained the coin ordering rule, the dead end at a remainder of 2 and the reuse of cached counts. The simulated scan submitted `7914530` once for `sigma-cosmetics / contract-yyuQ27.cct`. The simulated preview kept all ten tries. Live acceptance is unconfirmed.

The player explained how the keyword repeats and the alphabet wraps after Z. They traced R with K yielding B and R with B yielding S at the start of the third keyword repetition. Bitburner accepted the syscore answer and eight other Vigenère answers, as confirmed by the player. The simulated targeted preview for `syscore / contract-e7uk9H.cct` kept all ten tries.

The player chose coins from 1 through n − 1 for Total Ways to Sum and traced all six stacks for 5, placing equal or smaller coins on top. Both sum solvers share the counter at the player's suggestion. For 55 the simulated scan submitted `451275` once and the preview kept ten tries. The player's explanation of an edge case, live preview and in-game acceptance are pending.

The player traced Algorithmic Stock Trader I on `[10, 2, 1, 8]`, explained why falling prices return zero and wrote the solver. The simulated scan submitted `177` once for `zer0 / contract-C8LUuo.cct`. A simulated preview preserved all five tries. The player's explanation of the finished code, live preview check and in-game acceptance are pending.

Live confirmation of scheduler RAM, preview notifications, XP eligibility, Hacknet spending limits and the darknet startup checks remains pending. Check RAM on both darknet scripts and verify the upgrade and inventory reports in game.

### Quick Tasks Completed

| # | Description | Date | Commit | Directory |
|---|-------------|------|--------|-----------|
| 261218-w56 | Discover and route coding contracts | 2026-12-19 | 28d2d34 | [261218-w56-discover-and-route-coding-contracts](./quick/261218-w56-discover-and-route-coding-contracts/) |
| 261219-3wn | Register the graph coloring solver and preview its answer | 2026-12-19 | 454238f | [261219-3wn-register-the-graph-coloring-solver](./quick/261219-3wn-register-the-graph-coloring-solver/) |
| 261219-44t | Submit tested graph coloring answers and keep a read-only preview | 2026-12-19 | 0d7a9ba | [261219-44t-submit-tested-graph-coloring-answers](./quick/261219-44t-submit-tested-graph-coloring-answers/) |
| 261219-602 | Test and submit minimum triangle path sums | 2026-12-19 | 9d485be | [261219-602-register-test-and-submit-minimum-triangl](./quick/261219-602-register-test-and-submit-minimum-triangl/) |
| 261219-saq | Preview Total Ways to Sum II | 2026-12-19 | 2f5a276 | [261219-saq-preview-total-ways-to-sum-ii](./quick/261219-saq-preview-total-ways-to-sum-ii/) |
| 261219-uex | Submit tested contract answers by default | 2026-12-19 | 8e665c9 | [261219-uex-auto-submit-tested-contract-answers](./quick/261219-uex-auto-submit-tested-contract-answers/) |
| 261219-upu | Scan all hosts and report unsolved contracts | 2026-12-19 | db87c0f | [261219-upu-scan-all-hosts-and-report-unsolved-contr](./quick/261219-upu-scan-all-hosts-and-report-unsolved-contr/) |
| 261219-ven | Schedule compact contract previews and group unresolved types | 2026-12-19 | 28513f8 | [261219-ven-schedule-compact-contract-previews](./quick/261219-ven-schedule-compact-contract-previews/) |
| 9 | Show every contract reward without a cap and keep unresolved contracts grouped | 2026-12-20 | f3f9ed3 | — |
| 261220-5xr | Register and test Vigenère encryption for syscore | 2026-12-20 | 688efb2 | [261220-5xr-register-and-test-vigenere-encryption-fo](./quick/261220-5xr-register-and-test-vigenere-encryption-fo/) |
| 11 | Record nine confirmed Vigenère solves and the player's explanation | 2026-12-20 | 750601b | — |
| 12 | Add --help and -h to the dynamic hack scheduler | 2026-12-20 | f8cbcd4 | — |
| 13 | Launch the Matrix background with custom settings from automate.js | 2026-12-20 | 7453263 | — |
| 14 | Prefix solvable contract notifications with INFO for the Matrix background | 2026-12-20 | 10c58ce | — |
| 261220-87r | Use n00dles as the scheduler XP fallback for joesguns | 2026-12-20 | 170448f | [261220-87r-use-n00dles-as-the-scheduler-xp-fallback](./quick/261220-87r-use-n00dles-as-the-scheduler-xp-fallback/) |
| 261220-8cv | Limit Hacknet spending to earned income after one starter node | 2026-12-20 | f2f8d20 | [261220-8cv-limit-hacknet-automation-spending-to-ear](./quick/261220-8cv-limit-hacknet-automation-spending-to-ear/) |
| 17 | Abbreviate current, target and remaining XP in the BitNode tooltip | 2026-12-22 | 29353d3 | — |
| 18 | Commit the existing Total Number of Primes solver and scan and preview tests | 2026-12-22 | 6d5b697 | — |
| 261223-068 | Register and test Total Ways to Sum | 2026-12-23 | 7c014d0 | [261223-068-register-and-test-total-ways-to-sum](./quick/261223-068-register-and-test-total-ways-to-sum/) |
| 261223-1xv | Scale Hacknet upgrades with available cash | 2026-12-23 | 06f4e1d | [261223-1xv-scale-hacknet-upgrades-with-available-ca](./quick/261223-1xv-scale-hacknet-upgrades-with-available-ca/) |
| 21 | Add Obsidian tasks for the GitHub branch migration and recurring pull request workflow | 2026-12-23 | 9e49652 | — |
| 261225-fza | Split the darknet home manager and field worker to reduce RAM | 2026-12-25 | 443b089 | [261225-fza-split-darknet-home-and-field-agents-to-r](./quick/261225-fza-split-darknet-home-and-field-agents-to-r/) |
| 261225-q4z | Register and test Algorithmic Stock Trader I | 2026-12-25 | d9faa5d | [261225-q4z-register-and-test-algorithmic-stock-trad](./quick/261225-q4z-register-and-test-algorithmic-stock-trad/) |
| 261229-2ee | Test the initial darknet synchronization queue | 2026-12-29 | 6f90d77 | [261229-2ee-test-the-initial-darknet-sync-queue](./quick/261229-2ee-test-the-initial-darknet-sync-queue/) |
| 25 | Verify the player's returning-neighbor example for the initial darknet sync queue | 2026-12-29 | 94954c2 | — |
| 261229-4mf | Recognize unlocked darknet hosts and skip deployments without enough RAM | 2026-12-29 | 0978593 | [261229-4mf-check-darknet-access-and-worker-ram](./quick/261229-4mf-check-darknet-access-and-worker-ram/) |
| 27 | Verify that a worker starting during authentication prevents a duplicate launch even with RAM to spare | 2026-12-29 | 3a19c1e | — |
| 261230-37b | Tally unsupported darknet models by agent version and expire older reports individually | 2026-12-30 | 888859f | [261230-37b-tally-unsupported-darknet-models-by-agen](./quick/261230-37b-tally-unsupported-darknet-models-by-agen/) |

## Deferred Items

| Category | Item | Status | Deferred At | Milestone |
|----------|------|--------|-------------|-----------|
| *(none)* | | | | |

## Session Continuity

Last session: 2026-12-30 10:34 UTC
Stopped at: All 205 tests passed. Ask the player to explain the result when an older and a current worker report the same model. Version 7 rollout, RAM, browser launch and the list still need live checks.
Resume file: .planning/quick/261230-37b-tally-unsupported-darknet-models-by-agen/261230-37b-SUMMARY.md
