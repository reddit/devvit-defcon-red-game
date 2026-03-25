import type {
  ScenarioActionDefinition,
  ScenarioConditionExpr,
  ScenarioDslPackageV1,
  ScenarioEffectExpr,
  ScenarioTimelineEventV1,
} from './types/scenarioDsl';

export type ScenarioDslValidationIssue = {
  path: string;
  message: string;
};

export type ScenarioDslValidationResult = {
  valid: boolean;
  errors: ScenarioDslValidationIssue[];
  warnings: ScenarioDslValidationIssue[];
};

const BLOCKED_SEGMENTS = new Set(['__proto__', 'prototype', 'constructor']);
const ALLOWED_STATE_PATCH_PREFIXES = [
  'clock.',
  'domestic.',
  'foreignPosture.',
  'usPosture.',
  'advisors.',
  'threatTracks.',
];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function addError(
  errors: ScenarioDslValidationIssue[],
  path: string,
  message: string
): void {
  errors.push({ path, message });
}

function addWarning(
  warnings: ScenarioDslValidationIssue[],
  path: string,
  message: string
): void {
  warnings.push({ path, message });
}

export function isAllowedStatePatchPath(path: string): boolean {
  if (!isNonEmptyString(path)) {
    return false;
  }

  const normalized = path.trim();
  const segments = normalized.split('.');
  if (segments.length === 0) {
    return false;
  }

  if (
    segments.some((segment) => segment.length === 0 || BLOCKED_SEGMENTS.has(segment))
  ) {
    return false;
  }

  return ALLOWED_STATE_PATCH_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

function validateConditionExpr(
  condition: ScenarioConditionExpr,
  path: string,
  errors: ScenarioDslValidationIssue[]
): void {
  if (!condition || typeof condition !== 'object') {
    addError(errors, path, 'Condition must be an object.');
    return;
  }

  switch (condition.type) {
    case 'ALWAYS':
      return;
    case 'STATE_COMPARE':
      if (!isAllowedStatePatchPath(condition.path)) {
        addError(errors, `${path}.path`, 'Condition path is not allowlisted.');
      }
      return;
    case 'AND':
    case 'OR':
      if (!Array.isArray(condition.conditions) || condition.conditions.length === 0) {
        addError(errors, `${path}.conditions`, 'AND/OR conditions must be a non-empty array.');
        return;
      }
      condition.conditions.forEach((nested, idx) =>
        validateConditionExpr(nested, `${path}.conditions[${idx}]`, errors)
      );
      return;
    case 'NOT':
      validateConditionExpr(condition.condition, `${path}.condition`, errors);
      return;
    default:
      addError(errors, `${path}.type`, 'Unsupported condition expression type.');
  }
}

function validateEffectExpr(
  effect: ScenarioEffectExpr,
  path: string,
  maxDurationSeconds: number,
  errors: ScenarioDslValidationIssue[],
  warnings: ScenarioDslValidationIssue[]
): void {
  if (!effect || typeof effect !== 'object') {
    addError(errors, path, 'Effect must be an object.');
    return;
  }

  switch (effect.type) {
    case 'STATE_PATCH': {
      if (!isAllowedStatePatchPath(effect.path)) {
        addError(errors, `${path}.path`, 'STATE_PATCH path is not allowlisted.');
      }
      if (!['set', 'add', 'mul', 'min', 'max'].includes(effect.op)) {
        addError(errors, `${path}.op`, 'Unsupported STATE_PATCH op.');
      }
      return;
    }
    case 'MESSAGE': {
      if (!['system', 'advisor', 'foreign'].includes(effect.role)) {
        addError(errors, `${path}.role`, 'MESSAGE role must be system/advisor/foreign.');
      }
      if (!isNonEmptyString(effect.template)) {
        addError(errors, `${path}.template`, 'MESSAGE template is required.');
      }
      return;
    }
    case 'SCHEDULE_ACTION': {
      if (!isNonEmptyString(effect.actionId)) {
        addError(errors, `${path}.actionId`, 'SCHEDULE_ACTION actionId is required.');
      }
      if (typeof effect.delaySeconds !== 'number' || Number.isNaN(effect.delaySeconds)) {
        addError(errors, `${path}.delaySeconds`, 'delaySeconds must be numeric.');
      } else {
        if (effect.delaySeconds < 0) {
          addError(errors, `${path}.delaySeconds`, 'delaySeconds must be non-negative.');
        }
        if (effect.delaySeconds > maxDurationSeconds) {
          addError(
            errors,
            `${path}.delaySeconds`,
            `delaySeconds exceeds max duration (${maxDurationSeconds}s).`
          );
        }
      }
      return;
    }
    case 'VIS_EVENT': {
      if (!isNonEmptyString(effect.channel)) {
        addError(errors, `${path}.channel`, 'VIS_EVENT channel is required.');
      }
      if (!isNonEmptyString(effect.event)) {
        addError(errors, `${path}.event`, 'VIS_EVENT event is required.');
      }
      if (!isObject(effect.payload)) {
        addWarning(
          warnings,
          `${path}.payload`,
          'VIS_EVENT payload should be an object for downstream visualization tooling.'
        );
      }
      return;
    }
    default:
      addError(errors, `${path}.type`, 'Unsupported effect type.');
  }
}

function validateAction(
  action: ScenarioActionDefinition,
  idx: number,
  roleIds: Set<string>,
  actionIds: Set<string>,
  maxDurationSeconds: number,
  errors: ScenarioDslValidationIssue[],
  warnings: ScenarioDslValidationIssue[]
): void {
  const path = `actions[${idx}]`;

  if (!isNonEmptyString(action.id)) {
    addError(errors, `${path}.id`, 'Action id is required.');
  } else if (actionIds.has(action.id)) {
    addError(errors, `${path}.id`, `Duplicate action id "${action.id}".`);
  } else {
    actionIds.add(action.id);
  }

  if (!isNonEmptyString(action.label)) {
    addError(errors, `${path}.label`, 'Action label is required.');
  }

  if (!isNonEmptyString(action.actorRoleId)) {
    addError(errors, `${path}.actorRoleId`, 'actorRoleId is required.');
  } else if (!roleIds.has(action.actorRoleId)) {
    addError(errors, `${path}.actorRoleId`, `Unknown role id "${action.actorRoleId}".`);
  }

  if (!Array.isArray(action.aliases)) {
    addError(errors, `${path}.aliases`, 'aliases must be an array.');
  }

  if (action.canExecute) {
    validateConditionExpr(action.canExecute, `${path}.canExecute`, errors);
  }

  (action.immediateEffects || []).forEach((effect, effectIdx) =>
    validateEffectExpr(
      effect,
      `${path}.immediateEffects[${effectIdx}]`,
      maxDurationSeconds,
      errors,
      warnings
    )
  );

  (action.delayedEffects || []).forEach((group, groupIdx) => {
    const delayPath = `${path}.delayedEffects[${groupIdx}]`;
    if (typeof group.delaySeconds !== 'number' || Number.isNaN(group.delaySeconds)) {
      addError(errors, `${delayPath}.delaySeconds`, 'delaySeconds must be numeric.');
    } else {
      if (group.delaySeconds < 0) {
        addError(errors, `${delayPath}.delaySeconds`, 'delaySeconds must be non-negative.');
      }
      if (group.delaySeconds > maxDurationSeconds) {
        addError(
          errors,
          `${delayPath}.delaySeconds`,
          `delaySeconds exceeds max duration (${maxDurationSeconds}s).`
        );
      }
    }

    if (!Array.isArray(group.effects) || group.effects.length === 0) {
      addError(errors, `${delayPath}.effects`, 'Delayed effect group must have at least one effect.');
      return;
    }

    group.effects.forEach((effect, effectIdx) =>
      validateEffectExpr(
        effect,
        `${delayPath}.effects[${effectIdx}]`,
        maxDurationSeconds,
        errors,
        warnings
      )
    );
  });
}

function validateTimelineEvent(
  event: ScenarioTimelineEventV1,
  idx: number,
  maxDurationSeconds: number,
  errors: ScenarioDslValidationIssue[],
  warnings: ScenarioDslValidationIssue[]
): void {
  const path = `timeline[${idx}]`;

  if (!isNonEmptyString(event.id)) {
    addError(errors, `${path}.id`, 'Timeline event id is required.');
  }

  const hasAtTMinus = typeof event.atTMinus === 'number';
  const hasDelay = typeof event.delaySeconds === 'number';
  if (!hasAtTMinus && !hasDelay) {
    addError(errors, path, 'Timeline event must declare atTMinus or delaySeconds.');
  }

  if (hasAtTMinus) {
    if ((event.atTMinus as number) < 0 || (event.atTMinus as number) > maxDurationSeconds) {
      addError(
        errors,
        `${path}.atTMinus`,
        `atTMinus must be within 0..${maxDurationSeconds}.`
      );
    }
  }

  if (hasDelay) {
    if ((event.delaySeconds as number) < 0 || (event.delaySeconds as number) > maxDurationSeconds) {
      addError(
        errors,
        `${path}.delaySeconds`,
        `delaySeconds must be within 0..${maxDurationSeconds}.`
      );
    }
  }

  if (!Array.isArray(event.effects) || event.effects.length === 0) {
    addError(errors, `${path}.effects`, 'Timeline event must include at least one effect.');
    return;
  }

  event.effects.forEach((effect, effectIdx) =>
    validateEffectExpr(effect, `${path}.effects[${effectIdx}]`, maxDurationSeconds, errors, warnings)
  );
}

export function validateScenarioDslV1(candidate: unknown): ScenarioDslValidationResult {
  const errors: ScenarioDslValidationIssue[] = [];
  const warnings: ScenarioDslValidationIssue[] = [];

  if (!isObject(candidate)) {
    return {
      valid: false,
      errors: [{ path: '$', message: 'Scenario DSL package must be an object.' }],
      warnings,
    };
  }

  const pkg = candidate as ScenarioDslPackageV1;

  if (pkg.version !== '1.0') {
    addError(errors, 'version', 'Unsupported DSL version. Expected "1.0".');
  }

  if (!isObject(pkg.metadata)) {
    addError(errors, 'metadata', 'metadata is required.');
  } else {
    if (!isNonEmptyString(pkg.metadata.scenarioId)) {
      addError(errors, 'metadata.scenarioId', 'scenarioId is required.');
    }
    if (!isNonEmptyString(pkg.metadata.title)) {
      addError(errors, 'metadata.title', 'title is required.');
    }
    if (
      typeof pkg.metadata.maxDurationSeconds !== 'number' ||
      Number.isNaN(pkg.metadata.maxDurationSeconds)
    ) {
      addError(errors, 'metadata.maxDurationSeconds', 'maxDurationSeconds must be numeric.');
    } else {
      if (pkg.metadata.maxDurationSeconds <= 0) {
        addError(errors, 'metadata.maxDurationSeconds', 'maxDurationSeconds must be positive.');
      }
      if (pkg.metadata.maxDurationSeconds > 1200) {
        addError(
          errors,
          'metadata.maxDurationSeconds',
          'maxDurationSeconds must be <= 1200 (20 minutes).'
        );
      }
    }

    if (pkg.metadata.singleDecisionFocus !== true) {
      addError(
        errors,
        'metadata.singleDecisionFocus',
        'singleDecisionFocus must be true for v1 crisis packages.'
      );
    }
  }

  if (!Array.isArray(pkg.roles) || pkg.roles.length === 0) {
    addError(errors, 'roles', 'At least one role definition is required.');
  }

  if (!Array.isArray(pkg.actions) || pkg.actions.length === 0) {
    addError(errors, 'actions', 'At least one action definition is required.');
  }

  const roleIds = new Set<string>();
  (pkg.roles || []).forEach((role, idx) => {
    const rolePath = `roles[${idx}]`;
    if (!isNonEmptyString(role.id)) {
      addError(errors, `${rolePath}.id`, 'Role id is required.');
      return;
    }
    if (roleIds.has(role.id)) {
      addError(errors, `${rolePath}.id`, `Duplicate role id "${role.id}".`);
    } else {
      roleIds.add(role.id);
    }

    if (!isNonEmptyString(role.displayName)) {
      addError(errors, `${rolePath}.displayName`, 'Role displayName is required.');
    }
    if (!['player', 'advisor', 'foreign', 'system'].includes(role.kind)) {
      addError(errors, `${rolePath}.kind`, 'Unsupported role kind.');
    }
  });

  const actionIds = new Set<string>();
  const maxDuration = pkg.metadata?.maxDurationSeconds || 1200;
  (pkg.actions || []).forEach((action, idx) =>
    validateAction(action, idx, roleIds, actionIds, maxDuration, errors, warnings)
  );

  const primaryActions = (pkg.actions || []).filter((action) => action.isPrimaryDecision);
  if (primaryActions.length !== 1) {
    addError(
      errors,
      'actions',
      `Expected exactly 1 primary decision action, found ${primaryActions.length}.`
    );
  }

  (pkg.actions || []).forEach((action, idx) => {
    const allEffects: ScenarioEffectExpr[] = [
      ...(action.immediateEffects || []),
      ...((action.delayedEffects || []).flatMap((group) => group.effects) || []),
    ];
    allEffects.forEach((effect, effectIdx) => {
      if (effect.type === 'SCHEDULE_ACTION' && !actionIds.has(effect.actionId)) {
        addError(
          errors,
          `actions[${idx}].effects[${effectIdx}].actionId`,
          `SCHEDULE_ACTION references unknown action "${effect.actionId}".`
        );
      }
    });
  });

  (pkg.timeline || []).forEach((event, idx) =>
    validateTimelineEvent(event, idx, maxDuration, errors, warnings)
  );

  const aliasRegistry = new Map<string, string>();
  (pkg.actions || []).forEach((action, idx) => {
    (action.aliases || []).forEach((alias) => {
      if (!isNonEmptyString(alias)) {
        addWarning(warnings, `actions[${idx}].aliases`, 'Empty alias ignored.');
        return;
      }
      const normalized = alias.trim().toLowerCase();
      const existing = aliasRegistry.get(normalized);
      if (existing && existing !== action.id) {
        addWarning(
          warnings,
          `actions[${idx}].aliases`,
          `Alias "${alias}" is shared by actions "${existing}" and "${action.id}".`
        );
      } else {
        aliasRegistry.set(normalized, action.id);
      }
    });
  });

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
