import { describe, expect, it } from 'vitest';
import { applyOrder } from '../../src/server/game/orders';
import { createInitialState } from '../../src/server/game/scenarios';
import { activateScenarioRuntime } from '../../src/server/game/scenarioRuntime';
import { advanceTick } from '../../src/server/game/tick';
import { createHarnessState } from './fixtures';

describe('Scenario Runtime Harness', () => {
  it('executes immediate and delayed declarative effects', async () => {
    const state = createHarnessState({ tMinusSeconds: 120 });

    activateScenarioRuntime(
      state,
      {
        version: '1.0',
        metadata: {
          scenarioId: 'runtime_effects',
          title: 'Runtime Effects',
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
            id: 'stabilize_channel',
            label: 'Stabilize Channel',
            actorRoleId: 'player_president',
            aliases: ['stabilize'],
            isPrimaryDecision: true,
            immediateEffects: [
              {
                type: 'STATE_PATCH',
                path: 'domestic.publicAlerted',
                op: 'set',
                value: true,
              },
              {
                type: 'VIS_EVENT',
                channel: 'map',
                event: 'status-flash',
                payload: { color: 'amber' },
              },
            ],
            delayedEffects: [
              {
                delaySeconds: 2,
                effects: [
                  {
                    type: 'STATE_PATCH',
                    path: 'foreignPosture.DPRK.hotlineStatus',
                    op: 'set',
                    value: 'closed',
                  },
                ],
              },
            ],
          },
        ],
      },
      'dsl'
    );

    const result = applyOrder(state, {
      orderType: 'EXECUTE_SCENARIO_ACTION',
      payload: { actionId: 'stabilize_channel' },
      timestamp: Date.now(),
    });

    expect(result.success).toBe(true);
    expect(state.domestic.publicAlerted).toBe(true);
    expect(state.runtime?.visualizationEvents.length).toBe(1);

    await advanceTick(state);
    await advanceTick(state);
    expect(state.foreignPosture.DPRK.hotlineStatus).toBe('closed');
  });

  it('supports chained scheduled actions', async () => {
    const state = createHarnessState({ tMinusSeconds: 90 });

    activateScenarioRuntime(
      state,
      {
        version: '1.0',
        metadata: {
          scenarioId: 'runtime_schedule',
          title: 'Runtime Schedule',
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
            id: 'start_chain',
            label: 'Start Chain',
            actorRoleId: 'player_president',
            aliases: ['chain'],
            isPrimaryDecision: true,
            immediateEffects: [
              {
                type: 'SCHEDULE_ACTION',
                actionId: 'followup_action',
                delaySeconds: 1,
              },
            ],
          },
          {
            id: 'followup_action',
            label: 'Follow-up',
            actorRoleId: 'player_president',
            aliases: [],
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
      },
      'dsl'
    );

    const result = applyOrder(state, {
      orderType: 'EXECUTE_SCENARIO_ACTION',
      payload: { actionId: 'start_chain' },
      timestamp: Date.now(),
    });

    expect(result.success).toBe(true);
    expect(state.domestic.cogActivated).toBe(false);

    await advanceTick(state);
    expect(state.domestic.cogActivated).toBe(true);
  });

  it('initializes legacy scenarios through adapter without breaking legacy orders', () => {
    const state = createInitialState('legacy_runtime_harness', {
      scenarioId: 'rogue_dprk_slbm',
      initialTimeToImpactMinutes: 20,
    });

    expect(state.runtime?.source).toBe('legacy-adapter');
    expect(state.runtime?.enabled).toBe(true);

    const result = applyOrder(state, {
      orderType: 'WARN_PUBLIC',
      payload: {},
      timestamp: Date.now(),
    });
    expect(result.success).toBe(true);
  });
});
