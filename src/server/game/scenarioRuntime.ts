import type { ChatMessage, GameState, Order, OrderType } from '../../shared/types/api';
import { isAllowedStatePatchPath } from '../../shared/scenarioDslSchema';
import type {
  ScenarioActionDefinition,
  ScenarioConditionExpr,
  ScenarioDslPackageV1,
  ScenarioEffectExpr,
  ScenarioRoleDefinition,
  ScenarioRuntimeQueueItem,
  ScenarioRuntimeState,
  ScenarioTimelineEventV1,
} from '../../shared/types/scenarioDsl';
import { buildLegacyScenarioDslPackage } from './scenarioAdapterLegacy';
import { validateScenarioDslPackage } from './scenarioValidator';

const DEFAULT_EFFECT_BUDGET_PER_TICK = 120;
const DISALLOWED_PATCH_SEGMENTS = new Set(['__proto__', 'prototype', 'constructor']);

type RuntimeExecutionResult = {
  success: boolean;
  message: string;
};

export type RuntimeOrderAttemptResult = RuntimeExecutionResult & {
  handled: boolean;
};

function toRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value === 'object' && value !== null) {
    return value as Record<string, unknown>;
  }
  return null;
}

function toNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function makeRuntimeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeAlias(alias: string): string {
  return alias.trim().toLowerCase().replace(/^\/+/, '');
}

function hasDeclarativeBehavior(action: ScenarioActionDefinition): boolean {
  return (
    (action.immediateEffects?.length || 0) > 0 ||
    (action.delayedEffects?.length || 0) > 0
  );
}

function emitRuntimeFailure(state: GameState, message: string): void {
  const systemMessage: ChatMessage = {
    id: `msg_${Date.now()}_runtime_error`,
    timestamp: Date.now(),
    role: 'system',
    content: `Scenario runtime blocked an unsafe effect: ${message}`,
    tMinus: state.clock.tMinusSeconds,
  };
  state.messages.push(systemMessage);
  state.eventLog.push(`[RUNTIME ERROR] T-${state.clock.tMinusSeconds}s: ${message}`);
}

function getPathValue(root: unknown, path: string): unknown {
  const parts = path.split('.');
  let current: unknown = root;
  for (const part of parts) {
    if (!part || DISALLOWED_PATCH_SEGMENTS.has(part)) {
      return undefined;
    }
    if (Array.isArray(current) && /^\d+$/.test(part)) {
      current = current[Number(part)];
      continue;
    }
    const record = toRecord(current);
    if (!record) {
      return undefined;
    }
    current = record[part];
  }
  return current;
}

function resolvePathParent(
  root: Record<string, unknown>,
  path: string
): { parent: Record<string, unknown> | unknown[]; key: string | number } | null {
  const parts = path.split('.');
  if (parts.length === 0) {
    return null;
  }

  let current: Record<string, unknown> | unknown[] = root;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const part = parts[i];
    if (!part || DISALLOWED_PATCH_SEGMENTS.has(part)) {
      return null;
    }

    if (Array.isArray(current)) {
      if (!/^\d+$/.test(part)) {
        return null;
      }
      const idx = Number(part);
      if (idx < 0 || idx >= current.length) {
        return null;
      }
      const next = current[idx];
      if (!toRecord(next) && !Array.isArray(next)) {
        return null;
      }
      current = next as Record<string, unknown> | unknown[];
      continue;
    }

    const next = current[part];
    if (!toRecord(next) && !Array.isArray(next)) {
      return null;
    }
    current = next as Record<string, unknown> | unknown[];
  }

  const last = parts[parts.length - 1];
  if (!last || DISALLOWED_PATCH_SEGMENTS.has(last)) {
    return null;
  }

  return {
    parent: current,
    key: Array.isArray(current) && /^\d+$/.test(last) ? Number(last) : last,
  };
}

