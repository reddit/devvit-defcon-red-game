import { describe, expect, it } from 'vitest';
import { parseScenarioBundleFromRawText } from '../../src/server/scenarioGeneration/generateScenarioBundle';
import { validateScenarioBundleCandidate } from '../../src/server/game/scenarioValidator';

function buildValidBundle() {
  return {
    scenarioDefinition: {
      id: 'bundle_generated_alpha',
      name: 'Bundle Generated Alpha',
      summary: 'Generated bundle harness scenario',
      trueAttribution: 'China',
      intentionalAttack: false,
      warheadArmed: false,
      isRealThreat: true,
      warheadType: 'unknown',
      briefingTitle: 'GENERATED BUNDLE ALERT',
      briefingText: 'Synthetic generated bundle briefing text.',
      preamble: 'Synthetic generated bundle preamble.',
      threatLevel: 'ELEVATED',
      alertType: 'INTELLIGENCE_WARNING',
      radarSignature: 'Low-confidence synthetic telemetry',
      commsPatterns: {
        DPRK: 'quiet',
        Russia: 'watchful',
        China: 'active',
      },
      foreignPostureModifiers: {
        Russia: { alertBias: 0, hairTriggerMod: 0.1 },
        China: { alertBias: 0.1, hairTriggerMod: 0.2 },
        DPRK: { hairTriggerMod: 0.05 },
      },
      attributionTimeline: [
        {
          atTMinus: 1020,
          confidenceUpdates: { DPRK: 0.2, Russia: 0.2, China: 0.6 },
          intelBrief: 'Telemetry leans toward Chinese origin.',
        },
      ],
      events: [],
    },
    dslPackage: {
      version: '1.0',
      metadata: {
        scenarioId: 'bundle_generated_alpha',
        title: 'Bundle Generated Alpha',
        summary: 'Generated bundle harness scenario',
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
          id: 'verify',
          label: 'Verify Attribution',
          actorRoleId: 'player_president',
          aliases: ['verify'],
          isPrimaryDecision: true,
          immediateEffects: [
            {
              type: 'STATE_PATCH',
              path: 'domestic.panicLevel',
              op: 'add',
              value: 0.02,
            },
          ],
          delayedEffects: [
            {
              delaySeconds: 20,
              effects: [
                {
                  type: 'VIS_EVENT',
                  channel: 'ops',
                  event: 'intel-refresh',
                  payload: { certainty: 'medium' },
                },
              ],
            },
          ],
        },
      ],
      timeline: [],
    },
  };
}

describe('Scenario Generation Harness', () => {
  it('parses model output containing leading/trailing text and validates bundle', () => {
    const bundle = buildValidBundle();
    const raw = `Model output start\n${JSON.stringify(bundle)}\nModel output end`;
    const parsed = parseScenarioBundleFromRawText(raw);
    expect(parsed.parsed).toBeTruthy();
    expect(parsed.parseError).toBeUndefined();

    const validation = validateScenarioBundleCandidate(parsed.parsed);
    expect(validation.valid).toBe(true);
  });

  it('reports parse errors for malformed bundle output', () => {
    const raw = '{"scenarioDefinition":{"id":"broken"';
    const parsed = parseScenarioBundleFromRawText(raw);
    expect(parsed.parsed).toBeNull();
    expect(parsed.parseError).toBeDefined();
  });

  it('rejects bundle when scenario ids are inconsistent', () => {
    const bundle = buildValidBundle();
    bundle.dslPackage.metadata.scenarioId = 'different_id';
    const validation = validateScenarioBundleCandidate(bundle);
    expect(validation.valid).toBe(false);
    expect(validation.errors.some((issue) => issue.path === 'bundle.scenarioId')).toBe(true);
  });
});
