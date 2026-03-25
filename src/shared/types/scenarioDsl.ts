import type { AdvisorId, OrderType } from './game';

export type ScenarioDslVersion = '1.0';

export type ScenarioRoleKind = 'player' | 'advisor' | 'foreign' | 'system';

export type ScenarioRoleDefinition = {
  id: string;
  kind: ScenarioRoleKind;
  displayName: string;
  description?: string;
  sourceAdvisorId?: AdvisorId;
};

export type ScenarioCompareOp = 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'includes';

export type ScenarioConditionExpr =
  | { type: 'ALWAYS' }
  | {
      type: 'STATE_COMPARE';
      path: string;
      op: ScenarioCompareOp;
      value: unknown;
    }
  | {
      type: 'AND';
      conditions: ScenarioConditionExpr[];
    }
  | {
      type: 'OR';
      conditions: ScenarioConditionExpr[];
    }
  | {
      type: 'NOT';
      condition: ScenarioConditionExpr;
    };

export type ScenarioStatePatchEffect = {
  type: 'STATE_PATCH';
  path: string;
  op: 'set' | 'add' | 'mul' | 'min' | 'max';
  value: unknown;
};

export type ScenarioMessageEffect = {
  type: 'MESSAGE';
  role: 'system' | 'advisor' | 'foreign';
  fromRoleId?: string;
  template: string;
};

export type ScenarioScheduleActionEffect = {
  type: 'SCHEDULE_ACTION';
  actionId: string;
  delaySeconds: number;
  payload?: Record<string, unknown>;
};

export type ScenarioVisEventEffect = {
  type: 'VIS_EVENT';
  channel: string;
  event: string;
  payload: Record<string, unknown>;
};

export type ScenarioEffectExpr =
  | ScenarioStatePatchEffect
  | ScenarioMessageEffect
  | ScenarioScheduleActionEffect
  | ScenarioVisEventEffect;

export type ScenarioActionDelayedEffect = {
  delaySeconds: number;
  effects: ScenarioEffectExpr[];
};

export type ScenarioActionDefinition = {
  id: string;
  label: string;
  actorRoleId: string;
  aliases: string[];
  isPrimaryDecision?: boolean;
  canExecute?: ScenarioConditionExpr;
  immediateEffects?: ScenarioEffectExpr[];
  delayedEffects?: ScenarioActionDelayedEffect[];

  // Legacy bridge: allows runtime-first routing while preserving old handlers.
  legacyOrderType?: OrderType;
};

export type ScenarioTimelineEventV1 = {
  id: string;
  description?: string;
  atTMinus?: number;
  delaySeconds?: number;
  effects: ScenarioEffectExpr[];
};

export type ScenarioVisualizationSpec = {
  channels?: Array<{
    id: string;
    description?: string;
  }>;
  defaultTheme?: string;
};

export type ScenarioDslMetadata = {
  scenarioId: string;
  title: string;
  summary?: string;
  era?: string;
  playerRole?: string;
  maxDurationSeconds: number;
  singleDecisionFocus: boolean;
  publishState?: 'draft' | 'published';
};

export type ScenarioDslPackageV1 = {
  version: ScenarioDslVersion;
  metadata: ScenarioDslMetadata;
  roles: ScenarioRoleDefinition[];
  actions: ScenarioActionDefinition[];
  timeline?: ScenarioTimelineEventV1[];
  visualization?: ScenarioVisualizationSpec;
};

export type ScenarioRuntimeQueueItem =
  | {
      id: string;
      kind: 'effects';
      dueAtTMinus: number;
      createdAtTMinus: number;
      source: 'timeline' | 'action' | 'effect';
      sourceActionId?: string;
      payload?: Record<string, unknown>;
      effects: ScenarioEffectExpr[];
    }
  | {
      id: string;
      kind: 'action';
      dueAtTMinus: number;
      createdAtTMinus: number;
      source: 'timeline' | 'action' | 'effect';
      sourceActionId?: string;
      payload?: Record<string, unknown>;
      actionId: string;
    };

export type ScenarioVisualizationEvent = {
  id: string;
  channel: string;
  event: string;
  payload: Record<string, unknown>;
  tMinus: number;
  timestamp: number;
  sourceActionId?: string;
};

export type ScenarioRuntimeState = {
  enabled: boolean;
  version: ScenarioDslVersion;
  source: 'dsl' | 'legacy-adapter';
  effectBudgetPerTick: number;
  initializedAt: number;
  rolesById: Record<string, ScenarioRoleDefinition>;
  actionIdsByLegacyOrderType: Partial<Record<OrderType, string>>;
  actionsById: Record<string, ScenarioActionDefinition>;
  aliasesToActionId: Record<string, string>;
  scheduled: ScenarioRuntimeQueueItem[];
  visualizationEvents: ScenarioVisualizationEvent[];
};
