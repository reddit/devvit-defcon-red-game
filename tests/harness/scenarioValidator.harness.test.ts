import { describe, expect, it } from 'vitest';
import { validateScenarioDslPackage } from '../../src/server/game/scenarioValidator';

const BASE_PACKAGE = {
  version: '1.0' as const,
  metadata: {
    scenarioId: 'validator_harness',
    title: 'Validator Harness',
    maxDurationSeconds: 1200,
    singleDecisionFocus: true,
    publishState: 'draft' as const,
  },
  roles: [
    { id: 'player_president', kind: 'player' as const, displayName: 'President' },
    { id: 'system', kind: 'system' as const, displayName: 'System' },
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
          type: 'STATE_PATCH' as const,
          path: 'domestic.panicLevel',
          op: 'add' as const,
          value: 0.05,
        },
      ],
      delayedEffects: [
        {
          delaySeconds: 30,
          effects: [
            {
              type: 'VIS_EVENT' as const,
              channel: 'map',
              event: 'threat-update',
              payload: { severity: 'elevated' },
            },
          ],
        },
      ],
    },
  ],
  timeline: [],
};

describe('Scenario DSL Validator Harness', () => {
  it('accepts a valid v1 DSL package', () => {
    const result = validateScenarioDslPackage(BASE_PACKAGE);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('rejects durations above 20 minutes', () => {
    const candidate = {
      ...BASE_PACKAGE,
      metadata: {
        ...BASE_PACKAGE.metadata,
        maxDurationSeconds: 1800,
      },
    };

    const result = validateScenarioDslPackage(candidate);
    expect(result.valid).toBe(false);
    expect(result.errors.some((issue) => issue.path.includes('maxDurationSeconds'))).toBe(true);
  });

  it('rejects packages without exactly one primary decision action', () => {
    const candidate = {
      ...BASE_PACKAGE,
      actions: [
        {
          ...BASE_PACKAGE.actions[0],
          id: 'verify_1',
          isPrimaryDecision: true,
        },
        {
          ...BASE_PACKAGE.actions[0],
          id: 'verify_2',
          isPrimaryDecision: true,
        },
      ],
    };

    const result = validateScenarioDslPackage(candidate);
    expect(result.valid).toBe(false);
    expect(result.errors.some((issue) => issue.message.includes('primary decision'))).toBe(true);
  });

  it('rejects unsafe state patch paths', () => {
    const candidate = {
      ...BASE_PACKAGE,
      actions: [
        {
          ...BASE_PACKAGE.actions[0],
          immediateEffects: [
            {
              type: 'STATE_PATCH' as const,
              path: 'process.env.SECRET',
              op: 'set' as const,
              value: 'x',
            },
          ],
        },
      ],
    };

    const result = validateScenarioDslPackage(candidate);
    expect(result.valid).toBe(false);
    expect(result.errors.some((issue) => issue.path.includes('.path'))).toBe(true);
  });
});
