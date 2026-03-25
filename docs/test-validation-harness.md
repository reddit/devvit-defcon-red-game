# Test Validation Harness

This repository now includes a focused harness for regression testing critical crisis-sim behavior.

## Run

- `npm run test:harness` - run the full harness once
- `npm run test:harness:watch` - watch mode while iterating
- `npm run validate:harness` - alias for CI-style validation run

## Scope

The harness is intentionally narrow and targets gameplay issues reported by players:

- Command parsing and execution alignment:
  - slash commands
  - plain-English directives
  - question guardrails (avoid accidental execution)
- Strategic planning surfaces:
  - naval options
  - allied coordination options
  - strike tempo (deliberate vs hipshot)
- Cabinet/COG depth:
  - structured lines of action
  - contingency guidance
  - legal continuity guidance
- State-accurate advisor behavior:
  - no "still airborne" talk after intercept/impact
- Hotline realism:
  - allied channels provide concrete coordination options
  - adversary channels preserve deterrence posture
- Command/state consequence guarantees:
  - conventional strikes resolve on a deterministic impact timer
  - scenario timeline updates mutate game state (not just narrative text)
  - scenario-triggered agent actions execute exactly once

## Harness Files

- `tests/harness/fixtures.ts`
- `tests/harness/commandParser.harness.test.ts`
- `tests/harness/orders.harness.test.ts`
- `tests/harness/advisorAndHotline.harness.test.ts`
- `tests/harness/stateImpact.harness.test.ts`
- `tests/harness/orderTypeCoverage.harness.test.ts`
- `tests/harness/replayDsl.ts`
- `tests/harness/replaySimulation.harness.test.ts`
- `tests/harness/scenarioValidator.harness.test.ts`
- `tests/harness/scenarioRuntime.harness.test.ts`
- `tests/harness/scenarioCatalog.harness.test.ts`
- `tests/harness/scenarioGeneration.harness.test.ts`

## Replay Harness

For deterministic end-to-end simulation checks, use the seeded replay helper:

- `runSeededReplay(...)` in `tests/harness/replayDsl.ts`
- supports commands, direct orders, ticks, and inline assertions
- uses deterministic seeded randomness to make runs repeatable in CI

## DSL Runtime Coverage

The harness now also validates the declarative scenario runtime pipeline:

- schema and semantic validation checks (`scenarioValidator.harness.test.ts`)
- interpreter execution for immediate, delayed, and chained effects (`scenarioRuntime.harness.test.ts`)
- replay integration with deterministic DSL fixtures (`replaySimulation.harness.test.ts`)

It also validates generated-scenario publishing and startup resolution:

- generated scenario catalog persistence/resolution (`scenarioCatalog.harness.test.ts`)
- AI bundle parsing + template/DSL validation (`scenarioGeneration.harness.test.ts`)

