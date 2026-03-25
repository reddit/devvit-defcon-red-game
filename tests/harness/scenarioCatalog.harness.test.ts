import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../src/server/game/scenarios';
import {
  getBuiltInScenarioIds,
  resolveScenarioDefinition,
  savePublishedScenarioBundle,
} from '../../src/server/game/scenarioCatalog';
import type { ScenarioDefinition } from '../../src/shared/types/game';
import type { ScenarioDslPackageV1 } from '../../src/shared/types/scenarioDsl';

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    get: async (key: string): Promise<string | null> => (store.has(key) ? store.get(key)! : null),
    set: async (key: string, value: string): Promise<void> => {
      store.set(key, value);
    },
  };
}

function createGeneratedScenarioDefinition(scenarioId: string): ScenarioDefinition {
  return {
    id: scenarioId,
    name: 'Generated Harness Scenario',
    summary: 'Synthetic generated scenario for resolver tests',
    trueAttribution: 'Russia',
    intentionalAttack: true,
    warheadArmed: true,
    isRealThreat: true,
    warheadType: 'nuclear',
    briefingTitle: 'GENERATED BRIEFING',
    briefingText: 'Synthetic generated scenario briefing text.',
    preamble: 'Synthetic generated preamble.',
    threatLevel: 'SEVERE',
    alertType: 'MISSILE_ALERT',
    radarSignature: 'Synthetic launch signature',
    commsPatterns: {
      DPRK: 'quiet',
      Russia: 'active',
      China: 'monitoring',
    },
    foreignPostureModifiers: {
      Russia: { alertBias: 0.2, hairTriggerMod: 0.15 },
      China: { alertBias: 0.1, hairTriggerMod: 0.05 },
      DPRK: { hairTriggerMod: 0.1 },
    },
    attributionTimeline: [
      {
        atTMinus: 900,
        confidenceUpdates: { DPRK: 0.1, Russia: 0.75, China: 0.15 },
        intelBrief: 'Signals indicate Russian launch authority involvement.',
      },
    ],
    events: [],
  };
}

function createGeneratedDslPackage(scenarioId: string): ScenarioDslPackageV1 {
  return {
    version: '1.0',
    metadata: {
      scenarioId,
      title: 'Generated Harness DSL',
      summary: 'Synthetic generated DSL package',
      maxDurationSeconds: 1200,
      singleDecisionFocus: true,
      publishState: 'published',
    },
    roles: [
      { id: 'player_president', kind: 'player', displayName: 'President' },
      { id: 'system', kind: 'system', displayName: 'System' },
    ],
    actions: [
      {
        id: 'verify_chain',
        label: 'Verify and De-escalate',
        actorRoleId: 'player_president',
        aliases: ['verify'],
        isPrimaryDecision: true,
        immediateEffects: [
          {
            type: 'STATE_PATCH',
            path: 'domestic.cogActivated',
            op: 'set',
            value: true,
          },
        ],
      },
    ],
    timeline: [],
  };
}

describe('Scenario Catalog Harness', () => {
  it('resolves built-in scenarios without touching catalog storage', async () => {
    const memoryStorage = createMemoryStorage();
    const resolved = await resolveScenarioDefinition('rogue_dprk_slbm', memoryStorage);
    expect(resolved.id).toBe('rogue_dprk_slbm');
    expect(resolved.name.toLowerCase()).toContain('rogue');
  });

  it('stores and resolves generated scenario bundles from catalog storage', async () => {
    const memoryStorage = createMemoryStorage();
    const scenarioId = 'generated_test_scenario';
    const scenarioDefinition = createGeneratedScenarioDefinition(scenarioId);
    const dslPackage = createGeneratedDslPackage(scenarioId);

    await savePublishedScenarioBundle(
      {
        scenarioId,
        publishedBy: 'test_admin',
        sourcePrompt: 'create a generated harness scenario',
        scenarioDefinition,
        dslPackage,
      },
      memoryStorage
    );

    const resolved = await resolveScenarioDefinition(scenarioId, memoryStorage);
    expect(resolved.id).toBe(scenarioId);
    expect(resolved.dslPackage).toBeDefined();

    const state = createInitialState(
      'generated_catalog_session',
      {
        scenarioId,
        initialTimeToImpactMinutes: 20,
      },
      resolved
    );
    expect(state.scenario.id).toBe(scenarioId);
    expect(state.runtime?.source).toBe('dsl');
  });

  it('falls back to built-in random scenario when generated id is missing', async () => {
    const memoryStorage = createMemoryStorage();
    const resolved = await resolveScenarioDefinition('missing_generated_id', memoryStorage);
    expect(getBuiltInScenarioIds()).toContain(resolved.id);
  });
});