function applyStatePatch(
  state: GameState,
  path: string,
  op: 'set' | 'add' | 'mul' | 'min' | 'max',
  value: unknown
): RuntimeExecutionResult {
  if (!isAllowedStatePatchPath(path)) {
    return { success: false, message: `Path "${path}" is not allowlisted.` };
  }

  const parentInfo = resolvePathParent(state as unknown as Record<string, unknown>, path);
  if (!parentInfo) {
    return { success: false, message: `Path "${path}" could not be resolved.` };
  }

  const { parent, key } = parentInfo;
  const currentValue =
    Array.isArray(parent) && typeof key === 'number'
      ? parent[key]
      : (parent as Record<string, unknown>)[key as string];

  const assign = (nextValue: unknown): void => {
    if (Array.isArray(parent) && typeof key === 'number') {
      parent[key] = nextValue;
    } else {
      (parent as Record<string, unknown>)[key as string] = nextValue;
    }
  };

  if (op === 'set') {
    assign(value);
    return { success: true, message: `Set ${path}` };
  }

  const currentNumber = toNumber(currentValue);
  const delta = toNumber(value);
  if (currentNumber === null || delta === null) {
    return {
      success: false,
      message: `Numeric op "${op}" requires numeric current value and numeric patch value at "${path}".`,
    };
  }

  if (op === 'add') {
    assign(currentNumber + delta);
    return { success: true, message: `Added ${delta} to ${path}` };
  }
  if (op === 'mul') {
    assign(currentNumber * delta);
    return { success: true, message: `Multiplied ${path} by ${delta}` };
  }
  if (op === 'min') {
    assign(Math.min(currentNumber, delta));
    return { success: true, message: `Applied min(${path}, ${delta})` };
  }
  assign(Math.max(currentNumber, delta));
  return { success: true, message: `Applied max(${path}, ${delta})` };
}

function compareValues(
  actual: unknown,
  op: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'includes',
  expected: unknown
): boolean {
  switch (op) {
    case 'eq':
      return actual === expected;
    case 'neq':
      return actual !== expected;
    case 'gt':
      return typeof actual === 'number' && typeof expected === 'number' && actual > expected;
    case 'gte':
      return typeof actual === 'number' && typeof expected === 'number' && actual >= expected;
    case 'lt':
      return typeof actual === 'number' && typeof expected === 'number' && actual < expected;
    case 'lte':
      return typeof actual === 'number' && typeof expected === 'number' && actual <= expected;
    case 'includes':
      if (typeof actual === 'string' && typeof expected === 'string') {
        return actual.includes(expected);
      }
      if (Array.isArray(actual)) {
        return actual.includes(expected);
      }
      return false;
    default:
      return false;
  }
}

function evaluateCondition(
  state: GameState,
  condition: ScenarioConditionExpr | undefined
): boolean {
  if (!condition) {
    return true;
  }

  switch (condition.type) {
    case 'ALWAYS':
      return true;
    case 'STATE_COMPARE': {
      const actual = getPathValue(state, condition.path);
      return compareValues(actual, condition.op, condition.value);
    }
    case 'AND':
      return condition.conditions.every((nested) => evaluateCondition(state, nested));
    case 'OR':
      return condition.conditions.some((nested) => evaluateCondition(state, nested));
    case 'NOT':
      return !evaluateCondition(state, condition.condition);
    default:
      return false;
  }
}

function renderTemplate(
  template: string,
  state: GameState,
  payload: Record<string, unknown> | undefined
): string {
  let rendered = template;
  rendered = rendered.replace(/\{\{\s*tMinus\s*\}\}/g, String(state.clock.tMinusSeconds));
  rendered = rendered.replace(/\{\{\s*scenario\.name\s*\}\}/g, state.scenario.name);
  rendered = rendered.replace(/\{\{\s*scenario\.id\s*\}\}/g, state.scenario.id);
  rendered = rendered.replace(/\{\{\s*payload\.([a-zA-Z0-9_.-]+)\s*\}\}/g, (_, key: string) => {
    const value = payload ? getPathValue(payload, key) : undefined;
    return value === undefined ? '' : String(value);
  });
  rendered = rendered.replace(/\{\{\s*state\.([a-zA-Z0-9_.-]+)\s*\}\}/g, (_, key: string) => {
    const value = getPathValue(state, key);
    return value === undefined ? '' : String(value);
  });
  return rendered;
}

function queueEffects(
  state: GameState,
  dueAtTMinus: number,
  effects: ScenarioEffectExpr[],
  source: ScenarioRuntimeQueueItem['source'],
  sourceActionId?: string,
  payload?: Record<string, unknown>
): void {
  if (!state.runtime) {
    return;
  }
  state.runtime.scheduled.push({
    id: makeRuntimeId('runtime_fx'),
    kind: 'effects',
    dueAtTMinus,
    createdAtTMinus: state.clock.tMinusSeconds,
    source,
    sourceActionId,
    payload,
    effects,
  });
}

