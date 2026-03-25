import { describe, expect, it } from 'vitest';
import { ScenarioId } from '../../src/shared/types/api';
import { replay, runSeededReplay } from './replayDsl';
import { activateScenarioRuntime } from '../../src/server/game/scenarioRuntime';

function assertCoreInvariants(state: Awaited<ReturnType<typeof runSeededReplay>>['state']): void {
  expect(state.domestic.panicLevel).toBeGreaterThanOrEqual(0);
  expect(state.domestic.panicLevel).toBeLessThanOrEqual(1);

  for (const posture of Object.values(state.foreignPosture)) {
    if (typeof posture.hairTrigger === 'number') {
      expect(posture.hairTrigger).toBeGreaterThanOrEqual(0);
      expect(posture.hairTrigger).toBeLessThanOrEqual(1);
    }
  }

  for (const strike of state.conventionalStrikes ?? []) {
    if (strike.status === 'impacted') {
      expect(strike.bda).toBeDefined();
      expect(strike.bda?.leadershipImpact).toMatch(/none|likely|confirmed/);
      expect(strike.bda?.leadershipImpactConfidence ?? -1).toBeGreaterThanOrEqual(0);
      expect(strike.bda?.leadershipImpactConfidence ?? 2).toBeLessThanOrEqual(1);
      expect((strike.bda?.keyEffects ?? []).length).toBeGreaterThanOrEqual(3);
    }
  }

  for (const [country, posture] of Object.entries(state.foreignPosture)) {
    if (posture.hotlineStatus === 'closed') {
      expect(state.activeHotlines.some((h) => h.country === country)).toBe(false);
    }
  }
}

describe('Replay Simulation Harness', () => {
  it('runs deterministic strike replay with detailed impact data', async () => {
    const { state } = await runSeededReplay({
      scenarioId: 'rogue_dprk_slbm',
      seed: 42,
      initialTimeToImpactMinutes: 20,
      mutateInitialState: (s) => {
        s.clock.tickSeconds = 30;
      },
      steps: [
        replay.command('/intel allies UK France NATO'),
        replay.command('/strike DPRK deliberate UK France carrier destroyer'),
        replay.tick(8),
      ],
    });

    const strike = state.conventionalStrikes?.[0];
    expect(strike?.status).toBe('impacted');
    expect(strike?.bda).toBeDefined();
    expect(state.messages.some((m) => m.content.includes('STRIKE RESULT'))).toBe(true);
    expect(state.messages.some((m) => m.content.toLowerCase().includes('leadership impact'))).toBe(true);
  });

  it('replays declarative DSL fixture with deterministic scheduled effects', async () => {
    const { state } = await runSeededReplay({
      scenarioId: 'rogue_dprk_slbm',
      seed: 91,
      initialTimeToImpactMinutes: 20,
      mutateInitialState: (s) => {
        activateScenarioRuntime(
          s,
          {
            version: '1.0',
            metadata: {
              scenarioId: 'replay_dsl_fixture',
              title: 'Replay DSL Fixture',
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
                id: 'deescalate_window',
                label: 'De-escalate Window',
                actorRoleId: 'player_president',
                aliases: ['deescalate'],
                isPrimaryDecision: true,
                immediateEffects: [
                  {
                    type: 'STATE_PATCH',
                    path: 'domestic.cogActivated',
                    op: 'set',
                    value: true,
                  },
                  {
                    type: 'VIS_EVENT',
                    channel: 'ops',
                    event: 'deescalation-window-opened',
                    payload: { severity: 'moderate' },
                  },
                ],
                delayedEffects: [
                  {
                    delaySeconds: 10,
                    effects: [
                      {
                        type: 'STATE_PATCH',
                        path: 'foreignPosture.Russia.hotlineStatus',
                        op: 'set',
                        value: 'contacted',
                      },
                    ],
                  },
                ],
              },
            ],
          },
          'dsl'
        );
      },
      steps: [
        replay.order('EXECUTE_SCENARIO_ACTION', { actionId: 'deescalate_window' }),
        replay.tick(10),
      ],
    });

    expect(state.domestic.cogActivated).toBe(true);
    expect(state.foreignPosture.Russia.hotlineStatus).toBe('contacted');
    expect(state.runtime?.visualizationEvents.some((evt) => evt.channel === 'ops')).toBe(true);
  });

  it('keeps ally planning while removed /allies command stays unavailable', async () => {
    const { state, context } = await runSeededReplay({
      scenarioId: 'rogue_dprk_slbm',
      seed: 7,
      initialTimeToImpactMinutes: 20,
      steps: [
        replay.command('/allies UK France', { expectSuccess: false, description: 'deprecated alias is rejected' }),
        replay.command('/intel allies UK France', { expectSuccess: true }),
        replay.command('/cabinet', { expectSuccess: true }),
      ],
    });

    expect(context.executedActions.some((a) => a.description.includes('deprecated alias') && !a.success)).toBe(true);
    expect(state.messages.some((m) => /\/intel allies/.test(m.content))).toBe(true);
    expect(state.messages.some((m) => /(^|\s)\/allies(\s|$)/.test(m.content))).toBe(false);
  });

  it('maintains core invariants across seeded scenario sweeps', async () => {
    const scenarios: ScenarioId[] = [
      'rogue_dprk_slbm',
      'russian_false_flag',
      'pla_tech_demo',
      'iranian_proxy',
      'cyber_spoof',
      'us_accident',
    ];
    const seeds = [3, 17];

    for (const scenarioId of scenarios) {
      for (const seed of seeds) {
        const { state } = await runSeededReplay({
          scenarioId,
          seed,
          initialTimeToImpactMinutes: 20,
          mutateInitialState: (s) => {
            s.clock.tickSeconds = 30;
          },
          steps: [
            replay.command('/intel strike'),
            replay.command('/strike DPRK deliberate'),
            replay.tick(6),
            replay.assert('no deprecated /allies references in generated messages', (current) => {
              expect(current.messages.some((m) => /(^|\s)\/allies(\s|$)/.test(m.content))).toBe(false);
            }),
          ],
        });

        assertCoreInvariants(state);
      }
    }
  });
});
