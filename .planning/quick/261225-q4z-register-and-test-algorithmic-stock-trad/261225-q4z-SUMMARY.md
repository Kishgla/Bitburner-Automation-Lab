---
phase: quick-261225-q4z
plan: "01"
status: complete
subsystem: coding-contracts
tags: [bitburner, netscript, node-test]
provides: [Algorithmic Stock Trader I registration, scan and preview tests]
affects: [contract-solvers, contract-preview]
key-files:
  modified: [src/contract-solvers.js, tools/contract-solvers.test.mjs, tools/contract-preview.test.mjs]
requirements-completed: [SOLVE-01, TEST-01, TEST-02]
requirements-pending: [LEARN-03, LIVE-01, LIVE-02]
plan_head_before: 53ffa5e325c34747bfb7fc4e195ec2146eca71d0
plan_head_after: d9faa5dae40e711ab2588dd3f3f4bf301522d65a
completed: 2026-12-25
---

# Quick task 261225-q4z — Algorithmic Stock Trader I

The player traced the best profit from 0 to 6 to 7 for `[10, 2, 1, 8]`, explained the zero default and wrote `algorithmicStockTraderI`. Commit `d9faa5d` preserves that logic and connects the exact game type to the registry and shared scan checks.

## Local results

- The simulated scan submitted **177** once for `zer0 / contract-C8LUuo.cct`. The targeted preview displayed the candidate and kept five tries. Both compact preview paths agreed, including on a valid answer of zero.
- A simulated rejection spent one try. The scanner continued to the next file. Failed runtime checks blocked only Trader I for the current scan.
- All 84 contract tests and all 184 repository tests passed. Prettier passed on the three changed code files.
- `npm run validate` still reported 20 lint errors and 25 files with formatting differences. TypeScript diagnostics fell from 588 to 587 after the solver's JSDoc update.

## Player follow-up

Explain how the loop boundaries handle a low price after the best sale. Check the remaining tries with `run contract-solvers.js --preview --details zer0 contract-C8LUuo.cct`. The player can submit manually or run the normal scanner and confirm the result in Bitburner. All checks so far used local data.
