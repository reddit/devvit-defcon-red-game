import { describe, expect, it, vi } from 'vitest';
import { applyOrder } from '../../src/server/game/orders';
import { OrderType } from '../../src/shared/types/api';
import { createHarnessState } from './fixtures';
import { activateScenarioRuntime } from '../../src/server/game/scenarioRuntime';

const ALL_ORDER_TYPES: OrderType[] = [
  'SET_DEFCON',
  'AUTHORIZE_INTERCEPT',
  'WARN_PUBLIC',
  'OPEN_HOTLINE',
  'LAUNCH_RETALIATION',
  'ABORT_LAUNCH',
  'EVACUATE_CITY',
  'AUTHORIZE_CONTINUITY',
  'RECALL_BOMBERS',
  'CONVENTIONAL_STRIKE',
  'DEPLOY_THAAD',
  'CANCEL_ORDER',
  'REQUEST_INTEL',
  'CONSULT_CABINET',
  'VIEW_SETTINGS',
  'SET_GENDER',
  'EXECUTE_SCENARIO_ACTION',
];

function prepareStateForOrder(state: ReturnType<typeof createHarnessState>, orderType: OrderType): void {
  if (orderType === 'ABORT_LAUNCH') {
    applyOrder(state, {
      orderType: 'LAUNCH_RETALIATION',
      payload: { target: 'Russia', authCode: state.nuclearAuth.launchCode },
      timestamp: Date.now(),
    });
  }

  if (orderType === 'RECALL_BOMBERS' || orderType === 'CANCEL_ORDER') {
    applyOrder(state, {
      orderType: 'CONVENTIONAL_STRIKE',
      payload: { target: 'Russia', strikeTempo: 'deliberate' },
      timestamp: Date.now(),
    });
  }

  if (orderType === 'EXECUTE_SCENARIO_ACTION') {
    activateScenarioRuntime(
      state,
      {
        version: '1.0',
        metadata: {
          scenarioId: 'harness_runtime',
          title: 'Harness Runtime',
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
            id: 'harness_action',
            label: 'Harness Action',
            actorRoleId: 'player_president',
            aliases: ['harness'],
            isPrimaryDecision: true,
            immediateEffects: [
              {
                type: 'STATE_PATCH',
                path: 'domestic.cogActivated',
                op: 'set',
                value: true,
              },
              {
                type: 'MESSAGE',
                role: 'system',
                template: 'Harness runtime action executed.',
              },
            ],
          },
        ],
        timeline: [],
      },
      'dsl'
    );
  }
}

function buildPayload(state: ReturnType<typeof createHarnessState>, orderType: OrderType): Record<string, unknown> {
  switch (orderType) {
    case 'SET_DEFCON':
      return { command: 'STRATCOM', level: 1 };
    case 'AUTHORIZE_INTERCEPT':
      return { interceptorCount: 2 };
    case 'WARN_PUBLIC':
      return {};
    case 'OPEN_HOTLINE':
      return { nation: 'Russia' };
    case 'LAUNCH_RETALIATION':
      return { target: 'Russia', authCode: state.nuclearAuth.launchCode };
    case 'ABORT_LAUNCH':
      return { target: 'Russia' };
    case 'EVACUATE_CITY':
      return { city: 'Chicago' };
    case 'AUTHORIZE_CONTINUITY':
      return {};
    case 'RECALL_BOMBERS':
      return { target: 'Russia' };
    case 'CONVENTIONAL_STRIKE':
      return { target: 'Russia', strikeTempo: 'deliberate' };
    case 'DEPLOY_THAAD':
      return { location: 'Chicago' };
    case 'CANCEL_ORDER':
      return { orderType: 'CONVENTIONAL_STRIKE', target: 'Russia' };
    case 'REQUEST_INTEL':
      return { topic: 'general', query: 'current options' };
    case 'CONSULT_CABINET':
      return {};
    case 'VIEW_SETTINGS':
      return {};
    case 'SET_GENDER':
      return { preference: 'nonbinary' };
    case 'EXECUTE_SCENARIO_ACTION':
      return { actionId: 'harness_action' };
    default:
      return {};
  }
}

describe('Order Type Coverage Harness', () => {
  it('handles every declared OrderType with game-state impact', () => {
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    try {
      for (const orderType of ALL_ORDER_TYPES) {
        const state = createHarnessState();
        prepareStateForOrder(state, orderType);
        const beforeMessages = state.messages.length;
        const beforeEventLog = state.eventLog.length;

        const result = applyOrder(state, {
          orderType,
          payload: buildPayload(state, orderType),
          timestamp: Date.now(),
        });

        expect(result.message).not.toContain('Unknown order type');
        expect(result.success).toBe(true);
        expect(state.messages.length + state.eventLog.length).toBeGreaterThan(beforeMessages + beforeEventLog);
      }
    } finally {
      randomSpy.mockRestore();
    }
  });
});