function queueAction(
  state: GameState,
  actionId: string,
  delaySeconds: number,
  source: ScenarioRuntimeQueueItem['source'],
  sourceActionId?: string,
  payload?: Record<string, unknown>
): void {
  if (!state.runtime) {
    return;
  }

  const dueAtTMinus = Math.max(0, state.clock.tMinusSeconds - Math.max(0, delaySeconds));
  state.runtime.scheduled.push({
    id: makeRuntimeId('runtime_action'),
    kind: 'action',
    dueAtTMinus,
    createdAtTMinus: state.clock.tMinusSeconds,
    source,
    sourceActionId,
    payload,
    actionId,
  });
}

function applyRuntimeEffect(
  state: GameState,
  effect: ScenarioEffectExpr,
  sourceActionId?: string,
  payload?: Record<string, unknown>
): RuntimeExecutionResult {
  switch (effect.type) {
    case 'STATE_PATCH':
      return applyStatePatch(state, effect.path, effect.op, effect.value);
    case 'MESSAGE': {
      const rendered = renderTemplate(effect.template, state, payload);
      const fromRole = effect.fromRoleId
        ? state.runtime?.rolesById[effect.fromRoleId]
        : undefined;
      const message: ChatMessage = {
        id: `msg_${Date.now()}_runtime_msg`,
        timestamp: Date.now(),
        role: 'system',
        content: rendered,
        tMinus: state.clock.tMinusSeconds,
      };
      if (effect.role === 'advisor' || effect.role === 'foreign') {
        message.role = 'advisor';
        message.from = (fromRole?.sourceAdvisorId || effect.fromRoleId || 'walker') as string;
      }
      state.messages.push(message);
      return { success: true, message: 'Message emitted.' };
    }
    case 'SCHEDULE_ACTION':
      queueAction(
        state,
        effect.actionId,
        effect.delaySeconds,
        'effect',
        sourceActionId,
        effect.payload
      );
      return { success: true, message: `Scheduled action ${effect.actionId}.` };
    case 'VIS_EVENT':
      if (!state.runtime) {
        return { success: false, message: 'Runtime state missing for VIS_EVENT.' };
      }
      state.runtime.visualizationEvents.push({
        id: makeRuntimeId('vis'),
        channel: effect.channel,
        event: effect.event,
        payload: effect.payload,
        tMinus: state.clock.tMinusSeconds,
        timestamp: Date.now(),
        sourceActionId,
      });
      return { success: true, message: `Visualization event emitted on ${effect.channel}.` };
    default:
      return { success: false, message: 'Unsupported runtime effect.' };
  }
}

function executeActionInternal(
  state: GameState,
  action: ScenarioActionDefinition,
  payload?: Record<string, unknown>
): RuntimeExecutionResult {
  if (!state.runtime || !state.runtime.enabled) {
    return { success: false, message: 'Scenario runtime is disabled for this package.' };
  }

  if (!hasDeclarativeBehavior(action)) {
    return {
      success: false,
      message: `Action "${action.id}" is legacy-only and has no declarative effects.`,
    };
  }

  if (!evaluateCondition(state, action.canExecute)) {
    return {
      success: false,
      message: `Action "${action.id}" cannot execute in the current state.`,
    };
  }

  for (const effect of action.immediateEffects || []) {
    const result = applyRuntimeEffect(state, effect, action.id, payload);
    if (!result.success) {
      return result;
    }
  }

  for (const delayedGroup of action.delayedEffects || []) {
    const dueAtTMinus = Math.max(
      0,
      state.clock.tMinusSeconds - Math.max(0, delayedGroup.delaySeconds)
    );
    queueEffects(
      state,
      dueAtTMinus,
      delayedGroup.effects,
      'action',
      action.id,
      payload
    );
  }

  state.eventLog.push(
    `[RUNTIME] T-${state.clock.tMinusSeconds}s: Executed action ${action.id}`
  );
  return { success: true, message: `Scenario action "${action.label}" executed.` };
}

function compileAliases(actions: ScenarioActionDefinition[]): Record<string, string> {
  const aliasesToActionId: Record<string, string> = {};
  for (const action of actions) {
    aliasesToActionId[normalizeAlias(action.id)] = action.id;
    for (const alias of action.aliases) {
      if (!alias.trim()) {
        continue;
      }
      aliasesToActionId[normalizeAlias(alias)] = action.id;
    }
  }
  return aliasesToActionId;
}

function compileActionMap(actions: ScenarioActionDefinition[]): {
  actionsById: Record<string, ScenarioActionDefinition>;
  actionIdsByLegacyOrderType: Partial<Record<OrderType, string>>;
} {
  const actionsById: Record<string, ScenarioActionDefinition> = {};
  const actionIdsByLegacyOrderType: Partial<Record<OrderType, string>> = {};
  for (const action of actions) {
    actionsById[action.id] = action;
    if (action.legacyOrderType) {
      actionIdsByLegacyOrderType[action.legacyOrderType] = action.id;
    }
  }
  return { actionsById, actionIdsByLegacyOrderType };
}

