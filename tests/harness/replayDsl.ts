import { parseCommand } from '../../src/server/game/commandParser';
import { applyOrder } from '../../src/server/game/orders';
import { createInitialState } from '../../src/server/game/scenarios';
import { advanceTick } from '../../src/server/game/tick';
import { GameState, OrderType, ScenarioId } from '../../src/shared/types/api';

type ReplayExpectation = {
  expectMatched?: boolean;
  expectSuccess?: boolean;
  description?: string;
};

type CommandStep = ReplayExpectation & {
  type: 'command';
  text: string;
};

type OrderStep = ReplayExpectation & {
  type: 'order';
  orderType: OrderType;
  payload: Record<string, unknown>;
};

type TickStep = {
  type: 'tick';
  count?: number;
};

type AssertStep = {
  type: 'assert';
  description: string;
  assert: (state: GameState, ctx: ReplayContext) => void | Promise<void>;
};

export type ReplayStep = CommandStep | OrderStep | TickStep | AssertStep;

export type ReplayContext = {
  executedActions: Array<{
    kind: 'command' | 'order';
    description: string;
    success: boolean;
    message: string;
    orderType?: OrderType;
  }>;
  lastStepIndex: number;
};

export type ReplayConfig = {
  scenarioId: ScenarioId;
  seed?: number;
  initialTimeToImpactMinutes?: number;
  steps: ReplayStep[];
  mutateInitialState?: (state: GameState) => void;
};

export type ReplayResult = {
  state: GameState;
  context: ReplayContext;
};

export const replay = {
  command(text: string, expectation: ReplayExpectation = {}): CommandStep {
    return { type: 'command', text, ...expectation };
  },
  order(orderType: OrderType, payload: Record<string, unknown>, expectation: ReplayExpectation = {}): OrderStep {
    return { type: 'order', orderType, payload, ...expectation };
  },
  tick(count: number = 1): TickStep {
    return { type: 'tick', count };
  },
  assert(description: string, assertion: AssertStep['assert']): AssertStep {
    return { type: 'assert', description, assert: assertion };
  },
};

function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

async function withSeededRandom<T>(seed: number, task: () => Promise<T>): Promise<T> {
  const originalRandom = Math.random;
  Math.random = mulberry32(seed);
  try {
    return await task();
  } finally {
    Math.random = originalRandom;
  }
}

function failStep(stepIdx: number, message: string): never {
  throw new Error(`[replay step ${stepIdx + 1}] ${message}`);
}

export async function runSeededReplay(config: ReplayConfig): Promise<ReplayResult> {
  const seed = config.seed ?? 1;
  return withSeededRandom(seed, async () => {
    let state = createInitialState(`replay_${config.scenarioId}_${seed}`, {
      scenarioId: config.scenarioId,
      initialTimeToImpactMinutes: config.initialTimeToImpactMinutes ?? 20,
    });

    if (config.mutateInitialState) {
      config.mutateInitialState(state);
    }

    const context: ReplayContext = {
      executedActions: [],
      lastStepIndex: -1,
    };

    for (let i = 0; i < config.steps.length; i += 1) {
      context.lastStepIndex = i;
      const step = config.steps[i];

      if (step.type === 'tick') {
        const count = step.count ?? 1;
        for (let n = 0; n < count; n += 1) {
          state = await advanceTick(state);
        }
        continue;
      }

      if (step.type === 'assert') {
        await step.assert(state, context);
        continue;
      }

      if (step.type === 'command') {
        const parsed = parseCommand(step.text);
        const expectMatched = step.expectMatched ?? true;
        const expectSuccess = step.expectSuccess ?? true;

        if (expectMatched !== parsed.matched) {
          failStep(i, `expected matched=${expectMatched} for "${step.text}", got matched=${parsed.matched}`);
        }

        if (!parsed.order) {
          if (expectSuccess) {
            failStep(i, `expected executable command for "${step.text}", got feedback: ${parsed.feedback || 'none'}`);
          }
          context.executedActions.push({
            kind: 'command',
            description: step.description || step.text,
            success: false,
            message: parsed.feedback || 'non-executable',
          });
          continue;
        }

        const result = applyOrder(state, parsed.order);
        if (expectSuccess !== result.success) {
          failStep(
            i,
            `expected success=${expectSuccess} for "${step.text}" (${parsed.order.orderType}), got ${result.success} (${result.message})`
          );
        }

        context.executedActions.push({
          kind: 'command',
          description: step.description || step.text,
          success: result.success,
          message: result.message,
          orderType: parsed.order.orderType,
        });
        continue;
      }

      const expectSuccess = step.expectSuccess ?? true;
      const order = {
        orderType: step.orderType,
        payload: step.payload,
        timestamp: Date.now(),
      };
      const result = applyOrder(state, order);
      if (expectSuccess !== result.success) {
        failStep(
          i,
          `expected success=${expectSuccess} for ${step.orderType}, got ${result.success} (${result.message})`
        );
      }

      context.executedActions.push({
        kind: 'order',
        description: step.description || step.orderType,
        success: result.success,
        message: result.message,
        orderType: step.orderType,
      });
    }

    return { state, context };
  });
}
