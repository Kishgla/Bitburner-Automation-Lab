---
phase: quick-261225-fza
plan: "01"
type: execute
wave: 1
depends_on: []
files_modified: [src/darknet-agent.js, src/darknet-field.js, tools/darknet-agent.test.mjs, tools/darknet-inventory.test.mjs, "notes/Darknet file processing.md"]
autonomous: true
requirements: [quick-261225-fza]
estimate:
  tokens: 23000
  raw_tokens: 23000
  tasks: 1
  confidence: low
must_haves:
  truths:
    - The usual manual and automatic launches start the home manager.
    - Workers run independently with only the field script installed.
    - Reports and cache receipts still reach home across manager restarts.
  artifacts:
    - path: src/darknet-agent.js
      provides: Home manager and inventory archive
    - path: src/darknet-field.js
      provides: Standalone worker
  key_links:
    - from: src/darknet-agent.js
      to: src/darknet-field.js
      via: Existing versioned worker launch
    - from: src/darknet-field.js
      to: src/darknet-agent.js
      via: Existing inventory reports on port 4850
---

<objective>
Reduce per-script RAM by separating the two existing roles while preserving gameplay.
</objective>

<context>
@AGENTS.md
@.planning/PROJECT.md
@.planning/STATE.md
@src/automate.js
@NetscriptDefinitions.d.ts
</context>

<tasks>
<task type="tracer" tdd="true">
  <name>Extract the field script and verify a report reaches the home inventory</name>
  <files>src/darknet-agent.js, src/darknet-field.js, tools/darknet-agent.test.mjs, tools/darknet-inventory.test.mjs, notes/Darknet file processing.md</files>
  <behavior>Exercise both real entry points in the existing simulations. Check the deployed filename and arguments at each hop, legacy version 4 upgrades, duplicate and newer workers, manager restart replay, cache receipts, and continued collection after failed deployment.</behavior>
  <action>Keep run darknet-agent.js and the automate.js launch on home. Extract the existing field role into standalone darknet-field.js. Keep each role's Netscript calls isolated and use ns.self().server for host checks. Preserve the unlock check, duplicate protection, versioned replacement across the rename, inventory format, maps, timing, notifications and retry behavior. Keep the player's existing coordination, authentication and contract logic unchanged. Limit mocks to game facilities. Update the usage notes with both filenames, upgrade and low-RAM restart guidance, and the commands mem darknet-agent.js and mem darknet-field.js for comparison with the original script.</action>
  <verify>
    <automated>node --test tools/darknet-agent.test.mjs tools/darknet-inventory.test.mjs tools/automate.test.mjs</automated>
    <automated>node --test tools/*.test.mjs</automated>
    <automated>npm run validate</automated>
  </verify>
  <done>Simulations pass with distinct scripts, existing behavior and safe upgrades. Validation adds no findings beyond the baseline. The notes explain how to measure both roles in game.</done>
</task>
</tasks>

<threat_model>
ASVS level 1. Unmitigated high or critical risks block completion.

## Trust Boundaries

Field reports reach the home archive through a shared game port.

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|---|---|---|---|---|---|
| T-261225-fza-01 | Tampering | Inventory | high | mitigate | Preserve report validation, archive safeguards and tests for unrelated traffic and damaged indexes. |
| T-261225-fza-02 | Denial of service | Worker RAM | medium | mitigate | Exercise duplicate prevention and legacy worker upgrades in simulations. |
| T-261225-fza-SC | Tampering | Dependencies | low | accept | Existing tools require no package installs. |
</threat_model>

<verification>Compare the charged calls against NetscriptDefinitions.d.ts. Reserve live RAM totals and gameplay confirmation for the player.</verification>
<success_criteria>Each role has a smaller set of charged calls and the simulated inventory flow stays intact.</success_criteria>

<output>
Record local results and pending live checks in .planning/quick/261225-fza-split-darknet-home-and-field-agents-to-r/261225-fza-SUMMARY.md.
</output>