function compileRolesMap(roles: ScenarioRoleDefinition[]): Record<string, ScenarioRoleDefinition> {
  const rolesById: Record<string, ScenarioRoleDefinition> = {};
  for (const role of roles) {
    rolesById[role.id] = role;
  }
  return rolesById;
}

function compileTimelineQueue(
  state: GameState,
  timeline: ScenarioTimelineEventV1[] | undefined
): ScenarioRuntimeQueueItem[] {
  if (!timeline || timeline.length === 0) {
    return [];
  }

  const queue: ScenarioRuntimeQueueItem[] = [];
  for (const event of timeline) {
    const dueAtTMinus =
      typeof event.atTMinus === 'number'
        ? Math.max(0, event.atTMinus)
        : Math.max(0, state.clock.tMinusSeconds - Math.max(0, event.delaySeconds || 0));

    queue.push({
      id: event.id || makeRuntimeId('timeline'),
      kind: 'effects',
      dueAtTMinus,
      createdAtTMinus: state.clock.tMinusSeconds,
      source: 'timeline',
      effects: event.effects,
    });
  }
  return queue;
}

export function compileScenarioRuntimeState(
  state: GameState,
  scenarioDsl: ScenarioDslPackageV1,
  source: ScenarioRuntimeState['source']
): ScenarioRuntimeState {
  const { actionsById, actionIdsByLegacyOrderType } = compileActionMap(scenarioDsl.actions);
  const runtimeEnabled =
    source === 'legacy-adapter' || scenarioDsl.metadata.publishState !== 'draft';

  return {
    enabled: runtimeEnabled,
    version: scenarioDsl.version,
    source,
    effectBudgetPerTick: DEFAULT_EFFECT_BUDGET_PER_TICK,
    initializedAt: Date.now(),
    rolesById: compileRolesMap(scenarioDsl.roles),
    actionIdsByLegacyOrderType,
    actionsById,
    aliasesToActionId: compileAliases(scenarioDsl.actions),
    scheduled: compileTimelineQueue(state, scenarioDsl.timeline),
    visualizationEvents: [],
  };
}

export function activateScenarioRuntime(
  state: GameState,
  scenarioDsl: ScenarioDslPackageV1,
  source: ScenarioRuntimeState['source']
): RuntimeExecutionResult {
  const validation = validateScenarioDslPackage(scenarioDsl);
  if (!validation.valid) {
    const reason = validation.errors.map((issue) => `${issue.path}: ${issue.message}`).join('; ');
    state.runtime = {
      enabled: false,
      version: '1.0',
      source,
      effectBudgetPerTick: DEFAULT_EFFECT_BUDGET_PER_TICK,
      initializedAt: Date.now(),
      rolesById: {},
      actionIdsByLegacyOrderType: {},
      actionsById: {},
      aliasesToActionId: {},
      scheduled: [],
      visualizationEvents: [],
    };
    emitRuntimeFailure(state, `Runtime disabled because package validation failed. ${reason}`);
    return { success: false, message: `Scenario DSL failed validation. ${reason}` };
  }

  state.runtime = compileScenarioRuntimeState(state, scenarioDsl, source);
  state.eventLog.push(
    `[RUNTIME] T-${state.clock.tMinusSeconds}s: Runtime initialized (${source}, enabled=${state.runtime.enabled})`
  );
  return {
    success: true,
    message: `Runtime initialized (${source})`,
  };
}

export function ensureScenarioRuntimeInitialized(state: GameState): void {
  if (state.runtime) {
    return;
  }

  const hasDslPackage = !!state.scenario.dslPackage;
  const source: ScenarioRuntimeState['source'] = hasDslPackage ? 'dsl' : 'legacy-adapter';
  const pkg = hasDslPackage
    ? (state.scenario.dslPackage as ScenarioDslPackageV1)
    : buildLegacyScenarioDslPackage(state.scenario);
  activateScenarioRuntime(state, pkg, source);
}

function resolveRuntimeActionByRef(
  state: GameState,
  actionRef: string
): ScenarioActionDefinition | null {
  if (!state.runtime) {
    return null;
  }
  const direct = state.runtime.actionsById[actionRef];
  if (direct) {
    return direct;
  }
  const byAlias = state.runtime.aliasesToActionId[normalizeAlias(actionRef)];
  if (!byAlias) {
    return null;
  }
  return state.runtime.actionsById[byAlias] || null;
}

export function executeScenarioRuntimeAction(
  state: GameState,
  actionRef: string,
  payload?: Record<string, unknown>
): RuntimeExecutionResult {
  ensureScenarioRuntimeInitialized(state);

  if (!state.runtime || !state.runtime.enabled) {
    return { success: false, message: 'Scenario runtime is disabled.' };
  }

  const action = resolveRuntimeActionByRef(state, actionRef);
  if (!action) {
    return { success: false, message: `Unknown scenario action "${actionRef}".` };
  }

  const result = executeActionInternal(state, action, payload);
  if (!result.success) {
    emitRuntimeFailure(state, result.message);
  }
  return result;
}

export function tryExecuteRuntimeOrder(
  state: GameState,
  order: Order
): RuntimeOrderAttemptResult {
  ensureScenarioRuntimeInitialized(state);

  if (!state.runtime || !state.runtime.enabled) {
    return { handled: false, success: false, message: 'Runtime not available.' };
  }

  if (order.orderType === 'EXECUTE_SCENARIO_ACTION') {
    const payload = order.payload as {
      actionId?: string;
      alias?: string;
      payload?: Record<string, unknown>;
    };
    const actionRef = payload.actionId || payload.alias;
    if (!actionRef) {
      return {
        handled: true,
        success: false,
        message: 'Scenario action execution requires actionId or alias.',
      };
    }
    const result = executeScenarioRuntimeAction(state, actionRef, payload.payload);
    return { handled: true, ...result };
  }

  const mappedActionId = state.runtime.actionIdsByLegacyOrderType[order.orderType];
  if (!mappedActionId) {
    return { handled: false, success: false, message: 'No mapped runtime action.' };
  }

  const mappedAction = state.runtime.actionsById[mappedActionId];
  if (!mappedAction || !hasDeclarativeBehavior(mappedAction)) {
    // Legacy adapter actions intentionally pass through to legacy order handlers.
    return { handled: false, success: false, message: 'Mapped action delegates to legacy.' };
  }

  const result = executeActionInternal(state, mappedAction, order.payload);
  if (!result.success) {
    emitRuntimeFailure(state, result.message);
  }
  return { handled: true, ...result };
}

export function processScenarioRuntimeTick(state: GameState): {
  processedItems: number;
  remainingQueue: number;
} {
  ensureScenarioRuntimeInitialized(state);

  if (!state.runtime || !state.runtime.enabled) {
    return { processedItems: 0, remainingQueue: 0 };
  }

  let processedItems = 0;
  const budget = Math.max(1, state.runtime.effectBudgetPerTick || DEFAULT_EFFECT_BUDGET_PER_TICK);

  const isDue = (item: ScenarioRuntimeQueueItem): boolean =>
    item.dueAtTMinus >= state.clock.tMinusSeconds;

  while (processedItems < budget) {
    const dueItems = state.runtime.scheduled
      .filter(isDue)
      .sort((a, b) => b.dueAtTMinus - a.dueAtTMinus);

    if (dueItems.length === 0) {
      break;
    }

    const dueItem = dueItems[0];
    state.runtime.scheduled = state.runtime.scheduled.filter((queued) => queued.id !== dueItem.id);

    if (dueItem.kind === 'action') {
      const result = executeScenarioRuntimeAction(state, dueItem.actionId, dueItem.payload);
      if (!result.success) {
        emitRuntimeFailure(
          state,
          `Scheduled action "${dueItem.actionId}" failed: ${result.message}`
        );
      }
      processedItems += 1;
      continue;
    }

    for (const effect of dueItem.effects) {
      const result = applyRuntimeEffect(
        state,
        effect,
        dueItem.sourceActionId,
        dueItem.payload
      );
      processedItems += 1;
      if (!result.success) {
        emitRuntimeFailure(state, `Scheduled effect failed: ${result.message}`);
        break;
      }
      if (processedItems >= budget) {
        break;
      }
    }
  }

  if (state.runtime.scheduled.some((item) => item.dueAtTMinus >= state.clock.tMinusSeconds) && processedItems >= budget) {
    emitRuntimeFailure(
      state,
      `Effect budget exceeded (${budget}) at T-${state.clock.tMinusSeconds}; remaining due items deferred.`
    );
  }

  return {
    processedItems,
    remainingQueue: state.runtime.scheduled.length,
  };
}
